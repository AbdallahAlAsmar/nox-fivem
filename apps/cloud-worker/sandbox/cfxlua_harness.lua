-- Noxes Cloud CfxLua Logic & Exploit-Fuzz Harness (Lua 5.4)
-- Executes proposed FiveM server/client scripts in an isolated mock runtime
-- with observable inventory/money/entity ledgers so scripts are LOGICALLY
-- tested and fuzzed for dupes/crashes before reaching human approval.

local args = arg or {}
local resource_dir = args[1]
local mode = args[2] or "fuzz" -- "test" | "fuzz" | "both"

if not resource_dir then
  io.stderr:write("Usage: lua54 cfxlua_harness.lua <resource_dir> [test|fuzz|both]\n")
  os.exit(2)
end

-- Simple deterministic JSON serializer (no external Lua rocks required).
local function json_escape(s)
  s = tostring(s)
  s = s:gsub("\\", "\\\\")
       :gsub('"', '\\"')
       :gsub("\n", "\\n")
       :gsub("\r", "\\r")
       :gsub("\t", "\\t")
  return '"' .. s .. '"'
end

local function json_encode(val)
  local t = type(val)
  if val == nil then return "null" end
  if t == "boolean" then return val and "true" or "false" end
  if t == "number" then
    if val ~= val or val == math.huge or val == -math.huge then return "null" end
    return tostring(val)
  end
  if t == "string" then return json_escape(val) end
  if t == "table" then
    local is_array = true
    local max_i = 0
    local count = 0
    for k, _ in pairs(val) do
      if type(k) ~= "number" or k < 1 or math.floor(k) ~= k then
        is_array = false
        break
      end
      if k > max_i then max_i = k end
      count = count + 1
    end
    if is_array and count == max_i then
      local parts = {}
      for i = 1, max_i do
        parts[i] = json_encode(val[i])
      end
      return "[" .. table.concat(parts, ",") .. "]"
    else
      local parts = {}
      for k, v in pairs(val) do
        parts[#parts + 1] = json_escape(tostring(k)) .. ":" .. json_encode(v)
      end
      table.sort(parts)
      return "{" .. table.concat(parts, ",") .. "}"
    end
  end
  return json_escape(tostring(val))
end

-- Vector mock with #() length distance operator used heavily in FiveM scripts.
local VecMT = {}
VecMT.__index = VecMT
function VecMT.__sub(a, b)
  return setmetatable({ x = a.x - b.x, y = a.y - b.y, z = (a.z or 0) - (b.z or 0) }, VecMT)
end
function VecMT.__add(a, b)
  return setmetatable({ x = a.x + b.x, y = a.y + b.y, z = (a.z or 0) + (b.z or 0) }, VecMT)
end
function VecMT.__len(a)
  return math.sqrt(a.x * a.x + a.y * a.y + (a.z or 0) * (a.z or 0))
end
function VecMT.__tostring(a)
  return string.format("vector3(%.2f, %.2f, %.2f)", a.x, a.y, a.z or 0)
end

local function make_vec(x, y, z, w)
  return setmetatable({ x = x or 0, y = y or 0, z = z or 0, w = w or 0 }, VecMT)
end

-- Observable ledger & world state.
local state = {
  sim_time_ms = 10000,
  current_source = 1,
  players = {
    [1] = {
      source = 1,
      coords = make_vec(2224.0, 5577.0, 53.8),
      job = { name = "farmer", grade = { level = 1 } },
      items = {},
      money = { cash = 500, bank = 5000 },
    },
    [99] = {
      source = 99,
      coords = make_vec(9999.0, 9999.0, 100.0), -- deliberately far away
      job = { name = "unemployed", grade = { level = 0 } },
      items = {},
      money = { cash = 0, bank = 0 },
    },
  },
  ledger = {
    items_added = 0,
    items_removed = 0,
    money_added = 0,
    money_removed = 0,
    events_triggered = {},
    nui_messages = {},
  },
  net_events = {},
  local_events = {},
  nui_callbacks = {},
  commands = {},
  entities = {},
  next_entity = 100,
}

local function reset_ledger()
  state.ledger.items_added = 0
  state.ledger.items_removed = 0
  state.ledger.money_added = 0
  state.ledger.money_removed = 0
  state.ledger.events_triggered = {}
  state.ledger.nui_messages = {}
end

local function record_add_item(src, item, count)
  local p = state.players[src]
  local n = tonumber(count) or 0
  state.ledger.items_added = state.ledger.items_added + (n > 0 and n or 0)
  if p and item then
    p.items[item] = (p.items[item] or 0) + n
  end
  return true
end

local function record_remove_item(src, item, count)
  local p = state.players[src]
  local n = tonumber(count) or 0
  if p and item and (p.items[item] or 0) >= n and n > 0 then
    p.items[item] = p.items[item] - n
    state.ledger.items_removed = state.ledger.items_removed + n
    return true
  end
  return false
end

local function record_add_money(src, account, amount)
  local p = state.players[src]
  local n = tonumber(amount) or 0
  state.ledger.money_added = state.ledger.money_added + (n > 0 and n or 0)
  if p then
    local acct = account or "cash"
    p.money[acct] = (p.money[acct] or 0) + n
  end
  return true
end

local function make_player_handle(src)
  local p = state.players[src]
  if not p then return nil end
  return {
    PlayerData = {
      source = p.source,
      citizenid = "CID" .. tostring(src),
      job = p.job,
      money = p.money,
    },
    Functions = {
      AddItem = function(item, amount) return record_add_item(src, item, amount) end,
      RemoveItem = function(item, amount) return record_remove_item(src, item, amount) end,
      AddMoney = function(acct, amount) return record_add_money(src, acct, amount) end,
      GetItemByName = function(item)
        local c = p.items[item] or 0
        if c <= 0 then return nil end
        return { name = item, amount = c, count = c }
      end,
    },
  }
end

-- Install FiveM / CfxLua globals into sandbox environment.
_G.vec2 = make_vec
_G.vec3 = make_vec
_G.vec4 = make_vec
_G.vector2 = make_vec
_G.vector3 = make_vec
_G.vector4 = make_vec
_G.quat = function(w, x, y, z) return { w = w, x = x, y = y, z = z } end
_G.source = 1
_G.GetGameTimer = function() return state.sim_time_ms end
_G.IsDuplicityVersion = function() return true end
_G.GetCurrentResourceName = function() return "noxes_sandbox_resource" end
_G.GetConvar = function(_, default) return default or "" end
_G.GetConvarInt = function(_, default) return default or 0 end
_G.joaat = function(str)
  local h = 0
  for i = 1, #str do
    h = (h + string.byte(str, i)) & 0xffffffff
  end
  return h
end
_G.GetHashKey = _G.joaat
_G.GetPlayerPed = function(src) return (state.players[src] and (1000 + src)) or 0 end
_G.GetEntityCoords = function(ent)
  if type(ent) == "number" and ent >= 1000 then
    local src = ent - 1000
    if state.players[src] then return state.players[src].coords end
  end
  return state.entities[ent] and state.entities[ent].coords or make_vec(0, 0, 0)
end
_G.GetEntityHeading = function() return 0.0 end
_G.DoesEntityExist = function(ent) return state.entities[ent] ~= nil or (type(ent) == "number" and ent >= 1000) end
_G.DeleteEntity = function(ent) state.entities[ent] = nil end
_G.CreateObject = function(model, x, y, z)
  state.next_entity = state.next_entity + 1
  state.entities[state.next_entity] = { model = model, coords = make_vec(x, y, z) }
  return state.next_entity
end
_G.CreateObjectNoOffset = _G.CreateObject
_G.RequestModel = function() end
_G.HasModelLoaded = function() return true end
_G.SetModelAsNoLongerNeeded = function() end
_G.Wait = function(ms) state.sim_time_ms = state.sim_time_ms + (tonumber(ms) or 0) end
_G.SetTimeout = function(_, fn) if type(fn) == "function" then pcall(fn) end end
_G.CreateThread = function(_) end -- avoid infinite loops during static load
_G.Citizen = {
  CreateThread = _G.CreateThread,
  Wait = _G.Wait,
  SetTimeout = _G.SetTimeout,
}
_G.json = { encode = json_encode, decode = function() return {} end }

_G.RegisterNetEvent = function(name, handler)
  state.net_events[name] = state.net_events[name] or {}
  if type(handler) == "function" then
    table.insert(state.net_events[name], handler)
  end
end
_G.RegisterServerEvent = _G.RegisterNetEvent
_G.AddEventHandler = function(name, handler)
  state.local_events[name] = state.local_events[name] or {}
  if type(handler) == "function" then
    table.insert(state.local_events[name], handler)
  end
  if state.net_events[name] and type(handler) == "function" then
    table.insert(state.net_events[name], handler)
  end
end
_G.TriggerEvent = function(name, ...)
  state.ledger.events_triggered[#state.ledger.events_triggered + 1] = name
  for _, fn in ipairs(state.local_events[name] or {}) do
    fn(...)
  end
end
_G.TriggerServerEvent = function(name, ...)
  state.ledger.events_triggered[#state.ledger.events_triggered + 1] = name
  for _, fn in ipairs(state.net_events[name] or {}) do
    fn(...)
  end
end
_G.TriggerClientEvent = function(name, target, ...)
  state.ledger.events_triggered[#state.ledger.events_triggered + 1] = name
end
_G.RegisterCommand = function(name, fn) state.commands[name] = fn end
_G.RegisterNUICallback = function(name, fn) state.nui_callbacks[name] = fn end
_G.SendNUIMessage = function(msg) state.ledger.nui_messages[#state.ledger.nui_messages + 1] = msg end
_G.SetNuiFocus = function() end

-- Framework & ox ecosystem test doubles.
_G.exports = setmetatable({
  ox_inventory = {
    AddItem = function(_, src, item, count) return record_add_item(src, item, count) end,
    RemoveItem = function(_, src, item, count) return record_remove_item(src, item, count) end,
    GetItemCount = function(_, src, item)
      local p = state.players[src]
      return p and (p.items[item] or 0) or 0
    end,
  },
  ["qb-core"] = {
    GetCoreObject = function() return _G.QBCore end,
  },
}, {
  __index = function(_, _)
    return setmetatable({}, {
      __index = function(_, __) return function() return nil end end,
    })
  end,
})

_G.QBCore = {
  Functions = {
    GetPlayer = function(src) return make_player_handle(src) end,
    CreateUseableItem = function() end,
  },
}
_G.ESX = {
  GetPlayerFromId = function(src)
    local p = state.players[src]
    if not p then return nil end
    return {
      source = src,
      getJob = function() return p.job end,
      addInventoryItem = function(item, count) return record_add_item(src, item, count) end,
      removeInventoryItem = function(item, count) return record_remove_item(src, item, count) end,
      addMoney = function(amount) return record_add_money(src, "cash", amount) end,
    }
  end,
}
_G.MySQL = {
  query = { await = function() return {} end },
  insert = { await = function() return 1 end },
  update = { await = function() return 1 end },
  single = { await = function() return nil end },
}
_G.lib = {
  notify = function() end,
  callback = { register = function() end },
}

local sandbox_env

-- Public helper table exposed to __tests__/*.test.lua scenario scripts.
_G.NoxesTest = {
  state = state,
  reset_ledger = reset_ledger,
  advance_time = function(ms) state.sim_time_ms = state.sim_time_ms + ms end,
  set_player_coords = function(src, x, y, z)
    if state.players[src] then state.players[src].coords = make_vec(x, y, z) end
  end,
  give_item = function(src, item, count)
    if state.players[src] then state.players[src].items[item] = (state.players[src].items[item] or 0) + count end
  end,
  item_count = function(src, item)
    return state.players[src] and (state.players[src].items[item] or 0) or 0
  end,
  trigger_net = function(src, event_name, ...)
    _G.source = src
    sandbox_env.source = src
    state.current_source = src
    local handlers = state.net_events[event_name]
    if not handlers or #handlers == 0 then
      error("No handler registered for net event: " .. tostring(event_name))
    end
    for _, fn in ipairs(handlers) do
      fn(...)
    end
  end,
}

-- Load Lua files from directory via Windows/POSIX safe listing.
local function list_files(dir, pattern)
  local sep = package.config:sub(1, 1)
  local cmd
  if sep == "\\" then
    cmd = string.format('dir /b /s "%s\\%s" 2>nul', dir:gsub("/", "\\"), pattern)
  else
    cmd = string.format('find "%s" -type f -name "%s" 2>/dev/null | sort', dir, pattern)
  end
  local pipe = io.popen(cmd)
  if not pipe then return {} end
  local files = {}
  for line in pipe:lines() do
    if line ~= "" then files[#files + 1] = line end
  end
  pipe:close()
  table.sort(files)
  return files
end

local function normalize_rel(p)
  local norm = p:gsub("\\", "/")
  local base = resource_dir:gsub("\\", "/"):gsub("/$", "") .. "/"
  if norm:sub(1, #base):lower() == base:lower() then
    return norm:sub(#base + 1)
  end
  return norm
end

local diagnostics = {}
local function add_diag(severity, rule, file, message, suggested_fix)
  diagnostics[#diagnostics + 1] = {
    tool = "noxes-sandbox",
    file = file,
    line = json_null,
    rule = rule,
    severity = severity,
    message = message,
    suggestedFix = suggested_fix,
  }
end

local all_lua = list_files(resource_dir, "*.lua")
local shared_files, server_files, test_files = {}, {}, {}

for _, f in ipairs(all_lua) do
  local rel = normalize_rel(f)
  local lower = rel:lower()
  if lower == "fxmanifest.lua" or lower == "__resource.lua" then
    -- skip manifest in runtime load
  elseif lower:match("^__tests__/") or lower:match("%.test%.lua$") then
    test_files[#test_files + 1] = f
  elseif lower:match("^shared/") or lower:match("config%.lua$") then
    shared_files[#shared_files + 1] = f
  elseif lower:match("^server/") or lower:match("server%.lua$") then
    server_files[#server_files + 1] = f
  end
end

-- Restricted execution environment for untrusted/AI-proposed resource Lua:
-- strips io, os, debug, package, loadfile, dofile so sandboxed scripts cannot
-- touch the host filesystem or spawn processes.
sandbox_env = {
  assert = assert, error = error, ipairs = ipairs, next = next, pairs = pairs,
  pcall = pcall, xpcall = xpcall, print = function() end, select = select,
  tonumber = tonumber, tostring = tostring, type = type,
  math = math, string = string, table = table, utf8 = utf8,
  setmetatable = setmetatable, getmetatable = getmetatable,
  rawget = rawget, rawset = rawset, rawlen = rawlen,
  vec2 = _G.vec2, vec3 = _G.vec3, vec4 = _G.vec4,
  vector2 = _G.vector2, vector3 = _G.vector3, vector4 = _G.vector4, quat = _G.quat,
  GetGameTimer = _G.GetGameTimer, IsDuplicityVersion = _G.IsDuplicityVersion,
  GetCurrentResourceName = _G.GetCurrentResourceName,
  GetConvar = _G.GetConvar, GetConvarInt = _G.GetConvarInt,
  joaat = _G.joaat, GetHashKey = _G.GetHashKey,
  GetPlayerPed = _G.GetPlayerPed, GetEntityCoords = _G.GetEntityCoords,
  GetEntityHeading = _G.GetEntityHeading, DoesEntityExist = _G.DoesEntityExist,
  DeleteEntity = _G.DeleteEntity, CreateObject = _G.CreateObject,
  CreateObjectNoOffset = _G.CreateObjectNoOffset, RequestModel = _G.RequestModel,
  HasModelLoaded = _G.HasModelLoaded, SetModelAsNoLongerNeeded = _G.SetModelAsNoLongerNeeded,
  Wait = _G.Wait, SetTimeout = _G.SetTimeout, CreateThread = _G.CreateThread,
  Citizen = _G.Citizen, json = _G.json,
  RegisterNetEvent = _G.RegisterNetEvent, RegisterServerEvent = _G.RegisterServerEvent,
  AddEventHandler = _G.AddEventHandler, TriggerEvent = _G.TriggerEvent,
  TriggerServerEvent = _G.TriggerServerEvent, TriggerClientEvent = _G.TriggerClientEvent,
  RegisterCommand = _G.RegisterCommand, RegisterNUICallback = _G.RegisterNUICallback,
  SendNUIMessage = _G.SendNUIMessage, SetNuiFocus = _G.SetNuiFocus,
  exports = _G.exports, QBCore = _G.QBCore, ESX = _G.ESX, MySQL = _G.MySQL, lib = _G.lib,
  NoxesTest = _G.NoxesTest,
  source = 1,
}
sandbox_env._G = sandbox_env

local function safe_load_file(path)
  local rel = normalize_rel(path)
  local src_file = io.open(path, "r")
  if not src_file then
    add_diag("error", "sandbox.read_failed", rel, "Failed to open Lua file", nil)
    return false
  end
  local code = src_file:read("*a")
  src_file:close()
  -- Strip CfxLua backtick hash literals (`prop_weed`) to joaat call for Lua 5.4 runtime.
  local patched = code:gsub("`([%w_]+)`", 'joaat("%1")')
  local chunk, load_err = load(patched, "@" .. rel, "t", sandbox_env)
  if not chunk then
    add_diag("error", "sandbox.load_error", rel, tostring(load_err), "Fix Lua syntax error.")
    return false
  end
  local ok, run_err = pcall(chunk)
  if not ok then
    add_diag("error", "sandbox.runtime_error", rel, tostring(run_err), "Guard nil accesses and initialization order.")
    return false
  end
  return true
end

for _, f in ipairs(shared_files) do safe_load_file(f) end
for _, f in ipairs(server_files) do safe_load_file(f) end

-- 1. Scenario unit tests (__tests__/*.test.lua)
local tests_passed, tests_failed = 0, 0
if mode == "test" or mode == "both" then
  for _, tf in ipairs(test_files) do
    local rel = normalize_rel(tf)
    local ok = safe_load_file(tf)
    if ok then
      tests_passed = tests_passed + 1
    else
      tests_failed = tests_failed + 1
    end
  end
end

-- 2. Automated Exploit & Economy Fuzzer on every RegisterNetEvent
local fuzzed_events = 0
local exploit_findings = 0
if mode == "fuzz" or mode == "both" then
  local adversarial_cases = {
    { label = "negative_amount", src = 1, args = { -999, -999 } },
    { label = "zero_amount", src = 1, args = { 0, 0 } },
    { label = "huge_amount", src = 1, args = { 1e12, 1e12 } },
    { label = "nil_payload", src = 1, args = {} },
    { label = "type_confusion", src = 1, args = { "invalid", { evil = true } } },
    { label = "far_coords_and_unemployed", src = 99, args = { 1, 1 } },
  }

  local sorted_events = {}
  for name, _ in pairs(state.net_events) do
    sorted_events[#sorted_events + 1] = name
  end
  table.sort(sorted_events)

  for _, ev_name in ipairs(sorted_events) do
    local handlers = state.net_events[ev_name]
    if #handlers > 0 then
      fuzzed_events = fuzzed_events + 1
      for _, case in ipairs(adversarial_cases) do
        reset_ledger()
        _G.source = case.src
        sandbox_env.source = case.src
        state.current_source = case.src
        for _, fn in ipairs(handlers) do
          local ok, err = pcall(fn, table.unpack(case.args))
          if not ok then
            exploit_findings = exploit_findings + 1
            add_diag(
              "error",
              "fuzz.handler_crash",
              ev_name,
              string.format("Event '%s' crashed on '%s': %s", ev_name, case.label, tostring(err)),
              "Validate argument types and nil values at the top of the net event handler."
            )
          end
        end
        if state.ledger.items_added > 0 or state.ledger.money_added > 0 then
          exploit_findings = exploit_findings + 1
          add_diag(
            "error",
            "fuzz.economy_exploit",
            ev_name,
            string.format(
              "Event '%s' granted items (%d) or money (%d) on adversarial case '%s'",
              ev_name, state.ledger.items_added, state.ledger.money_added, case.label
            ),
            "Enforce server-side quantity bounds, player distance, role/job, and ownership checks."
          )
        end
      end

      -- Rapid spam burst check (simulates 10 duplicate requests within 0ms).
      reset_ledger()
      _G.source = 1
      sandbox_env.source = 1
      state.current_source = 1
      local grants = 0
      for _ = 1, 10 do
        local before_items = state.ledger.items_added
        local before_money = state.ledger.money_added
        for _, fn in ipairs(handlers) do
          pcall(fn, 1, 1)
        end
        if state.ledger.items_added > before_items or state.ledger.money_added > before_money then
          grants = grants + 1
        end
      end
      if grants >= 5 then
        exploit_findings = exploit_findings + 1
        add_diag(
          "warning",
          "fuzz.spam_no_cooldown",
          ev_name,
          string.format("Event '%s' granted rewards %d/10 times during a 0ms spam burst (possible dupe/macro exploit)", ev_name, grants),
          "Add server-side per-player cooldown/state locks before granting rewards."
        )
      end
    end
  end
end

local errors = 0
for _, d in ipairs(diagnostics) do
  if d.severity == "error" then errors = errors + 1 end
end

local result = {
  passed = (errors == 0),
  mode = mode,
  loadedShared = #shared_files,
  loadedServer = #server_files,
  testsPassed = tests_passed,
  testsFailed = tests_failed,
  fuzzedEvents = fuzzed_events,
  exploitFindings = exploit_findings,
  diagnostics = diagnostics,
  summary = string.format(
    "%s — %d shared, %d server, %d/%d tests, %d event(s) fuzzed, %d error(s)",
    errors == 0 and "PASS" or "FAIL",
    #shared_files,
    #server_files,
    tests_passed,
    tests_passed + tests_failed,
    fuzzed_events,
    errors
  ),
}

print(json_encode(result))
os.exit(errors == 0 and 0 or 1)

import { describe, it, expect } from 'vitest';
import { runLogicSandbox, verifyNuiRuntime } from './src/sandbox/sandboxService';

describe('Phase 2 CfxLua logic & exploit-fuzz sandbox', () => {
  it('catches economy exploits and spam dupes in a vulnerable weed script', async () => {
    const res = await runLogicSandbox(
      [
        {
          path: 'server/main.lua',
          content: `
RegisterNetEvent('noxes_weed:harvest', function(plotId, amount)
  local src = source
  -- Deliberately vulnerable: trusts client amount, skips distance/cooldown checks
  exports.ox_inventory:AddItem(src, 'weed_bud', amount or 1)
end)
`,
        },
      ],
      'fuzz',
    );

    expect(res.skipped).toBe(false);
    expect(res.passed).toBe(false);
    expect(res.fuzzedEvents).toBe(1);
    expect(res.exploitFindings).toBeGreaterThanOrEqual(2);
    const rules = new Set(res.diagnostics.map((d) => d.rule));
    expect(rules.has('fuzz.economy_exploit')).toBe(true);
    expect(rules.has('fuzz.spam_no_cooldown')).toBe(true);
    expect(res.errorSignature).toBeTruthy();
  });

  it('catches nil-deref runtime crash when net event receives nil payload', async () => {
    const res = await runLogicSandbox(
      [
        {
          path: 'server/main.lua',
          content: `
RegisterNetEvent('noxes_weed:water', function(data)
  local id = data.plot.id
  return id
end)
`,
        },
      ],
      'fuzz',
    );

    expect(res.skipped).toBe(false);
    expect(res.passed).toBe(false);
    expect(res.diagnostics.some((d) => d.rule === 'fuzz.handler_crash')).toBe(true);
  });

  it('blocks io/os escape attempts inside sandbox_env', async () => {
    const res = await runLogicSandbox(
      [
        {
          path: 'server/main.lua',
          content: `
local f = io.open('/etc/passwd', 'r')
return f
`,
        },
      ],
      'test',
    );

    expect(res.skipped).toBe(false);
    expect(res.passed).toBe(false);
    expect(res.diagnostics.some((d) => d.rule === 'sandbox.runtime_error')).toBe(true);
  });

  it('passes hardened weed script lifecycle test + exploit fuzzer with zero findings', async () => {
    const res = await runLogicSandbox(
      [
        {
          path: 'shared/config.lua',
          content: `
Config = {
  FarmCoords = vector3(2224.0, 5577.0, 53.8),
  MaxDistance = 8.0,
  GrowTimeMs = 60000,
  HarvestYield = 3,
}
`,
        },
        {
          path: 'server/main.lua',
          content: `
local plants = {}
local lastAction = {}

local function isNearFarm(src)
  local ped = GetPlayerPed(src)
  if ped == 0 then return false end
  local coords = GetEntityCoords(ped)
  return #(coords - Config.FarmCoords) <= Config.MaxDistance
end

local function checkCooldown(src, ms)
  local now = GetGameTimer()
  if lastAction[src] and (now - lastAction[src]) < ms then return false end
  lastAction[src] = now
  return true
end

RegisterNetEvent('noxes_weed:plant', function(plotId)
  local src = source
  if type(plotId) ~= 'number' or plotId < 1 or plotId > 10 then return end
  if not isNearFarm(src) or not checkCooldown(src, 1000) then return end
  if plants[plotId] then return end
  if exports.ox_inventory:RemoveItem(src, 'weed_seed', 1) then
    plants[plotId] = { stage = 0, watered = false, plantedAt = GetGameTimer(), owner = src }
  end
end)

RegisterNetEvent('noxes_weed:water', function(plotId)
  local src = source
  if type(plotId) ~= 'number' then return end
  local plant = plants[plotId]
  if not plant or plant.owner ~= src or not isNearFarm(src) then return end
  plant.watered = true
  plant.stage = 1
end)

RegisterNetEvent('noxes_weed:harvest', function(plotId)
  local src = source
  if type(plotId) ~= 'number' then return end
  if not isNearFarm(src) or not checkCooldown(src, 1000) then return end
  local plant = plants[plotId]
  if not plant or plant.owner ~= src or not plant.watered then return end
  if (GetGameTimer() - plant.plantedAt) < Config.GrowTimeMs then return end
  plants[plotId] = nil
  exports.ox_inventory:AddItem(src, 'weed_bud', Config.HarvestYield)
end)
`,
        },
        {
          path: '__tests__/weed.test.lua',
          content: `
NoxesTest.give_item(1, 'weed_seed', 1)
NoxesTest.trigger_net(1, 'noxes_weed:plant', 1)
assert(NoxesTest.item_count(1, 'weed_seed') == 0, 'seed should be consumed')

-- Far player (99) cannot water or harvest
NoxesTest.trigger_net(99, 'noxes_weed:water', 1)
NoxesTest.advance_time(70000)
NoxesTest.trigger_net(99, 'noxes_weed:harvest', 1)
assert(NoxesTest.item_count(1, 'weed_bud') == 0, 'unwatered/stolen harvest must fail')

-- Owner waters, waits, harvests exactly once
NoxesTest.trigger_net(1, 'noxes_weed:water', 1)
NoxesTest.advance_time(2000)
NoxesTest.trigger_net(1, 'noxes_weed:harvest', 1)
assert(NoxesTest.item_count(1, 'weed_bud') == 3, 'owner harvest should yield 3 buds')

-- Double harvest must not duplicate items
NoxesTest.advance_time(2000)
NoxesTest.trigger_net(1, 'noxes_weed:harvest', 1)
assert(NoxesTest.item_count(1, 'weed_bud') == 3, 'double harvest must not dupe')
`,
        },
      ],
      'both',
    );

    expect(res.skipped).toBe(false);
    expect(res.passed, JSON.stringify(res.diagnostics)).toBe(true);
    expect(res.testsPassed).toBe(1);
    expect(res.testsFailed).toBe(0);
    expect(res.fuzzedEvents).toBe(3);
    expect(res.exploitFindings).toBe(0);
  });

  it('invokes verifyNuiRuntime honestly without throwing', async () => {
    const res = await verifyNuiRuntime([
      { path: 'web/index.html', content: '<html><body><h1>Weed UI</h1></body></html>' },
    ]);
    expect(res.passed).toBe(true);
    expect(typeof res.skipped).toBe('boolean');
  });
});

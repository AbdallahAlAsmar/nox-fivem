-- Staging-ONLY guard: disabled unless server.cfg explicitly sets:
--   set noxes_dev_bridge_enabled 1
--   add_ace group.admin noxes.devbridge allow
local function isAuthorized(src)
  if GetConvarInt('noxes_dev_bridge_enabled', 0) ~= 1 then
    return false
  end
  if src == 0 then
    return true
  end
  return IsPlayerAceAllowed(src, 'noxes.devbridge')
end

RegisterCommand('nox_tp', function(src, args)
  if not isAuthorized(src) then return end
  local x, y, z = tonumber(args[1]), tonumber(args[2]), tonumber(args[3])
  if not x or not y or not z then return end
  TriggerClientEvent('noxes_dev_bridge:teleport', src, x, y, z)
end, false)

RegisterCommand('nox_spawn', function(src, args)
  if not isAuthorized(src) then return end
  local model = args[1]
  if type(model) ~= 'string' or model == '' then return end
  TriggerClientEvent('noxes_dev_bridge:spawnProp', src, model)
end, false)

RegisterCommand('nox_ground', function(src)
  if not isAuthorized(src) then return end
  TriggerClientEvent('noxes_dev_bridge:readGround', src)
end, false)

RegisterCommand('nox_del', function(src)
  if not isAuthorized(src) then return end
  TriggerClientEvent('noxes_dev_bridge:clearSpawned', src)
end, false)

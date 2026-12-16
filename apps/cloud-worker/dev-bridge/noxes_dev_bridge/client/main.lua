local spawned = {}

RegisterNetEvent('noxes_dev_bridge:teleport', function(x, y, z)
  local ped = PlayerPedId()
  SetEntityCoordsNoOffset(ped, x + 0.0, y + 0.0, z + 0.0, false, false, false)
end)

RegisterNetEvent('noxes_dev_bridge:spawnProp', function(modelName)
  local hash = GetHashKey(modelName)
  if not IsModelInCdimage(hash) then return end
  RequestModel(hash)
  local timeout = GetGameTimer() + 5000
  while not HasModelLoaded(hash) and GetGameTimer() < timeout do
    Wait(25)
  end
  if not HasModelLoaded(hash) then return end

  local ped = PlayerPedId()
  local coords = GetOffsetFromEntityInWorldCoords(ped, 0.0, 2.0, 0.0)
  local obj = CreateObject(hash, coords.x, coords.y, coords.z, false, false, false)
  PlaceObjectOnGroundProperly(obj)
  FreezeEntityPosition(obj, true)
  SetModelAsNoLongerNeeded(hash)
  spawned[#spawned + 1] = obj
end)

RegisterNetEvent('noxes_dev_bridge:readGround', function()
  local ped = PlayerPedId()
  local coords = GetEntityCoords(ped)
  local heading = GetEntityHeading(ped)
  local found, groundZ = GetGroundZFor_3dCoord(coords.x, coords.y, coords.z + 2.0, false)
  local z = found and groundZ or coords.z
  local payload = string.format('vector4(%.2f, %.2f, %.2f, %.2f)', coords.x, coords.y, z, heading)
  print('[noxes_dev_bridge] GROUND ' .. payload)
end)

RegisterNetEvent('noxes_dev_bridge:clearSpawned', function()
  for _, ent in ipairs(spawned) do
    if DoesEntityExist(ent) then
      DeleteEntity(ent)
    end
  end
  spawned = {}
end)

AddEventHandler('onResourceStop', function(res)
  if res == GetCurrentResourceName() then
    for _, ent in ipairs(spawned) do
      if DoesEntityExist(ent) then
        DeleteEntity(ent)
      end
    end
    spawned = {}
  end
end)

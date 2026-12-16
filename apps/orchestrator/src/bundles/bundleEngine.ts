import * as fs from 'fs/promises';
import * as os from 'os';
import * as path from 'path';
import {
  WEED_PACK_PRESET,
  runBlenderAssetJob,
  type AssetPackReport,
} from '../assets/assetPipeline';
import {
  generateCwprojXml,
  generateYmapXml,
  syncEntitiesToLuaConfig,
  validateMapPlacements,
  type MapEntity,
  type PlacementIssue,
} from '../maps/mapSync';
import { verifyFileSet, type ExtendedVerificationReport } from '../verify/verifyService';
import { runLogicSandbox, type SandboxReport } from '../sandbox/sandboxService';

export interface AssetLibraryEntry {
  id: string;
  name: string;
  tags: string[];
  glbPath: string;
  ydrXmlPath: string;
  iconPath: string | null;
  createdAt: string;
}

export class LocalAssetLibrary {
  private registryPath: string;

  constructor(registryPath = path.join(os.tmpdir(), 'noxes-asset-library.json')) {
    this.registryPath = registryPath;
  }

  async load(): Promise<AssetLibraryEntry[]> {
    try {
      const raw = await fs.readFile(this.registryPath, 'utf8');
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  async save(entries: AssetLibraryEntry[]): Promise<void> {
    await fs.mkdir(path.dirname(this.registryPath), { recursive: true });
    await fs.writeFile(this.registryPath, JSON.stringify(entries, null, 2), 'utf8');
  }

  async upsert(newEntries: AssetLibraryEntry[]): Promise<void> {
    const existing = await this.load();
    const byName = new Map(existing.map((e) => [e.name, e]));
    for (const item of newEntries) byName.set(item.name, item);
    await this.save(Array.from(byName.values()));
  }

  async search(query: string): Promise<AssetLibraryEntry[]> {
    const entries = await this.load();
    const q = query.trim().toLowerCase();
    if (!q) return entries;
    return entries.filter(
      (e) =>
        e.name.toLowerCase().includes(q) ||
        e.id.toLowerCase().includes(q) ||
        e.tags.some((t) => t.toLowerCase().includes(q)),
    );
  }
}

export interface FullBundleReport {
  bundleId: string;
  passed: boolean;
  outputDir: string;
  files: string[];
  mapValidation: { passed: boolean; issues: PlacementIssue[] };
  staticVerification: ExtendedVerificationReport;
  sandboxReport: SandboxReport;
  assetReport: AssetPackReport;
  reusedAssetSuggestions: AssetLibraryEntry[];
  summary: string;
}

/**
 * Default Grapeseed weed farm layout (6 grow plots + watering table + fertilizer crate).
 */
export const DEFAULT_WEED_FARM_ENTITIES: MapEntity[] = [
  { archetypeName: 'prop_noxes_weed_pot', x: 2220.0, y: 5575.0, z: 53.8, headingDeg: 0 },
  { archetypeName: 'prop_noxes_weed_pot', x: 2222.2, y: 5575.0, z: 53.8, headingDeg: 15 },
  { archetypeName: 'prop_noxes_weed_pot', x: 2224.4, y: 5575.0, z: 53.8, headingDeg: 35 },
  { archetypeName: 'prop_noxes_weed_pot', x: 2220.0, y: 5577.5, z: 53.8, headingDeg: 90 },
  { archetypeName: 'prop_noxes_weed_pot', x: 2222.2, y: 5577.5, z: 53.8, headingDeg: 120 },
  { archetypeName: 'prop_noxes_weed_pot', x: 2224.4, y: 5577.5, z: 53.8, headingDeg: 180 },
  { archetypeName: 'prop_noxes_watering_can', x: 2226.2, y: 5576.2, z: 53.8, headingDeg: 45 },
  { archetypeName: 'prop_noxes_fertilizer_bag', x: 2226.8, y: 5575.2, z: 53.8, headingDeg: 270 },
];

/**
 * End-to-end "One Prompt -> Entire Verified FiveM Feature Bundle" generator:
 *   Lua (server/client/shared) + fxmanifest (DLC_ITYP_REQUEST) + SQL + NUI
 *   + __tests__/weed.test.lua + .ymap.xml + .cwproj CodeWalker companion
 *   + 8 Blender 3D props + 512px transparent inventory icons + Asset Library
 *   + static verification + CfxLua logic & exploit fuzz tests.
 */
export async function buildWeedFeatureBundle(options: {
  bundleId?: string;
  outputDir?: string;
  library?: LocalAssetLibrary;
  entities?: MapEntity[];
} = {}): Promise<FullBundleReport> {
  const bundleId = options.bundleId ?? `bundle_weed_${Date.now()}`;
  const outputDir =
    options.outputDir ?? (await fs.mkdtemp(path.join(os.tmpdir(), 'noxes-bundle-weed-')));
  const library = options.library ?? new LocalAssetLibrary();
  const entities = options.entities ?? DEFAULT_WEED_FARM_ENTITIES;

  await fs.mkdir(outputDir, { recursive: true });
  const reusedAssetSuggestions = await library.search('weed');

  // 1. Build 3D props, LODs, GLB previews, ydr.xml, ytyp.xml, and 512px transparent icons in Blender.
  const assetReport = await runBlenderAssetJob('noxes_weed', WEED_PACK_PRESET, {
    outputDir: path.join(outputDir, 'assets'),
    timeoutMs: 180_000,
  });

  // 2. Generate CodeWalker-ready .ymap.xml + .cwproj + validate placements.
  const mapValidation = validateMapPlacements(entities);
  const ymapXml = generateYmapXml('noxes_weed_farm', entities);
  const cwprojXml = generateCwprojXml(
    'noxes_weed_studio',
    ['stream_xml/noxes_weed_farm.ymap.xml'],
    ['assets/stream_xml/noxes_weed.ytyp.xml'],
  );

  // 3. Generate complete resource code synced to the exact .ymap.xml coordinates.
  const luaCoords = syncEntitiesToLuaConfig(entities);
  const resourceFiles = [
    {
      path: 'fxmanifest.lua',
      content: `fx_version 'cerulean'
game 'gta5'
lua54 'yes'

author 'NOXES Studio'
description 'Full-stack weed growing bundle (code + SQL + NUI + 8 props + icons + ymap)'
version '1.0.0'

ui_page 'web/index.html'

shared_scripts {
    'shared/config.lua',
}
client_scripts {
    'client/main.lua',
}
server_scripts {
    'server/main.lua',
}
files {
    'web/index.html',
    'web/app.js',
}

data_file 'DLC_ITYP_REQUEST' 'stream/noxes_weed.ytyp'
`,
    },
    {
      path: 'shared/config.lua',
      content: `Config = {
    FarmCenter = vector3(2223.0, 5576.2, 53.8),
    MaxDistance = 10.0,
    GrowTimeMs = 60000,
    HarvestYield = 3,
    StageProps = {
        [0] = 'prop_noxes_weed_pot',
        [1] = 'prop_noxes_weed_stage1',
        [2] = 'prop_noxes_weed_stage2',
        [3] = 'prop_noxes_weed_stage3',
        [4] = 'prop_noxes_weed_ready',
    },
    PlacedProps = {
${luaCoords}
    },
}
`,
    },
    {
      path: 'client/main.lua',
      content: `RegisterNUICallback('closeUI', function(_, cb)
    SetNuiFocus(false, false)
    cb({ ok = true })
end)

RegisterCommand('weedui', function()
    SetNuiFocus(true, true)
    SendNUIMessage({ action = 'open', title = 'Weed Farm Status' })
end, false)
`,
    },
    {
      path: 'server/main.lua',
      content: `local plants = {}
local lastAction = {}

local function isNearFarm(src)
    local ped = GetPlayerPed(src)
    if ped == 0 then return false end
    local coords = GetEntityCoords(ped)
    return #(coords - Config.FarmCenter) <= Config.MaxDistance
end

local function checkCooldown(src, ms)
    local now = GetGameTimer()
    if lastAction[src] and (now - lastAction[src]) < ms then return false end
    lastAction[src] = now
    return true
end

RegisterNetEvent('noxes_weed:plant', function(plotId)
    local src = source
    if type(plotId) ~= 'number' or plotId < 1 or plotId > 6 then return end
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
      path: 'install.sql',
      content: `CREATE TABLE IF NOT EXISTS noxes_weed_plants (
    plot_id INT PRIMARY KEY,
    owner_cid VARCHAR(64) NOT NULL,
    stage TINYINT NOT NULL DEFAULT 0,
    watered TINYINT(1) NOT NULL DEFAULT 0,
    planted_at BIGINT NOT NULL
);
`,
    },
    {
      path: 'web/index.html',
      content: `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"><title>NOXES Weed Farm</title></head>
<body>
  <main id="panel">
    <h1>Weed Farm Status</h1>
    <button id="closeBtn">Close</button>
  </main>
  <script src="app.js"></script>
</body>
</html>
`,
    },
    {
      path: 'web/app.js',
      content: `document.getElementById('closeBtn')?.addEventListener('click', () => {
  fetch(\`https://\${GetParentResourceName()}/closeUI\`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({}),
  });
});
`,
    },
    {
      path: '__tests__/weed.test.lua',
      content: `NoxesTest.give_item(1, 'weed_seed', 1)
NoxesTest.trigger_net(1, 'noxes_weed:plant', 1)
assert(NoxesTest.item_count(1, 'weed_seed') == 0, 'seed consumed')
NoxesTest.trigger_net(99, 'noxes_weed:water', 1)
NoxesTest.advance_time(65000)
NoxesTest.trigger_net(99, 'noxes_weed:harvest', 1)
assert(NoxesTest.item_count(1, 'weed_bud') == 0, 'remote steal blocked')
NoxesTest.trigger_net(1, 'noxes_weed:water', 1)
NoxesTest.advance_time(2000)
NoxesTest.trigger_net(1, 'noxes_weed:harvest', 1)
assert(NoxesTest.item_count(1, 'weed_bud') == 3, 'harvest granted 3 buds')
NoxesTest.advance_time(2000)
NoxesTest.trigger_net(1, 'noxes_weed:harvest', 1)
assert(NoxesTest.item_count(1, 'weed_bud') == 3, 'double harvest blocked')
`,
    },
  ];

  // Write resource + map XML + CodeWalker project into bundle directory.
  const writtenFiles: string[] = [];
  for (const rf of resourceFiles) {
    const dest = path.join(outputDir, 'resource', rf.path);
    await fs.mkdir(path.dirname(dest), { recursive: true });
    await fs.writeFile(dest, rf.content, 'utf8');
    writtenFiles.push(`resource/${rf.path}`);
  }
  const ymapPath = path.join(outputDir, 'stream_xml', 'noxes_weed_farm.ymap.xml');
  await fs.mkdir(path.dirname(ymapPath), { recursive: true });
  await fs.writeFile(ymapPath, ymapXml, 'utf8');
  writtenFiles.push('stream_xml/noxes_weed_farm.ymap.xml');

  const cwprojPath = path.join(outputDir, 'noxes_weed_studio.cwproj');
  await fs.writeFile(cwprojPath, cwprojXml, 'utf8');
  writtenFiles.push('noxes_weed_studio.cwproj');

  // 4. Verify static + manifest + Lua/SQL/NUI contracts.
  const staticVerification = await verifyFileSet(resourceFiles, { label: 'noxes_weed' });

  // 5. Execute real CfxLua unit tests + exploit fuzzer.
  const sandboxReport = await runLogicSandbox(resourceFiles, 'both');

  // 6. Index built assets into the reusable library.
  if (assetReport.assets.length > 0) {
    const now = new Date().toISOString();
    await library.upsert(
      assetReport.assets.map((a) => ({
        id: a.itemId,
        name: a.name,
        tags: ['weed', 'farm', 'prop', a.itemId],
        glbPath: a.glbPath,
        ydrXmlPath: a.ydrXmlPath,
        iconPath: a.iconPath,
        createdAt: now,
      })),
    );
  }

  const passed =
    mapValidation.passed &&
    staticVerification.passed &&
    sandboxReport.passed &&
    assetReport.passed;

  const manifest = {
    bundleId,
    serverId: 'studio-bundle',
    title: 'NOXES Weed Full Feature Bundle',
    filesTouched: writtenFiles,
    assets: assetReport.assets.map((a) => ({
      id: a.itemId,
      name: a.name,
      kind: a.itemId.includes('stage') || a.itemId.includes('ready') ? 'prop_stage' : 'prop',
      description: a.name,
      generateIcon: true,
    })),
    passed,
    codewalkerProjectPath: cwprojPath,
    budgets: assetReport.assets.map((a) => a.budget),
  };
  await fs.writeFile(
    path.join(outputDir, 'bundle_manifest.json'),
    JSON.stringify(manifest, null, 2),
    'utf8',
  );

  return {
    bundleId,
    passed,
    outputDir,
    files: writtenFiles,
    mapValidation,
    staticVerification,
    sandboxReport,
    assetReport,
    reusedAssetSuggestions,
    summary: `${passed ? 'PASS' : 'FAIL'} — ${writtenFiles.length} files, ${assetReport.assets.length} Blender props/icons, static=${staticVerification.passed}, sandbox=${sandboxReport.passed}, map=${mapValidation.passed}`,
  };
}

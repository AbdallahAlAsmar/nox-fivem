import { execFile } from 'child_process';
import { promisify } from 'util';
import * as fs from 'fs/promises';
import * as os from 'os';
import * as path from 'path';
import type { StreamingBudgetReport } from '@fivem-ai/shared/protocol';

import {
  getConfiguredAi3dBackend,
  resolveAi3dMesh,
} from './ai3dProviders';
import { runSand3dJob, type Sand3dPreset } from './sand3dService';

const execFileAsync = promisify(execFile);

export const MAX_YTD_BYTES = 16 * 1024 * 1024;
export const MAX_PROP_LOD0_TRIS = 25_000;

export type AssetTemplate =
  | 'weed_pot'
  | 'weed_stage'
  | 'seed_pack'
  | 'watering_can'
  | 'fertilizer_bag'
  | 'generic';

export type ProviderId =
  | 'procedural_blender'
  | 'trellis_cloud_gpu'
  | 'hunyuan3d_cloud_gpu'
  | 'hf_free_spaces'
  | 'cloud_api_fallback';

export interface AssetJobItem {
  id: string;
  name: string;
  label: string;
  template: AssetTemplate;
  description: string;
  stage?: number;
  targetHeightMeters?: number;
  collisionMaterial?: string;
  sourceMeshPath?: string;
  referenceImageUrl?: string;
  generateIcon?: boolean;
  iconSize?: number;
  weightGrams?: number;
}

export interface BuiltAssetResult {
  name: string;
  itemId: string;
  glbPath: string;
  ydrXmlPath: string;
  iconPath: string | null;
  bboxMin: [number, number, number];
  bboxMax: [number, number, number];
  bsCentre: [number, number, number];
  bsRadius: number;
  budget: StreamingBudgetReport;
}

export interface AssetPackReport {
  passed: boolean;
  skipped: boolean;
  packName: string;
  provider: ProviderId;
  blenderVersion: string | null;
  outputDir: string;
  ytypXmlPath: string | null;
  fxManifestSnippet: string;
  oxInventorySnippet: string;
  assets: BuiltAssetResult[];
  summary: string;
}

/**
 * Default end-to-end weed script prop pack:
 * seed pack, grow pot, 4 growth stages (sprout -> ready), watering can, fertilizer bag.
 */
export const WEED_PACK_PRESET: AssetJobItem[] = [
  {
    id: 'weed_seed',
    name: 'prop_noxes_weed_seed',
    label: 'Cannabis Seed Pack',
    template: 'seed_pack',
    description: 'Foil cannabis seed packet with front label and accent stripe',
    targetHeightMeters: 0.19,
    collisionMaterial: 'PLASTIC',
    generateIcon: true,
    weightGrams: 15,
  },
  {
    id: 'weed_pot',
    name: 'prop_noxes_weed_pot',
    label: 'Grow Pot',
    template: 'weed_pot',
    description: 'Terracotta grow pot filled with dark organic soil',
    targetHeightMeters: 0.28,
    collisionMaterial: 'CLAY',
    generateIcon: true,
    weightGrams: 1200,
  },
  {
    id: 'weed_stage1',
    name: 'prop_noxes_weed_stage1',
    label: 'Weed Sprout (Stage 1)',
    template: 'weed_stage',
    stage: 1,
    description: 'Young cannabis sprout in terracotta pot',
    targetHeightMeters: 0.52,
    collisionMaterial: 'CLAY',
    generateIcon: true,
  },
  {
    id: 'weed_stage2',
    name: 'prop_noxes_weed_stage2',
    label: 'Weed Plant (Vegetative)',
    template: 'weed_stage',
    stage: 2,
    description: 'Vegetative cannabis plant with multi-tier fan leaves',
    targetHeightMeters: 0.90,
    collisionMaterial: 'CLAY',
    generateIcon: true,
  },
  {
    id: 'weed_stage3',
    name: 'prop_noxes_weed_stage3',
    label: 'Weed Plant (Flowering)',
    template: 'weed_stage',
    stage: 3,
    description: 'Flowering cannabis plant with emerging buds',
    targetHeightMeters: 1.20,
    collisionMaterial: 'CLAY',
    generateIcon: true,
  },
  {
    id: 'weed_ready',
    name: 'prop_noxes_weed_ready',
    label: 'Weed Plant (Ready to Harvest)',
    template: 'weed_stage',
    stage: 4,
    description: 'Mature harvestable cannabis plant with frosted cola buds and amber pistils',
    targetHeightMeters: 1.45,
    collisionMaterial: 'CLAY',
    generateIcon: true,
  },
  {
    id: 'watering_can',
    name: 'prop_noxes_watering_can',
    label: 'Watering Can',
    template: 'watering_can',
    description: 'Olive metal watering can with brass rose head and ergonomic handles',
    targetHeightMeters: 0.36,
    collisionMaterial: 'METAL_SOLID_SMALL',
    generateIcon: true,
    weightGrams: 800,
  },
  {
    id: 'fertilizer_bag',
    name: 'prop_noxes_fertilizer_bag',
    label: 'Fertilizer Bag',
    template: 'fertilizer_bag',
    description: 'Puffed standing nutrient fertilizer bag with rolled top cuff',
    targetHeightMeters: 0.50,
    collisionMaterial: 'CLOTH',
    generateIcon: true,
    weightGrams: 2000,
  },
];

export function describe3dProviders() {
  return [
    {
      id: 'procedural_blender' as const,
      label: 'Procedural Blender Kit',
      license: 'GPL/MIT (zero API cost)',
      gpuRequired: false,
      ready: true,
      bestFor: 'Grow pots, plant stages, seed packs, cans, fertilizer bags, crates, racks, signs',
    },
    {
      id: 'trellis_cloud_gpu' as const,
      label: 'Microsoft TRELLIS (Cloud GPU)',
      license: 'MIT',
      gpuRequired: true,
      ready: Boolean(process.env.NOXES_TRELLIS_URL),
      bestFor: 'Reference-photo props & custom organic meshes via Noxes GPU worker pool',
    },
    {
      id: 'hunyuan3d_cloud_gpu' as const,
      label: 'Tencent Hunyuan3D (Cloud GPU)',
      license: 'Open Weights',
      gpuRequired: true,
      ready: Boolean(process.env.NOXES_HUNYUAN3D_URL),
      bestFor: 'High-detail multi-view textured props and vehicle base meshes',
    },
    {
      id: 'hf_free_spaces' as const,
      label: 'Free Hugging Face ZeroGPU (Hunyuan3D-2 / TRELLIS)',
      license: 'ZeroGPU Public Free Tier (optional HF_TOKEN)',
      gpuRequired: false,
      ready: true,
      bestFor: 'Zero-cost text-to-3D and image-to-3D GLB generation without paid APIs',
    },
    {
      id: 'cloud_api_fallback' as const,
      label: 'Cloud 3D API Fallback (Meshy/Tripo)',
      license: 'Commercial API',
      gpuRequired: false,
      ready: Boolean(process.env.NOXES_3D_API_KEY),
      bestFor: 'On-demand burst image-to-3D with per-job cost cap',
    },
  ];
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Clean-room CodeWalker/Sollumz-compatible `.ytyp.xml` generator driven by
 * exact Blender bounding-box telemetry (no proprietary CodeWalker DLL needed).
 */
export function generateYtypXml(packName: string, assets: BuiltAssetResult[]): string {
  const safePack = escapeXml(packName);
  const items = assets
    .map((a) => {
      const safeName = escapeXml(a.name);
      return `    <Item type="CBaseArchetypeDef">
      <lodDist value="120.0" />
      <flags value="32" />
      <specialAttribute value="0" />
      <bbMin x="${a.bboxMin[0].toFixed(4)}" y="${a.bboxMin[1].toFixed(4)}" z="${a.bboxMin[2].toFixed(4)}" />
      <bbMax x="${a.bboxMax[0].toFixed(4)}" y="${a.bboxMax[1].toFixed(4)}" z="${a.bboxMax[2].toFixed(4)}" />
      <bsCentre x="${a.bsCentre[0].toFixed(4)}" y="${a.bsCentre[1].toFixed(4)}" z="${a.bsCentre[2].toFixed(4)}" />
      <bsRadius value="${a.bsRadius.toFixed(4)}" />
      <hdTextureDist value="60.0" />
      <name>${safeName}</name>
      <textureDictionary>${safeName}</textureDictionary>
      <clipDictionary />
      <drawableDictionary />
      <physicsDictionary>${safeName}</physicsDictionary>
      <assetType>ASSET_TYPE_DRAWABLE</assetType>
      <assetName>${safeName}</assetName>
      <extensions />
    </Item>`;
    })
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<CMapTypes>
  <extensions />
  <archetypes>
${items}
  </archetypes>
  <name>${safePack}</name>
  <dependencies />
  <compositeEntityTypes />
</CMapTypes>
`;
}

export function generateAssetFxManifest(packName: string): string {
  return `fx_version 'cerulean'
game 'gta5'

author 'NOXES Studio'
description 'Auto-generated prop pack: ${packName}'
version '1.0.0'

files {
    'stream/${packName}.ytyp',
    'web/images/*.png',
}

data_file 'DLC_ITYP_REQUEST' 'stream/${packName}.ytyp'
`;
}

export function generateOxInventoryItems(specs: AssetJobItem[]): string {
  const entries = specs
    .filter((s) => s.generateIcon !== false)
    .map((s) => {
      const weight = s.weightGrams ?? 100;
      return `    ['${s.id}'] = {
        label = '${s.label.replace(/'/g, "\\'")}',
        weight = ${weight},
        stack = true,
        close = true,
        description = '${s.description.replace(/'/g, "\\'")}',
        client = {
            image = '${s.name}.png',
        },
    },`;
    })
    .join('\n');

  return `-- Auto-generated by NOXES Studio (copy into ox_inventory/data/items.lua)
return {
${entries}
}
`;
}

export function checkAssetBudgets(budgets: StreamingBudgetReport[]) {
  const violations: Array<{ assetName: string; warnings: string[] }> = [];
  for (const b of budgets) {
    const warnings = [...(b.warnings ?? [])];
    if (b.ytdBytes > MAX_YTD_BYTES) {
      warnings.push(`YTD size ${(b.ytdBytes / (1024 * 1024)).toFixed(1)} MiB exceeds 16 MiB FiveM threshold`);
    }
    if (b.lodTriangles.lod0 > MAX_PROP_LOD0_TRIS) {
      warnings.push(`LOD0 triangles ${b.lodTriangles.lod0} exceeds ${MAX_PROP_LOD0_TRIS} prop budget`);
    }
    if (!b.hasCollision) {
      warnings.push('Missing collision bounds (.ybn / embedded collision)');
    }
    if (!b.hasMipmaps) {
      warnings.push('Textures missing mipmaps (causes shimmering & streaming overhead)');
    }
    if (warnings.length > 0) {
      violations.push({ assetName: b.assetName, warnings });
    }
  }
  return {
    passed: violations.length === 0,
    checked: budgets.length,
    violations,
  };
}

async function findBlender(): Promise<string | null> {
  const candidates = [
    process.env.NOXES_BLENDER_BIN || '',
    'D:\\NoxesTools\\blender\\blender.exe',
    'blender',
  ].filter(Boolean);

  for (const c of candidates) {
    if (c.includes(path.sep) || c.includes('/')) {
      try {
        await fs.access(c);
        return c;
      } catch {
        continue;
      }
    }
    const locator = process.platform === 'win32' ? 'where' : 'which';
    try {
      const { stdout } = await execFileAsync(locator, [c], { timeout: 5000 });
      const first = stdout.split(/\r?\n/)[0]?.trim();
      if (first) return first;
    } catch {
      // try next
    }
  }
  return null;
}

async function findWorkerScript(): Promise<string | null> {
  const candidates = [
    '/opt/noxes/blender/noxes_asset_worker.py',
    path.resolve(process.cwd(), '../cloud-worker/blender/noxes_asset_worker.py'),
    path.resolve(process.cwd(), 'apps/cloud-worker/blender/noxes_asset_worker.py'),
  ];
  for (const p of candidates) {
    try {
      await fs.access(p);
      return p;
    } catch {
      // continue
    }
  }
  return null;
}

function pickSand3dPreset(item: AssetJobItem): Sand3dPreset | null {
  if (item.template === 'watering_can') return 'watering_can_pro';
  if (item.template === 'seed_pack') return 'seed_pack';
  if (item.template === 'fertilizer_bag') return 'fertilizer_bag';
  if (item.template === 'weed_stage') {
    if (item.stage === 1) return 'weed_stage1';
    if (item.stage === 2) return 'weed_stage2';
    if (item.stage === 3) return 'weed_stage3';
    if (item.stage === 4) return 'weed_plant_mature';
  }
  return null;
}

export async function runBlenderAssetJob(
  packName: string,
  specs: AssetJobItem[],
  options: { outputDir?: string; timeoutMs?: number } = {},
): Promise<AssetPackReport> {
  const safePack = packName.replace(/[^a-zA-Z0-9_-]/g, '_') || 'noxes_props';
  const outputDir =
    options.outputDir || (await fs.mkdtemp(path.join(os.tmpdir(), `noxes-assets-${safePack}-`)));
  await fs.mkdir(outputDir, { recursive: true });

  const blender = await findBlender();
  const worker = await findWorkerScript();
  const fxManifestSnippet = generateAssetFxManifest(safePack);
  const oxInventorySnippet = generateOxInventoryItems(specs);

  // If an AI 3D provider (TRELLIS / Hunyuan3D / Cloud 3D API) is configured and
  // the asset requests custom photo/prompt generation, fetch the GLB first and
  // pass it into Blender's Game-Ready Auto-Processor as `sourceMeshPath`.
  const resolvedProvider = getConfiguredAi3dBackend();
  const enrichedSpecs: AssetJobItem[] = [];
  for (const item of specs) {
    if (!item.sourceMeshPath && item.referenceImageUrl && resolvedProvider !== 'procedural_blender') {
      const meshRes = await resolveAi3dMesh({
        assetName: item.name,
        prompt: item.description,
        referenceImageUrl: item.referenceImageUrl,
        preferredBackend: resolvedProvider,
        outputDir: path.join(outputDir, 'ai_raw_glb'),
      });
      enrichedSpecs.push(
        meshRes.glbPath ? { ...item, sourceMeshPath: meshRes.glbPath } : item,
      );
      continue;
    }

    const sandPreset = !item.sourceMeshPath ? pickSand3dPreset(item) : null;
    if (sandPreset) {
      const sandRes = await runSand3dJob({
        assetName: item.name,
        preset: sandPreset,
        renderIcon: false,
        outputDir: path.join(outputDir, 'sand3d_src', item.id),
      });
      if (!sandRes.skipped && sandRes.passed && sandRes.glbPath) {
        enrichedSpecs.push({ ...item, sourceMeshPath: sandRes.glbPath });
        continue;
      }
    }

    enrichedSpecs.push(item);
  }

  if (!blender || !worker) {
    return {
      passed: true,
      skipped: true,
      packName: safePack,
      provider: resolvedProvider,
      blenderVersion: null,
      outputDir,
      ytypXmlPath: null,
      fxManifestSnippet,
      oxInventorySnippet,
      assets: [],
      summary: 'Blender worker unavailable locally (executes in Noxes Cloud Blender pool).',
    };
  }

  const jobFile = path.join(outputDir, 'job.json');
  await fs.writeFile(
    jobFile,
    JSON.stringify({ packName: safePack, outputDir, assets: enrichedSpecs }, null, 2),
    'utf8',
  );

  await execFileAsync(
    blender,
    ['--background', '--python', worker, '--', jobFile],
    {
      timeout: options.timeoutMs ?? 120_000,
      maxBuffer: 4 * 1024 * 1024,
    },
  );

  const reportRaw = await fs.readFile(path.join(outputDir, 'asset_report.json'), 'utf8');
  const parsed = JSON.parse(reportRaw) as {
    passed: boolean;
    blenderVersion: string;
    assets: BuiltAssetResult[];
  };

  const ytypXml = generateYtypXml(safePack, parsed.assets);
  const ytypDir = path.join(outputDir, 'stream_xml');
  await fs.mkdir(ytypDir, { recursive: true });
  const ytypXmlPath = path.join(ytypDir, `${safePack}.ytyp.xml`);
  await fs.writeFile(ytypXmlPath, ytypXml, 'utf8');
  await fs.writeFile(path.join(outputDir, 'fxmanifest.lua'), fxManifestSnippet, 'utf8');
  await fs.writeFile(path.join(outputDir, 'ox_inventory_items.lua'), oxInventorySnippet, 'utf8');

  const budgetCheck = checkAssetBudgets(parsed.assets.map((a) => a.budget));
  return {
    passed: Boolean(parsed.passed) && budgetCheck.passed,
    skipped: false,
    packName: safePack,
    provider: 'procedural_blender',
    blenderVersion: parsed.blenderVersion,
    outputDir,
    ytypXmlPath,
    fxManifestSnippet,
    oxInventorySnippet,
    assets: parsed.assets,
    summary: `${budgetCheck.passed ? 'PASS' : 'FAIL'} — built ${parsed.assets.length} prop(s) + icons + ${safePack}.ytyp.xml in Blender ${parsed.blenderVersion}`,
  };
}

import { execFile } from 'child_process';
import { promisify } from 'util';
import * as fs from 'fs/promises';
import * as os from 'os';
import * as path from 'path';
import { queryAwesomeBlenderCatalog } from './awesomeBlenderCatalog';

const execFileAsync = promisify(execFile);

export type AssetCategory = 'weapon' | 'prop' | 'vehicle' | 'vegetation' | 'environment' | 'general';
export type Sand3dPreset =
  | 'tactical_smg'
  | 'watering_can_pro'
  | 'weapon_crate'
  | 'weed_stage1'
  | 'weed_stage2'
  | 'weed_stage3'
  | 'weed_plant_mature'
  | 'seed_pack'
  | 'fertilizer_bag'
  | 'grow_rack';

export interface Sand3dJobRequest {
  assetName: string;
  preset?: Sand3dPreset;
  code?: string;
  texturePx?: number;
  renderIcon?: boolean;
  outputDir?: string;
}

export interface Sand3dJobReport {
  passed: boolean;
  skipped: boolean;
  assetName: string;
  preset: string | null;
  glbPath: string | null;
  iconPath: string | null;
  frontIconPath?: string | null;
  budget: Record<string, unknown> | null;
  summary: string;
}

const FORBIDDEN_PATTERNS: Array<{ pattern: RegExp; reason: string }> = [
  { pattern: /\bimport\s+(os|sys|subprocess|shutil|socket|urllib|http|pathlib|ctypes|bpy|bmesh)\b/, reason: 'Disallowed import (only sand3d, math, numpy allowed).' },
  { pattern: /\bfrom\s+(os|sys|subprocess|shutil|socket|urllib|http|pathlib|ctypes|bpy|bmesh)\b/, reason: 'Disallowed from-import.' },
  { pattern: /\b(open|exec|eval|compile|__import__|input|getattr|setattr|delattr)\s*\(/, reason: 'Forbidden builtin call.' },
  { pattern: /\b__[a-zA-Z0-9_]+__\b/, reason: 'Disallowed dunder attribute access.' },
];

export function validateSand3dProgram(code: string): { valid: boolean; errors: string[] } {
  const trimmed = code.trim();
  if (!trimmed) {
    return { valid: false, errors: ['sand3d program code is empty.'] };
  }
  if (trimmed.length > 40_000) {
    return { valid: false, errors: ['sand3d program exceeds 40 KB safety limit.'] };
  }
  const errors: string[] = [];
  for (const rule of FORBIDDEN_PATTERNS) {
    if (rule.pattern.test(trimmed)) {
      errors.push(rule.reason);
    }
  }
  if (!/\bimport\s+sand3d\b|\bfrom\s+sand3d\b/.test(trimmed)) {
    errors.push('Program must import sand3d (e.g. `import sand3d as s3d`).');
  }
  return { valid: errors.length === 0, errors };
}

function resolveFirstExisting(candidates: string[]): Promise<string | null> {
  return (async () => {
    for (const c of candidates) {
      if (!c) continue;
      try {
        await fs.access(c);
        return c;
      } catch {
        // try next
      }
    }
    return null;
  })();
}

function routeSkillsForCategory(category: AssetCategory): {
  skills: string[];
  sand3dGuides: string[];
} {
  switch (category) {
    case 'weapon':
      return {
        skills: ['blender-director', 'hard-surface', 'uv-workflow', 'materials', 'texture-workflow', 'lod-pipeline', 'asset-optimization'],
        sand3dGuides: ['textures', 'surface-colour-weathering', 'resolution'],
      };
    case 'vehicle':
      return {
        skills: ['blender-director', 'vehicle-artist', 'hard-surface', 'uv-workflow', 'materials', 'lod-pipeline', 'collision-proxy'],
        sand3dGuides: ['textures', 'glass-ice-crystals', 'resolution'],
      };
    case 'vegetation':
      return {
        skills: ['blender-director', 'vegetation-artist', 'materials', 'texture-workflow', 'lod-pipeline'],
        sand3dGuides: ['trees-vegetation', 'organic-forms', 'textures', 'surface-colour-weathering'],
      };
    case 'environment':
      return {
        skills: ['blender-director', 'environment-artist', 'uv-workflow', 'materials', 'collision-proxy', 'export-pipeline'],
        sand3dGuides: ['terrain-ground', 'water', 'textures', 'resolution'],
      };
    case 'prop':
      return {
        skills: ['blender-director', 'prop-artist', 'hard-surface', 'uv-workflow', 'materials', 'texture-workflow', 'collision-proxy', 'qa-review'],
        sand3dGuides: ['textures', 'surface-colour-weathering', 'resolution'],
      };
    default:
      return {
        skills: ['blender-director', 'prop-artist', 'materials', 'uv-workflow', 'qa-review'],
        sand3dGuides: ['textures', 'resolution'],
      };
  }
}

async function readTextIfExists(filePath: string, maxChars: number): Promise<string | null> {
  try {
    const raw = await fs.readFile(filePath, 'utf8');
    return raw.length > maxChars ? raw.slice(0, maxChars) + '\n... [truncated]' : raw;
  } catch {
    return null;
  }
}

/**
 * Return routed MIT `blender-skills` guidance + Apache-2.0 `sand3d` API / task
 * guides + CC0 `awesome-blender` PBR/HDRI library references so the LLM writes
 * genuinely textured, beveled, UV-unwrapped, game-budgeted FiveM 3D models.
 */
export async function get3dSkillContext(
  category: AssetCategory,
  includeFullApi = false,
): Promise<{
  category: AssetCategory;
  skillsLoaded: string[];
  skillSummaries: Array<{ name: string; excerpt: string }>;
  sand3dGuides: Array<{ name: string; content: string }>;
  sand3dApiSummary: string | null;
  cc0TextureSources: ReturnType<typeof queryAwesomeBlenderCatalog>;
  availablePresets: Sand3dPreset[];
}> {
  const { skills, sand3dGuides } = routeSkillsForCategory(category);
  const skillsRoot = await resolveFirstExisting([
    '/opt/noxes/blender-skills',
    path.resolve(process.cwd(), '../cloud-worker/blender-skills'),
    path.resolve(process.cwd(), 'apps/cloud-worker/blender-skills'),
    'D:\\NoxesTools\\vendor-3d-refs\\blender-skills\\.claude\\skills',
  ]);
  const sandDocsRoot = await resolveFirstExisting([
    '/opt/noxes/sand3d-docs',
    path.resolve(process.cwd(), '../cloud-worker/sand3d-docs'),
    path.resolve(process.cwd(), 'apps/cloud-worker/sand3d-docs'),
    'D:\\NoxesTools\\vendor-3d-refs\\sand3d\\docs',
  ]);

  const skillSummaries: Array<{ name: string; excerpt: string }> = [];
  if (skillsRoot) {
    for (const s of skills) {
      const content = await readTextIfExists(path.join(skillsRoot, s, 'SKILL.md'), 2200);
      if (content) skillSummaries.push({ name: s, excerpt: content });
    }
  }

  const guidesOut: Array<{ name: string; content: string }> = [];
  let sand3dApiSummary: string | null = null;
  if (sandDocsRoot) {
    for (const g of sand3dGuides) {
      const txt = await readTextIfExists(path.join(sandDocsRoot, 'guides', `${g}.md`), 2500);
      if (txt) guidesOut.push({ name: g, content: txt });
    }
    sand3dApiSummary = await readTextIfExists(
      path.join(sandDocsRoot, 'api.md'),
      includeFullApi ? 18_000 : 4500,
    );
  }

  return {
    category,
    skillsLoaded: skillSummaries.map((s) => s.name),
    skillSummaries,
    sand3dGuides: guidesOut,
    sand3dApiSummary,
    cc0TextureSources: queryAwesomeBlenderCatalog('pbr_texture'),
    availablePresets: [
      'tactical_smg',
      'watering_can_pro',
      'weapon_crate',
      'weed_stage1',
      'weed_stage2',
      'weed_stage3',
      'weed_plant_mature',
      'seed_pack',
      'fertilizer_bag',
      'grow_rack',
    ],
  };
}

/**
 * Execute an Apache-2.0 `sand3d` modeling job (built-in preset OR validated
 * custom sand3d program) on `bpy 4.5 LTS` / `5.2 LTS` with baked PBR textures.
 */
export async function runSand3dJob(req: Sand3dJobRequest): Promise<Sand3dJobReport> {
  if (!req.preset && !req.code) {
    return {
      passed: false,
      skipped: false,
      assetName: req.assetName,
      preset: null,
      glbPath: null,
      iconPath: null,
      budget: null,
      summary: 'Provide either a preset (tactical_smg, watering_can_pro, weapon_crate, weed_plant_mature) or sand3d Python code.',
    };
  }

  if (req.code) {
    const check = validateSand3dProgram(req.code);
    if (!check.valid) {
      return {
        passed: false,
        skipped: false,
        assetName: req.assetName,
        preset: null,
        glbPath: null,
        iconPath: null,
        budget: null,
        summary: `Rejected unsafe sand3d program: ${check.errors.join(' ')}`,
      };
    }
  }

  const pyBin = await resolveFirstExisting([
    process.env.NOXES_SAND3D_PYTHON || '',
    '/opt/noxes/sand3d-venv/bin/python',
    'D:\\NoxesTools\\sand3d-venv\\Scripts\\python.exe',
  ]);
  const workerPath = await resolveFirstExisting([
    '/opt/noxes/blender/noxes_sand3d_worker.py',
    path.resolve(process.cwd(), '../cloud-worker/blender/noxes_sand3d_worker.py'),
    path.resolve(process.cwd(), 'apps/cloud-worker/blender/noxes_sand3d_worker.py'),
  ]);

  if (!pyBin || !workerPath) {
    return {
      passed: true,
      skipped: true,
      assetName: req.assetName,
      preset: req.preset ?? null,
      glbPath: null,
      iconPath: null,
      budget: null,
      summary:
        'sand3d worker runtime not installed on this host (install sand3d on bpy 4.5 LTS / 5.2 LTS worker node).',
    };
  }

  const outputDir = req.outputDir || (await fs.mkdtemp(path.join(os.tmpdir(), 'noxes-sand3d-')));
  await fs.mkdir(outputDir, { recursive: true });
  const jobPath = path.join(outputDir, 'sand3d_job.json');
  await fs.writeFile(
    jobPath,
    JSON.stringify(
      {
        assetName: req.assetName,
        preset: req.preset ?? null,
        code: req.code ?? null,
        texturePx: req.texturePx ?? 512,
        renderIcon: req.renderIcon !== false,
        outputDir,
      },
      null,
      2,
    ),
    'utf8',
  );

  try {
    await execFileAsync(pyBin, [workerPath, jobPath], {
      timeout: 120_000,
      maxBuffer: 6 * 1024 * 1024,
    });
    const report = JSON.parse(
      await fs.readFile(path.join(outputDir, 'sand3d_report.json'), 'utf8'),
    ) as {
      passed: boolean;
      assetName: string;
      preset: string | null;
      glbPath: string | null;
      iconPath: string | null;
      frontIconPath?: string | null;
      budget: Record<string, unknown> | null;
    };
    const tris = Number(report.budget?.lod0Triangles ?? 0);
    const bytes = Number(report.budget?.glbBytes ?? 0);
    return {
      passed: Boolean(report.passed),
      skipped: false,
      assetName: report.assetName,
      preset: report.preset ?? null,
      glbPath: report.glbPath ?? null,
      iconPath: report.iconPath ?? null,
      frontIconPath: report.frontIconPath ?? null,
      budget: report.budget ?? null,
      summary: `Built sand3d PBR model '${report.assetName}' (${tris} tris, ${(bytes / 1024).toFixed(1)} KB GLB).`,
    };
  } catch (err: any) {
    return {
      passed: false,
      skipped: false,
      assetName: req.assetName,
      preset: req.preset ?? null,
      glbPath: null,
      iconPath: null,
      budget: null,
      summary: `sand3d build failed: ${err?.stderr || err?.message || String(err)}`.slice(0, 600),
    };
  }
}

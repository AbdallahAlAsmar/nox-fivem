import { describe, expect, it } from 'vitest';
import {
  get3dSkillContext,
  validateSand3dProgram,
} from './src/assets/sand3dService';
import { queryAwesomeBlenderCatalog } from './src/assets/awesomeBlenderCatalog';
import { getScenarioBridgeStatus } from './src/assets/scenarioAdapter';
import {
  generateReferenceImageFor3d,
  getConfiguredAi3dBackend,
  resolveAi3dMesh,
} from './src/assets/ai3dProviders';
import { describe3dProviders } from './src/assets/assetPipeline';

describe('3D skills, sand3d, awesome-blender, and Scenario integration', () => {
  it('routes MIT blender-skills + Apache-2.0 sand3d guides for weapons and vegetation', async () => {
    const weapon = await get3dSkillContext('weapon');
    expect(weapon.skillsLoaded).toContain('blender-director');
    expect(weapon.skillsLoaded).toContain('hard-surface');
    expect(weapon.skillsLoaded).toContain('materials');
    expect(weapon.sand3dGuides.some((g) => g.name === 'textures')).toBe(true);
    expect(weapon.sand3dApiSummary).toContain('extrude');
    expect(weapon.availablePresets).toContain('tactical_smg');

    const plant = await get3dSkillContext('vegetation');
    expect(plant.skillsLoaded).toContain('vegetation-artist');
    expect(plant.sand3dGuides.some((g) => g.name === 'trees-vegetation')).toBe(true);
  });

  it('validates sand3d programs and blocks unsafe imports/calls', () => {
    const good = `
import sand3d as s3d
def build():
    p = s3d.extrude("box", s3d.rect(40, 20, r=3), 10)
    s3d.material(p, "brushed_steel")
    return p
`;
    expect(validateSand3dProgram(good).valid).toBe(true);
    expect(validateSand3dProgram('import os\nimport sand3d as s3d').valid).toBe(false);
    expect(validateSand3dProgram('import sand3d as s3d\nopen("/etc/passwd")').valid).toBe(false);
    expect(validateSand3dProgram('import bpy\nimport sand3d as s3d').valid).toBe(false);
    expect(validateSand3dProgram('def build(): return 1').valid).toBe(false);
  });

  it('queries CC0-1.0 awesome-blender texture and HDRI sources', () => {
    const textures = queryAwesomeBlenderCatalog('pbr_texture');
    expect(textures.length).toBeGreaterThanOrEqual(5);
    expect(textures.some((t) => t.id === 'ambientcg')).toBe(true);
    expect(textures.some((t) => t.id === 'poly-haven-textures')).toBe(true);

    const hdris = queryAwesomeBlenderCatalog('hdri');
    expect(hdris.some((t) => t.id === 'poly-haven-hdris')).toBe(true);
  });

  it('keeps Scenario adapter GPL-free and rejects unsafe remote http URLs', async () => {
    const prev = process.env.NOXES_SCENARIO_MCP_URL;
    try {
      delete process.env.NOXES_SCENARIO_MCP_URL;
      const offline = await getScenarioBridgeStatus();
      expect(offline.reachable).toBe(false);
      expect(offline.workflowHints.some((h) => h.includes('estimate_cost'))).toBe(true);

      process.env.NOXES_SCENARIO_MCP_URL = 'http://evil.example.com/mcp';
      const rejected = await getScenarioBridgeStatus();
      expect(rejected.configured).toBe(false);
      expect(rejected.note).toContain('unsafe');
    } finally {
      if (prev === undefined) delete process.env.NOXES_SCENARIO_MCP_URL;
      else process.env.NOXES_SCENARIO_MCP_URL = prev;
    }
  });

  it('registers free Hugging Face ZeroGPU 3D provider and enforces https:// guard', async () => {
    const providers = describe3dProviders();
    expect(providers.some((p) => p.id === 'hf_free_spaces' && p.ready)).toBe(true);

    const prevSpace = process.env.NOXES_HF_IMG3D_SPACE_URL;
    const prevEnabled = process.env.NOXES_FREE_3D_ENABLED;
    try {
      process.env.NOXES_FREE_3D_ENABLED = '1';
      expect(getConfiguredAi3dBackend()).toBe('hf_free_spaces');

      process.env.NOXES_HF_IMG3D_SPACE_URL = 'http://insecure.example.com';
      const res = await resolveAi3dMesh({
        assetName: 'test_prop',
        prompt: 'tactical crate',
        referenceImageUrl: 'https://example.com/ref.png',
        preferredBackend: 'hf_free_spaces',
        outputDir: 'D:\\NoxesTools\\demo-sand3d\\_test_hf',
      });
      expect(res.usedFallback).toBe(true);
      expect(res.backend).toBe('procedural_blender');
      expect(res.note).toContain('https://');
    } finally {
      if (prevSpace === undefined) delete process.env.NOXES_HF_IMG3D_SPACE_URL;
      else process.env.NOXES_HF_IMG3D_SPACE_URL = prevSpace;
      if (prevEnabled === undefined) delete process.env.NOXES_FREE_3D_ENABLED;
      else process.env.NOXES_FREE_3D_ENABLED = prevEnabled;
    }
  });

  it('prepares a zero-cost studio reference image for 2-stage Image-to-3D', async () => {
    const prevGemini = process.env.GEMINI_API_KEY;
    const prevFlux = process.env.NOXES_HF_FLUX_SPACE_URL;
    try {
      delete process.env.GEMINI_API_KEY;
      process.env.NOXES_HF_FLUX_SPACE_URL = 'http://insecure.example.com';
      const ref = await generateReferenceImageFor3d({
        prompt: 'tactical submachine gun with polymer handguard',
        assetName: 'mp5_ref_test',
        outputDir: 'D:\\NoxesTools\\demo-sand3d\\_test_ref',
      });
      expect(ref.provider).toBe('pollinations_free');
      expect(ref.imageUrl).toContain('https://image.pollinations.ai/prompt/');
      expect(ref.imageUrl).toContain('nologo=true');
    } finally {
      if (prevGemini !== undefined) process.env.GEMINI_API_KEY = prevGemini;
      if (prevFlux === undefined) delete process.env.NOXES_HF_FLUX_SPACE_URL;
      else process.env.NOXES_HF_FLUX_SPACE_URL = prevFlux;
    }
  });
});

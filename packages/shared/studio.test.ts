import { describe, expect, it } from 'vitest';
import {
  STUDIO_PROTOCOL_VERSION,
  AssetManifestItemSchema,
  BundleChangeSchema,
  CloudJobRequestSchema,
  StreamingBudgetReportSchema,
  VerificationReportSchema,
} from './src/protocol';

describe('Studio v2 protocol schemas', () => {
  it('exports additive studio protocol version', () => {
    expect(STUDIO_PROTOCOL_VERSION).toBe('2026-12.v2');
  });

  it('validates a cloud verification job request', () => {
    const parsed = CloudJobRequestSchema.parse({
      jobId: 'job_001',
      serverId: 'srv_001',
      kind: 'verify.bundle',
      target: 'cloud_cpu',
      payload: { resourceName: 'noxes_weed' },
      maxCostUsd: 0.25,
    });
    expect(parsed.target).toBe('cloud_cpu');
  });

  it('validates a weed script multi-stage prop bundle', () => {
    const asset = AssetManifestItemSchema.parse({
      id: 'weed_stage_3',
      name: 'prop_noxes_weed_ready',
      kind: 'prop_stage',
      description: 'Harvestable cannabis plant in terracotta pot',
      stage: 3,
      targetHeightMeters: 1.4,
      lodTargets: [4000, 1500, 500],
      generateIcon: true,
      collisionMaterial: 'WOOD_SOLID_SMALL',
    });

    const budget = StreamingBudgetReportSchema.parse({
      assetName: asset.name,
      ytdBytes: 2 * 1024 * 1024,
      ytdOver16Mb: false,
      hasMipmaps: true,
      hasCollision: true,
      lodTriangles: { lod0: 3800, lod1: 1400, lod2: 450 },
      passed: true,
      warnings: [],
    });

    const report = VerificationReportSchema.parse({
      resourcePath: 'resources/noxes_weed',
      passed: true,
      escrowProtected: false,
      checks: [{ name: 'cfxlua_static', passed: true, skipped: false, durationMs: 12, summary: 'OK' }],
      diagnostics: [],
      summary: 'PASS — 0 error(s), 0 warning(s)',
      durationMs: 18,
    });

    const bundle = BundleChangeSchema.parse({
      bundleId: 'bundle_weed_001',
      serverId: 'srv_001',
      title: 'Weed growing script + 4-stage props + icons',
      filesTouched: ['resources/noxes_weed/fxmanifest.lua', 'resources/noxes_weed/server/main.lua'],
      assets: [asset],
      verification: report,
      budgets: [budget],
      gitCheckpointSha: 'abcdef1234',
    });

    expect(bundle.assets).toHaveLength(1);
    expect(bundle.budgets[0].ytdOver16Mb).toBe(false);
  });

  it('rejects unsafe git checkpoint SHA formats in BundleChange', () => {
    expect(() =>
      BundleChangeSchema.parse({
        bundleId: 'b1',
        serverId: 's1',
        title: 'Bad sha',
        filesTouched: [],
        gitCheckpointSha: '--upload-pack',
      })
    ).toThrow();
  });
});

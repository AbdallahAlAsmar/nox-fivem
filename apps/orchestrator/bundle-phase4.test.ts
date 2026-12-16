import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import {
  generateCwprojXml,
  generateYmapXml,
  parseYmapXml,
  syncEntitiesToLuaConfig,
  validateMapPlacements,
} from './src/maps/mapSync';
import {
  LocalAssetLibrary,
  buildWeedFeatureBundle,
} from './src/bundles/bundleEngine';
import { verifyFileSet } from './src/verify/verifyService';

describe('Phase 4 CodeWalker XML sync & validation', () => {
  it('roundtrips .ymap.xml <-> Lua vector4 config and catches map issues', () => {
    const entities = [
      { archetypeName: 'prop_noxes_weed_pot', x: 2220, y: 5575, z: 53.8, headingDeg: 90 },
      { archetypeName: 'prop_noxes_weed_pot', x: 2220.1, y: 5575, z: 53.8, headingDeg: 0 }, // overlap
      { archetypeName: 'prop_noxes_watering_can', x: 2225, y: 5575, z: 70.0, headingDeg: 180 }, // floating outlier
      { archetypeName: 'prop_noxes_oob', x: 9500, y: 0, z: 10 }, // out of bounds
    ];
    const xml = generateYmapXml('noxes_test', entities);
    const parsed = parseYmapXml(xml);
    expect(parsed).toHaveLength(4);
    expect(Math.round(parsed[0].headingDeg ?? 0)).toBe(90);

    const validation = validateMapPlacements(parsed);
    expect(validation.passed).toBe(false);
    const rules = new Set(validation.issues.map((i) => i.rule));
    expect(rules.has('map.overlap')).toBe(true);
    expect(rules.has('map.floating_outlier')).toBe(true);
    expect(rules.has('map.out_of_bounds')).toBe(true);

    const lua = syncEntitiesToLuaConfig(parsed.slice(0, 1));
    expect(lua).toContain('vector4(2220.00, 5575.00, 53.80, 90.00)');

    const cwproj = generateCwprojXml('studio', ['stream_xml/noxes_test.ymap.xml'], ['stream_xml/noxes.ytyp.xml']);
    expect(cwproj).toContain('<CodeWalkerProject>');
    expect(cwproj).toContain('noxes_test.ymap.xml');
  });
});

describe('Phase 4 dev-bridge & full Weed Feature Bundle', () => {
  it('passes static verification on noxes_dev_bridge staging resource', async () => {
    const base = path.resolve(process.cwd(), '../cloud-worker/dev-bridge/noxes_dev_bridge');
    const files = [
      'fxmanifest.lua',
      'server/main.lua',
      'client/main.lua',
    ].map((rel) => ({ path: rel, content: fs.readFileSync(path.join(base, rel), 'utf8') }));

    const report = await verifyFileSet(files, { label: 'noxes_dev_bridge' });
    expect(report.passed, JSON.stringify(report.diagnostics)).toBe(true);
  });

  it(
    'builds the ENTIRE Weed Feature Bundle end-to-end and populates Asset Reuse Library',
    async () => {
      const outDir = 'D:\\NoxesTools\\demo-weed-bundle';
      const libPath = path.join(outDir, 'asset-library.json');
      const library = new LocalAssetLibrary(libPath);

      const report = await buildWeedFeatureBundle({
        bundleId: 'bundle_weed_phase4_proof',
        outputDir: outDir,
        library,
      });

      expect(report.passed, JSON.stringify({
        summary: report.summary,
        static: report.staticVerification.diagnostics,
        sandbox: report.sandboxReport.diagnostics,
        map: report.mapValidation.issues,
      })).toBe(true);
      expect(report.staticVerification.passed).toBe(true);
      expect(report.sandboxReport.passed).toBe(true);
      expect(report.sandboxReport.testsPassed).toBe(1);
      expect(report.sandboxReport.exploitFindings).toBe(0);
      expect(report.mapValidation.passed).toBe(true);
      expect(report.mapValidation.issues).toHaveLength(0);
      expect(fs.existsSync(path.join(outDir, 'bundle_manifest.json'))).toBe(true);
      expect(fs.existsSync(path.join(outDir, 'noxes_weed_studio.cwproj'))).toBe(true);
      expect(fs.existsSync(path.join(outDir, 'stream_xml/noxes_weed_farm.ymap.xml'))).toBe(true);

      if (!report.assetReport.skipped) {
        expect(report.assetReport.assets).toHaveLength(8);
        const reuseHits = await library.search('watering_can');
        expect(reuseHits).toHaveLength(1);
        expect(reuseHits[0].name).toBe('prop_noxes_watering_can');
      }
    },
    180_000,
  );
});

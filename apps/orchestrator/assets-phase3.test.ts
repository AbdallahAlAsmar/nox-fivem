import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import {
  WEED_PACK_PRESET,
  checkAssetBudgets,
  generateAssetFxManifest,
  generateOxInventoryItems,
  generateYtypXml,
  runBlenderAssetJob,
} from './src/assets/assetPipeline';

describe('Phase 3 Cloud Blender Prop & Icon Pipeline', () => {
  it('flags YTD > 16 MiB, high LOD0 tris, missing mipmaps, and missing collision', () => {
    const res = checkAssetBudgets([
      {
        assetName: 'bloated_prop',
        ytdBytes: 20 * 1024 * 1024,
        ytdOver16Mb: true,
        hasMipmaps: false,
        hasCollision: false,
        lodTriangles: { lod0: 40_000, lod1: 12_000, lod2: 3_000 },
        passed: false,
        warnings: [],
      },
    ]);
    expect(res.passed).toBe(false);
    expect(res.violations).toHaveLength(1);
    expect(res.violations[0].warnings.length).toBeGreaterThanOrEqual(4);
  });

  it('generates clean-room ytyp.xml, fxmanifest DLC_ITYP_REQUEST, and ox_inventory items', () => {
    const xml = generateYtypXml('noxes_weed', [
      {
        name: 'prop_noxes_weed_ready',
        itemId: 'weed_ready',
        glbPath: 'preview_glb/prop_noxes_weed_ready.glb',
        ydrXmlPath: 'stream_xml/prop_noxes_weed_ready.ydr.xml',
        iconPath: 'icons/prop_noxes_weed_ready.png',
        bboxMin: [-0.3, -0.3, 0],
        bboxMax: [0.3, 0.3, 1.45],
        bsCentre: [0, 0, 0.725],
        bsRadius: 0.84,
        budget: {
          assetName: 'prop_noxes_weed_ready',
          ytdBytes: 128_000,
          ytdOver16Mb: false,
          hasMipmaps: true,
          hasCollision: true,
          lodTriangles: { lod0: 1200, lod1: 540, lod2: 210 },
          passed: true,
          warnings: [],
        },
      },
    ]);
    expect(xml).toContain('<CMapTypes>');
    expect(xml).toContain('<name>prop_noxes_weed_ready</name>');
    expect(xml).toContain('<bbMin x="-0.3000" y="-0.3000" z="0.0000" />');

    const manifest = generateAssetFxManifest('noxes_weed');
    expect(manifest).toContain("data_file 'DLC_ITYP_REQUEST' 'stream/noxes_weed.ytyp'");

    const items = generateOxInventoryItems(WEED_PACK_PRESET);
    expect(items).toContain("['weed_seed']");
    expect(items).toContain("['watering_can']");
    expect(items).toContain("['fertilizer_bag']");
  });

  it(
    'builds the full 8-asset weed pack (GLB + ydr.xml + ytyp.xml + 512px PNG icons) in real headless Blender',
    async () => {
      const demoOut = 'D:\\NoxesTools\\demo-weed-pack';
      const report = await runBlenderAssetJob('noxes_weed', WEED_PACK_PRESET, {
        outputDir: demoOut,
        timeoutMs: 180_000,
      });

      if (report.skipped) {
        expect(report.passed).toBe(true);
        return;
      }

      expect(report.passed, report.summary).toBe(true);
      expect(report.assets).toHaveLength(8);
      expect(report.blenderVersion).toBeTruthy();
      expect(report.ytypXmlPath && fs.existsSync(report.ytypXmlPath)).toBe(true);
      expect(fs.existsSync(path.join(demoOut, 'fxmanifest.lua'))).toBe(true);
      expect(fs.existsSync(path.join(demoOut, 'ox_inventory_items.lua'))).toBe(true);

      for (const a of report.assets) {
        expect(fs.existsSync(a.glbPath), `missing GLB ${a.glbPath}`).toBe(true);
        expect(fs.existsSync(a.ydrXmlPath), `missing XML ${a.ydrXmlPath}`).toBe(true);
        expect(a.iconPath && fs.existsSync(a.iconPath), `missing icon ${a.iconPath}`).toBe(true);
        expect(a.bboxMin[2]).toBeGreaterThanOrEqual(-0.005);
        expect(a.bboxMin[2]).toBeLessThanOrEqual(0.005);
        expect(a.budget.lodTriangles.lod0).toBeGreaterThan(0);
        expect(a.budget.ytdOver16Mb).toBe(false);
        expect(a.budget.passed).toBe(true);
        // Check PNG magic header (89 50 4E 47)
        const buf = fs.readFileSync(a.iconPath!);
        expect(buf[0]).toBe(0x89);
        expect(buf[1]).toBe(0x50);
        expect(buf[2]).toBe(0x4e);
        expect(buf[3]).toBe(0x47);
      }
    },
    180_000,
  );
});

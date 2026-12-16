import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import {
  buildVehiclePack,
  buildWeaponPack,
  generateHandlingMeta,
} from './src/assets/weaponVehiclePipeline';

describe('Phase 5 Weapon Skins, Custom Weapons & Reference-Photo Vehicles', () => {
  it('clamps extreme handling physics values safely', () => {
    const xml = generateHandlingMeta('rocket_car', {
      massKg: 99999,
      maxFlatVelKmh: 9999,
      brakeForce: 50,
      tractionMax: 99,
    });
    expect(xml).toContain('<fMass value="4500.0" />');
    expect(xml).toContain('<fInitialDriveMaxFlatVel value="110.00" />');
    expect(xml).toContain('<fBrakeForce value="2.20" />');
    expect(xml).toContain('<fTractionCurveMax value="3.60" />');
  });

  it(
    'builds weapon skin, custom weapon, Tier A car, and Tier B reference-photo car in Blender',
    async () => {
      const root = 'D:\\NoxesTools\\demo-phase5';

      const skin = await buildWeaponPack({
        name: 'noxes_crimson',
        mode: 'skin',
        skin: 'cyber_crimson',
        outputDir: path.join(root, 'weapon-skin'),
      });
      expect(skin.passed, skin.summary).toBe(true);
      expect(skin.missingSockets).toHaveLength(0);
      expect(fs.existsSync(path.join(root, 'weapon-skin/data/weapons.meta'))).toBe(true);
      expect(fs.existsSync(path.join(root, 'weapon-skin/data/weaponcomponents.meta'))).toBe(true);

      const custom = await buildWeaponPack({
        name: 'noxes_gold_ar',
        mode: 'custom_weapon',
        skin: 'gold_engraved',
        damage: 38,
        outputDir: path.join(root, 'custom-weapon'),
      });
      expect(custom.passed, custom.summary).toBe(true);
      expect(custom.bones.gun_muzzle).toBeDefined();
      expect(custom.bones.gun_grip).toBeDefined();

      const carA = await buildVehiclePack({
        name: 'noxes_gt_a',
        tier: 'A',
        skin: 'emerald_carbon',
        handling: { maxFlatVelKmh: 265, driveBiasFront: 0.2 },
        outputDir: path.join(root, 'car-tier-a'),
      });
      expect(carA.passed, carA.summary).toBe(true);
      expect(carA.scorecard.tier).toBe('A_PRODUCTION');
      expect(carA.scorecard.readyForProduction).toBe(true);
      expect(fs.existsSync(path.join(root, 'car-tier-a/data/handling.meta'))).toBe(true);
      expect(fs.existsSync(path.join(root, 'car-tier-a/data/vehicles.meta'))).toBe(true);
      expect(fs.existsSync(path.join(root, 'car-tier-a/data/carvariations.meta'))).toBe(true);

      const carB = await buildVehiclePack({
        name: 'noxes_ref_b',
        tier: 'B',
        skin: 'arctic_camo',
        referenceDescription: 'widebody matte white sports coupe with black rear wing',
        outputDir: path.join(root, 'car-tier-b'),
      });
      expect(carB.passed, carB.summary).toBe(true);
      expect(carB.scorecard.tier).toBe('B_BETA');
      expect(carB.scorecard.readyForProduction).toBe(false);
      expect(carB.scorecard.missingManualPolish.length).toBeGreaterThanOrEqual(2);
      expect(carB.multiviewSheetPrompts).toHaveLength(4);
      expect(carB.bones.wheel_lf).toBeDefined();
      expect(carB.bones.exhaust).toBeDefined();

      if (!carA.skipped) {
        expect(skin.iconPath && fs.existsSync(skin.iconPath)).toBe(true);
        expect(custom.iconPath && fs.existsSync(custom.iconPath)).toBe(true);
        expect(carA.iconPath && fs.existsSync(carA.iconPath)).toBe(true);
        expect(carB.iconPath && fs.existsSync(carB.iconPath)).toBe(true);
      }
    },
    180_000,
  );
});

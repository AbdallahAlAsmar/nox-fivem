import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { checkReaPolicy, inspectBinaryWithRea } from './src/analysis/reaAdapter';
import { translateFrameworkCode } from './src/translate/frameworkTranslator';
import { evaluateResmonGate } from './src/perf/resmonGate';

describe('Phase 6 REA Adapter, Framework Translator & Resmon Gate', () => {
  it('blocks escrow, .fxap, CodeWalker.Core, and anti-cheat targets cleanly', async () => {
    expect((await checkReaPolicy('paid_script/.fxap')).allowed).toBe(false);
    expect((await checkReaPolicy('C:/mods/CodeWalker.Core.dll')).allowed).toBe(false);
    expect((await checkReaPolicy('C:/mods/my.dll', 'bypass anticheat')).allowed).toBe(false);

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'noxes-escrow-'));
    try {
      fs.writeFileSync(path.join(tmpDir, '.fxap'), 'locked');
      const dllPath = path.join(tmpDir, 'script.net.dll');
      fs.writeFileSync(dllPath, 'stub');
      const blocked = await inspectBinaryWithRea(dllPath);
      expect(blocked.status).toBe('blocked_policy');
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('reports honest unavailable status on authorized .net.dll when REA is not installed', async () => {
    const res = await inspectBinaryWithRea('C:/dev/owned_script.net.dll', 'audit crash');
    expect(['unavailable', 'succeeded', 'failed']).toContain(res.status);
    expect(res.status).not.toBe('blocked_policy');
  });

  it('translates ESX script to QBox and QBCore and verifies output', async () => {
    const esxCode = `
RegisterNetEvent('weed:sell', function()
  local xPlayer = ESX.GetPlayerFromId(source)
  if xPlayer then
    local job = xPlayer.getJob()
    if job and job.name == 'farmer' then
      xPlayer.removeInventoryItem('weed_bud', 1)
      xPlayer.addMoney(120)
      xPlayer.showNotification('Sold 1 bud')
    end
  end
end)
`;
    const toQbox = await translateFrameworkCode({ code: esxCode, from: 'esx', to: 'qbox' });
    expect(toQbox.translatedCode).toContain('exports.qbx_core:GetPlayer(');
    expect(toQbox.translatedCode).toContain('exports.ox_inventory:RemoveItem(');
    expect(toQbox.translatedCode).toContain('lib.notify(');
    expect(toQbox.verification.passed, JSON.stringify(toQbox.verification.diagnostics)).toBe(true);
    expect(toQbox.appliedTransforms.length).toBeGreaterThanOrEqual(4);

    const toQb = await translateFrameworkCode({ code: esxCode, from: 'esx', to: 'qbcore' });
    expect(toQb.translatedCode).toContain('QBCore.Functions.GetPlayer(');
    expect(toQb.translatedCode).toContain('Functions.RemoveItem(');
    expect(toQb.translatedCode).toContain("TriggerClientEvent('QBCore:Notify'");
    expect(toQb.verification.passed, JSON.stringify(toQb.verification.diagnostics)).toBe(true);
  });

  it('catches resmon idle regression and pinpoints Wait(0) culprit lines', () => {
    const fail = evaluateResmonGate(
      { clientIdleMs: 0.02, clientPeakMs: 0.12, serverTickMs: 0.40 },
      { clientIdleMs: 0.14, clientPeakMs: 0.45, serverTickMs: 0.50 },
      [
        {
          path: 'client/main.lua',
          content: 'CreateThread(function()\n  while true do\n    Wait(0)\n  end\nend)\n',
        },
      ],
    );
    expect(fail.passed).toBe(false);
    expect(fail.violations.length).toBeGreaterThanOrEqual(2);
    expect(fail.suspectLines).toHaveLength(1);
    expect(fail.suspectLines[0].line).toBe(3);

    const pass = evaluateResmonGate(
      { clientIdleMs: 0.02, clientPeakMs: 0.12, serverTickMs: 0.40 },
      { clientIdleMs: 0.03, clientPeakMs: 0.25, serverTickMs: 0.55 },
    );
    expect(pass.passed).toBe(true);
    expect(pass.deltas.clientIdleMs).toBe(0.01);
  });
});

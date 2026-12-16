import { describe, it, expect, afterEach } from 'vitest';
import * as http from 'http';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import {
  getConfiguredAi3dBackend,
  resolveAi3dMesh,
} from './src/assets/ai3dProviders';

function makeMinimalGlb(): Buffer {
  const jsonBuf = Buffer.from(JSON.stringify({ asset: { version: '2.0' } }));
  const padLen = (4 - (jsonBuf.length % 4)) % 4;
  const padded = Buffer.concat([jsonBuf, Buffer.alloc(padLen, 0x20)]);
  const totalLen = 12 + 8 + padded.length;
  const hdr = Buffer.alloc(20);
  hdr.writeUInt32LE(0x46546c67, 0);
  hdr.writeUInt32LE(2, 4);
  hdr.writeUInt32LE(totalLen, 8);
  hdr.writeUInt32LE(padded.length, 12);
  hdr.writeUInt32LE(0x4e4f534a, 16);
  return Buffer.concat([hdr, padded]);
}

afterEach(() => {
  delete process.env.NOXES_TRELLIS_URL;
  delete process.env.NOXES_HUNYUAN3D_URL;
  delete process.env.NOXES_3D_API_KEY;
});

describe('AI 3D Provider clients', () => {
  it('defaults to procedural_blender when no AI 3D env vars are set', async () => {
    expect(getConfiguredAi3dBackend()).toBe('procedural_blender');
    const res = await resolveAi3dMesh({
      assetName: 'pot',
      prompt: 'terracotta pot',
      outputDir: os.tmpdir(),
    });
    expect(res.backend).toBe('procedural_blender');
    expect(res.usedFallback).toBe(false);
    expect(res.glbPath).toBeNull();
  });

  it('downloads and verifies real binary GLB from NOXES_TRELLIS_URL loopback server', async () => {
    const glb = makeMinimalGlb();
    const server = http.createServer((req, res) => {
      if (req.url === '/generate' && req.method === 'POST') {
        res.writeHead(200, { 'Content-Type': 'model/gltf-binary' });
        res.end(glb);
      } else {
        res.writeHead(404);
        res.end();
      }
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address() as { port: number };
    const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'noxes-ai3d-'));

    try {
      process.env.NOXES_TRELLIS_URL = `http://127.0.0.1:${addr.port}`;
      expect(getConfiguredAi3dBackend()).toBe('trellis_cloud_gpu');

      const res = await resolveAi3dMesh({
        assetName: 'custom_plant',
        prompt: 'realistic cannabis plant',
        outputDir: outDir,
      });
      expect(res.backend).toBe('trellis_cloud_gpu');
      expect(res.usedFallback).toBe(false);
      expect(res.glbPath && fs.existsSync(res.glbPath)).toBe(true);
    } finally {
      server.close();
      fs.rmSync(outDir, { recursive: true, force: true });
    }
  });

  it('rejects non-HTTPS external worker URLs and falls back cleanly', async () => {
    process.env.NOXES_HUNYUAN3D_URL = 'http://evil-insecure.example.com';
    const res = await resolveAi3dMesh({
      assetName: 'car',
      prompt: 'red coupe',
      outputDir: os.tmpdir(),
    });
    expect(res.usedFallback).toBe(true);
    expect(res.backend).toBe('procedural_blender');
    expect(res.note).toContain('https://');
  });
});

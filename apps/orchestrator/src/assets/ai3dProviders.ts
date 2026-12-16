import * as fs from 'fs/promises';
import * as path from 'path';

export type Ai3dBackend =
  | 'trellis_cloud_gpu'
  | 'hunyuan3d_cloud_gpu'
  | 'cloud_api_fallback'
  | 'procedural_blender';

export interface Ai3dGenerateRequest {
  assetName: string;
  prompt: string;
  referenceImageUrl?: string;
  preferredBackend?: Ai3dBackend;
  maxCostUsd?: number;
  outputDir: string;
}

export interface Ai3dGenerateResult {
  backend: Ai3dBackend;
  usedFallback: boolean;
  glbPath: string | null;
  note: string;
}

const MAX_GLB_BYTES = 50 * 1024 * 1024;

function isSafeEndpoint(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (trimmed.startsWith('https://')) return true;
  if (trimmed.startsWith('http://127.0.0.1') || trimmed.startsWith('http://localhost')) {
    return true;
  }
  return false;
}

function hasGlbMagic(buf: Buffer): boolean {
  return buf.length >= 12 && buf.readUInt32LE(0) === 0x46546c67; // "glTF"
}

export function getConfiguredAi3dBackend(): Ai3dBackend {
  if (process.env.NOXES_TRELLIS_URL?.trim()) return 'trellis_cloud_gpu';
  if (process.env.NOXES_HUNYUAN3D_URL?.trim()) return 'hunyuan3d_cloud_gpu';
  if (process.env.NOXES_3D_API_KEY?.trim()) return 'cloud_api_fallback';
  return 'procedural_blender';
}

async function saveVerifiedGlb(buf: Buffer, outputDir: string, assetName: string): Promise<string> {
  if (buf.length > MAX_GLB_BYTES) {
    throw new Error(`Downloaded GLB exceeds ${MAX_GLB_BYTES / (1024 * 1024)} MiB safety limit`);
  }
  if (!hasGlbMagic(buf)) {
    throw new Error('Provider response did not contain a valid binary GLB header (glTF magic mismatch)');
  }
  await fs.mkdir(outputDir, { recursive: true });
  const safeName = assetName.replace(/[^a-zA-Z0-9_-]/g, '_') || 'asset';
  const dest = path.join(outputDir, `${safeName}.glb`);
  await fs.writeFile(dest, buf);
  return dest;
}

async function callSelfHostedGpuWorker(
  endpointUrl: string,
  req: Ai3dGenerateRequest,
  timeoutMs = 120_000,
): Promise<string> {
  if (!isSafeEndpoint(endpointUrl)) {
    throw new Error('AI 3D worker URL must use https:// (plain http:// only allowed on loopback)');
  }
  const url = `${endpointUrl.replace(/\/$/, '')}/generate`;
  const resp = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(process.env.NOXES_CLOUD_WORKER_TOKEN
        ? { Authorization: `Bearer ${process.env.NOXES_CLOUD_WORKER_TOKEN}` }
        : {}),
    },
    body: JSON.stringify({
      prompt: req.prompt,
      referenceImageUrl: req.referenceImageUrl ?? null,
      format: 'glb',
    }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!resp.ok) {
    throw new Error(`AI 3D worker returned HTTP ${resp.status}`);
  }
  const ctype = resp.headers.get('content-type') || '';
  if (ctype.includes('application/json')) {
    const json = (await resp.json()) as { glbUrl?: string; glbBase64?: string };
    if (json.glbBase64) {
      return saveVerifiedGlb(Buffer.from(json.glbBase64, 'base64'), req.outputDir, req.assetName);
    }
    if (json.glbUrl && isSafeEndpoint(json.glbUrl)) {
      const dl = await fetch(json.glbUrl, { signal: AbortSignal.timeout(60_000) });
      if (!dl.ok) throw new Error(`Failed downloading GLB asset (HTTP ${dl.status})`);
      return saveVerifiedGlb(Buffer.from(await dl.arrayBuffer()), req.outputDir, req.assetName);
    }
    throw new Error('AI 3D worker JSON response lacked glbBase64 or safe glbUrl');
  }
  return saveVerifiedGlb(Buffer.from(await resp.arrayBuffer()), req.outputDir, req.assetName);
}

async function callCloud3dApi(req: Ai3dGenerateRequest): Promise<string> {
  const apiKey = process.env.NOXES_3D_API_KEY?.trim();
  const baseUrl = (process.env.NOXES_3D_API_BASE || 'https://api.meshy.ai/v2').trim();
  if (!apiKey) throw new Error('NOXES_3D_API_KEY is not configured');
  if (!isSafeEndpoint(baseUrl)) throw new Error('NOXES_3D_API_BASE must use https://');
  if (req.maxCostUsd !== undefined && req.maxCostUsd < 0.05) {
    throw new Error('Estimated Cloud 3D API job cost exceeds maxCostUsd cap');
  }

  const endpoint = req.referenceImageUrl
    ? `${baseUrl.replace(/\/$/, '')}/image-to-3d`
    : `${baseUrl.replace(/\/$/, '')}/text-to-3d`;

  const body = req.referenceImageUrl
    ? { image_url: req.referenceImageUrl, should_remesh: true, enable_pbr: true }
    : { mode: 'preview', prompt: req.prompt, art_style: 'realistic' };

  const createResp = await fetch(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(30_000),
  });
  if (!createResp.ok) {
    throw new Error(`Cloud 3D API returned HTTP ${createResp.status}`);
  }
  const created = (await createResp.json()) as { result?: string; id?: string; glb_url?: string };
  if (created.glb_url && isSafeEndpoint(created.glb_url)) {
    const dl = await fetch(created.glb_url, { signal: AbortSignal.timeout(60_000) });
    if (!dl.ok) throw new Error(`Failed downloading GLB from Cloud 3D API (HTTP ${dl.status})`);
    return saveVerifiedGlb(Buffer.from(await dl.arrayBuffer()), req.outputDir, req.assetName);
  }
  throw new Error(
    `Cloud 3D API queued task '${created.result || created.id || 'unknown'}'; async polling worker required.`,
  );
}

/**
 * Generates or fetches a custom `.glb` mesh from configured AI 3D providers
 * (`NOXES_TRELLIS_URL` -> `NOXES_HUNYUAN3D_URL` -> `NOXES_3D_API_KEY`).
 * Gracefully falls back to `procedural_blender` when no GPU/API provider is configured.
 */
export async function resolveAi3dMesh(req: Ai3dGenerateRequest): Promise<Ai3dGenerateResult> {
  const backend = req.preferredBackend ?? getConfiguredAi3dBackend();

  if (backend === 'procedural_blender') {
    return {
      backend: 'procedural_blender',
      usedFallback: false,
      glbPath: null,
      note: 'No external AI 3D provider configured; using Blender procedural generator.',
    };
  }

  try {
    let glbPath: string;
    if (backend === 'trellis_cloud_gpu') {
      const url = process.env.NOXES_TRELLIS_URL?.trim();
      if (!url) throw new Error('NOXES_TRELLIS_URL not set');
      glbPath = await callSelfHostedGpuWorker(url, req);
    } else if (backend === 'hunyuan3d_cloud_gpu') {
      const url = process.env.NOXES_HUNYUAN3D_URL?.trim();
      if (!url) throw new Error('NOXES_HUNYUAN3D_URL not set');
      glbPath = await callSelfHostedGpuWorker(url, req);
    } else {
      glbPath = await callCloud3dApi(req);
    }
    return {
      backend,
      usedFallback: false,
      glbPath,
      note: `Generated custom GLB via ${backend}.`,
    };
  } catch (err: any) {
    return {
      backend: 'procedural_blender',
      usedFallback: true,
      glbPath: null,
      note: `AI 3D provider ${backend} unavailable (${String(err?.message || err)}); fell back to procedural Blender mesh.`,
    };
  }
}

import * as fs from 'fs/promises';
import * as path from 'path';

export type Ai3dBackend =
  | 'trellis_cloud_gpu'
  | 'hunyuan3d_cloud_gpu'
  | 'hf_free_spaces'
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
  if (process.env.NOXES_FREE_3D_ENABLED === '1' || process.env.HF_TOKEN?.trim()) return 'hf_free_spaces';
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

export interface ReferenceImageResult {
  provider: 'gemini_nano_banana' | 'hf_flux_schnell' | 'pollinations_free' | 'none';
  imageUrl: string | null;
  localPath: string | null;
  note: string;
}

/**
 * Stage 1 (Zero-Cost Reference Image Generator):
 * Produces a clean 3/4 studio product shot on a neutral gray background so
 * Image-to-3D models (TRELLIS / Hunyuan3D-2) preserve crisp silhouettes & PBR detail.
 * Order:
 *   1. Google Gemini / Nano Banana (`GEMINI_API_KEY`)
 *   2. Free Hugging Face FLUX.1-schnell Space (`HF_TOKEN` optional)
 *   3. Pollinations URL fallback
 */
export async function generateReferenceImageFor3d(opts: {
  prompt: string;
  assetName: string;
  outputDir: string;
}): Promise<ReferenceImageResult> {
  const studioPrompt = `${opts.prompt}, 3/4 isometric studio product render, centered object, solid flat neutral gray background, sharp PBR metallic and polymer textures, even softbox lighting, no text, no watermark`;
  const geminiKey = process.env.GEMINI_API_KEY?.trim().replace(/^["']|["']$/g, '');

  if (geminiKey) {
    try {
      const model = (process.env.NOXES_IMAGE_MODEL || 'gemini-2.5-flash-image').trim();
      const resp = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(geminiKey)}`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            contents: [{ parts: [{ text: studioPrompt }] }],
            generationConfig: { responseModalities: ['IMAGE'] },
          }),
          signal: AbortSignal.timeout(45_000),
        },
      );
      if (resp.ok) {
        const data = (await resp.json()) as {
          candidates?: Array<{
            content?: { parts?: Array<{ inlineData?: { data?: string; mimeType?: string } }> };
          }>;
        };
        const part = data.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data);
        if (part?.inlineData?.data) {
          await fs.mkdir(opts.outputDir, { recursive: true });
          const safe = opts.assetName.replace(/[^a-zA-Z0-9_-]/g, '_') || 'asset';
          const ext = part.inlineData.mimeType?.includes('jpeg') ? 'jpg' : 'png';
          const localPath = path.join(opts.outputDir, `${safe}_ref.${ext}`);
          await fs.writeFile(localPath, Buffer.from(part.inlineData.data, 'base64'));
          return {
            provider: 'gemini_nano_banana',
            imageUrl: null,
            localPath,
            note: `Generated studio reference image via ${model}.`,
          };
        }
      }
    } catch {
      // Fall through to FLUX.1-schnell HF Space
    }
  }

  // Free Hugging Face FLUX.1-schnell ZeroGPU Space
  try {
    const fluxSpace = (
      process.env.NOXES_HF_FLUX_SPACE_URL || 'https://black-forest-labs-flux-1-schnell.hf.space'
    ).trim().replace(/\/$/, '');
    if (isSafeEndpoint(fluxSpace)) {
      const hfToken = process.env.HF_TOKEN?.trim();
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (hfToken) headers.Authorization = `Bearer ${hfToken}`;
      const sub = await fetch(`${fluxSpace}/gradio_api/call/infer`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ data: [studioPrompt, 42, false, 1024, 1024, 4] }),
        signal: AbortSignal.timeout(25_000),
      });
      if (sub.ok) {
        const { event_id } = (await sub.json()) as { event_id?: string };
        if (event_id) {
          const sse = await fetch(`${fluxSpace}/gradio_api/call/infer/${encodeURIComponent(event_id)}`, {
            headers: hfToken ? { Authorization: `Bearer ${hfToken}` } : {},
            signal: AbortSignal.timeout(60_000),
          });
          if (sse.ok) {
            const sseText = await sse.text();
            const imgMatch = sseText.match(/https:\/\/[^\s"'\\]+\.(?:webp|png|jpg|jpeg)(?:\?[^\s"'\\]*)?/i);
            if (imgMatch && isSafeEndpoint(imgMatch[0])) {
              const dl = await fetch(imgMatch[0], { signal: AbortSignal.timeout(30_000) });
              if (dl.ok) {
                await fs.mkdir(opts.outputDir, { recursive: true });
                const safe = opts.assetName.replace(/[^a-zA-Z0-9_-]/g, '_') || 'asset';
                const ext = imgMatch[0].toLowerCase().includes('.webp') ? 'webp' : 'png';
                const localPath = path.join(opts.outputDir, `${safe}_ref.${ext}`);
                await fs.writeFile(localPath, Buffer.from(await dl.arrayBuffer()));
                return {
                  provider: 'hf_flux_schnell',
                  imageUrl: imgMatch[0],
                  localPath,
                  note: 'Generated studio reference image via free FLUX.1-schnell Space.',
                };
              }
            }
          }
        }
      }
    }
  } catch {
    // Fall through to Pollinations URL
  }

  const encoded = encodeURIComponent(studioPrompt);
  const pollUrl = `https://image.pollinations.ai/prompt/${encoded}?width=1024&height=1024&nologo=true&seed=42`;
  return {
    provider: 'pollinations_free',
    imageUrl: pollUrl,
    localPath: null,
    note: 'Prepared Pollinations studio reference image URL for Image-to-3D.',
  };
}

async function uploadToGradioSpace(
  spaceBase: string,
  imageSource: { localPath?: string | null; imageUrl?: string | null },
  headers: Record<string, string>,
): Promise<{ path: string; meta: { _type: 'gradio.FileData' } }> {
  let bytes: Buffer;
  let filename = 'reference.png';
  let mime = 'image/png';
  if (imageSource.localPath) {
    bytes = await fs.readFile(imageSource.localPath);
    filename = path.basename(imageSource.localPath);
    if (filename.endsWith('.jpg') || filename.endsWith('.jpeg')) mime = 'image/jpeg';
  } else if (imageSource.imageUrl && isSafeEndpoint(imageSource.imageUrl)) {
    const imgResp = await fetch(imageSource.imageUrl, { signal: AbortSignal.timeout(45_000) });
    if (!imgResp.ok) {
      throw new Error(`Reference image download returned HTTP ${imgResp.status}`);
    }
    const ct = imgResp.headers.get('content-type') || '';
    if (ct.includes('jpeg')) {
      mime = 'image/jpeg';
      filename = 'reference.jpg';
    }
    bytes = Buffer.from(await imgResp.arrayBuffer());
  } else {
    throw new Error('No valid localPath or https:// imageUrl for Gradio upload');
  }

  const form = new FormData();
  form.append('files', new Blob([new Uint8Array(bytes)], { type: mime }), filename);
  const uploadHeaders: Record<string, string> = {};
  if (headers.Authorization) uploadHeaders.Authorization = headers.Authorization;

  const upResp = await fetch(`${spaceBase}/gradio_api/upload`, {
    method: 'POST',
    headers: uploadHeaders,
    body: form,
    signal: AbortSignal.timeout(30_000),
  });
  if (!upResp.ok) {
    throw new Error(`Gradio upload returned HTTP ${upResp.status}`);
  }
  const uploaded = (await upResp.json()) as string[];
  if (!Array.isArray(uploaded) || !uploaded[0]) {
    throw new Error('Gradio upload returned empty path list');
  }
  return { path: uploaded[0], meta: { _type: 'gradio.FileData' } };
}

async function callHfFreeSpaces(req: Ai3dGenerateRequest, timeoutMs = 150_000): Promise<string> {
  let localImagePath: string | null = null;
  let effectiveImageUrl = req.referenceImageUrl ?? null;
  if (!effectiveImageUrl && req.prompt.trim()) {
    const ref = await generateReferenceImageFor3d({
      prompt: req.prompt,
      assetName: req.assetName,
      outputDir: req.outputDir,
    });
    localImagePath = ref.localPath;
    effectiveImageUrl = ref.imageUrl;
  }

  const isImage = Boolean(localImagePath || effectiveImageUrl);
  const spaceBase = (
    isImage
      ? process.env.NOXES_HF_IMG3D_SPACE_URL || 'https://trellis-community-trellis.hf.space'
      : process.env.NOXES_HF_TEXT3D_SPACE_URL || 'https://tencent-hunyuan3d-2.hf.space'
  ).trim().replace(/\/$/, '');

  if (!isSafeEndpoint(spaceBase)) {
    throw new Error('Hugging Face Space URL must use https://');
  }
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  const hfToken = process.env.HF_TOKEN?.trim();
  if (hfToken) headers.Authorization = `Bearer ${hfToken}`;

  const fnName = isImage ? 'generate_and_extract_glb' : 'text_to_3d';
  let payload: { data: unknown[] };
  if (isImage) {
    const fileData = await uploadToGradioSpace(
      spaceBase,
      { localPath: localImagePath, imageUrl: effectiveImageUrl },
      headers,
    );
    payload = {
      data: [fileData, [], 0, 7.5, 12, 3, 12, 'stochastic', 0.95, 1024],
    };
  } else {
    payload = { data: [req.prompt, 30, 42] };
  }

  const submitResp = await fetch(`${spaceBase}/gradio_api/call/${fnName}`, {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(30_000),
  });
  if (!submitResp.ok) {
    throw new Error(`Free HF Space queue returned HTTP ${submitResp.status}`);
  }
  const { event_id } = (await submitResp.json()) as { event_id?: string };
  if (!event_id) {
    throw new Error('Free HF Space did not return a Gradio event_id');
  }

  const sseResp = await fetch(`${spaceBase}/gradio_api/call/${fnName}/${encodeURIComponent(event_id)}`, {
    headers: hfToken ? { Authorization: `Bearer ${hfToken}` } : {},
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!sseResp.ok) {
    throw new Error(`Free HF Space SSE returned HTTP ${sseResp.status}`);
  }
  const sseText = await sseResp.text();
  // Extract first https://...glb (or Gradio file object url) from SSE data lines
  const urlMatch = sseText.match(/https:\/\/[^\s"'\\]+\.glb(?:\?[^\s"'\\]*)?/i);
  if (!urlMatch || !isSafeEndpoint(urlMatch[0])) {
    throw new Error('Free HF Space finished without returning a valid .glb URL');
  }
  const dl = await fetch(urlMatch[0], { signal: AbortSignal.timeout(60_000) });
  if (!dl.ok) throw new Error(`Failed downloading GLB from HF Space (HTTP ${dl.status})`);
  return saveVerifiedGlb(Buffer.from(await dl.arrayBuffer()), req.outputDir, req.assetName);
}

/**
 * Generates or fetches a custom `.glb` mesh from configured AI 3D providers
 * (`NOXES_TRELLIS_URL` -> `NOXES_HUNYUAN3D_URL` -> free `hf_free_spaces` -> `NOXES_3D_API_KEY`).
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
    } else if (backend === 'hf_free_spaces') {
      glbPath = await callHfFreeSpaces(req);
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

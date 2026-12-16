import { execFile } from 'child_process';
import { promisify } from 'util';
import * as fs from 'fs/promises';
import * as os from 'os';
import * as path from 'path';
import { sanitizeRelativePath } from '../http/pathGuard';
import { computeErrorSignature, type ProposedFile } from '../verify/verifyService';
import type { Diagnostic } from '@fivem-ai/shared/protocol';

const execFileAsync = promisify(execFile);

export type SandboxMode = 'test' | 'fuzz' | 'both';

export interface SandboxReport {
  passed: boolean;
  skipped: boolean;
  mode: SandboxMode;
  loadedShared: number;
  loadedServer: number;
  testsPassed: number;
  testsFailed: number;
  fuzzedEvents: number;
  exploitFindings: number;
  diagnostics: Diagnostic[];
  errorSignature: string | null;
  summary: string;
}

export interface NuiRuntimeReport {
  passed: boolean;
  skipped: boolean;
  errors: Array<{ kind: string; text: string }>;
  interceptedCallbacks: string[];
  screenshotPath?: string | null;
  summary: string;
}

async function findExecutable(candidates: string[]): Promise<string | null> {
  for (const c of candidates) {
    if (c.includes(path.sep) || c.includes('/')) {
      try {
        await fs.access(c);
        return c;
      } catch {
        continue;
      }
    }
    const locator = process.platform === 'win32' ? 'where' : 'which';
    try {
      const { stdout } = await execFileAsync(locator, [c], { timeout: 5000 });
      const first = stdout.split(/\r?\n/)[0]?.trim();
      if (first) return first;
    } catch {
      // try next
    }
  }
  return null;
}

async function resolveWorkerScript(relFromCloudWorker: string): Promise<string | null> {
  const candidates = [
    path.join('/opt/noxes', path.basename(relFromCloudWorker)),
    path.resolve(process.cwd(), '../cloud-worker', relFromCloudWorker),
    path.resolve(process.cwd(), 'apps/cloud-worker', relFromCloudWorker),
  ];
  for (const p of candidates) {
    try {
      await fs.access(p);
      return p;
    } catch {
      // continue
    }
  }
  return null;
}

async function materializeSandbox(files: ProposedFile[]): Promise<{ dir: string } | { error: string }> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'noxes-sandbox-'));
  for (const f of files) {
    const safe = sanitizeRelativePath(String(f.path ?? ''));
    if (!safe) {
      await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
      return { error: `Unsafe path rejected before sandbox run: ${f.path}` };
    }
    const target = path.join(dir, safe);
    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.writeFile(target, String(f.content ?? ''), 'utf8');
  }
  return { dir };
}

/**
 * Execute proposed FiveM resource Lua inside the isolated Noxes CfxLua sandbox
 * harness: runs `__tests__/*.test.lua` scenario tests AND fuzzes every
 * RegisterNetEvent for crashes, negative/huge/far-coords exploits, and spam dupes.
 */
export async function runLogicSandbox(
  files: ProposedFile[],
  mode: SandboxMode = 'both',
): Promise<SandboxReport> {
  const luaBin = await findExecutable([
    process.env.NOXES_LUA54_BIN || '',
    'D:\\NoxesTools\\bin\\lua54.exe',
    'lua54',
    'lua5.4',
    'lua',
  ].filter(Boolean));
  const harness = await resolveWorkerScript('sandbox/cfxlua_harness.lua');

  if (!luaBin || !harness) {
    return {
      passed: true,
      skipped: true,
      mode,
      loadedShared: 0,
      loadedServer: 0,
      testsPassed: 0,
      testsFailed: 0,
      fuzzedEvents: 0,
      exploitFindings: 0,
      diagnostics: [],
      errorSignature: null,
      summary: 'Lua 5.4 sandbox harness unavailable in this container (runs in Noxes Cloud Sandbox pool).',
    };
  }

  const mat = await materializeSandbox(files);
  if ('error' in mat) {
    const diag: Diagnostic = {
      tool: 'noxes-policy',
      file: '',
      rule: 'path.unsafe',
      severity: 'error',
      message: mat.error,
    };
    return {
      passed: false,
      skipped: false,
      mode,
      loadedShared: 0,
      loadedServer: 0,
      testsPassed: 0,
      testsFailed: 0,
      fuzzedEvents: 0,
      exploitFindings: 0,
      diagnostics: [diag],
      errorSignature: computeErrorSignature([diag]),
      summary: `FAIL — ${mat.error}`,
    };
  }

  try {
    let rawJson = '';
    try {
      const { stdout } = await execFileAsync(luaBin, [harness, mat.dir, mode], {
        timeout: 10_000,
        maxBuffer: 2 * 1024 * 1024,
      });
      rawJson = stdout;
    } catch (err: any) {
      if (typeof err?.stdout === 'string' && err.stdout.trim().startsWith('{')) {
        rawJson = err.stdout;
      } else {
        const msg = err?.stderr || err?.message || 'Sandbox execution failed';
        const diag: Diagnostic = {
          tool: 'noxes-sandbox',
          file: '.',
          rule: 'sandbox.exec_failed',
          severity: 'error',
          message: String(msg),
        };
        return {
          passed: false,
          skipped: false,
          mode,
          loadedShared: 0,
          loadedServer: 0,
          testsPassed: 0,
          testsFailed: 0,
          fuzzedEvents: 0,
          exploitFindings: 0,
          diagnostics: [diag],
          errorSignature: computeErrorSignature([diag]),
          summary: `FAIL — ${String(msg)}`,
        };
      }
    }

    const parsed = JSON.parse(rawJson.trim());
    const diagnostics: Diagnostic[] = Array.isArray(parsed.diagnostics) ? parsed.diagnostics : [];
    return {
      passed: Boolean(parsed.passed),
      skipped: false,
      mode,
      loadedShared: Number(parsed.loadedShared ?? 0),
      loadedServer: Number(parsed.loadedServer ?? 0),
      testsPassed: Number(parsed.testsPassed ?? 0),
      testsFailed: Number(parsed.testsFailed ?? 0),
      fuzzedEvents: Number(parsed.fuzzedEvents ?? 0),
      exploitFindings: Number(parsed.exploitFindings ?? 0),
      diagnostics,
      errorSignature: computeErrorSignature(diagnostics),
      summary: String(parsed.summary ?? ''),
    };
  } finally {
    await fs.rm(mat.dir, { recursive: true, force: true }).catch(() => {});
  }
}

/**
 * Verify a resource's NUI frontend in headless Playwright (skips honestly if
 * Playwright is not installed in the current environment).
 */
export async function verifyNuiRuntime(
  files: ProposedFile[],
  webSubdir = 'web',
): Promise<NuiRuntimeReport> {
  const script = await resolveWorkerScript('sandbox/nui_verify.mjs');
  if (!script) {
    return {
      passed: true,
      skipped: true,
      errors: [],
      interceptedCallbacks: [],
      summary: 'NUI verifier script not found (runs in Noxes Cloud CPU Verify pool).',
    };
  }

  const mat = await materializeSandbox(files);
  if ('error' in mat) {
    return {
      passed: false,
      skipped: false,
      errors: [{ kind: 'policy', text: mat.error }],
      interceptedCallbacks: [],
      summary: `FAIL — ${mat.error}`,
    };
  }

  try {
    const safeSub = sanitizeRelativePath(webSubdir) || 'web';
    const targetDir = path.join(mat.dir, safeSub);
    let rawJson = '';
    try {
      const { stdout } = await execFileAsync(process.execPath, [script, targetDir], {
        timeout: 25_000,
        maxBuffer: 1024 * 1024,
      });
      rawJson = stdout;
    } catch (err: any) {
      if (typeof err?.stdout === 'string' && err.stdout.trim().startsWith('{')) {
        rawJson = err.stdout;
      } else {
        return {
          passed: false,
          skipped: false,
          errors: [{ kind: 'exec', text: String(err?.stderr || err?.message) }],
          interceptedCallbacks: [],
          summary: 'NUI runtime verifier failed to execute',
        };
      }
    }
    const parsed = JSON.parse(rawJson.trim());
    return {
      passed: Boolean(parsed.passed),
      skipped: Boolean(parsed.skipped),
      errors: Array.isArray(parsed.errors) ? parsed.errors : [],
      interceptedCallbacks: Array.isArray(parsed.interceptedCallbacks) ? parsed.interceptedCallbacks : [],
      screenshotPath: parsed.screenshotPath ?? null,
      summary: String(parsed.summary ?? ''),
    };
  } finally {
    await fs.rm(mat.dir, { recursive: true, force: true }).catch(() => {});
  }
}

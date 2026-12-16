import { execFile } from 'child_process';
import { promisify } from 'util';
import * as fs from 'fs/promises';
import * as path from 'path';

const execFileAsync = promisify(execFile);

export interface ReaPolicyCheck {
  allowed: boolean;
  reason: string | null;
}

export interface ReaInspectResult {
  status: 'blocked_policy' | 'unavailable' | 'succeeded' | 'failed';
  installed: boolean;
  target: string;
  summary: string;
  findings?: string;
}

const BLOCKED_KEYWORDS = [
  '.fxap',
  'fxap',
  'escrow',
  'tebex',
  'anticheat',
  'anti-cheat',
  'anti_cheat',
  'decrypt',
  'drm',
  'codewalker.core',
];

const ALLOWED_EXTENSIONS = new Set(['.dll', '.exe', '.dmp', '.so', '.dylib']);

/**
 * Hard legal & anti-abuse policy gate for optional `morluto/rea` analysis.
 * Strictly blocks FiveM Cfx Asset Escrow (.fxap), Tebex encrypted resources,
 * anti-cheat bypass targets, and unlicensed CodeWalker.Core binaries.
 */
export async function checkReaPolicy(targetPath: string, intent = ''): Promise<ReaPolicyCheck> {
  const combined = `${targetPath} ${intent}`.toLowerCase();
  for (const kw of BLOCKED_KEYWORDS) {
    if (combined.includes(kw)) {
      return {
        allowed: false,
        reason: `Policy blocked target/intent containing '${kw}'. FiveM Escrow (.fxap), DRM, anti-cheat, and unlicensed CodeWalker binaries are strictly disallowed.`,
      };
    }
  }

  // Also check if the parent directory of a real file contains a `.fxap` escrow marker.
  try {
    const dir = path.dirname(targetPath);
    const entries = await fs.readdir(dir);
    if (entries.some((e) => e.toLowerCase() === '.fxap')) {
      return {
        allowed: false,
        reason: 'Policy blocked: sibling .fxap FiveM Asset Escrow marker detected in target directory.',
      };
    }
  } catch {
    // Directory may not exist locally (e.g. policy pre-check); continue checking extension.
  }

  const ext = path.extname(targetPath).toLowerCase();
  if (!ALLOWED_EXTENSIONS.has(ext)) {
    return {
      allowed: false,
      reason: `Unsupported binary extension '${ext || '(none)'}'. Allowed: ${Array.from(ALLOWED_EXTENSIONS).join(', ')}.`,
    };
  }

  return { allowed: true, reason: null };
}

async function findReaBinary(): Promise<string | null> {
  const candidates = [process.env.NOXES_REA_BIN || '', 'rea', 'rea-agents'].filter(Boolean);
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
      // continue
    }
  }
  return null;
}

export async function inspectBinaryWithRea(
  targetPath: string,
  intent = 'read-only authorized analysis',
): Promise<ReaInspectResult> {
  const policy = await checkReaPolicy(targetPath, intent);
  if (!policy.allowed) {
    return {
      status: 'blocked_policy',
      installed: false,
      target: targetPath,
      summary: policy.reason ?? 'Blocked by Noxes policy.',
    };
  }

  const bin = await findReaBinary();
  if (!bin) {
    return {
      status: 'unavailable',
      installed: false,
      target: targetPath,
      summary:
        'Optional morluto/rea worker is not installed in this environment (install via `npx rea-agents setup` in Noxes Cloud Analysis pool).',
    };
  }

  try {
    const { stdout } = await execFileAsync(bin, ['inspect', targetPath], {
      timeout: 30_000,
      maxBuffer: 2 * 1024 * 1024,
    });
    return {
      status: 'succeeded',
      installed: true,
      target: targetPath,
      summary: 'Read-only REA analysis completed.',
      findings: stdout.slice(0, 8000),
    };
  } catch (err: any) {
    return {
      status: 'failed',
      installed: true,
      target: targetPath,
      summary: `REA analysis failed: ${String(err?.stderr || err?.message || err)}`,
    };
  }
}

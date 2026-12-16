import { execFile } from 'child_process';
import { promisify } from 'util';
import * as fs from 'fs/promises';
import * as os from 'os';
import * as path from 'path';
import * as crypto from 'crypto';
import { sanitizeRelativePath } from '../http/pathGuard';
import type { Diagnostic, CheckResult, VerificationReport } from '@fivem-ai/shared/protocol';

const execFileAsync = promisify(execFile);

export interface ProposedFile {
  path: string;
  content: string;
}

export interface ExtendedVerificationReport extends VerificationReport {
  engine: 'noxes-verify' | 'ts-fallback';
  errorSignature: string | null;
}

const VERIFIABLE_EXTENSIONS = new Set([
  '.lua',
  '.sql',
  '.html',
  '.js',
  '.ts',
  '.jsx',
  '.tsx',
]);

export function isVerifiableFile(filePath: string): boolean {
  const ext = path.extname(filePath).toLowerCase();
  return VERIFIABLE_EXTENSIONS.has(ext);
}

/**
 * Locate the compiled native `noxes-verify` binary if installed in the Cloud
 * Worker image or built locally inside the monorepo.
 */
async function findVerifyBinary(): Promise<string | null> {
  const exe = process.platform === 'win32' ? 'noxes-verify.exe' : 'noxes-verify';
  const candidates = [
    process.env.NOXES_VERIFY_BIN,
    path.resolve(process.cwd(), 'target/release', exe),
    path.resolve(process.cwd(), 'target/debug', exe),
    path.resolve(process.cwd(), '../../target/release', exe),
    path.resolve(process.cwd(), '../../target/debug', exe),
  ].filter((p): p is string => Boolean(p));

  for (const candidate of candidates) {
    try {
      await fs.access(candidate);
      return candidate;
    } catch {
      // try next candidate
    }
  }
  return null;
}

export function computeErrorSignature(diagnostics: Diagnostic[]): string | null {
  const keys = diagnostics
    .filter((d) => d.severity === 'error')
    .map((d) => `${d.file}:${d.line ?? 0}:${d.rule}`)
    .sort();
  if (keys.length === 0) return null;
  return crypto.createHash('sha256').update(keys.join('|')).digest('hex').slice(0, 16);
}

function stripLuaLineComment(line: string): string {
  let quote: string | null = null;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quote) {
      if (ch === '\\') {
        i++;
        continue;
      }
      if (ch === quote) quote = null;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === '-' && line[i + 1] === '-') {
      return line.slice(0, i);
    }
  }
  return line;
}

function sanitizeLuaLine(
  line: string,
  state: { inBlockComment: boolean; inLongString: boolean },
): string {
  let out = '';
  for (let i = 0; i < line.length; i++) {
    if (state.inBlockComment) {
      if (line[i] === ']' && line[i + 1] === ']') {
        state.inBlockComment = false;
        i++;
      }
      continue;
    }
    if (state.inLongString) {
      if (line[i] === ']' && line[i + 1] === ']') {
        state.inLongString = false;
        i++;
      }
      continue;
    }
    if (line[i] === '-' && line[i + 1] === '-') {
      if (line[i + 2] === '[' && line[i + 3] === '[') {
        state.inBlockComment = true;
        i += 3;
        continue;
      }
      break;
    }
    if (line[i] === '[' && line[i + 1] === '[') {
      state.inLongString = true;
      out += ' ';
      i++;
      continue;
    }
    if (line[i] === '"' || line[i] === "'" || line[i] === '`') {
      const q = line[i];
      out += ' ';
      i++;
      while (i < line.length) {
        if (line[i] === '\\') {
          i += 2;
          continue;
        }
        if (line[i] === q) break;
        i++;
      }
      continue;
    }
    out += line[i];
  }
  return out;
}

function classifySide(rel: string): 'client' | 'server' | 'shared' {
  const norm = rel.replace(/\\/g, '/').toLowerCase();
  if (norm.includes('/server/') || norm.startsWith('server/') || norm.endsWith('server.lua')) {
    return 'server';
  }
  if (norm.includes('/client/') || norm.startsWith('client/') || norm.endsWith('client.lua')) {
    return 'client';
  }
  return 'shared';
}

/**
 * Pure-TS fallback verifier guaranteeing deterministic checks even when running
 * inside a container that does not yet have the native Rust `noxes-verify` binary.
 */
function runTsFallbackVerify(files: ProposedFile[], resourcePath: string): ExtendedVerificationReport {
  const started = Date.now();
  const diagnostics: Diagnostic[] = [];
  const checks: CheckResult[] = [];
  const escrowProtected = files.some((f) => path.basename(f.path).toLowerCase() === '.fxap');

  if (escrowProtected) {
    diagnostics.push({
      tool: 'noxes-policy',
      file: '.fxap',
      rule: 'policy.escrow_blocked',
      severity: 'info',
      message: 'Escrow-protected (.fxap) resource detected; encrypted files are skipped and never decrypted.',
    });
  }

  const nuiCallbacks = new Set<string>();
  const webFiles: ProposedFile[] = [];
  const sqlFiles: ProposedFile[] = [];

  for (const file of files) {
    const rel = file.path.replace(/\\/g, '/');
    const ext = path.extname(rel).toLowerCase();
    const base = path.basename(rel).toLowerCase();

    if (ext === '.sql') {
      sqlFiles.push(file);
      continue;
    }
    if (['.js', '.ts', '.jsx', '.tsx', '.html'].includes(ext)) {
      webFiles.push(file);
      continue;
    }
    if (ext !== '.lua') continue;

    if (base === 'fxmanifest.lua') {
      if (!file.content.includes('fx_version')) {
        diagnostics.push({
          tool: 'noxes-manifest',
          file: rel,
          line: 1,
          rule: 'manifest.missing_fx_version',
          severity: 'error',
          message: 'fxmanifest.lua is missing fx_version',
          suggestedFix: "Add `fx_version 'cerulean'` at the top.",
        });
      }
      if (!/\bgame\s|\bgames\s/.test(file.content)) {
        diagnostics.push({
          tool: 'noxes-manifest',
          file: rel,
          line: 1,
          rule: 'manifest.missing_game',
          severity: 'error',
          message: 'fxmanifest.lua is missing game directive',
          suggestedFix: "Add `game 'gta5'`.",
        });
      }
    }

    const side = classifySide(rel);
    const state = { inBlockComment: false, inLongString: false };
    const blockStack: Array<{ kw: string; line: number }> = [];
    let paren = 0;
    let brace = 0;
    let bracket = 0;

    const lines = file.content.split(/\r?\n/);
    lines.forEach((raw, idx) => {
      const lineNo = idx + 1;
      const uncommented = stripLuaLineComment(raw);
      const code = sanitizeLuaLine(raw, state);

      if (
        uncommented.includes('discord.com/api/webhooks/') ||
        uncommented.includes('discordapp.com/api/webhooks/')
      ) {
        diagnostics.push({
          tool: 'noxes-security',
          file: rel,
          line: lineNo,
          rule: 'security.hardcoded_webhook',
          severity: 'error',
          message: 'Hardcoded Discord webhook URL detected',
          suggestedFix: 'Move webhook URLs to server convars (GetConvar).',
        });
      }
      if (/\b(?:Citizen\.)?Wait\(0\)/.test(uncommented)) {
        diagnostics.push({
          tool: 'noxes-perf',
          file: rel,
          line: lineNo,
          rule: 'perf.wait_zero',
          severity: 'warning',
          message: 'Wait(0) loop found — ensure dynamic sleep when player is far away.',
          suggestedFix: 'Use Wait(1000) idle sleep and Wait(0) only in active range.',
        });
      }
      if (side === 'client' && uncommented.includes('TriggerClientEvent(')) {
        diagnostics.push({
          tool: 'noxes-boundary',
          file: rel,
          line: lineNo,
          rule: 'boundary.server_native_in_client',
          severity: 'error',
          message: 'TriggerClientEvent is a server-only function called in a client script',
          suggestedFix: 'Use TriggerEvent locally or move broadcast logic to server/.',
        });
      }
      if (
        side === 'server' &&
        (uncommented.includes('RegisterNUICallback(') || uncommented.includes('SendNUIMessage('))
      ) {
        diagnostics.push({
          tool: 'noxes-boundary',
          file: rel,
          line: lineNo,
          rule: 'boundary.client_native_in_server',
          severity: 'error',
          message: 'NUI APIs (RegisterNUICallback/SendNUIMessage) are client-only',
          suggestedFix: 'Move NUI calls to a client script.',
        });
      }

      const nuiMatch = uncommented.match(/RegisterNUICallback\(\s*['"]([^'"]+)['"]/);
      if (nuiMatch) nuiCallbacks.add(nuiMatch[1]);

      if (
        (uncommented.includes('MySQL.') || uncommented.includes('oxmysql')) &&
        (uncommented.includes('string.format(') || uncommented.includes('..'))
      ) {
        diagnostics.push({
          tool: 'noxes-security',
          file: rel,
          line: lineNo,
          rule: 'security.sql_injection_risk',
          severity: 'warning',
          message: 'Dynamic SQL concatenation/formatting detected near oxmysql call',
          suggestedFix: 'Use parameterized queries (`?` placeholders).',
        });
      }

      for (const ch of code) {
        if (ch === '(') paren++;
        else if (ch === ')') paren--;
        else if (ch === '{') brace++;
        else if (ch === '}') brace--;
        else if (ch === '[') bracket++;
        else if (ch === ']') bracket--;
      }

      const tokens = code.split(/[^A-Za-z0-9_]+/).filter(Boolean);
      for (const tok of tokens) {
        if (tok === 'function' || tok === 'if' || tok === 'for' || tok === 'while' || tok === 'repeat') {
          blockStack.push({ kw: tok, line: lineNo });
        } else if (tok === 'until' && blockStack[blockStack.length - 1]?.kw === 'repeat') {
          blockStack.pop();
        } else if (tok === 'end') {
          if (blockStack.length === 0) {
            diagnostics.push({
              tool: 'noxes-lua',
              file: rel,
              line: lineNo,
              rule: 'lua.unexpected_end',
              severity: 'error',
              message: "Unexpected 'end' with no matching opening block",
            });
          } else {
            blockStack.pop();
          }
        }
      }
    });

    if (paren !== 0 || brace !== 0 || bracket !== 0) {
      diagnostics.push({
        tool: 'noxes-lua',
        file: rel,
        rule: 'lua.unbalanced_delimiters',
        severity: 'error',
        message: `Unbalanced delimiters (paren=${paren}, brace=${brace}, bracket=${bracket})`,
      });
    }
    const unclosed = blockStack[blockStack.length - 1];
    if (unclosed) {
      const closer = unclosed.kw === 'repeat' ? 'until' : 'end';
      diagnostics.push({
        tool: 'noxes-lua',
        file: rel,
        line: unclosed.line,
        rule: 'lua.unclosed_block',
        severity: 'error',
        message: `Unclosed '${unclosed.kw}' block starting at line ${unclosed.line} (missing '${closer}')`,
      });
    }
  }

  for (const sqlFile of sqlFiles) {
    const rel = sqlFile.path.replace(/\\/g, '/');
    let parens = 0;
    sqlFile.content.split(/\r?\n/).forEach((raw, idx) => {
      const trimmed = raw.trim();
      if (!trimmed || trimmed.startsWith('--')) return;
      const upper = trimmed.toUpperCase();
      if (upper.startsWith('CREATE TABLE') && !upper.includes('IF NOT EXISTS')) {
        diagnostics.push({
          tool: 'noxes-sql',
          file: rel,
          line: idx + 1,
          rule: 'sql.missing_if_not_exists',
          severity: 'warning',
          message: 'CREATE TABLE without IF NOT EXISTS may fail on re-run',
          suggestedFix: 'Use CREATE TABLE IF NOT EXISTS.',
        });
      }
      if (upper.includes('DROP TABLE') || upper.includes('TRUNCATE TABLE')) {
        diagnostics.push({
          tool: 'noxes-sql',
          file: rel,
          line: idx + 1,
          rule: 'sql.destructive_ddl',
          severity: 'warning',
          message: 'Destructive SQL statement detected',
        });
      }
      for (const ch of trimmed) {
        if (ch === '(') parens++;
        else if (ch === ')') parens--;
      }
    });
    if (parens !== 0) {
      diagnostics.push({
        tool: 'noxes-sql',
        file: rel,
        rule: 'sql.unbalanced_parens',
        severity: 'error',
        message: `Unbalanced parentheses in SQL file (delta=${parens})`,
      });
    }
  }

  for (const webFile of webFiles) {
    const rel = webFile.path.replace(/\\/g, '/');
    webFile.content.split(/\r?\n/).forEach((raw, idx) => {
      if (raw.includes('eval(')) {
        diagnostics.push({
          tool: 'noxes-nui',
          file: rel,
          line: idx + 1,
          rule: 'nui.unsafe_eval',
          severity: 'error',
          message: 'eval() is forbidden in FiveM NUI code',
        });
      }
      if (raw.includes('innerHTML') && raw.includes('=')) {
        diagnostics.push({
          tool: 'noxes-nui',
          file: rel,
          line: idx + 1,
          rule: 'nui.xss_inner_html',
          severity: 'warning',
          message: 'Direct innerHTML assignment risks XSS with untrusted player strings',
        });
      }
      const fetchMatch = raw.match(/GetParentResourceName\(\)\}?\/([A-Za-z0-9_-]+)/);
      if (fetchMatch && nuiCallbacks.size > 0 && !nuiCallbacks.has(fetchMatch[1])) {
        diagnostics.push({
          tool: 'noxes-nui',
          file: rel,
          line: idx + 1,
          rule: 'nui.unregistered_callback',
          severity: 'error',
          message: `NUI calls callback '${fetchMatch[1]}', but no RegisterNUICallback('${fetchMatch[1]}', ...) was found in Lua`,
        });
      }
    });
  }

  const errorCount = diagnostics.filter((d) => d.severity === 'error').length;
  const warnCount = diagnostics.filter((d) => d.severity === 'warning').length;
  const passed = errorCount === 0;
  const durationMs = Date.now() - started;

  checks.push({
    name: 'ts_fallback_static',
    passed,
    skipped: false,
    durationMs,
    summary: `Checked ${files.length} file(s), ${errorCount} error(s), ${warnCount} warning(s)`,
  });

  return {
    resourcePath,
    passed,
    escrowProtected,
    checks,
    diagnostics,
    summary: `${passed ? 'PASS' : 'FAIL'} — ${errorCount} error(s), ${warnCount} warning(s)`,
    durationMs,
    engine: 'ts-fallback',
    errorSignature: computeErrorSignature(diagnostics),
  };
}

/**
 * Verify a proposed set of files inside an isolated temporary sandbox folder.
 * Uses the native Rust `noxes-verify` CLI (which also runs luac54/selene/dotnet
 * when available in Noxes Cloud) and falls back cleanly to pure TS checks.
 */
export async function verifyFileSet(
  files: ProposedFile[],
  options: { singleFileGate?: boolean; label?: string } = {},
): Promise<ExtendedVerificationReport> {
  const safeFiles: ProposedFile[] = [];
  for (const file of files) {
    const safe = sanitizeRelativePath(String(file.path ?? ''));
    if (!safe) {
      return {
        resourcePath: options.label ?? 'staged',
        passed: false,
        escrowProtected: false,
        checks: [],
        diagnostics: [
          {
            tool: 'noxes-policy',
            file: String(file.path ?? ''),
            rule: 'path.unsafe',
            severity: 'error',
            message: `Unsafe path rejected before verification: ${file.path}`,
          },
        ],
        summary: 'FAIL — unsafe file path rejected',
        durationMs: 0,
        engine: 'ts-fallback',
        errorSignature: `unsafe-path:${file.path}`,
      };
    }
    safeFiles.push({ path: safe, content: String(file.content ?? '') });
  }

  // Single-file writes from propose_remote_write shouldn't fail solely because
  // sibling fxmanifest.lua wasn't included in the single-file payload.
  const binary = options.singleFileGate ? null : await findVerifyBinary();
  if (!binary) {
    return runTsFallbackVerify(safeFiles, options.label ?? 'staged');
  }

  const sandboxDir = await fs.mkdtemp(path.join(os.tmpdir(), 'noxes-verify-'));
  try {
    for (const file of safeFiles) {
      const target = path.join(sandboxDir, file.path);
      await fs.mkdir(path.dirname(target), { recursive: true });
      await fs.writeFile(target, file.content, 'utf8');
    }

    // Seed FiveM Selene globals when the resource does not ship its own selene.toml.
    const hasOwnSelene = safeFiles.some((f) => path.basename(f.path) === 'selene.toml');
    if (!hasOwnSelene) {
      const seleneCandidates = [
        '/etc/noxes',
        path.resolve(process.cwd(), '../cloud-worker'),
        path.resolve(process.cwd(), 'apps/cloud-worker'),
      ];
      for (const cfgDir of seleneCandidates) {
        try {
          await fs.access(path.join(cfgDir, 'selene.toml'));
          await fs.copyFile(path.join(cfgDir, 'selene.toml'), path.join(sandboxDir, 'selene.toml'));
          await fs.copyFile(path.join(cfgDir, 'fivem.yml'), path.join(sandboxDir, 'fivem.yml'));
          break;
        } catch {
          // try next candidate
        }
      }
    }

    let rawJson = '';
    try {
      const { stdout } = await execFileAsync(binary, ['verify', sandboxDir], {
        timeout: 15_000,
        maxBuffer: 2 * 1024 * 1024,
      });
      rawJson = stdout;
    } catch (err: any) {
      // `noxes-verify` exits with code 1 when verification finds errors, still emitting valid JSON.
      if (typeof err?.stdout === 'string' && err.stdout.trim().startsWith('{')) {
        rawJson = err.stdout;
      } else {
        return runTsFallbackVerify(safeFiles, options.label ?? 'staged');
      }
    }

    const parsed = JSON.parse(rawJson);
    const diagnostics = (parsed.diagnostics ?? []) as Diagnostic[];
    return {
      resourcePath: options.label ?? parsed.resourcePath ?? 'staged',
      passed: Boolean(parsed.passed),
      escrowProtected: Boolean(parsed.escrowProtected),
      checks: parsed.checks ?? [],
      diagnostics,
      summary: String(parsed.summary ?? ''),
      durationMs: Number(parsed.durationMs ?? 0),
      engine: 'noxes-verify',
      errorSignature: parsed.errorSignature ?? computeErrorSignature(diagnostics),
    };
  } finally {
    await fs.rm(sandboxDir, { recursive: true, force: true }).catch(() => {});
  }
}

export interface ServerResourceSummary {
  resourceName: string;
  relativePath: string;
  dependencies?: unknown;
}

export function analyzeServerContracts(resources: ServerResourceSummary[]) {
  const byName = new Map<string, ServerResourceSummary[]>();
  for (const r of resources) {
    const key = r.resourceName.toLowerCase();
    const list = byName.get(key) ?? [];
    list.push(r);
    byName.set(key, list);
  }

  const duplicates = Array.from(byName.entries())
    .filter(([, list]) => list.length > 1)
    .map(([name, list]) => ({ name, paths: list.map((i) => i.relativePath) }));

  const missingDependencies: Array<{ resource: string; missing: string[] }> = [];
  for (const r of resources) {
    const deps = Array.isArray(r.dependencies)
      ? r.dependencies.filter((d): d is string => typeof d === 'string')
      : [];
    const missing = deps.filter((d) => !byName.has(d.toLowerCase()));
    if (missing.length > 0) {
      missingDependencies.push({ resource: r.resourceName, missing });
    }
  }

  const names = new Set(byName.keys());
  const detectedEcosystem = {
    qbcore: names.has('qb-core'),
    qbox: names.has('qbx_core'),
    esx: names.has('es_extended'),
    ox_lib: names.has('ox_lib'),
    oxmysql: names.has('oxmysql'),
    ox_inventory: names.has('ox_inventory'),
    ox_target: names.has('ox_target'),
    qb_target: names.has('qb-target'),
  };

  return {
    totalResources: resources.length,
    duplicates,
    missingDependencies,
    detectedEcosystem,
  };
}

export function checkResourceDependencies(
  resources: ServerResourceSummary[],
  required: string[],
) {
  const installed = new Set(resources.map((r) => r.resourceName.toLowerCase()));
  const normalized = required.map((r) => String(r).trim()).filter(Boolean);
  const present = normalized.filter((dep) => installed.has(dep.toLowerCase()));
  const missing = normalized.filter((dep) => !installed.has(dep.toLowerCase()));
  return {
    allSatisfied: missing.length === 0,
    present,
    missing,
  };
}

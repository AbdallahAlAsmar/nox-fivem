import { prisma } from '@fivem-ai/db';
import * as os from 'os';
import * as path from 'path';
import type { AgentGateway } from '../ws/agentGateway';
import { streamChat, chatModel, type ChatContext } from '../claude/session';
import { estimateCostUsd } from '../claude/pricing';
import { sanitizeRelativePath } from '../http/pathGuard';
import {
  analyzeServerContracts,
  checkResourceDependencies,
  isVerifiableFile,
  verifyFileSet,
} from '../verify/verifyService';
import {
  runLogicSandbox,
  verifyNuiRuntime,
  type SandboxMode,
} from '../sandbox/sandboxService';
import {
  checkAssetBudgets,
  runBlenderAssetJob,
  WEED_PACK_PRESET,
  type AssetJobItem,
} from '../assets/assetPipeline';
import { buildWeedFeatureBundle, LocalAssetLibrary } from '../bundles/bundleEngine';
import {
  parseYmapXml,
  syncEntitiesToLuaConfig,
  validateMapPlacements,
} from '../maps/mapSync';
import { buildVehiclePack, buildWeaponPack } from '../assets/weaponVehiclePipeline';
import { inspectBinaryWithRea } from '../analysis/reaAdapter';
import {
  translateFrameworkCode,
  type FrameworkName,
} from '../translate/frameworkTranslator';
import { evaluateResmonGate } from '../perf/resmonGate';
import {
  get3dSkillContext,
  runSand3dJob,
  type AssetCategory,
  type Sand3dPreset,
} from '../assets/sand3dService';
import { queryAwesomeBlenderCatalog, type AwesomeBlenderEntry } from '../assets/awesomeBlenderCatalog';
import { getScenarioBridgeStatus } from '../assets/scenarioAdapter';
import { resolveAi3dMesh } from '../assets/ai3dProviders';

export const MAX_TOOL_ITERATIONS = 10;
const MAX_IDENTICAL_VERIFY_FAILURES = 2;
const CLOUD_TOOLS = new Set([
  'verify_proposed_files',
  'analyze_server_contracts',
  'check_resource_dependencies',
  'run_logic_sandbox',
  'verify_nui_runtime',
  'generate_prop_assets',
  'get_3d_modeling_skills',
  'generate_sand3d_model',
  'generate_ai_3d_from_prompt',
  'scenario_blender_status',
  'check_asset_budget',
  'build_feature_bundle',
  'sync_codewalker_ymap',
  'search_asset_library',
  'build_weapon_skin_pack',
  'build_custom_weapon_pack',
  'build_vehicle_pack',
  'inspect_binary_with_rea',
  'translate_framework_code',
  'evaluate_resmon_gate',
]);

function effectiveMaxIterations(): number {
  const parsed = Number(process.env.NOXES_MAX_TOOL_ITERATIONS);
  if (Number.isInteger(parsed) && parsed >= 1 && parsed <= 50) return parsed;
  return MAX_TOOL_ITERATIONS;
}
const HISTORY_WINDOW = 30;

/**
 * Slice history to at most HISTORY_WINDOW messages WITHOUT splitting an
 * assistant-tool_calls message from its trailing tool-result messages: the
 * provider rejects a window that opens (or contains) a dangling assistant
 * tool_calls sequence with a 400. Walk back from the naive window edge to the
 * oldest role:'user' message at-or-before it — every turn starts with a user
 * message, so cutting there keeps each assistant→tool group intact.
 */
function windowHistoryAtTurnBoundary<T extends { role: string }>(messages: T[]): T[] {
  if (messages.length <= HISTORY_WINDOW) return messages;
  let start = messages.length - HISTORY_WINDOW;
  while (start > 0 && messages[start].role !== 'user') {
    start--;
  }
  // Degenerate case (no user message inside the window at all): fall back to
  // the hard edge rather than growing the prompt unboundedly.
  return start > 0 ? messages.slice(start) : messages.slice(-HISTORY_WINDOW);
}

/** Thrown when an org's conversation or monthly cost cap blocks a chat turn. */
export class ChatCapError extends Error {
  readonly scope: 'conversation' | 'monthly';
  readonly limit: number;

  constructor(scope: 'conversation' | 'monthly', limit: number) {
    super(
      scope === 'monthly'
        ? `Monthly cost cap of $${limit.toFixed(2)} reached for this organization.`
        : `Conversation cost cap of $${limit.toFixed(2)} reached for this thread.`
    );
    this.name = 'ChatCapError';
    this.scope = scope;
    this.limit = limit;
  }
}

/** First instant of the current calendar month (local time). */
export function startOfMonth(): Date {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), 1);
}

/**
 * Sum estimated costs of the current thread's usage rows (conversation cap)
 * plus the org's calendar-month total (monthly cap), and throw ChatCapError
 * when either is at/over its configured Organization cap.
 */
export async function assertWithinCostCaps(orgId: string, threadId: string): Promise<void> {
  const org = await prisma.organization.findUnique({
    where: { id: orgId },
    select: {
      conversation_cost_cap_usd: true,
      monthly_cost_cap_usd: true,
    },
  });
  if (!org) return; // No org row — nothing to enforce against.

  const conversationCap =
    org.conversation_cost_cap_usd != null ? Number(org.conversation_cost_cap_usd) : null;
  if (conversationCap !== null && conversationCap >= 0) {
    const agg = await prisma.usage.aggregate({
      where: { threadId },
      _sum: { costUsd: true },
    });
    const spent = Number(agg._sum.costUsd ?? 0);
    if (spent >= conversationCap) {
      throw new ChatCapError('conversation', conversationCap);
    }
  }

  const monthlyCap = org.monthly_cost_cap_usd != null ? Number(org.monthly_cost_cap_usd) : null;
  if (monthlyCap !== null && monthlyCap >= 0) {
    const agg = await prisma.usage.aggregate({
      where: { orgId, createdAt: { gte: startOfMonth() } },
      _sum: { costUsd: true },
    });
    const spent = Number(agg._sum.costUsd ?? 0);
    if (spent >= monthlyCap) {
      throw new ChatCapError('monthly', monthlyCap);
    }
  }
}

/**
 * Mid-turn re-check used between tool-loop iterations. Each completed LLM call
 * persists its Usage row (see claude/session.ts), so aggregating by threadId
 * here sees the running cost of THIS turn plus everything before it — no
 * caller-side accumulation needed.
 */
async function recheckConversationCap(context: ChatContext): Promise<void> {
  if (!context.orgId) return;
  const org = await prisma.organization.findUnique({
    where: { id: context.orgId },
    select: { conversation_cost_cap_usd: true },
  });
  const conversationCap =
    org?.conversation_cost_cap_usd != null ? Number(org.conversation_cost_cap_usd) : null;
  if (conversationCap === null || conversationCap < 0) return;

  const agg = await prisma.usage.aggregate({
    where: { threadId: context.threadId },
    _sum: { costUsd: true },
  });
  const spent = Number(agg._sum.costUsd ?? 0);
  if (spent >= conversationCap) {
    throw new ChatCapError('conversation', conversationCap);
  }
}

function summarizeToolArgs(toolName: string, args: any): string {
  if (!args || typeof args !== 'object') return '';
  if (typeof args.path === 'string' && args.path) {
    if (typeof args.startLine === 'number' || typeof args.endLine === 'number') {
      return `${args.path}:${args.startLine ?? 1}-${args.endLine ?? ''}`;
    }
    return args.path;
  }
  if (typeof args.resourceName === 'string' && args.resourceName) return args.resourceName;
  if (typeof args.assetName === 'string' && args.assetName) return args.assetName;
  if (Array.isArray(args.files)) return `${args.files.length} file(s)`;
  if (Array.isArray(args.dependencies)) return args.dependencies.join(', ');
  if (typeof args.category === 'string') return args.category;
  if (typeof args.prompt === 'string') return args.prompt.slice(0, 60);
  return toolName;
}

function summarizeToolResult(result: any): { ok: boolean; summary: string } {
  if (!result || typeof result !== 'object') return { ok: true, summary: 'done' };
  if (typeof result.error === 'string' && result.error) {
    return { ok: false, summary: result.error.slice(0, 120) };
  }
  if (result.status === 'staged') {
    return { ok: true, summary: `staged ${result.path || ''}`.trim() };
  }
  if (result.status === 'needs_fix') {
    return { ok: false, summary: result.message || 'needs fix' };
  }
  if (typeof result.summary === 'string' && result.summary) {
    return { ok: result.passed !== false, summary: result.summary.slice(0, 120) };
  }
  if (typeof result.path === 'string' && typeof result.size === 'number') {
    return { ok: true, summary: `${result.path} (${Math.ceil(result.size / 1024)} KB)` };
  }
  if (Array.isArray(result.entries)) {
    return { ok: true, summary: `${result.entries.length} entries` };
  }
  return { ok: result.passed !== false, summary: 'done' };
}

export async function handleChatMessage(
  gateway: AgentGateway,
  serverId: string,
  threadId: string,
  userId: string,
  userMessage: string,
  onStream: (chunk: { type: string; content: string; summary?: string; skillUsed?: string; name?: string; ok?: boolean }) => void,
  selectedSkills?: string[],
  modelOverride?: string,
): Promise<void> {
  const server = await prisma.server.findUnique({
    where: { id: serverId },
    include: { resources: true },
  });

  if (!server) throw new Error('Server not found');

  const allPreviousMessages = await prisma.chatMessage.findMany({
    where: { threadId },
    orderBy: { createdAt: 'asc' },
  });
  // Window history to the last N messages so long threads don't grow the
  // prompt (and its token cost) without bound — cut at a turn boundary so a
  // window never opens on a dangling assistant-tool_calls sequence.
  const previousMessages = windowHistoryAtTurnBoundary(allPreviousMessages);

  // Enforce org cost caps BEFORE the first LLM call of the turn. Thrown
  // ChatCapError propagates to the HTTP layer, which maps it to a typed 402.
  await assertWithinCostCaps(server.orgId, threadId);

  await prisma.chatMessage.create({
    data: { threadId, role: 'user', content: userMessage },
  });

  const isAgentConnected = gateway.isConnected(serverId);
  // orgId always comes from the DB row for this server — callers must have
  // already verified the caller's org owns it before invoking the chat flow.
  const context: ChatContext = {
    serverId,
    threadId,
    userId,
    orgId: server.orgId,
    framework: server.framework,
    resources: server.resources,
    previousMessages,
    selectedSkills,
    isAgentConnected,
    model: modelOverride?.trim() || undefined,
  };

  try {
    let currentTurnMessages: any[] = [{ role: 'user', content: userMessage }];
    let iterations = 0;
    let lastErrorSignature: string | null = null;
    let repeatedErrorCount = 0;
    const maxIterations = effectiveMaxIterations();

    while (true) {
      // Hard stop for runaway tool loops — without it a model that keeps
      // requesting tools would loop (and spend) indefinitely.
      if (++iterations > maxIterations) {
        const limitMsg = 'Reached tool-call limit for this turn.';
        onStream({ type: 'text', content: `\n\n${limitMsg}` });
        await prisma.chatMessage.create({
          data: { threadId, role: 'assistant', content: limitMsg, model: chatModel() },
        });
        break;
      }

      let assistantContent = '';
      const toolCalls: any[] = [];
      let hasToolCalls = false;
      let toolError = false;
      let cycleDetected = false;

      for await (const chunk of streamChat(context, currentTurnMessages)) {
        if (chunk.type === 'thinking') {
          onStream({ type: 'thinking', content: chunk.content });
        } else if (chunk.type === 'tool_delta') {
          onStream({ type: 'tool_preparing', content: '', name: (chunk as any).toolName });
        } else if (chunk.type === 'text') {
          assistantContent += chunk.content;
          onStream({ type: 'text', content: chunk.content, skillUsed: chunk.skillUsed });
        } else if (chunk.type === 'tool_use') {
          hasToolCalls = true;
          const argSummary = summarizeToolArgs(chunk.toolName!, chunk.toolArgs);
          onStream({ type: 'tool_start', content: argSummary, name: chunk.toolName });
          const isCloudTool = CLOUD_TOOLS.has(chunk.toolName ?? '');
          if (!isCloudTool && !isAgentConnected) {
            onStream({ type: 'error', content: `Agent is not connected for server ${serverId}. Pair your server first to enable file operations.` });
            toolError = true;
            break;
          }
          let result: any;
          try {
            result = await handleToolCall(
              gateway,
              serverId,
              threadId,
              userId,
              { orgId: server.orgId, resources: server.resources },
              chunk.toolName!,
              chunk.toolArgs!,
            );
          } catch (toolExecErr: any) {
            result = {
              error: toolExecErr?.message || String(toolExecErr),
              toolName: chunk.toolName,
              status: 'error',
            };
          }
          toolCalls.push({ id: chunk.toolId || crypto.randomUUID(), name: chunk.toolName, arguments: chunk.toolArgs, result });
          const resMeta = summarizeToolResult(result);
          onStream({
            type: 'tool_result',
            content: typeof result === 'string' ? result : JSON.stringify(result),
            summary: resMeta.summary,
            name: chunk.toolName,
            ok: resMeta.ok,
          });

          // Cycle detection: stop early if the self-healing loop repeats the exact same failing verification signature.
          const sig =
            result &&
            typeof result === 'object' &&
            (result.status === 'needs_fix' || result.passed === false)
              ? (result.errorSignature ?? result.verification?.errorSignature ?? null)
              : null;
          if (sig) {
            if (sig === lastErrorSignature) {
              repeatedErrorCount++;
              if (repeatedErrorCount >= MAX_IDENTICAL_VERIFY_FAILURES) {
                cycleDetected = true;
              }
            } else {
              lastErrorSignature = sig;
              repeatedErrorCount = 1;
            }
          } else if (result?.passed === true || result?.status === 'staged') {
            lastErrorSignature = null;
            repeatedErrorCount = 0;
          }
        }
      }

      if (toolError) break;

      // Save assistant message to DB
      await prisma.chatMessage.create({
        data: {
          threadId,
          role: 'assistant',
          content: assistantContent,
          toolCalls,
          model: chatModel(),
        },
      }).catch(() => {});

      if (cycleDetected) {
        const stopMsg = 'Stopped self-healing loop because verification failed with the same error twice in a row. Review the diagnostics above before retrying.';
        onStream({ type: 'text', content: `\n\n${stopMsg}` });
        await prisma.chatMessage.create({
          data: { threadId, role: 'assistant', content: stopMsg, model: chatModel() },
        }).catch(() => {});
        break;
      }

      if (hasToolCalls) {
        // Save tool results as separate messages so the LLM remembers them
        for (const tc of toolCalls) {
          await prisma.chatMessage.create({
            data: {
              threadId,
              role: 'tool',
              content: typeof tc.result === 'string' ? tc.result : JSON.stringify(tc.result),
              toolCalls: [tc],
              model: chatModel(),
            },
          });
        }

        // Update context to include the new messages from DB, windowed to the
        // same HISTORY_WINDOW bound as the initial load (turn-boundary safe).
        const allMessages = await prisma.chatMessage.findMany({
          where: { threadId },
          orderBy: { createdAt: 'asc' },
        });
        context.previousMessages = windowHistoryAtTurnBoundary(allMessages);

        // Each completed LLM call above persisted its Usage row — re-check the
        // conversation cap before paying for another tool-loop iteration.
        await recheckConversationCap(context);

        // Reset turn messages, streamChat will use context.previousMessages
        currentTurnMessages = [];
      } else {
        break; // No tool calls, we're done
      }
    }
  } catch (error: any) {
    // Cost-cap rejections are typed control flow, not stream errors — let them
    // propagate so the HTTP layer can answer with the typed 402 shape.
    if (error instanceof ChatCapError) throw error;
    onStream({ type: 'error', content: error.message });
  }
}

/** "." is the server-data root. The shared sanitizer rejects empty paths because
 * other callers use it for writes; directory listing still needs the root. */
function toolPath(input: unknown): string | null {
  const raw = String(input ?? '').trim();
  if (raw === '' || raw === '.' || raw === './') return '.';
  return sanitizeRelativePath(raw);
}

async function handleToolCall(gateway: AgentGateway, serverId: string, threadId: string, userId: string, user: any, toolName: string, args: any): Promise<any> {
  if (!CLOUD_TOOLS.has(toolName) && !gateway.isConnected(serverId)) {
    return { error: `Agent is not connected for server ${serverId}. Pair your server first to enable file operations.`, toolName, status: 'disconnected' };
  }

  // Add argument validation based on tool type
  switch (toolName) {
    case 'verify_proposed_files': {
      const files = Array.isArray(args?.files) ? args.files.slice(0, 50) : [];
      return verifyFileSet(files, { label: typeof args?.label === 'string' ? args.label : 'staged' });
    }
    case 'analyze_server_contracts': {
      return analyzeServerContracts(user.resources ?? []);
    }
    case 'check_resource_dependencies': {
      const deps = Array.isArray(args?.dependencies) ? args.dependencies : [];
      return checkResourceDependencies(user.resources ?? [], deps);
    }
    case 'run_logic_sandbox': {
      const files = Array.isArray(args?.files) ? args.files.slice(0, 50) : [];
      const mode: SandboxMode =
        args?.mode === 'test' || args?.mode === 'fuzz' || args?.mode === 'both'
          ? args.mode
          : 'both';
      return runLogicSandbox(files, mode);
    }
    case 'verify_nui_runtime': {
      const files = Array.isArray(args?.files) ? args.files.slice(0, 50) : [];
      const webDir = typeof args?.webDir === 'string' ? args.webDir : 'web';
      return verifyNuiRuntime(files, webDir);
    }
    case 'get_3d_modeling_skills': {
      const cat = String(args?.category ?? 'general') as AssetCategory;
      const validCats: AssetCategory[] = [
        'weapon',
        'prop',
        'vehicle',
        'vegetation',
        'environment',
        'general',
      ];
      return get3dSkillContext(
        validCats.includes(cat) ? cat : 'general',
        Boolean(args?.includeFullApi),
      );
    }
    case 'generate_sand3d_model': {
      const validPresets: Sand3dPreset[] = [
        'tactical_smg',
        'watering_can_pro',
        'weapon_crate',
        'weed_stage1',
        'weed_stage2',
        'weed_stage3',
        'weed_plant_mature',
        'seed_pack',
        'fertilizer_bag',
        'grow_rack',
      ];
      const preset =
        typeof args?.preset === 'string' && validPresets.includes(args.preset as Sand3dPreset)
          ? (args.preset as Sand3dPreset)
          : undefined;
      const sandReq = {
        assetName: String(args?.assetName ?? preset ?? 'noxes_sand3d_asset'),
        preset,
        code: typeof args?.code === 'string' ? args.code : undefined,
        texturePx:
          typeof args?.texturePx === 'number' && args.texturePx >= 128 && args.texturePx <= 1024
            ? Math.round(args.texturePx)
            : 512,
        renderIcon: args?.renderIcon !== false,
      };
      const localRes = await runSand3dJob(sandReq);
      if (localRes.skipped && gateway.isConnected(serverId)) {
        try {
          const remoteRes = await gateway.sendCommand(serverId, '3d.sand3d', sandReq, 120000);
          if (remoteRes && typeof remoteRes === 'object') return remoteRes;
        } catch {
          // Fall through to free cloud HF Space fallback below
        }
      }
      if (localRes.skipped) {
        const aiFallback = await resolveAi3dMesh({
          assetName: sandReq.assetName,
          prompt: `${sandReq.preset || sandReq.assetName} game-ready FiveM 3D prop`,
          preferredBackend: 'hf_free_spaces',
          outputDir: path.join(os.tmpdir(), 'noxes-ai-3d', sandReq.assetName.replace(/[^a-zA-Z0-9_-]/g, '_') || 'asset'),
        });
        if (aiFallback.glbPath) {
          return {
            passed: true,
            skipped: false,
            assetName: sandReq.assetName,
            preset: sandReq.preset ?? null,
            glbPath: aiFallback.glbPath,
            iconPath: null,
            budget: null,
            summary: aiFallback.note,
          };
        }
      }
      return localRes;
    }
    case 'generate_ai_3d_from_prompt': {
      const assetName = String(args?.assetName ?? 'noxes_ai_prop');
      const prompt = String(args?.prompt ?? 'tactical prop');
      const refUrl = typeof args?.referenceImageUrl === 'string' ? args.referenceImageUrl : undefined;
      const safeAsset = assetName.replace(/[^a-zA-Z0-9_-]/g, '_') || 'noxes_ai_prop';
      const outDir = process.platform === 'win32'
        ? path.join('D:\\NoxesTools\\demo-sand3d\\ai_3d', safeAsset)
        : path.join(os.tmpdir(), 'noxes-ai-3d', safeAsset);
      return resolveAi3dMesh({
        assetName,
        prompt,
        referenceImageUrl: refUrl,
        preferredBackend:
          process.env.NOXES_TRELLIS_URL?.trim()
            ? 'trellis_cloud_gpu'
            : process.env.NOXES_HUNYUAN3D_URL?.trim()
              ? 'hunyuan3d_cloud_gpu'
              : 'hf_free_spaces',
        outputDir: outDir,
      });
    }
    case 'scenario_blender_status': {
      const cat = typeof args?.catalogCategory === 'string'
        ? (args.catalogCategory as AwesomeBlenderEntry['category'])
        : undefined;
      const kw = typeof args?.keyword === 'string' ? args.keyword : undefined;
      return {
        scenario: await getScenarioBridgeStatus(),
        cc0Catalog: queryAwesomeBlenderCatalog(cat, kw),
      };
    }
    case 'generate_prop_assets': {
      const packName = typeof args?.packName === 'string' ? args.packName : 'noxes_props';
      const specs: AssetJobItem[] =
        args?.preset === 'weed_pack'
          ? WEED_PACK_PRESET
          : Array.isArray(args?.assets)
            ? (args.assets.slice(0, 20) as AssetJobItem[])
            : WEED_PACK_PRESET;
      return runBlenderAssetJob(packName, specs);
    }
    case 'check_asset_budget': {
      const budgets = Array.isArray(args?.budgets) ? args.budgets : [];
      return checkAssetBudgets(budgets);
    }
    case 'build_feature_bundle': {
      return buildWeedFeatureBundle({
        bundleId: typeof args?.bundleId === 'string' ? args.bundleId : undefined,
      });
    }
    case 'sync_codewalker_ymap': {
      const xml = typeof args?.ymapXml === 'string' ? args.ymapXml : '';
      const entities = parseYmapXml(xml);
      return {
        entities,
        validation: validateMapPlacements(entities),
        luaConfigSnippet: syncEntitiesToLuaConfig(entities),
      };
    }
    case 'search_asset_library': {
      const library = new LocalAssetLibrary();
      const query = typeof args?.query === 'string' ? args.query : '';
      return { results: await library.search(query) };
    }
    case 'build_weapon_skin_pack': {
      return buildWeaponPack({
        name: String(args?.name ?? 'noxes_skin'),
        mode: 'skin',
        skin: typeof args?.skin === 'string' ? args.skin : undefined,
      });
    }
    case 'build_custom_weapon_pack': {
      return buildWeaponPack({
        name: String(args?.name ?? 'noxes_rifle'),
        mode: 'custom_weapon',
        skin: typeof args?.skin === 'string' ? args.skin : undefined,
        damage: typeof args?.damage === 'number' ? args.damage : undefined,
      });
    }
    case 'build_vehicle_pack': {
      return buildVehiclePack({
        name: String(args?.name ?? 'noxes_coupe'),
        tier: args?.tier === 'B' ? 'B' : 'A',
        skin: typeof args?.skin === 'string' ? args.skin : undefined,
        referenceDescription:
          typeof args?.referenceDescription === 'string' ? args.referenceDescription : undefined,
      });
    }
    case 'inspect_binary_with_rea': {
      return inspectBinaryWithRea(
        String(args?.targetPath ?? ''),
        typeof args?.intent === 'string' ? args.intent : undefined,
      );
    }
    case 'translate_framework_code': {
      const from: FrameworkName =
        args?.from === 'qbcore' || args?.from === 'qbox' ? args.from : 'esx';
      const to: FrameworkName =
        args?.to === 'esx' || args?.to === 'qbcore' ? args.to : 'qbox';
      return translateFrameworkCode({
        code: String(args?.code ?? ''),
        filePath: typeof args?.filePath === 'string' ? args.filePath : undefined,
        from,
        to,
      });
    }
    case 'evaluate_resmon_gate': {
      return evaluateResmonGate(
        args?.before ?? { clientIdleMs: 0, clientPeakMs: 0, serverTickMs: 0 },
        args?.after ?? { clientIdleMs: 0, clientPeakMs: 0, serverTickMs: 0 },
        Array.isArray(args?.touchedFiles) ? args.touchedFiles : [],
      );
    }
    case 'read_remote_file': {
      const safe = toolPath(args.path);
      if (!safe) return { error: `Unsafe path rejected: ${args.path}`, toolName, status: 'rejected' };
      const fileRes = await gateway.sendCommand(serverId, 'fs.read', { path: safe, maxBytes: 102400 }, 30000);
      if (fileRes && typeof fileRes.content === 'string') {
        const rawContent: string = fileRes.content;
        const lines = rawContent.replace(/\r\n/g, '\n').split('\n');
        const totalLines = lines.length;
        const hasRange = typeof args.startLine === 'number' || typeof args.endLine === 'number';
        const looksMinified =
          /(^|\/)(build|dist|out)\/|\.(min\.js|min\.css|bundle\.js)$/i.test(safe) ||
          lines.some((l) => l.length > 1200);

        if (hasRange) {
          const start = Math.max(1, Math.min(totalLines, Math.floor(Number(args.startLine ?? 1))));
          const end = Math.max(start, Math.min(totalLines, Math.floor(Number(args.endLine ?? start + 150))));
          const sliced = lines
            .slice(start - 1, end)
            .map((line, idx) => `${start + idx}: ${line}`)
            .join('\n');
          const capped = sliced.length > 10000 ? sliced.slice(0, 10000) + '\n... [slice capped at 10000 chars]' : sliced;
          return {
            ...fileRes,
            startLine: start,
            endLine: end,
            totalLines,
            content: capped,
            truncated: sliced.length > 10000,
          };
        }

        if (looksMinified && rawContent.length > 1500) {
          return {
            ...fileRes,
            totalLines,
            minifiedBundle: true,
            content:
              rawContent.slice(0, 1200) +
              `\n... [minified/built bundle (${rawContent.length} chars) — inspect editable source files instead]`,
            truncated: true,
          };
        }

        const MAX_READ_CHARS = 10000;
        if (rawContent.length > MAX_READ_CHARS) {
          return {
            ...fileRes,
            totalLines,
            content:
              rawContent.slice(0, MAX_READ_CHARS) +
              `\n... [truncated ${rawContent.length - MAX_READ_CHARS} chars (total ${totalLines} lines); pass startLine/endLine to read specific sections]`,
            truncated: true,
          };
        }
        return { ...fileRes, totalLines };
      }
      return fileRes;
    }
    case 'list_remote_directory': {
      const safe = toolPath(args.path);
      if (!safe) return { error: `Unsafe path rejected: ${args.path}`, toolName, status: 'rejected' };
      // Limit maxEntries to prevent excessive memory usage
      return gateway.sendCommand(serverId, 'fs.list', { path: safe, recursive: false, maxEntries: 1000 }, 30000);
    }
    case 'get_resource_index': {
      if (typeof args.resourceName !== 'string' || args.resourceName.length > 100) {
        return { error: 'Invalid resource name', toolName, status: 'rejected' };
      }
      const resource = await prisma.resourceIndex.findFirst({ where: { serverId, resourceName: args.resourceName } });
      if (!resource) throw new Error(`Resource not found: ${args.resourceName}`);
      return { name: resource.resourceName, path: resource.relativePath, dependencies: resource.dependencies as string[], files: resource.files as string[] };
    }
    case 'propose_remote_write': {
      const safe = sanitizeRelativePath(String(args.path ?? ''));
      if (!safe) {
        return { error: `Unsafe path rejected: ${args.path}`, toolName, status: 'rejected' };
      }
      // Validate path length
      if (safe.length > 1024) {
        return { error: 'Path too long', toolName, status: 'rejected' };
      }
      // Limit newContent size to prevent excessive memory usage
      if (typeof args.newContent !== 'string' || args.newContent.length > 1024 * 1024) { // 1MB limit
        return { error: 'Content too large', toolName, status: 'rejected' };
      }
      // Gate proposed writes behind static verification so broken syntax,
      // manifest errors, or client/server boundary leaks bounce back to the
      // model for self-healing BEFORE reaching human review.
      const verification = isVerifiableFile(safe)
        ? await verifyFileSet([{ path: safe, content: args.newContent }], {
            singleFileGate: true,
            label: safe,
          })
        : null;
      if (verification && !verification.passed) {
        return {
          status: 'needs_fix',
          path: safe,
          reason: args.reason,
          errorSignature: verification.errorSignature,
          verification,
          message: 'Verification failed. Fix all error diagnostics and re-verify before proposing this write.',
        };
      }

      let currentFile: { content?: string } | null = null;
      try {
        currentFile = await gateway.sendCommand(serverId, 'fs.read', { path: safe, maxBytes: 102400 }, 30000);
      } catch {
        // Creating a new file — diff against empty content.
        currentFile = null;
      }
      const change = await prisma.change.create({
        data: {
          serverId,
          threadId,
          createdByUserId: userId,
          filesTouched: [safe],
          diff: generateDiff(currentFile?.content ?? '', args.newContent),
          status: 'pending',
        },
      });
      // Log audit event
      await prisma.auditLog.create({
        data: {
          orgId: user.orgId,
          serverId,
          userId,
          action: 'change.proposed',
          metadata: {
            changeId: change.id,
            path: safe,
            reason: args.reason,
            verified: verification?.passed ?? null,
            verificationSummary: verification?.summary ?? null,
          },
        },
      });
      return {
        changeId: change.id,
        path: safe,
        reason: args.reason,
        status: 'staged',
        ...(verification ? { verification } : {}),
      };
    }
    default:
      throw new Error(`Unknown tool: ${toolName}`);
  }
}

function generateDiff(oldContent: string, newContent: string): string {
  const lines = ['```diff', '--- Current', '+++ Proposed', ''];
  const oldLines = oldContent.replace(/\r\n/g, '\n').split('\n');
  const newLines = newContent.replace(/\r\n/g, '\n').split('\n');
  const maxLines = Math.max(oldLines.length, newLines.length);
  for (let i = 0; i < maxLines; i++) {
    const oldLine = oldLines[i];
    const newLine = newLines[i];
    if (oldLine !== undefined && newLine !== undefined) {
      if (oldLine !== newLine) { lines.push(`-${oldLine}`); lines.push(`+${newLine}`); }
      else { lines.push(` ${oldLine}`); }
    } else if (oldLine !== undefined) { lines.push(`-${oldLine}`); }
    else if (newLine !== undefined) { lines.push(`+${newLine}`); }
  }
  lines.push('```');
  return lines.join('\n');
}

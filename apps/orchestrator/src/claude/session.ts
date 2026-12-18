import OpenAI from 'openai';
import { prisma } from '@fivem-ai/db';
import { estimateCostUsd } from './pricing';
import type { ChatMessage, ResourceIndex } from '@prisma/client';

/** Model id sent to the OpenAI-compatible backend (FreeLLM profile or a pinned model). */
export function chatModel(): string {
  return process.env.OMNIROUTE_MODEL || 'agy/gemini-4-hydrogen-sonar';
}

let openaiClient: OpenAI | null = null;

function openai(): OpenAI {
  if (!openaiClient) {
    const apiKey = process.env.OMNIROUTE_API_KEY || process.env.OMNI_KEY || '';
    if (!apiKey) {
      throw new Error('OMNIROUTE_API_KEY is not set. Point it at the local FreeLLM unified key.');
    }
    openaiClient = new OpenAI({
      apiKey,
      baseURL: process.env.OMNIROUTE_BASE_URL || 'http://127.0.0.1:3101/v1',
    });
  }
  return openaiClient;
}

export interface ChatContext {
  serverId: string;
  threadId: string;
  userId: string;
  orgId?: string;
  framework: string;
  resources: ResourceIndex[];
  previousMessages: ChatMessage[];
  selectedSkills?: string[];
  isAgentConnected?: boolean;
  model?: string;
}

const COMPACT_SKILLS = [
  {
    id: 'config-editor',
    name: 'Config Editor',
    triggerKeywords: ['config', 'settings', 'options', 'convar', 'fxmanifest'],
    guidance: 'Inspect config.lua/fxmanifest first and propose minimal, framework-consistent edits.',
  },
  {
    id: 'vehicle-handler',
    name: 'Vehicle Handler',
    triggerKeywords: ['vehicle', 'car', 'cars', 'handling', 'speed', 'meta', 'garage'],
    guidance: 'Handle handling.meta/vehicles.meta values safely within realistic GTA V physics bounds.',
  },
  {
    id: 'error-fixer',
    name: 'Error Fixer',
    triggerKeywords: ['error', 'bug', 'fix', 'problem', 'crash', 'diagnostic', 'analysis', 'broken'],
    guidance: 'Read only the targeted lines (`startLine`/`endLine`), fix root cause cleanly, ignore minified build/dist bundles, and call `propose_remote_write` right away.',
  },
  {
    id: 'ui-customizer',
    name: 'UI Customizer',
    triggerKeywords: ['hud', 'ui', 'nui', 'html', 'css', 'javascript', 'callback', 'menu', 'overlay'],
    guidance: 'Keep RegisterNUICallback <-> fetch(`https://${GetParentResourceName()}/...`) contracts synced, avoid eval/innerHTML XSS, and set ui_page/files in fxmanifest.',
  },
  {
    id: 'fivem-dev',
    name: 'FiveM Dev',
    triggerKeywords: ['fivem', 'qbcore', 'qbox', 'esx', 'ox_lib', 'oxmysql', 'ox_inventory', 'resmon', 'event', 'lua', 'script'],
    guidance: 'Follow client/server boundary safety, validate RegisterNetEvent inputs/coords/permissions server-side, parameterize oxmysql queries, and avoid busy Wait(0) loops.',
  },
];

function extractIntentText(context: ChatContext, turnMessages: any[]): string {
  const pieces: string[] = [];
  for (const m of turnMessages) {
    if (typeof m?.content === 'string') pieces.push(m.content);
  }
  const recentUsers = context.previousMessages
    .filter((m) => m.role === 'user')
    .slice(-2);
  for (const m of recentUsers) {
    pieces.push(m.content);
  }
  return pieces.join('\n').toLowerCase();
}

function getRelevantSkills(context: ChatContext, intentText: string) {
  if (context.selectedSkills && context.selectedSkills.length > 0) {
    return COMPACT_SKILLS.filter((s) => context.selectedSkills!.includes(s.id));
  }
  return COMPACT_SKILLS.filter((s) =>
    s.triggerKeywords.some((kw) => intentText.includes(kw)),
  );
}

function buildSystemPrompt(context: ChatContext, intentText: string): string {
  const activeSkills = getRelevantSkills(context, intentText);
  const resourcesList = context.resources
    .slice(0, 30)
    .map((r) => `${r.resourceName} (${r.relativePath})`)
    .join(', ');

  const skillsSection = activeSkills.length
    ? `\nFocus: ${activeSkills.map((s) => `[${s.name}] ${s.guidance}`).join(' ')}`
    : '';

  const agentStatus = context.isAgentConnected
    ? 'Agent connected (file tools available).'
    : 'Agent offline (file tools unavailable; explain fixes or run cloud tools without calling remote file tools).';

  return `You are Noxes, a FiveM development assistant (${context.framework}, server ${context.serverId}). ${agentStatus}${skillsSection}
Resources (${context.resources.length}): ${resourcesList || 'none scanned'}
Rules:
- Be concise and technical. Never open replies with "I am Noxes", "made by Noxes Team", or self-intros unless explicitly asked who you are.
- Read targeted line ranges (\`startLine\`/\`endLine\`) with \`read_remote_file\` before editing. Avoid reading compiled \`build/\`/\`dist/\`/\`*.min.js\` bundles.
- Before calling \`propose_remote_write\`, verify code with \`verify_proposed_files\` (or let \`propose_remote_write\` gate it) and never claim changes are staged unless \`propose_remote_write\` returned \`status: "staged"\`.
- Do NOT rewrite valid FiveM CfxLua syntax (\`+=\`, \`-=\`, \`?.\`, \`?[k]\`, backtick hashes).
- When asked to fix errors, read the affected lines and stage real fixes with \`propose_remote_write\` in the same turn.
- For custom 3D assets/props/weapons/vehicles, call \`get_3d_modeling_skills\` + \`generate_sand3d_model\` or \`generate_ai_3d_from_prompt\`.`;
}

const COMPACT_TEXT_LIMIT = 500;
const COMPACT_ARG_LIMIT = 400;
export const MAX_PROMPT_HISTORY_CHARS = 48_000;

function compactToolResultContent(raw: string): string {
  if (raw.length <= COMPACT_TEXT_LIMIT) return raw;
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      const compact: Record<string, unknown> = {
        _compacted: true,
        omittedChars: raw.length,
      };
      for (const key of ['path', 'status', 'passed', 'error', 'summary', 'totalLines', 'minifiedBundle', 'changeId', 'reason']) {
        if (parsed[key] !== undefined) compact[key] = parsed[key];
      }
      if (typeof parsed.content === 'string') {
        compact.preview = parsed.content.slice(0, 180);
      }
      return JSON.stringify(compact);
    }
  } catch {
    // plain text fallback
  }
  return `${raw.slice(0, 260)}... [compacted ${raw.length} chars]`;
}

function compactToolCallArgs(rawArgs: unknown): string {
  const serialized = typeof rawArgs === 'string' ? rawArgs : JSON.stringify(rawArgs ?? {});
  if (serialized.length <= COMPACT_ARG_LIMIT) return serialized;
  try {
    const obj = typeof rawArgs === 'string' ? JSON.parse(rawArgs) : rawArgs;
    if (obj && typeof obj === 'object') {
      const slim: Record<string, unknown> = { _compacted: true };
      for (const [k, v] of Object.entries(obj)) {
        if (typeof v === 'string' && v.length > 200) {
          slim[k] = `[${v.length} chars omitted]`;
        } else if (Array.isArray(v) && JSON.stringify(v).length > 240) {
          slim[k] = `[${v.length} item(s) omitted]`;
        } else {
          slim[k] = v;
        }
      }
      return JSON.stringify(slim);
    }
  } catch {
    // fallback below
  }
  return `${serialized.slice(0, 220)}...`;
}

/**
 * Format DB chat messages for the LLM while compacting older tool waves and
 * bounding total prompt character size. The latest assistant+tool wave stays
 * uncompressed so the model sees full results from its immediately preceding
 * tool calls.
 */
export function formatAndCompactMessages(
  messages: Array<{ role: string; content: string; toolCalls?: unknown }>,
  maxChars: number = MAX_PROMPT_HISTORY_CHARS,
): any[] {
  let latestWaveStart = messages.length;
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i].role === 'tool') continue;
    if (messages[i].role === 'assistant' && Array.isArray(messages[i].toolCalls) && (messages[i].toolCalls as any[]).length > 0) {
      latestWaveStart = i;
    }
    break;
  }

  const formatted = messages.map((msg, idx) => {
    const inLatestWave = idx >= latestWaveStart;
    const toolCalls = (msg.toolCalls as any[] | null) ?? [];

    if (msg.role === 'user') {
      return { role: 'user' as const, content: msg.content };
    }

    if (msg.role === 'assistant') {
      if (toolCalls.length > 0) {
        return {
          role: 'assistant' as const,
          content: msg.content,
          tool_calls: toolCalls.map((tc) => ({
            id: tc.id,
            type: 'function' as const,
            function: {
              name: tc.name,
              arguments: inLatestWave
                ? JSON.stringify(tc.arguments)
                : compactToolCallArgs(tc.arguments),
            },
          })),
        };
      }
      return { role: 'assistant' as const, content: msg.content };
    }

    if (msg.role === 'tool') {
      const tc = toolCalls[0];
      return {
        role: 'tool' as const,
        tool_call_id: tc?.id || 'unknown',
        content: inLatestWave ? msg.content : compactToolResultContent(msg.content),
      };
    }

    return { role: 'user' as const, content: msg.content };
  });

  const msgLen = (m: any): number =>
    (typeof m.content === 'string' ? m.content.length : 0) +
    (m.tool_calls ? JSON.stringify(m.tool_calls).length : 0);

  let total = formatted.reduce((acc, m) => acc + msgLen(m), 0);
  if (total <= maxChars) return formatted;

  // First pass: trim oversized older tool-result / assistant text messages at turn boundaries.
  let start = 0;
  while (total > maxChars && start < formatted.length - 1) {
    // Only drop full user turns (or assistant-without-dangling-tool groups) strictly before latestWaveStart.
    let nextBoundary = start + 1;
    while (nextBoundary < formatted.length && formatted[nextBoundary].role !== 'user') {
      nextBoundary++;
    }
    if (nextBoundary >= latestWaveStart && latestWaveStart < formatted.length) {
      break;
    }
    if (nextBoundary >= formatted.length) break;
    for (let i = start; i < nextBoundary; i++) {
      total -= msgLen(formatted[i]);
    }
    start = nextBoundary;
  }

  return formatted.slice(start);
}

const THREE_D_OR_BUNDLE_TOOLS = new Set([
  'get_3d_modeling_skills',
  'generate_sand3d_model',
  'scenario_blender_status',
  'generate_ai_3d_from_prompt',
  'generate_prop_assets',
  'check_asset_budget',
  'build_feature_bundle',
  'sync_codewalker_ymap',
  'search_asset_library',
  'build_weapon_skin_pack',
  'build_custom_weapon_pack',
  'build_vehicle_pack',
  'inspect_binary_with_rea',
]);

const SMALLTALK_RE = /^(hey|hi|hello|yo|sup|hola|thanks|thank you|thx|ok|okay|ping|test)[!.\s]*$/i;

export function selectToolsForIntent(
  intentText: string,
  cloudTools: any[],
  remoteTools: any[],
  selectedSkills?: string[],
): any[] | undefined {
  const trimmed = intentText.trim();
  const hasPreviousToolIntent = trimmed.includes('error') || trimmed.includes('fix') || trimmed.includes('lua') || trimmed.includes('resource') || trimmed.includes('script') || trimmed.includes('file') || trimmed.includes('config') || trimmed.includes('server') || trimmed.includes('check') || trimmed.includes('verify') || trimmed.includes('nui') || trimmed.includes('sql') || trimmed.includes('3d') || trimmed.includes('prop') || trimmed.includes('weapon') || trimmed.includes('vehicle') || trimmed.includes('car') || trimmed.includes('blender') || trimmed.includes('map') || trimmed.includes('ymap') || trimmed.includes('model');
  if (SMALLTALK_RE.test(trimmed) && !hasPreviousToolIntent && !(selectedSkills && selectedSkills.length > 0)) {
    return undefined;
  }

  const needs3dOrBinary =
    /\b(3d|blender|sand3d|prop|props|weapon|weapons|gun|rifle|smg|mp5|pistol|skin|vehicle|vehicles|car|cars|ymap|ytyp|ydr|ytd|codewalker|map|bundle|weed|plant|seed|watering|fertilizer|icon|glb|texture|pbr|lod|asset|assets|binary|dll|exe|dmp|rea)\b/i.test(
      intentText,
    ) || Boolean(selectedSkills?.some((s) => s.includes('3d') || s.includes('vehicle')));

  const filteredCloud = needs3dOrBinary
    ? cloudTools
    : cloudTools.filter((t) => !THREE_D_OR_BUNDLE_TOOLS.has(t.function?.name));

  const combined = [...remoteTools, ...filteredCloud];
  return combined.length > 0 ? combined : undefined;
}

export async function* streamChat(
  context: ChatContext,
  turnMessages: any[] = []
): AsyncGenerator<{
  type: 'text' | 'thinking' | 'tool_delta' | 'tool_use' | 'error';
  content: string;
  toolName?: string;
  toolArgs?: any;
  toolId?: string;
  skillUsed?: string;
}> {
  const intentText = extractIntentText(context, turnMessages);
  const systemPrompt = buildSystemPrompt(context, intentText);
  const previousMessages = formatAndCompactMessages(context.previousMessages);
  const messages: any[] = [
    { role: 'system', content: systemPrompt },
    ...previousMessages,
    ...turnMessages,
  ];

  // Cloud verification & contract tools work even when the customer's server agent is offline.
  const cloudTools = [
    {
      type: 'function' as const,
      function: {
        name: 'verify_proposed_files',
        description:
          'Run Noxes Cloud static verification (fxmanifest, CfxLua syntax/block balance, client/server boundary leaks, SQL safety, NUI callback contract matching, security heuristics, streaming budget, and optional luac54/selene/dotnet) in an isolated sandbox without writing to the server.',
        parameters: {
          type: 'object' as const,
          properties: {
            label: { type: 'string', description: 'Optional resource label, e.g. noxes_weed' },
            files: {
              type: 'array' as const,
              items: {
                type: 'object' as const,
                properties: {
                  path: { type: 'string' },
                  content: { type: 'string' },
                },
                required: ['path', 'content'],
              },
            },
          },
          required: ['files'],
        },
      },
    },
    {
      type: 'function' as const,
      function: {
        name: 'analyze_server_contracts',
        description:
          'Inspect the scanned server ResourceIndex for duplicate resource names, missing manifest dependencies, and installed framework/ox ecosystem components.',
        parameters: {
          type: 'object' as const,
          properties: {},
        },
      },
    },
    {
      type: 'function' as const,
      function: {
        name: 'check_resource_dependencies',
        description:
          'Check whether required FiveM dependencies (e.g. ox_lib, oxmysql, ox_inventory, qb-core) are installed on the server before writing code that depends on them.',
        parameters: {
          type: 'object' as const,
          properties: {
            dependencies: {
              type: 'array' as const,
              items: { type: 'string' },
            },
          },
          required: ['dependencies'],
        },
      },
    },
    {
      type: 'function' as const,
      function: {
        name: 'run_logic_sandbox',
        description:
          'Execute proposed resource Lua in the isolated Noxes Cloud CfxLua sandbox to run __tests__/*.test.lua logic scenarios and automatically fuzz every RegisterNetEvent for crashes, negative/huge/far-coords exploits, and spam dupes.',
        parameters: {
          type: 'object' as const,
          properties: {
            mode: { type: 'string', enum: ['test', 'fuzz', 'both'] },
            files: {
              type: 'array' as const,
              items: {
                type: 'object' as const,
                properties: {
                  path: { type: 'string' },
                  content: { type: 'string' },
                },
                required: ['path', 'content'],
              },
            },
          },
          required: ['files'],
        },
      },
    },
    {
      type: 'function' as const,
      function: {
        name: 'verify_nui_runtime',
        description:
          'Load a resource NUI frontend (web/ or html/) in headless Playwright, mock NUI callbacks, check for console/page errors, and return pass/fail status.',
        parameters: {
          type: 'object' as const,
          properties: {
            webDir: { type: 'string', description: 'Subdirectory containing index.html (default: web)' },
            files: {
              type: 'array' as const,
              items: {
                type: 'object' as const,
                properties: {
                  path: { type: 'string' },
                  content: { type: 'string' },
                },
                required: ['path', 'content'],
              },
            },
          },
          required: ['files'],
        },
      },
    },
    {
      type: 'function' as const,
      function: {
        name: 'get_3d_modeling_skills',
        description:
          'Load routed MIT blender-skills rules (blender-director, hard-surface, prop-artist, vehicle-artist, vegetation-artist, uv-workflow, materials, texture-workflow, lod-pipeline, collision-proxy), Apache-2.0 sand3d API/task guides, and CC0 awesome-blender PBR texture/HDRI sources BEFORE generating any 3D model, prop, weapon, or vehicle.',
        parameters: {
          type: 'object' as const,
          properties: {
            category: {
              type: 'string',
              enum: ['weapon', 'prop', 'vehicle', 'vegetation', 'environment', 'general'],
            },
            includeFullApi: { type: 'boolean' },
          },
          required: ['category'],
        },
      },
    },
    {
      type: 'function' as const,
      function: {
        name: 'generate_sand3d_model',
        description:
          'Build a real multi-part PBR-textured 3D model (.glb + 512px preview PNG + FiveM triangle/byte budget) using Apache-2.0 sand3d on bpy 4.5+/5.2+. Provide either a built-in preset (tactical_smg, watering_can_pro, weapon_crate, weed_plant_mature) or an AST-sandboxed sand3d Python program defining build() with s3d.unwrap() + s3d.texture(s3d.pattern(...)) PBR maps.',
        parameters: {
          type: 'object' as const,
          properties: {
            assetName: { type: 'string' },
            preset: {
              type: 'string',
              enum: [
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
              ],
            },
            code: { type: 'string', description: 'Optional validated sand3d Python program importing only sand3d, math, or numpy.' },
            texturePx: { type: 'number', description: 'Procedural PBR texture tile resolution (default 512).' },
            renderIcon: { type: 'boolean' },
          },
          required: ['assetName'],
        },
      },
    },
    {
      type: 'function' as const,
      function: {
        name: 'scenario_blender_status',
        description:
          'Check optional external Scenario for Blender MCP bridge readiness (NOXES_SCENARIO_MCP_URL) and return CC0 PBR/HDRI/3D asset sources from awesome-blender.',
        parameters: {
          type: 'object' as const,
          properties: {
            catalogCategory: {
              type: 'string',
              enum: ['pbr_texture', 'hdri', '3d_model', 'uv_tool', 'modeling_tool'],
            },
            keyword: { type: 'string' },
          },
        },
      },
    },
    {
      type: 'function' as const,
      function: {
        name: 'generate_ai_3d_from_prompt',
        description:
          '2-stage Free AI Image-to-3D pipeline: generates a clean studio reference image (Gemini Nano Banana free tier or Pollinations) and converts it via Image-to-3D (TRELLIS / Hunyuan3D-2 on Hugging Face ZeroGPU or self-hosted GPU), falling back to sand3d if ZeroGPU is busy.',
        parameters: {
          type: 'object' as const,
          properties: {
            assetName: { type: 'string' },
            prompt: { type: 'string', description: 'Detailed visual description of the weapon, vehicle, or prop.' },
            referenceImageUrl: { type: 'string', description: 'Optional existing https:// reference photo URL.' },
          },
          required: ['assetName', 'prompt'],
        },
      },
    },
    {
      type: 'function' as const,
      function: {
        name: 'generate_prop_assets',
        description:
          'Build custom game-ready FiveM props in Noxes Cloud Blender: normalizes scale & ground pivot Z=0, computes LOD0/1/2 + collision bounds, exports .glb previews + .ydr.xml + .ytyp.xml + fxmanifest DLC_ITYP_REQUEST + ox_inventory items, and renders 512x512 transparent PNG inventory icons.',
        parameters: {
          type: 'object' as const,
          properties: {
            packName: { type: 'string' },
            preset: { type: 'string', enum: ['weed_pack', 'custom'] },
            assets: {
              type: 'array' as const,
              items: {
                type: 'object' as const,
                properties: {
                  id: { type: 'string' },
                  name: { type: 'string' },
                  label: { type: 'string' },
                  template: {
                    type: 'string',
                    enum: ['weed_pot', 'weed_stage', 'seed_pack', 'watering_can', 'fertilizer_bag', 'generic'],
                  },
                  description: { type: 'string' },
                  stage: { type: 'number' },
                  targetHeightMeters: { type: 'number' },
                },
                required: ['id', 'name', 'label', 'template', 'description'],
              },
            },
          },
          required: ['packName'],
        },
      },
    },
    {
      type: 'function' as const,
      function: {
        name: 'check_asset_budget',
        description:
          'Validate FiveM streaming budgets for custom props/textures (.ytd <= 16 MiB city-bug guard, LOD0 triangle limit, mipmaps, collision bounds).',
        parameters: {
          type: 'object' as const,
          properties: {
            budgets: {
              type: 'array' as const,
              items: { type: 'object' as const },
            },
          },
          required: ['budgets'],
        },
      },
    },
    {
      type: 'function' as const,
      function: {
        name: 'build_feature_bundle',
        description:
          'Generate an entire end-to-end verified FiveM feature bundle in one call (Lua + SQL + NUI + __tests__ + 8 Blender props & 512px PNG icons + .ymap.xml + CodeWalker .cwproj + static verification + exploit fuzzing).',
        parameters: {
          type: 'object' as const,
          properties: {
            preset: { type: 'string', enum: ['weed_farm'] },
            bundleId: { type: 'string' },
          },
          required: ['preset'],
        },
      },
    },
    {
      type: 'function' as const,
      function: {
        name: 'sync_codewalker_ymap',
        description:
          'Parse a CodeWalker-edited .ymap.xml, check for overlapping/floating/out-of-bounds entities, and return synced vector4(...) Lua config lines.',
        parameters: {
          type: 'object' as const,
          properties: {
            ymapXml: { type: 'string' },
          },
          required: ['ymapXml'],
        },
      },
    },
    {
      type: 'function' as const,
      function: {
        name: 'search_asset_library',
        description:
          'Search previously built Noxes props/icons so scripts can reuse existing assets instead of regenerating duplicates.',
        parameters: {
          type: 'object' as const,
          properties: {
            query: { type: 'string' },
          },
          required: ['query'],
        },
      },
    },
    {
      type: 'function' as const,
      function: {
        name: 'build_weapon_skin_pack',
        description:
          'Design a themed weapon skin in Noxes Cloud Blender (e.g. cyber_crimson, gold_engraved, arctic_camo, emerald_carbon) with weapons.meta, weaponcomponents.meta, fxmanifest, GLB preview, and 512px PNG icon.',
        parameters: {
          type: 'object' as const,
          properties: {
            name: { type: 'string' },
            skin: { type: 'string', enum: ['matte_tactical', 'cyber_crimson', 'gold_engraved', 'arctic_camo', 'emerald_carbon'] },
          },
          required: ['name'],
        },
      },
    },
    {
      type: 'function' as const,
      function: {
        name: 'build_custom_weapon_pack',
        description:
          'Build a template-rigged custom weapon with verified attachment sockets (gun_grip, gun_muzzle, gun_magazine, gun_scope), weapons.meta, GLB preview, and 512px PNG icon.',
        parameters: {
          type: 'object' as const,
          properties: {
            name: { type: 'string' },
            skin: { type: 'string' },
            damage: { type: 'number' },
          },
          required: ['name'],
        },
      },
    },
    {
      type: 'function' as const,
      function: {
        name: 'build_vehicle_pack',
        description:
          'Build a custom vehicle package from a reference photo/description: Tier A (fast tuning/paint/meta pack) or Tier B (multi-view orthographic prompts + guided rig anchors + honest fidelity scorecard), plus GLB preview and 512px garage icon.',
        parameters: {
          type: 'object' as const,
          properties: {
            name: { type: 'string' },
            tier: { type: 'string', enum: ['A', 'B'] },
            skin: { type: 'string' },
            referenceDescription: { type: 'string' },
          },
          required: ['name', 'tier'],
        },
      },
    },
    {
      type: 'function' as const,
      function: {
        name: 'inspect_binary_with_rea',
        description:
          'Optionally inspect an authorized compiled binary (.dll/.exe/.dmp) using morluto/rea in read-only mode. Strictly blocked from FiveM Escrow (.fxap), DRM, anti-cheat, and CodeWalker.Core binaries.',
        parameters: {
          type: 'object' as const,
          properties: {
            targetPath: { type: 'string' },
            intent: { type: 'string' },
          },
          required: ['targetPath'],
        },
      },
    },
    {
      type: 'function' as const,
      function: {
        name: 'translate_framework_code',
        description:
          'Translate FiveM Lua scripts between ESX, QBCore, and QBox/ox_lib and immediately run static verification on the translated output.',
        parameters: {
          type: 'object' as const,
          properties: {
            code: { type: 'string' },
            filePath: { type: 'string' },
            from: { type: 'string', enum: ['esx', 'qbcore', 'qbox'] },
            to: { type: 'string', enum: ['esx', 'qbcore', 'qbox'] },
          },
          required: ['code', 'from', 'to'],
        },
      },
    },
    {
      type: 'function' as const,
      function: {
        name: 'evaluate_resmon_gate',
        description:
          'Check before/after FiveM resmon timings against production frame-time budgets and identify Wait(0) culprit lines.',
        parameters: {
          type: 'object' as const,
          properties: {
            before: { type: 'object' as const },
            after: { type: 'object' as const },
            touchedFiles: { type: 'array' as const, items: { type: 'object' as const } },
          },
          required: ['before', 'after'],
        },
      },
    },
  ];

  const remoteTools = context.isAgentConnected ? [
    {
      type: 'function' as const,
      function: {
        name: 'read_remote_file',
        description: 'Read a file from the FiveM server. Pass startLine/endLine for large files.',
        parameters: {
          type: 'object' as const,
          properties: {
            path: { type: 'string', description: 'Relative path from server-data root' },
            startLine: { type: 'number', description: 'Optional 1-based start line' },
            endLine: { type: 'number', description: 'Optional 1-based end line (inclusive)' },
          },
          required: ['path'],
        },
      },
    },
    {
      type: 'function' as const,
      function: {
        name: 'list_remote_directory',
        description: 'List files and directories.',
        parameters: {
          type: 'object' as const,
          properties: {
            path: { type: 'string', description: 'Relative path from server-data. Use "." to list the server-data root.' },
          },
          required: ['path'],
        },
      },
    },
    {
      type: 'function' as const,
      function: {
        name: 'get_resource_index',
        description: 'Get detailed info about a resource.',
        parameters: {
          type: 'object' as const,
          properties: {
            resourceName: { type: 'string' },
          },
          required: ['resourceName'],
        },
      },
    },
    {
      type: 'function' as const,
      function: {
        name: 'propose_remote_write',
        description: 'PROPOSE a file change - runs verification first and stages a Change only when error-free. Does not write to disk.',
        parameters: {
          type: 'object' as const,
          properties: {
            path: { type: 'string' },
            newContent: { type: 'string' },
            reason: { type: 'string' },
          },
          required: ['path', 'newContent', 'reason'],
        },
      },
    },
  ] : [];

  const tools = selectToolsForIntent(intentText, cloudTools, remoteTools, context.selectedSkills);

  try {
    const model = context.model?.trim() || chatModel();
    console.log('[streamChat] calling AI with model', model, 'tools:', tools ? 'enabled' : 'disabled');
    const stream = await openai().chat.completions.create({
      model,
      messages,
      stream: true,
      // Ask the OpenAI-compatible backend to append a final usage-only chunk.
      // Providers that ignore it just omit that chunk — harmless.
      stream_options: { include_usage: true },
      ...(tools ? { tools } : {}),
    });

    let promptTokens = 0;
    let completionTokens = 0;
    let totalTokens = 0;
    let modelUsed = 'unknown';
    const toolCallsMap = new Map<number, any>();

    for await (const chunk of stream) {
      // Usage rides a FINAL chunk with an empty choices array — read it
      // BEFORE the choice guard below, which would otherwise skip it.
      if (chunk.usage) {
        promptTokens = chunk.usage.prompt_tokens || 0;
        completionTokens = chunk.usage.completion_tokens || 0;
        totalTokens = chunk.usage.total_tokens || 0;
      }

      // Capture model from response (last chunk typically has it)
      if (chunk.model) {
        modelUsed = chunk.model;
      }

      const choice = chunk.choices[0];
      if (!choice) continue;

      const delta = choice.delta as any;
      const reasoningChunk = delta?.reasoning_content ?? delta?.reasoning ?? delta?.thinking;
      if (typeof reasoningChunk === 'string' && reasoningChunk.length > 0) {
        yield { type: 'thinking', content: reasoningChunk };
      }
      if (delta?.content) {
        yield { type: 'text', content: delta.content };
      }

      if (delta?.tool_calls) {
        for (const tc of delta.tool_calls) {
          if (!toolCallsMap.has(tc.index)) {
            toolCallsMap.set(tc.index, { id: tc.id, name: tc.function?.name, arguments: tc.function?.arguments || '' });
            if (tc.function?.name) {
              yield { type: 'tool_delta', content: '', toolName: tc.function.name };
            }
          } else {
            const existing = toolCallsMap.get(tc.index);
            if (!existing.name && tc.function?.name) {
              existing.name = tc.function.name;
              yield { type: 'tool_delta', content: '', toolName: tc.function.name };
            }
            if (tc.function?.arguments) {
              existing.arguments += tc.function.arguments;
            }
          }
        }
      }
    }

    // Persist real usage + estimated cost for this LLM call. The cost-cap
    // enforcement in chatService reads these rows, so a call without usage
    // data would silently escape metering — log loudly when that happens.
    if (totalTokens > 0) {
      console.log(`[streamChat] Usage: ${modelUsed} | Input: ${promptTokens} | Output: ${completionTokens} | Total: ${totalTokens}`);

      await prisma.usage.create({
        data: {
          orgId: context.orgId,
          threadId: context.threadId,
          tokensIn: promptTokens,
          tokensOut: completionTokens,
          costUsd: estimateCostUsd(modelUsed, promptTokens, completionTokens),
          model: modelUsed,
        },
      });
    } else {
      console.warn(
        `[streamChat] no usage chunk received from provider — turn not metered (thread ${context.threadId})`,
      );
    }

    for (const tc of toolCallsMap.values()) {
      if (tc.name) {
        let toolArgs: Record<string, unknown> = {};
        try {
          const raw = tc.arguments;
          toolArgs = typeof raw === 'string' ? JSON.parse(raw || '{}') : (raw ?? {});
        } catch (parseError) {
          console.error('[streamChat] tool arguments were not JSON:', parseError);
          yield { type: 'error', content: `The model returned invalid arguments for ${tc.name}.` };
          continue;
        }
        yield {
          type: 'tool_use',
          content: '',
          toolName: tc.name,
          toolArgs,
          toolId: tc.id,
        };
      }
    }
  } catch (error: any) {
    console.error('[streamChat] error:', error?.message || error);
    yield { type: 'error', content: error?.message || 'Failed to get response' };
  }
}

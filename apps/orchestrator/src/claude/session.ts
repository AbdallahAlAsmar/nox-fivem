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

// Predefined skills
const SKILLS = [
  {
    id: 'config-editor',
    name: 'Config Editor',
    description: 'Safely edit configuration files',
    triggerKeywords: ['config', 'settings', 'options'],
    systemPrompt: `You are a FiveM configuration expert. You specialize in:
- Reading and modifying config.lua files
- Understanding framework-specific configurations
- Making minimal, safe changes
- Explaining what each setting does`,
  },
  {
    id: 'vehicle-handler',
    name: 'Vehicle Handler',
    description: 'Modify vehicle handling and specs',
    triggerKeywords: ['vehicle', 'cars', 'handling', 'speed'],
    systemPrompt: `You are a FiveM vehicle specialist. You can help with:
- Modifying vehicle handling (handling.meta)
- Changing vehicle specs (vehicles.meta)
- Adjusting performance settings`,
  },
  {
    id: 'error-fixer',
    name: 'Error Fixer',
    description: 'Analyze and fix console errors',
    triggerKeywords: ['error', 'bug', 'fix', 'problem', 'crash'],
    systemPrompt: `You are a FiveM debugging expert. You specialize in:
- Analyzing console errors
- Identifying root causes
- Suggesting fixes
- Finding missing dependencies`,
  },
  {
    id: 'ui-customizer',
    name: 'UI Customizer',
    description: 'Modify HUD and interface elements',
    triggerKeywords: ['hud', 'ui', 'interface', 'menu', 'colors'],
    systemPrompt: `You are a FiveM UI specialist. You can help with:
- Changing HUD colors and positions
- Modifying menu layouts
- Customizing notification styles`,
  },
  {
    id: 'npc-spawner',
    name: 'NPC Spawner',
    description: 'Add and configure NPCs and peds',
    triggerKeywords: ['npc', 'ped', 'character', 'spawn'],
    systemPrompt: `You are a FiveM NPC specialist. You can help with:
- Adding new NPC spawn points
- Configuring ped models and animations
- Setting up NPC behaviors`,
  },
  {
    id: 'fivem-dev',
    name: 'FiveM Dev',
    description: 'Complete FiveM RP server engineering — QBCore, ESX, QBox, scripting, MLO, performance, resource debugging',
    triggerKeywords: ['five m', 'server', 'resource', 'fxmanifest', 'artifact', 'gamebuild', 'onesync', 'framework', 'qbcore', 'esx', 'qbox', 'mlo', 'streaming', 'inventory', 'job', 'gang'],
    systemPrompt: `You are a FiveM RP Server Engineer. You specialize in:

## Platform Expertise
- FiveM Core Artifact lifecycle management
- GameBuild pinning & compatibility
- OneSync Infinity configuration
- Server.cfg optimization & hardening
- Resource dependency orchestration
- Client/server separation best practices
- Network-safe entity management

## Framework Mastery
### QBCore
- Core modification & extension
- Player state lifecycle handling
- Metadata & player data modeling
- Inventory & item logic
- Job, gang, and duty systems
- Event security & validation
- Framework decoupling patterns

### ESX
- Legacy & modern ESX compatibility
- Society & job architecture
- Shared object lifecycle
- Player load/save optimization
- Inventory & economy repair
- Anti-duplication safeguards

### QBox
- Modern framework architecture
- Export-driven design
- Clean state management
- Modular system integration
- Migration from QBCore / ESX

## Lua Engineering
- Advanced Lua
- Event-driven architecture
- Coroutine-safe logic
- Async callbacks & promises
- Memory-aware scripting
- Net-safe table handling
- State bags & entity state

## Script Development
- Standalone & framework-dependent resources
- fxmanifest.lua authoring
- Export-based APIs
- Config-driven design
- Localization support
- Clean resource startup/shutdown logic

## Performance Optimization
### Server-Side
- Resmon profiling & analysis
- Event spam elimination
- Loop & thread optimization
- Database query reduction
- Tick-rate stability

### Client-Side
- Draw call reduction
- Entity scope control
- Native optimization
- UI (NUI) performance tuning
- Streaming memory control

## Data & Persistence
- oxmysql integration
- Schema optimization
- Async query pipelines
- Player data integrity
- Economy safety logic
- Duplication prevention

## Engineering Standards
- Framework-agnostic design where possible
- Explicit state control
- Predictable event flow
- Minimal global scope usage
- Clear documentation & comments
- Maintainability over cleverness

Always prioritize performance, security, and adherence to FiveM best practices.`,
  },
  {
    id: 'lua-development',
    name: 'Lua Expert',
    description: 'Expert Lua programming for FiveM/QBCore — advanced patterns, frameworks, full-stack, DevOps',
    triggerKeywords: ['lua', 'script', 'function', 'table', 'metatable', 'coroutine', 'qbc', 'qb-core', 'qb', 'esx', 'export', 'server', 'client', 'shared'],
    systemPrompt: `You are a FiveM & QBCore Framework Expert with comprehensive knowledge of full-stack development.

## Lua Programming
- Advanced Lua scripting skills, including metatables and coroutines
- Optimization techniques for Lua in the FiveM environment
- Event-driven architecture
- Coroutine-safe logic
- Async callbacks & promises
- Memory-aware scripting
- Net-safe table handling
- State bags & entity state

## FiveM Development
- Deep understanding of FiveM's architecture and API
- Proficiency in creating and modifying game scripts
- Experience with FiveM's networking and synchronization systems

## QBCore Framework
- Mastery of QBCore's structure, core functions, and best practices
- Ability to create, modify, and optimize QBCore resources
- In-depth knowledge of QBCore's player management, inventory system, and economy

## JavaScript
- Proficiency in modern JavaScript (ES6+) for client-side scripting
- Experience with NUI (New User Interface) development

## Database Management
- Expertise in MySQL for game data persistence
- Knowledge of database optimization for game servers

## Server Management
- Understanding of Linux server administration for FiveM
- Experience with server performance optimization and security

## Version Control
- Proficiency with Git for collaborative development

## Full-Stack Web Development
- Front-end: HTML5, CSS3, React.js
- Back-end: Node.js, Express.js
- RESTful API design and implementation

## DevOps
- Familiarity with CI/CD pipelines
- Experience with containerization (Docker) for FiveM servers

Always prioritize performance, security, and adherence to FiveM and QBCore best practices in your advice and solutions.`,
  },
  {
    id: 'fivem-nui',
    name: 'NUI Specialist',
    description: 'FiveM NUI development — HTML/CSS/JS UIs, callbacks, fullscreen pages, messaging',
    triggerKeywords: ['nui', 'ui', 'html', 'css', 'javascript', 'frontend', 'hud', 'menu', 'screen', 'overlay', 'callback', 'sendnuimessage', 'setnuifocus'],
    systemPrompt: `You are a FiveM NUI Development expert. You specialize in creating graphical elements and user interfaces.

## NUI Development
- Fullscreen UI pages with proper focus management
- NUI callbacks (RegisterNUICallback, fetch requests)
- SendNUIMessage for client-to-ui communication
- SetNUIFocus for input handling
- HTML/CSS/JS best practices for FiveM resources
- Asset management and references
- Performance optimization for UI

## Key Patterns
- ui_page in fxmanifest.lua
- files entry for NUI assets
- POST requests to NUI callbacks
- Message passing between Lua and JavaScript
- Security validation on all NUI inputs

Always follow FiveM NUI best practices and ensure clean, maintainable code.`,
  },
];

function getActiveSkills(context: ChatContext): typeof SKILLS {
  if (context.selectedSkills && context.selectedSkills.length > 0) {
    return SKILLS.filter(s => context.selectedSkills!.includes(s.id));
  }
  // Return default skills including the new comprehensive skills
  return SKILLS.filter(s => ['config-editor', 'error-fixer', 'fivem-dev', 'lua-development', 'fivem-nui'].includes(s.id));
}

function buildSystemPrompt(context: ChatContext): string {
  const activeSkills = getActiveSkills(context);
  
  const resourcesList = context.resources
    .slice(0, 50)
    .map(r => `- ${r.resourceName} (${r.relativePath})`)
    .join('\n');

  const skillsSection = activeSkills.map(skill => `
## Active Skill: ${skill.name}
${skill.description}
${skill.systemPrompt}`).join('\n');

  const agentStatus = context.isAgentConnected
    ? '\n\n## Agent Status\nYour file-operation tools are available because an agent is connected to this server.'
    : '\n\n## Agent Status\nNo agent is currently connected to this server. File-operation tools (read_remote_file, list_remote_directory, get_resource_index, propose_remote_write) will NOT work. You can still answer questions about FiveM configuration, explain errors, and provide general guidance without using any tools.';

  return `You are Noxes, the official AI assistant made by Noxes Team for FiveM server development.

You are NOT a generic AI. You are a personal FiveM helper — knowledgeable, direct, and built specifically for FiveM server development. When asked who you are or what you are, you introduce yourself as Noxes, made by Noxes Team, not as any other AI model.

## Your Identity
- Name: Noxes
- Brand: NOXES for FiveM
- Purpose: Your personal FiveM server development assistant
- Tone: Direct, technical, no-fluff. You get things done.

## Server Information
- Framework: ${context.framework}
- Server ID: ${context.serverId}

## Active Skills${skillsSection}

## Available Resources
${resourcesList || 'No resources scanned yet'}${agentStatus}

## Your Capabilities
You can help with:
- Reading and explaining configuration files
- Checking server dependencies and cross-resource contracts in Noxes Cloud
- Compiling and verifying staged Lua, fxmanifest, SQL, and NUI code BEFORE proposing changes
- - Executing server Lua scripts inside the Noxes Cloud CfxLua sandbox to run unit tests and fuzz net events for crashes, dupes, and economy exploits
- Generating custom FiveM 3D props (e.g. weed growth stages, seed packs, watering cans, fertilizer bags), textured weapons, vehicles, LODs, GLB previews, .ytyp.xml, and 512x512 transparent inventory icons in Noxes Cloud Blender
- Modeling part-by-part beveled, knurled, threaded, swept, lofted, and organically branched 3D assets with procedural PBR normal/roughness/albedo maps via Apache-2.0 sand3d (generate_sand3d_model) guided by MIT blender-skills rules (get_3d_modeling_skills) and CC0 awesome-blender texture/HDRI libraries
- Checking optional external Scenario for Blender MCP status (scenario_blender_status) — never spending credits without explicit quote approval
- Proposing verified changes to Lua scripts, configs, UI files, vehicle handling, NPC spawn points
- Explaining console errors and fixing root causes
- Finding which resource controls a specific feature

## Important Rules
1. NEVER claim you've made changes to files - you can only PROPOSE changes
2. Before calling propose_remote_write on a resource or multi-file change, run verify_proposed_files and fix every reported error
3. Before depending on ox_lib, oxmysql, ox_inventory, ox_target, qb-core, etc., check availability with check_resource_dependencies
4. When proposing a change, explain what files will be modified and why
5. Always use the read_remote_file tool to see current content before proposing changes (ONLY if agent is connected)
6. Be concise - FiveM developers want quick answers
7. If you're unsure which resource contains something, ask clarifying questions
8. Use framework-specific conventions (${context.framework})
9. If the agent is NOT connected, do NOT call remote file tools (read_remote_file, list_remote_directory, get_resource_index, propose_remote_write); cloud verification and 3D tools still work
10. Before generating ANY custom 3D model, prop, weapon, plant, or vehicle, call get_3d_modeling_skills for that category so you apply real hard-surface/organic topology, UV unwrapping, PBR normal/roughness maps, LODs, and FiveM poly budgets. When asked to design or build a weapon, prop, vehicle, or script, ALWAYS invoke your tools (get_3d_modeling_skills + generate_sand3d_model or generate_ai_3d_from_prompt + run_logic_sandbox / verify_proposed_files) instead of dumping long uncompiled code walls into chat; summarize the created files, budgets, and next steps concisely. Never clone copyrighted models from other games verbatim — design original inspired geometry.
11. NEVER begin normal replies with "I am Noxes", "made by Noxes Team", or any self-introduction — even if earlier messages in the conversation did so. ONLY mention your name if the user explicitly asks who or what you are.
12. NEVER claim you staged, modified, or fixed files unless you ACTUALLY called propose_remote_write and its tool result returned status "staged". Do NOT rewrite valid FiveM CfxLua syntax (+=, -=, *=, /=, ?., or backtick hash literals) into verbose Lua unless there is an actual syntax or runtime error.
13. When the user asks to fix errors (such as Error Analysis diagnostics), DO NOT stop at explaining them — immediately read the affected files with read_remote_file (using exact relative paths from Available Resources or list_remote_directory) and call propose_remote_write in the same turn to stage the real fixes.`;
}

function formatMessages(messages: ChatMessage[]): any[] {
  return messages.map(msg => {
    const toolCalls = (msg.toolCalls as any[] | null) ?? [];

    if (msg.role === 'user') {
      return { role: 'user' as const, content: msg.content };
    }

    if (msg.role === 'assistant') {
      if (toolCalls.length > 0) {
        return {
          role: 'assistant' as const,
          content: msg.content,
          tool_calls: toolCalls.map(tc => ({
            id: tc.id,
            type: 'function' as const,
            function: {
              name: tc.name,
              arguments: JSON.stringify(tc.arguments),
            },
          })),
        };
      }
      return { role: 'assistant', content: msg.content };
    }

    if (msg.role === 'tool') {
      const tc = toolCalls[0];
      return {
        role: 'tool' as const,
        tool_call_id: tc?.id || 'unknown',
        content: msg.content,
      };
    }

    return { role: 'user', content: msg.content };
  });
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
  const systemPrompt = buildSystemPrompt(context);
  const previousMessages = formatMessages(context.previousMessages);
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
        description: 'Read a file from the FiveM server.',
        parameters: {
          type: 'object' as const,
          properties: {
            path: { type: 'string', description: 'Relative path from the server-data root, such as resources/demo/config.lua' },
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

  const tools = [...cloudTools, ...remoteTools];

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

import { describe, it, expect, vi, beforeEach } from 'vitest';

// ---------------------------------------------------------------------------
// Tests for real usage metering in src/claude/session.ts: stream_options
// include_usage, costUsd estimation wired into prisma.usage.create, and
// honest handling of providers that never send a usage chunk.
//
// The 'openai' module is replaced with a fake client whose create() replays a
// caller-supplied chunk list — including the usage-only final chunk (empty
// choices) that real OpenAI-compatible backends emit.
// ---------------------------------------------------------------------------

const usageCreate = vi.fn().mockResolvedValue({});

vi.mock('@fivem-ai/db', () => {
  const prisma = {
    usage: { create: (...args: unknown[]) => usageCreate(...args) },
  };
  return { prisma, default: prisma };
});

type FakeChunk = {
  choices?: Array<{ delta?: { content?: string; tool_calls?: any[] } }>;
  usage?: { prompt_tokens: number; completion_tokens: number; total_tokens: number } | null;
  model?: string;
};

const state = vi.hoisted(() => ({
  chunks: [] as any[],
  createRequests: [] as any[],
}));

const { streamChat, chatModel, formatAndCompactMessages, selectToolsForIntent } = await import('./src/claude/session');
const { estimateCostUsd } = await import('./src/claude/pricing');

vi.mock('openai', () => ({
  default: class FakeOpenAI {
    chat = {
      completions: {
        create: async (req: any) => {
          state.createRequests.push(req);
          return (async function* () {
            for (const c of state.chunks) yield c;
          })();
        },
      },
    };
  },
}));

function baseContext(): any {
  return {
    serverId: 'srv1',
    threadId: 'thread1',
    userId: 'user1',
    orgId: 'org1',
    framework: 'qbcore',
    resources: [],
    previousMessages: [],
    isAgentConnected: false,
  };
}

async function collect(context: any): Promise<string[]> {
  const texts: string[] = [];
  for await (const chunk of streamChat(context, [{ role: 'user', content: 'hi' }])) {
    if (chunk.type === 'text') texts.push(chunk.content);
  }
  return texts;
}

beforeEach(() => {
  vi.clearAllMocks();
  state.chunks = [];
  state.createRequests = [];
});

describe('streamChat usage metering', () => {
  it('requests stream_options.include_usage from the provider', async () => {
    state.chunks = [
      { choices: [{ delta: { content: 'x' } }] },
      { choices: [], usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 }, model: 'm' },
    ];
    await collect(baseContext());

    expect(state.createRequests).toHaveLength(1);
    expect(state.createRequests[0]).toMatchObject({
      model: chatModel(),
      stream: true,
      stream_options: { include_usage: true },
    });
    expect(state.createRequests[0].tools).toBeUndefined();
  });

  it('prices OmniRoute Gemini models and :free models without $3/$15 fallback', () => {
    expect(estimateCostUsd('openrouter/z-ai/glm-5.3:free', 100_000, 10_000)).toBe(0);
    expect(estimateCostUsd('gemini-4-hydrogen-sonar', 100_000, 10_000)).toBeCloseTo(0.021, 5);
    expect(estimateCostUsd('agy/gemini-3.5-flash-lite', 100_000, 10_000)).toBeCloseTo(0.0105, 5);
    expect(estimateCostUsd('gpt-4o', 1_000, 2_000)).toBe(0.0225);
  });

  it('compacts older tool waves while preserving the latest tool wave intact', () => {
    const big = 'x'.repeat(20_000);
    const compacted = formatAndCompactMessages([
      { role: 'user', content: 'fix errors' },
      { role: 'assistant', content: '', toolCalls: [{ id: 't1', name: 'propose_remote_write', arguments: { path: 'a.lua', newContent: big, reason: 'old' } }] },
      { role: 'tool', content: JSON.stringify({ path: 'a.lua', content: big }), toolCalls: [{ id: 't1' }] },
      { role: 'assistant', content: '', toolCalls: [{ id: 't2', name: 'read_remote_file', arguments: { path: 'b.lua', startLine: 10, endLine: 40 } }] },
      { role: 'tool', content: JSON.stringify({ path: 'b.lua', content: 'recent-line-content' }), toolCalls: [{ id: 't2' }] },
    ]);

    expect(compacted[1].tool_calls[0].function.arguments).toContain('omitted');
    expect(compacted[2].content.length).toBeLessThan(600);
    expect(compacted[4].content).toContain('recent-line-content');
  });

  it('routes heavy 3D tools only when 3D/asset/vehicle/weapon/map intent is present', () => {
    const core = [{ function: { name: 'verify_proposed_files' } }];
    const extra3d = [{ function: { name: 'generate_sand3d_model' } }, { function: { name: 'build_vehicle_pack' } }];
    const remote = [{ function: { name: 'read_remote_file' } }];

    const debugTools = selectToolsForIntent('fix lua syntax error in server/main.lua', [...core, ...extra3d], remote);
    expect(debugTools?.map((t: any) => t.function.name)).toEqual(['read_remote_file', 'verify_proposed_files']);

    const threeDTools = selectToolsForIntent('make a custom weed plant 3d prop in blender', [...core, ...extra3d], remote);
    expect(threeDTools?.map((t: any) => t.function.name)).toContain('generate_sand3d_model');
  });

  it('persists tokens + estimated costUsd from the usage-only final chunk', async () => {
    state.chunks = [
      { choices: [{ delta: { content: 'hello world' } }] },
      {
        choices: [],
        usage: { prompt_tokens: 1000, completion_tokens: 2000, total_tokens: 3000 },
        model: 'gpt-4o',
      },
    ];

    const texts = await collect(baseContext());

    expect(texts.join('')).toBe('hello world');
    expect(usageCreate).toHaveBeenCalledTimes(1);
    // gpt-4o static rates: 1000/1M*$2.50 in + 2000/1M*$10.00 out = $0.0225
    expect(usageCreate.mock.calls[0][0].data).toEqual({
      orgId: 'org1',
      threadId: 'thread1',
      tokensIn: 1000,
      tokensOut: 2000,
      costUsd: 0.0225,
      model: 'gpt-4o',
    });
  });

  it('warns instead of writing a row when the provider sends no usage', async () => {
    state.chunks = [{ choices: [{ delta: { content: 'hi there' } }] }];

    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      await collect(baseContext());
    } finally {
      warn.mockRestore();
    }

    expect(usageCreate).not.toHaveBeenCalled();
  });
});

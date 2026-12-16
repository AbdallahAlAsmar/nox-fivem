import { describe, it, expect, vi, beforeEach } from 'vitest';

const { organizationFindUnique, usageAggregate, changeCreate, auditCreate } = vi.hoisted(() => ({
  organizationFindUnique: vi.fn(),
  usageAggregate: vi.fn(),
  changeCreate: vi.fn().mockResolvedValue({ id: 'chg_fixed_1' }),
  auditCreate: vi.fn().mockResolvedValue({}),
}));

vi.mock('@fivem-ai/db', () => {
  const prisma = {
    organization: { findUnique: organizationFindUnique },
    usage: { aggregate: usageAggregate, create: vi.fn().mockResolvedValue({}) },
    server: { findUnique: vi.fn(), findFirst: vi.fn() },
    resourceIndex: { findFirst: vi.fn() },
    chatMessage: { findMany: vi.fn().mockResolvedValue([]), create: vi.fn().mockResolvedValue({}) },
    auditLog: { create: auditCreate },
    change: { create: changeCreate },
  };
  return { prisma, default: prisma };
});

const { mockStreamChat } = vi.hoisted(() => ({ mockStreamChat: vi.fn() }));
vi.mock('./src/claude/session', () => ({
  streamChat: (...args: unknown[]) => mockStreamChat(...args),
  chatModel: () => 'test-model',
}));

const {
  verifyFileSet,
  analyzeServerContracts,
  checkResourceDependencies,
} = await import('./src/verify/verifyService');
const { handleChatMessage } = await import('./src/chat/chatService');
const { prisma } = await import('@fivem-ai/db');

function armServer(resources: any[] = []) {
  (prisma.server.findUnique as ReturnType<typeof vi.fn>).mockResolvedValue({
    id: 'srv1',
    orgId: 'org1',
    framework: 'qbcore',
    resources,
  });
  organizationFindUnique.mockResolvedValue({
    conversation_cost_cap_usd: 100,
    monthly_cost_cap_usd: 1000,
  });
  usageAggregate.mockResolvedValue({ _sum: { costUsd: 0 } });
}

beforeEach(() => {
  vi.clearAllMocks();
  mockStreamChat.mockReset();
  changeCreate.mockResolvedValue({ id: 'chg_fixed_1' });
});

describe('Phase 1 verifyService', () => {
  it('rejects traversal paths before writing to temp sandbox', async () => {
    const res = await verifyFileSet([{ path: '../secret.lua', content: 'print(1)' }]);
    expect(res.passed).toBe(false);
    expect(res.diagnostics[0]?.rule).toBe('path.unsafe');
  });

  it('catches broken manifest, Lua block, boundary, webhook, SQL, and NUI bugs', async () => {
    const res = await verifyFileSet(
      [
        { path: 'fxmanifest.lua', content: "client_script 'client/main.lua'\n" },
        {
          path: 'client/main.lua',
          content: "RegisterNUICallback('closeUI', function(_, cb) cb('ok') end)\nCreateThread(function()\n  TriggerClientEvent('x', -1)\n",
        },
        {
          path: 'server/main.lua',
          content: "local w = 'https://discord.com/api/webhooks/1/2'\n",
        },
        { path: 'install.sql', content: 'CREATE TABLE weed_plants (id INT\n' },
        {
          path: 'web/app.js',
          content: "fetch(`https://${GetParentResourceName()}/harvestNow`);\neval('1');\n",
        },
      ],
      { singleFileGate: true, label: 'noxes_weed' },
    );

    expect(res.passed).toBe(false);
    expect(res.errorSignature).toBeTruthy();
    const rules = new Set(res.diagnostics.map((d) => d.rule));
    expect(rules.has('manifest.missing_fx_version')).toBe(true);
    expect(rules.has('manifest.missing_game')).toBe(true);
    expect(rules.has('lua.unclosed_block')).toBe(true);
    expect(rules.has('boundary.server_native_in_client')).toBe(true);
    expect(rules.has('security.hardcoded_webhook')).toBe(true);
    expect(rules.has('sql.missing_if_not_exists')).toBe(true);
    expect(rules.has('sql.unbalanced_parens')).toBe(true);
    expect(rules.has('nui.unregistered_callback')).toBe(true);
    expect(rules.has('nui.unsafe_eval')).toBe(true);
  });

  it('analyzes server contracts and checks required dependencies', () => {
    const resources = [
      { resourceName: 'qb-core', relativePath: 'resources/[qb]/qb-core', dependencies: [] },
      { resourceName: 'ox_lib', relativePath: 'resources/[ox]/ox_lib', dependencies: [] },
      { resourceName: 'my_weed', relativePath: 'resources/my_weed', dependencies: ['ox_lib', 'ox_inventory'] },
      { resourceName: 'ox_lib', relativePath: 'resources/[dup]/ox_lib', dependencies: [] },
    ];
    const report = analyzeServerContracts(resources);
    expect(report.totalResources).toBe(4);
    expect(report.duplicates).toHaveLength(1);
    expect(report.missingDependencies).toEqual([
      { resource: 'my_weed', missing: ['ox_inventory'] },
    ]);
    expect(report.detectedEcosystem.qbcore).toBe(true);
    expect(report.detectedEcosystem.ox_inventory).toBe(false);

    const depCheck = checkResourceDependencies(resources, ['ox_lib', 'oxmysql']);
    expect(depCheck.allSatisfied).toBe(false);
    expect(depCheck.present).toEqual(['ox_lib']);
    expect(depCheck.missing).toEqual(['oxmysql']);
  });
});

describe('Phase 1 self-healing chat loop', () => {
  it('runs cloud verify tool even when agent is disconnected', async () => {
    armServer([]);
    mockStreamChat
      .mockImplementationOnce(() =>
        (async function* () {
          yield {
            type: 'tool_use',
            content: '',
            toolName: 'verify_proposed_files',
            toolArgs: {
              label: 'demo',
              files: [
                {
                  path: 'fxmanifest.lua',
                  content: "fx_version 'cerulean'\ngame 'gta5'\nclient_script 'client/main.lua'\n",
                },
                { path: 'client/main.lua', content: 'local x = 1\nprint(x)\n' },
              ],
            },
            toolId: 'v1',
          };
        })(),
      )
      .mockImplementationOnce(() =>
        (async function* () {
          yield { type: 'text', content: 'Verified clean.' };
        })(),
      );

    const events: any[] = [];
    await handleChatMessage(
      { isConnected: () => false } as any,
      'srv1',
      'thread1',
      'user1',
      'check this script',
      (c) => events.push(c),
    );

    const toolRes = events.find((e) => e.type === 'tool_result');
    expect(toolRes).toBeDefined();
    expect(JSON.parse(toolRes.content).passed).toBe(true);
  });

  it('blocks broken propose_remote_write until model self-heals it', async () => {
    armServer([]);
    mockStreamChat
      .mockImplementationOnce(() =>
        (async function* () {
          yield {
            type: 'tool_use',
            content: '',
            toolName: 'propose_remote_write',
            toolArgs: {
              path: 'resources/weed/client/main.lua',
              newContent: "CreateThread(function()\n  TriggerClientEvent('bad', -1)\n",
              reason: 'draft',
            },
            toolId: 'p1',
          };
        })(),
      )
      .mockImplementationOnce(() =>
        (async function* () {
          yield {
            type: 'tool_use',
            content: '',
            toolName: 'propose_remote_write',
            toolArgs: {
              path: 'resources/weed/client/main.lua',
              newContent: "local function ping()\n  TriggerServerEvent('weed:ping')\nend\nping()\n",
              reason: 'fixed',
            },
            toolId: 'p2',
          };
        })(),
      )
      .mockImplementationOnce(() =>
        (async function* () {
          yield { type: 'text', content: 'Fixed and staged.' };
        })(),
      );

    const events: any[] = [];
    await handleChatMessage(
      { isConnected: () => true, sendCommand: vi.fn().mockResolvedValue({ content: '' }) } as any,
      'srv1',
      'thread1',
      'user1',
      'write weed client',
      (c) => events.push(c),
    );

    const toolResults = events
      .filter((e) => e.type === 'tool_result')
      .map((e) => JSON.parse(e.content));
    expect(toolResults[0].status).toBe('needs_fix');
    expect(toolResults[1].status).toBe('staged');
    expect(changeCreate).toHaveBeenCalledTimes(1);
  });

  it('halts self-healing loop on identical repeated verification failure', async () => {
    armServer([]);
    mockStreamChat.mockImplementation(() =>
      (async function* () {
        yield {
          type: 'tool_use',
          content: '',
          toolName: 'propose_remote_write',
          toolArgs: {
            path: 'resources/weed/client/main.lua',
            newContent: "CreateThread(function()\n  TriggerClientEvent('bad', -1)\n",
            reason: 'same broken code',
          },
          toolId: 'p-repeat',
        };
      })(),
    );

    const texts: string[] = [];
    await handleChatMessage(
      { isConnected: () => true, sendCommand: vi.fn().mockResolvedValue({ content: '' }) } as any,
      'srv1',
      'thread1',
      'user1',
      'fix it',
      (c) => {
        if (c.type === 'text') texts.push(c.content);
      },
    );

    expect(mockStreamChat).toHaveBeenCalledTimes(2);
    expect(changeCreate).not.toHaveBeenCalled();
    expect(texts.join('')).toContain('same error twice in a row');
  });
});

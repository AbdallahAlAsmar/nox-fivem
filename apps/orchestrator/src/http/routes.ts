import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import rateLimit from '@fastify/rate-limit';
import * as crypto from 'crypto';
import { z } from 'zod';
import { Prisma } from '@prisma/client';
import { prisma } from '@fivem-ai/db';
import { requireAuth, verifyBearerToken, authAllowAnon } from '../auth';
import {
  assertServerAccess,
  assertThreadAccess,
  assertChangeAccess,
} from '../auth/access';
import { sanitizeRelativePath } from './pathGuard';
import { parseDiffToPatch } from './parseDiff';
import type { AgentGateway } from '../ws/agentGateway';
import { cache } from '../cache/cache';
import { handleChatMessage, ChatCapError, startOfMonth } from '../chat/chatService';
import { chatModel } from '../claude/session';
import { resolveAi3dMesh, generateReferenceImageFor3d } from '../assets/ai3dProviders';
import { runSand3dJob, type Sand3dPreset } from '../assets/sand3dService';
import * as fsPromises from 'fs/promises';
import * as os from 'os';
import * as path from 'path';
import { registerResourceRoutes } from './resourceRoutes';
import { registerPromptRoutes } from './promptRoutes';

export async function registerRoutes(fastify: FastifyInstance) {
  // ── Rate limiting ────────────────────────────────────────────────────────
  // Registered BEFORE any routes/sub-plugins so its onRoute hook sees every
  // registration below (registerResourceRoutes included). The global limiter
  // is a 300 req/min-per-IP fallback ONLY for routes without their own
  // config.rateLimit — a route-level config.rateLimit REPLACES the global
  // limit entirely (plugin semantics), it does not stack on top of it.
  // Route limiters run in the preHandler hook so they execute AFTER
  // authPlugin's preHandler hook — keyGenerators can therefore read
  // request.authUser synchronously for true per-user keys (falls back to IP
  // when authUser is absent, e.g. anon mode).
  await fastify.register(rateLimit, {
    global: true,
    max: 300,
    timeWindow: '1 minute',
    // 429s must be machine-readable JSON for the dashboard/agent clients.
    errorResponseBuilder: (_req, context) => ({
      statusCode: 429,
      error: 'rate_limited',
      message: `Rate limit exceeded, retry in ${context.after}`,
    }),
  });

  const perUserKey = (request: FastifyRequest): string =>
    `${request.authUser?.userId ?? request.ip}:${request.ip}`;

  await fastify.register(registerResourceRoutes);
  await fastify.register(registerPromptRoutes);

  // Exchange a short-lived (60s) Clerk JWT for a persistent desktop API key (`nox_live_...`).
  fastify.post('/api/desktop-token', async (request, reply) => {
    const user = requireAuth(request);
    if (!user.appId) {
      return reply.status(401).send({ error: 'Authenticated user record required' });
    }
    const body = (request.body && typeof request.body === 'object' ? request.body : {}) as { email?: unknown };
    const hintedEmail = typeof body.email === 'string' && body.email.includes('@') ? body.email.trim() : null;
    let resolvedEmail = user.email || hintedEmail || null;
    if (!resolvedEmail && process.env.CLERK_SECRET_KEY && user.userId.startsWith('user_')) {
      try {
        const cr = await fetch(`https://api.clerk.com/v1/users/${encodeURIComponent(user.userId)}`, {
          headers: { Authorization: `Bearer ${process.env.CLERK_SECRET_KEY}` },
          signal: AbortSignal.timeout(5000),
        });
        if (cr.ok) {
          const cu = (await cr.json()) as { email_addresses?: Array<{ email_address?: string }> };
          resolvedEmail = cu.email_addresses?.[0]?.email_address || null;
        }
      } catch {
        // non-fatal
      }
    }
    if (resolvedEmail && !user.email) {
      await prisma.appUser.update({
        where: { id: user.appId },
        data: { email: resolvedEmail },
      }).catch(() => {});
    }
    const rawToken = `nox_live_${crypto.randomBytes(32).toString('hex')}`;
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
    await prisma.apiKey.create({
      data: {
        userId: user.appId,
        name: 'NOXES Desktop',
        tokenHash,
        prefix: rawToken.slice(0, 16),
      },
    });
    return { token: rawToken, email: resolvedEmail };
  });

  // Return authenticated desktop user details (used to hydrate account email & org).
  fastify.get('/api/me', async (request) => {
    const user = requireAuth(request);
    let email = user.email || null;
    if (!email && process.env.CLERK_SECRET_KEY && user.userId.startsWith('user_')) {
      try {
        const cr = await fetch(`https://api.clerk.com/v1/users/${encodeURIComponent(user.userId)}`, {
          headers: { Authorization: `Bearer ${process.env.CLERK_SECRET_KEY}` },
          signal: AbortSignal.timeout(5000),
        });
        if (cr.ok) {
          const cu = (await cr.json()) as { email_addresses?: Array<{ email_address?: string }> };
          email = cu.email_addresses?.[0]?.email_address || null;
          if (email && user.appId) {
            await prisma.appUser.update({ where: { id: user.appId }, data: { email } }).catch(() => {});
          }
        }
      } catch {
        // non-fatal
      }
    }
    return {
      userId: user.userId,
      orgId: user.orgId,
      email,
      role: user.role,
    };
  });

  // Curated AI model choices exposed to the desktop workbench.
  fastify.get('/api/models', async (request) => {
    requireAuth(request);
    const defaultModel = chatModel();
    const models = [
      { id: 'auto/best-coding', label: 'Auto · Best Coding', tier: 'coding' },
      { id: 'auto/best-reasoning', label: 'Auto · Best Reasoning', tier: 'reasoning' },
      { id: 'auto/best-fast', label: 'Auto · Fast', tier: 'fast' },
      { id: 'agy/claude-sonnet-4-6', label: 'Claude Sonnet 4.6', tier: 'anthropic' },
      { id: 'agy/claude-opus-4-6-thinking', label: 'Claude Opus 4.6 Thinking', tier: 'anthropic' },
      { id: 'agy/gemini-4-hydrogen-high', label: 'Gemini 4 Hydrogen High', tier: 'google' },
      { id: 'cxa/gpt-5.6-terra-high', label: 'GPT 5.6 Terra High', tier: 'openai' },
      { id: 'openrouter/z-ai/glm-5.3:free', label: 'GLM 5.3 (Free)', tier: 'free' },
    ];
    if (!models.some((m) => m.id === defaultModel)) {
      models.unshift({ id: defaultModel, label: defaultModel, tier: 'custom' });
    }
    return { defaultModel, models };
  });

  // Cloud 3D model generator for Desktop 3D Studio (uses free HF ZeroGPU / sand3d when present).
  fastify.post('/api/studio/generate', async (request, reply) => {
    const user = requireAuth(request, reply);
    const body = z.object({
      assetName: z.string().min(1).max(64).default('noxes_custom_prop'),
      prompt: z.string().min(3).max(800),
      preset: z.string().optional(),
      referenceImageUrl: z.string().url().optional(),
    }).parse(request.body);

    const safeName = body.assetName.replace(/[^a-zA-Z0-9_-]/g, '_') || 'noxes_custom_prop';
    const inferPreset = (p: string): Sand3dPreset => {
      const l = p.toLowerCase();
      if (l.includes('smg') || l.includes('rifle') || l.includes('gun') || l.includes('weapon') || l.includes('mp5')) return 'tactical_smg';
      if (l.includes('water') || l.includes('can')) return 'watering_can_pro';
      if (l.includes('seed')) return 'seed_pack';
      if (l.includes('fert') || l.includes('soil') || l.includes('bag')) return 'fertilizer_bag';
      if (l.includes('rack') || l.includes('shelf')) return 'grow_rack';
      if (l.includes('weed') || l.includes('plant') || l.includes('cannabis')) return 'weed_plant_mature';
      return 'weapon_crate';
    };
    const outDir = await fsPromises.mkdtemp(path.join(os.tmpdir(), 'noxes-studio-3d-'));
    try {
      let glbPath: string | null = null;
      let iconPath: string | null = null;
      let glbBase64: string | null = null;
      let iconBase64: string | null = null;
      let backend = 'hf_free_spaces';
      let note = '';

      if (body.preset) {
        const sand = await runSand3dJob({
          assetName: safeName,
          preset: body.preset as Sand3dPreset,
          outputDir: outDir,
          renderIcon: true,
        });
        if (!sand.skipped && sand.passed && sand.glbPath) {
          glbPath = sand.glbPath;
          iconPath = sand.iconPath;
          backend = 'procedural_blender';
          note = sand.summary;
        }
      }

      if (!glbPath && !process.env.NOXES_TRELLIS_URL?.trim() && !process.env.NOXES_HUNYUAN3D_URL?.trim()) {
        const gateway = (fastify as any).agentGateway as AgentGateway | undefined;
        const servers = await prisma.server.findMany({ where: { orgId: user.orgId }, select: { id: true } });
        const connectedServer = servers.find((s) => gateway?.isConnected(s.id));
        if (gateway && connectedServer) {
          const chosenPreset = (body.preset as Sand3dPreset | undefined) ?? inferPreset(body.prompt);
          try {
            const wsRes = await gateway.sendCommand(
              connectedServer.id,
              '3d.sand3d',
              { assetName: safeName, preset: chosenPreset, texturePx: 512, renderIcon: true },
              120000,
            );
            if (wsRes?.glbBase64) {
              glbBase64 = String(wsRes.glbBase64);
              iconBase64 = wsRes.iconBase64 ? String(wsRes.iconBase64) : null;
              backend = 'sand3d_blender';
              note = `Built PBR 3D asset '${safeName}' via sand3d preset '${chosenPreset}'.`;
            }
          } catch {
            // Fall through to free HF / reference image fallback below
          }
        }
      }

      if (!glbPath && !glbBase64) {
        const ai = await resolveAi3dMesh({
          assetName: safeName,
          prompt: body.prompt,
          referenceImageUrl: body.referenceImageUrl,
          outputDir: outDir,
        });
        backend = ai.backend;
        note = ai.note;
        if (ai.glbPath) {
          glbPath = ai.glbPath;
        }
      }

      if (glbPath && !glbBase64) {
        glbBase64 = (await fsPromises.readFile(glbPath)).toString('base64');
      }
      if (!iconPath && !iconBase64) {
        const files = await fsPromises.readdir(outDir).catch(() => []);
        const refImg = files.find((f) => f.endsWith('_ref.png') || f.endsWith('_ref.jpg') || f.endsWith('_ref.webp'));
        if (refImg) {
          iconPath = path.join(outDir, refImg);
        } else {
          const ref = await generateReferenceImageFor3d({ prompt: body.prompt, assetName: safeName, outputDir: outDir });
          iconPath = ref.localPath;
        }
      }
      if (iconPath && !iconBase64) {
        iconBase64 = (await fsPromises.readFile(iconPath)).toString('base64');
      }

      return {
        ok: Boolean(glbBase64),
        assetName: safeName,
        backend,
        note: note || (glbBase64 ? `Generated ${safeName}.glb via ${backend}` : '3D mesh worker unavailable; reference icon generated.'),
        glbBase64,
        iconBase64,
      };
    } finally {
      await fsPromises.rm(outDir, { recursive: true, force: true }).catch(() => {});
    }
  });

  // Zod .parse() throws ZodError on bad input; without this handler Fastify
  // would surface it as a 500. Map it to 400 with the first issue message.
  fastify.setErrorHandler((error, _request, reply) => {
    if (error instanceof z.ZodError && !reply.sent) {
      return reply.status(400).send({
        error: error.issues[0]?.message || 'Invalid request payload',
      });
    }
    if ((error as any)?.statusCode === 429 && !reply.sent) {
      // Rate-limit rejections carry the plugin's JSON body through untouched,
      // preserving the machine-readable `error: 'rate_limited'` shape.
      return reply.status(429).send(error);
    }
    return reply.send(error);
  });

  /**
   * Extract optional txAdmin connection details from a Server's settings JSON
   * so agent commands (listPlayers/ban/unban/restart*) can reach txAdmin.
   * Storage contract: settings JSON keys useTxAdmin/txadminUrl/txadminApiKey —
   * the same key names the Tauri agent's WS arms read from args. Absent or
   * incomplete config yields {} and agents reply honestly that they cannot act.
   */
  function txAdminArgs(settings: unknown): {
    useTxAdmin?: boolean;
    txadminUrl?: string;
    txadminApiKey?: string;
  } {
    const s = (settings && typeof settings === 'object' ? settings : {}) as Record<string, unknown>;
    const url = typeof s.txadminUrl === 'string' ? s.txadminUrl.trim() : '';
    const key = typeof s.txadminApiKey === 'string' ? s.txadminApiKey.trim() : '';
    if (s.useTxAdmin === true && url && key) {
      return { useTxAdmin: true, txadminUrl: url, txadminApiKey: key };
    }
    return {};
  }
  // ============================================
  // Servers
  // ============================================

  // List servers for the caller's org
    fastify.get('/api/servers', async (request, reply) => {
      const user = requireAuth(request);
      const orgId = user.orgId;

      const servers = await prisma.server.findMany({
        where: { orgId },
        orderBy: { createdAt: 'desc' },
        include: {
          agentDevices: {
            where: { status: 'paired' },
            take: 1,
          },
          _count: {
            select: { resources: true },
          },
        },
      });

      return servers.map((server: any) => ({
        id: server.id,
        name: server.name,
        framework: server.framework,
        status: server.status,
        lastSeenAt: server.lastSeenAt,
        resourceCount: server._count.resources,
        hasAgent: server.agentDevices.length > 0,
        playerCount: server.playerCount ?? 0,
        maxPlayers: server.maxPlayers ?? 64,
        fps: server.fps ?? 0,
      }));
    });

  // Create a new server
  fastify.post('/api/servers', async (request, reply) => {
    const user = requireAuth(request);
    const orgId = user.orgId;

    const body = z.object({
      name: z.string().min(1).max(100),
      directory: z.string().optional(),
    }).parse(request.body);

    // Create server in auto-paired state
    const server = await prisma.server.create({
      data: {
        orgId: orgId,
        name: body.name,
        status: 'paired',
        framework: 'unknown',
        rootLabel: body.directory || null,
      },
    });

    // Auto-create paired agent device. Mint a one-time session token exactly
    // like pairing claim does (only its sha256 hash is persisted) so the
    // auto-paired device can present a token at hello — this is what makes
    // AGENT_LEGACY_OK flippable for servers created through this path.
    const sessionToken = crypto.randomBytes(32).toString('base64url');
    const sessionTokenHash = crypto.createHash('sha256').update(sessionToken).digest('hex');

    const device = await prisma.agentDevice.create({
      data: {
        serverId: server.id,
        status: 'paired',
        platform: 'unknown',
        lastHeartbeatAt: new Date(),
        pairingTokenHash: sessionTokenHash,
      },
    });

    return {
      server: {
        id: server.id,
        name: server.name,
        status: server.status,
      },
      connect: {
        serverId: server.id,
        agentDeviceId: device.id,
        wsUrl: process.env.ORCHESTRATOR_WS_URL || 'ws://localhost:3001/ws/agent',
        sessionToken,
      },
    };
  });

  // Get server details (includes pairing codes — strictly org-scoped)
  fastify.get('/api/servers/:serverId', async (request, reply) => {
    const authUser = await requireAuth(request);
    if (!authUser) return;
    const params = z.object({
      serverId: z.string(),
    }).parse(request.params);

    const server = await prisma.server.findFirst({
      where: { id: params.serverId, orgId: authUser.orgId },
      include: {
        agentDevices: {
          orderBy: { createdAt: 'desc' },
        },
        resources: {
          orderBy: { resourceName: 'asc' },
          take: 100,
        },
      },
    });

    if (!server) {
      return reply.status(404).send({ error: 'Not found' });
    }

    const pairedDevice = server.agentDevices.find((d: any) => d.status === 'paired');
    const pendingDevice = server.agentDevices.find((d: any) => d.status === 'pending');
    const hasAgent = !!pairedDevice;

    let pairing: { code: string; expiresAt: Date } | null = null;
    if (!hasAgent) {
      const now = new Date();
      const codeStillValid =
        pendingDevice?.pairingCode &&
        pendingDevice.pairingExpiresAt &&
        pendingDevice.pairingExpiresAt > now;

      if (codeStillValid) {
        pairing = {
          code: pendingDevice.pairingCode as string,
          expiresAt: pendingDevice.pairingExpiresAt as Date,
        };
      } else {
        const issued = await issuePairing(server.id, pendingDevice?.id);
        pairing = { code: issued.code, expiresAt: issued.expiresAt };
      }
    }

    return {
      id: server.id,
      name: server.name,
      framework: server.framework,
      status: server.status,
      lastSeenAt: server.lastSeenAt,
      lastScanAt: server.lastScanAt,
      playerCount: server.playerCount ?? 0,
      maxPlayers: server.maxPlayers ?? 64,
      fps: server.fps ?? 0,
      resourceCount: server.resources?.length ?? 0,
      hasAgent,
      pairing,
      agent: pairedDevice || null,
      settings: server.settings || {},
      resources: server.resources.map((r: any) => ({
        name: r.resourceName,
        path: r.relativePath,
        dependencies: r.dependencies as string[],
      })),
    };
  });

  // Mint a fresh session token for this server's paired device. Used by the
  // desktop app when linking an existing (auto-paired) server whose token was
  // never captured — the device belongs to the caller's org, so re-minting is
  // safe and keeps pairing codes out of the normal connect path entirely.
  fastify.post('/api/servers/:serverId/session-token', async (request, reply) => {
    requireAuth(request, reply);
    const params = z.object({ serverId: z.string() }).parse(request.params);

    const server = await assertServerAccess(request, reply, params.serverId);
    if (!server) return;

    const pairedDevice = await prisma.agentDevice.findFirst({
      where: { serverId: params.serverId, status: 'paired' },
      orderBy: { createdAt: 'desc' },
    });
    if (!pairedDevice) {
      return reply.status(404).send({ error: 'No paired agent device for this server' });
    }

    const sessionToken = crypto.randomBytes(32).toString('base64url');
    const pairingTokenHash = crypto.createHash('sha256').update(sessionToken).digest('hex');
    await prisma.agentDevice.update({
      where: { id: pairedDevice.id },
      data: { pairingTokenHash, updatedAt: new Date() },
    });

    return { serverId: params.serverId, agentDeviceId: pairedDevice.id, sessionToken };
  });

  // Rename a server (org-scoped)
  fastify.patch('/api/servers/:serverId', async (request, reply) => {
    requireAuth(request, reply);
    const params = z.object({ serverId: z.string() }).parse(request.params);
    const body = z.object({
      name: z.string().trim().min(1).max(100),
    }).parse(request.body);

    const server = await assertServerAccess(request, reply, params.serverId);
    if (!server) return;

    const updated = await prisma.server.update({
      where: { id: params.serverId },
      data: { name: body.name },
      select: { id: true, name: true },
    });

    await prisma.auditLog.create({
      data: {
        orgId: server.orgId,
        serverId: params.serverId,
        action: 'server.renamed',
        metadata: { from: server.name, to: body.name },
      },
    });

    return updated;
  });

  // ============================================
  // Chat
  // ============================================

  // Create chat thread
  fastify.post('/api/servers/:serverId/threads', async (request, reply) => {
    const user = requireAuth(request, reply);
    const params = z.object({
      serverId: z.string(),
    }).parse(request.params);

    // Verify server belongs to user's org
    const server = await assertServerAccess(request, reply, params.serverId);
    if (!server) return;

    const body = z.object({
      title: z.string().optional(),
    }).parse(request.body);

    const thread = await prisma.chatThread.create({
      data: {
        serverId: params.serverId,
        userId: user.userId,
        title: body.title,
        status: 'open',
      },
    });

    return thread;
  });

  // List all threads for an org (used by web dashboard)
  fastify.get('/api/threads', async (request, reply) => {
    const user = requireAuth(request, reply);
    const orgId = user.orgId;
    const url = request.url as string;
    const searchParams = new URLSearchParams(url.split('?')[1] || '');
    const serverId = searchParams.get('serverId');
    const pagination = parsePagination(searchParams as unknown as Record<string, unknown>);

    const where = serverId ? { serverId, server: { orgId } } : { server: { orgId } };
    const [threads, total] = await Promise.all([
      prisma.chatThread.findMany({
        where,
        orderBy: { updatedAt: 'desc' },
        take: pagination.take,
        skip: pagination.skip,
        include: { server: { select: { id: true, name: true } } },
      }),
      prisma.chatThread.count({ where }),
    ]);
    setTotalCount(reply, total);

    return threads;
  });

  // Get threads for a server
  fastify.get('/api/servers/:serverId/threads', async (request, reply) => {
    const user = requireAuth(request, reply);
    const orgId = user.orgId;
    const params = z.object({
      serverId: z.string(),
    }).parse(request.params);

    if (!await assertServerAccess(request, reply, params.serverId)) return;
    const pagination = parsePagination(request.query as Record<string, unknown>);

    const where = { serverId: params.serverId, server: { orgId } };
    const [threads, total] = await Promise.all([
      prisma.chatThread.findMany({
        where,
        orderBy: { updatedAt: 'desc' },
        take: pagination.take,
        skip: pagination.skip,
      }),
      prisma.chatThread.count({ where }),
    ]);
    setTotalCount(reply, total);

    return threads;
  });

  // Delete a thread
  fastify.delete('/api/threads/:threadId', async (request, reply) => {
    requireAuth(request, reply);
    const params = z.object({ threadId: z.string() }).parse(request.params);

    const thread = await assertThreadAccess(request, reply, params.threadId);
    if (!thread) return;

    await prisma.chatMessage.deleteMany({ where: { threadId: params.threadId } });
    await prisma.chatThread.delete({ where: { id: params.threadId } });
    return { ok: true };
  });

  // Get messages in a thread
  fastify.get('/api/threads/:threadId/messages', async (request, reply) => {
    requireAuth(request, reply);
    const params = z.object({
      threadId: z.string(),
    }).parse(request.params);

    const thread = await assertThreadAccess(request, reply, params.threadId);
    if (!thread) return;
    // Messages are small and chats read better whole: with no explicit limit,
    // serve up to MAX_PAGE_SIZE so the dashboard keeps full history (web
    // callers fetch this endpoint without pagination params). Explicit
    // client-provided limits are still honored and capped at MAX_PAGE_SIZE.
    const pagination = parsePagination(request.query as Record<string, unknown>, {
      defaultTake: MAX_PAGE_SIZE,
    });

    const where = { threadId: params.threadId };
    const [messages, total] = await Promise.all([
      prisma.chatMessage.findMany({
        where,
        orderBy: { createdAt: 'asc' },
        skip: pagination.skip,
        take: pagination.take,
      }),
      prisma.chatMessage.count({ where }),
    ]);
    setTotalCount(reply, total);

    return messages;
  });

  // Get or create one persistent thread per server/user
  fastify.get('/api/servers/:serverId/thread', async (request, reply) => {
    const user = requireAuth(request, reply);
    const params = z.object({ serverId: z.string() }).parse(request.params);
    const userId = user.userId;

    const server = await assertServerAccess(request, reply, params.serverId);
    if (!server) return;

    let thread = await prisma.chatThread.findFirst({
      where: { serverId: params.serverId, userId },
      orderBy: { createdAt: 'asc' },
      include: { messages: { orderBy: { createdAt: 'asc' } } },
    });
    if (!thread) {
      thread = await prisma.chatThread.create({
        data: { serverId: params.serverId, userId, title: 'Chat', status: 'open' },
        include: { messages: { orderBy: { createdAt: 'asc' } } },
      });
    }
    return thread;
  });

  // ============================================
  // Chat
  // ============================================

  // Get or create a thread for a server. The :userId path segment is kept for
  // backwards compatibility with older dashboard builds but IGNORED — the
  // caller identity always comes from the verified token.
  fastify.get('/api/servers/:serverId/threads/:userId', async (request, reply) => {
    const user = requireAuth(request, reply);
    const params = z.object({ serverId: z.string(), userId: z.string() }).parse(request.params);

    const server = await assertServerAccess(request, reply, params.serverId);
    if (!server) return;

    const cacheKey = `thread:${params.serverId}:${user.userId}`;
    const cached = cache.get(cacheKey);
    if (cached) return cached;
    let thread = await prisma.chatThread.findFirst({
      where: { serverId: params.serverId, userId: user.userId },
      include: { messages: { orderBy: { createdAt: 'asc' }, take: 50 } },
      orderBy: { createdAt: 'desc' },
    });
    if (!thread) {
      thread = await prisma.chatThread.create({ data: { serverId: params.serverId, userId: user.userId, title: 'General Chat', status: 'open' }, include: { messages: { orderBy: { createdAt: 'asc' } } } });
    }
    cache.set(cacheKey, thread, 60000);
    return thread;
  });

  // Non-streaming chat endpoint — expensive (LLM calls), so per-user throttle
  // is much tighter than the global IP limit. hook: 'preHandler' is required:
  // the plugin default (onRequest) would run BEFORE authPlugin's preHandler,
  // so authUser would not exist yet and every user would share one IP bucket.
  fastify.post(
    '/api/threads/:threadId/chat',
    {
      config: {
        rateLimit: {
          max: 20,
          timeWindow: '1 minute',
          keyGenerator: perUserKey,
          hook: 'preHandler',
        },
      },
    },
    async (request, reply) => {
    const user = requireAuth(request, reply);
    const params = z.object({ threadId: z.string() }).parse(request.params);
    const body = z.object({
      message: z.string().min(1).max(10000),
      userId: z.string().optional(),
      // Skill chips from the dashboard — forwarded into the chat context so
      // the model sees which skills the user enabled for this message.
      selectedSkills: z.array(z.string()).optional(),
      model: z.string().max(120).optional(),
    }).parse(request.body);
    // Client-sent userId values are ignored — identity comes from the token.
    void body.userId;
    const userId = user.userId;
    let thread = await prisma.chatThread.findFirst({
      where: { id: params.threadId, server: { orgId: user.orgId } },
      include: { server: true, messages: { orderBy: { createdAt: 'asc' }, take: 50 } },
    });
    if (!thread && /^thread_[a-z0-9]{14,}$/i.test(params.threadId)) {
      // Legacy synthetic ids ("thread_<serverId>") — resolve the underlying
      // server through the org scope so cross-org access still fails.
      const legacyServerId = params.threadId.replace(/^thread_/, '');
      const server = await prisma.server.findFirst({
        where: { id: legacyServerId, orgId: user.orgId },
      });
      if (!server) return reply.status(404).send({ error: 'Not found' });
      thread = (await prisma.chatThread.create({ data: { id: params.threadId, serverId: legacyServerId, userId, title: 'New Chat', status: 'open' }, include: { server: true, messages: { orderBy: { createdAt: 'asc' }, take: 50 } } })) as any;
    }
    if (!thread) return reply.status(404).send({ error: 'Not found' });
    const gateway = (fastify as any).agentGateway;
    if (!gateway) return reply.status(500).send({ error: 'Agent gateway not initialized' });
    const chunks: string[] = [];
    const toolsUsed: string[] = [];
    let lastError: string | undefined;
    try {
      await handleChatMessage(
        gateway,
        thread!.serverId,
        params.threadId,
        userId,
        body.message,
        (chunk: any) => {
          if (chunk.type === 'text') chunks.push(chunk.content);
          if ((chunk.type === 'tool_start' || chunk.type === 'tool_call' || chunk.type === 'tool_use') && typeof chunk.name === 'string') {
            if (!toolsUsed.includes(chunk.name)) toolsUsed.push(chunk.name);
          }
          if (chunk.type === 'error') lastError = chunk.content;
        },
        body.selectedSkills,
        body.model,
      );
    } catch (error) {
      // Org cost caps are enforced before the first LLM call and re-checked
      // between tool-loop iterations. Surface them as a typed 402. The
      // thread's cached snapshot is stale by at least the user message, so
      // finally{} below still invalidates before the 402 goes out.
      if (error instanceof ChatCapError) {
        return reply.status(402).send({
          error: 'cost_cap_exceeded',
          scope: error.scope,
          limit: error.limit,
        });
      }
      throw error;
    } finally {
      cache.invalidate(`threads:${thread!.serverId}:${userId}`);
      cache.invalidate(`thread:${thread!.serverId}:${userId}`);
    }
    if (!chunks.length) {
      if (lastError) return reply.send({ threadId: params.threadId, response: lastError });
      const agentConnected = gateway.isConnected(thread!.serverId);
      if (!agentConnected) return reply.send({ threadId: params.threadId, response: 'The AI has no response because no agent is connected to this server. Pair your FiveM server first to enable file operations and full AI assistance.' });
      return reply.send({ threadId: params.threadId, response: 'The AI did not return a response. Please try again.' });
    }
    return { threadId: params.threadId, response: chunks.join(''), toolsUsed };
    }
  );

  // Live SSE streaming chat endpoint — prevents Cloudflare/client timeouts on
  // multi-step tool loops and streams live thinking, tool calls, and text.
  fastify.post(
    '/api/threads/:threadId/chat/stream',
    {
      config: {
        rateLimit: {
          max: 20,
          timeWindow: '1 minute',
          keyGenerator: perUserKey,
          hook: 'preHandler',
        },
      },
    },
    async (request, reply) => {
      const user = requireAuth(request, reply);
      const params = z.object({ threadId: z.string() }).parse(request.params);
      const body = z.object({
        message: z.string().min(1).max(10000),
        userId: z.string().optional(),
        selectedSkills: z.array(z.string()).optional(),
        model: z.string().max(120).optional(),
      }).parse(request.body);
      void body.userId;
      const userId = user.userId;

      let thread = await prisma.chatThread.findFirst({
        where: { id: params.threadId, server: { orgId: user.orgId } },
        include: { server: true, messages: { orderBy: { createdAt: 'asc' }, take: 50 } },
      });
      if (!thread && /^thread_[a-z0-9]{14,}$/i.test(params.threadId)) {
        const legacyServerId = params.threadId.replace(/^thread_/, '');
        const server = await prisma.server.findFirst({
          where: { id: legacyServerId, orgId: user.orgId },
        });
        if (!server) return reply.status(404).send({ error: 'Not found' });
        thread = (await prisma.chatThread.create({
          data: { id: params.threadId, serverId: legacyServerId, userId, title: 'New Chat', status: 'open' },
          include: { server: true, messages: { orderBy: { createdAt: 'asc' }, take: 50 } },
        })) as any;
      }
      if (!thread) return reply.status(404).send({ error: 'Not found' });

      const gateway = (fastify as any).agentGateway;
      if (!gateway) return reply.status(500).send({ error: 'Agent gateway not initialized' });

      reply.hijack();
      const raw = reply.raw;
      raw.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no',
      });

      let closed = false;
      request.raw.on('close', () => {
        closed = true;
      });
      const sendEvent = (event: string, data: unknown) => {
        if (closed || raw.writableEnded) return;
        raw.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
      };

      const keepalive = setInterval(() => {
        if (!closed && !raw.writableEnded) {
          raw.write(': keepalive\n\n');
        }
      }, 8000);

      sendEvent('status', { message: 'Connected to Noxes Cloud' });

      const chunks: string[] = [];
      const toolsUsed: string[] = [];
      let lastError: string | undefined;

      try {
        await handleChatMessage(
          gateway,
          thread!.serverId,
          params.threadId,
          userId,
          body.message,
          (chunk: any) => {
            if (chunk.type === 'thinking') {
              sendEvent('thinking', { content: chunk.content });
            } else if (chunk.type === 'tool_preparing' && typeof chunk.name === 'string') {
              sendEvent('tool_preparing', { name: chunk.name });
            } else if (chunk.type === 'tool_start' && typeof chunk.name === 'string') {
              if (!toolsUsed.includes(chunk.name)) toolsUsed.push(chunk.name);
              sendEvent('tool_start', { name: chunk.name, detail: chunk.content || '' });
            } else if (chunk.type === 'tool_result' && typeof chunk.name === 'string') {
              sendEvent('tool_result', {
                name: chunk.name,
                ok: chunk.ok !== false,
                summary: chunk.content || '',
              });
            } else if (chunk.type === 'text') {
              chunks.push(chunk.content);
              sendEvent('text', { content: chunk.content });
            } else if (chunk.type === 'error') {
              lastError = chunk.content;
              sendEvent('error', { message: chunk.content });
            }
          },
          body.selectedSkills,
          body.model,
        );

        let finalText = chunks.join('');
        if (!finalText) {
          if (lastError) {
            finalText = lastError;
          } else if (!gateway.isConnected(thread!.serverId)) {
            finalText = 'The AI has no response because no agent is connected to this server. Pair your FiveM server first to enable file operations and full AI assistance.';
          } else {
            finalText = 'The AI did not return a response. Please try again.';
          }
        }
        sendEvent('done', {
          threadId: params.threadId,
          response: finalText,
          toolsUsed,
        });
      } catch (error: any) {
        if (error instanceof ChatCapError) {
          sendEvent('error', {
            error: 'cost_cap_exceeded',
            message: error.message,
            scope: error.scope,
            limit: error.limit,
          });
        } else {
          sendEvent('error', { message: error?.message || 'Chat stream failed' });
        }
      } finally {
        clearInterval(keepalive);
        cache.invalidate(`threads:${thread!.serverId}:${userId}`);
        cache.invalidate(`thread:${thread!.serverId}:${userId}`);
        if (!raw.writableEnded) {
          raw.end();
        }
      }
    },
  );

  // ============================================
  // Players
  // ============================================

  fastify.get('/api/servers/:serverId/players', async (request, reply) => {
    const params = z.object({ serverId: z.string() }).parse(request.params);
    const server = await assertServerAccess(request, reply, params.serverId);
    if (!server) return;
    // The cache holds the FULL merged list so every request — hit or miss —
    // applies the same pagination slice + X-Total-Count header below.
    const cached = cache.get(`players:${params.serverId}`) as any[] | null;
    if (Array.isArray(cached)) {
      const pagination = parsePagination(request.query as Record<string, unknown>);
      setTotalCount(reply, cached.length);
      return cached.slice(pagination.skip, pagination.skip + pagination.take);
    }
    const agentGateway = (fastify as any).agentGateway;
    if (!agentGateway || !agentGateway.isConnected(params.serverId)) {
      return reply.status(400).send({ error: 'Agent not connected' });
    }
    try {
      const result = await agentGateway.sendCommand(params.serverId, 'fivem.listPlayers', txAdminArgs(server.settings), 10000);
      // Agent dialect: { players: [...], source: 'txadmin' | 'none' }.
      // Tolerate bare arrays from older agents.
      const livePlayers: any[] = Array.isArray(result)
        ? result
        : Array.isArray(result?.players) ? result.players : [];

      // Persist live players so ban state survives restarts. The Player model
      // has NO unique constraint on (serverId, playerId) — verified against
      // packages/db/prisma/schema.prisma — so resolve-or-create inside a
      // transaction instead of prisma.player.upsert.
      if (livePlayers.length > 0) {
        await prisma.$transaction(async (tx) => {
          for (const p of livePlayers) {
            const identifier = String(p?.playerId ?? p?.id ?? p?.identifier ?? '').trim();
            if (!identifier) continue;
            const name = String(p?.name ?? p?.username ?? identifier);
            const license = typeof p?.license === 'string' && p.license ? p.license : null;
            const existing = await tx.player.findFirst({
              where: { serverId: params.serverId, playerId: identifier },
              select: { id: true },
            });
            if (existing) {
              await tx.player.update({
                where: { id: existing.id },
                data: { name, ...(license ? { license } : {}) },
              });
            } else {
              await tx.player.create({
                data: { serverId: params.serverId, playerId: identifier, name, license },
              });
            }
          }
        });
      }

      // Merge live presence with stored ban status. Pagination applies to the
      // merged list (live players are the source of truth for presence).
      const pagination = parsePagination(request.query as Record<string, unknown>);
      const dbPlayers = await prisma.player.findMany({
        where: { serverId: params.serverId },
        select: { id: true, playerId: true, name: true, isBanned: true, banReason: true, bannedAt: true },
      });
      const byIdentifier = new Map(dbPlayers.map((row: any) => [row.playerId, row]));
      const enriched = livePlayers
        .map((p: any) => {
          const identifier = String(p?.playerId ?? p?.id ?? p?.identifier ?? '').trim();
          const row = byIdentifier.get(identifier) || null;
          return {
            ...p,
            playerId: identifier,
            dbPlayerId: row?.id,
            isBanned: row?.isBanned ?? false,
            banReason: row?.banReason ?? null,
            bannedAt: row?.bannedAt ?? null,
          };
        })
        .filter((p: any) => p.playerId);

      setTotalCount(reply, enriched.length);
      const paged = enriched.slice(pagination.skip, pagination.skip + pagination.take);
      cache.set(`players:${params.serverId}`, enriched, 15000);
      return paged;
    } catch (e: any) {
      const msg = e?.message || (typeof e === 'string' ? e : 'Failed to fetch players');
      return reply.status(500).send({ error: msg });
    }
  });

  // ============================================
  // Agent Status
  // ============================================

  fastify.get('/api/agent/status', async (request, reply) => {
    const user = requireAuth(request, reply);
    const gateway = (fastify as any).agentGateway;
    if (!gateway) return { connectedServers: [], total: 0 };
    // Only report agent connections for servers owned by the caller's org.
    const orgServers = await prisma.server.findMany({
      where: { orgId: user.orgId },
      select: { id: true },
    });
    const orgServerIds = new Set(orgServers.map((s) => s.id));
    const servers = gateway.getConnectedServers().filter((id: string) => orgServerIds.has(id));
    return { connectedServers: servers, total: servers.length };
  });

  // WebSocket endpoint for client status subscriptions.
  // Transitional auth: `?token=<bearer>` present → payload scoped to the
  // caller's org. No token + AUTH_ALLOW_ANON (default true) → legacy global
  // broadcast preserved during transition. No token + flag off → rejected.
  fastify.register(async function (fastify) {
    fastify.get('/ws/status', { websocket: true }, async (connection, req) => {
      const gateway = (fastify as any).agentGateway;
      if (!gateway) {
        connection.close();
        return;
      }

      let scopedServerIds: Set<string> | null = null; // null = unscoped broadcast

      try {
        const token = new URL(req.url, 'http://internal').searchParams.get('token');
        if (token) {
          const user = await verifyBearerToken(token);
          if (!user) {
            connection.close();
            return;
          }
          const orgServers = await prisma.server.findMany({
            where: { orgId: user.orgId },
            select: { id: true },
          });
          scopedServerIds = new Set(orgServers.map((s) => s.id));
        } else if (!authAllowAnon()) {
          // No token and the transitional anon window is closed.
          connection.close();
          return;
        }
      } catch (err) {
        console.error('[ws/status] handshake failed:', err);
        connection.close();
        return;
      }

      const sendStatus = () => {
        const all = gateway.getConnectedServers() as string[];
        // Authenticated callers get their org-scoped slice. Anonymous legacy
        // mode degrades to LESS data, not more: an empty list instead of the
        // global connection set (which would leak other orgs' server ids).
        const servers = scopedServerIds ? all.filter((id) => scopedServerIds!.has(id)) : [];
        try {
          connection.send(JSON.stringify({
            type: 'agent.status',
            connectedServers: servers,
            total: servers.length,
          }));
        } catch {
          // socket already closing
        }
      };

      // Send initial status
      sendStatus();

      // Push updates when agents connect/disconnect.
      const onStatusChanged = () => sendStatus();
      gateway.statusListeners.add(onStatusChanged);

      // Listen for disconnects
      connection.on('close', () => {
        gateway.statusListeners.delete(onStatusChanged);
      });
    });
  });

  // ============================================
  // Audit Logs
  // ============================================

  fastify.post('/api/audit', async (request, reply) => {
    const user = requireAuth(request, reply);
    const orgId = user.orgId;
    const body = z.object({
      action: z.string(),
      serverId: z.string().optional(),
      metadata: z.record(z.unknown()).optional(),
    }).parse(request.body);

    // A caller-supplied serverId is only accepted when it belongs to the
    // caller's org (mirrors the web twin's POST /api/audit behavior); absent
    // or foreign ids are stored as null rather than failing the write.
    let scopedServerId: string | null = null;
    if (body.serverId) {
      const owned = await prisma.server.findFirst({
        where: { id: body.serverId, orgId },
        select: { id: true },
      });
      scopedServerId = owned?.id ?? null;
    }

    await prisma.auditLog.create({
      data: {
        orgId,
        userId: user.userId,
        serverId: scopedServerId,
        action: body.action,
        metadata: (body.metadata || {}) as any,
      },
    });

    return { ok: true };
  });

  fastify.get('/api/audit', async (request, reply) => {
    const user = requireAuth(request, reply);
    const orgId = user.orgId;
    const { searchParams } = new URL(request.url, 'http://localhost');
    const filter = searchParams.get('filter') || '';
    const pagination = parsePagination(searchParams as unknown as Record<string, unknown>);

    const where = filter ? { orgId, action: { contains: filter } } : { orgId };
    const [logs, total] = await Promise.all([
      (prisma.auditLog as any).findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take: pagination.take,
        skip: pagination.skip,
        include: {
          server: { select: { id: true, name: true } },
        },
      }),
      (prisma.auditLog as any).count({ where }),
    ]);
    setTotalCount(reply, total);

    return { logs };
  });

  // ============================================
  // Cost Controls / Usage
  // ============================================

  fastify.get('/api/usage', async (request, reply) => {
    const user = requireAuth(request, reply);
    const orgId = user.orgId;

    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
    const sevenDaysAgo = new Date();
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);

    const empty = {
      totalMessages: 0,
      messagesLast7Days: 0,
      activeConversations: 0,
      totalTokensIn: 0,
      totalTokensOut: 0,
      totalCostUsd: 0,
      modelBreakdown: [] as Array<{ model: string; tokensIn: number; tokensOut: number; costUsd: number; entries: number }>,
      dailyTrend: [] as Array<{ day: string; tokensIn: number; tokensOut: number; costUsd: number }>,
      plan: 'starter',
      limits: { maxTokensPerDay: 50000, maxConcurrentThreads: 5, monthlyCostCap: 20 },
    };

    const num = (v: unknown) => {
      if (v == null) return 0;
      if (typeof v === 'bigint') return Number(v);
      const n = Number(v);
      return Number.isFinite(n) ? n : 0;
    };

    try {
      const org = await prisma.organization.findUnique({ where: { id: orgId } });

      const usageStats: any = await prisma.$queryRaw`
        SELECT
          COALESCE(SUM("tokensIn"), 0) as total_tokens_in,
          COALESCE(SUM("tokensOut"), 0) as total_tokens_out,
          COALESCE(SUM("costUsd"), 0) as total_cost_usd
        FROM "usage_logs"
        WHERE "orgId" = ${orgId}
          AND "createdAt" >= ${thirtyDaysAgo}
      `;

      const modelBreakdown: any = await prisma.$queryRaw`
        SELECT
          "model",
          COALESCE(SUM("tokensIn"), 0) as tokens_in,
          COALESCE(SUM("tokensOut"), 0) as tokens_out,
          COALESCE(SUM("costUsd"), 0) as cost_usd,
          COUNT(*)::int as entries
        FROM "usage_logs"
        WHERE "orgId" = ${orgId}
          AND "createdAt" >= ${thirtyDaysAgo}
        GROUP BY "model"
        ORDER BY cost_usd DESC
      `;

      const dailyTrend: any = await prisma.$queryRaw`
        SELECT
          to_char(DATE("createdAt"), 'YYYY-MM-DD') as day,
          COALESCE(SUM("tokensIn"), 0) as tokens_in,
          COALESCE(SUM("tokensOut"), 0) as tokens_out,
          COALESCE(SUM("costUsd"), 0) as cost_usd
        FROM "usage_logs"
        WHERE "orgId" = ${orgId}
          AND "createdAt" >= ${thirtyDaysAgo}
        GROUP BY DATE("createdAt")
        ORDER BY day ASC
      `;

      const msgStats: any = await prisma.$queryRaw`
        SELECT
          COUNT(*)::int as total_messages,
          COUNT(CASE WHEN cm."createdAt" >= ${sevenDaysAgo} THEN 1 END)::int as messages_last_7d,
          COUNT(DISTINCT cm."threadId")::int as active_conversations
        FROM "chat_messages" cm
        WHERE cm."threadId" IN (
          SELECT t.id FROM "chat_threads" t
          INNER JOIN "servers" s ON s.id = t."serverId"
          WHERE s."orgId" = ${orgId}
        )
      `;

      const byDay: Record<string, { day: string; tokensIn: number; tokensOut: number; costUsd: number }> = {};
      for (let i = 29; i >= 0; i--) {
        const d = new Date();
        d.setHours(0, 0, 0, 0);
        d.setDate(d.getDate() - i);
        const key = d.toISOString().slice(0, 10);
        byDay[key] = { day: key, tokensIn: 0, tokensOut: 0, costUsd: 0 };
      }
      for (const row of dailyTrend || []) {
        const key = String(row.day).slice(0, 10);
        if (byDay[key]) {
          byDay[key] = {
            day: key,
            tokensIn: num(row.tokens_in),
            tokensOut: num(row.tokens_out),
            costUsd: num(row.cost_usd),
          };
        }
      }

      // Real estimated spend from Usage.costUsd (written per LLM call by the
      // chat session) against the org's configured caps.
      const monthSpend = await prisma.usage.aggregate({
        where: { orgId, createdAt: { gte: startOfMonth() } },
        _sum: { costUsd: true },
      });

      return {
        totalMessages: num(msgStats[0]?.total_messages),
        messagesLast7Days: num(msgStats[0]?.messages_last_7d),
        activeConversations: num(msgStats[0]?.active_conversations),
        totalTokensIn: num(usageStats[0]?.total_tokens_in),
        totalTokensOut: num(usageStats[0]?.total_tokens_out),
        totalCostUsd: num(usageStats[0]?.total_cost_usd),
        modelBreakdown: (modelBreakdown || []).map((m: any) => ({
          model: m.model,
          tokensIn: num(m.tokens_in),
          tokensOut: num(m.tokens_out),
          costUsd: num(m.cost_usd),
          entries: num(m.entries),
        })),
        dailyTrend: Object.values(byDay),
        plan: org?.plan_tier || 'starter',
        limits: {
          maxTokensPerDay: 50000,
          maxConcurrentThreads: 5,
          monthlyCostCap:
            org?.monthly_cost_cap_usd != null ? Number(org.monthly_cost_cap_usd) : 20,
          monthSpendUsd: Number(monthSpend._sum.costUsd ?? 0),
        },
        subscription: {
          note: 'All AI usage included in monthly subscription',
          plans: [
            { id: 'starter', name: 'Starter', price: '$0', features: '1 Server, 100 actions' },
            { id: 'pro', name: 'Pro', price: '$19', features: '5 Servers, 1,000 actions' },
            { id: 'enterprise', name: 'Enterprise', price: '$49', features: 'Unlimited everything' },
          ],
        },
      };
    } catch (err) {
      console.error('[usage] query failed:', err);
      return empty;
    }
  });

  // ============================================
  // Settings
  // ============================================

  fastify.get('/api/servers/:serverId/settings', async (request, reply) => {
    requireAuth(request, reply);
    const params = z.object({ serverId: z.string() }).parse(request.params);
    const server = await assertServerAccess(request, reply, params.serverId);
    if (!server) return;
    return { settings: (server as any).settings || {}, serverDir: server.rootLabel || '' };
  });

  fastify.put('/api/servers/:serverId/settings', async (request, reply) => {
    requireAuth(request, reply);
    const params = z.object({ serverId: z.string() }).parse(request.params);
    if (!await assertServerAccess(request, reply, params.serverId)) return;
    const body = z.object({ settings: z.record(z.unknown()).optional(), serverDir: z.string().optional() }).parse(request.body);
    const updates: any = {};
    if (body.settings !== undefined) updates.settings = body.settings;
    if (body.serverDir !== undefined) updates.rootLabel = sanitizeRelativePath(body.serverDir) ?? null;
    const server = await prisma.server.update({ where: { id: params.serverId }, data: updates, select: { settings: true, rootLabel: true } });
    return { settings: server.settings, serverDir: server.rootLabel };
  });

  // ============================================
  // Resource Config Editor
  // ============================================

  // Read a resource's manifest/config file
  fastify.get('/api/servers/:serverId/resources/:resourceName/config', async (request, reply) => {
    const authUser = await requireAuth(request, reply);
    if (!authUser) return;
    const params = z.object({
      serverId: z.string(),
      resourceName: z.string(),
    }).parse(request.params);

    const server = await prisma.server.findFirst({
      where: { id: params.serverId, orgId: authUser.orgId },
      include: { resources: { where: { resourceName: params.resourceName } } },
    });

    if (!server) return reply.status(404).send({ error: 'Not found' });
    const resource = server.resources[0];
    if (!resource) return reply.status(404).send({ error: 'Not found' });

    const agentGateway = (fastify as any).agentGateway;
    if (!agentGateway || !agentGateway.isConnected(params.serverId)) {
      return reply.status(400).send({ error: 'Agent not connected' });
    }

    try {
      const manifestPath = sanitizeRelativePath(
        resource.manifestPath || `resources/${resource.resourceName}/fxmanifest.lua`
      );
      if (!manifestPath) {
        return reply.status(400).send({ error: 'Invalid resource manifest path' });
      }
      const result = await agentGateway.sendCommand(
        params.serverId,
        'fs.read',
        { path: manifestPath, maxBytes: 50000 },
        15000
      );
      return {
        resourceName: resource.resourceName,
        relativePath: resource.relativePath,
        manifestPath,
        content: result.content,
        sha256: result.sha256,
        size: result.size,
        modifiedAt: result.modifiedAt,
      };
    } catch (e: any) {
      return reply.status(500).send({ error: e.message || 'Failed to read config' });
    }
  });

  // Save a resource's manifest/config file
  fastify.post('/api/servers/:serverId/resources/:resourceName/config', async (request, reply) => {
    const authUser = await requireAuth(request, reply);
    if (!authUser) return;
    const params = z.object({
      serverId: z.string(),
      resourceName: z.string(),
    }).parse(request.params);
    const body = z.object({
      content: z.string().min(1),
      expectedSha256: z.string().optional(),
    }).parse(request.body);

    const server = await prisma.server.findFirst({
      where: { id: params.serverId, orgId: authUser.orgId },
      include: { resources: { where: { resourceName: params.resourceName } } },
    });

    if (!server) return reply.status(404).send({ error: 'Not found' });
    const resource = server.resources[0];
    if (!resource) return reply.status(404).send({ error: 'Not found' });

    // Guard the relayed path against traversal before it reaches the agent.
    const safeManifestPath = sanitizeRelativePath(
      resource.manifestPath || `resources/${resource.resourceName}/fxmanifest.lua`
    );
    if (!safeManifestPath) {
      return reply.status(400).send({ error: 'Invalid resource manifest path' });
    }

    const agentGateway = (fastify as any).agentGateway;
    if (!agentGateway || !agentGateway.isConnected(params.serverId)) {
      return reply.status(400).send({ error: 'Agent not connected' });
    }

    try {
      const result = await agentGateway.sendCommand(
        params.serverId,
        'fs.write',
        { path: safeManifestPath, content: body.content },
        15000
      );

      if (!result || !result.success) {
        return reply.status(500).send({ error: 'Failed to write config file' });
      }

      return { success: true, sha256: result.sha256 };
    } catch (e: any) {
      return reply.status(500).send({ error: e.message || 'Failed to save config' });
    }
  });

  // ============================================
  // Changes
  // ============================================

  // Get pending changes for a server
  fastify.get('/api/servers/:serverId/changes', async (request, reply) => {
    requireAuth(request, reply);
    const params = z.object({
      serverId: z.string(),
    }).parse(request.params);

    if (!await assertServerAccess(request, reply, params.serverId)) return;
    const pagination = parsePagination(request.query as Record<string, unknown>);

    const where = { serverId: params.serverId };
    const [changes, total] = await Promise.all([
      prisma.change.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take: pagination.take,
        skip: pagination.skip,
      }),
      prisma.change.count({ where }),
    ]);
    setTotalCount(reply, total);

    return changes;
  });

  // Get a specific change
  fastify.get('/api/changes/:changeId', async (request, reply) => {
    requireAuth(request, reply);
    const params = z.object({
      changeId: z.string(),
    }).parse(request.params);

    const change = await assertChangeAccess(request, reply, params.changeId);
    if (!change) return;

    return change;
  });

  // Cancel (roll back) a pending change
  fastify.post('/api/changes/:changeId/cancel', async (request, reply) => {
    const user = requireAuth(request, reply);
    const params = z.object({
      changeId: z.string(),
    }).parse(request.params);

    const change = await assertChangeAccess(request, reply, params.changeId);
    if (!change) return;

    if (change.status !== 'pending' && change.status !== 'failed') {
      return reply.status(400).send({ error: 'Only pending or failed changes can be cancelled' });
    }

    await prisma.change.update({
      where: { id: params.changeId },
      data: {
        status: 'rolled_back',
        rolledBackAt: new Date(),
      },
    });

    await prisma.auditLog.create({
      data: {
        orgId: user.orgId,
        serverId: change.serverId,
        userId: user.userId,
        action: 'change.rolled_back',
        metadata: { changeId: change.id, filesTouched: change.filesTouched },
      },
    });

    return { status: 'cancelled', changeId: change.id };
  });

  /**
   * Shared apply pipeline for POST /api/changes/:changeId/apply and the batch
   * endpoint: verify the agent is reachable, mark the change approved, rebuild
   * the patch from the stored diff, path-guard every file, then push
   * fs.applyPatch through the agent gateway. Every terminal outcome writes the
   * corresponding Change status + AuditLog entry so the dashboard never shows
   * a stale state. Returns {ok:true} on success or {ok:false,httpStatus,error}
   * — callers decide how failures surface (HTTP status vs per-change batch
   * entry). `auditExtra` lets the batch route stamp its entries.
   *
   * Resume support: callers may invoke this with status='approved' as well as
   * 'pending' — covers changes stranded in approved-limbo by an earlier
   * partial batch or a mid-flight disconnect. Cancel stays pending-only.
   */
  async function applyChangeToAgent(
    change: { id: string; serverId: string; diff: string | null; filesTouched: Prisma.InputJsonValue | null },
    actor: { userId: string; orgId: string },
    auditExtra: Record<string, unknown> = {},
  ): Promise<{ ok: true } | { ok: false; httpStatus: number; error: string }> {
    const agentGateway = (fastify as any).agentGateway as AgentGateway | undefined;

    // Connectivity FIRST: flipping status before knowing the agent is
    // reachable strands the change in approved-limbo (nothing watches
    // approved-only changes, and cancel requires pending).
    if (!agentGateway || !agentGateway.isConnected(change.serverId)) {
      return { ok: false, httpStatus: 400, error: 'Agent is not connected' };
    }

    // Approve (or re-affirm the approval when resuming from 'approved').
    await prisma.change.update({
      where: { id: change.id },
      data: {
        status: 'approved',
        approvedByUserId: actor.userId,
        approvedAt: new Date(),
      },
    });

    await prisma.auditLog.create({
      data: {
        orgId: actor.orgId,
        serverId: change.serverId,
        userId: actor.userId,
        action: 'change.approved',
        metadata: { changeId: change.id, filesTouched: change.filesTouched, ...auditExtra },
      },
    });

    // Build the patch from the stored diff and filesTouched metadata
    const touchedFiles = Array.isArray(change.filesTouched)
      ? (change.filesTouched as string[])
      : [];
    const parsed = parseDiffToPatch(String(change.diff ?? ''), touchedFiles);

    // Guard every relayed file path against traversal before it reaches the agent.
    const rejectedPaths: string[] = [];
    const files: Array<{ path: string; newContent: string; expectedSha256?: string }> = [];
    for (const f of parsed) {
      const safe = sanitizeRelativePath(f.path);
      if (safe) {
        files.push({ ...f, path: safe });
      } else {
        rejectedPaths.push(f.path);
      }
    }

    if (rejectedPaths.length > 0) {
      const error = `Unsafe paths rejected: ${rejectedPaths.join(', ')}`;
      await prisma.change.update({
        where: { id: change.id },
        data: { status: 'failed', applyResult: { error } },
      });
      return { ok: false, httpStatus: 400, error: 'Change contains unsafe file paths and was not applied' };
    }

    if (files.length === 0) {
      return { ok: false, httpStatus: 400, error: 'No files to apply in change' };
    }

    try {
      // Checkpoint chain invariant: the agent commits a git checkpoint BEFORE
      // any file write so every apply is restorable via git.rollback. Fail
      // closed — without a checkpoint sha the patch must not be applied.
      const checkpoint = await agentGateway.sendCommand(
        change.serverId,
        'git.checkpoint',
        { changeId: change.id, message: `Checkpoint before applying change ${change.id}` },
        60000
      );
      const checkpointSha =
        checkpoint && typeof checkpoint.sha === 'string' ? checkpoint.sha : null;
      console.log(`[apply] git.checkpoint for change ${change.id}: sha=${checkpointSha ?? '<missing>'}`);
      if (!checkpointSha) {
        throw new Error('Agent did not return a checkpoint sha; refusing to apply');
      }

      const applied = await agentGateway.sendCommand(
        change.serverId,
        'fs.applyPatch',
        {
          changeId: change.id,
          files,
        },
        60000
      );

      if (!applied?.allSucceeded) {
        const writtenPaths = new Set(
          Array.isArray(applied?.appliedFiles)
            ? applied.appliedFiles.filter((file: any) => file?.success).map((file: any) => file.path)
            : []
        );
        if (writtenPaths.size > 0) {
          await agentGateway.sendCommand(
            change.serverId,
            'git.rollback',
            {
              sha: checkpointSha,
              files: files
                .filter((file) => writtenPaths.has(file.path))
                .map((file) => ({
                  path: file.path,
                  sha256: crypto.createHash('sha256').update(file.newContent).digest('hex'),
                })),
            },
            60000
          );
        }
        throw new Error('A file could not be applied. Successful writes were restored to the checkpoint.');
      }

      const restoreFiles = files.map((file) => ({
        path: file.path,
        sha256: crypto.createHash('sha256').update(file.newContent).digest('hex'),
      }));

      await prisma.change.update({
        where: { id: change.id },
        data: {
          status: 'applied',
          appliedAt: new Date(),
          gitCheckpointSha: checkpointSha,
          applyResult: { checkpointSha, restoreFiles },
        },
      });

      await prisma.auditLog.create({
        data: {
          orgId: actor.orgId,
          serverId: change.serverId,
          userId: actor.userId,
          action: 'change.applied',
          metadata: { changeId: change.id, filesApplied: touchedFiles, checkpointSha, ...auditExtra },
        },
      });

      return { ok: true };
    } catch (error: any) {
      const msg = error?.message || String(error);
      await prisma.change.update({
        where: { id: change.id },
        data: {
          status: 'failed',
          applyResult: { error: msg },
        },
      });

      await prisma.auditLog.create({
        data: {
          orgId: actor.orgId,
          serverId: change.serverId,
          userId: actor.userId,
          action: 'change.failed',
          metadata: { changeId: change.id, error: msg, ...auditExtra },
        },
      });

      return { ok: false, httpStatus: 500, error: `Failed to apply change: ${msg}` };
    }
  }

  // Apply a change (triggers agent action)
  fastify.post('/api/changes/:changeId/apply', async (request, reply) => {
    const user = requireAuth(request, reply);
    const params = z.object({
      changeId: z.string(),
    }).parse(request.params);

    const change = await assertChangeAccess(request, reply, params.changeId);
    if (!change) return;

    // Apply is allowed from 'pending' (normal approval) or 'approved'
    // (resume of an interrupted apply). Cancel remains pending-only.
    if (change.status !== 'pending' && change.status !== 'approved') {
      return reply.status(400).send({ error: `Change is ${change.status} and cannot be applied` });
    }

    const result = await applyChangeToAgent(change, { userId: user.userId, orgId: user.orgId });
    if (!result.ok) {
      return reply.status(result.httpStatus).send({ error: result.error });
    }

    return {
      status: 'applied',
      changeId: change.id,
      message: 'Change applied successfully',
    };
  });

  fastify.post('/api/changes/:changeId/rollback', async (request, reply) => {
    const user = requireAuth(request, reply);
    const params = z.object({ changeId: z.string() }).parse(request.params);
    const change = await assertChangeAccess(request, reply, params.changeId);
    if (!change) return;

    if (change.status !== 'applied') {
      return reply.status(400).send({ error: `Change is ${change.status} and cannot be restored` });
    }

    const applyResult = change.applyResult && typeof change.applyResult === 'object'
      ? change.applyResult as { checkpointSha?: unknown; restoreFiles?: unknown }
      : {};
    const checkpointSha = change.gitCheckpointSha ||
      (typeof applyResult.checkpointSha === 'string' ? applyResult.checkpointSha : null);
    const restoreFiles = Array.isArray(applyResult.restoreFiles) ? applyResult.restoreFiles : [];
    if (!checkpointSha || restoreFiles.length === 0) {
      return reply.status(409).send({ error: 'This change has no safe restore data and cannot be restored.' });
    }

    const safeFiles: Array<{ path: string; sha256: string }> = [];
    for (const file of restoreFiles) {
      if (
        !file || typeof file !== 'object' ||
        typeof (file as any).path !== 'string' || typeof (file as any).sha256 !== 'string'
      ) {
        return reply.status(409).send({ error: 'Restore data is incomplete for this change.' });
      }
      const safePath = sanitizeRelativePath((file as any).path);
      if (!safePath) return reply.status(400).send({ error: 'Unsafe path in restore data.' });
      safeFiles.push({ path: safePath, sha256: (file as any).sha256 });
    }

    const agentGateway = (fastify as any).agentGateway as AgentGateway | undefined;
    if (!agentGateway || !agentGateway.isConnected(change.serverId)) {
      return reply.status(400).send({ error: 'Connect the server agent before restoring this change.' });
    }

    const claimed = await prisma.change.updateMany({
      where: { id: change.id, status: 'applied' },
      data: { status: 'rolling_back' },
    });
    if (claimed.count !== 1) {
      return reply.status(409).send({ error: 'This change is already being restored or has changed state.' });
    }

    try {
      const result = await agentGateway.sendCommand(
        change.serverId,
        'git.rollback',
        { sha: checkpointSha, files: safeFiles },
        60000
      );
      if (!result?.success) {
        const message = result?.error || 'The agent did not confirm the restore.';
        if (result?.retryable) {
          await prisma.change.update({
            where: { id: change.id },
            data: { status: 'applied', rollbackResult: { checkpointSha, error: message } },
          });
          return reply.status(409).send({ error: message });
        }
        throw new Error(message);
      }

      const filesRestored = result.rolledBackFiles ?? safeFiles.map((file) => file.path);
      await prisma.change.update({
        where: { id: change.id },
        data: {
          status: 'rolled_back',
          rolledBackAt: new Date(),
          rollbackResult: { checkpointSha, files: filesRestored },
        },
      });
      await prisma.auditLog.create({
        data: {
          orgId: user.orgId,
          serverId: change.serverId,
          userId: user.userId,
          action: 'change.rolled_back',
          metadata: { changeId: change.id, checkpointSha, files: filesRestored },
        },
      });
      return { status: 'rolled_back', changeId: change.id, files: filesRestored };
    } catch (error: any) {
      const message = error?.message || 'Restore failed. Inspect the server files before retrying.';
      await prisma.change.update({
        where: { id: change.id },
        data: { status: 'rollback_failed', rollbackResult: { checkpointSha, error: message } },
      });
      await prisma.auditLog.create({
        data: {
          orgId: user.orgId,
          serverId: change.serverId,
          userId: user.userId,
          action: 'change.rollback_failed',
          metadata: { changeId: change.id, checkpointSha, error: message },
        },
      });
      return reply.status(409).send({ error: message });
    }
  });

  // ============================================
  // Resources (Index)
  // ============================================

  // Get resources for a server
  fastify.get('/api/servers/:serverId/resources', async (request, reply) => {
    requireAuth(request, reply);
    const params = z.object({
      serverId: z.string(),
    }).parse(request.params);

    if (!await assertServerAccess(request, reply, params.serverId)) return;
    const pagination = parsePagination(request.query as Record<string, unknown>);

    const where = { serverId: params.serverId };
    const [resources, total] = await Promise.all([
      prisma.resourceIndex.findMany({
        where,
        orderBy: { resourceName: 'asc' },
        take: pagination.take,
        skip: pagination.skip,
      }),
      prisma.resourceIndex.count({ where }),
    ]);
    setTotalCount(reply, total);

    return resources;
  });

  // Trigger a scan
  fastify.post('/api/servers/:serverId/scan', async (request, reply) => {
    const user = requireAuth(request, reply);
    const params = z.object({
      serverId: z.string(),
    }).parse(request.params);

    const server = await assertServerAccess(request, reply, params.serverId);
    if (!server) return;

    if (server.status !== 'online') {
      return reply.status(400).send({ error: 'Server agent is not online' });
    }

    // Send scan command to agent via gateway
    const agentGateway = (fastify as any).agentGateway as AgentGateway;
    if (!agentGateway.isConnected(params.serverId)) {
      return reply.status(400).send({ error: 'Agent is not connected' });
    }

    try {
      const result = await agentGateway.sendCommand(
        params.serverId,
        'scan.resources',
        {},
        60000
      );

      // Persist scan results to database
      if (result && Array.isArray(result.resources)) {
        for (const resource of result.resources) {
          await prisma.resourceIndex.upsert({
            where: {
              serverId_resourceName: {
                serverId: params.serverId,
                resourceName: resource.name,
              },
            },
            update: {
              relativePath: resource.relativePath,
              manifestPath: resource.manifestPath,
              dependencies: resource.dependencies,
              provides: resource.provides,
              files: resource.files,
              lastScannedAt: new Date(),
            },
            create: {
              serverId: params.serverId,
              resourceName: resource.name,
              relativePath: resource.relativePath,
              manifestPath: resource.manifestPath,
              dependencies: resource.dependencies,
              provides: resource.provides,
              files: resource.files,
            },
          });
        }

        // Update server framework and last scan time
        await prisma.server.update({
          where: { id: params.serverId },
          data: {
            framework: result.framework || 'unknown',
            lastScanAt: new Date(),
          },
        });
      }

      return {
        status: 'scan_completed',
        message: 'Scan completed and resources indexed',
        framework: result.framework,
        resourceCount: result.resources?.length || 0,
      };
    } catch (error: any) {
      return reply.status(500).send({ error: `Scan failed: ${error.message}` });
    }
  });

  // Direct sync of scanned resources from desktop agent
  fastify.post('/api/servers/:serverId/resources/sync', async (request, reply) => {
    requireAuth(request, reply);
    const params = z.object({ serverId: z.string() }).parse(request.params);
    if (!await assertServerAccess(request, reply, params.serverId)) return;
    const body = z.object({
      framework: z.string().optional(),
      resources: z.array(z.object({
        name: z.string(),
        relativePath: z.string(),
        manifestPath: z.string().optional(),
        dependencies: z.array(z.string()).optional(),
        provides: z.array(z.string()).optional(),
        files: z.array(z.string()).optional(),
      })),
    }).parse(request.body);

    for (const resource of body.resources) {
      await prisma.resourceIndex.upsert({
        where: {
          serverId_resourceName: {
            serverId: params.serverId,
            resourceName: resource.name,
          },
        },
        update: {
          relativePath: resource.relativePath,
          manifestPath: resource.manifestPath || '',
          dependencies: resource.dependencies || [],
          provides: resource.provides || [],
          files: resource.files || [],
          lastScannedAt: new Date(),
        },
        create: {
          serverId: params.serverId,
          resourceName: resource.name,
          relativePath: resource.relativePath,
          manifestPath: resource.manifestPath || '',
          dependencies: resource.dependencies || [],
          provides: resource.provides || [],
          files: resource.files || [],
        },
      });
    }

    await prisma.server.update({
      where: { id: params.serverId },
      data: {
        framework: body.framework || 'unknown',
        lastScanAt: new Date(),
        status: 'online',
      },
    });

    return { ok: true, synced: body.resources.length, framework: body.framework };
  });

  // Console tail endpoint
  fastify.get('/api/servers/:serverId/console', async (request, reply) => {
    requireAuth(request, reply);
    const params = z.object({ serverId: z.string() }).parse(request.params);

    const server = await assertServerAccess(request, reply, params.serverId);
    if (!server) return;
    if (server.status !== 'online') return reply.status(400).send({ error: 'Agent not connected' });

    const agentGateway = (fastify as any).agentGateway as AgentGateway;
    if (!agentGateway.isConnected(params.serverId)) {
      return reply.status(400).send({ error: 'Agent is not connected' });
    }

    try {
      const result = await agentGateway.sendCommand(
        params.serverId,
        'fivem.tailConsole',
        { lines: 200 },
        15000
      );
      return result;
    } catch (e) {
      return reply.status(500).send({ error: e instanceof Error ? e.message : 'Failed to get console' });
    }
  });

  // Restart a server (sends command to agent)
  fastify.post('/api/servers/:serverId/restart', async (request, reply) => {
    const user = requireAuth(request, reply);
    const params = z.object({
      serverId: z.string(),
    }).parse(request.params);

    const server = await assertServerAccess(request, reply, params.serverId);
    if (!server) return;

    if (server.status !== 'online') {
      return reply.status(400).send({ error: 'Server agent is not online' });
    }

    const agentGateway = (fastify as any).agentGateway as AgentGateway;
    if (!agentGateway.isConnected(params.serverId)) {
      return reply.status(400).send({ error: 'Agent is not connected' });
    }

    try {
      await agentGateway.sendCommand(
        params.serverId,
        'fivem.restartServer',
        txAdminArgs(server.settings),
        30000
      );
      return { status: 'restart_sent' };
    } catch (error: any) {
      return reply.status(500).send({ error: `Restart failed: ${error.message}` });
    }
  });

  // ============================================
  // Agent Pairing
  // ============================================

  // Claim pairing code (called by agent) — unauthenticated endpoint, so the
  // brute-force surface is throttled per IP.
  fastify.post(
    '/api/pairing/claim',
    {
      config: {
        rateLimit: { max: 5, timeWindow: '1 minute' }, // Reduced from 10 to 5 for better security
      },
    },
    async (request, reply) => {
    const body = z.object({
      pairingCode: z.string().regex(/^[A-Z0-9]{4}-[A-Z0-9]{4}$/),
      agentVersion: z.string(),
      platform: z.enum(['windows', 'linux', 'unknown']),
      rootLabel: z.string(),
    }).parse(request.body);

    const device = await prisma.agentDevice.findFirst({
      where: {
        pairingCode: body.pairingCode.toUpperCase(),
        status: 'pending',
      },
      include: { server: true },
    });

    if (!device) {
      return reply.status(404).send({ error: 'Invalid or already-used pairing code.' });
    }

    if (device.pairingExpiresAt && device.pairingExpiresAt < new Date()) {
      return reply.status(410).send({ error: 'Pairing code expired. Open the server in the dashboard to get a new one.' });
    }

    // Issue a one-time session token; only its sha256 hash is persisted so a
    // DB leak never exposes live agent credentials.
    const sessionToken = crypto.randomBytes(32).toString('base64url');
    const sessionTokenHash = crypto.createHash('sha256').update(sessionToken).digest('hex');

    await prisma.agentDevice.update({
      where: { id: device.id },
      data: {
        status: 'paired',
        agentVersion: body.agentVersion,
        platform: body.platform,
        lastHeartbeatAt: new Date(),
        pairingCode: null,
        pairingExpiresAt: null,
        pairingTokenHash: sessionTokenHash,
      },
    });

    await prisma.server.update({
      where: { id: device.serverId },
      data: {
        status: 'online',
        rootLabel: body.rootLabel || device.server.rootLabel,
      },
    });

    return {
      serverId: device.serverId,
      agentDeviceId: device.id,
      sessionToken,
      wsUrl: process.env.ORCHESTRATOR_WS_URL || 'ws://localhost:3001/ws/agent',
    };
    }
  );

  // Refresh pairing code for an unpaired server
  fastify.post('/api/servers/:serverId/pairing', async (request, reply) => {
    return refreshPairingHandler(request, reply);
  });

  // Alias for the same operation — the dashboard calls this path
  // (servers/[serverId]/page.tsx) and reads code/expiresAt at the top level.
  fastify.post('/api/servers/:serverId/regenerate-pairing', async (request, reply) => {
    return refreshPairingHandler(request, reply, { flatResponse: true });
  });

  // Revoke agent
  fastify.post('/api/servers/:serverId/revoke', async (request, reply) => {
    requireAuth(request, reply);
    const params = z.object({ serverId: z.string() }).parse(request.params);

    if (!await assertServerAccess(request, reply, params.serverId)) return;

    await prisma.agentDevice.updateMany({
      where: { serverId: params.serverId, status: 'paired' },
      data: { status: 'revoked', pairingTokenHash: null },
    });

    await prisma.server.update({
      where: { id: params.serverId },
      data: { status: 'offline' },
    });

    // Kill any live WS connection for this server immediately.
    const gateway = (fastify as any).agentGateway as AgentGateway | undefined;
    gateway?.forceDisconnect(params.serverId);

    return { success: true };
  });

  // ============================================
  // Players
  // ============================================

  fastify.post('/api/servers/:serverId/players/:playerId/ban', async (request, reply) => {
    const user = requireAuth(request, reply);
    const params = z.object({
      serverId: z.string(),
      // Either a DB player id or the FiveM identifier ("steam:123…") — the
      // dashboard may hold either depending on how the list was loaded.
      playerId: z.string(),
    }).parse(request.params);
    const body = z.object({ reason: z.string().optional() }).parse(request.body);

    const server = await assertServerAccess(request, reply, params.serverId);
    if (!server) return;

    // Resolve by DB id first, then fall back to the raw identifier.
    let player = await prisma.player.findFirst({
      where: { id: params.playerId, serverId: params.serverId },
    });
    if (!player) {
      player = await prisma.player.findFirst({
        where: { playerId: params.playerId, serverId: params.serverId },
      });
    }
    if (!player) {
      return reply.status(404).send({ error: 'Player not found. Refresh the players list and try again.' });
    }

    const gateway = (fastify as any).agentGateway as AgentGateway;
    if (!gateway.isConnected(params.serverId)) {
      return reply.status(400).send({ error: 'Agent is not connected' });
    }

    const now = new Date();
    const updated = await prisma.$transaction(async (tx) => {
      // Re-fetch player to ensure we have the latest state
      const currentPlayer = await tx.player.findFirst({
        where: { id: player.id },
      });

      if (!currentPlayer) {
        throw new Error('Player not found');
      }

      if (!currentPlayer.isBanned) {
        try {
          // Surface agent errors honestly — agents always reply now. txAdmin
          // config is relayed from Server.settings; when it's absent the agent
          // replies NOT_IMPLEMENTED naming exactly what is missing.
          await gateway.sendCommand(params.serverId, 'fivem.banPlayer', {
            identifier: currentPlayer.playerId,
            reason: body.reason || 'Banned via NOX',
            ...txAdminArgs(server.settings),
          }, 10000);
        } catch (e: any) {
          const agentMsg = e?.message || (typeof e === 'string' ? e : JSON.stringify(e));
          if (e?.code === 'NOT_IMPLEMENTED') {
            throw new Error('txAdmin not configured for this server — set useTxAdmin/txadminUrl/txadminApiKey in server settings to enable bans');
          }
          throw new Error(`Ban failed on agent: ${agentMsg}`);
        }
      }

      // Update player with ban data
      return tx.player.update({
        where: { id: currentPlayer.id },
        data: { isBanned: true, banReason: body.reason || 'Banned via NOX', bannedAt: now },
      });
    });

    cache.invalidate(`players:${params.serverId}`);

    return { ...updated, bannedAt: now.toISOString() };
  });

  fastify.post('/api/servers/:serverId/players/:playerId/unban', async (request, reply) => {
    requireAuth(request, reply);
    const params = z.object({
      serverId: z.string(),
      playerId: z.string(),
    }).parse(request.params);

    const server = await assertServerAccess(request, reply, params.serverId);
    if (!server) return;

    // Resolve by DB id first, then fall back to the raw identifier.
    let player = await prisma.player.findFirst({
      where: { id: params.playerId, serverId: params.serverId },
    });
    if (!player) {
      player = await prisma.player.findFirst({
        where: { playerId: params.playerId, serverId: params.serverId },
      });
    }
    if (!player) {
      return reply.status(404).send({ error: 'Player not found. Refresh the players list and try again.' });
    }

    const gateway = (fastify as any).agentGateway as AgentGateway;
    if (!gateway.isConnected(params.serverId)) {
      return reply.status(400).send({ error: 'Agent is not connected' });
    }

    const updated = await prisma.$transaction(async (tx) => {
      // Re-fetch player to ensure we have the latest state
      const currentPlayer = await tx.player.findFirst({
        where: { id: player.id },
      });

      if (!currentPlayer) {
        throw new Error('Player not found');
      }

      // Mirror the ban route's guard: don't ask the agent to lift a ban that
      // isn't recorded as active.
      if (currentPlayer.isBanned) {
        try {
          // Surface agent errors honestly — agents always reply now. txAdmin
          // config is relayed from Server.settings.
          await gateway.sendCommand(params.serverId, 'fivem.unbanPlayer', {
            identifier: currentPlayer.playerId,
            ...txAdminArgs(server.settings),
          }, 10000);
        } catch (e: any) {
          if (e?.code === 'NOT_IMPLEMENTED') {
            throw new Error('txAdmin not configured for this server — set useTxAdmin/txadminUrl/txadminApiKey in server settings to enable unbans');
          }
          throw new Error(`Unban failed on agent: ${e?.message || JSON.stringify(e)}`);
        }
      }

      // Update player with unban data
      return tx.player.update({
        where: { id: currentPlayer.id },
        data: { isBanned: false, banReason: null, bannedAt: null },
      });
    });

    cache.invalidate(`players:${params.serverId}`);

    return updated;
  });

  // ============================================
  // Global Changes (all servers)
  // ============================================

  fastify.get('/api/changes', async (request, reply) => {
    const user = requireAuth(request, reply);
    const orgId = user.orgId;
    const query = z.object({
      serverId: z.string().optional(),
      status: z.enum(['pending', 'applied', 'failed', 'rolled_back']).optional(),
      limit: z.string().optional(),
      skip: z.string().optional(),
      offset: z.string().optional(),
    }).parse(request.query);

    // parsePagination clamps take to MAX_PAGE_SIZE and rejects NaN/negatives —
    // the old raw parseInt could be driven arbitrarily high.
    const pagination = parsePagination(query as Record<string, unknown>);

    const where: any = { server: { orgId } };
    if (query.serverId) where.serverId = query.serverId;
    if (query.status) where.status = query.status;

    const [changes, total] = await Promise.all([
      prisma.change.findMany({
        where,
        include: { server: { select: { id: true, name: true } } },
        orderBy: { createdAt: 'desc' },
        take: pagination.take,
        skip: pagination.skip,
      }),
      prisma.change.count({ where }),
    ]);
    setTotalCount(reply, total);

    return changes.map((c: any) => ({
      ...c,
      serverName: c.server?.name,
      serverId: c.serverId,
    }));
  });

  // ============================================
  // Onboarding
  // ============================================

  fastify.get('/api/onboarding/status', async (request, reply) => {
    const user = requireAuth(request, reply);
    const org = await prisma.organization.findUnique({
      where: { id: user.orgId },
      select: { onboardedAt: true, name: true },
    });
    if (!org) return reply.status(404).send({ error: 'Organization not found' });
    return { onboarded: !!org.onboardedAt };
  });

  fastify.post('/api/onboarding/complete', async (request, reply) => {
    const user = requireAuth(request, reply);
    const body = z.object({
      name: z.string().min(1).max(100),
      framework: z.enum(['qbcore', 'esx', 'vRP', 'other']),
      hasServer: z.boolean(),
      goal: z.string().optional(),
    }).parse(request.body);

    await prisma.organization.update({
      where: { id: user.orgId },
      data: {
        name: body.name,
        onboardedAt: new Date(),
      },
    });

    // The onboarding wizard's server name IS the user's first server — create
    // it so the dashboard isn't empty after setup. Auto-pairs a device (with
    // session token) exactly like POST /api/servers, so the desktop app can
    // connect it without any pairing step.
    let createdServerId: string | null = null;
    if (body.hasServer && body.name.trim()) {
      const existing = await prisma.server.findFirst({
        where: { orgId: user.orgId, name: body.name.trim() },
        select: { id: true },
      });
      if (!existing) {
        const framework = ['qbcore', 'esx', 'vRP'].includes(body.framework) ? body.framework : 'unknown';
        const server = await prisma.server.create({
          data: {
            orgId: user.orgId,
            name: body.name.trim(),
            framework,
            status: 'unpaired',
            settings: {},
          },
        });
        createdServerId = server.id;

        const sessionToken = crypto.randomBytes(32).toString('base64url');
        await prisma.agentDevice.create({
          data: {
            serverId: server.id,
            name: 'auto-paired',
            status: 'paired',
            pairingTokenHash: crypto.createHash('sha256').update(sessionToken).digest('hex'),
          },
        });
      }
    }

    await prisma.auditLog.create({
      data: {
        orgId: user.orgId,
        userId: user.userId,
        action: 'onboarding.completed',
        metadata: { framework: body.framework, hasServer: body.hasServer },
      },
    });

    return { ok: true, serverId: createdServerId };
  });

  // ============================================
  // Batch Operations
  // ============================================

  // Batch apply changes — runs the REAL single-change pipeline (connectivity
  // check → approve → git-checkpointed fs.applyPatch → audit) per change.
  // Partial success is allowed: a failure records {id,error} and continues so
  // siblings still land. 'approved' changes resume too (same rule as single).
  fastify.post('/api/changes/batch/apply', async (request, reply) => {
    const user = requireAuth(request, reply);
    const body = z.object({
      changeIds: z.array(z.string()),
      serverId: z.string().optional(),
    }).parse(request.body);

    const where: any = { id: { in: body.changeIds }, server: { orgId: user.orgId } };
    if (body.serverId) where.serverId = body.serverId;

    const changes = await prisma.change.findMany({
      where,
      include: { server: true },
    });

    const applicable = changes.filter(
      (c) => c.status === 'pending' || c.status === 'approved',
    );
    const results = {
      applied: [] as string[],
      failed: [] as Array<{ id: string; error: string }>,
      skipped: [] as Array<{ id: string; reason: string }>,
    };

    for (const change of applicable) {
      try {
        const result = await applyChangeToAgent(change, { userId: user.userId, orgId: user.orgId }, { batchApplied: true });
        if (result.ok) {
          results.applied.push(change.id);
        } else {
          results.failed.push({ id: change.id, error: result.error });
        }
      } catch (e) {
        results.failed.push({ id: change.id, error: (e as Error).message });
      }
    }

    // Changes the caller asked about but that are in a non-applicable state
    // (applied/failed/rolled_back) — reported, not silently dropped.
    for (const change of changes) {
      if (change.status !== 'pending' && change.status !== 'approved') {
        results.skipped.push({ id: change.id, reason: `Change is ${change.status}` });
      }
    }

    return results;
  });

  // Batch cancel changes
  fastify.post('/api/changes/batch/cancel', async (request, reply) => {
    const user = requireAuth(request, reply);
    const body = z.object({
      changeIds: z.array(z.string()),
      serverId: z.string().optional(),
    }).parse(request.body);

    const where: any = { id: { in: body.changeIds }, server: { orgId: user.orgId } };
    if (body.serverId) where.serverId = body.serverId;

    const changes = await prisma.change.findMany({
      where,
      include: { server: true },
    });

    const pendingChanges = changes.filter(c => c.status === 'pending');
    const results = {
      cancelled: [] as string[],
      skipped: [] as Array<{ id: string; reason: string }>,
    };

    for (const change of pendingChanges) {
      try {
        await prisma.change.update({
          where: { id: change.id },
          data: {
            status: 'rolled_back',
            rolledBackAt: new Date(),
          },
        });
        results.cancelled.push(change.id);

        await prisma.auditLog.create({
          data: {
            orgId: user.orgId,
            serverId: change.serverId,
            userId: user.userId,
            action: 'change.rolled_back',
            metadata: { changeId: change.id, filesTouched: change.filesTouched, batchCancelled: true },
          },
        });
      } catch (e) {
        results.skipped.push({ id: change.id, reason: (e as Error).message });
      }
    }

    return results;
  });

  // ============================================
  // Billing / Org
  // ============================================

  fastify.get('/api/org', async (request, reply) => {
    const user = requireAuth(request, reply);
    const orgId = user.orgId;
    const org = await prisma.organization.findUnique({
      where: { id: orgId },
    });

    const monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
    const actionCount = await prisma.change.count({
      where: { server: { orgId }, createdAt: { gte: monthStart } },
    });

    if (!org) {
      return {
        id: orgId,
        name: 'Development',
        planTier: 'starter',
        monthlyActionLimit: 500,
        monthlyActionCount: actionCount,
        monthlyCostCap: 20,
        createdAt: new Date(),
      };
    }

    return {
      id: org.id,
      name: org.name,
      planTier: org.plan_tier,
      monthlyActionLimit: org.monthly_action_limit,
      monthlyActionCount: actionCount,
      monthlyCostCap: org.monthly_cost_cap_usd != null ? Number(org.monthly_cost_cap_usd) : 20,
      createdAt: org.created_at,
    };
  });
  // Delete a server
  fastify.delete('/api/servers/:serverId', async (request, reply) => {
    requireAuth(request, reply);
    const params = z.object({ serverId: z.string() }).parse(request.params);
    const body = z.object({ confirmName: z.string() }).parse(request.body);

    const server = await assertServerAccess(request, reply, params.serverId);
    if (!server) return;

    if (server.name !== body.confirmName) {
      return reply.status(400).send({ error: 'Server name does not match. Please enter the exact server name to confirm deletion.' });
    }

    // Drop any live agent connection before cascading the delete.
    const gateway = (fastify as any).agentGateway as AgentGateway | undefined;
    gateway?.forceDisconnect(params.serverId);

    await prisma.server.delete({ where: { id: params.serverId } });
    return { ok: true };
  });

  // ============================================
  // Pairing helpers
  // ============================================

  /**
   * Shared implementation for POST /api/servers/:serverId/pairing and its
   * /regenerate-pairing alias. flatResponse=true returns { code, expiresAt }
   * at the top level (what the dashboard's regenerate handler expects);
   * the default wraps them as { pairing: { code, expiresAt } }.
   */
  async function refreshPairingHandler(
    request: FastifyRequest,
    reply: FastifyReply,
    opts: { flatResponse?: boolean } = {},
  ) {
    requireAuth(request, reply);
    const params = z.object({ serverId: z.string() }).parse(request.params);

    if (!await assertServerAccess(request, reply, params.serverId)) return;

    const server = await prisma.server.findUnique({
      where: { id: params.serverId },
      include: {
        agentDevices: { orderBy: { createdAt: 'desc' } },
      },
    });
    if (!server) return reply.status(404).send({ error: 'Not found' });

    // A stale 'paired' device row is NOT a live pairing — only block when the
    // agent is actually dialed into the gateway right now. Otherwise the row
    // predates tokens/revocation and re-pairing must be allowed.
    const gateway = (fastify as any).agentGateway as AgentGateway | undefined;
    if (gateway?.isConnected(params.serverId)) {
      return reply.status(400).send({ error: 'Server is already paired and connected — revoke the agent first if you want to re-pair.' });
    }

    const pending = server.agentDevices.find((d: any) => d.status === 'pending');
    const pairing = await issuePairing(server.id, pending?.id);
    return opts.flatResponse ? pairing : { pairing };
  }

  async function issuePairing(serverId: string, agentDeviceId?: string) {
    const code = generatePairingCode();
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

    if (agentDeviceId) {
      // NOTE: pairingTokenHash is intentionally NOT reset here. Re-pairing a
      // device must not silently invalidate a live session token without the
      // explicit revoke endpoint (which also force-disconnects).
      await prisma.agentDevice.update({
        where: { id: agentDeviceId },
        data: {
          status: 'pending',
          pairingCode: code,
          pairingExpiresAt: expiresAt,
          updatedAt: new Date(),
        },
      });
    } else {
      const device = await prisma.agentDevice.create({
        data: {
          serverId,
          status: 'pending',
          pairingCode: code,
          pairingExpiresAt: expiresAt,
          platform: 'unknown',
        },
      });
      return { code, expiresAt, agentDeviceId: device.id };
    }

    return { code, expiresAt };
  }
}

// Helper functions
function generatePairingCode(): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  // crypto.randomInt is unbiased over [0, n) and safe for security-sensitive
  // codes; Math.random() is neither. Format unchanged (36^8 space, XXXX-XXXX).
  const part = () => Array.from({ length: 4 }, () =>
    chars[crypto.randomInt(chars.length)]
  ).join('');
  return `${part()}-${part()}`;
}

/** Pagination bounds shared by every list endpoint. */
const DEFAULT_PAGE_SIZE = 50;
const MAX_PAGE_SIZE = 200;

/**
 * Parse `?limit=`/`?offset=` (also accepts `page`-style `skip`) into Prisma
 * { skip, take }. Invalid, negative, or non-numeric input falls back to
 * defaults instead of NaN; take is clamped to MAX_PAGE_SIZE so a client can
 * never pull an unbounded result set. Callers may raise the no-param default
 * via opts.defaultTake (still capped at MAX_PAGE_SIZE).
 */
export function parsePagination(
  query: Record<string, unknown>,
  opts: { defaultTake?: number } = {},
): { skip: number; take: number } {
  const num = (raw: unknown, fallback: number): number => {
    const n = typeof raw === 'string' ? parseInt(raw, 10) : Number(raw);
    return Number.isFinite(n) ? n : fallback;
  };

  const takeRaw = num(query.limit ?? query.take, opts.defaultTake ?? DEFAULT_PAGE_SIZE);
  const take = Math.min(Math.max(1, takeRaw), MAX_PAGE_SIZE);

  const skip = Math.max(0, Math.trunc(num(query.skip ?? query.offset, 0)));
  return { skip, take };
}

/**
 * Set X-Total-Count on a reply when a total count is available. Header-only —
 * response bodies keep their existing array shape for backward compatibility.
 */
export function setTotalCount(reply: FastifyReply, total: number | null): void {
  if (total !== null && Number.isFinite(total)) {
    reply.header('X-Total-Count', total);
  }
}

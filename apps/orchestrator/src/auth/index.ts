import { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { verifyToken as clerkVerifyToken } from '@clerk/backend';
import * as crypto from 'crypto';
import fp from 'fastify-plugin';
import { prisma } from '@fivem-ai/db';
import { resolveUser } from './provisioning';
import { isUsableClerkSecret, verifySessionWithJwks } from './clerkJwt';

export interface AuthUser {
  /** Stable Clerk user id from the verified token's `sub` claim. */
  userId: string;
  /** Tenant organization id — always resolved from provisioning, NEVER from JWT claims. */
  orgId: string;
  email: string;
  role: string;
  /** Internal AppUser row id (may be '' during transitional anonymous mode). */
  appId: string;
}

declare module 'fastify' {
  interface FastifyRequest {
    authUser?: AuthUser | null;
  }
}

/**
 * Transitional legacy identity used while AUTH_ALLOW_ANON=true and a request
 * arrives with NO Authorization header at all. Requests carrying an invalid or
 * expired token are ALWAYS rejected regardless of this flag.
 */
const ANONYMOUS_USER: AuthUser = {
  userId: 'anonymous',
  orgId: 'dev-org',
  email: '',
  role: 'anonymous',
  appId: '',
};

/**
 * Public routes, exact-match on `${method} ${pathname}`. Anything not listed
 * here requires authentication (deny by default).
 */
const PUBLIC_ROUTES = new Set([
  'GET /health',
  'POST /api/pairing/claim',
  // WS upgrade endpoints: agent handshake authenticates at agent.hello,
  // browser status socket is read-only broadcast.
  'GET /ws/agent',
  'GET /ws/status',
  // Public resource catalog browsing.
  'GET /api/resources/catalog',
  'POST /api/prompt/generate',
]);

// GET /api/resources/catalog/:slug
const CATALOG_SLUG_PATTERN = /^\/api\/resources\/catalog\/[^/]+$/;
// GET /api/prompt/jobs/:id (checked per-job in promptRoutes via userId or guest fingerprint)
const PROMPT_JOB_PATTERN = /^\/api\/prompt\/jobs\/[^/]+$/;

function isPublicPath(method: string, pathname: string): boolean {
  if (PUBLIC_ROUTES.has(`${method} ${pathname}`)) return true;
  if (method === 'GET' && CATALOG_SLUG_PATTERN.test(pathname)) return true;
  if (method === 'GET' && PROMPT_JOB_PATTERN.test(pathname)) return true;
  return false;
}

/**
 * Transitional flag: defaults to TRUE so existing deploys keep working.
 * Flipping it to false is an ops action, not a code change.
 */
export function authAllowAnon(): boolean {
  const raw = process.env.AUTH_ALLOW_ANON;
  if (raw === undefined || raw === '') {
    // Safe default: only allow anon in non-production (opt-in for dev).
    return process.env.NODE_ENV !== 'production';
  }
  return raw === 'true' || raw === '1';
}

/**
 * Verify a bearer token through Clerk + provisioning. Exported for endpoints
 * that authenticate outside the preHandler hook (e.g. WS upgrades).
 */
export async function verifyBearerToken(token: string): Promise<AuthUser | null> {
  return verifyTokenOrApiKey(token);
}

async function verifyDesktopApiKey(token: string): Promise<AuthUser | null> {
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  try {
    const row = await prisma.apiKey.findFirst({
      where: { tokenHash, revokedAt: null },
      include: { user: true },
    });
    if (!row?.user) return null;
    void prisma.apiKey
      .update({ where: { id: row.id }, data: { lastUsedAt: new Date() } })
      .catch(() => {});
    return resolveUser(row.user.clerkUserId, row.user.email);
  } catch (err) {
    console.error('[auth] Desktop API key lookup failed:', (err as Error)?.message || err);
    return null;
  }
}

async function verifyTokenOrApiKey(token: string): Promise<AuthUser | null> {
  if (token.startsWith('nox_live_')) {
    return verifyDesktopApiKey(token);
  }
  return verifyClerkToken(token);
}

async function verifyClerkToken(token: string): Promise<AuthUser | null> {
  const secretKey = process.env.CLERK_SECRET_KEY;
  let session: { sub: string; email: string | null } | null = null;

  if (isUsableClerkSecret(secretKey)) {
    try {
      const payload = await clerkVerifyToken(token, { secretKey });
      if (payload?.sub) {
        // Defensive claim mapping: template/email claims may be absent.
        const claims = payload as unknown as Record<string, unknown>;
        session = {
          sub: payload.sub,
          email: typeof claims.email === 'string' ? claims.email : null,
        };
      }
    } catch {
      // The site's active Clerk instance can differ from this secret during key
      // rotation. The configured instance JWKS below remains authoritative.
    }
  }

  if (!session) {
    try {
      session = await verifySessionWithJwks(token);
    } catch (error) {
      console.error(
        '[auth] Clerk JWKS verification failed:',
        (error as Error)?.message || error,
      );
      return null;
    }
  }

  if (!session) return null;

  // Keep DB provisioning outside the token-validation catch path. Database
  // failures must surface as service errors, never as an invalid-token 401.
  return resolveUser(session.sub, session.email);
}

async function authHook(request: FastifyRequest, reply: FastifyReply) {
  let pathname = request.url.split('?')[0] || '/';
  try {
    pathname = new URL(request.url, 'http://internal').pathname;
  } catch {
    // fall back to the naive split above
  }
  if (isPublicPath(request.method.toUpperCase(), pathname)) {
    return;
  }

  const authHeader = request.headers.authorization;
  if (!authHeader) {
    // Transitional: unauthenticated calls continue to work under the shared
    // dev-org identity until ops flips AUTH_ALLOW_ANON=false.
    if (authAllowAnon()) {
      request.authUser = ANONYMOUS_USER;
      return;
    }
    return reply.status(401).send({ error: 'Missing Authorization header' });
  }

  if (!authHeader.startsWith('Bearer ')) {
    return reply.status(401).send({ error: 'Invalid Authorization header format' });
  }

  const user = await verifyTokenOrApiKey(authHeader.slice(7).trim());
  if (!user) {
    return reply.status(401).send({ error: 'Invalid or expired token' });
  }

  request.authUser = user;
}

const authPluginImpl = async function authPlugin(fastify: FastifyInstance) {
  fastify.decorateRequest('authUser', null);
  fastify.addHook('preHandler', authHook);
};

// fastify-plugin breaks encapsulation so the hook applies to every route
// registered anywhere in the orchestrator, regardless of registration order.
export const authPlugin = fp(authPluginImpl, { name: 'auth' });
export default authPlugin;

export function requireAuth(request: FastifyRequest, _reply?: FastifyReply): AuthUser {
  const user = request.authUser;
  if (!user) {
    const err = new Error('Authentication required') as Error & { statusCode?: number };
    err.statusCode = 401;
    throw err;
  }
  return user;
}

export { resolveUser, clearUserCache } from './provisioning';

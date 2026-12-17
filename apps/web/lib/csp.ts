export interface BuildCspOptions {
  isDev?: boolean;
  orchestratorUrl?: string;
}

const CLERK_SCRIPT_HOSTS = [
  'https://clerk.noxes.dev',
  'https://*.clerk.dev',
  'https://challenges.cloudflare.com',
  'https://*.protect.clerk.com',
  'https://accounts.clerk.com',
  'https://*.clerk.accounts.dev',
];

const CLERK_CONNECT_HOSTS = [
  'https://clerk.noxes.dev',
  'https://*.clerk.dev',
  'https://api.clerk.dev',
  'https://*.protect.clerk.com:*',
  'https://clerk-telemetry.com',
  'https://*.clerk-telemetry.com',
  'https://challenges.cloudflare.com',
];

/**
 * Builds a per-request Content-Security-Policy header using a cryptographic script nonce.
 * Plaintext remote origins are omitted; only same-origin proxy paths or HTTPS/WSS origins are permitted.
 */
export function buildCspHeader(nonce: string, options: BuildCspOptions = {}): string {
  const { isDev = false, orchestratorUrl } = options;

  const scriptSrc = [
    "'self'",
    `'nonce-${nonce}'`,
    "'strict-dynamic'",
    ...CLERK_SCRIPT_HOSTS,
    ...(isDev ? ["'unsafe-eval'"] : []),
  ];

  const connectSrc = ["'self'", ...CLERK_CONNECT_HOSTS];

  if (orchestratorUrl && orchestratorUrl.startsWith('https://')) {
    try {
      const parsed = new URL(orchestratorUrl);
      connectSrc.push(parsed.origin, `wss://${parsed.host}`);
    } catch {
      // Ignore malformed orchestrator URL
    }
  }

  if (isDev) {
    connectSrc.push(
      'http://localhost:3001',
      'ws://localhost:3001',
      'http://127.0.0.1:3001',
      'ws://127.0.0.1:3001',
    );
  }

  const directives = [
    "default-src 'self'",
    `script-src ${scriptSrc.join(' ')}`,
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "img-src 'self' data: https: blob:",
    `connect-src ${connectSrc.join(' ')}`,
    "font-src 'self' data: https://fonts.gstatic.com",
    "worker-src 'self' blob:",
    `frame-src 'self' ${CLERK_SCRIPT_HOSTS.join(' ')}`,
    "form-action 'self' https://clerk.noxes.dev https://*.clerk.dev",
    "object-src 'none'",
    "base-uri 'self'",
    "frame-ancestors 'none'",
    ...(!isDev ? ['upgrade-insecure-requests'] : []),
  ];

  return directives.join('; ');
}

/** Generates a base64-encoded cryptographic nonce safe for HTML attributes and CSP headers. */
export function generateNonce(): string {
  return btoa(crypto.randomUUID());
}

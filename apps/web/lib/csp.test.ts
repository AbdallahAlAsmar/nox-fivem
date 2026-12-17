import { describe, expect, it } from 'vitest';
import { buildCspHeader, generateNonce } from './csp';

describe('buildCspHeader', () => {
  it('uses nonce-based script-src without unsafe-inline or plaintext IP origins in production', () => {
    const nonce = 'test-nonce-123';
    const csp = buildCspHeader(nonce, { isDev: false });

    const directives = Object.fromEntries(
      csp.split('; ').map((entry) => {
        const [name, ...rest] = entry.split(' ');
        return [name, rest.join(' ')];
      }),
    );

    expect(directives['script-src']).toContain("'nonce-test-nonce-123'");
    expect(directives['script-src']).toContain("'strict-dynamic'");
    expect(directives['script-src']).not.toContain("'unsafe-inline'");
    expect(directives['script-src']).not.toContain("'unsafe-eval'");

    expect(directives['connect-src']).not.toContain('89.168.96.147');
    expect(directives['connect-src']).not.toContain('http://');
    expect(directives['connect-src']).not.toContain('ws://');
    expect(directives['object-src']).toBe("'none'");
    expect(directives['frame-ancestors']).toBe("'none'");
    expect(csp).toContain('upgrade-insecure-requests');
  });

  it('adds https and wss origins when NEXT_PUBLIC_ORCHESTRATOR_URL is an https URL', () => {
    const csp = buildCspHeader('nonce-abc', {
      isDev: false,
      orchestratorUrl: 'https://orch.noxes.dev/v1',
    });

    expect(csp).toContain('https://orch.noxes.dev');
    expect(csp).toContain('wss://orch.noxes.dev');
  });

  it('generates distinct nonces without HTML escape characters', () => {
    const a = generateNonce();
    const b = generateNonce();

    expect(a).not.toBe(b);
    expect(a).not.toMatch(/[<>&]/);
  });
});

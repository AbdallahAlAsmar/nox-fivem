'use client';

const VISITOR_KEY = 'noxes_visitor_id';
const SESSION_KEY = 'noxes_session_id';

export type AnalyticsProperties = Record<string, string | number | boolean | null | undefined>;

function safeRandomId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function getVisitorId(): string {
  if (typeof window === 'undefined') return 'server';
  try {
    let id = window.localStorage.getItem(VISITOR_KEY);
    if (!id) {
      id = safeRandomId();
      window.localStorage.setItem(VISITOR_KEY, id);
    }
    return id;
  } catch {
    return 'anon';
  }
}

export function getSessionId(): string {
  if (typeof window === 'undefined') return 'server';
  try {
    let id = window.sessionStorage.getItem(SESSION_KEY);
    if (!id) {
      id = safeRandomId();
      window.sessionStorage.setItem(SESSION_KEY, id);
    }
    return id;
  } catch {
    return 'session';
  }
}

function getExternalReferrer(): string | undefined {
  if (typeof document === 'undefined' || !document.referrer) return undefined;
  try {
    const refUrl = new URL(document.referrer);
    if (refUrl.host === window.location.host) return undefined;
    return refUrl.host;
  } catch {
    return undefined;
  }
}

function sendPayload(payload: Record<string, unknown>) {
  if (typeof window === 'undefined') return;
  const body = JSON.stringify(payload);
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
      const blob = new Blob([body], { type: 'application/json' });
      const sent = navigator.sendBeacon('/api/analytics/track', blob);
      if (sent) return;
    }
  } catch {
    // Fall back to keepalive fetch below.
  }

  void fetch('/api/analytics/track', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body,
    keepalive: true,
  }).catch(() => {
    // Analytics must never interrupt user flows.
  });
}

export function trackEvent(
  event: string,
  properties?: AnalyticsProperties,
  options?: { path?: string; fromPath?: string }
) {
  if (typeof window === 'undefined') return;
  const path = options?.path ?? window.location.pathname;
  sendPayload({
    event,
    path,
    fromPath: options?.fromPath,
    visitorId: getVisitorId(),
    sessionId: getSessionId(),
    properties: properties ?? {},
  });
}

export function trackPageview(path: string, fromPath?: string) {
  if (typeof window === 'undefined') return;
  sendPayload({
    event: 'pageview',
    path,
    fromPath,
    referrer: fromPath ? undefined : getExternalReferrer(),
    visitorId: getVisitorId(),
    sessionId: getSessionId(),
    properties: {
      viewport: `${window.innerWidth}x${window.innerHeight}`,
    },
  });
}

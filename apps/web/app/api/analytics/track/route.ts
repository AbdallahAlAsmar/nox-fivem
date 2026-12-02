import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import { prisma, Prisma } from '@fivem-ai/db';

export const runtime = 'nodejs';

type IncomingEvent = {
  event?: unknown;
  path?: unknown;
  fromPath?: unknown;
  referrer?: unknown;
  visitorId?: unknown;
  sessionId?: unknown;
  properties?: unknown;
};

const MAX_BATCH = 20;
const BOT_UA_RE = /bot|crawler|spider|crawling|headlesschrome|lighthouse|pingdom|uptime/i;

function clampStr(value: unknown, max: number): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  return trimmed.slice(0, max);
}

function sanitizeProperties(value: unknown): Prisma.InputJsonValue {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const entries = Object.entries(value as Record<string, unknown>).slice(0, 20);
  const out: Record<string, string | number | boolean | null> = {};
  for (const [key, val] of entries) {
    const safeKey = key.slice(0, 64);
    if (typeof val === 'string') out[safeKey] = val.slice(0, 300);
    else if (typeof val === 'number' && Number.isFinite(val)) out[safeKey] = val;
    else if (typeof val === 'boolean' || val === null) out[safeKey] = val;
  }
  return out;
}

export async function POST(request: NextRequest) {
  try {
    const userAgent = request.headers.get('user-agent') || '';
    if (BOT_UA_RE.test(userAgent)) {
      return NextResponse.json({ ok: true, skipped: 'bot' });
    }

    const rawBody = await request.text();
    if (!rawBody || rawBody.length > 32_768) {
      return NextResponse.json({ error: 'Invalid payload size' }, { status: 400 });
    }

    let parsed: IncomingEvent | { events?: IncomingEvent[] };
    try {
      parsed = JSON.parse(rawBody) as IncomingEvent | { events?: IncomingEvent[] };
    } catch {
      return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 });
    }
    const rawEvents = Array.isArray((parsed as { events?: IncomingEvent[] }).events)
      ? (parsed as { events: IncomingEvent[] }).events.slice(0, MAX_BATCH)
      : [parsed as IncomingEvent];

    let userId: string | null = null;
    try {
      const session = await auth();
      userId = session.userId ?? null;
    } catch {
      userId = null;
    }

    const rows = rawEvents
      .map((item) => {
        const event = clampStr(item.event, 80);
        const path = clampStr(item.path, 300);
        const visitorId = clampStr(item.visitorId, 80);
        const sessionId = clampStr(item.sessionId, 80);
        if (!event || !path || !visitorId || !sessionId) return null;
        return {
          event,
          path,
          fromPath: clampStr(item.fromPath, 300),
          referrer: clampStr(item.referrer, 300),
          visitorId,
          sessionId,
          userId,
          isSignedIn: Boolean(userId),
          properties: sanitizeProperties(item.properties),
          userAgent: userAgent ? userAgent.slice(0, 300) : null,
        };
      })
      .filter((row): row is NonNullable<typeof row> => row !== null);

    if (rows.length === 0) {
      return NextResponse.json({ error: 'No valid events' }, { status: 400 });
    }

    await prisma.analyticsEvent.createMany({ data: rows });
    return NextResponse.json({ ok: true, count: rows.length });
  } catch (error) {
    console.error('Analytics track error:', error);
    return NextResponse.json({ ok: false, error: 'Failed to record analytics' }, { status: 500 });
  }
}

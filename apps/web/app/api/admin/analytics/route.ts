import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import { prisma } from '@fivem-ai/db';
import { isAdminUser } from '@/lib/admin';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type RangeKey = '24h' | '7d' | '30d' | 'all';

function getSinceDate(range: RangeKey): Date | null {
  const now = Date.now();
  if (range === '24h') return new Date(now - 24 * 60 * 60 * 1000);
  if (range === '7d') return new Date(now - 7 * 24 * 60 * 60 * 1000);
  if (range === '30d') return new Date(now - 30 * 24 * 60 * 60 * 1000);
  return null;
}

export async function GET(request: NextRequest) {
  try {
    const { userId } = await auth();
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const admin = await isAdminUser(userId);
    if (!admin) {
      return NextResponse.json({ error: 'Forbidden: Admin only' }, { status: 403 });
    }

    const rangeParam = (request.nextUrl.searchParams.get('range') || '7d') as RangeKey;
    const range: RangeKey = ['24h', '7d', '30d', 'all'].includes(rangeParam) ? rangeParam : '7d';
    const since = getSinceDate(range);
    const createdAtFilter = since ? { gte: since } : undefined;
    const eventWhere = createdAtFilter ? { createdAt: createdAtFilter } : {};

    const [events, feedback, totalFeedbackCount] = await Promise.all([
      prisma.analyticsEvent.findMany({
        where: eventWhere,
        orderBy: { createdAt: 'desc' },
        take: 10000,
        select: {
          id: true,
          event: true,
          path: true,
          fromPath: true,
          referrer: true,
          visitorId: true,
          sessionId: true,
          userId: true,
          isSignedIn: true,
          properties: true,
          createdAt: true,
        },
      }),
      prisma.userFeedback.findMany({
        where: eventWhere,
        orderBy: { createdAt: 'desc' },
        take: 100,
      }),
      prisma.userFeedback.count({ where: eventWhere }),
    ]);

    const uniqueVisitors = new Set<string>();
    const uniqueSessions = new Set<string>();
    const uniqueSignedInUsers = new Set<string>();

    const promptVisitors = new Set<string>();
    const promptSignedInVisitors = new Set<string>();
    const promptGuestVisitors = new Set<string>();
    const promptSubmitters = new Set<string>();

    let totalPageviews = 0;
    let promptsSubmitted = 0;
    let promptsGenerated = 0;
    let promptErrors = 0;
    let suggestionClicks = 0;
    let customSubmits = 0;
    let promptCopies = 0;
    let filesGenerated = 0;
    let zipDownloads = 0;
    let signInClicks = 0;
    let historyOpens = 0;
    let newPromptClicks = 0;

    const pageMap = new Map<string, { views: number; visitors: Set<string> }>();
    const flowMap = new Map<string, number>();
    const actionMap = new Map<string, number>();
    const referrerMap = new Map<string, number>();
    const dailyMap = new Map<string, { pageviews: number; promptSubmits: number; visitors: Set<string> }>();

    for (const ev of events) {
      uniqueVisitors.add(ev.visitorId);
      uniqueSessions.add(ev.sessionId);
      if (ev.userId) uniqueSignedInUsers.add(ev.userId);

      const day = ev.createdAt.toISOString().slice(0, 10);
      if (!dailyMap.has(day)) {
        dailyMap.set(day, { pageviews: 0, promptSubmits: 0, visitors: new Set<string>() });
      }
      const daily = dailyMap.get(day)!;
      daily.visitors.add(ev.visitorId);

      const props = (ev.properties && typeof ev.properties === 'object' && !Array.isArray(ev.properties))
        ? (ev.properties as Record<string, unknown>)
        : {};

      if (ev.event === 'pageview') {
        totalPageviews += 1;
        daily.pageviews += 1;

        if (!pageMap.has(ev.path)) {
          pageMap.set(ev.path, { views: 0, visitors: new Set<string>() });
        }
        const pageEntry = pageMap.get(ev.path)!;
        pageEntry.views += 1;
        pageEntry.visitors.add(ev.visitorId);

        if (ev.fromPath && ev.fromPath !== ev.path) {
          const flowKey = `${ev.fromPath} → ${ev.path}`;
          flowMap.set(flowKey, (flowMap.get(flowKey) ?? 0) + 1);
        }

        if (ev.referrer) {
          referrerMap.set(ev.referrer, (referrerMap.get(ev.referrer) ?? 0) + 1);
        }

        if (ev.path === '/prompt' || ev.path.startsWith('/prompt?')) {
          promptVisitors.add(ev.visitorId);
          if (ev.isSignedIn) promptSignedInVisitors.add(ev.visitorId);
          else promptGuestVisitors.add(ev.visitorId);
        }
      } else {
        const label = typeof props.label === 'string' && props.label ? ` (${props.label})` : '';
        const actionKey = `${ev.event}${label}`;
        actionMap.set(actionKey, (actionMap.get(actionKey) ?? 0) + 1);
      }

      if (ev.event === 'prompt_studio.visit') {
        promptVisitors.add(ev.visitorId);
        if (ev.isSignedIn) promptSignedInVisitors.add(ev.visitorId);
        else promptGuestVisitors.add(ev.visitorId);
      } else if (ev.event === 'prompt_studio.submit') {
        promptsSubmitted += 1;
        daily.promptSubmits += 1;
        promptSubmitters.add(ev.visitorId);
        if (props.source === 'suggestion') suggestionClicks += 1;
        else customSubmits += 1;
      } else if (ev.event === 'prompt_studio.generated') {
        promptsGenerated += 1;
      } else if (ev.event === 'prompt_studio.error') {
        promptErrors += 1;
      } else if (ev.event === 'prompt_studio.copy') {
        promptCopies += 1;
      } else if (ev.event === 'prompt_studio.generate_files') {
        filesGenerated += 1;
      } else if (ev.event === 'prompt_studio.download_zip') {
        zipDownloads += 1;
      } else if (ev.event === 'prompt_studio.sign_in_click') {
        signInClicks += 1;
      } else if (ev.event === 'prompt_studio.open_conversation') {
        historyOpens += 1;
      } else if (ev.event === 'prompt_studio.new_prompt') {
        newPromptClicks += 1;
      }
    }

    const topPages = Array.from(pageMap.entries())
      .map(([path, data]) => ({ path, views: data.views, uniqueVisitors: data.visitors.size }))
      .sort((a, b) => b.views - a.views)
      .slice(0, 20);

    const topFlows = Array.from(flowMap.entries())
      .map(([flow, count]) => ({ flow, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 20);

    const topActions = Array.from(actionMap.entries())
      .map(([action, count]) => ({ action, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 25);

    const topReferrers = Array.from(referrerMap.entries())
      .map(([referrer, count]) => ({ referrer, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 15);

    const dailyTrend = Array.from(dailyMap.entries())
      .map(([date, data]) => ({
        date,
        pageviews: data.pageviews,
        promptSubmits: data.promptSubmits,
        uniqueVisitors: data.visitors.size,
      }))
      .sort((a, b) => a.date.localeCompare(b.date));

    const recentEvents = events.slice(0, 40).map((ev) => ({
      id: ev.id,
      event: ev.event,
      path: ev.path,
      fromPath: ev.fromPath,
      isSignedIn: ev.isSignedIn,
      properties: ev.properties,
      createdAt: ev.createdAt,
    }));

    return NextResponse.json({
      range,
      overview: {
        totalPageviews,
        uniqueVisitors: uniqueVisitors.size,
        uniqueSessions: uniqueSessions.size,
        signedInUsers: uniqueSignedInUsers.size,
        totalFeedback: totalFeedbackCount,
      },
      promptStudio: {
        visitors: promptVisitors.size,
        signedInVisitors: promptSignedInVisitors.size,
        guestVisitors: promptGuestVisitors.size,
        activeSubmitters: promptSubmitters.size,
        promptsSubmitted,
        promptsGenerated,
        promptErrors,
        suggestionClicks,
        customSubmits,
        promptCopies,
        filesGenerated,
        zipDownloads,
        signInClicks,
        historyOpens,
        newPromptClicks,
      },
      topPages,
      topFlows,
      topActions,
      topReferrers,
      dailyTrend,
      feedback,
      recentEvents,
    });
  } catch (error) {
    console.error('Failed to fetch admin analytics:', error);
    const code = (error as { code?: string })?.code;
    const message = error instanceof Error ? error.message : 'Unknown error';
    if (code === 'P2021') {
      return NextResponse.json(
        { error: 'Analytics tables do not exist in this database yet. Run the SQL in Supabase or prisma db push.' },
        { status: 500 }
      );
    }
    if (code === 'P1001' || message.includes("Can't reach database server")) {
      return NextResponse.json(
        { error: 'Cannot reach the PostgreSQL database configured in DATABASE_URL.' },
        { status: 500 }
      );
    }
    return NextResponse.json({ error: `Failed to load analytics: ${message}` }, { status: 500 });
  }
}

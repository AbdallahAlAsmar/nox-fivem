'use client';

import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '@clerk/nextjs';
import { BarChart3, RefreshCw, Sparkles, Users, Eye, MessageSquare, ArrowRight, MousePointerClick, Globe, Star, ShieldAlert } from 'lucide-react';

type RangeKey = '24h' | '7d' | '30d' | 'all';

type AnalyticsResponse = {
  range: RangeKey;
  overview: {
    totalPageviews: number;
    uniqueVisitors: number;
    uniqueSessions: number;
    signedInUsers: number;
    totalFeedback: number;
  };
  promptStudio: {
    visitors: number;
    signedInVisitors: number;
    guestVisitors: number;
    activeSubmitters: number;
    promptsSubmitted: number;
    promptsGenerated: number;
    promptErrors: number;
    suggestionClicks: number;
    customSubmits: number;
    promptCopies: number;
    filesGenerated: number;
    zipDownloads: number;
    signInClicks: number;
    historyOpens: number;
    newPromptClicks: number;
  };
  topPages: { path: string; views: number; uniqueVisitors: number }[];
  topFlows: { flow: string; count: number }[];
  topActions: { action: string; count: number }[];
  topReferrers: { referrer: string; count: number }[];
  dailyTrend: { date: string; pageviews: number; promptSubmits: number; uniqueVisitors: number }[];
  feedback: {
    id: string;
    category: string;
    rating: number | null;
    message: string;
    path: string;
    userId: string | null;
    createdAt: string;
  }[];
  recentEvents: {
    id: string;
    event: string;
    path: string;
    fromPath: string | null;
    isSignedIn: boolean;
    properties: Record<string, unknown>;
    createdAt: string;
  }[];
};

const RANGES: { key: RangeKey; label: string }[] = [
  { key: '24h', label: '24h' },
  { key: '7d', label: '7 days' },
  { key: '30d', label: '30 days' },
  { key: 'all', label: 'All time' },
];

export default function AdminAnalyticsPage() {
  const { isLoaded, isSignedIn } = useAuth();
  const [range, setRange] = useState<RangeKey>('7d');
  const [data, setData] = useState<AnalyticsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadAnalytics = useCallback(async (selectedRange: RangeKey) => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`/api/admin/analytics?range=${selectedRange}`, { cache: 'no-store' });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || 'Failed to load analytics');
      }
      setData(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load analytics');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isLoaded) return;
    if (!isSignedIn) {
      setLoading(false);
      setError('Sign in with an admin account to view analytics.');
      return;
    }
    void loadAnalytics(range);
  }, [isLoaded, isSignedIn, range, loadAnalytics]);

  const conversionRate =
    data && data.promptStudio.visitors > 0
      ? Math.round((data.promptStudio.activeSubmitters / data.promptStudio.visitors) * 100)
      : 0;

  return (
    <div className="min-h-0 flex-1 overflow-y-auto bg-[#111315] p-6 md:p-8 text-[#F4F1E9]">
      <div className="mx-auto max-w-6xl space-y-8">
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-[#414548] pb-5">
          <div>
            <p className="font-mono text-xs uppercase tracking-[0.2em] text-[#E83708]">Admin Telemetry</p>
            <h1 className="mt-1 flex items-center gap-2.5 text-2xl font-semibold tracking-tight">
              <BarChart3 size={22} className="text-[#E83708]" />
              Noxes &amp; Prompt Studio Analytics
            </h1>
            <p className="mt-1 text-xs text-[#B6B0A4]">
              Visitor journeys, Prompt Studio funnel, user actions, and submitted feedback.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex rounded border border-[#414548] bg-[#181A1D] p-1">
              {RANGES.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setRange(item.key)}
                  className={`rounded px-3 py-1.5 text-xs font-medium transition-colors ${
                    range === item.key
                      ? 'bg-[#E83708] text-[#111315]'
                      : 'text-[#B6B0A4] hover:text-[#F4F1E9]'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => void loadAnalytics(range)}
              disabled={loading}
              className="flex h-9 items-center gap-1.5 rounded border border-[#414548] bg-[#181A1D] px-3 text-xs text-[#B6B0A4] hover:text-[#F4F1E9] disabled:opacity-50"
            >
              <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
              Refresh
            </button>
          </div>
        </header>

        {error && (
          <div className="flex items-center gap-3 rounded border border-[#E83708]/50 bg-[#E83708]/10 px-4 py-3 text-sm text-[#F4F1E9]">
            <ShieldAlert size={18} className="shrink-0 text-[#E83708]" />
            <span>{error}</span>
          </div>
        )}

        {data && (
          <>
            {/* Overview KPIs */}
            <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
              <StatCard icon={<Users size={16} />} label="Unique Visitors" value={data.overview.uniqueVisitors} sub={`${data.overview.uniqueSessions} sessions`} />
              <StatCard icon={<Eye size={16} />} label="Total Pageviews" value={data.overview.totalPageviews} sub={`${data.overview.signedInUsers} signed-in users`} />
              <StatCard icon={<Sparkles size={16} />} label="Prompt Studio Joins" value={data.promptStudio.visitors} sub={`${data.promptStudio.signedInVisitors} signed in · ${data.promptStudio.guestVisitors} guest`} accent />
              <StatCard icon={<MousePointerClick size={16} />} label="Prompts Generated" value={data.promptStudio.promptsGenerated} sub={`${conversionRate}% visitor → active`} accent />
              <StatCard icon={<MessageSquare size={16} />} label="User Feedback" value={data.overview.totalFeedback} sub="Submitted across site" />
            </section>

            {/* Prompt Studio Deep Dive */}
            <section className="rounded border border-[#414548] bg-[#181A1D] p-5">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-[#414548] pb-3">
                <div>
                  <h2 className="text-base font-semibold">Prompt Studio Usage &amp; Funnel</h2>
                  <p className="text-xs text-[#B6B0A4]">How people join and interact inside `/prompt`</p>
                </div>
                <span className="font-mono text-xs text-[#E83708]">
                  {data.promptStudio.promptsSubmitted} submissions · {data.promptStudio.promptErrors} errors
                </span>
              </div>

              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <MiniMetric label="Active Submitters" value={data.promptStudio.activeSubmitters} />
                <MiniMetric label="Custom Prompts" value={data.promptStudio.customSubmits} />
                <MiniMetric label="Suggestion Clicks" value={data.promptStudio.suggestionClicks} />
                <MiniMetric label="Copied Prompts" value={data.promptStudio.promptCopies} />
                <MiniMetric label="Generated Files" value={data.promptStudio.filesGenerated} />
                <MiniMetric label="ZIP Downloads" value={data.promptStudio.zipDownloads} />
                <MiniMetric label="Sign-In Clicks" value={data.promptStudio.signInClicks} />
                <MiniMetric label="History / New Prompt" value={`${data.promptStudio.historyOpens} / ${data.promptStudio.newPromptClicks}`} />
              </div>
            </section>

            {/* Website Navigation & Flows */}
            <section className="grid gap-6 lg:grid-cols-2">
              <div className="rounded border border-[#414548] bg-[#181A1D] p-5">
                <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold">
                  <Globe size={15} className="text-[#E83708]" />
                  Top Pages
                </h2>
                <div className="space-y-2">
                  {data.topPages.length === 0 ? (
                    <p className="text-xs text-[#68665F]">No pageviews recorded yet.</p>
                  ) : (
                    data.topPages.map((page) => (
                      <div key={page.path} className="flex items-center justify-between rounded bg-[#111315] px-3 py-2 text-xs">
                        <span className="truncate font-mono text-[#F4F1E9]">{page.path}</span>
                        <span className="shrink-0 font-mono text-[#B6B0A4]">
                          {page.views} views · {page.uniqueVisitors} uniq
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div className="rounded border border-[#414548] bg-[#181A1D] p-5">
                <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold">
                  <ArrowRight size={15} className="text-[#E83708]" />
                  Where Users Navigate (Flows)
                </h2>
                <div className="space-y-2">
                  {data.topFlows.length === 0 ? (
                    <p className="text-xs text-[#68665F]">No in-app navigation transitions recorded yet.</p>
                  ) : (
                    data.topFlows.map((item) => (
                      <div key={item.flow} className="flex items-center justify-between rounded bg-[#111315] px-3 py-2 text-xs">
                        <span className="truncate font-mono text-[#F4F1E9]">{item.flow}</span>
                        <span className="shrink-0 font-mono text-[#E83708]">{item.count}</span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </section>

            {/* Actions & Referrers */}
            <section className="grid gap-6 lg:grid-cols-2">
              <div className="rounded border border-[#414548] bg-[#181A1D] p-5">
                <h2 className="mb-3 text-sm font-semibold">Top User Actions &amp; Clicks</h2>
                <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                  {data.topActions.length === 0 ? (
                    <p className="text-xs text-[#68665F]">No actions recorded yet.</p>
                  ) : (
                    data.topActions.map((item) => (
                      <div key={item.action} className="flex items-center justify-between rounded bg-[#111315] px-3 py-2 text-xs">
                        <span className="truncate font-mono text-[#F4F1E9]">{item.action}</span>
                        <span className="shrink-0 font-mono text-[#B6B0A4]">{item.count}</span>
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div className="rounded border border-[#414548] bg-[#181A1D] p-5">
                <h2 className="mb-3 text-sm font-semibold">Top External Referrers</h2>
                <div className="space-y-2">
                  {data.topReferrers.length === 0 ? (
                    <p className="text-xs text-[#68665F]">Direct traffic or no external referrers yet.</p>
                  ) : (
                    data.topReferrers.map((item) => (
                      <div key={item.referrer} className="flex items-center justify-between rounded bg-[#111315] px-3 py-2 text-xs">
                        <span className="truncate font-mono text-[#F4F1E9]">{item.referrer}</span>
                        <span className="shrink-0 font-mono text-[#B6B0A4]">{item.count}</span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </section>

            {/* Feedback Inbox */}
            <section className="rounded border border-[#414548] bg-[#181A1D] p-5">
              <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold">
                <MessageSquare size={15} className="text-[#E83708]" />
                User Feedback
              </h2>
              {data.feedback.length === 0 ? (
                <p className="text-xs text-[#68665F]">No feedback submitted yet. Users can submit via the bottom-left Feedback button.</p>
              ) : (
                <div className="space-y-3">
                  {data.feedback.map((item) => (
                    <div key={item.id} className="rounded border border-[#414548] bg-[#111315] p-3.5">
                      <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="rounded bg-[#E83708]/15 px-2 py-0.5 font-mono text-[10px] uppercase text-[#E83708]">
                            {item.category}
                          </span>
                          <span className="font-mono text-xs text-[#B6B0A4]">{item.path}</span>
                          {item.rating !== null && (
                            <span className="inline-flex items-center gap-1 font-mono text-xs text-[#F4F1E9]">
                              <Star size={12} className="fill-[#E83708] text-[#E83708]" />
                              {item.rating}/5
                            </span>
                          )}
                        </div>
                        <span className="font-mono text-[11px] text-[#68665F]">
                          {new Date(item.createdAt).toLocaleString()}
                        </span>
                      </div>
                      <p className="whitespace-pre-wrap text-sm text-[#F4F1E9]">{item.message}</p>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Recent Events Stream */}
            <section className="rounded border border-[#414548] bg-[#181A1D] p-5">
              <h2 className="mb-3 text-sm font-semibold">Recent Activity Stream</h2>
              <div className="max-h-80 space-y-1.5 overflow-y-auto pr-1">
                {data.recentEvents.length === 0 ? (
                  <p className="text-xs text-[#68665F]">No events yet.</p>
                ) : (
                  data.recentEvents.map((ev) => (
                    <div key={ev.id} className="flex flex-wrap items-center justify-between gap-2 rounded bg-[#111315] px-3 py-1.5 font-mono text-[11px]">
                      <div className="flex items-center gap-2 truncate">
                        <span className="text-[#E83708]">{ev.event}</span>
                        <span className="text-[#F4F1E9]">{ev.path}</span>
                        {ev.fromPath && <span className="text-[#68665F]">from {ev.fromPath}</span>}
                        <span className="text-[#68665F]">{ev.isSignedIn ? '[user]' : '[guest]'}</span>
                      </div>
                      <span className="text-[#68665F]">{new Date(ev.createdAt).toLocaleTimeString()}</span>
                    </div>
                  ))
                )}
              </div>
            </section>
          </>
        )}
      </div>
    </div>
  );
}

function StatCard({
  icon,
  label,
  value,
  sub,
  accent = false,
}: {
  icon: React.ReactNode;
  label: string;
  value: number;
  sub: string;
  accent?: boolean;
}) {
  return (
    <div className="rounded border border-[#414548] bg-[#181A1D] p-4">
      <div className="flex items-center justify-between text-xs text-[#B6B0A4]">
        <span>{label}</span>
        <span className={accent ? 'text-[#E83708]' : 'text-[#68665F]'}>{icon}</span>
      </div>
      <div className="mt-2 font-mono text-2xl font-semibold text-[#F4F1E9]">{value.toLocaleString()}</div>
      <div className="mt-1 text-[11px] text-[#68665F]">{sub}</div>
    </div>
  );
}

function MiniMetric({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="rounded border border-[#414548]/60 bg-[#111315] px-3.5 py-3">
      <div className="text-[11px] text-[#B6B0A4]">{label}</div>
      <div className="mt-1 font-mono text-lg font-semibold text-[#F4F1E9]">
        {typeof value === 'number' ? value.toLocaleString() : value}
      </div>
    </div>
  );
}

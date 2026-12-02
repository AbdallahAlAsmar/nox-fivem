'use client';

import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '@clerk/nextjs';
import { BarChart3, RefreshCw, Sparkles, Users, Eye, MessageSquare, ArrowRight, MousePointerClick, Globe, Star, ShieldAlert, Download } from 'lucide-react';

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
    <div className="min-h-0 flex-1 overflow-y-auto bg-[#0B0C0E] p-6 md:p-8 text-[#F4F1E9]">
      <div className="mx-auto max-w-6xl space-y-8">
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-[#414548] pb-5">
          <div>
            <h1 className="flex items-center gap-2.5 text-2xl font-semibold tracking-tight">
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
                      ? 'bg-[#E83708] text-[#0B0C0E]'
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
              className="flex h-9 items-center gap-1.5 rounded-[6px] border border-[#414548] bg-[#181A1D] px-3 text-xs text-[#B6B0A4] hover:text-[#F4F1E9] disabled:opacity-50"
            >
              <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
              Refresh
            </button>
            {data && data.dailyTrend.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  const csv = [
                    'date,pageviews,prompt_submits,unique_visitors',
                    ...data.dailyTrend.map((d) => `${d.date},${d.pageviews},${d.promptSubmits},${d.uniqueVisitors}`),
                  ].join('\n');
                  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement('a');
                  a.href = url;
                  a.download = `noxes-analytics-${range}-${new Date().toISOString().slice(0, 10)}.csv`;
                  a.click();
                  URL.revokeObjectURL(url);
                }}
                className="flex h-9 items-center gap-1.5 rounded-[6px] border border-[#414548] bg-[#181A1D] px-3 text-xs text-[#B6B0A4] hover:text-[#F4F1E9]"
              >
                <Download size={13} />
                Export CSV
              </button>
            )}
          </div>
        </header>

        {error && (
          <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-[8px] border border-[#E83708]/50 bg-[#E83708]/10 px-4 py-3 text-sm text-[#F4F1E9]">
            <div className="flex items-center gap-3">
              <ShieldAlert size={18} className="shrink-0 text-[#E83708]" />
              <span>{error}</span>
            </div>
            <button
              type="button"
              onClick={() => void loadAnalytics(range)}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-[6px] bg-[#E83708] px-3 py-1.5 text-xs font-semibold text-[#0B0C0E] hover:bg-[#d43106] disabled:opacity-50 transition-colors"
            >
              <RefreshCw size={12} className={loading ? 'animate-spin' : ''} />
              Retry
            </button>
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

            {/* Daily Trend */}
            <section className="rounded-[8px] border border-[#23262B] bg-[#121417] p-5">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-[#23262B] pb-3">
                <div>
                  <h2 className="text-base font-semibold text-[#F4F1E9]">Daily Traffic &amp; Prompt Activity</h2>
                  <p className="text-xs text-[#B6B0A4]">Pageviews vs Prompt Studio submits over the selected range</p>
                </div>
                <div className="flex items-center gap-4 font-mono text-xs">
                  <span className="inline-flex items-center gap-1.5 text-[#B6B0A4]">
                    <span className="h-2.5 w-2.5 rounded-[2px] bg-[#414548]" aria-hidden="true" />
                    Pageviews
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-[#E83708]">
                    <span className="h-2.5 w-2.5 rounded-[2px] bg-[#E83708]" aria-hidden="true" />
                    Prompt submits
                  </span>
                </div>
              </div>

              {data.dailyTrend.length === 0 ? (
                <p className="text-xs text-[#9E988E]">No daily trend data recorded yet.</p>
              ) : (
                (() => {
                  const maxViews = Math.max(...data.dailyTrend.map((d) => Math.max(d.pageviews, d.promptSubmits)), 1);
                  return (
                    <div>
                      <div className="flex items-end gap-1.5 h-36">
                        {data.dailyTrend.map((day) => {
                          const viewH = Math.max(4, Math.round((day.pageviews / maxViews) * 100));
                          const promptH = day.promptSubmits > 0 ? Math.max(4, Math.round((day.promptSubmits / maxViews) * 100)) : 0;
                          return (
                            <div
                              key={day.date}
                              tabIndex={0}
                              aria-label={`${day.date}: ${day.pageviews} pageviews, ${day.promptSubmits} prompt submits, ${day.uniqueVisitors} unique visitors`}
                              className="relative flex-1 h-full flex items-end justify-center gap-0.5 group focus:outline-none"
                            >
                              <div className="absolute bottom-full mb-2 hidden group-hover:block group-focus-within:block z-10 pointer-events-none">
                                <div className="rounded-[6px] border border-[#414548] bg-[#181A1D] px-2.5 py-1.5 font-mono text-xs whitespace-nowrap">
                                  <div className="text-[#F4F1E9]">{day.date}</div>
                                  <div className="text-[#B6B0A4]">{day.pageviews} views · {day.uniqueVisitors} uniq</div>
                                  <div className="text-[#E83708]">{day.promptSubmits} prompts</div>
                                </div>
                              </div>
                              <div
                                className="w-full max-w-[14px] rounded-t-[2px] bg-[#414548] group-hover:bg-[#9E988E] transition-colors"
                                style={{ height: `${viewH}%` }}
                              />
                              {promptH > 0 && (
                                <div
                                  className="w-full max-w-[14px] rounded-t-[2px] bg-[#E83708]"
                                  style={{ height: `${promptH}%` }}
                                />
                              )}
                            </div>
                          );
                        })}
                      </div>
                      <div className="mt-2 flex justify-between font-mono text-xs text-[#9E988E]">
                        <span>{data.dailyTrend[0]?.date}</span>
                        <span>{data.dailyTrend[data.dailyTrend.length - 1]?.date}</span>
                      </div>
                    </div>
                  );
                })()
              )}
            </section>

            {/* Prompt Studio Deep Dive */}
            <section className="rounded-[8px] border border-[#23262B] bg-[#121417] p-5">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-[#23262B] pb-3">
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
              <div className="rounded-[8px] border border-[#23262B] bg-[#121417] p-5">
                <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold">
                  <Globe size={15} className="text-[#E83708]" />
                  Top Pages
                </h2>
                <div className="space-y-2">
                  {data.topPages.length === 0 ? (
                    <p className="text-xs text-[#9E988E]">No pageviews recorded yet.</p>
                  ) : (
                    data.topPages.map((page) => (
                      <div key={page.path} className="flex items-center justify-between rounded-[6px] bg-[#181A1D] px-3 py-2 text-xs">
                        <span className="truncate font-mono text-[#F4F1E9]">{page.path}</span>
                        <span className="shrink-0 font-mono text-[#B6B0A4]">
                          {page.views} views · {page.uniqueVisitors} uniq
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div className="rounded-[8px] border border-[#23262B] bg-[#121417] p-5">
                <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold">
                  <ArrowRight size={15} className="text-[#E83708]" />
                  Where Users Navigate (Flows)
                </h2>
                <div className="space-y-2">
                  {data.topFlows.length === 0 ? (
                    <p className="text-xs text-[#9E988E]">No in-app navigation transitions recorded yet.</p>
                  ) : (
                    data.topFlows.map((item) => (
                      <div key={item.flow} className="flex items-center justify-between rounded-[6px] bg-[#181A1D] px-3 py-2 text-xs">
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
              <div className="rounded-[8px] border border-[#23262B] bg-[#121417] p-5">
                <h2 className="mb-3 text-sm font-semibold">Top User Actions &amp; Clicks</h2>
                <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                  {data.topActions.length === 0 ? (
                    <p className="text-xs text-[#9E988E]">No actions recorded yet.</p>
                  ) : (
                    data.topActions.map((item) => (
                      <div key={item.action} className="flex items-center justify-between rounded-[6px] bg-[#181A1D] px-3 py-2 text-xs">
                        <span className="truncate font-mono text-[#F4F1E9]">{item.action}</span>
                        <span className="shrink-0 font-mono text-[#B6B0A4]">{item.count}</span>
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div className="rounded-[8px] border border-[#23262B] bg-[#121417] p-5">
                <h2 className="mb-3 text-sm font-semibold">Top External Referrers</h2>
                <div className="space-y-2">
                  {data.topReferrers.length === 0 ? (
                    <p className="text-xs text-[#9E988E]">Direct traffic or no external referrers yet.</p>
                  ) : (
                    data.topReferrers.map((item) => (
                      <div key={item.referrer} className="flex items-center justify-between rounded-[6px] bg-[#181A1D] px-3 py-2 text-xs">
                        <span className="truncate font-mono text-[#F4F1E9]">{item.referrer}</span>
                        <span className="shrink-0 font-mono text-[#B6B0A4]">{item.count}</span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </section>

            {/* Feedback Inbox */}
            <section className="rounded-[8px] border border-[#23262B] bg-[#121417] p-5">
              <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold">
                <MessageSquare size={15} className="text-[#E83708]" />
                User Feedback
              </h2>
              {data.feedback.length === 0 ? (
                <p className="text-xs text-[#9E988E]">No feedback submitted yet. Users can submit via the bottom-right Feedback button.</p>
              ) : (
                <div className="space-y-3">
                  {data.feedback.map((item) => (
                    <div key={item.id} className="rounded-[6px] border border-[#23262B] bg-[#181A1D] p-3.5">
                      <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="rounded-[4px] bg-[#E83708]/15 px-2 py-0.5 font-mono text-xs uppercase text-[#E83708]">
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
                        <span className="font-mono text-xs text-[#9E988E]">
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
            <section className="rounded-[8px] border border-[#23262B] bg-[#121417] p-5">
              <h2 className="mb-3 text-sm font-semibold">Recent Activity Stream</h2>
              <div className="max-h-80 space-y-1.5 overflow-y-auto pr-1">
                {data.recentEvents.length === 0 ? (
                  <p className="text-xs text-[#9E988E]">No events yet.</p>
                ) : (
                  data.recentEvents.map((ev) => (
                    <div key={ev.id} className="flex flex-wrap items-center justify-between gap-2 rounded-[6px] bg-[#181A1D] px-3 py-2 font-mono text-xs">
                      <div className="flex items-center gap-2 truncate">
                        <span className="text-[#E83708]">{ev.event}</span>
                        <span className="text-[#F4F1E9]">{ev.path}</span>
                        {ev.fromPath && <span className="text-[#9E988E]">from {ev.fromPath}</span>}
                        <span className="text-[#9E988E]">{ev.isSignedIn ? '[user]' : '[guest]'}</span>
                      </div>
                      <span className="text-[#9E988E]">{new Date(ev.createdAt).toLocaleTimeString()}</span>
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
    <div className="rounded-[8px] border border-[#23262B] bg-[#121417] p-4">
      <div className="flex items-center justify-between text-xs text-[#B6B0A4]">
        <span>{label}</span>
        <span className={accent ? 'text-[#E83708]' : 'text-[#9E988E]'}>{icon}</span>
      </div>
      <div className="mt-2 font-mono text-2xl font-semibold tabular-nums text-[#F4F1E9]">{value.toLocaleString()}</div>
      <div className="mt-1 text-xs text-[#9E988E]">{sub}</div>
    </div>
  );
}

function MiniMetric({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="rounded-[6px] border border-[#23262B] bg-[#181A1D] px-3.5 py-3">
      <div className="text-xs text-[#B6B0A4]">{label}</div>
      <div className="mt-1 font-mono text-lg font-semibold tabular-nums text-[#F4F1E9]">
        {typeof value === 'number' ? value.toLocaleString() : value}
      </div>
    </div>
  );
}

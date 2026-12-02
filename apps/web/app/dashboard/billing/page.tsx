'use client';

import { useState } from 'react';
import useSWR from 'swr';
import { CreditCard, TrendingUp, Zap, AlertCircle, CheckCircle2, XCircle, Hash, Download } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { fetchOrg, fetchUsage } from '@/lib/api';

const PLANS = [
  {
    tier: 'starter',
    name: 'Starter',
    price: '$0',
    period: '/month',
    description: 'For trying out NOXES for FiveM',
    servers: 1,
    actions: 100,
    color: 'text-[#F4F1E9]',
    border: 'border-[#414548]',
    features: [
      { name: '1 FiveM server', included: true },
      { name: '100 agent requests / month', included: true },
      { name: 'Diff review & Git checkpoints', included: true },
      { name: 'Community docs & guides', included: true },
    ],
  },
  {
    tier: 'pro',
    name: 'Pro',
    price: '$19',
    period: '/month',
    description: 'For active FiveM server builders',
    servers: 5,
    actions: 1000,
    color: 'text-[#E83708]',
    border: 'border-[#E83708]/50',
    highlighted: true,
    features: [
      { name: 'Up to 5 FiveM servers', included: true },
      { name: '1,000 agent requests / month', included: true },
      { name: 'Full model access', included: true },
      { name: 'Diff review & Git checkpoints', included: true },
    ],
  },
  {
    tier: 'enterprise',
    name: 'Studio',
    price: '$49',
    period: '/month',
    description: 'For multi-server networks',
    servers: Infinity,
    actions: Infinity,
    color: 'text-[#F4F1E9]',
    border: 'border-[#414548]',
    features: [
      { name: 'Unlimited FiveM servers', included: true },
      { name: 'Unlimited agent requests', included: true },
      { name: 'Full model access', included: true },
      { name: 'Workspace audit & analytics', included: true },
    ],
  },
];

function formatNumber(n: number): string {
  if (n >= 1000000) return `${(n / 1000000).toFixed(1)}M`;
  if (n >= 1000) return `${(n / 1000).toFixed(1)}K`;
  return n.toString();
}

function formatCost(n: number): string {
  if (n < 0.01) return `$${n.toFixed(4)}`;
  if (n < 1) return `$${n.toFixed(2)}`;
  return `$${n.toFixed(2)}`;
}

export default function BillingPage() {
  const { data: org, error: orgError, isLoading: orgLoading, mutate: mutateOrg } = useSWR('org', fetchOrg, { revalidateOnFocus: false });
  const { data: usage, error: usageError, isLoading: usageLoading, mutate: mutateUsage } = useSWR('usage', fetchUsage, { revalidateOnFocus: false });

  const [activeTab, setActiveTab] = useState<'overview' | 'breakdown' | 'trend'>('overview');

  const currentPlan = PLANS.find((p) => p.tier === org?.planTier) ?? PLANS[0];
  const usagePercent = org?.monthlyActionLimit
    ? Math.min(100, Math.round((org.monthlyActionCount / org.monthlyActionLimit) * 100))
    : 0;
  const isNearLimit = usagePercent >= 80;
  const costPercent = usage?.limits?.monthlyCostCap
    ? Math.min(100, Math.round((usage.totalCostUsd / usage.limits.monthlyCostCap) * 100))
    : 0;
  const isNearCostCap = costPercent >= 80;
  const totalTokens = (usage?.totalTokensIn || 0) + (usage?.totalTokensOut || 0);

  const maxDailyCost = usage?.dailyTrend?.length
    ? Math.max(...usage.dailyTrend.map((d: any) => d.costUsd), 0.01)
    : 1;

  const exportUsageCsv = () => {
    const rows = usage?.dailyTrend ?? [];
    if (!rows.length) return;
    const csv = [
      'day,cost_usd,tokens_out',
      ...rows.map((d: any) => `${d.day},${d.costUsd},${d.tokensOut}`),
    ].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `noxes-usage-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex-1 overflow-y-auto bg-[#0B0C0E] p-6">
      <div className="max-w-5xl mx-auto space-y-6">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-sans text-xl font-semibold tracking-tight text-[#F4F1E9]">Billing &amp; Usage</h1>
            <p className="font-sans text-xs text-[#9E988E] mt-1">
              Manage your plan, token usage, and monthly limits
            </p>
          </div>
          <div className="flex items-center gap-2">
            {(usage?.dailyTrend?.length || 0) > 0 && (
              <button
                type="button"
                onClick={exportUsageCsv}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[6px] border border-[#23262B] bg-[#121417] text-xs font-medium text-[#B6B0A4] hover:border-[#414548] hover:text-[#F4F1E9] transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                Export CSV
              </button>
            )}
            <div className="flex items-center gap-2 px-3 py-1.5 bg-[#E83708]/12 border border-[#E83708]/30 rounded-[6px]">
              <Zap className="w-3.5 h-3.5 text-[#E83708]" />
              <span className="font-sans text-xs font-medium text-[#E83708]">
                {usage?.plan === 'starter' || usage?.plan === 'free' ? 'Starter Plan' : `${usage?.plan} Plan`}
              </span>
            </div>
          </div>
        </div>

        {/* Tab Navigation */}
        <div className="flex gap-1 bg-[#121417] border border-[#23262B] rounded-[6px] p-1 w-fit" role="tablist" aria-label="Billing views">
          {(['overview', 'breakdown', 'trend'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              role="tab"
              aria-selected={activeTab === tab}
              onClick={() => setActiveTab(tab)}
              className={`min-h-[40px] sm:min-h-0 px-4 py-2 font-sans text-xs font-medium capitalize rounded-[4px] transition-colors ${
                activeTab === tab
                  ? 'bg-[#E83708] text-[#0B0C0E] font-semibold'
                  : 'text-[#9E988E] hover:text-[#F4F1E9]'
              }`}
            >
              {tab}
            </button>
          ))}
        </div>

        {orgLoading || usageLoading ? (
          <div className="space-y-4">
            {[1, 2, 3].map((i) => (
              <div key={i} className="bg-[#121417] border border-[#23262B] rounded-[8px] h-24 animate-pulse" />
            ))}
          </div>
        ) : orgError || (usageError && !org) ? (
          <div className="text-center py-20 bg-[#121417] border border-[#23262B] rounded-[8px]">
            <AlertCircle className="w-10 h-10 text-[#E83708] mx-auto mb-4" />
            <h3 className="font-sans text-sm font-semibold text-[#F4F1E9] mb-2">Failed to load billing</h3>
            <p className="font-sans text-xs text-[#9E988E] max-w-sm mx-auto leading-[1.6] mb-4">
              Could not reach billing services. Your subscription and usage data were not affected.
            </p>
            <button
              type="button"
              onClick={() => {
                void mutateOrg();
                void mutateUsage();
              }}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-[6px] bg-[#E83708] text-[#0B0C0E] font-semibold font-sans text-xs hover:bg-[#d43106] transition-colors"
            >
              Retry
            </button>
          </div>
        ) : org ? (
          <>
            <AnimatePresence mode="wait">
              {/* ─── Overview Tab ─── */}
              {activeTab === 'overview' && (
                <motion.div
                  key="overview"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.15 }}
                  className="space-y-4"
                >
                  {/* Summary Cards */}
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                    {[
                      {
                        label: 'Total Spend',
                        value: formatCost(usage?.totalCostUsd || 0),
                        sub: 'last 30 days',
                        icon: CreditCard,
                        color: 'text-[#E83708]',
                        bg: 'bg-[#E83708]/12',
                      },
                      {
                        label: 'Tokens Used',
                        value: formatNumber(totalTokens),
                        sub: `${formatNumber(usage?.totalTokensOut || 0)} out`,
                        icon: Hash,
                        color: 'text-[#22c55e]',
                        bg: 'bg-[#22c55e]/12',
                      },
                      {
                        label: 'Messages',
                        value: formatNumber(usage?.totalMessages || 0),
                        sub: `${usage?.messagesLast7Days || 0} this week`,
                        icon: TrendingUp,
                        color: 'text-[#f59e0b]',
                        bg: 'bg-[#f59e0b]/12',
                      },
                      {
                        label: 'Conversations',
                        value: usage?.activeConversations || 0,
                        sub: 'active threads',
                        icon: Zap,
                        color: 'text-[#F4F1E9]',
                        bg: 'bg-[#181A1D]',
                      },
                    ].map((card) => (
                      <div
                        key={card.label}
                        className="bg-[#121417] border border-[#23262B] rounded-[8px] p-4"
                      >
                        <div className={`w-8 h-8 rounded-[6px] ${card.bg} flex items-center justify-center mb-3`}>
                          <card.icon className={`w-4 h-4 ${card.color}`} />
                        </div>
                        <p className="font-mono text-lg font-medium text-[#F4F1E9] tabular-nums">{card.value}</p>
                        <p className="font-sans text-xs text-[#B6B0A4] mt-0.5">{card.label}</p>
                        <p className="font-mono text-xs text-[#9E988E] mt-1">{card.sub}</p>
                      </div>
                    ))}
                  </div>

                  {/* Action Limit Progress */}
                  <div className="bg-[#121417] border border-[#23262B] rounded-[8px] p-5">
                    <div className="flex items-center justify-between mb-3">
                      <div className="flex items-center gap-2">
                        <TrendingUp className="w-4 h-4 text-[#9E988E]" />
                        <span className="font-mono text-xs uppercase tracking-wider text-[#B6B0A4]">
                          Monthly Actions
                        </span>
                      </div>
                      <span className={`font-mono text-sm tabular-nums ${isNearLimit ? 'text-[#f59e0b]' : 'text-[#F4F1E9]'}`}>
                        {org?.monthlyActionCount ?? 0} / {org?.monthlyActionLimit ?? '∞'}
                      </span>
                    </div>
                    <div className="h-2 bg-[#181A1D] overflow-hidden rounded-[4px]">
                      <motion.div
                        initial={{ width: 0 }}
                        animate={{ width: `${usagePercent}%` }}
                        transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
                        className={`h-full rounded-[4px] ${isNearLimit ? 'bg-[#f59e0b]' : 'bg-[#E83708]'}`}
                      />
                    </div>
                    {isNearLimit && (
                      <div className="flex items-center gap-2 mt-3">
                        <AlertCircle className="w-4 h-4 text-[#f59e0b] flex-shrink-0" />
                        <p className="font-sans text-xs text-[#B6B0A4]">
                          You have used {usagePercent}% of your monthly action limit.
                        </p>
                      </div>
                    )}
                  </div>

                  {/* Current Plan Card */}
                  <div className="bg-[#121417] border border-[#414548] rounded-[8px] p-6">
                    <div className="flex items-start justify-between">
                      <div>
                        <div className="flex items-center gap-2 mb-1">
                          <span className={`font-mono text-xs uppercase tracking-wider ${currentPlan.color}`}>
                            {currentPlan.name}
                          </span>
                          {currentPlan.highlighted && (
                            <span className="font-mono text-xs uppercase tracking-wider px-2 py-0.5 rounded-[4px] bg-[#E83708]/15 border border-[#E83708]/40 text-[#E83708]">
                              Recommended
                            </span>
                          )}
                          {org?.planTier === currentPlan.tier && (
                            <span className="font-mono text-xs uppercase tracking-wider px-2 py-0.5 rounded-[4px] bg-[#22c55e]/15 border border-[#22c55e]/40 text-[#22c55e]">
                              Current
                            </span>
                          )}
                        </div>
                        <div className="flex items-baseline gap-1 mt-2">
                          <span className="font-mono text-3xl font-medium text-[#F4F1E9]">{currentPlan.price}</span>
                          <span className="font-mono text-sm text-[#9E988E]">{currentPlan.period}</span>
                        </div>
                        <p className="font-sans text-xs text-[#B6B0A4] mt-2">
                          {currentPlan.servers === Infinity ? 'Unlimited servers' : `${currentPlan.servers} server${currentPlan.servers > 1 ? 's' : ''} included`}
                          {' · '}
                          {currentPlan.actions === Infinity ? 'Unlimited AI actions' : `${formatNumber(currentPlan.actions)} AI actions/month`}
                        </p>
                      </div>
                      <CreditCard className="w-5 h-5 text-[#9E988E]" />
                    </div>
                  </div>
                </motion.div>
              )}

              {/* ─── Breakdown Tab ─── */}
              {activeTab === 'breakdown' && (
                <motion.div
                  key="breakdown"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.15 }}
                  className="space-y-4"
                >
                  {/* Model Breakdown */}
                  <div className="bg-[#121417] border border-[#23262B] rounded-[8px] p-5">
                    <h2 className="font-mono text-xs uppercase tracking-[0.15em] text-[#9E988E] mb-4">
                      Usage by Model
                    </h2>
                    {(usage?.modelBreakdown?.length || 0) > 0 ? (
                      <div className="overflow-x-auto">
                        <table className="w-full">
                          <thead>
                            <tr className="border-b border-[#23262B]">
                              <th className="text-left font-mono text-xs uppercase tracking-wider text-[#9E988E] py-2 pr-4">Model</th>
                              <th className="text-right font-mono text-xs uppercase tracking-wider text-[#9E988E] py-2 px-4">Tokens In</th>
                              <th className="text-right font-mono text-xs uppercase tracking-wider text-[#9E988E] py-2 px-4">Tokens Out</th>
                              <th className="text-right font-mono text-xs uppercase tracking-wider text-[#9E988E] py-2 pl-4">Calls</th>
                            </tr>
                          </thead>
                          <tbody>
                            {usage.modelBreakdown.map((m: any) => (
                              <tr key={m.model} className="border-b border-[#23262B] hover:bg-[#181A1D] transition-colors">
                                <td className="py-3 pr-4">
                                  <span className="font-mono text-xs text-[#F4F1E9]">{m.model}</span>
                                </td>
                                <td className="py-3 px-4 text-right">
                                  <span className="font-mono text-xs text-[#B6B0A4] tabular-nums">{formatNumber(m.tokensIn)}</span>
                                </td>
                                <td className="py-3 px-4 text-right">
                                  <span className="font-mono text-xs text-[#B6B0A4] tabular-nums">{formatNumber(m.tokensOut)}</span>
                                </td>
                                <td className="py-3 pl-4 text-right">
                                  <span className="font-mono text-xs text-[#9E988E] tabular-nums">{m.entries}</span>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                          <tfoot>
                            <tr className="border-t border-[#414548]">
                              <td className="py-3 pr-4">
                                <span className="font-mono text-xs uppercase tracking-wider text-[#B6B0A4]">Total</span>
                              </td>
                              <td className="py-3 px-4 text-right">
                                <span className="font-mono text-xs text-[#F4F1E9] tabular-nums">{formatNumber(usage?.totalTokensIn || 0)}</span>
                              </td>
                              <td className="py-3 px-4 text-right">
                                <span className="font-mono text-xs text-[#F4F1E9] tabular-nums">{formatNumber(usage?.totalTokensOut || 0)}</span>
                              </td>
                              <td className="py-3 pl-4 text-right">
                                <span className="font-mono text-xs text-[#B6B0A4] tabular-nums">
                                  {usage?.modelBreakdown?.reduce((sum: number, m: any) => sum + m.entries, 0) || 0}
                                </span>
                              </td>
                            </tr>
                          </tfoot>
                        </table>
                      </div>
                    ) : (
                      <div className="text-center py-12">
                        <Hash className="w-8 h-8 text-[#9E988E] mx-auto mb-3" />
                        <p className="font-mono text-xs text-[#B6B0A4]">No usage data yet</p>
                        <p className="font-sans text-xs text-[#9E988E] mt-1">Send a message to start tracking usage</p>
                      </div>
                    )}
                  </div>

                  {/* Cost Details */}
                  <div className="bg-[#121417] border border-[#23262B] rounded-[8px] p-5">
                    <h2 className="font-mono text-xs uppercase tracking-[0.15em] text-[#9E988E] mb-4">
                      Usage Summary
                    </h2>
                    <div className="space-y-3">
                      {[
                        { label: 'Total Messages (30d)', value: usage?.totalMessages || 0 },
                        { label: 'Avg Per Conversation', value: formatNumber(
                          (usage?.activeConversations || 1) > 0
                            ? (usage?.totalMessages || 0) / (usage?.activeConversations || 1)
                            : 0
                        )},
                        { label: 'Tokens In', value: formatNumber(usage?.totalTokensIn || 0) },
                        { label: 'Tokens Out', value: formatNumber(usage?.totalTokensOut || 0) },
                      ].map((item) => (
                        <div key={item.label} className="flex items-center justify-between py-2 border-b border-[#23262B] last:border-0">
                          <span className="font-sans text-xs text-[#B6B0A4]">{item.label}</span>
                          <span className="font-mono text-xs text-[#F4F1E9] tabular-nums">{item.value}</span>
                        </div>
                      ))}
                    </div>
                    <p className="font-sans text-xs text-[#9E988E] mt-3">
                      All AI usage included in your subscription
                    </p>
                  </div>
                </motion.div>
              )}

              {/* ─── Trend Tab ─── */}
              {activeTab === 'trend' && (
                <motion.div
                  key="trend"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.15 }}
                  className="space-y-4"
                >
                  {/* Daily Spending Chart */}
                  <div className="bg-[#121417] border border-[#23262B] rounded-[8px] p-5">
                    <div className="flex items-center justify-between mb-5">
                      <h2 className="font-mono text-xs uppercase tracking-[0.15em] text-[#9E988E]">
                        Daily Spending (30 Days)
                      </h2>
                      <span className="font-mono text-xs text-[#9E988E] tabular-nums">
                        Max: {formatCost(maxDailyCost)}
                      </span>
                    </div>
                    {(usage?.dailyTrend?.length || 0) > 0 ? (
                      <div className="flex items-end gap-1 h-40">
                        {usage.dailyTrend.map((d: any) => {
                          const height = Math.max(4, (d.costUsd / maxDailyCost) * 100);
                          const isToday = d.day === new Date().toISOString().split('T')[0];
                          return (
                            <div
                              key={d.day}
                              tabIndex={0}
                              aria-label={`${d.day}: ${formatCost(d.costUsd)}, ${formatNumber(d.tokensOut)} tokens`}
                              className="flex-1 flex flex-col items-center gap-1 group relative focus:outline-none"
                            >
                              {/* Tooltip */}
                              <div className="absolute bottom-full mb-2 hidden group-hover:block group-focus-within:block z-10 pointer-events-none">
                                <div className="bg-[#181A1D] border border-[#414548] rounded-[6px] px-2.5 py-1.5 whitespace-nowrap">
                                  <p className="font-mono text-xs text-[#B6B0A4]">{d.day}</p>
                                  <p className="font-mono text-xs text-[#E83708]">{formatCost(d.costUsd)}</p>
                                  <p className="font-mono text-xs text-[#9E988E]">{formatNumber(d.tokensOut)} tokens</p>
                                </div>
                              </div>
                              <div
                                className={`w-full rounded-t transition-colors duration-150 ${
                                  isToday
                                    ? 'bg-[#E83708]'
                                    : d.costUsd > 0
                                    ? 'bg-[#E83708]/60 hover:bg-[#E83708]/80'
                                    : 'bg-[#181A1D]'
                                }`}
                                style={{ height: `${height}%`, minHeight: '2px' }}
                              />
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="flex items-center justify-center h-40">
                        <div className="text-center">
                          <TrendingUp className="w-8 h-8 text-[#9E988E] mx-auto mb-3" />
                          <p className="font-mono text-xs text-[#B6B0A4]">No spending data yet</p>
                          <p className="font-sans text-xs text-[#9E988E] mt-1">Usage will appear here after your first conversation</p>
                        </div>
                      </div>
                    )}
                    {/* X-axis labels */}
                    <div className="flex justify-between mt-2">
                      <span className="font-mono text-xs text-[#9E988E]">30d ago</span>
                      <span className="font-mono text-xs text-[#9E988E]">15d ago</span>
                      <span className="font-mono text-xs text-[#9E988E]">Today</span>
                    </div>
                  </div>

                  {/* Token Trend */}
                  <div className="bg-[#121417] border border-[#23262B] rounded-[8px] p-5">
                    <h2 className="font-mono text-xs uppercase tracking-[0.15em] text-[#9E988E] mb-4">
                      Daily Token Output
                    </h2>
                    {(usage?.dailyTrend?.length || 0) > 0 ? (
                      <div className="flex items-end gap-1 h-32">
                        {usage.dailyTrend.map((d: any) => {
                          const maxTokens = Math.max(...usage.dailyTrend.map((t: any) => t.tokensOut || 1), 1);
                          const height = Math.max(4, (d.tokensOut / maxTokens) * 100);
                          return (
                            <div
                              key={`tok-${d.day}`}
                              tabIndex={0}
                              aria-label={`${d.day}: ${formatNumber(d.tokensOut)} tokens output`}
                              className="flex-1 group relative focus:outline-none"
                            >
                              <div className="absolute bottom-full mb-2 hidden group-hover:block group-focus-within:block z-10 pointer-events-none">
                                <div className="bg-[#181A1D] border border-[#414548] rounded-[6px] px-2.5 py-1.5 whitespace-nowrap">
                                  <p className="font-mono text-xs text-[#B6B0A4]">{d.day}</p>
                                  <p className="font-mono text-xs text-[#22c55e]">{formatNumber(d.tokensOut)} out</p>
                                </div>
                              </div>
                              <div
                                className="w-full bg-[#22c55e]/45 hover:bg-[#22c55e]/75 rounded-t transition-colors duration-150"
                                style={{ height: `${height}%`, minHeight: '2px' }}
                              />
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="flex items-center justify-center h-32">
                        <p className="font-mono text-xs text-[#9E988E]">No token data yet</p>
                      </div>
                    )}
                    <div className="flex justify-between mt-2">
                      <span className="font-mono text-xs text-[#9E988E]">30d ago</span>
                      <span className="font-mono text-xs text-[#9E988E]">15d ago</span>
                      <span className="font-mono text-xs text-[#9E988E]">Today</span>
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Plan comparison */}
            <div>
              <h2 className="font-mono text-xs uppercase tracking-[0.15em] text-[#9E988E] mb-4">
                Compare Plans
              </h2>
              <div className="grid gap-4 md:grid-cols-3">
                {PLANS.map((plan) => (
                  <motion.div
                    key={plan.tier}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: PLANS.indexOf(plan) * 0.05 }}
                    className={`bg-[#121417] border rounded-[8px] p-5 flex flex-col ${
                      plan.highlighted
                        ? 'border-[#E83708]/50'
                        : 'border-[#23262B]'
                    }`}
                  >
                    <div className="mb-4">
                      <div className="flex items-center justify-between mb-2">
                        <span className={`font-mono text-xs uppercase tracking-wider ${plan.color}`}>
                          {plan.name}
                        </span>
                        {plan.highlighted && (
                          <span className="font-mono text-xs uppercase tracking-wider px-2 py-0.5 rounded-[4px] bg-[#E83708]/15 border border-[#E83708]/40 text-[#E83708]">
                            Recommended
                          </span>
                        )}
                      </div>
                      <div className="flex items-baseline gap-1">
                        <span className="font-mono text-2xl font-medium text-[#F4F1E9]">{plan.price}</span>
                        <span className="font-mono text-xs text-[#9E988E]">{plan.period}</span>
                      </div>
                      <p className="font-sans text-xs text-[#B6B0A4] mt-1">
                        {plan.description}
                      </p>
                    </div>

                    <div className="space-y-2 flex-1">
                      {plan.features.map((feat) => (
                        <div key={feat.name} className="flex items-center gap-2">
                          {feat.included ? (
                            <CheckCircle2 className="w-3.5 h-3.5 text-[#22c55e] flex-shrink-0" />
                          ) : (
                            <XCircle className="w-3.5 h-3.5 text-[#414548] flex-shrink-0" />
                          )}
                          <span className={`font-sans text-xs ${feat.included ? 'text-[#F4F1E9]' : 'text-[#9E988E]'}`}>
                            {feat.name}
                          </span>
                        </div>
                      ))}
                    </div>

                    {org?.planTier !== plan.tier && (
                      <button
                        type="button"
                        disabled
                        aria-disabled="true"
                        title="Self-serve plan upgrades are not available yet"
                        className="mt-4 w-full py-2.5 rounded-[6px] font-sans text-xs font-medium border border-[#23262B] bg-[#181A1D] text-[#9E988E] cursor-not-allowed"
                      >
                        Self-serve upgrades coming soon
                      </button>
                    )}
                    {org?.planTier === plan.tier && (
                      <div className="mt-4 flex items-center gap-2 font-mono text-xs text-[#22c55e]">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Current plan</span>
                      </div>
                    )}
                  </motion.div>
                ))}
              </div>
            </div>
          </>
        ) : (
          <div className="text-center py-20 bg-[#121417] border border-[#23262B] rounded-[8px]">
            <CreditCard className="w-10 h-10 text-[#9E988E] mx-auto mb-4" />
            <h3 className="font-sans text-sm font-semibold text-[#F4F1E9] mb-2">No billing data</h3>
            <p className="font-sans text-xs text-[#9E988E] max-w-sm mx-auto leading-[1.6]">
              Complete your onboarding to access billing details and manage your subscription.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

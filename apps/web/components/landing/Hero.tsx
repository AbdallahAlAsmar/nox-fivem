'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ArrowDownRight, ArrowUpRight, Check, FileCode2, GitBranch, Sparkles } from 'lucide-react';

const PROMISES = ['Built for creators', 'Review every diff', 'Checkpoint before apply'];

const PROMPT_DEMOS = {
  claude: {
    label: 'Claude',
    input: 'Build a clean SaaS onboarding checklist for new users',
    output: `<role>Senior Product Designer & UX Writer</role>\n<task>Create a 4-step onboarding checklist that gets a new workspace from signup to first value in under 5 minutes.</task>\n<constraints>\n- One primary action per step\n- Clear empty-state and completion copy\n</constraints>`,
  },
  cursor: {
    label: 'Cursor',
    input: 'Add rate limiting to my Next.js API route',
    output: `Implement IP + user rate limiting on app/api/*/route.ts:\n1. Use sliding-window counter with 429 Retry-After header\n2. Return typed JSON errors without leaking internals\n3. Add unit tests for burst, reset, and authenticated bypass`,
  },
  chatgpt: {
    label: 'ChatGPT',
    input: 'Write launch emails for my FiveM script release',
    output: `Goal: 3-part launch sequence for FiveM server owners.\nTone: Direct, technical, no hype.\nStructure per email: Subject (<45 chars), Hook (problem), 3 concrete features, Single CTA.`,
  },
} as const;

type DemoKey = keyof typeof PROMPT_DEMOS;

export default function Hero() {
  const [activeTab, setActiveTab] = useState<'prompt' | 'fivem'>('prompt');
  const [demoAi, setDemoAi] = useState<DemoKey>('claude');
  const demo = PROMPT_DEMOS[demoAi];

  return (
    <section
      id="home"
      className="relative bg-[#0B0C0E] pt-24 pb-16 text-[#F4F1E9] md:pt-28 md:pb-20"
    >
      <div className="mx-auto grid max-w-7xl items-center gap-10 px-6 md:px-10 lg:grid-cols-[0.95fr_1.05fr] lg:gap-12">
        <div className="max-w-xl">
          <h1 className="text-4xl font-semibold leading-[1.08] tracking-[-0.03em] text-[#F4F1E9] sm:text-5xl lg:text-[3.5rem]">
            Worlds in motion.
          </h1>

          <p className="mt-5 max-w-lg text-base leading-relaxed text-[#9E988E]">
            Complexity moves. Clarity is authored. NOXES builds creator-first software —{' '}
            <strong className="font-medium text-[#F4F1E9]">Prompt Studio</strong> for turning rough ideas into structured prompts, and{' '}
            <strong className="font-medium text-[#F4F1E9]">NOXES for FiveM</strong> for safe, diff-reviewed server edits.
          </p>

          <div className="mt-7 flex flex-wrap items-center gap-3">
            <Link
              href="/prompt"
              data-track="hero.open_prompt_studio"
              className="brand-button-primary"
            >
              <Sparkles aria-hidden="true" className="h-4 w-4" />
              Open Prompt Studio
              <ArrowUpRight aria-hidden="true" className="h-4 w-4" />
            </Link>
            <Link
              href="/sign-up"
              data-track="hero.create_workspace"
              className="brand-button-secondary"
            >
              NOXES for FiveM
            </Link>
            <a
              href="#process"
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-[6px] px-3 text-sm font-medium text-[#9E988E] transition-colors duration-150 hover:text-[#F4F1E9]"
            >
              See workflow <ArrowDownRight aria-hidden="true" className="h-4 w-4 text-[#E83708]" />
            </a>
          </div>

          <ul className="mt-8 grid gap-3 border-t border-[#23262B] pt-5 sm:grid-cols-3" aria-label="NOXES principles">
            {PROMISES.map((promise) => (
              <li key={promise} className="flex items-center gap-2 text-xs text-[#9E988E]">
                <Check aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-[#E83708]" strokeWidth={2.2} />
                <span>{promise}</span>
              </li>
            ))}
          </ul>
        </div>

        {/* Live Product Preview: Prompt Studio & NOXES for FiveM */}
        <div className="overflow-hidden rounded-[8px] border border-[#23262B] bg-[#121417] shadow-[0_2px_8px_rgba(0,0,0,0.35)]">
          <div className="flex items-center justify-between border-b border-[#23262B] bg-[#141619] px-4 py-2.5">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setActiveTab('prompt')}
                className={`rounded-[6px] px-2.5 py-1 text-xs font-medium transition-colors duration-150 ${
                  activeTab === 'prompt'
                    ? 'bg-[#1D2026] text-[#F4F1E9] border border-[#2E323A]'
                    : 'text-[#9E988E] hover:text-[#F4F1E9] border border-transparent'
                }`}
              >
                Prompt Studio
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('fivem')}
                className={`rounded-[6px] px-2.5 py-1 text-xs font-medium transition-colors duration-150 ${
                  activeTab === 'fivem'
                    ? 'bg-[#1D2026] text-[#F4F1E9] border border-[#2E323A]'
                    : 'text-[#9E988E] hover:text-[#F4F1E9] border border-transparent'
                }`}
              >
                NOXES for FiveM
              </button>
            </div>
            <Link
              href={activeTab === 'prompt' ? '/prompt' : '/sign-up'}
              className="inline-flex items-center gap-1 font-mono text-[11px] text-[#E83708] hover:underline"
            >
              {activeTab === 'prompt' ? 'Try live' : 'Open workspace'} <ArrowUpRight size={12} />
            </Link>
          </div>

          {activeTab === 'prompt' ? (
            <div className="p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-medium text-[#9E988E]">Target model preview</span>
                <div className="flex items-center gap-1">
                  {(Object.keys(PROMPT_DEMOS) as DemoKey[]).map((key) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setDemoAi(key)}
                      className={`rounded-[6px] border px-2 py-0.5 text-[11px] font-medium transition-colors duration-150 ${
                        demoAi === key
                          ? 'border-[#E83708] bg-[#E83708]/15 text-[#F4F1E9]'
                          : 'border-[#23262B] bg-[#0B0C0E] text-[#9E988E] hover:text-[#F4F1E9]'
                      }`}
                    >
                      {PROMPT_DEMOS[key].label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="mt-4 rounded-[6px] border border-[#23262B] bg-[#0B0C0E] p-3.5">
                <p className="text-[11px] text-[#68665F]">Rough input</p>
                <p className="mt-1 text-sm text-[#EAE6DC]">{demo.input}</p>
              </div>

              <div className="mt-3 rounded-[6px] border border-[#23262B] bg-[#0B0C0E] p-3.5">
                <div className="flex items-center justify-between border-b border-[#23262B] pb-2">
                  <span className="flex items-center gap-1.5 text-xs font-medium text-[#F4F1E9]">
                    <Sparkles size={12} className="text-[#E83708]" /> Structured for {demo.label}
                  </span>
                  <span className="font-mono text-[11px] text-[#68665F]">Detailed</span>
                </div>
                <pre className="mt-2.5 whitespace-pre-wrap font-mono text-xs leading-6 text-[#D8D3C7]">
                  {demo.output}
                </pre>
              </div>
            </div>
          ) : (
            <div className="p-5">
              <div className="flex items-center justify-between text-xs text-[#9E988E]">
                <span className="flex items-center gap-1.5 font-mono">
                  <FileCode2 size={13} className="text-[#E83708]" /> resources/shop/config.lua
                </span>
                <span className="flex items-center gap-1.5 font-mono text-[11px] text-[#E83708]">
                  <GitBranch size={12} /> Checkpoint a8f3c12
                </span>
              </div>

              <div className="mt-3.5 overflow-hidden rounded-[6px] border border-[#23262B] bg-[#0B0C0E] font-mono text-xs leading-7">
                <div className="flex border-b border-[#23262B]/60 px-3 text-[#68665F]">
                  <span className="w-8 shrink-0">17</span>
                  <span>Config.WeekendMultiplier = true</span>
                </div>
                <div className="flex bg-[#181A1F] px-3 text-[#68665F] line-through">
                  <span className="w-8 shrink-0">18</span>
                  <span>- local discount = 0</span>
                </div>
                <div className="flex bg-[#E83708]/12 px-3 text-[#E83708]">
                  <span className="w-8 shrink-0">18</span>
                  <span>+ local discount = Config.WeekendMultiplier and 0.2 or 0</span>
                </div>
                <div className="flex bg-[#E83708]/12 px-3 text-[#E83708]">
                  <span className="w-8 shrink-0">19</span>
                  <span>+ -- verified against fxmanifest.lua</span>
                </div>
              </div>

              <div className="mt-4 flex items-center justify-between rounded-[6px] border border-[#23262B] bg-[#0B0C0E] px-3.5 py-2.5">
                <span className="text-xs text-[#9E988E]">Files wait for your approval before disk write.</span>
                <span className="rounded-[6px] bg-[#E83708] px-2.5 py-1 text-[11px] font-semibold text-[#0B0C0E]">
                  Ready to review
                </span>
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

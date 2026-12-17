'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ArrowDownRight, ArrowUpRight, Check, FileCode2, GitBranch, Sparkles } from 'lucide-react';
import { LayoutGroup, motion, useReducedMotion } from 'framer-motion';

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
  const reduceMotion = useReducedMotion();

  const ease = [0.16, 1, 0.3, 1] as const;

  return (
    <section
      id="home"
      className="relative overflow-hidden bg-[#0B0C0E] pt-20 pb-12 text-[#F4F1E9] sm:pt-24 sm:pb-16 md:pt-28 md:pb-20"
    >
      <div className="relative z-10 mx-auto grid max-w-7xl items-center gap-8 px-6 sm:gap-10 md:px-10 lg:grid-cols-[0.95fr_1.05fr] lg:gap-12">
        <motion.div
          initial={reduceMotion ? false : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.36, ease }}
          className="max-w-xl"
        >
          <h1 className="font-display text-[clamp(3rem,6vw,5rem)] font-semibold leading-[0.95] tracking-[-0.01em] text-[#F4F1E9]">
            Worlds in motion.
          </h1>

          <p className="mt-5 max-w-lg text-base leading-relaxed text-[#9E988E]">
            Shape a better AI prompt with Prompt Studio. Review changes to your server with NOXES for FiveM. You decide what ships.
          </p>

          <div className="mt-6 flex flex-wrap items-center gap-3 sm:mt-7">
            <Link
              href="/prompt"
              data-track="hero.open_prompt_studio"
              className="group brand-button-primary"
            >
              <Sparkles aria-hidden="true" className="h-4 w-4" />
              Open Prompt Studio
              <ArrowUpRight
                aria-hidden="true"
                className="h-4 w-4 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 motion-reduce:transform-none"
              />
            </Link>
            <Link
              href="/sign-up"
              data-track="hero.create_workspace"
              className="brand-button-secondary"
            >
              Create a FiveM workspace
            </Link>
          </div>
          <a href="#process" className="mt-3 inline-flex min-h-11 items-center gap-2 text-sm text-[#B6B0A4] hover:text-[#F4F1E9]">
            See the workflow <ArrowDownRight size={16} aria-hidden="true" />
          </a>
          <ul className="mt-4 flex flex-wrap gap-x-5 gap-y-2 border-t border-[#414548] pt-4 text-xs text-[#B6B0A4]" aria-label="NOXES principles">
            {['Built for creators', 'Review every diff', 'Checkpoint before apply'].map((promise) => (
              <li key={promise} className="flex items-center gap-1.5"><Check size={13} className="text-[#E83708]" aria-hidden="true" />{promise}</li>
            ))}
          </ul>
        </motion.div>

        {/* Live Product Preview: Prompt Studio & NOXES for FiveM */}
        <LayoutGroup id="hero-preview-group">
          <motion.div
            initial={reduceMotion ? false : { opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.42, delay: reduceMotion ? 0 : 0.08, ease }}
            className="hidden overflow-hidden rounded-[8px] border border-[#23262B] bg-[#121417] shadow-[0_2px_8px_rgba(0,0,0,0.35)] transition-colors duration-200 hover:border-[#414548] lg:block"
          >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#23262B] bg-[#181A1D] px-4 py-2.5">
            <div className="flex items-center gap-1" role="tablist" aria-label="Product preview tabs">
              {(
                [
                  { id: 'prompt', label: 'Prompt Studio' },
                  { id: 'fivem', label: 'NOXES for FiveM' },
                ] as const
              ).map((tab) => {
                const isSelected = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    id={`hero-tab-${tab.id}`}
                    aria-controls={`hero-panel-${tab.id}`}
                    aria-selected={isSelected}
                    onClick={() => setActiveTab(tab.id)}
                    className={`relative min-h-11 whitespace-nowrap rounded-[6px] px-2.5 py-2 text-xs font-medium transition-colors duration-150 sm:px-3 sm:py-1.5 ${
                      isSelected ? 'text-[#F4F1E9]' : 'text-[#9E988E] hover:text-[#F4F1E9]'
                    }`}
                  >
                    {isSelected && (
                      <motion.span
                        layoutId={reduceMotion ? undefined : 'hero-preview-tab'}
                        transition={{ duration: 0.2, ease }}
                        className="absolute inset-0 rounded-[6px] border border-[#414548] bg-[#202326]"
                      />
                    )}
                    <span className="relative z-10">{tab.label}</span>
                  </button>
                );
              })}
            </div>
            <Link
              href={activeTab === 'prompt' ? '/prompt' : '/sign-up'}
              className="group grid shrink-0 whitespace-nowrap font-mono text-xs text-[#E83708] hover:underline"
            >
              {[
                { id: 'prompt', label: 'Open Prompt Studio' },
                { id: 'fivem', label: 'Create a FiveM workspace' },
              ].map((item) => (
                <span key={item.id} aria-hidden={activeTab !== item.id} className={`inline-flex items-center gap-1 [grid-area:1/1] ${activeTab === item.id ? 'visible' : 'invisible'}`}>
                  {item.label}
                  <ArrowUpRight
                    size={12}
                    className="transition-transform duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 motion-reduce:transform-none"
                  />
                </span>
              ))}
            </Link>
          </div>

          {/* Both product panels reserve space so changing tabs never resizes
              the preview, hero, or the sections below it. */}
          <div className="grid">
              <motion.div
                key="tab-prompt"
                id="hero-panel-prompt"
                role="tabpanel"
                aria-labelledby="hero-tab-prompt"
                aria-hidden={activeTab !== 'prompt'}
                initial={false}
                animate={{ opacity: activeTab === 'prompt' ? 1 : 0 }}
                transition={{ duration: reduceMotion ? 0 : 0.15, ease }}
                className={`min-w-0 p-3.5 [grid-area:1/1] sm:p-5 ${activeTab === 'prompt' ? 'visible' : 'invisible pointer-events-none'}`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-medium text-[#9E988E]">Target model preview</span>
                  <div className="flex items-center gap-1">
                    {(Object.keys(PROMPT_DEMOS) as DemoKey[]).map((key) => {
                      const active = demoAi === key;
                      return (
                        <button
                          key={key}
                          type="button"
                          aria-pressed={active}
                          onClick={() => setDemoAi(key)}
                          className={`relative min-h-11 rounded-[6px] border px-2.5 py-2 text-xs font-medium transition-colors duration-150 ${
                            active
                              ? 'border-transparent text-[#F4F1E9]'
                              : 'border-[#23262B] bg-[#0B0C0E] text-[#9E988E] hover:border-[#414548] hover:text-[#F4F1E9]'
                          }`}
                        >
                          {active && (
                            <motion.span
                              layoutId={reduceMotion ? undefined : 'hero-ai-pill'}
                              transition={{ duration: 0.2, ease }}
                              className="absolute inset-0 rounded-[6px] border border-[#E83708] bg-[#E83708]/15"
                            />
                          )}
                          <span className="relative z-10">{PROMPT_DEMOS[key].label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* All samples share a grid cell, reserving the tallest sample. */}
                <div className="grid">
                  {(Object.keys(PROMPT_DEMOS) as DemoKey[]).map((key) => {
                    const demo = PROMPT_DEMOS[key];
                    const active = demoAi === key;
                    return (
                      <motion.div
                        key={key}
                        aria-hidden={!active}
                        initial={false}
                        animate={{ opacity: active ? 1 : 0 }}
                        transition={{ duration: reduceMotion ? 0 : 0.15, ease }}
                        className={`min-w-0 [grid-area:1/1] ${active ? 'visible' : 'invisible pointer-events-none'}`}
                      >
                        <div className="mt-4 rounded-[6px] border border-[#23262B] bg-[#0B0C0E] p-3.5">
                          <p className="text-xs text-[#9E988E]">Rough input</p>
                          <p className="mt-1 text-sm text-[#F4F1E9]">{demo.input}</p>
                        </div>

                        <div className="mt-3 rounded-[6px] border border-[#23262B] bg-[#0B0C0E] p-3.5">
                          <div className="flex items-center justify-between border-b border-[#23262B] pb-2">
                            <span className="flex items-center gap-1.5 text-xs font-medium text-[#F4F1E9]">
                              <Sparkles size={12} className="text-[#E83708]" /> Structured for {demo.label}
                            </span>
                            <span className="font-mono text-xs text-[#9E988E]">Detailed</span>
                          </div>
                          <pre className="mt-2.5 whitespace-pre-wrap break-words font-mono text-xs leading-5 text-[#F4F1E9] [overflow-wrap:anywhere] sm:leading-6">
                            {demo.output}
                          </pre>
                        </div>
                      </motion.div>
                    );
                  })}
                </div>
              </motion.div>
              <motion.div
                key="tab-fivem"
                id="hero-panel-fivem"
                role="tabpanel"
                aria-labelledby="hero-tab-fivem"
                aria-hidden={activeTab !== 'fivem'}
                initial={false}
                animate={{ opacity: activeTab === 'fivem' ? 1 : 0 }}
                transition={{ duration: reduceMotion ? 0 : 0.15, ease }}
                className={`min-w-0 p-3.5 [grid-area:1/1] sm:p-5 ${activeTab === 'fivem' ? 'visible' : 'invisible pointer-events-none'}`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#9E988E]">
                  <span className="flex min-w-0 items-center gap-1.5 font-mono truncate">
                    <FileCode2 size={13} className="shrink-0 text-[#E83708]" />
                    <span className="truncate">resources/shop/config.lua</span>
                  </span>
                  <span className="flex shrink-0 items-center gap-1.5 whitespace-nowrap font-mono text-xs text-[#E83708]">
                    <GitBranch size={12} /> Checkpoint a8f3c12
                  </span>
                </div>

                <div className="mt-3.5 overflow-hidden rounded-[6px] border border-[#23262B] bg-[#0B0C0E] font-mono text-xs leading-7">
                  <div className="flex border-b border-[#23262B]/60 px-3 text-[#9E988E]">
                    <span className="w-8 shrink-0">17</span>
                    <span>Config.WeekendMultiplier = true</span>
                  </div>
                  <div className="flex bg-[#181A1D] px-3 text-[#9E988E] line-through">
                    <span className="w-8 shrink-0">18</span>
                    <span>- local discount = 0</span>
                  </div>
                  <div className="flex bg-[#E83708]/15 px-3 text-[#F4F1E9]">
                    <span className="w-8 shrink-0 text-[#E83708]">18</span>
                    <span><span className="text-[#E83708]">+</span> local discount = Config.WeekendMultiplier and 0.2 or 0</span>
                  </div>
                  <div className="flex bg-[#E83708]/15 px-3 text-[#F4F1E9]">
                    <span className="w-8 shrink-0 text-[#E83708]">19</span>
                    <span><span className="text-[#E83708]">+</span> -- verified against fxmanifest.lua</span>
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-[6px] border border-[#23262B] bg-[#0B0C0E] px-3.5 py-2.5">
                  <span className="text-xs text-[#9E988E]">Files wait for your approval before disk write.</span>
                  <span className="rounded-[6px] border border-[#E83708]/40 bg-[#E83708]/12 px-2.5 py-1 text-xs font-medium text-[#E83708]">
                    Ready to review
                  </span>
                </div>
              </motion.div>
          </div>
          </motion.div>
        </LayoutGroup>
      </div>
    </section>
  );
}

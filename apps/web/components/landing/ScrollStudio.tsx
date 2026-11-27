'use client';

import { useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import { Check, GitBranch, RotateCcw, Search } from 'lucide-react';

const EASE_OUT = [0.23, 1, 0.32, 1] as const;

const STEPS = [
  {
    index: '01',
    title: 'Read',
    body: 'NOXES scans your resource tree and maps manifest dependencies before proposing a single line.',
    status: 'Scanning resources/shop…',
    badge: 'reading',
  },
  {
    index: '02',
    title: 'Propose',
    body: 'A scoped diff is prepared side-by-side so you can inspect every modified line.',
    status: 'Diff staged for review',
    badge: '+2 / -1 lines',
  },
  {
    index: '03',
    title: 'Checkpoint',
    body: 'A Git checkpoint records a clean recovery point before anything touches your server.',
    status: 'Checkpoint a8f3c12 recorded',
    badge: 'rollback ready',
  },
  {
    index: '04',
    title: 'Apply',
    body: 'Changes are written only after you click Approve — never behind your back.',
    status: 'Applied cleanly to disk',
    badge: 'verified',
  },
] as const;

export default function ScrollStudio() {
  const [step, setStep] = useState(1);
  const current = STEPS[step];

  return (
    <MotionConfig reducedMotion="user">
      <section
        id="process"
        className="relative border-t border-[#414548] bg-[#141619] py-20 text-[#F4F1E9] md:py-28"
        aria-labelledby="process-heading"
      >
        <div className="mx-auto grid max-w-7xl items-start gap-10 px-6 md:px-10 lg:grid-cols-[22rem_1fr] lg:gap-12">
          <div>
            <p className="brand-eyebrow">The authoring process</p>
            <h2
              id="process-heading"
              className="brand-display mt-4 text-4xl font-black uppercase leading-[0.94] md:text-6xl"
            >
              You stay at the <span className="text-[#E83708]">controls.</span>
            </h2>
            <p className="mt-4 text-sm leading-relaxed text-[#B6B0A4]">
              Click any stage below to see how NOXES keeps every edit transparent and reversible.
            </p>

            <div className="mt-8 space-y-1.5" role="tablist" aria-label="Authoring workflow steps">
              {STEPS.map((item, index) => {
                const active = index === step;
                return (
                  <button
                    key={item.index}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setStep(index)}
                    className={`w-full rounded-sm border-l-2 px-3.5 py-3 text-left transition-colors duration-150 ${
                      active
                        ? 'border-[#E83708] bg-[#202326] text-[#F4F1E9]'
                        : 'border-[#414548] bg-transparent text-[#68665F] hover:bg-[#181A1D] hover:text-[#B6B0A4]'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="flex items-center gap-3">
                        <span className="font-mono text-[10px]">{item.index}</span>
                        <span className="text-sm font-semibold">{item.title}</span>
                      </span>
                      {index < step && <Check size={14} className="text-[#E83708]" />}
                    </div>
                    {active && (
                      <p className="mt-1.5 pl-7 text-xs leading-relaxed text-[#B6B0A4]">
                        {item.body}
                      </p>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Interactive Workspace Review Preview */}
          <div className="overflow-hidden rounded-sm border border-[#414548] bg-[#181A1D] shadow-[0_24px_70px_rgba(0,0,0,0.35)]">
            <header className="flex h-12 items-center justify-between border-b border-[#414548] bg-[#16181C] px-4">
              <div className="flex items-center gap-2.5">
                <span className="flex h-6 w-6 items-center justify-center rounded-sm bg-[#E83708] text-xs font-black text-[#111315]">
                  N
                </span>
                <span className="text-xs font-semibold text-[#F4F1E9]">NOXES for FiveM · Change Review</span>
              </div>
              <span className="rounded-sm border border-[#414548] bg-[#111315] px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.12em] text-[#E83708]">
                {current.badge}
              </span>
            </header>

            <div className="grid md:grid-cols-[11.5rem_1fr]">
              <nav className="hidden border-r border-[#414548] bg-[#15171A] p-3.5 md:block" aria-label="Workspace navigation">
                <div className="flex items-center gap-2 rounded-sm bg-[#202326] px-2.5 py-2 text-xs text-[#F4F1E9]">
                  <Search className="h-3.5 w-3.5 text-[#E83708]" /> Resources
                </div>
                <div className="mt-1 flex items-center gap-2 px-2.5 py-2 text-xs text-[#68665F]">
                  <GitBranch className="h-3.5 w-3.5" /> Checkpoints
                </div>
                <div className="mt-5 border-t border-[#414548] pt-3.5 font-mono text-[10px] leading-6 text-[#68665F]">
                  <p>resources/</p>
                  <p className="pl-2.5 text-[#B6B0A4]">shop/</p>
                  <p className="pl-5">fxmanifest.lua</p>
                  <p className="pl-5 text-[#F4F1E9]">config.lua</p>
                </div>
              </nav>

              <div className="min-w-0 p-4 md:p-6">
                <div className="flex flex-wrap items-end justify-between gap-3 border-b border-[#414548] pb-3.5">
                  <div>
                    <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#68665F]">
                      resources/shop/config.lua
                    </p>
                    <h3 className="mt-1 text-base font-semibold text-[#F4F1E9]">Review proposed change</h3>
                  </div>
                  <AnimatePresence mode="wait">
                    <motion.span
                      key={current.status}
                      initial={{ opacity: 0, y: 4 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -4 }}
                      transition={{ duration: 0.16, ease: EASE_OUT }}
                      className="font-mono text-[10px] text-[#B6B0A4]"
                    >
                      {current.status}
                    </motion.span>
                  </AnimatePresence>
                </div>

                <div className="mt-4 overflow-hidden rounded-sm border border-[#414548] bg-[#111315] font-mono text-xs leading-7">
                  <div className="flex border-b border-[#414548]/60 px-3 text-[#68665F]">
                    <span className="w-8 shrink-0">18</span>
                    <span>local weekendBonus = false</span>
                  </div>
                  <div
                    className={`flex px-3 transition-colors duration-200 ${
                      step >= 1 ? 'bg-[#202326] text-[#68665F] line-through' : 'text-[#68665F]'
                    }`}
                  >
                    <span className="w-8 shrink-0">19</span>
                    <span>- local discount = 0</span>
                  </div>
                  <div
                    className={`flex px-3 transition-opacity duration-200 ${
                      step >= 1 ? 'bg-[#E83708]/12 text-[#E83708]' : 'text-[#68665F] opacity-35'
                    }`}
                  >
                    <span className="w-8 shrink-0">19</span>
                    <span>+ local discount = weekendEnabled and 0.2 or 0</span>
                  </div>
                  <div
                    className={`flex px-3 transition-opacity duration-200 ${
                      step >= 1 ? 'bg-[#E83708]/12 text-[#E83708]' : 'text-[#68665F] opacity-35'
                    }`}
                  >
                    <span className="w-8 shrink-0">20</span>
                    <span>+ -- staged for human review</span>
                  </div>
                </div>

                {/* 4-column step progress grid */}
                <div className="mt-4 grid grid-cols-2 gap-px overflow-hidden rounded-sm border border-[#414548] bg-[#414548] sm:grid-cols-4">
                  {STEPS.map((item, index) => {
                    const isActive = index === step;
                    const isDone = index < step;
                    return (
                      <button
                        key={item.index}
                        type="button"
                        onClick={() => setStep(index)}
                        className={`p-3 text-left transition-colors ${
                          isActive ? 'bg-[#202326]' : 'bg-[#181A1D] hover:bg-[#1E2125]'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-mono text-[10px] text-[#68665F]">{item.index}</span>
                          {isDone && <Check className="h-3.5 w-3.5 text-[#E83708]" />}
                        </div>
                        <p className={`mt-3 text-xs font-semibold ${isActive ? 'text-[#E83708]' : 'text-[#F4F1E9]'}`}>
                          {item.title}
                        </p>
                      </button>
                    );
                  })}
                </div>

                <footer className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-[#414548] pt-4">
                  <div>
                    <p className="text-xs font-semibold text-[#F4F1E9]">Nothing changes until approval.</p>
                    <p className="mt-0.5 font-mono text-[10px] uppercase tracking-[0.1em] text-[#68665F]">
                      {step >= 2 ? 'Git checkpoint recorded' : 'Awaiting checkpoint'}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {step === STEPS.length - 1 ? (
                      <button
                        type="button"
                        onClick={() => setStep(0)}
                        className="inline-flex items-center gap-1.5 rounded-sm border border-[#414548] bg-[#202326] px-3.5 py-2 text-xs font-semibold text-[#F4F1E9] transition-colors hover:border-[#68665F] active:scale-[0.98]"
                      >
                        <RotateCcw size={13} /> Replay flow
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setStep((s) => Math.min(STEPS.length - 1, s + 1))}
                        className="rounded-sm bg-[#E83708] px-4 py-2 text-xs font-bold text-[#111315] transition-[background-color,transform] hover:bg-[#D43106] active:scale-[0.98]"
                      >
                        {step === 2 ? 'Approve & apply' : 'Next stage →'}
                      </button>
                    )}
                  </div>
                </footer>
              </div>
            </div>
          </div>
        </div>
      </section>
    </MotionConfig>
  );
}

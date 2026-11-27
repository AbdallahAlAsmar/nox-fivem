'use client';

import { useState } from 'react';
import { Check, GitBranch, RotateCcw, Search } from 'lucide-react';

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
    <section
      id="process"
      className="border-t border-[#23262B] bg-[#0B0C0E] py-16 text-[#F4F1E9] md:py-24"
      aria-labelledby="process-heading"
    >
      <div className="mx-auto grid max-w-7xl items-start gap-10 px-6 md:px-10 lg:grid-cols-[22rem_1fr] lg:gap-12">
        <div>
          <h2
            id="process-heading"
            className="text-3xl font-semibold leading-tight tracking-[-0.02em] text-[#F4F1E9] md:text-4xl"
          >
            You stay at the controls.
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-[#9E988E]">
            Select any stage below to see how NOXES keeps every edit transparent and reversible.
          </p>

          <div className="mt-6 space-y-1.5" role="tablist" aria-label="Authoring workflow steps">
            {STEPS.map((item, index) => {
              const active = index === step;
              return (
                <button
                  key={item.index}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setStep(index)}
                  className={`w-full rounded-[6px] border px-3.5 py-3 text-left transition-colors duration-150 ${
                    active
                      ? 'border-[#E83708] bg-[#141619] text-[#F4F1E9]'
                      : 'border-[#23262B] bg-transparent text-[#9E988E] hover:border-[#343942] hover:bg-[#121417] hover:text-[#F4F1E9]'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-3">
                      <span className="font-mono text-xs text-[#68665F]">{item.index}</span>
                      <span className="text-sm font-medium">{item.title}</span>
                    </span>
                    {index < step && <Check size={14} className="text-[#E83708]" />}
                  </div>
                  {active && (
                    <p className="mt-1.5 pl-7 text-xs leading-relaxed text-[#9E988E]">
                      {item.body}
                    </p>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        <div className="overflow-hidden rounded-[8px] border border-[#23262B] bg-[#121417] shadow-[0_2px_8px_rgba(0,0,0,0.3)]">
          <header className="flex h-12 items-center justify-between border-b border-[#23262B] bg-[#141619] px-4">
            <span className="text-xs font-medium text-[#F4F1E9]">NOXES for FiveM · Change Review</span>
            <span className="rounded-[6px] border border-[#23262B] bg-[#0B0C0E] px-2 py-0.5 font-mono text-[11px] text-[#E83708]">
              {current.badge}
            </span>
          </header>

          <div className="grid md:grid-cols-[11.5rem_1fr]">
            <nav className="hidden border-r border-[#23262B] bg-[#0F1114] p-3.5 md:block" aria-label="Workspace navigation">
              <div className="flex items-center gap-2 rounded-[6px] bg-[#1A1D22] px-2.5 py-2 text-xs text-[#F4F1E9]">
                <Search className="h-3.5 w-3.5 text-[#E83708]" /> Resources
              </div>
              <div className="mt-1 flex items-center gap-2 px-2.5 py-2 text-xs text-[#68665F]">
                <GitBranch className="h-3.5 w-3.5" /> Checkpoints
              </div>
              <div className="mt-5 border-t border-[#23262B] pt-3.5 font-mono text-[11px] leading-6 text-[#68665F]">
                <p>resources/</p>
                <p className="pl-2.5 text-[#9E988E]">shop/</p>
                <p className="pl-5">fxmanifest.lua</p>
                <p className="pl-5 text-[#F4F1E9]">config.lua</p>
              </div>
            </nav>

            <div className="min-w-0 p-4 md:p-6">
              <div className="flex flex-wrap items-end justify-between gap-3 border-b border-[#23262B] pb-3.5">
                <div>
                  <p className="font-mono text-[11px] text-[#68665F]">resources/shop/config.lua</p>
                  <h3 className="mt-1 text-base font-semibold text-[#F4F1E9]">Review proposed change</h3>
                </div>
                <span className="font-mono text-[11px] text-[#9E988E]">{current.status}</span>
              </div>

              <div className="mt-4 overflow-hidden rounded-[6px] border border-[#23262B] bg-[#0B0C0E] font-mono text-xs leading-7">
                <div className="flex border-b border-[#23262B]/70 px-3 text-[#68665F]">
                  <span className="w-8 shrink-0">18</span>
                  <span>local weekendBonus = false</span>
                </div>
                <div
                  className={`flex px-3 transition-colors duration-150 ${
                    step >= 1 ? 'bg-[#181A1F] text-[#68665F] line-through' : 'text-[#68665F]'
                  }`}
                >
                  <span className="w-8 shrink-0">19</span>
                  <span>- local discount = 0</span>
                </div>
                <div
                  className={`flex px-3 transition-opacity duration-150 ${
                    step >= 1 ? 'bg-[#E83708]/12 text-[#E83708]' : 'text-[#68665F] opacity-35'
                  }`}
                >
                  <span className="w-8 shrink-0">19</span>
                  <span>+ local discount = weekendEnabled and 0.2 or 0</span>
                </div>
                <div
                  className={`flex px-3 transition-opacity duration-150 ${
                    step >= 1 ? 'bg-[#E83708]/12 text-[#E83708]' : 'text-[#68665F] opacity-35'
                  }`}
                >
                  <span className="w-8 shrink-0">20</span>
                  <span>+ -- staged for human review</span>
                </div>
              </div>

              <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
                {STEPS.map((item, index) => {
                  const isActive = index === step;
                  const isDone = index < step;
                  return (
                    <button
                      key={item.index}
                      type="button"
                      onClick={() => setStep(index)}
                      className={`rounded-[6px] border p-3 text-left transition-colors duration-150 ${
                        isActive
                          ? 'border-[#E83708] bg-[#1A1D22]'
                          : 'border-[#23262B] bg-[#0F1114] hover:border-[#343942]'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-mono text-[10px] text-[#68665F]">{item.index}</span>
                        {isDone && <Check className="h-3.5 w-3.5 text-[#E83708]" />}
                      </div>
                      <p className={`mt-2.5 text-xs font-medium ${isActive ? 'text-[#E83708]' : 'text-[#F4F1E9]'}`}>
                        {item.title}
                      </p>
                    </button>
                  );
                })}
              </div>

              <footer className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-[#23262B] pt-4">
                <div>
                  <p className="text-xs font-medium text-[#F4F1E9]">Nothing changes until approval.</p>
                  <p className="mt-0.5 font-mono text-[11px] text-[#68665F]">
                    {step >= 2 ? 'Git checkpoint recorded' : 'Awaiting checkpoint'}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {step === STEPS.length - 1 ? (
                    <button
                      type="button"
                      onClick={() => setStep(0)}
                      className="inline-flex items-center gap-1.5 rounded-[6px] border border-[#23262B] bg-[#181A1F] px-3.5 py-2 text-xs font-medium text-[#F4F1E9] transition-colors duration-150 hover:border-[#343942]"
                    >
                      <RotateCcw size={13} /> Replay flow
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setStep((s) => Math.min(STEPS.length - 1, s + 1))}
                      className="rounded-[6px] bg-[#E83708] px-4 py-2 text-xs font-semibold text-[#0B0C0E] transition-colors duration-150 hover:bg-[#d43106]"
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
  );
}

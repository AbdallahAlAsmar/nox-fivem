'use client';

import { useEffect, useRef, useState } from 'react';
import { Check, GitBranch, RotateCcw, Search } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';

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
  const [step, setStep] = useState(0);
  const [manualLock, setManualLock] = useState(false);
  const sectionRef = useRef<HTMLElement>(null);
  const reduceMotion = useReducedMotion();
  const ease = [0.16, 1, 0.3, 1] as const;

  useEffect(() => {
    const updateFromScroll = () => {
      const el = sectionRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const vh = window.innerHeight || 800;
      if (rect.bottom < 0 || rect.top > vh) {
        if (manualLock) setManualLock(false);
        return;
      }
      if (manualLock) return;
      const startY = vh * 0.78;
      const totalSpan = Math.max(rect.height + vh * 0.35, 1);
      const raw = (startY - rect.top) / totalSpan;
      if (raw <= 0 || raw >= 1) return;
      const next = Math.min(STEPS.length - 1, Math.floor(raw * STEPS.length));
      setStep((prev) => (prev === next ? prev : next));
    };
    updateFromScroll();
    window.addEventListener('scroll', updateFromScroll, { passive: true });
    document.addEventListener('scroll', updateFromScroll, { passive: true, capture: true });
    return () => {
      window.removeEventListener('scroll', updateFromScroll);
      document.removeEventListener('scroll', updateFromScroll, { capture: true });
    };
  }, [manualLock]);

  const selectStep = (index: number) => {
    setManualLock(true);
    setStep(index);
  };

  const current = STEPS[step];

  return (
    <section
      ref={sectionRef}
      id="process"
      className="border-t border-[#23262B] bg-[#0B0C0E] py-16 text-[#F4F1E9] md:py-24"
      aria-labelledby="process-heading"
    >
      <div className="mx-auto grid max-w-7xl items-start gap-10 px-6 md:px-10 lg:grid-cols-[22rem_1fr] lg:gap-12">
        <motion.div
          initial={reduceMotion ? false : { opacity: 0, y: 12 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.2 }}
          transition={{ duration: 0.35, ease }}
          className="lg:sticky lg:top-24"
        >
          <h2
            id="process-heading"
            className="text-3xl font-semibold leading-tight tracking-[-0.02em] text-[#F4F1E9] md:text-4xl"
          >
            You stay at the controls.
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-[#9E988E]">
            Scroll or select any stage below to see how NOXES keeps every edit transparent and reversible.
          </p>

          <div className="mt-6 space-y-2" role="tablist" aria-label="Authoring workflow steps">
            {STEPS.map((item, index) => {
              const active = index === step;
              return (
                <button
                  key={item.index}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => selectStep(index)}
                  className={`relative w-full overflow-hidden rounded-[6px] border px-3.5 py-3 text-left transition-colors duration-150 ${
                    active
                      ? 'border-[#E83708] bg-[#121417] text-[#F4F1E9]'
                      : 'border-[#23262B] bg-transparent text-[#9E988E] hover:border-[#414548] hover:bg-[#121417] hover:text-[#F4F1E9]'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId={reduceMotion ? undefined : 'studio-active-rail'}
                      transition={{ duration: 0.22, ease }}
                      aria-hidden="true"
                      className="absolute inset-y-0 left-0 w-[3px] bg-[#E83708]"
                    />
                  )}
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-3">
                      <span className={`font-mono text-xs ${active ? 'text-[#E83708]' : 'text-[#9E988E]'}`}>
                        {item.index}
                      </span>
                      <span className="text-sm font-medium">{item.title}</span>
                    </span>
                    {index < step && <Check size={14} className="text-[#E83708]" />}
                  </div>
                  <AnimatePresence initial={false}>
                    {active && (
                      <motion.p
                        initial={reduceMotion ? false : { opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: 'auto' }}
                        exit={reduceMotion ? undefined : { opacity: 0, height: 0 }}
                        transition={{ duration: 0.2, ease }}
                        className="mt-1.5 overflow-hidden pl-7 text-xs leading-relaxed text-[#9E988E]"
                      >
                        {item.body}
                      </motion.p>
                    )}
                  </AnimatePresence>
                </button>
              );
            })}
          </div>
        </motion.div>

        <motion.div
          initial={reduceMotion ? false : { opacity: 0, y: 16 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.15 }}
          transition={{ duration: 0.38, ease }}
          className="overflow-hidden rounded-[8px] border border-[#23262B] bg-[#121417] shadow-[0_2px_8px_rgba(0,0,0,0.3)] transition-colors duration-200 hover:border-[#414548]"
        >
          <header className="flex h-12 items-center justify-between border-b border-[#23262B] bg-[#181A1D] px-4">
            <span className="text-xs font-medium text-[#F4F1E9]">NOXES for FiveM · Change Review</span>
            <AnimatePresence mode="wait">
              <motion.span
                key={current.badge}
                initial={reduceMotion ? false : { opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={reduceMotion ? undefined : { opacity: 0, y: -4 }}
                transition={{ duration: 0.14, ease }}
                className="rounded-[6px] border border-[#23262B] bg-[#0B0C0E] px-2.5 py-0.5 font-mono text-xs text-[#E83708]"
              >
                {current.badge}
              </motion.span>
            </AnimatePresence>
          </header>

          <div className="grid md:grid-cols-[11.5rem_1fr]">
            <nav className="hidden border-r border-[#23262B] bg-[#111315] p-3.5 md:block" aria-label="Workspace navigation">
              <div className="flex items-center gap-2 rounded-[6px] bg-[#202326] px-2.5 py-2 text-xs text-[#F4F1E9]">
                <Search className="h-3.5 w-3.5 text-[#E83708]" /> Resources
              </div>
              <div className="mt-1 flex items-center gap-2 px-2.5 py-2 text-xs text-[#9E988E]">
                <GitBranch className="h-3.5 w-3.5" /> Checkpoints
              </div>
              <div className="mt-5 border-t border-[#23262B] pt-3.5 font-mono text-xs leading-6 text-[#9E988E]">
                <p>resources/</p>
                <p className="pl-2.5 text-[#B6B0A4]">shop/</p>
                <p className="pl-5">fxmanifest.lua</p>
                <p className="pl-5 text-[#F4F1E9]">config.lua</p>
              </div>
            </nav>

            <div className="min-w-0 p-4 md:p-6">
              <div className="flex flex-wrap items-end justify-between gap-3 border-b border-[#23262B] pb-3.5">
                <div>
                  <p className="font-mono text-xs text-[#9E988E]">resources/shop/config.lua</p>
                  <h3 className="mt-1 text-base font-semibold text-[#F4F1E9]">Review proposed change</h3>
                </div>
                <AnimatePresence mode="wait">
                  <motion.span
                    key={current.status}
                    initial={reduceMotion ? false : { opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={reduceMotion ? undefined : { opacity: 0 }}
                    transition={{ duration: 0.14 }}
                    className="font-mono text-xs text-[#9E988E]"
                  >
                    {current.status}
                  </motion.span>
                </AnimatePresence>
              </div>

              <div className="mt-4 overflow-hidden rounded-[6px] border border-[#23262B] bg-[#0B0C0E] font-mono text-xs leading-7">
                <div className="flex border-b border-[#23262B]/70 px-3 text-[#9E988E]">
                  <span className="w-8 shrink-0">18</span>
                  <span>local weekendBonus = false</span>
                </div>
                <div
                  className={`flex px-3 transition-colors duration-150 ${
                    step >= 1 ? 'bg-[#181A1D] text-[#9E988E] line-through' : 'text-[#9E988E]'
                  }`}
                >
                  <span className="w-8 shrink-0">19</span>
                  <span>- local discount = 0</span>
                </div>
                <div
                  className={`flex px-3 transition-opacity duration-200 ${
                    step >= 1 ? 'bg-[#E83708]/15 text-[#F4F1E9]' : 'text-[#9E988E] opacity-35'
                  }`}
                >
                  <span className="w-8 shrink-0 text-[#E83708]">19</span>
                  <span><span className="text-[#E83708]">+</span> local discount = weekendEnabled and 0.2 or 0</span>
                </div>
                <div
                  className={`flex px-3 transition-opacity duration-200 ${
                    step >= 1 ? 'bg-[#E83708]/15 text-[#F4F1E9]' : 'text-[#9E988E] opacity-35'
                  }`}
                >
                  <span className="w-8 shrink-0 text-[#E83708]">20</span>
                  <span><span className="text-[#E83708]">+</span> -- staged for human review</span>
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
                      onClick={() => selectStep(index)}
                      className={`relative rounded-[6px] border p-3 text-left transition-colors duration-150 ${
                        isActive
                          ? 'border-transparent'
                          : 'border-[#23262B] bg-[#111315] hover:border-[#414548]'
                      }`}
                    >
                      {isActive && (
                        <motion.span
                          layoutId={reduceMotion ? undefined : 'studio-stage-pill'}
                          transition={{ duration: 0.22, ease }}
                          className="absolute inset-0 rounded-[6px] border border-[#E83708] bg-[#202326]"
                        />
                      )}
                      <div className="relative z-10 flex items-center justify-between">
                        <span className="font-mono text-xs text-[#9E988E]">{item.index}</span>
                        {isDone && <Check className="h-3.5 w-3.5 text-[#E83708]" />}
                      </div>
                      <p className={`relative z-10 mt-2.5 text-xs font-medium ${isActive ? 'text-[#E83708]' : 'text-[#F4F1E9]'}`}>
                        {item.title}
                      </p>
                    </button>
                  );
                })}
              </div>

              <footer className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-[#23262B] pt-4">
                <div>
                  <p className="text-xs font-medium text-[#F4F1E9]">Nothing changes until approval.</p>
                  <p className="mt-0.5 font-mono text-xs text-[#9E988E]">
                    {step >= 2 ? 'Git checkpoint recorded' : 'Awaiting checkpoint'}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {step === STEPS.length - 1 ? (
                    <button
                      type="button"
                      onClick={() => selectStep(0)}
                      className="inline-flex items-center gap-1.5 rounded-[6px] border border-[#23262B] bg-[#181A1D] px-3.5 py-2 text-xs font-medium text-[#F4F1E9] transition-colors duration-150 hover:border-[#414548]"
                    >
                      <RotateCcw size={13} /> Replay flow
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => selectStep(Math.min(STEPS.length - 1, step + 1))}
                      className="rounded-[6px] bg-[#E83708] px-4 py-2 text-xs font-semibold text-[#0B0C0E] transition-colors duration-150 hover:bg-[#d43106]"
                    >
                      {step === 2 ? 'Approve & apply' : 'Next stage →'}
                    </button>
                  )}
                </div>
              </footer>
            </div>
          </div>
        </motion.div>
      </div>
    </section>
  );
}

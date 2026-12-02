'use client';

import Link from 'next/link';
import { ArrowUpRight, Check, FileCode2, GitBranch, Layers, ScanSearch, Sparkles } from 'lucide-react';
import { motion, useReducedMotion } from 'framer-motion';

const FIVEM_HIGHLIGHTS = [
  { icon: ScanSearch, label: 'Resource-aware context' },
  { icon: Check, label: 'Review diffs before apply' },
  { icon: GitBranch, label: 'Automatic Git checkpoints' },
];

const PROMPT_HIGHLIGHTS = [
  'Basic, Detailed, or Grill me prompt depth',
  'Tailored for ChatGPT, Claude, Antigravity, Lovable & Cursor',
  'Exportable project specs as Markdown ZIP',
];

export default function ProjectsMotion() {
  const reduceMotion = useReducedMotion();
  const ease = [0.16, 1, 0.3, 1] as const;

  return (
    <section
      id="projects"
      className="bg-[#0B0C0E] py-16 text-[#F4F1E9] md:py-24"
      aria-labelledby="projects-heading"
    >
      <div className="mx-auto max-w-7xl px-6 md:px-10">
        <motion.div
          initial={reduceMotion ? false : { opacity: 0, y: 12 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.2 }}
          transition={{ duration: 0.35, ease }}
          className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between"
        >
          <div className="max-w-xl">
            <h2
              id="projects-heading"
              className="text-3xl font-semibold tracking-[-0.02em] text-[#F4F1E9] md:text-4xl"
            >
              One studio. Many worlds.
            </h2>
          </div>
          <p className="max-w-md text-sm leading-relaxed text-[#9E988E]">
            NOXES ships focused software for people who build systems. Every tool is live, verifiable, and built around human control.
          </p>
        </motion.div>

        <div className="mt-10 grid gap-6 lg:grid-cols-2">
          {/* Card 1: NOXES for FiveM */}
          <motion.article
            initial={reduceMotion ? false : { opacity: 0, y: 16 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.15 }}
            transition={{ duration: 0.38, delay: 0, ease }}
            className="group relative flex h-full flex-col justify-between overflow-hidden rounded-[8px] border border-[#23262B] bg-[#121417] p-6 transition-colors duration-150 hover:border-[#414548] md:p-8"
          >
            <span
              aria-hidden="true"
              className="absolute inset-x-0 top-0 h-[2px] origin-left scale-x-0 bg-[#E83708] transition-transform duration-200 ease-out group-hover:scale-x-100 motion-reduce:hidden"
            />
            <div>
              <div className="flex items-center justify-between gap-4">
                <img src="/brand/13_Desktop_App_Icon.png" alt="" aria-hidden="true" width={32} height={32} className="h-8 w-8 rounded-[4px] object-contain" />
                <span className="rounded-[6px] border border-[#E83708]/40 bg-[#E83708]/10 px-2.5 py-1 font-mono text-xs text-[#E83708]">
                  Flagship · FiveM
                </span>
              </div>

              <h3 className="mt-6 text-xl font-semibold tracking-tight text-[#F4F1E9]">
                NOXES for FiveM
              </h3>
              <p className="mt-2.5 text-sm leading-relaxed text-[#9E988E]">
                An AI-assisted server workspace that reads your resources, proposes exact diffs, and creates Git checkpoints before anything touches disk.
              </p>

              <ul className="mt-5 grid gap-2.5 border-t border-[#23262B] pt-4 sm:grid-cols-3">
                {FIVEM_HIGHLIGHTS.map(({ icon: Icon, label }) => (
                  <li key={label} className="flex items-start gap-2 text-xs leading-snug text-[#B6B0A4]">
                    <Icon aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#E83708]" />
                    <span>{label}</span>
                  </li>
                ))}
              </ul>

              <div className="mt-5 rounded-[6px] border border-[#23262B] bg-[#0B0C0E] p-3.5 font-mono text-xs transition-colors duration-150 group-hover:border-[#414548]">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#23262B] pb-2 text-xs text-[#9E988E]">
                  <span className="flex min-w-0 items-center gap-1.5 text-[#9E988E]">
                    <FileCode2 size={13} className="shrink-0 text-[#E83708]" />
                    <span className="truncate">resources/shop/config.lua</span>
                  </span>
                  <span className="shrink-0 text-[#E83708]">Checkpoint ready</span>
                </div>
                <div className="mt-2 space-y-0.5 leading-5">
                  <p className="text-[#9E988E]">- local discount = 0</p>
                  <p className="text-[#E83708]">+ local discount = weekendEnabled and 0.2 or 0</p>
                </div>
              </div>
            </div>

            <div className="mt-6 flex flex-wrap items-center gap-4">
              <Link
                href="/sign-up"
                data-track="projects.fivem_cta"
                className="group/btn brand-button-primary"
              >
                Open FiveM workspace{' '}
                <ArrowUpRight
                  aria-hidden="true"
                  className="h-4 w-4 transition-transform duration-150 group-hover/btn:translate-x-0.5 group-hover/btn:-translate-y-0.5 motion-reduce:transform-none"
                />
              </Link>
              <Link
                href="/projects"
                className="text-sm font-medium text-[#9E988E] transition-colors duration-150 hover:text-[#F4F1E9]"
              >
                View details
              </Link>
            </div>
          </motion.article>

          {/* Card 2: Prompt Studio */}
          <motion.article
            initial={reduceMotion ? false : { opacity: 0, y: 16 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.15 }}
            transition={{ duration: 0.38, delay: reduceMotion ? 0 : 0.08, ease }}
            className="group relative flex h-full flex-col justify-between overflow-hidden rounded-[8px] border border-[#23262B] bg-[#121417] p-6 transition-colors duration-150 hover:border-[#414548] md:p-8"
          >
            <span
              aria-hidden="true"
              className="absolute inset-x-0 top-0 h-[2px] origin-left scale-x-0 bg-[#E83708] transition-transform duration-200 ease-out group-hover:scale-x-100 motion-reduce:hidden"
            />
            <div>
              <div className="flex items-center justify-between gap-4">
                <Sparkles size={20} className="text-[#E83708]" />
                <span className="rounded-[6px] border border-[#23262B] bg-[#181A1D] px-2.5 py-1 font-mono text-xs text-[#F4F1E9]">
                  Live · Free to try
                </span>
              </div>

              <h3 className="mt-6 text-xl font-semibold tracking-tight text-[#F4F1E9]">
                Prompt Studio · Lyra
              </h3>
              <p className="mt-2.5 text-sm leading-relaxed text-[#9E988E]">
                Turn rough thoughts into clear, structured prompts tailored to your target model — with one-click refinements and downloadable project files.
              </p>

              <ul className="mt-5 space-y-2 border-t border-[#23262B] pt-4">
                {PROMPT_HIGHLIGHTS.map((item) => (
                  <li key={item} className="flex items-center gap-2 text-xs text-[#B6B0A4]">
                    <Check aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-[#E83708]" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>

              <div className="mt-5 rounded-[6px] border border-[#23262B] bg-[#0B0C0E] p-3.5 transition-colors duration-150 group-hover:border-[#414548]">
                <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-xs text-[#9E988E]">
                  <span className="flex items-center gap-1.5 text-[#9E988E]">
                    <Layers size={13} className="text-[#E83708]" /> Target references
                  </span>
                  <span>Basic · Detailed · Grill me</span>
                </div>
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {['ChatGPT', 'Claude', 'Antigravity', 'Lovable', 'Cursor'].map((ai, i) => (
                    <span
                      key={ai}
                      className={`rounded-[6px] border px-2.5 py-0.5 text-xs transition-colors duration-150 ${
                        i === 1
                          ? 'border-[#E83708]/60 bg-[#E83708]/12 text-[#F4F1E9]'
                          : 'border-[#23262B] bg-[#121417] text-[#9E988E] group-hover:border-[#414548] group-hover:text-[#B6B0A4]'
                      }`}
                    >
                      {ai}
                    </span>
                  ))}
                </div>
              </div>
            </div>

            <div className="mt-6 flex flex-wrap items-center gap-4">
              <Link
                href="/prompt"
                data-track="projects.prompt_studio_cta"
                className="group/btn brand-button-primary"
              >
                Try Prompt Studio{' '}
                <ArrowUpRight
                  aria-hidden="true"
                  className="h-4 w-4 transition-transform duration-150 group-hover/btn:translate-x-0.5 group-hover/btn:-translate-y-0.5 motion-reduce:transform-none"
                />
              </Link>
              <Link
                href="/ai-studio"
                className="text-sm font-medium text-[#9E988E] transition-colors duration-150 hover:text-[#F4F1E9]"
              >
                Explore AI Studio
              </Link>
            </div>
          </motion.article>
        </div>
      </div>
    </section>
  );
}

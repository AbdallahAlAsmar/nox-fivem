import Link from 'next/link';
import { ArrowUpRight, Check, FileCode2, GitBranch, Layers, ScanSearch, Sparkles } from 'lucide-react';
import ScrollReveal from './ScrollReveal';

const FIVEM_HIGHLIGHTS = [
  { icon: ScanSearch, label: 'Resource-aware context' },
  { icon: Check, label: 'Review diffs before apply' },
  { icon: GitBranch, label: 'Automatic Git checkpoints' },
];

const PROMPT_HIGHLIGHTS = [
  'Basic or Detailed prompt depth',
  'Tailored for ChatGPT, Claude, Antigravity, Lovable & Cursor',
  'Exportable project specs as Markdown ZIP',
];

export default function ProjectsMotion() {
  return (
    <section
      id="projects"
      className="relative overflow-hidden bg-[#111315] py-20 text-[#F4F1E9] md:py-28"
      aria-labelledby="projects-heading"
    >
      <div className="mx-auto max-w-7xl px-6 md:px-10">
        <ScrollReveal className="flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
          <div className="max-w-2xl">
            <p className="brand-eyebrow">Studio Portfolio</p>
            <h2
              id="projects-heading"
              className="brand-display mt-4 text-4xl font-black uppercase tracking-tight text-[#F4F1E9] md:text-6xl"
            >
              One studio. <span className="text-[#E83708]">Many worlds.</span>
            </h2>
          </div>
          <p className="max-w-md text-sm leading-relaxed text-[#B6B0A4] md:text-[15px]">
            NOXES ships focused software for people who build systems. Every tool is live, verifiable, and built around human control.
          </p>
        </ScrollReveal>

        <div className="mt-12 grid gap-6 lg:grid-cols-2">
          {/* Card 1: NOXES for FiveM */}
          <ScrollReveal delay={60}>
            <article className="group flex h-full flex-col justify-between rounded-sm border border-[#414548] bg-[#181A1D] p-7 transition-colors duration-200 hover:border-[#68665F] md:p-9">
              <div>
                <div className="flex items-center justify-between gap-4">
                  <div className="flex h-11 w-11 items-center justify-center rounded-sm border border-[#414548] bg-[#111315]">
                    <img src="/brand/13_Desktop_App_Icon.png" alt="" aria-hidden="true" className="h-6 w-6 object-contain" />
                  </div>
                  <span className="rounded-sm border border-[#E83708]/35 bg-[#E83708]/10 px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.14em] text-[#E83708]">
                    Flagship · FiveM
                  </span>
                </div>

                <p className="mt-7 font-mono text-[10px] uppercase tracking-[0.16em] text-[#68665F]">
                  For FiveM server builders
                </p>
                <h3 className="brand-display mt-1.5 text-3xl font-bold uppercase tracking-tight text-[#F4F1E9] md:text-4xl">
                  NOXES for FiveM
                </h3>
                <p className="mt-3 text-sm leading-relaxed text-[#B6B0A4]">
                  An AI-assisted server workspace that reads your resources, proposes exact diffs, and creates Git checkpoints before anything touches disk.
                </p>

                <ul className="mt-6 grid gap-2.5 border-t border-[#414548]/70 pt-5 sm:grid-cols-3">
                  {FIVEM_HIGHLIGHTS.map(({ icon: Icon, label }) => (
                    <li key={label} className="flex items-start gap-2 text-xs leading-snug text-[#F4F1E9]/85">
                      <Icon aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#E83708]" />
                      <span>{label}</span>
                    </li>
                  ))}
                </ul>

                {/* Compact authentic resource preview */}
                <div className="mt-6 rounded-sm border border-[#414548] bg-[#111315] p-3.5 font-mono text-[11px]">
                  <div className="flex items-center justify-between border-b border-[#414548]/70 pb-2 text-[10px] text-[#68665F]">
                    <span className="flex items-center gap-1.5 text-[#B6B0A4]">
                      <FileCode2 size={12} className="text-[#E83708]" /> resources/shop/config.lua
                    </span>
                    <span className="text-[#E83708]">Checkpoint ready</span>
                  </div>
                  <div className="mt-2 space-y-0.5 leading-5">
                    <p className="text-[#68665F]">- local discount = 0</p>
                    <p className="text-[#E83708]">+ local discount = weekendEnabled and 0.2 or 0</p>
                  </div>
                </div>
              </div>

              <div className="mt-7 flex flex-wrap items-center gap-3">
                <Link
                  href="/sign-up"
                  data-track="projects.fivem_cta"
                  className="brand-button-primary"
                >
                  Open FiveM workspace <ArrowUpRight aria-hidden="true" className="h-4 w-4" />
                </Link>
                <Link
                  href="/projects"
                  className="text-xs font-semibold text-[#B6B0A4] transition-colors hover:text-[#F4F1E9]"
                >
                  View details
                </Link>
              </div>
            </article>
          </ScrollReveal>

          {/* Card 2: Prompt Studio */}
          <ScrollReveal delay={120}>
            <article className="group flex h-full flex-col justify-between rounded-sm border border-[#414548] bg-[#181A1D] p-7 transition-colors duration-200 hover:border-[#68665F] md:p-9">
              <div>
                <div className="flex items-center justify-between gap-4">
                  <div className="flex h-11 w-11 items-center justify-center rounded-sm border border-[#E83708]/40 bg-[#E83708]/10 text-[#E83708]">
                    <Sparkles size={19} />
                  </div>
                  <span className="rounded-sm border border-[#414548] bg-[#202326] px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.14em] text-[#F4F1E9]">
                    Live · Free to try
                  </span>
                </div>

                <p className="mt-7 font-mono text-[10px] uppercase tracking-[0.16em] text-[#68665F]">
                  For anyone writing AI prompts
                </p>
                <h3 className="brand-display mt-1.5 text-3xl font-bold uppercase tracking-tight text-[#F4F1E9] md:text-4xl">
                  Prompt Studio · Lyra
                </h3>
                <p className="mt-3 text-sm leading-relaxed text-[#B6B0A4]">
                  Turn rough thoughts into clear, structured prompts tailored to your target model — with one-click refinements and downloadable project files.
                </p>

                <ul className="mt-6 space-y-2 border-t border-[#414548]/70 pt-5">
                  {PROMPT_HIGHLIGHTS.map((item) => (
                    <li key={item} className="flex items-center gap-2 text-xs text-[#F4F1E9]/85">
                      <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#E83708]" />
                      {item}
                    </li>
                  ))}
                </ul>

                {/* Compact mode/target preview matching Prompt Studio */}
                <div className="mt-6 rounded-sm border border-[#414548] bg-[#111315] p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono text-[#68665F]">
                    <span className="flex items-center gap-1.5 text-[#B6B0A4]">
                      <Layers size={12} className="text-[#E83708]" /> Target references
                    </span>
                    <span>Basic · Detailed</span>
                  </div>
                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    {['ChatGPT', 'Claude', 'Antigravity', 'Lovable', 'Cursor'].map((ai, i) => (
                      <span
                        key={ai}
                        className={`rounded-full border px-2.5 py-0.5 text-[11px] ${
                          i === 1
                            ? 'border-[#E83708]/60 bg-[#E83708]/15 text-[#F4F1E9]'
                            : 'border-[#414548] bg-[#181A1D] text-[#B6B0A4]'
                        }`}
                      >
                        {ai}
                      </span>
                    ))}
                  </div>
                </div>
              </div>

              <div className="mt-7 flex flex-wrap items-center gap-3">
                <Link
                  href="/prompt"
                  data-track="projects.prompt_studio_cta"
                  className="brand-button-primary"
                >
                  Try Prompt Studio <ArrowUpRight aria-hidden="true" className="h-4 w-4" />
                </Link>
                <Link
                  href="/ai-studio"
                  className="text-xs font-semibold text-[#B6B0A4] transition-colors hover:text-[#F4F1E9]"
                >
                  Explore AI Studio
                </Link>
              </div>
            </article>
          </ScrollReveal>
        </div>

        <ScrollReveal className="mt-6" delay={160}>
          <div className="flex flex-col justify-between gap-4 rounded-sm border border-dashed border-[#414548] bg-[#181A1D]/60 px-6 py-5 md:flex-row md:items-center">
            <div>
              <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-[#68665F]">Future offerings</p>
              <p className="mt-1 text-sm font-semibold text-[#F4F1E9]">Authored for what comes next.</p>
            </div>
            <p className="max-w-xl text-xs leading-relaxed text-[#B6B0A4]">
              New NOXES tools expand to additional creator ecosystems only when verified and ready for daily production use.
            </p>
          </div>
        </ScrollReveal>
      </div>
    </section>
  );
}

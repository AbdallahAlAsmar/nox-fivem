import Link from 'next/link';
import { ArrowUpRight, Check, FileCode2, GitBranch, Layers, ScanSearch, Sparkles } from 'lucide-react';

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
      className="bg-[#0B0C0E] py-16 text-[#F4F1E9] md:py-24"
      aria-labelledby="projects-heading"
    >
      <div className="mx-auto max-w-7xl px-6 md:px-10">
        <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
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
        </div>

        <div className="mt-10 grid gap-6 lg:grid-cols-2">
          {/* Card 1: NOXES for FiveM */}
          <article className="flex h-full flex-col justify-between rounded-[8px] border border-[#23262B] bg-[#121417] p-6 transition-colors duration-150 hover:border-[#343942] md:p-8">
            <div>
              <div className="flex items-center justify-between gap-4">
                <img src="/brand/13_Desktop_App_Icon.png" alt="" aria-hidden="true" className="h-8 w-8 rounded-[4px] object-contain" />
                <span className="rounded-[6px] border border-[#E83708]/40 bg-[#E83708]/10 px-2.5 py-1 font-mono text-[11px] text-[#E83708]">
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
                  <li key={label} className="flex items-start gap-2 text-xs leading-snug text-[#D8D3C7]">
                    <Icon aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#E83708]" />
                    <span>{label}</span>
                  </li>
                ))}
              </ul>

              <div className="mt-5 rounded-[6px] border border-[#23262B] bg-[#0B0C0E] p-3.5 font-mono text-[11px]">
                <div className="flex items-center justify-between border-b border-[#23262B] pb-2 text-[11px] text-[#68665F]">
                  <span className="flex items-center gap-1.5 text-[#9E988E]">
                    <FileCode2 size={13} className="text-[#E83708]" /> resources/shop/config.lua
                  </span>
                  <span className="text-[#E83708]">Checkpoint ready</span>
                </div>
                <div className="mt-2 space-y-0.5 leading-5">
                  <p className="text-[#68665F]">- local discount = 0</p>
                  <p className="text-[#E83708]">+ local discount = weekendEnabled and 0.2 or 0</p>
                </div>
              </div>
            </div>

            <div className="mt-6 flex flex-wrap items-center gap-4">
              <Link
                href="/sign-up"
                data-track="projects.fivem_cta"
                className="brand-button-primary"
              >
                Open FiveM workspace <ArrowUpRight aria-hidden="true" className="h-4 w-4" />
              </Link>
              <Link
                href="/projects"
                className="text-sm font-medium text-[#9E988E] transition-colors duration-150 hover:text-[#F4F1E9]"
              >
                View details
              </Link>
            </div>
          </article>

          {/* Card 2: Prompt Studio */}
          <article className="flex h-full flex-col justify-between rounded-[8px] border border-[#23262B] bg-[#121417] p-6 transition-colors duration-150 hover:border-[#343942] md:p-8">
            <div>
              <div className="flex items-center justify-between gap-4">
                <Sparkles size={20} className="text-[#E83708]" />
                <span className="rounded-[6px] border border-[#23262B] bg-[#181A1F] px-2.5 py-1 font-mono text-[11px] text-[#F4F1E9]">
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
                  <li key={item} className="flex items-center gap-2 text-xs text-[#D8D3C7]">
                    <Check aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-[#E83708]" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>

              <div className="mt-5 rounded-[6px] border border-[#23262B] bg-[#0B0C0E] p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] text-[#68665F]">
                  <span className="flex items-center gap-1.5 text-[#9E988E]">
                    <Layers size={13} className="text-[#E83708]" /> Target references
                  </span>
                  <span>Basic · Detailed</span>
                </div>
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {['ChatGPT', 'Claude', 'Antigravity', 'Lovable', 'Cursor'].map((ai, i) => (
                    <span
                      key={ai}
                      className={`rounded-[6px] border px-2.5 py-0.5 text-[11px] ${
                        i === 1
                          ? 'border-[#E83708]/60 bg-[#E83708]/12 text-[#F4F1E9]'
                          : 'border-[#23262B] bg-[#121417] text-[#9E988E]'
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
                className="brand-button-primary"
              >
                Try Prompt Studio <ArrowUpRight aria-hidden="true" className="h-4 w-4" />
              </Link>
              <Link
                href="/ai-studio"
                className="text-sm font-medium text-[#9E988E] transition-colors duration-150 hover:text-[#F4F1E9]"
              >
                Explore AI Studio
              </Link>
            </div>
          </article>
        </div>
      </div>
    </section>
  );
}

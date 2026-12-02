'use client';

import Link from 'next/link';
import { ArrowRight, Check, Sparkles } from 'lucide-react';
import LandingFooter from '@/components/landing/LandingFooter';
import LandingNav from '@/components/landing/LandingNav';

const promptCapabilities = [
  'Shape a rough thought into a structured prompt with role, context, and output format',
  'Use Basic, Detailed, or Grill me interview mode tailored to ChatGPT, Claude, Antigravity, Lovable, or Cursor',
  'Keep a searchable history and download supporting Markdown project specs when signed in',
];

export default function AIStudio() {
  return (
    <div className="min-h-screen bg-[#0B0C0E] text-[#F4F1E9]">
      <LandingNav />

      <main className="pt-16">
        <section className="border-b border-[#23262B] bg-[#0B0C0E]">
          <div className="mx-auto max-w-7xl px-6 py-16 md:px-10 md:py-24">
            <h1 className="text-4xl font-semibold leading-[1.08] tracking-[-0.03em] text-[#F4F1E9] sm:text-5xl">
              AI Studio
            </h1>
            <p className="mt-4 max-w-2xl text-base leading-relaxed text-[#9E988E]">
              Focused tools that turn rough thinking into structured, usable prompts and specifications.
            </p>
            <div className="mt-7 flex flex-wrap items-center gap-4">
              <Link href="/prompt" className="brand-button-primary">
                Open Prompt Studio <ArrowRight aria-hidden="true" className="h-4 w-4" />
              </Link>
              <Link href="/projects" className="brand-button-secondary">
                View all NOXES projects
              </Link>
            </div>
          </div>
        </section>

        <section aria-labelledby="available-tools" className="mx-auto max-w-7xl px-6 py-16 md:px-10 md:py-20">
          <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
            <h2 id="available-tools" className="text-2xl font-semibold tracking-tight text-[#F4F1E9] md:text-3xl">
              Available now
            </h2>
            <p className="text-xs text-[#9E988E]">1 live tool · Additional tools ship only when verified</p>
          </div>

          <Link
            href="/prompt"
            className="mt-8 block rounded-[8px] border border-[#23262B] bg-[#121417] p-6 transition-colors duration-150 hover:border-[#343942] md:p-8"
          >
            <div className="flex flex-col gap-6 md:flex-row md:items-start md:justify-between">
              <div className="max-w-2xl">
                <div className="flex flex-wrap items-center gap-3">
                  <Sparkles aria-hidden="true" className="h-5 w-5 text-[#E83708]" />
                  <span className="rounded-[6px] border border-[#E83708]/40 bg-[#E83708]/10 px-2.5 py-0.5 font-mono text-xs text-[#E83708]">
                    Live · Free to try
                  </span>
                </div>
                <h3 className="mt-5 text-xl font-semibold tracking-tight text-[#F4F1E9] md:text-2xl">
                  Prompt Studio · Lyra
                </h3>
                <p className="mt-2.5 text-sm leading-relaxed text-[#9E988E]">
                  Turn a rough idea into a clear, structured prompt you can refine and keep. Lyra grills your blind spots and formats the result for your target AI.
                </p>
                <ul className="mt-5 space-y-2.5 border-t border-[#23262B] pt-4">
                  {promptCapabilities.map((item) => (
                    <li key={item} className="flex items-start gap-2.5 text-sm leading-6 text-[#EAE6DC]">
                      <Check aria-hidden="true" className="mt-1 h-4 w-4 shrink-0 text-[#E83708]" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <span className="inline-flex min-h-[40px] shrink-0 items-center gap-2 text-sm font-semibold text-[#E83708]">
                Open tool <ArrowRight aria-hidden="true" className="h-4 w-4" />
              </span>
            </div>
          </Link>
        </section>
      </main>

      <LandingFooter />
    </div>
  );
}

import Link from 'next/link';
import { ArrowRight, Sparkles } from 'lucide-react';

export default function GetStarted() {
  return (
    <section
      id="get-started"
      className="relative overflow-hidden border-t border-[#414548] bg-[#111315] py-20 text-[#F4F1E9] md:py-24"
      aria-labelledby="get-started-heading"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-24 top-0 h-72 w-72 rounded-full bg-[#E83708]/8 blur-[120px]"
      />
      <div className="relative mx-auto flex max-w-7xl flex-col gap-8 px-6 md:px-10 lg:flex-row lg:items-end lg:justify-between">
        <div className="max-w-2xl">
          <p className="brand-eyebrow">Built for creators. Not consumers.</p>
          <h2
            id="get-started-heading"
            className="brand-display mt-4 text-4xl font-black uppercase tracking-tight text-[#F4F1E9] md:text-5xl"
          >
            Shape systems. Tell stories. Move worlds.
          </h2>
          <p className="mt-4 max-w-xl text-sm leading-relaxed text-[#B6B0A4] md:text-base">
            Start structuring prompts immediately in Prompt Studio, or create a workspace to connect your FiveM server.
          </p>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-3">
          <Link
            href="/prompt"
            data-track="cta.open_prompt_studio"
            className="brand-button-primary"
          >
            <Sparkles aria-hidden="true" className="h-4 w-4" />
            Open Prompt Studio
          </Link>
          <Link
            href="/sign-up"
            data-track="cta.create_workspace"
            className="brand-button-secondary"
          >
            Create FiveM workspace <ArrowRight aria-hidden="true" className="h-4 w-4" />
          </Link>
        </div>
      </div>
    </section>
  );
}

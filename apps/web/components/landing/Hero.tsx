import Link from 'next/link';
import { ArrowDownRight, ArrowUpRight, Check, Sparkles } from 'lucide-react';
import HeroTerrainCanvas from './HeroTerrainCanvas';

const PROMISES = ['Built for creators', 'Review every diff', 'Checkpoint before apply'];

export default function Hero() {
  return (
    <section
      id="home"
      className="relative bg-[#0B0C0E] pt-24 pb-16 text-[#F4F1E9] md:pt-28 md:pb-20"
    >
      <div className="mx-auto grid max-w-7xl items-center gap-10 px-6 md:px-10 lg:grid-cols-2 lg:gap-12">
        <div className="max-w-xl">
          <h1 className="text-4xl font-semibold leading-[1.08] tracking-[-0.03em] text-[#F4F1E9] sm:text-5xl lg:text-[3.5rem]">
            Worlds in motion.
          </h1>

          <p className="mt-5 max-w-lg text-base leading-relaxed text-[#9E988E]">
            Complexity moves. Clarity is authored. NOXES builds creator-first software — from{' '}
            <strong className="font-medium text-[#F4F1E9]">NOXES for FiveM</strong> to{' '}
            <strong className="font-medium text-[#F4F1E9]">Prompt Studio</strong> — keeping every decision in your hands.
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

        <div className="overflow-hidden rounded-[8px] border border-[#23262B] bg-[#0B0C0E] shadow-[0_2px_8px_rgba(0,0,0,0.35)]">
          <div className="flex items-center justify-between border-b border-[#23262B] bg-[#121417] px-4 py-2.5">
            <span className="font-mono text-xs text-[#F4F1E9]">Echo Terrain</span>
            <span className="font-mono text-[11px] text-[#9E988E]">Drag to orbit</span>
          </div>

          <div className="h-[340px] w-full sm:h-[400px] lg:h-[440px]">
            <HeroTerrainCanvas />
          </div>

          <div className="flex items-center justify-between border-t border-[#23262B] bg-[#121417] px-4 py-2 font-mono text-[11px] text-[#68665F]">
            <span>3D wireframe mesh</span>
            <span>Built for creators</span>
          </div>
        </div>
      </div>
    </section>
  );
}

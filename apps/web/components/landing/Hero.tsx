import Link from 'next/link';
import { ArrowDownRight, ArrowUpRight, Check, Sparkles } from 'lucide-react';
import SplitText from '@/components/react-bits/SplitText';
import HeroTerrainCanvas from './HeroTerrainCanvas';

const PROMISES = ['Built for creators', 'Review every diff', 'Checkpoint before apply'];

export default function Hero() {
  return (
    <section
      id="home"
      className="relative overflow-hidden bg-[#E2DCCE] pt-24 pb-16 text-[#111315] md:pt-28 md:pb-20"
    >
      {/* Subtle architectural paper grid */}
      <div aria-hidden="true" className="noxes-hero-grid pointer-events-none absolute inset-0 opacity-45" />

      <div className="relative mx-auto grid max-w-7xl items-center gap-10 px-6 md:px-10 lg:grid-cols-[1.02fr_0.98fr] lg:gap-12">
        <div className="max-w-xl">
          <p className="noxes-dark-eyebrow">NOXES · Studio for digital worlds</p>

          <SplitText
            tag="h1"
            text="Worlds in motion."
            splitBy="words"
            trigger="load"
            duration={0.7}
            stagger={0.055}
            className="brand-display mt-5 block text-[clamp(3.5rem,7vw,6.25rem)] font-black leading-[0.88] tracking-[-0.03em] text-[#111315]"
          />

          <p className="mt-5 max-w-lg text-base leading-relaxed text-[#383A39] md:text-[17px]">
            Complexity moves. Clarity is authored. NOXES builds creator-first tools — from{' '}
            <strong className="font-semibold text-[#111315]">NOXES for FiveM</strong> to{' '}
            <strong className="font-semibold text-[#111315]">Prompt Studio</strong> — keeping every decision in your hands.
          </p>

          <div className="mt-7 flex flex-wrap items-center gap-3">
            <Link
              href="/prompt"
              data-track="hero.open_prompt_studio"
              className="noxes-dark-button-primary"
            >
              <Sparkles aria-hidden="true" className="h-4 w-4" />
              Open Prompt Studio
              <ArrowUpRight aria-hidden="true" className="h-4 w-4" />
            </Link>
            <Link
              href="/sign-up"
              data-track="hero.create_workspace"
              className="noxes-dark-button-secondary"
            >
              NOXES for FiveM
            </Link>
            <a
              href="#process"
              className="inline-flex min-h-[44px] items-center gap-1.5 px-3 text-sm font-semibold text-[#383A39] transition-colors hover:text-[#111315]"
            >
              See workflow <ArrowDownRight aria-hidden="true" className="h-4 w-4 text-[#E83708]" />
            </a>
          </div>

          <ul className="mt-8 grid gap-3 border-t border-[#B6B0A4] pt-5 sm:grid-cols-3" aria-label="NOXES principles">
            {PROMISES.map((promise) => (
              <li key={promise} className="flex items-center gap-2 text-xs font-medium text-[#383A39]">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-sm border border-[#E83708] bg-[#E83708]/10 text-[#E83708]">
                  <Check aria-hidden="true" className="h-3 w-3" strokeWidth={2.5} />
                </span>
                {promise}
              </li>
            ))}
          </ul>
        </div>

        {/* Live Echo Terrain & Orbital World Engine Stage (inspired by Noxes-Studio Mockup & Hero) */}
        <div className="relative">
          <div className="noxes-hero-object relative h-[380px] w-full overflow-hidden rounded-sm border border-[#414548] bg-[#111315] shadow-[0_28px_70px_rgba(17,19,21,0.26)] sm:h-[440px] lg:h-[500px]">
            <div className="absolute inset-x-0 top-0 z-10 flex items-center justify-between border-b border-white/10 bg-[#111315]/85 px-4 py-2.5 backdrop-blur-md">
              <div className="flex items-center gap-2.5">
                <span className="h-2 w-2 rounded-full bg-[#E83708]" />
                <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-[#F4F1E9]">
                  Echo Terrain · Signal Mesh
                </span>
              </div>
              <span className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.14em] text-[#E83708]">
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#E83708]" />
                Interactive 3D
              </span>
            </div>

            {/* Subtle background glow behind the Three.js terrain */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_55%_48%,rgba(232,55,8,0.12),transparent_62%)]"
            />

            <HeroTerrainCanvas />

            <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 flex items-center justify-between border-t border-white/10 bg-[#111315]/80 px-4 py-2.5 font-mono text-[10px] uppercase tracking-[0.14em] text-[#B6B0A4] backdrop-blur-sm">
              <span>Move cursor to orbit</span>
              <span className="text-[#F4F1E9]">Built for creators</span>
              <span className="hidden text-[#E83708] sm:inline">NOXES / 01</span>
            </div>
          </div>
        </div>
      </div>

      <div className="absolute bottom-0 left-0 right-0 h-px bg-[#B6B0A4]" aria-hidden="true" />
    </section>
  );
}

import type { Metadata } from 'next';
import LandingFooter from '@/components/landing/LandingFooter';
import LandingNav from '@/components/landing/LandingNav';
import Projects from '@/components/landing/Projects';

export const metadata: Metadata = {
  title: 'Projects',
  description: 'Explore live software built by NOXES — NOXES for FiveM and Prompt Studio.',
  openGraph: {
    title: 'NOXES Projects',
    description: 'Creator-first tools for building digital worlds.',
  },
};

export default function ProjectsPage() {
  return (
    <div className="min-h-screen bg-[#0B0C0E] text-[#F4F1E9]">
      <LandingNav />
      <main className="pt-16">
        <section className="border-b border-[#23262B] bg-[#0B0C0E] px-6 py-16 md:px-10 md:py-24">
          <div className="mx-auto max-w-7xl">
            <h1 className="max-w-3xl text-4xl font-semibold leading-[1.1] tracking-[-0.03em] text-[#F4F1E9] md:text-5xl">
              NOXES projects, in one place.
            </h1>
            <p className="mt-4 max-w-2xl text-base leading-relaxed text-[#9E988E]">
              Every live product built under NOXES — built around human review, clear architecture, and zero hidden automation.
            </p>
          </div>
        </section>
        <Projects />
      </main>
      <LandingFooter />
    </div>
  );
}

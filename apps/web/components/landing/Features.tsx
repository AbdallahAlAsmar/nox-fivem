import { FileSearch2, GitBranch, ScanLine, ShieldCheck } from 'lucide-react';
import ScrollReveal from './ScrollReveal';

const PRINCIPLES = [
  {
    icon: ShieldCheck,
    index: '01',
    title: 'Human authorship',
    body: 'AI proposes changes for you to inspect. Nothing touches disk or ships until you approve it.',
  },
  {
    icon: GitBranch,
    index: '02',
    title: 'Built-in rollback',
    body: 'Every approved FiveM change records a Git checkpoint first so you can trace and revert anytime.',
  },
  {
    icon: FileSearch2,
    index: '03',
    title: 'Resource-aware context',
    body: 'NOXES scans manifests and Lua dependencies so suggestions match how your server is actually structured.',
  },
  {
    icon: ScanLine,
    index: '04',
    title: 'Deliberate clarity',
    body: 'Built for creators who run real worlds — clean diffs, structured prompts, and zero hidden magic.',
  },
];

export default function Features() {
  return (
    <section
      id="principles"
      className="relative border-t border-[#B6B0A4] bg-[#E2DCCE] py-20 text-[#111315] md:py-28"
      aria-labelledby="principles-heading"
    >
      <div className="mx-auto max-w-7xl px-6 md:px-10">
        <ScrollReveal className="flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
          <div className="max-w-2xl">
            <p className="noxes-dark-eyebrow">Operating Principles</p>
            <h2
              id="principles-heading"
              className="brand-display mt-4 text-4xl font-black uppercase tracking-tight text-[#111315] md:text-6xl"
            >
              Build with a <span className="text-[#E83708]">clear signal.</span>
            </h2>
          </div>
          <p className="max-w-md text-sm leading-relaxed text-[#383A39] md:text-[15px]">
            Complexity moves. Clarity is authored. NOXES turns complex server and AI workflows into steps you can see, question, and own.
          </p>
        </ScrollReveal>

        <div className="mt-12 grid gap-px overflow-hidden rounded-sm border border-[#B6B0A4] bg-[#B6B0A4] sm:grid-cols-2 lg:grid-cols-4">
          {PRINCIPLES.map(({ icon: Icon, index, title, body }, featureIndex) => (
            <ScrollReveal key={index} delay={featureIndex * 70} className="h-full">
              <article className="group flex h-full flex-col bg-[#F4F1E9] p-6 transition-colors duration-200 hover:bg-[#EAE5D9] md:p-7">
                <div className="flex items-center justify-between">
                  <span className="flex h-10 w-10 items-center justify-center rounded-sm border border-[#E83708]/35 bg-[#E83708]/10 text-[#E83708]">
                    <Icon aria-hidden="true" className="h-5 w-5" strokeWidth={1.8} />
                  </span>
                  <span className="font-mono text-[11px] tracking-[0.16em] text-[#68665F]">{index}</span>
                </div>
                <h3 className="mt-10 text-base font-semibold tracking-tight text-[#111315]">{title}</h3>
                <p className="mt-2.5 text-sm leading-relaxed text-[#383A39]">{body}</p>
                <span aria-hidden="true" className="mt-6 block h-px w-8 bg-[#E83708] transition-all duration-300 group-hover:w-full" />
              </article>
            </ScrollReveal>
          ))}
        </div>
      </div>
    </section>
  );
}

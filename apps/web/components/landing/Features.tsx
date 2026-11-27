import { FileSearch2, GitBranch, ScanLine, ShieldCheck } from 'lucide-react';

const PRINCIPLES = [
  {
    icon: ShieldCheck,
    title: 'Human authorship',
    body: 'AI proposes changes for you to inspect. Nothing touches disk or ships until you approve it.',
  },
  {
    icon: GitBranch,
    title: 'Built-in rollback',
    body: 'Every approved FiveM change records a Git checkpoint first so you can trace and revert anytime.',
  },
  {
    icon: FileSearch2,
    title: 'Resource-aware context',
    body: 'NOXES scans manifests and Lua dependencies so suggestions match how your server is actually structured.',
  },
  {
    icon: ScanLine,
    title: 'Deliberate clarity',
    body: 'Built for creators who run real worlds — clean diffs, structured prompts, and zero hidden magic.',
  },
];

export default function Features() {
  return (
    <section
      id="principles"
      className="border-t border-[#23262B] bg-[#0B0C0E] py-16 text-[#F4F1E9] md:py-24"
      aria-labelledby="principles-heading"
    >
      <div className="mx-auto max-w-7xl px-6 md:px-10">
        <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <h2
            id="principles-heading"
            className="text-3xl font-semibold tracking-[-0.02em] text-[#F4F1E9] md:text-4xl"
          >
            Build with a clear signal.
          </h2>
          <p className="max-w-md text-sm leading-relaxed text-[#9E988E]">
            Complexity moves. Clarity is authored. NOXES turns complex server and AI workflows into steps you can see, question, and own.
          </p>
        </div>

        <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {PRINCIPLES.map(({ icon: Icon, title, body }) => (
            <article
              key={title}
              className="flex h-full flex-col rounded-[8px] border border-[#23262B] bg-[#121417] p-6 transition-colors duration-150 hover:border-[#343942]"
            >
              <Icon aria-hidden="true" className="h-5 w-5 text-[#E83708]" strokeWidth={1.8} />
              <h3 className="mt-6 text-base font-semibold text-[#F4F1E9]">{title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-[#9E988E]">{body}</p>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

'use client';

import { FileSearch2, GitBranch, ScanLine, ShieldCheck } from 'lucide-react';
import { motion, useReducedMotion } from 'framer-motion';

const PRINCIPLES = [
  {
    icon: ShieldCheck,
    title: 'Human authorship',
    body: 'AI proposes changes for you to inspect. Nothing touches disk or ships until you approve it.',
  },
  {
    icon: GitBranch,
    title: 'Built-in rollback',
    body: 'Approved FiveM changes create Git checkpoints. Restore the latest change from Changes when its files still match the applied version.',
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
  const reduceMotion = useReducedMotion();
  const ease = [0.16, 1, 0.3, 1] as const;

  return (
    <section
      id="principles"
      className="border-t border-[#23262B] bg-[#0B0C0E] py-12 text-[#F4F1E9] sm:py-16 md:py-24"
      aria-labelledby="principles-heading"
    >
      <div className="mx-auto max-w-7xl px-6 md:px-10">
        <motion.div
          initial={reduceMotion ? false : { opacity: 0, y: 12 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.2 }}
          transition={{ duration: 0.35, ease }}
          className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between"
        >
          <h2
            id="principles-heading"
            className="font-display text-4xl font-semibold leading-none tracking-[-0.01em] text-[#F4F1E9] md:text-5xl"
          >
            Build with a clear signal.
          </h2>
          <p className="max-w-md text-sm leading-relaxed text-[#9E988E]">
            Complexity moves. Clarity is authored. NOXES turns complex server and AI workflows into steps you can see, question, and own.
          </p>
        </motion.div>

        <div className="mt-8 grid gap-3 sm:mt-10 sm:grid-cols-2 sm:gap-4 lg:grid-cols-4">
          {PRINCIPLES.map(({ icon: Icon, title, body }, idx) => (
            <motion.article
              key={title}
              initial={reduceMotion ? false : { opacity: 0, y: 14 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.15 }}
              transition={{ duration: 0.34, delay: reduceMotion ? 0 : idx * 0.06, ease }}
              className="group relative flex h-full flex-row items-start gap-4 overflow-hidden rounded-[8px] border border-[#23262B] bg-[#121417] p-4 transition-colors duration-150 hover:border-[#414548] hover:bg-[#181A1D] sm:flex-col sm:p-6"
            >
              <span
                aria-hidden="true"
                className="absolute inset-x-0 top-0 h-[2px] origin-left scale-x-0 bg-[#E83708] transition-transform duration-200 ease-out group-hover:scale-x-100 motion-reduce:hidden"
              />
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[6px] border border-[#E83708]/25 bg-[#E83708]/10 text-[#E83708] transition-colors duration-150 group-hover:border-[#E83708]/50 group-hover:bg-[#E83708]/15">
                <Icon aria-hidden="true" className="h-5 w-5" strokeWidth={1.8} />
              </div>
              <div className="min-w-0">
                <h3 className="text-base font-semibold text-[#F4F1E9] sm:mt-6">{title}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-[#9E988E] sm:mt-2">{body}</p>
              </div>
            </motion.article>
          ))}
        </div>
      </div>
    </section>
  );
}

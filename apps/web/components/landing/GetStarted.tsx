'use client';

import Link from 'next/link';
import { ArrowRight, Sparkles } from 'lucide-react';
import { motion, useReducedMotion } from 'framer-motion';

export default function GetStarted() {
  const reduceMotion = useReducedMotion();
  const ease = [0.16, 1, 0.3, 1] as const;

  return (
    <section
      id="get-started"
      className="border-t border-[#23262B] bg-[#0B0C0E] py-12 text-[#F4F1E9] sm:py-16 md:py-20"
      aria-labelledby="get-started-heading"
    >
      <motion.div
        initial={reduceMotion ? false : { opacity: 0, y: 12 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: 0.2 }}
        transition={{ duration: 0.35, ease }}
        className="mx-auto flex max-w-7xl flex-col gap-6 px-6 md:px-10 lg:flex-row lg:items-end lg:justify-between"
      >
        <div className="max-w-2xl">
          <h2
            id="get-started-heading"
            className="font-display text-4xl font-semibold leading-none tracking-[-0.01em] text-[#F4F1E9] md:text-5xl"
          >
            Shape systems. Tell stories. Move worlds.
          </h2>
          <p className="mt-3 max-w-xl text-sm leading-relaxed text-[#9E988E] md:text-base">
            Open Prompt Studio, or create a workspace to connect a FiveM server.
          </p>
        </div>

        <div className="flex w-full flex-col items-stretch gap-3 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center">
          <Link
            href="/prompt"
            data-track="cta.open_prompt_studio"
            className="group w-full brand-button-primary sm:w-auto"
          >
            <Sparkles aria-hidden="true" className="h-4 w-4" />
            Open Prompt Studio
          </Link>
          <Link
            href="/sign-up"
            data-track="cta.create_workspace"
            className="group w-full brand-button-secondary sm:w-auto"
          >
            Create a FiveM workspace{' '}
            <ArrowRight
              aria-hidden="true"
              className="h-4 w-4 transition-transform duration-150 group-hover:translate-x-0.5 motion-reduce:transform-none"
            />
          </Link>
        </div>
      </motion.div>
    </section>
  );
}

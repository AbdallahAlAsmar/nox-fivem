import { ArrowUpRight } from 'lucide-react';
import Link from 'next/link';
import LandingFooter from '@/components/landing/LandingFooter';
import LandingNav from '@/components/landing/LandingNav';

export const metadata = {
  title: 'Help & Support',
  description: 'Getting started with NOXES, Prompt Studio, and FiveM workspaces.',
};

const HELP_TOPICS = [
  {
    title: 'Set up a FiveM workspace',
    body: 'Create a workspace, add a server, then pair the NOXES agent with your server-data folder. The dashboard’s setup guide walks through pairing and connection status.',
  },
  {
    title: 'What does Lyra do?',
    body: 'Lyra guides you from a rough idea to a structured prompt for your target model. Choose Basic, Detailed, or Grill me depth, then refine or export your project notes.',
  },
  {
    title: 'How are server changes applied?',
    body: 'NOXES presents proposed file changes for review. You choose whether to approve them, and a Git checkpoint is created before an approved change is applied.',
  },
  {
    title: 'How do I restore an applied change?',
    body: 'Open Dashboard → Changes, expand an applied item, and choose Restore checkpoint. NOXES restores only when the files still match that change, there are no other workspace edits, and no newer checkpoint exists. The connected agent records the result in the change history.',
  },
];

export default function HelpPage() {
  return (
    <div className="relative isolate min-h-screen bg-[#0B0C0E] text-[#F4F1E9]">
      <LandingNav />
      <main className="relative z-10 px-6 pb-16 pt-24 sm:pt-28 md:px-10 md:pb-24">
        <div className="mx-auto max-w-5xl">
          <header className="max-w-2xl">
            <h1 className="text-3xl font-semibold tracking-[-0.03em] text-[#F4F1E9] sm:text-4xl">
              Help with NOXES.
            </h1>
            <p className="mt-4 max-w-xl text-base leading-relaxed text-[#9E988E]">
              Quick answers for Prompt Studio and FiveM workspaces. Setup guides are in Docs after you sign in.
            </p>
          </header>

          <section aria-label="Help topics" className="mt-10 grid gap-x-10 sm:mt-14 md:grid-cols-2">
            {HELP_TOPICS.map(({ title, body }) => (
              <article key={title} className="border-t border-[#23262B] py-5 sm:py-6">
                <h2 className="text-lg font-semibold tracking-tight text-[#F4F1E9]">{title}</h2>
                <p className="mt-2 text-sm leading-relaxed text-[#9E988E]">{body}</p>
              </article>
            ))}
          </section>

          <section className="mt-5 flex flex-col gap-4 border-t border-[#23262B] pt-6 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-base font-semibold text-[#F4F1E9]">Still need help?</h2>
              <p className="mt-1 text-sm leading-relaxed text-[#9E988E]">For product or setup questions, contact the NOXES team.</p>
            </div>
            <a
              href="https://github.com/nousresearch/nox-fivem/issues"
              target="_blank"
              rel="noopener noreferrer"
              className="brand-button-primary w-fit"
            >
              Contact support <ArrowUpRight aria-hidden="true" className="h-4 w-4" />
            </a>
          </section>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link href="/dashboard/docs" className="inline-flex min-h-11 items-center rounded-[6px] border border-[#23262B] px-4 py-2 text-sm text-[#F4F1E9] hover:border-[#414548]">
              Open product docs
            </Link>
            <Link href="/dashboard/changes" className="inline-flex min-h-11 items-center rounded-[6px] border border-[#23262B] px-4 py-2 text-sm text-[#F4F1E9] hover:border-[#414548]">
              Open change history
            </Link>
          </div>
        </div>
      </main>
      <LandingFooter />
    </div>
  );
}

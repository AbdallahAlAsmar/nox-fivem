import Link from 'next/link';
import LandingFooter from '@/components/landing/LandingFooter';
import LandingNav from '@/components/landing/LandingNav';

export const metadata = {
  title: 'Privacy Policy',
  description: 'How NOXES handles account data, FiveM workspaces, and Prompt Studio sessions.',
};

const PRIVACY_SECTIONS = [
  {
    title: '1. Information we collect',
    body: 'When you sign in, authentication is handled by Clerk, which provides your account identifier, email address, and profile metadata. Inside NOXES for FiveM, we store workspace configuration, paired agent identifiers, staged file diffs, Git checkpoint references, and audit logs. In Prompt Studio, signed-in users may save conversation history; guest sessions store daily turn counts locally in your browser via localStorage.',
  },
  {
    title: '2. How we use information',
    body: 'We use your data solely to operate NOXES: authenticating sessions, routing workspace prompts and proposed diffs between your browser, the NOXES orchestrator, and your paired FiveM agent, preserving audit trails and checkpoints, and recording first-party product analytics and feedback you submit.',
  },
  {
    title: '3. Server files & human approval',
    body: 'NOXES never silently modifies your FiveM server files. File contents accessed through a paired agent are used to inspect resources and generate reviewable diffs. Changes are written to disk only after you explicitly approve them and a Git checkpoint is created.',
  },
  {
    title: '4. Service providers & infrastructure',
    body: 'NOXES relies on trusted infrastructure providers to run the platform, including Vercel (web hosting), Clerk (authentication), managed PostgreSQL storage (workspace and audit records), and configured AI model inference endpoints to process prompts you submit.',
  },
  {
    title: '5. Security & data retention',
    body: 'All web traffic is encrypted in transit via HTTPS and protected by strict security headers, HSTS, and per-request Content Security Policy nonces. Workspace records, API keys, and conversation histories are retained while your account remains active or until you delete them from your dashboard.',
  },
  {
    title: '6. Contact & deletion requests',
    body: 'You can revoke agent pairings, delete API keys, or remove saved Prompt Studio conversations directly from your account settings. For privacy questions, data export, or account deletion inquiries, contact security@noxes.dev or visit our Help page.',
  },
];

export default function PrivacyPage() {
  return (
    <div className="relative isolate min-h-screen bg-[#0B0C0E] text-[#F4F1E9]">
      <LandingNav />
      <main className="relative z-10 px-6 pb-16 pt-24 sm:pt-28 md:px-10 md:pb-24">
        <div className="mx-auto max-w-4xl">
          <header className="max-w-2xl">
            <p className="font-mono text-xs uppercase tracking-[0.2em] text-[#E83708]">Legal</p>
            <h1 className="mt-3 text-3xl font-semibold tracking-[-0.03em] text-[#F4F1E9] sm:text-4xl">
              Privacy Policy
            </h1>
            <p className="mt-4 text-sm leading-relaxed text-[#9E988E]">
              Last updated: December 18, 2026. This policy explains what data NOXES collects and how it is used across noxes.dev, Prompt Studio, and NOXES for FiveM.
            </p>
          </header>

          <section aria-label="Privacy policy sections" className="mt-10 divide-y divide-[#23262B] border-y border-[#23262B]">
            {PRIVACY_SECTIONS.map(({ title, body }) => (
              <article key={title} className="py-6">
                <h2 className="text-lg font-semibold tracking-tight text-[#F4F1E9]">{title}</h2>
                <p className="mt-2 text-sm leading-relaxed text-[#9E988E]">{body}</p>
              </article>
            ))}
          </section>

          <div className="mt-8 flex flex-wrap gap-3">
            <Link
              href="/terms"
              className="inline-flex min-h-11 items-center rounded-[6px] border border-[#23262B] px-4 py-2 text-sm text-[#F4F1E9] transition-colors hover:border-[#414548]"
            >
              Read Terms of Service
            </Link>
            <Link
              href="/help"
              className="inline-flex min-h-11 items-center rounded-[6px] border border-[#23262B] px-4 py-2 text-sm text-[#9E988E] transition-colors hover:border-[#414548] hover:text-[#F4F1E9]"
            >
              Help &amp; support
            </Link>
          </div>
        </div>
      </main>
      <LandingFooter />
    </div>
  );
}

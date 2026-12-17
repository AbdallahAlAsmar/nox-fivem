import Link from 'next/link';
import LandingFooter from '@/components/landing/LandingFooter';
import LandingNav from '@/components/landing/LandingNav';

export const metadata = {
  title: 'Terms of Service',
  description: 'Terms governing the use of NOXES, Prompt Studio, and NOXES for FiveM.',
};

const TERMS_SECTIONS = [
  {
    title: '1. Acceptance of terms',
    body: 'By accessing or using noxes.dev, Prompt Studio, or NOXES for FiveM (including the desktop or CLI companion agent), you agree to these Terms of Service. If you are using NOXES on behalf of a server team or organization, you confirm that you have authority to bind that organization.',
  },
  {
    title: '2. Accounts & security',
    body: 'You are responsible for safeguarding your sign-in credentials, paired agent tokens, and API keys. Notify us promptly at security@noxes.dev if you suspect unauthorized access to your workspace or agent connection.',
  },
  {
    title: '3. Human-in-the-loop responsibility',
    body: 'NOXES generates code suggestions, prompts, and staged file diffs for review. You remain solely responsible for inspecting proposed diffs, approving changes, testing scripts on staging servers before production deployment, and maintaining independent backups of your FiveM server data.',
  },
  {
    title: '4. Acceptable use',
    body: 'You agree not to misuse NOXES to distribute malware, bypass authentication or rate limits, probe infrastructure without authorization, or process content that violates applicable law or third-party rights. We may suspend access if abuse threatens platform stability or security.',
  },
  {
    title: '5. Ownership of your content',
    body: 'You retain all rights to your FiveM server files, Lua scripts, configurations, and Prompt Studio inputs and exports. You grant NOXES only the limited license necessary to transmit, process, and store that content to provide the service.',
  },
  {
    title: '6. Availability & limitation of liability',
    body: 'NOXES is provided on an "as is" and "as available" basis without warranties of uninterrupted availability or error-free AI output. To the maximum extent permitted by law, NOXES is not liable for indirect, incidental, or consequential damages, including server downtime or data loss resulting from approved changes.',
  },
];

export default function TermsPage() {
  return (
    <div className="relative isolate min-h-screen bg-[#0B0C0E] text-[#F4F1E9]">
      <LandingNav />
      <main className="relative z-10 px-6 pb-16 pt-24 sm:pt-28 md:px-10 md:pb-24">
        <div className="mx-auto max-w-4xl">
          <header className="max-w-2xl">
            <p className="font-mono text-xs uppercase tracking-[0.2em] text-[#E83708]">Legal</p>
            <h1 className="mt-3 text-3xl font-semibold tracking-[-0.03em] text-[#F4F1E9] sm:text-4xl">
              Terms of Service
            </h1>
            <p className="mt-4 text-sm leading-relaxed text-[#9E988E]">
              Last updated: December 18, 2026. Please review these terms before using NOXES tools and workspaces.
            </p>
          </header>

          <section aria-label="Terms of service sections" className="mt-10 divide-y divide-[#23262B] border-y border-[#23262B]">
            {TERMS_SECTIONS.map(({ title, body }) => (
              <article key={title} className="py-6">
                <h2 className="text-lg font-semibold tracking-tight text-[#F4F1E9]">{title}</h2>
                <p className="mt-2 text-sm leading-relaxed text-[#9E988E]">{body}</p>
              </article>
            ))}
          </section>

          <div className="mt-8 flex flex-wrap gap-3">
            <Link
              href="/privacy"
              className="inline-flex min-h-11 items-center rounded-[6px] border border-[#23262B] px-4 py-2 text-sm text-[#F4F1E9] transition-colors hover:border-[#414548]"
            >
              Read Privacy Policy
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

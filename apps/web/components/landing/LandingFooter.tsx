import Link from 'next/link';

const YEAR = new Date().getFullYear();

export default function LandingFooter() {
  return (
    <footer className="relative z-10 border-t border-[#414548] bg-[#111315]">
      <div className="mx-auto grid max-w-7xl gap-8 px-6 py-10 md:grid-cols-[1fr_auto_1fr] md:items-center md:px-10">
        <Link href="/" aria-label="NOXES home" className="inline-flex w-fit items-center gap-3 rounded-sm focus-visible:outline-none">
          <img
            src="/brand/13_Desktop_App_Icon.png"
            alt="NOXES"
            className="h-9 w-9 rounded-sm object-contain"
          />
        </Link>
        <nav aria-label="Footer navigation" className="flex flex-wrap gap-x-6 gap-y-3 text-sm">
          <Link href="/prompt" className="text-sm font-medium text-[#B6B0A4] transition-colors hover:text-[#F4F1E9]">Prompt Studio</Link>
          <Link href="/projects" className="text-sm font-medium text-[#B6B0A4] transition-colors hover:text-[#F4F1E9]">Projects</Link>
          <Link href="/ai-studio" className="text-sm font-medium text-[#B6B0A4] transition-colors hover:text-[#F4F1E9]">AI Studio</Link>
          <Link href="/#process" className="text-sm font-medium text-[#B6B0A4] transition-colors hover:text-[#F4F1E9]">Process</Link>
          <Link href="/#principles" className="text-sm font-medium text-[#B6B0A4] transition-colors hover:text-[#F4F1E9]">Principles</Link>
          <Link href="/sign-in" className="text-sm font-medium text-[#B6B0A4] transition-colors hover:text-[#F4F1E9]">Sign in</Link>
        </nav>
        <p className="font-mono text-xs text-[#68665F] md:text-right">© {YEAR} NOXES · Worlds in Motion.</p>
      </div>
    </footer>
  );
}

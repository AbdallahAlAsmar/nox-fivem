import Link from 'next/link';

const YEAR = new Date().getFullYear();

export default function LandingFooter() {
  return (
    <footer className="relative z-10 border-t border-[#23262B] bg-[#0B0C0E]">
      <div className="mx-auto grid max-w-7xl gap-8 px-6 py-10 md:grid-cols-[1fr_auto_1fr] md:items-center md:px-10">
        <Link href="/" aria-label="NOXES home" className="inline-flex w-fit items-center gap-3 rounded-[6px] focus-visible:outline-none">
          <img
            src="/brand/13_Desktop_App_Icon.png"
            alt="NOXES"
            className="h-8 w-8 rounded-[4px] object-contain"
          />
          <span className="text-sm font-semibold text-[#F4F1E9]">NOXES</span>
        </Link>
        <nav aria-label="Footer navigation" className="flex flex-wrap gap-x-6 gap-y-3 text-sm">
          <Link href="/prompt" className="text-sm font-medium text-[#9E988E] transition-colors duration-150 hover:text-[#F4F1E9]">Prompt Studio</Link>
          <Link href="/projects" className="text-sm font-medium text-[#9E988E] transition-colors duration-150 hover:text-[#F4F1E9]">Projects</Link>
          <Link href="/ai-studio" className="text-sm font-medium text-[#9E988E] transition-colors duration-150 hover:text-[#F4F1E9]">AI Studio</Link>
          <Link href="/#process" className="text-sm font-medium text-[#9E988E] transition-colors duration-150 hover:text-[#F4F1E9]">Process</Link>
          <Link href="/#principles" className="text-sm font-medium text-[#9E988E] transition-colors duration-150 hover:text-[#F4F1E9]">Principles</Link>
          <Link href="/sign-in" className="text-sm font-medium text-[#9E988E] transition-colors duration-150 hover:text-[#F4F1E9]">Sign in</Link>
        </nav>
        <p className="font-mono text-xs text-[#68665F] md:text-right">© {YEAR} NOXES · Worlds in Motion.</p>
      </div>
    </footer>
  );
}

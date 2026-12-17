import Link from 'next/link';

const YEAR = new Date().getFullYear();

export default function LandingFooter() {
  return (
    <footer className="relative z-10 border-t border-[#23262B] bg-[#0B0C0E]">
      <div className="mx-auto grid max-w-7xl gap-8 px-6 py-10 md:grid-cols-[1fr_auto_1fr] md:items-center md:px-10">
        <Link href="/" aria-label="NOXES home" className="inline-flex w-fit items-center gap-3 rounded-[6px]">
          <img src="/brand/noxes-wordmark-vermilion.png" alt="NOXES" width={885} height={294} className="h-7 w-auto object-contain" />
        </Link>
        <nav aria-label="Footer navigation" className="flex flex-wrap gap-x-6 gap-y-3 text-sm">
          <Link href="/prompt" className="text-sm font-medium text-[#9E988E] transition-colors duration-150 hover:text-[#F4F1E9]">Prompt Studio</Link>
          <Link href="/#products" className="text-sm font-medium text-[#9E988E] transition-colors duration-150 hover:text-[#F4F1E9]">Products</Link>
          <Link href="/ai-studio" className="text-sm font-medium text-[#9E988E] transition-colors duration-150 hover:text-[#F4F1E9]">AI Studio</Link>
          <Link href="/#process" className="text-sm font-medium text-[#9E988E] transition-colors duration-150 hover:text-[#F4F1E9]">Process</Link>
          <Link href="/help" className="text-sm font-medium text-[#9E988E] transition-colors duration-150 hover:text-[#F4F1E9]">Help &amp; support</Link>
          <Link href="/privacy" className="text-sm font-medium text-[#9E988E] transition-colors duration-150 hover:text-[#F4F1E9]">Privacy</Link>
          <Link href="/terms" className="text-sm font-medium text-[#9E988E] transition-colors duration-150 hover:text-[#F4F1E9]">Terms</Link>
          <Link href="/sign-in" className="text-sm font-medium text-[#9E988E] transition-colors duration-150 hover:text-[#F4F1E9]">Sign in</Link>
        </nav>
        <p className="font-mono text-xs text-[#9E988E] md:text-right">© {YEAR} NOXES · Worlds in Motion.</p>
      </div>
    </footer>
  );
}

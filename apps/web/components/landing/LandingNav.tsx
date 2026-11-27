'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ArrowUpRight, Menu, X } from 'lucide-react';

const LINKS = [
  { href: '/prompt', label: 'Prompt Studio' },
  { href: '/projects', label: 'Projects' },
  { href: '/ai-studio', label: 'AI Studio' },
  { href: '/#process', label: 'Process' },
  { href: '/#principles', label: 'Studio' },
];

export default function LandingNav() {
  const [scrolled, setScrolled] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 40);
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuOpen(false);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  return (
    <header
      className={`fixed inset-x-0 top-0 z-50 border-b transition-[background-color,border-color,color] duration-200 ${
        scrolled
          ? 'border-[#414548] bg-[#111315]/94 text-[#F4F1E9] backdrop-blur-md'
          : 'border-[#B6B0A4]/70 bg-[#E2DCCE]/88 text-[#111315] backdrop-blur-md'
      }`}
    >
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-6 md:px-10">
        <Link
          href="/"
          className="inline-flex items-center gap-3 rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E83708]"
          aria-label="NOXES home"
        >
          <img
            src="/brand/13_Desktop_App_Icon.png"
            alt="NOXES"
            className="h-8 w-8 rounded-sm object-contain"
          />
          <span
            className={`hidden border-l pl-3 font-mono text-[10px] uppercase tracking-[0.18em] sm:inline-block ${
              scrolled ? 'border-[#414548] text-[#B6B0A4]' : 'border-[#B6B0A4] text-[#68665F]'
            }`}
          >
            Worlds in Motion
          </span>
        </Link>

        <nav className="hidden items-center gap-7 md:flex" aria-label="Main navigation">
          {LINKS.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className={`text-sm font-medium transition-colors ${
                scrolled
                  ? 'text-[#B6B0A4] hover:text-[#F4F1E9]'
                  : 'text-[#383A39] hover:text-[#111315]'
              }`}
            >
              {link.label}
            </Link>
          ))}
        </nav>

        <div className="hidden items-center gap-4 md:flex">
          <Link
            href="/sign-in"
            className={`text-sm font-medium transition-colors ${
              scrolled ? 'text-[#B6B0A4] hover:text-[#F4F1E9]' : 'text-[#383A39] hover:text-[#111315]'
            }`}
          >
            Sign in
          </Link>
          <Link
            href="/sign-up"
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-sm bg-[#E83708] px-4 py-2 text-xs font-semibold text-[#111315] transition-[background-color,transform] duration-150 hover:bg-[#D43106] active:scale-[0.98]"
          >
            Get started <ArrowUpRight aria-hidden="true" className="h-3.5 w-3.5" />
          </Link>
        </div>

        <button
          type="button"
          className={`inline-flex h-10 w-10 items-center justify-center rounded-sm border md:hidden ${
            scrolled
              ? 'border-[#414548] bg-[#202326] text-[#F4F1E9]'
              : 'border-[#B6B0A4] bg-[#F4F1E9] text-[#111315]'
          }`}
          aria-label={menuOpen ? 'Close menu' : 'Open menu'}
          aria-expanded={menuOpen}
          aria-controls="mobile-navigation"
          onClick={() => setMenuOpen((open) => !open)}
        >
          {menuOpen ? <X aria-hidden="true" className="h-5 w-5" /> : <Menu aria-hidden="true" className="h-5 w-5" />}
        </button>
      </div>

      {menuOpen && (
        <nav
          id="mobile-navigation"
          className="border-t border-[#414548] bg-[#111315]/96 px-6 py-5 text-[#F4F1E9] shadow-2xl backdrop-blur-xl md:hidden"
          aria-label="Mobile navigation"
        >
          <div className="mx-auto flex max-w-7xl flex-col gap-1.5">
            {LINKS.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                onClick={() => setMenuOpen(false)}
                className="rounded-sm px-3 py-2.5 text-sm font-medium text-[#F4F1E9] hover:bg-[#202326]"
              >
                {link.label}
              </Link>
            ))}
            <div className="mt-4 flex flex-col gap-2.5 border-t border-[#414548] pt-4">
              <Link href="/sign-in" onClick={() => setMenuOpen(false)} className="brand-button-secondary w-full">
                Sign in
              </Link>
              <Link href="/sign-up" onClick={() => setMenuOpen(false)} className="brand-button-primary w-full">
                Get started
              </Link>
            </div>
          </div>
        </nav>
      )}
    </header>
  );
}

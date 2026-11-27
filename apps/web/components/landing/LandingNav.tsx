'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ArrowUpRight, Menu, X } from 'lucide-react';

const LINKS = [
  { href: '/prompt', label: 'Prompt Studio' },
  { href: '/projects', label: 'Projects' },
  { href: '/ai-studio', label: 'AI Studio' },
  { href: '/#process', label: 'Process' },
  { href: '/#principles', label: 'Principles' },
];

export default function LandingNav() {
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <header className="fixed inset-x-0 top-0 z-50 border-b border-[#23262B] bg-[#0B0C0E] text-[#F4F1E9]">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-6 md:px-10">
        <Link
          href="/"
          className="inline-flex items-center gap-3 rounded-[6px] focus-visible:outline-none"
          aria-label="NOXES home"
        >
          <img
            src="/brand/13_Desktop_App_Icon.png"
            alt="NOXES"
            className="h-7 w-7 rounded-[4px] object-contain"
          />
          <span className="text-sm font-semibold tracking-tight text-[#F4F1E9]">NOXES</span>
        </Link>

        <nav className="hidden items-center gap-7 md:flex" aria-label="Main navigation">
          {LINKS.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className="text-sm font-medium text-[#9E988E] transition-colors duration-150 hover:text-[#F4F1E9]"
            >
              {link.label}
            </Link>
          ))}
        </nav>

        <div className="hidden items-center gap-3 md:flex">
          <Link
            href="/sign-in"
            className="rounded-[6px] px-3 py-2 text-sm font-medium text-[#9E988E] transition-colors duration-150 hover:text-[#F4F1E9]"
          >
            Sign in
          </Link>
          <Link
            href="/sign-up"
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-[6px] bg-[#E83708] px-3.5 py-2 text-xs font-semibold text-[#0B0C0E] transition-colors duration-150 hover:bg-[#d43106]"
          >
            Get started <ArrowUpRight aria-hidden="true" className="h-3.5 w-3.5" />
          </Link>
        </div>

        <button
          type="button"
          className="inline-flex h-10 w-10 items-center justify-center rounded-[6px] border border-[#23262B] bg-[#121417] text-[#F4F1E9] md:hidden"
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
          className="border-t border-[#23262B] bg-[#0B0C0E] px-6 py-4 text-[#F4F1E9] md:hidden"
          aria-label="Mobile navigation"
        >
          <div className="mx-auto flex max-w-7xl flex-col gap-1">
            {LINKS.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                onClick={() => setMenuOpen(false)}
                className="rounded-[6px] px-3 py-2.5 text-sm font-medium text-[#9E988E] transition-colors hover:bg-[#141619] hover:text-[#F4F1E9]"
              >
                {link.label}
              </Link>
            ))}
            <div className="mt-3 flex flex-col gap-2 border-t border-[#23262B] pt-3">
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

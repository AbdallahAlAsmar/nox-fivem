'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import {
  Server,
  Settings,
  LogOut,
  ChevronRight,
  Menu,
  X,
  Package,
  CreditCard,
  BookOpen,
  FileDiff,
  ScrollText,
  Shield,
  BarChart3,
  Sparkles,
  PanelLeft,
  PanelLeftClose,
} from 'lucide-react';
import { SignedIn, SignedOut, SignInButton, useClerk, useUser } from '@clerk/nextjs';
import { usePathname } from 'next/navigation';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import AgentStatusBadge from '@/components/status/AgentStatusBadge';
import { NotificationBell } from '@/components/notifications';

type NavItem = {
  href: string;
  label: string;
  icon: typeof Server;
  exact?: boolean;
};

const baseNavItems: NavItem[] = [
  { href: '/dashboard', label: 'Servers', icon: Server, exact: true },
  { href: '/dashboard/resources', label: 'Resources', icon: Package },
  { href: '/dashboard/changes', label: 'Changes', icon: FileDiff },
  { href: '/dashboard/audit', label: 'Audit Log', icon: ScrollText },
  { href: '/dashboard/billing', label: 'Billing', icon: CreditCard },
  { href: '/dashboard/docs', label: 'Docs', icon: BookOpen },
  { href: '/dashboard/settings', label: 'Settings', icon: Settings },
  { href: '/prompt', label: 'Prompt Studio', icon: Sparkles },
];

const adminNavItems: NavItem[] = [
  { href: '/dashboard/admin/projects', label: 'Admin', icon: Shield },
  { href: '/dashboard/admin/analytics', label: 'Analytics', icon: BarChart3 },
];

export default function SidebarNav() {
  const pathname = usePathname();
  const prefersReduced = useReducedMotion();
  const { signOut } = useClerk();
  const { user } = useUser();
  const [mounted, setMounted] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [pinned, setPinned] = useState(false);

  useEffect(() => {
    setMounted(true);
    try {
      if (window.localStorage.getItem('noxes_sidebar_pinned') === 'true') {
        setPinned(true);
      }
    } catch {
      // Ignore storage read errors.
    }
    const close = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileOpen(false);
    };
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, []);

  const togglePinned = () => {
    setPinned((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem('noxes_sidebar_pinned', String(next));
      } catch {
        // Ignore storage write errors.
      }
      return next;
    });
  };

  const expanded = pinned || hovered;

  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  if (!mounted) return null;

  const isAdmin =
    user?.publicMetadata?.role === 'admin' || user?.publicMetadata?.isAdmin === true;
  const navItems = isAdmin ? [baseNavItems[0], ...adminNavItems, ...baseNavItems.slice(1)] : baseNavItems;

  const isActive = (href: string, exact?: boolean) =>
    exact ? pathname === href || pathname.startsWith('/dashboard/servers') : pathname === href || pathname.startsWith(href + '/');
  const userName = user?.fullName ?? 'User';
  const userInitial = userName.charAt(0).toUpperCase();
  const userAvatar = user?.imageUrl;

  return (
    <>
      {/* Mobile top bar */}
      <header className="lg:hidden fixed top-0 inset-x-0 z-30 h-14 bg-[#181A1D] border-b border-[#414548] px-3 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            className="w-10 h-10 flex items-center justify-center rounded-[6px] bg-[#202326] border border-[#414548] text-[#F4F1E9] hover:border-[#E83708]/50 transition-colors"
            aria-label="Open navigation menu"
          >
            <Menu className="w-5 h-5" />
          </button>
          <Link href="/dashboard" className="flex items-center gap-2 font-mono text-xs font-semibold tracking-widest uppercase text-[#F4F1E9]">
            <img src="/brand/13_Desktop_App_Icon.png" alt="NOXES logo" className="w-6 h-6 rounded-[4px] object-cover" />
            <span>NOXES</span>
          </Link>
        </div>
        <div className="flex items-center gap-2">
          <AgentStatusBadge />
          <NotificationBell />
        </div>
      </header>

      {/* Mobile overlay */}
      <AnimatePresence>
        {mobileOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setMobileOpen(false)}
              className="lg:hidden fixed inset-0 bg-[#0B0C0E]/80 z-40"
            />
            <motion.aside
              initial={{ x: -280 }}
              animate={{ x: 0 }}
              exit={{ x: -280 }}
              transition={{ type: 'spring', damping: 25, stiffness: 220 }}
              className="lg:hidden fixed inset-y-0 left-0 h-[100dvh] z-50 w-64 border-r flex flex-col transition-colors duration-150 bg-[#181A1D] border-[#414548]"
            >
              <div className="flex items-center justify-between px-4 h-14 border-b border-[#414548] flex-shrink-0">
                <Link href="/dashboard" onClick={() => setMobileOpen(false)} className="flex items-center gap-2.5 font-mono text-xs font-semibold tracking-widest uppercase text-[#F4F1E9]">
                  <img src="/brand/13_Desktop_App_Icon.png" alt="NOXES logo" className="w-6 h-6 rounded-[4px] object-cover" />
                  <span>NOXES</span>
                </Link>
                <button
                  type="button"
                  onClick={() => setMobileOpen(false)}
                  aria-label="Close navigation menu"
                  className="w-9 h-9 flex items-center justify-center rounded-[6px] text-[#9E988E] hover:text-[#F4F1E9] hover:bg-[#202326] transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto" aria-label="Dashboard navigation">
                {navItems.map((item) => {
                  const active = isActive(item.href, item.exact);
                  const Icon = item.icon;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => setMobileOpen(false)}
                      data-tour={`nav-${item.label.toLowerCase().replace(/\s+/g, '-')}`}
                      aria-current={active ? 'page' : undefined}
                      className={`flex items-center gap-2.5 px-3 py-2.5 font-sans text-xs font-medium transition-colors duration-100 rounded-[6px] border ${
                        active
                          ? 'text-[#F4F1E9] bg-[#E83708]/15 border-[#E83708]/40'
                          : 'border-transparent text-[#B6B0A4] hover:text-[#F4F1E9] hover:bg-[#202326]'
                      }`}
                    >
                      <Icon className={`w-4 h-4 flex-shrink-0 ${active ? 'text-[#E83708]' : 'text-[#9E988E]'}`} />
                      <span className="flex-1">{item.label}</span>
                      {active && <ChevronRight className="w-3.5 h-3.5 text-[#E83708]" />}
                    </Link>
                  );
                })}
              </nav>
              <div className="px-3 py-4 border-t border-[#414548] flex-shrink-0">
                <SignedIn>
                  <Link href="/dashboard/account" onClick={() => setMobileOpen(false)}>
                    <div className="flex items-center gap-2 px-3 py-2 cursor-pointer transition-colors duration-100 rounded-[6px] hover:bg-[#202326]">
                      {userAvatar ? (
                        <img src={userAvatar} alt="User avatar" className="w-7 h-7 rounded-[4px] flex-shrink-0 border border-[#414548]" />
                      ) : (
                        <div className="w-7 h-7 rounded-[4px] bg-[#E83708] flex items-center justify-center text-[#0B0C0E] text-xs font-bold flex-shrink-0">
                          {userInitial}
                        </div>
                      )}
                      <div className="flex-1 min-w-0">
                        <p className="font-sans text-xs font-medium truncate text-[#F4F1E9]">{userName}</p>
                        <p className="font-mono text-xs truncate text-[#9E988E]">{user?.primaryEmailAddress?.emailAddress}</p>
                      </div>
                    </div>
                  </Link>
                  <button
                    type="button"
                    onClick={() => signOut({ redirectUrl: '/' })}
                    className="w-full flex items-center gap-2 px-3 py-2.5 mt-1 font-sans text-xs font-medium transition-colors duration-100 rounded-[6px] text-[#9E988E] hover:text-[#F4F1E9] hover:bg-[#202326]"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    Sign Out
                  </button>
                </SignedIn>
                <SignedOut>
                  <SignInButton mode="modal">
                    <button
                      type="button"
                      className="w-full flex items-center gap-2 px-3 py-2.5 font-sans text-xs font-medium transition-colors duration-100 rounded-[6px] text-[#B6B0A4] hover:text-[#F4F1E9] hover:bg-[#202326]"
                    >
                      <LogOut className="w-4 h-4" />
                      Sign In
                    </button>
                  </SignInButton>
                </SignedOut>
              </div>
            </motion.aside>
          </>
        )}
      </AnimatePresence>

      {/* Desktop sidebar */}
      <aside
        className="hidden lg:flex h-full flex-shrink-0 border-r border-[#414548] flex-col overflow-hidden transition-colors duration-150 bg-[#181A1D]"
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        onFocus={() => setHovered(true)}
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
            setHovered(false);
          }
        }}
      >
        <motion.div
          initial={false}
          animate={{ width: expanded ? 224 : 72 }}
          transition={{ duration: prefersReduced ? 0 : 0.16, ease: 'easeOut' }}
          className="h-full flex flex-col"
        >
          {/* Logo & pin toggle */}
          <div className="h-14 flex items-center justify-between px-3 border-b border-[#414548] flex-shrink-0">
            <Link
              href="/dashboard"
              aria-label="NOXES Dashboard Home"
              className="flex items-center gap-2.5 min-w-0 px-1"
              data-tour="dashboard-header"
            >
              <img src="/brand/13_Desktop_App_Icon.png" alt="NOXES logo" width={32} height={32} className="w-8 h-8 rounded-[4px] object-cover flex-shrink-0" />
              <motion.span
                initial={false}
                animate={{ opacity: expanded ? 1 : 0, width: expanded ? 'auto' : 0 }}
                transition={{ duration: 0.14 }}
                className="overflow-hidden whitespace-nowrap font-sans text-sm font-semibold tracking-tight text-[#F4F1E9]"
              >
                NOXES
              </motion.span>
            </Link>
            {expanded && (
              <button
                type="button"
                onClick={togglePinned}
                aria-label={pinned ? 'Unpin sidebar' : 'Pin sidebar open'}
                title={pinned ? 'Unpin sidebar' : 'Pin sidebar open'}
                className="flex h-7 w-7 items-center justify-center rounded-[4px] text-[#9E988E] hover:bg-[#202326] hover:text-[#F4F1E9] transition-colors flex-shrink-0"
              >
                {pinned ? <PanelLeftClose className="w-4 h-4" /> : <PanelLeft className="w-4 h-4" />}
              </button>
            )}
          </div>

          {/* Agent Status */}
          <div className="px-3 py-2.5 border-b border-[#23262B]">
            <AgentStatusBadge />
          </div>

          {/* Nav */}
          <nav className="flex-1 px-2.5 py-4 space-y-1 overflow-y-auto" aria-label="Dashboard navigation" data-tour="nav-chat">
            {navItems.map((item) => {
              const active = isActive(item.href, item.exact);
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-label={item.label}
                  title={!expanded ? item.label : undefined}
                  aria-current={active ? 'page' : undefined}
                  data-tour={`nav-${item.label.toLowerCase().replace(/\s+/g, '-')}`}
                  className={`flex items-center gap-2.5 px-3 py-2.5 font-sans text-xs font-medium transition-colors duration-100 rounded-[6px] border ${
                    active
                      ? 'text-[#F4F1E9] bg-[#E83708]/15 border-[#E83708]/40'
                      : 'border-transparent text-[#B6B0A4] hover:text-[#F4F1E9] hover:bg-[#202326]'
                  }`}
                >
                  <Icon className={`w-4 h-4 flex-shrink-0 ${active ? 'text-[#E83708]' : 'text-[#9E988E]'}`} />
                  <motion.span
                    initial={false}
                    animate={{ opacity: expanded ? 1 : 0, width: expanded ? 'auto' : 0 }}
                    transition={{ duration: 0.14 }}
                    className="overflow-hidden whitespace-nowrap"
                  >
                    {item.label}
                  </motion.span>
                  {active && expanded && <ChevronRight className="w-3.5 h-3.5 text-[#E83708] ml-auto flex-shrink-0" />}
                </Link>
              );
            })}
          </nav>

          {/* User section */}
          <div className="px-3 py-4 border-t border-[#414548]">
            <div className="flex items-center justify-between mb-2">
              <NotificationBell />
            </div>
            <SignedIn>
              <Link href="/dashboard/account" aria-label="Account settings" title={!expanded ? userName : undefined}>
                <div className="flex items-center gap-2 px-2 py-2 cursor-pointer transition-colors duration-100 rounded-[6px] hover:bg-[#202326]" data-tour="user-menu">
                  {userAvatar ? (
                    <img src={userAvatar} alt="User avatar" className="w-7 h-7 rounded-[4px] flex-shrink-0 border border-[#414548]" />
                  ) : (
                    <div className="w-7 h-7 rounded-[4px] bg-[#E83708] flex items-center justify-center text-[#0B0C0E] text-xs font-bold flex-shrink-0">
                      {userInitial}
                    </div>
                  )}
                  <motion.div
                    initial={false}
                    animate={{ opacity: expanded ? 1 : 0 }}
                    transition={{ duration: 0.14 }}
                    className="overflow-hidden whitespace-nowrap"
                  >
                    <p className="font-sans text-xs font-medium truncate text-[#F4F1E9]">{userName}</p>
                    <p className="font-mono text-xs truncate text-[#9E988E]">{user?.primaryEmailAddress?.emailAddress}</p>
                  </motion.div>
                </div>
              </Link>
              <button
                type="button"
                onClick={() => signOut({ redirectUrl: '/' })}
                aria-label="Sign out"
                title={!expanded ? 'Sign Out' : undefined}
                className="w-full flex items-center gap-2 px-2 py-2 mt-1 font-sans text-xs font-medium transition-colors duration-100 rounded-[6px] text-[#9E988E] hover:text-[#F4F1E9] hover:bg-[#202326]"
              >
                <LogOut className="w-3.5 h-3.5 flex-shrink-0" />
                {expanded && <span>Sign Out</span>}
              </button>
            </SignedIn>
            <SignedOut>
              <SignInButton mode="modal">
                <button
                  type="button"
                  aria-label="Sign in"
                  title={!expanded ? 'Sign In' : undefined}
                  className="w-full flex items-center gap-2 px-2 py-2 font-sans text-xs font-medium transition-colors duration-100 rounded-[6px] text-[#B6B0A4] hover:text-[#F4F1E9] hover:bg-[#202326]"
                >
                  <LogOut className="w-4 h-4 flex-shrink-0" />
                  {expanded && <span>Sign In</span>}
                </button>
              </SignInButton>
            </SignedOut>
          </div>
        </motion.div>
      </aside>
    </>
  );
}

'use client';

import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { WifiOff, X } from 'lucide-react';

export function OfflineBanner() {
  const pathname = usePathname();
  const isPromptPage = pathname === '/prompt' || pathname?.startsWith('/prompt/');
  const [offline, setOffline] = useState(false);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    const sync = () => {
      const nextOffline = !navigator.onLine;
      setOffline(nextOffline);
      if (!nextOffline) setDismissed(false);
    };
    sync();
    window.addEventListener('online', sync);
    window.addEventListener('offline', sync);
    return () => {
      window.removeEventListener('online', sync);
      window.removeEventListener('offline', sync);
    };
  }, []);

  if (!offline || dismissed) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className={`fixed left-4 z-50 flex max-w-[calc(100vw-2rem)] items-center gap-2.5 rounded-[6px] border border-[#E83708]/50 bg-[#121417] px-3.5 py-2.5 text-xs text-[#F4F1E9] ${
        isPromptPage ? 'bottom-20 sm:bottom-4' : 'bottom-4'
      }`}
    >
      <WifiOff className="h-3.5 w-3.5 shrink-0 text-[#E83708]" aria-hidden="true" />
      <span>You are offline. Requests will resume once your connection returns.</span>
      <button
        type="button"
        onClick={() => setDismissed(true)}
        aria-label="Dismiss offline notice"
        className="ml-1 rounded-[4px] p-1 text-[#9E988E] hover:text-[#F4F1E9] transition-colors"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}

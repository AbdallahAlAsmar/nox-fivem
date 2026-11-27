'use client';

import { Suspense, useEffect, useRef } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import { trackEvent, trackPageview } from '@/lib/analytics';
import { FeedbackWidget } from './FeedbackWidget';

function AnalyticsTrackerInner() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const prevPathRef = useRef<string | undefined>(undefined);
  const lastTrackedKeyRef = useRef<string | null>(null);

  useEffect(() => {
    if (!pathname) return;
    const query = searchParams?.toString();
    const fullPath = query ? `${pathname}?${query}` : pathname;
    if (lastTrackedKeyRef.current === fullPath) return;

    const fromPath = prevPathRef.current;
    prevPathRef.current = pathname;
    lastTrackedKeyRef.current = fullPath;

    trackPageview(pathname, fromPath);
  }, [pathname, searchParams]);

  useEffect(() => {
    const handleClick = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      if (!target) return;

      const trackedEl = target.closest<HTMLElement>('[data-track]');
      if (trackedEl) {
        const name = trackedEl.dataset.track;
        if (name) {
          trackEvent(name, {
            label: trackedEl.dataset.trackLabel || trackedEl.textContent?.trim().slice(0, 80) || '',
          });
        }
        return;
      }

      const anchor = target.closest<HTMLAnchorElement>('a[href]');
      if (anchor) {
        const href = anchor.getAttribute('href') || '';
        if (href && !href.startsWith('#') && !href.startsWith('javascript:')) {
          const isExternal = href.startsWith('http') && !href.includes(window.location.host);
          trackEvent(isExternal ? 'nav.external_click' : 'nav.link_click', {
            target: href.slice(0, 200),
            label: anchor.textContent?.trim().slice(0, 80) || anchor.getAttribute('aria-label') || '',
          });
        }
      }
    };

    document.addEventListener('click', handleClick, { capture: true });
    return () => document.removeEventListener('click', handleClick, { capture: true });
  }, []);

  return null;
}

export function AnalyticsProvider() {
  return (
    <>
      <Suspense fallback={null}>
        <AnalyticsTrackerInner />
      </Suspense>
      <FeedbackWidget />
    </>
  );
}

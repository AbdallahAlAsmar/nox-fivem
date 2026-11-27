'use client';

import { useEffect, useRef } from 'react';

const PHRASES = [
  'WORLDS IN MOTION',
  'COMPLEXITY MOVES · CLARITY IS AUTHORED',
  'BUILT FOR CREATORS. NOT CONSUMERS.',
];

/**
 * Continuous left-to-right marquee strip.
 * Driven via requestAnimationFrame so it always moves smoothly on a single line.
 */
export default function BrandTicker() {
  const trackRef = useRef<HTMLDivElement>(null);
  const groupRef = useRef<HTMLDivElement>(null);
  const pausedRef = useRef(false);

  useEffect(() => {
    const track = trackRef.current;
    const group = groupRef.current;
    if (!track || !group) return;

    let offset = 0;
    let lastTime = performance.now();
    let rafId = 0;
    const speedPxPerSec = 48;

    const tick = (now: number) => {
      const delta = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;

      const groupWidth = group.offsetWidth;
      if (groupWidth > 0 && !pausedRef.current) {
        offset += speedPxPerSec * delta;
        if (offset >= groupWidth) {
          offset -= groupWidth;
        }
        // Start at -groupWidth and move toward 0 so text visibly slides left -> right
        track.style.transform = `translate3d(${offset - groupWidth}px, 0, 0)`;
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, []);

  const renderGroup = (ref?: React.RefObject<HTMLDivElement>) => (
    <div ref={ref} className="flex shrink-0 flex-nowrap items-center gap-8 pr-8 whitespace-nowrap">
      {PHRASES.map((phrase) => (
        <span key={phrase} className="inline-flex shrink-0 items-center gap-8 whitespace-nowrap">
          <span>{phrase}</span>
          <span aria-hidden="true" className="text-[#E83708]">/</span>
        </span>
      ))}
    </div>
  );

  return (
    <div
      aria-hidden="true"
      onMouseEnter={() => { pausedRef.current = true; }}
      onMouseLeave={() => { pausedRef.current = false; }}
      className="relative z-10 w-full overflow-hidden border-y border-[#23262B] bg-[#0E1013] py-3.5 font-mono text-[11px] font-medium tracking-[0.16em] text-[#9E988E]"
    >
      <div ref={trackRef} className="flex w-max flex-nowrap whitespace-nowrap will-change-transform">
        {renderGroup(groupRef)}
        {renderGroup()}
        {renderGroup()}
      </div>
    </div>
  );
}

'use client';

import { useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { MessageSquare, Star, X, Check, LoaderCircle } from 'lucide-react';
import { getVisitorId, trackEvent } from '@/lib/analytics';

const CATEGORIES = [
  { id: 'idea', label: 'Idea' },
  { id: 'bug', label: 'Bug' },
  { id: 'praise', label: 'Like' },
  { id: 'other', label: 'Other' },
] as const;

export function FeedbackWidget() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [category, setCategory] = useState<(typeof CATEGORIES)[number]['id']>('idea');
  const [rating, setRating] = useState<number | null>(null);
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    const onPointerDown = (e: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    document.addEventListener('mousedown', onPointerDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('mousedown', onPointerDown);
    };
  }, [open]);

  if (pathname?.startsWith('/dashboard/admin/analytics')) {
    return null;
  }

  const handleOpen = () => {
    setOpen(true);
    setSent(false);
    setError('');
    trackEvent('feedback.open', { path: pathname || '/' });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = message.trim();
    if (!trimmed || submitting) return;

    setSubmitting(true);
    setError('');
    try {
      const res = await fetch('/api/feedback', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          category,
          rating,
          message: trimmed,
          path: pathname || '/',
          visitorId: getVisitorId(),
        }),
      });
      const data = await res.json().catch(() => ({} as Record<string, any>));
      if (!res.ok) throw new Error(data.error || 'Could not send feedback.');

      trackEvent('feedback.submitted', { category, rating: rating ?? 0, path: pathname || '/' });
      setSent(true);
      setMessage('');
      setRating(null);
      window.setTimeout(() => {
        setOpen(false);
        setSent(false);
      }, 1400);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send feedback.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className={`fixed right-4 z-40 ${pathname === '/prompt' ? 'bottom-20 sm:bottom-4' : 'bottom-4'}`}>
      {!open ? (
        <button
          type="button"
          onClick={handleOpen}
          data-track="feedback.button_click"
          className="flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-[6px] border border-[#23262B] bg-[#121417] p-2.5 text-xs font-medium text-[#EAE6DC] shadow-[0_2px_8px_rgba(0,0,0,0.28)] transition-colors duration-150 hover:border-[#414548] sm:justify-start sm:px-3 sm:py-1.5"
          aria-label="Send feedback"
        >
          <MessageSquare size={14} className="text-[#E83708]" />
          <span className="sr-only sm:not-sr-only">Feedback</span>
        </button>
      ) : (
        <div ref={panelRef} className="w-[320px] max-w-[calc(100vw-2rem)] rounded-[8px] border border-[#23262B] bg-[#121417] p-4 shadow-[0_2px_8px_rgba(0,0,0,0.35)]">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <p className="text-sm font-semibold text-[#F4F1E9]">Feedback</p>
              <p className="text-xs text-[#9E988E]">Help us improve NOXES</p>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="flex h-8 w-8 items-center justify-center rounded-[4px] text-[#9E988E] transition-colors hover:bg-white/[0.06] hover:text-[#F4F1E9]"
              aria-label="Close feedback"
            >
              <X size={15} />
            </button>
          </div>

          {sent ? (
            <div className="flex items-center gap-2 py-6 text-sm text-[#F4F1E9]">
              <span className="flex h-6 w-6 items-center justify-center rounded-[4px] bg-[#E83708]/20 text-[#E83708]">
                <Check size={14} />
              </span>
              Thanks — your feedback was saved.
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-3">
              <div className="grid grid-cols-4 gap-1.5">
                {CATEGORIES.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setCategory(item.id)}
                    className={`rounded-[6px] border px-2 py-1.5 text-xs transition-colors ${
                      category === item.id
                        ? 'border-[#E83708] bg-[#E83708]/15 text-[#F4F1E9]'
                        : 'border-[#23262B] bg-[#0B0C0E] text-[#9E988E] hover:text-[#F4F1E9]'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center justify-between rounded-[6px] border border-[#23262B] bg-[#0B0C0E] px-3 py-2">
                <span className="text-xs text-[#9E988E]">Rating</span>
                <div className="flex items-center gap-1">
                  {[1, 2, 3, 4, 5].map((value) => (
                    <button
                      key={value}
                      type="button"
                      onClick={() => setRating(rating === value ? null : value)}
                      className="p-0.5 transition-colors"
                      aria-label={`Rate ${value} out of 5`}
                    >
                      <Star
                        size={15}
                        className={
                          rating !== null && value <= rating
                            ? 'fill-[#E83708] text-[#E83708]'
                            : 'text-[#9E988E]'
                        }
                      />
                    </button>
                  ))}
                </div>
              </div>

              <label htmlFor="feedback-message" className="sr-only">Feedback message</label>
              <textarea
                id="feedback-message"
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                rows={3}
                maxLength={2000}
                placeholder="What's working well, confusing, or missing?"
                className="w-full resize-none rounded-[6px] border border-[#23262B] bg-[#0B0C0E] px-3 py-2 text-xs text-[#F4F1E9] placeholder:text-[#9E988E] focus:border-[#E83708] focus:outline-none"
                required
              />

              {error && <p className="text-xs text-[#E83708]">{error}</p>}

              <div className="flex items-center justify-between gap-2">
                <span className="truncate font-mono text-xs text-[#9E988E]">{pathname || '/'}</span>
                <button
                  type="submit"
                  disabled={submitting || !message.trim()}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-[6px] bg-[#E83708] px-3 py-1.5 text-xs font-semibold text-[#0B0C0E] transition-colors hover:bg-[#d43106] disabled:opacity-50"
                >
                  {submitting && <LoaderCircle size={12} className="animate-spin" />}
                  Send
                </button>
              </div>
            </form>
          )}
        </div>
      )}
    </div>
  );
}

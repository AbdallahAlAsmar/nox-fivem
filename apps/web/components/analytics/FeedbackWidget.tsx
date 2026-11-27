'use client';

import { useState } from 'react';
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
      const data = await res.json();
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
    <div className="fixed bottom-4 left-4 z-40">
      {!open ? (
        <button
          type="button"
          onClick={handleOpen}
          data-track="feedback.button_click"
          className="flex items-center gap-2 rounded-[6px] border border-[#23262B] bg-[#121417] px-3 py-1.5 text-xs font-medium text-[#9E988E] shadow-[0_2px_8px_rgba(0,0,0,0.28)] transition-colors duration-150 hover:border-[#343942] hover:text-[#F4F1E9]"
          aria-label="Send feedback"
        >
          <MessageSquare size={14} className="text-[#E83708]" />
          <span>Feedback</span>
        </button>
      ) : (
        <div className="w-[320px] rounded-[8px] border border-[#23262B] bg-[#121417] p-4 shadow-[0_2px_8px_rgba(0,0,0,0.35)]">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <p className="text-sm font-semibold text-[#F4F1E9]">Feedback</p>
              <p className="text-xs text-[#9E988E]">Help us improve Noxes</p>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="flex h-7 w-7 items-center justify-center rounded text-[#B6B0A4] hover:bg-white/[0.06] hover:text-[#F4F1E9]"
              aria-label="Close feedback"
            >
              <X size={15} />
            </button>
          </div>

          {sent ? (
            <div className="flex items-center gap-2 py-6 text-sm text-[#F4F1E9]">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#E83708]/20 text-[#E83708]">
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
                    className={`rounded border px-2 py-1.5 text-xs transition-colors ${
                      category === item.id
                        ? 'border-[#E83708] bg-[#E83708]/15 text-[#F4F1E9]'
                        : 'border-[#414548] bg-[#111315] text-[#B6B0A4] hover:text-[#F4F1E9]'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center justify-between rounded border border-[#414548] bg-[#111315] px-3 py-2">
                <span className="text-xs text-[#B6B0A4]">Rating</span>
                <div className="flex items-center gap-1">
                  {[1, 2, 3, 4, 5].map((value) => (
                    <button
                      key={value}
                      type="button"
                      onClick={() => setRating(rating === value ? null : value)}
                      className="p-0.5 transition-transform hover:scale-110"
                      aria-label={`Rate ${value} out of 5`}
                    >
                      <Star
                        size={15}
                        className={
                          rating !== null && value <= rating
                            ? 'fill-[#E83708] text-[#E83708]'
                            : 'text-[#68665F]'
                        }
                      />
                    </button>
                  ))}
                </div>
              </div>

              <textarea
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                rows={3}
                maxLength={2000}
                placeholder="What's working well, confusing, or missing?"
                className="w-full resize-none rounded border border-[#414548] bg-[#111315] px-3 py-2 text-xs text-[#F4F1E9] placeholder:text-[#68665F] focus:border-[#E83708] focus:outline-none"
                required
              />

              {error && <p className="text-xs text-[#E83708]">{error}</p>}

              <div className="flex items-center justify-between">
                <span className="truncate font-mono text-[10px] text-[#68665F]">{pathname || '/'}</span>
                <button
                  type="submit"
                  disabled={submitting || !message.trim()}
                  className="inline-flex items-center gap-1.5 rounded bg-[#E83708] px-3 py-1.5 text-xs font-medium text-[#111315] transition-opacity disabled:opacity-50"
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

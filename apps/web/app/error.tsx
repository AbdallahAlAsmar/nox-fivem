'use client';

import Link from 'next/link';
import { useEffect } from 'react';

export default function ErrorBoundary({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('Application error:', error);
  }, [error]);

  return (
    <div className="min-h-screen bg-[#0B0C0E] text-[#F4F1E9] flex items-center justify-center p-6">
      <div className="w-full max-w-md rounded-[8px] border border-[#23262B] bg-[#121417] p-6 text-center">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-[6px] border border-[#E83708]/40 bg-[#E83708]/12 font-mono text-xl font-bold text-[#E83708]">
          !
        </div>
        <h1 className="font-sans text-lg font-semibold text-[#F4F1E9] mb-2">
          Something went wrong
        </h1>
        <p className="font-sans text-sm text-[#9E988E] mb-6">
          An unexpected error interrupted this page. Your saved data and server files were not modified.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => reset()}
            className="inline-flex min-h-[40px] items-center justify-center rounded-[6px] bg-[#E83708] px-5 py-2.5 font-sans text-xs font-semibold text-[#0B0C0E] hover:bg-[#d43106] transition-colors"
          >
            Try again
          </button>
          <Link
            href="/"
            className="inline-flex min-h-[40px] items-center justify-center rounded-[6px] border border-[#414548] bg-[#181A1D] px-4 py-2.5 font-sans text-xs font-medium text-[#F4F1E9] hover:border-[#9E988E] transition-colors"
          >
            Back home
          </Link>
        </div>
      </div>
    </div>
  );
}

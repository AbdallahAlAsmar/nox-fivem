'use client';

import Link from 'next/link';
import { useEffect } from 'react';
import { AlertCircle, RefreshCw } from 'lucide-react';

export default function DashboardError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('Dashboard error:', error);
  }, [error]);

  return (
    <div className="flex-1 flex items-center justify-center bg-[#0B0C0E] p-6 text-[#F4F1E9]">
      <div className="w-full max-w-md rounded-[8px] border border-[#23262B] bg-[#121417] p-6 text-center">
        <AlertCircle className="mx-auto mb-3 h-8 w-8 text-[#E83708]" />
        <h1 className="font-sans text-base font-semibold text-[#F4F1E9]">
          Workspace view failed to load
        </h1>
        <p className="mt-2 font-sans text-xs leading-relaxed text-[#9E988E]">
          A temporary error interrupted this view. Your server configuration and files were not changed.
        </p>
        <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => reset()}
            className="inline-flex min-h-[40px] items-center gap-2 rounded-[6px] bg-[#E83708] px-4 py-2 font-sans text-xs font-semibold text-[#0B0C0E] hover:bg-[#d43106] transition-colors"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Retry
          </button>
          <Link
            href="/dashboard"
            className="inline-flex min-h-[40px] items-center rounded-[6px] border border-[#414548] bg-[#181A1D] px-4 py-2 font-sans text-xs font-medium text-[#F4F1E9] hover:border-[#9E988E] transition-colors"
          >
            Server overview
          </Link>
        </div>
      </div>
    </div>
  );
}

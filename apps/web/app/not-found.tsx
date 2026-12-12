import { notFound } from 'next/navigation';

export default function NotFoundPage() {
  return (
    <div className="min-h-screen bg-[#111315] flex items-center justify-center p-6">
      <div className="text-center">
        <div className="font-mono text-8xl font-bold text-[rgba(255,255,255,0.1)] mb-4">404</div>
        <h1 className="font-mono text-sm uppercase tracking-[0.2em] text-white mb-2">Page Not Found</h1>
        <p className="font-sans text-sm text-[rgba(255,255,255,0.4)] mb-6 max-w-md">
          The page you are looking for doesn't exist or has been moved.
        </p>
        <a
          href="/"
          className="inline-flex min-h-11 items-center gap-2 px-5 py-2.5 font-mono text-xs uppercase tracking-[1.4px] text-[#111315] bg-[#E83708] hover:bg-[#d43106] font-semibold transition-opacity duration-100"
        >
          ← Back to Home
        </a>
      </div>
    </div>
  );
}

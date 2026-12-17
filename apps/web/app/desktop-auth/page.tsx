'use client';

import { useEffect, useRef, useState } from 'react';
import { useAuth, useUser } from '@clerk/nextjs';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense } from 'react';

function parseLoopbackPort(raw: string | null): number {
  if (!raw || !/^\d{4,5}$/.test(raw)) return 18234;
  const n = Number(raw);
  return Number.isInteger(n) && n >= 1024 && n <= 65535 ? n : 18234;
}

function DesktopAuthInner() {
  const { isLoaded, isSignedIn, getToken } = useAuth();
  const { user } = useUser();
  const router = useRouter();
  const params = useSearchParams();
  const port = parseLoopbackPort(params.get('port'));
  const state = (params.get('state') || '').slice(0, 128);

  const [status, setStatus] = useState<'loading' | 'ready' | 'redirecting' | 'error'>('loading');
  const [callbackUrl, setCallbackUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const didRedirectRef = useRef(false);

  useEffect(() => {
    if (!isLoaded || didRedirectRef.current) return;
    if (!isSignedIn) {
      const target = `/desktop-auth?port=${port}${state ? `&state=${encodeURIComponent(state)}` : ''}`;
      router.replace(`/sign-in?redirect_url=${encodeURIComponent(target)}`);
      return;
    }

    let cancelled = false;
    (async () => {
      try {
        const token = await getToken();
        if (!token) {
          throw new Error('Could not obtain a Clerk session token.');
        }
        const email = user?.primaryEmailAddress?.emailAddress || '';
        const q = new URLSearchParams({ token });
        if (state) q.set('state', state);
        if (email) q.set('email', email);
        // Strictly pinned to localhost loopback — never redirects off-device.
        const url = `http://127.0.0.1:${port}/callback?${q.toString()}`;
        if (cancelled || didRedirectRef.current) return;
        didRedirectRef.current = true;
        setCallbackUrl(url);
        setStatus('redirecting');
        window.location.href = url;
      } catch (err) {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : 'Failed to complete desktop sign-in.');
        setStatus('error');
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [isLoaded, isSignedIn, getToken, user, port, state, router]);

  return (
    <main className="min-h-screen bg-[#111315] text-[#F4F1E9] flex items-center justify-center p-6">
      <div className="w-full max-w-md rounded-[4px] border border-[#414548] bg-[#202326] p-7">
        <div className="flex items-center gap-3 mb-5">
          <img src="/brand/13_Desktop_App_Icon.png" alt="NOXES" className="w-6 h-6 rounded-[4px] object-cover" />
          <img src="/brand/noxes-wordmark-vermilion.png" alt="NOXES" className="h-5 w-auto" />
        </div>

        <h1 className="text-lg font-semibold text-[#F4F1E9] mb-2">
          {status === 'error' ? 'Desktop sign-in failed' : 'Connecting NOXES Desktop'}
        </h1>

        <p className="text-sm text-[#9E988E] leading-relaxed mb-5">
          {status === 'loading' && 'Checking your browser session...'}
          {status === 'redirecting' &&
            `Signed in${user?.primaryEmailAddress?.emailAddress ? ` as ${user.primaryEmailAddress.emailAddress}` : ''}. Returning your session to NOXES for FiveM on 127.0.0.1:${port}.`}
          {status === 'error' && (error || 'Please try signing in again.')}
        </p>

        {callbackUrl && (
          <a
            href={callbackUrl}
            className="inline-flex items-center justify-center rounded-[4px] bg-[#E83708] hover:bg-[#D43106] px-5 min-h-[44px] text-sm font-semibold text-[#111315] transition-colors"
          >
            Open NOXES Desktop
          </a>
        )}
      </div>
    </main>
  );
}

export default function DesktopAuthPage() {
  return (
    <Suspense
      fallback={
        <main className="min-h-screen bg-[#0B0C0E] text-[#9E988E] flex items-center justify-center text-sm">
          Loading sign-in...
        </main>
      }
    >
      <DesktopAuthInner />
    </Suspense>
  );
}

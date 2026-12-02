'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@clerk/nextjs';
import { fetchOnboardingStatus } from '@/lib/api';
import { configureAuthFetch } from '@/lib/auth-fetch';
import SidebarNav from '@/components/dashboard/SidebarNav';
import { OnboardingTour } from '@/components/landing/OnboardingTour';

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const { isSignedIn, isLoaded, getToken } = useAuth();

  // Attach the Clerk session token to every orchestrator call made through
  // lib/api. getToken() refreshes near-expiry tokens automatically.
  useEffect(() => {
    configureAuthFetch(async () => {
      try {
        return await getToken();
      } catch {
        return null;
      }
    });
    return () => configureAuthFetch(null);
  }, [getToken]);

  useEffect(() => {
    if (!isLoaded) return;
    if (!isSignedIn) {
      router.push('/sign-in');
      return;
    }
    fetchOnboardingStatus()
      .then((res) => {
        if (!res.onboarded && !window.location.pathname.includes('/onboarding')) {
          router.replace('/dashboard/onboarding');
        }
      })
      .catch(() => {
        // If API fails, don't block — let user through
      });
  }, [isSignedIn, isLoaded, router]);

  if (!isLoaded) {
    return (
      <div className="h-screen bg-[#111315] flex items-center justify-center">
        <div className="font-mono text-xs text-[#68665F] uppercase tracking-widest">loading...</div>
      </div>
    );
  }

  return (
    <div className="flex h-[100dvh] overflow-hidden bg-[#0B0C0E] text-[#F4F1E9]">
      <SidebarNav />
      <main className="flex-1 flex flex-col overflow-hidden min-w-0 pt-14 lg:pt-0">
        {children}
      </main>
      <OnboardingTour />
    </div>
  );
}

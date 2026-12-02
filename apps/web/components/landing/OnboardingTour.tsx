'use client';

import { useState, useEffect } from 'react';
import { Joyride, Step } from 'react-joyride';
import { usePathname } from 'next/navigation';

export function OnboardingTour() {
  const [run, setRun] = useState(false);
  const [finished, setFinished] = useState(false);
  const pathname = usePathname();

  useEffect(() => {
    const lastRun = localStorage.getItem('nox-tour-last-run');
    const onboardingComplete = localStorage.getItem('nox-onboarding-complete');
    const now = Date.now();
    const skip = lastRun && now - parseInt(lastRun, 10) < 24 * 60 * 60 * 1000;
    if (!skip && onboardingComplete === 'true') {
      setRun(true);
      localStorage.removeItem('nox-onboarding-complete');
    }
  }, []);

  const steps: Step[] = [
    {
      target: '[data-tour="dashboard-header"]',
      content: 'Welcome to NOXES. Select any connected server or navigate modules from here.',
      placement: 'bottom',
    },
    {
      target: '[data-tour="server-cards"]',
      content: 'Your connected FiveM servers appear here with live player counts, FPS, and agent status.',
      placement: 'bottom',
    },
    {
      target: '[data-tour="nav-servers"]',
      content: 'Open any server to chat with the FiveM AI agent, scan resources, and propose file diffs.',
      placement: 'right',
    },
    {
      target: '[data-tour="nav-changes"]',
      content: 'Review proposed changes, inspect unified diffs, and approve or reject before deployment.',
      placement: 'right',
    },
    {
      target: '[data-tour="nav-resources"]',
      content: 'Browse server resources, edit manifests and configs, or roll back snapshots.',
      placement: 'right',
    },
    {
      target: '[data-tour="nav-docs"]',
      content: 'Read setup guides, agent connection instructions, and CLI references.',
      placement: 'right',
    },
    {
      target: '[data-tour="user-menu"]',
      content: 'Manage your account, plan usage, and workspace settings here.',
      placement: 'left',
    },
  ];

  const handleEvent = (data: { type: string; action: string; index: number }) => {
    if (data.type === 'tour:finished' || data.action === 'close') {
      setFinished(true);
      localStorage.setItem('nox-tour-last-run', Date.now().toString());
    }
  };

  if (pathname === '/' || !pathname.startsWith('/dashboard')) return null;
  if (finished) return null;

  return (
    <Joyride
      steps={steps}
      run={run}
      continuous
      onEvent={handleEvent}
      styles={{
        beacon: {
          background: 'transparent',
          border: 'none',
          borderRadius: '50%',
          height: 0,
          width: 0,
        },
        overlay: {
          background: '#0B0C0E',
          opacity: 0.72,
        },
        tooltip: {
          background: '#121417',
          border: '1px solid #23262B',
          borderRadius: 8,
          color: '#F4F1E9',
          maxWidth: 380,
          padding: 16,
        },
        tooltipContainer: {
          textAlign: 'left',
        },
        buttonPrimary: {
          background: '#E83708',
          borderRadius: 6,
          color: '#0B0C0E',
          fontSize: 12,
          fontWeight: 600,
          padding: '8px 14px',
        },
        buttonBack: {
          color: '#B6B0A4',
          fontSize: 12,
          marginRight: 8,
        },
        buttonSkip: {
          color: '#9E988E',
          fontSize: 12,
        },
      }}
      locale={{
        back: 'Back',
        close: 'Close',
        last: 'Finish',
        next: 'Next',
        skip: 'Skip',
      }}
    />
  );
}

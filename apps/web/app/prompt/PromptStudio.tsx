'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { SignInButton, UserButton, useUser } from '@clerk/nextjs';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import { ArrowLeft, ArrowRight, Check, ChevronDown, Copy, Download, FileText, MessageSquarePlus, PanelLeftClose, PanelLeftOpen, Search, SlidersHorizontal, Sparkles, Square, ThumbsDown, ThumbsUp } from 'lucide-react';
import { PromptInput } from '@/components/ui/ai-chat-input';
import { getVisitorId, trackEvent } from '@/lib/analytics';

type FileEntry = { path: string; content: string };
type Result = { prompt: string; files: FileEntry[]; notes?: string };
type Message = { id: string; role: 'user' | 'assistant'; content: string; result?: Result | null };
type Conversation = { id: string; title: string; updatedAt?: string };

const EASE_OUT = [0.23, 1, 0.32, 1] as const;

const PROMPT_MODES = [
  {
    id: 'general',
    label: 'General',
    hint: '',
    suggestions: [
      'Build a personal portfolio site that feels editorial and minimal',
      'Create a 90-day study plan to learn conversational Japanese',
      'Design a clear, step-by-step onboarding checklist for a new product',
    ],
  },
  {
    id: 'coding',
    label: 'Coding / Agent',
    hint: 'Optimize this as a precise technical / coding prompt with clear constraints, architecture, and acceptance criteria.',
    suggestions: [
      'Build a rate-limited Next.js API route with Zod validation and tests',
      'Refactor a React data table to support server pagination and sorting',
      'Write a system prompt for a code-review agent that catches security bugs',
    ],
  },
  {
    id: 'writing',
    label: 'Writing',
    hint: 'Optimize this for clear, human, well-structured writing with tone, audience, and format guidance.',
    suggestions: [
      'Turn rough product release notes into a concise founder update',
      'Draft a technical blog post explaining WebSockets without jargon',
      'Create an editing prompt that removes AI clichés from any draft',
    ],
  },
  {
    id: 'marketing',
    label: 'Marketing',
    hint: 'Optimize this for conversion-focused marketing copy with positioning, audience pain points, and CTA structure.',
    suggestions: [
      'Design a 4-email onboarding sequence for a small SaaS launch',
      'Write hero copy and 3 value pillars for a developer productivity tool',
      'Create a Product Hunt launch post with tagline, maker comment, and FAQ',
    ],
  },
  {
    id: 'design',
    label: 'Design / UI',
    hint: 'Optimize this for UI/UX or visual design with aesthetic direction, layout hierarchy, and interaction details.',
    suggestions: [
      'Design a calm, keyboard-first command palette and settings modal',
      'Create a mobile-first checkout flow with clear error states',
      'Specify a dark-mode analytics dashboard with accessible contrast',
    ],
  },
] as const;

type PromptModeId = (typeof PROMPT_MODES)[number]['id'];

const REFINEMENTS = [
  { label: 'Shorter', instruction: 'Make the optimized prompt more concise and direct while keeping all essential requirements.' },
  { label: 'Add constraints', instruction: 'Strengthen the optimized prompt with explicit constraints, edge cases, and quality criteria.' },
  { label: 'System prompt', instruction: 'Rewrite the optimized prompt as a reusable system prompt with role, rules, and output format.' },
  { label: 'More detail', instruction: 'Expand the optimized prompt with step-by-step structure and concrete examples.' },
] as const;

const GUEST_STORAGE_KEY = 'noxes_prompt_guest_messages_v1';
const GUEST_REMAINING_KEY = 'noxes_prompt_guest_remaining_v1';

const DETAIL_LEVELS = [
  {
    id: 'basic',
    label: 'Basic',
    description: 'Concise, ready-to-paste prompt without extra scaffolding',
    hint: 'Keep the prompt concise, simple, and ready to paste without unnecessary bloat.',
  },
  {
    id: 'detailed',
    label: 'Detailed',
    description: 'Thorough prompt with sections, constraints, and edge cases',
    hint: 'Create a thorough, well-structured prompt with clear sections, constraints, and edge cases.',
  },
  {
    id: 'grill',
    label: 'Grill me',
    description: 'Lyra interviews you with recommended defaults before generating (1 guest turn per round)',
    hint: 'ACTIVATE GRILL ME SKILL: Interview me in rounds (status="clarifying", empty prompt/files) walking down the design tree of my project/idea. Ask numbered questions (Q1, Q2, ...) with a concrete "-> Recommended: ..." answer for each so I can reply "yes" to accept defaults or answer specifically. Keep grilling across rounds until every key ambiguity is resolved or I tell you to generate.',
  },
] as const;

type DetailLevelId = (typeof DETAIL_LEVELS)[number]['id'];

const TARGET_AIS = [
  { id: 'auto', label: 'Any AI', description: 'Balanced structure that works across AI tools', hint: '' },
  { id: 'chatgpt', label: 'ChatGPT', description: 'Clear role, steps, and explicit output format', hint: 'Tailor the prompt for ChatGPT (clear role, step-by-step instructions, and explicit output format).' },
  { id: 'claude', label: 'Claude', description: 'Structured XML/markdown sections and explicit constraints', hint: 'Tailor the prompt for Claude (clear XML/markdown structure, explicit context, and direct constraints).' },
  { id: 'antigravity', label: 'Antigravity', description: 'Agentic goal, codebase context, and verification steps', hint: 'Tailor the prompt for Antigravity agentic coding (clear goal, codebase context, verification steps, and tool-friendly structure).' },
  { id: 'lovable', label: 'Lovable', description: 'App UI/UX flow, pages, data model, and visual style', hint: 'Tailor the prompt for Lovable app building (clear UI/UX flow, pages, components, data model, and visual style).' },
  { id: 'cursor', label: 'Cursor', description: 'File-aware IDE rules, stack, and acceptance criteria', hint: 'Tailor the prompt for Cursor IDE (file-aware instructions, tech stack, architecture rules, and acceptance criteria).' },
] as const;

type TargetAiId = (typeof TARGET_AIS)[number]['id'];

const EXPLICIT_AI_RE = /\b(chatgpt|gpt-?\d|openai|claude|anthropic|antigravity|anti-gravity|lovable|loveable|cursor)\b/i;
const EXPLICIT_DETAIL_RE = /\b(basic|simple|short|concise|detailed|thorough|comprehensive|in-depth)\b/i;

const promptStudioRedirect = {
  forceRedirectUrl: '/prompt',
  signUpForceRedirectUrl: '/prompt',
} as const;

export default function PromptStudio() {
  const { isLoaded, isSignedIn } = useUser();
  const [messages, setMessages] = useState<Message[]>([]);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [remaining, setRemaining] = useState<number | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [isMobile, setIsMobile] = useState(false);
  const [activeFile, setActiveFile] = useState<string | null>(null);
  const [historyQuery, setHistoryQuery] = useState('');
  const [mode, setMode] = useState<PromptModeId>('general');
  const [detailLevel, setDetailLevel] = useState<DetailLevelId>('detailed');
  const [targetAi, setTargetAi] = useState<TargetAiId>('auto');
  const [clarifying, setClarifying] = useState(false);
  const [settingsChangedNotice, setSettingsChangedNotice] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [ratings, setRatings] = useState<Record<string, 'up' | 'down'>>({});
  const scrollRef = useRef<HTMLDivElement>(null);
  const studioRef = useRef<HTMLElement>(null);
  const sidebarRef = useRef<HTMLElement>(null);
  const contentRef = useRef<HTMLElement>(null);
  const historyToggleRef = useRef<HTMLButtonElement>(null);
  const optionsRef = useRef<HTMLDetailsElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const historySearchRef = useRef<HTMLInputElement>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const settingsTimerRef = useRef<number | null>(null);
  const visitTrackedRef = useRef(false);

  const showSettingsNotice = useCallback(() => {
    setSettingsChangedNotice(true);
    if (settingsTimerRef.current !== null) {
      window.clearTimeout(settingsTimerRef.current);
    }
    settingsTimerRef.current = window.setTimeout(() => {
      setSettingsChangedNotice(false);
      settingsTimerRef.current = null;
    }, 2600);
  }, []);

  useEffect(() => {
    return () => {
      if (settingsTimerRef.current !== null) {
        window.clearTimeout(settingsTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!busy) {
      setElapsedSec(0);
      return;
    }
    const started = Date.now();
    const id = window.setInterval(() => {
      setElapsedSec(Math.floor((Date.now() - started) / 1000));
    }, 1000);
    return () => window.clearInterval(id);
  }, [busy]);

  useEffect(() => {
    const media = window.matchMedia('(max-width: 767px)');
    const updateLayout = () => {
      setIsMobile(media.matches);
      setSidebarOpen(!media.matches);
    };
    const updateViewport = () => {
      const viewport = window.visualViewport;
      // Ignore pinch zoom; only track the available screen when the keyboard
      // or browser chrome changes. No React renders on each viewport event.
      if (viewport && viewport.scale === 1) {
        studioRef.current?.style.setProperty('--prompt-viewport-height', `${viewport.height}px`);
      }
    };
    updateLayout();
    updateViewport();
    media.addEventListener('change', updateLayout);
    window.visualViewport?.addEventListener('resize', updateViewport);
    window.addEventListener('resize', updateViewport);
    return () => {
      media.removeEventListener('change', updateLayout);
      window.visualViewport?.removeEventListener('resize', updateViewport);
      window.removeEventListener('resize', updateViewport);
    };
  }, []);

  useEffect(() => {
    const sidebar = sidebarRef.current;
    const content = contentRef.current;
    if (!sidebar || !content) return;
    sidebar.inert = !sidebarOpen;
    content.inert = isMobile && sidebarOpen;
    if (!sidebarOpen || !isMobile) return;
    const previousFocus = document.activeElement as HTMLElement | null;
    const controls = () => Array.from(sidebar.querySelectorAll<HTMLElement>('a[href], button:not(:disabled), input:not(:disabled)'));
    controls()[0]?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setSidebarOpen(false);
      if (event.key !== 'Tab') return;
      const items = controls();
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault(); last?.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault(); first?.focus();
      }
    };
    sidebar.addEventListener('keydown', onKeyDown);
    return () => {
      content.inert = false;
      sidebar.removeEventListener('keydown', onKeyDown);
      if (previousFocus?.isConnected) previousFocus.focus();
      else historyToggleRef.current?.focus();
    };
  }, [sidebarOpen, isMobile]);

  useEffect(() => {
    if (!isLoaded || visitTrackedRef.current) return;
    visitTrackedRef.current = true;
    trackEvent('prompt_studio.visit', { signedIn: Boolean(isSignedIn) });
  }, [isLoaded, isSignedIn]);

  const startNewRef = useRef<() => void>(() => {});

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || !e.shiftKey) return;
      const key = e.key.toLowerCase();
      if (key === 'o') {
        e.preventDefault();
        startNewRef.current();
      } else if (key === 'f') {
        e.preventDefault();
        setSidebarOpen(true);
        window.setTimeout(() => historySearchRef.current?.focus(), 40);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    if (!isLoaded || isSignedIn) return;
    try {
      const savedRem = window.localStorage.getItem(GUEST_REMAINING_KEY);
      if (savedRem) {
        const parsed = JSON.parse(savedRem) as { date?: string; remaining?: number };
        const today = new Date().toISOString().slice(0, 10);
        if (parsed.date === today && typeof parsed.remaining === 'number') {
          setRemaining(parsed.remaining);
        }
      }
    } catch {
      // Ignore malformed guest remaining cache.
    }
  }, [isLoaded, isSignedIn]);

  useEffect(() => {
    if (!isLoaded || isSignedIn || messages.length > 0) return;
    try {
      const saved = window.localStorage.getItem(GUEST_STORAGE_KEY);
      if (!saved) return;
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed) && parsed.length > 0) {
        setMessages(parsed);
      }
    } catch {
      // Ignore malformed guest cache.
    }
  }, [isLoaded, isSignedIn, messages.length]);

  useEffect(() => {
    if (!isLoaded || isSignedIn) return;
    try {
      if (messages.length > 0) {
        window.localStorage.setItem(GUEST_STORAGE_KEY, JSON.stringify(messages.slice(-20)));
      } else {
        window.localStorage.removeItem(GUEST_STORAGE_KEY);
      }
    } catch {
      // Ignore storage quota errors.
    }
  }, [isLoaded, isSignedIn, messages]);

  const refreshConversations = useCallback(async () => {
    if (!isSignedIn) return;
    try {
      const response = await fetch('/api/prompt/conversations', { cache: 'no-store' });
      if (response.ok) {
        const data = await response.json();
        setConversations(data.conversations || []);
      }
    } catch {
      // The chat remains usable if history cannot be loaded.
    }
  }, [isSignedIn]);

  useEffect(() => { void refreshConversations(); }, [refreshConversations]);
  useEffect(() => {
    if (messages.length === 0 && !busy) return;
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }, [messages, busy]);

  const startNew = () => {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    if (messages.length > 0) {
      trackEvent('prompt_studio.new_prompt', { previousTurns: messages.length });
    }
    setMessages([]);
    setConversationId(null);
    setError('');
    setText('');
    setClarifying(false);
    setActiveFile(null);
    if (!isSignedIn) {
      try {
        window.localStorage.removeItem(GUEST_STORAGE_KEY);
      } catch {
        // Ignore storage errors.
      }
    }
    if (window.innerWidth < 768) setSidebarOpen(false);
    inputRef.current?.focus();
  };
  startNewRef.current = startNew;

  const openConversation = async (id: string) => {
    setError('');
    trackEvent('prompt_studio.open_conversation');
    if (window.innerWidth < 768) setSidebarOpen(false);
    try {
      const response = await fetch(`/api/prompt/conversations/${encodeURIComponent(id)}`, { cache: 'no-store' });
      if (!response.ok) throw new Error('Could not open this conversation.');
      const data = await response.json();
      setConversationId(data.conversation.id);
      setMessages((data.messages || []).map((message: any) => ({
        id: message.id,
        role: message.role === 'assistant' ? 'assistant' : 'user',
        content: message.content,
        result: message.result || null,
      })));
      setActiveFile(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not open this conversation.');
    }
  };

  const recoverSavedConversation = async (pendingMessage: string, knownConversationId: string | null) => {
    if (!isSignedIn) return false;

    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        const candidates = knownConversationId ? [knownConversationId] : await fetch('/api/prompt/conversations', { cache: 'no-store' })
          .then(async (response) => response.ok ? (await response.json()).conversations || [] : [])
          .then((items: Conversation[]) => items.slice(0, 3).map((item) => item.id));

        for (const id of candidates) {
          const response = await fetch(`/api/prompt/conversations/${encodeURIComponent(id)}`, { cache: 'no-store' });
          if (!response.ok) continue;
          const data = await response.json();
          const savedMessages = (data.messages || []).map((saved: any) => ({
            id: saved.id,
            role: saved.role === 'assistant' ? 'assistant' as const : 'user' as const,
            content: saved.content,
            result: saved.result || null,
          }));
          const userIndex = savedMessages.map((saved: Message) => saved.role === 'user' && saved.content === pendingMessage).lastIndexOf(true);
          if (userIndex < 0 || !savedMessages.slice(userIndex + 1).some((saved: Message) => saved.role === 'assistant')) continue;
          setConversationId(data.conversation.id);
          setMessages(savedMessages);
          setActiveFile(null);
          void refreshConversations();
          return true;
        }
      } catch {
        // Retry briefly: the backend may still be committing a result after a dropped response.
      }
      await new Promise((resolve) => window.setTimeout(resolve, 1_200));
    }
    return false;
  };

  const cancelRequest = () => {
    if (!abortControllerRef.current) return;
    abortControllerRef.current.abort();
    abortControllerRef.current = null;
    setBusy(false);
    trackEvent('prompt_studio.cancel', { signedIn: Boolean(isSignedIn) });
  };

  const rateOutput = async (messageId: string, vote: 'up' | 'down') => {
    if (ratings[messageId] === vote) return;
    setRatings((prev) => ({ ...prev, [messageId]: vote }));
    trackEvent('prompt_studio.rate', { vote, signedIn: Boolean(isSignedIn) });
    try {
      await fetch('/api/feedback', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          category: vote === 'up' ? 'praise' : 'other',
          rating: vote === 'up' ? 5 : 2,
          message: `Prompt Studio inline rating: ${vote === 'up' ? 'Thumbs up' : 'Thumbs down'}`,
          path: '/prompt',
          visitorId: getVisitorId(),
        }),
      });
    } catch {
      // Non-blocking feedback.
    }
  };

  const submit = async (
    value = text,
    source: 'custom' | 'suggestion' | 'generate_files' | 'refinement' = 'custom'
  ) => {
    const rawMessage = value.trim();
    if (!rawMessage || busy) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setError('You appear to be offline. Reconnect and try again.');
      return;
    }
    const selectedMode = PROMPT_MODES.find((item) => item.id === mode);
    const selectedDetail = DETAIL_LEVELS.find((item) => item.id === detailLevel);
    const selectedAi = TARGET_AIS.find((item) => item.id === targetAi);

    const isGrillMe = detailLevel === 'grill';
    const contextHints: string[] = [];
    if (selectedMode?.hint) {
      contextHints.push(`[Focus: ${selectedMode.label}] ${selectedMode.hint}`);
    }
    if (isGrillMe) {
      contextHints.push(`[Grill Me Skill] ${selectedDetail?.hint}`);
    } else if (selectedDetail && !EXPLICIT_DETAIL_RE.test(rawMessage)) {
      contextHints.push(`[Detail: ${selectedDetail.label}] ${selectedDetail.hint}`);
    }
    if (selectedAi && selectedAi.hint && !EXPLICIT_AI_RE.test(rawMessage)) {
      contextHints.push(`[Target AI: ${selectedAi.label}] ${selectedAi.hint}`);
    }

    const payloadMessage = contextHints.length > 0
      ? `${rawMessage}\n\n${contextHints.join('\n')}`
      : rawMessage;

    setError('');
    setText('');
    setClarifying(false);
    const startedAt = Date.now();
    trackEvent('prompt_studio.submit', {
      source,
      mode,
      detailLevel,
      grillMe: isGrillMe,
      targetAi,
      isFollowUp: messages.length > 0,
      signedIn: Boolean(isSignedIn),
    });
    const userMessage: Message = { id: crypto.randomUUID(), role: 'user', content: rawMessage };
    const nextMessages = [...messages, userMessage];
    setMessages(nextMessages);
    setBusy(true);

    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      const response = await fetch('/api/prompt/generate', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          message: payloadMessage,
          grillMe: isGrillMe,
          async: true,
          conversationId,
          history: conversationId ? undefined : messages.map(({ role, content, result }) => ({ role, content, result })),
        }),
      });
      let data = await response.json().catch(() => ({} as Record<string, any>));
      if (response.status === 202 && typeof data.jobId === 'string') {
        const jobId = data.jobId;
        const pollDeadline = Date.now() + 195_000;
        let transientErrors = 0;
        while (true) {
          if (controller.signal.aborted) throw new DOMException('Aborted', 'AbortError');
          if (Date.now() > pollDeadline) {
            throw new Error('Prompt generation took too long for this request. Try a shorter description, or ask for fewer files, then try again.');
          }
          await new Promise<void>((resolve, reject) => {
            const onAbort = () => {
              clearTimeout(timer);
              reject(new DOMException('Aborted', 'AbortError'));
            };
            const timer = setTimeout(() => {
              controller.signal.removeEventListener('abort', onAbort);
              resolve();
            }, 1500);
            controller.signal.addEventListener('abort', onAbort, { once: true });
          });
          const pollResponse = await fetch(`/api/prompt/jobs/${encodeURIComponent(jobId)}`, {
            cache: 'no-store',
            signal: controller.signal,
          });
          const pollData = await pollResponse.json().catch(() => ({} as Record<string, any>));
          if (pollResponse.status === 503 && transientErrors < 3) {
            transientErrors++;
            continue;
          }
          if (!pollResponse.ok) {
            if (pollResponse.status === 429) {
              throw new Error(pollData.error || 'Rate limit reached — please wait a moment and try again.');
            }
            if (pollResponse.status >= 500) {
              throw new Error(pollData.error || 'The prompt service is temporarily unavailable. Please try again.');
            }
            throw new Error(pollData.error || 'Prompt generation failed. Please try again.');
          }
          transientErrors = 0;
          if (pollData.jobStatus === 'pending' || (!('message' in pollData) && pollData.status === 'pending')) {
            continue;
          }
          data = pollData;
          break;
        }
      } else if (!response.ok) {
        if (response.status === 429) {
          throw new Error(data.error || 'Rate limit reached — please wait a moment and try again.');
        }
        if (response.status >= 500) {
          throw new Error(data.error || 'The prompt service is temporarily unavailable. Please try again.');
        }
        throw new Error(data.error || 'Prompt generation failed. Please try again.');
      }
      if (data.conversationId) setConversationId(data.conversationId);
      if (typeof data.remaining === 'number') {
        setRemaining(data.remaining);
        if (!isSignedIn) {
          try {
            window.localStorage.setItem(
              GUEST_REMAINING_KEY,
              JSON.stringify({ date: new Date().toISOString().slice(0, 10), remaining: data.remaining })
            );
          } catch {
            // Ignore storage quota errors.
          }
        }
      }
      const result: Result | null = data.result || null;
      setClarifying(data.status === 'clarifying' || (!result && isGrillMe));
      trackEvent('prompt_studio.generated', {
        source,
        mode,
        signedIn: Boolean(isSignedIn),
        hasFiles: Boolean(result?.files?.length),
        fileCount: result?.files?.length ?? 0,
        durationMs: Date.now() - startedAt,
      });
      const assistantMessage: Message = {
        id: crypto.randomUUID(),
        role: 'assistant',
        content: data.message || 'Your prompt is ready.',
        result,
      };
      setMessages((current) => [...current, assistantMessage]);
      setActiveFile(null);
      if (isSignedIn) void refreshConversations();
    } catch (err) {
      if ((err as { name?: string })?.name === 'AbortError') {
        if (source === 'custom') setText((cur) => cur || rawMessage);
        setError('Generation cancelled.');
        return;
      }
      if (await recoverSavedConversation(payloadMessage, conversationId)) return;
      if (source === 'custom') setText((cur) => cur || rawMessage);
      const errMsg = err instanceof Error ? err.message : 'Prompt generation failed. Please try again.';
      trackEvent('prompt_studio.error', {
        source,
        mode,
        signedIn: Boolean(isSignedIn),
        error: errMsg.slice(0, 160),
      });
      setError(errMsg);
    } finally {
      abortControllerRef.current = null;
      setBusy(false);
    }
  };

  const hasMessages = messages.length > 0;
  const activeMode = PROMPT_MODES.find((item) => item.id === mode) ?? PROMPT_MODES[0];
  const filteredConversations = historyQuery.trim()
    ? conversations.filter((c) => c.title.toLowerCase().includes(historyQuery.trim().toLowerCase()))
    : conversations;

  return (
    <MotionConfig reducedMotion="user">
      <main ref={studioRef} className="prompt-studio relative flex h-[var(--prompt-viewport-height,100dvh)] overflow-hidden bg-[#111315] text-[#F4F1E9]">

        {/* Mobile drawer backdrop */}
        <AnimatePresence>
          {sidebarOpen && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2, ease: EASE_OUT }}
              onClick={() => setSidebarOpen(false)}
              className="fixed inset-0 z-20 bg-black/60 md:hidden"
            />
          )}
        </AnimatePresence>

        <aside
          ref={sidebarRef}
          role={isMobile ? 'dialog' : undefined}
          aria-label="Prompt history"
          aria-modal={isMobile && sidebarOpen ? true : undefined}
          aria-hidden={!sidebarOpen}
          className={`${sidebarOpen ? 'w-[252px]' : 'invisible w-0'} relative z-30 shrink-0 overflow-hidden border-r border-[#414548] bg-[#202326] max-md:absolute max-md:inset-y-0 max-md:left-0 ${sidebarOpen ? 'max-md:w-[min(288px,85vw)]' : 'max-md:w-0 max-md:border-r-0'}`}
        >
          <div className="flex h-full w-[252px] flex-col max-md:w-[min(288px,85vw)]">
            <div className="flex h-14 items-center justify-between border-b border-[#23262B] px-4">
              <Link href="/" className="flex items-center gap-2.5 text-[#F4F1E9] transition-opacity hover:opacity-85" aria-label="Noxes Studio home">
                <img src="/brand/noxes-wordmark-vermilion.png" alt="NOXES" width={885} height={294} className="h-6 w-auto object-contain" />
              </Link>
              <button
                onClick={() => setSidebarOpen(false)}
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[6px] text-[#9E988E] transition-colors hover:bg-white/[0.06] hover:text-[#EAE6DC]"
                aria-label="Close history sidebar"
              >
                <PanelLeftClose size={16} />
              </button>
            </div>

            <button
              onClick={startNew}
              title="New prompt (Ctrl+Shift+O)"
              className="mx-3 mt-3 flex min-h-11 items-center gap-2 rounded-[6px] border border-[#E83708]/40 bg-[#E83708]/12 px-3 text-xs font-medium text-[#EAE6DC] transition-colors duration-150 hover:border-[#E83708]/70 hover:bg-[#E83708]/20"
            >
              <MessageSquarePlus size={14} className="text-[#E83708]" /> New prompt
            </button>

            <div className="px-4 pb-1.5 pt-5 text-xs font-medium text-[#9E988E]">History</div>
            {isSignedIn && conversations.length > 0 && (
              <div className="px-3 pb-2">
                <div className="relative">
                  <Search size={12} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[#9E988E]" />
                  <input
                    ref={historySearchRef}
                    type="text"
                    value={historyQuery}
                    onChange={(e) => setHistoryQuery(e.target.value)}
                    placeholder="Search prompts… (Ctrl+Shift+F)"
                    aria-label="Search prompt history"
                    className="h-11 w-full rounded-[6px] border border-[#23262B] bg-[#121417] pl-7 pr-2.5 text-base text-[#EAE6DC] placeholder:text-[#9E988E] transition-colors focus:border-[#E83708] focus:outline-none"
                  />
                </div>
              </div>
            )}

            <div className="min-h-0 flex-1 overflow-y-auto px-2">
              {isSignedIn ? (
                filteredConversations.length ? (
                  filteredConversations.map((conversation) => (
                    <button
                      key={conversation.id}
                      onClick={() => void openConversation(conversation.id)}
                      className={`mb-0.5 min-h-11 w-full truncate rounded-[6px] px-2.5 py-2 text-left text-xs transition-colors duration-150 ${
                        conversation.id === conversationId
                          ? 'bg-white/[0.08] font-medium text-[#EAE6DC]'
                          : 'text-[#9E988E] hover:bg-white/[0.04] hover:text-[#EAE6DC]'
                      }`}
                    >
                      {conversation.title}
                    </button>
                  ))
                ) : (
                  <p className="px-2.5 py-2 text-xs leading-5 text-[#9E988E]">
                    {conversations.length ? 'No matching prompts.' : 'Your saved prompt chats will appear here.'}
                  </p>
                )
              ) : (
                <div className="mx-1 mt-1 rounded-[6px] border border-[#23262B] bg-[#121417] px-3 py-3 text-xs leading-5 text-[#9E988E]">
                  Sign in to keep a searchable history of your prompt projects.
                </div>
              )}
            </div>

            <div className="border-t border-[#23262B] p-3">
              {isSignedIn ? (
                <div className="flex items-center gap-2.5 text-xs text-[#9E988E]">
                  <UserButton /> <span className="truncate">Signed in · history saved</span>
                </div>
              ) : (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs text-[#9E988E]">Saved in this browser</span>
                  <SignInButton mode="modal" {...promptStudioRedirect}>
                    <button
                      data-track="prompt_studio.sign_in_click"
                      data-track-label="sidebar"
                      className="min-h-11 rounded-[6px] border border-[#23262B] bg-[#121417] px-2.5 py-1.5 text-xs text-[#EAE6DC] transition-colors hover:border-[#343942]"
                    >
                      Sign in
                    </button>
                  </SignInButton>
                </div>
              )}
            </div>
          </div>
        </aside>

        <section ref={contentRef} className="relative z-10 flex min-w-0 flex-1 flex-col">
          <header className="flex h-14 shrink-0 items-center justify-between gap-1 border-b border-[#414548] px-2 md:px-6">
            <div className="flex min-w-0 items-center gap-1 md:gap-3">
              {!sidebarOpen && (
                <button
                  ref={historyToggleRef}
                  onClick={() => setSidebarOpen(true)}
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[6px] text-[#9E988E] transition-colors hover:bg-white/[0.06] hover:text-[#EAE6DC]"
                  aria-label="Open history sidebar"
                >
                  <PanelLeftOpen size={16} />
                </button>
              )}
              <div className="flex min-w-0 items-center gap-2">
                <Link href="/" aria-label="NOXES home" className="hidden min-h-11 items-center gap-1 text-xs text-[#9E988E] transition-colors hover:text-[#E83708] sm:inline-flex">
                  <ArrowLeft aria-hidden="true" size={12} /> NOXES
                </Link>
                <span className="hidden text-[#414548] sm:inline">/</span>
                <span className="truncate text-sm font-medium text-[#F4F1E9]">Prompt Studio</span>
                <span className="hidden rounded-[6px] border border-[#23262B] bg-[#121417] px-2 py-0.5 text-xs text-[#9E988E] sm:inline-block">
                  {activeMode.label}
                </span>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-1 md:gap-2.5">
              <button type="button" onClick={startNew} aria-label="New prompt" title="New prompt" className="flex h-11 w-11 items-center justify-center rounded-md text-[#B6B0A4] hover:bg-[#202326] hover:text-[#F4F1E9] md:hidden">
                <MessageSquarePlus size={18} />
              </button>
              {isLoaded && isSignedIn && (
                <Link
                  href="/dashboard"
                  className="hidden rounded-[6px] border border-[#23262B] bg-[#121417] px-2.5 py-1.5 text-xs font-medium text-[#9E988E] transition-colors hover:border-[#343942] hover:text-[#EAE6DC] sm:inline-block"
                >
                  FiveM Workspace
                </Link>
              )}
              {isLoaded && !isSignedIn && (
                <SignInButton mode="modal" {...promptStudioRedirect}>
                  <button
                    data-track="prompt_studio.sign_in_click"
                    data-track-label="header"
                    className="min-h-11 rounded-[6px] border border-[#23262B] bg-[#121417] px-3 py-1.5 text-xs font-medium text-[#EAE6DC] transition-colors hover:border-[#343942]"
                  >
                    Sign in
                  </button>
                </SignInButton>
              )}
              {isLoaded && isSignedIn && <UserButton />}
            </div>
          </header>

          <div ref={scrollRef} className="prompt-conversation flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain">
            {!hasMessages ? (
              <div className="mx-auto w-full max-w-[680px] px-4 py-5 sm:py-8 md:px-8">
                <motion.div
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.3, ease: EASE_OUT }}
                >
                  <div className="mb-4 hidden h-9 w-9 items-center justify-center rounded-[8px] border border-[#E83708]/35 bg-[#E83708]/10 text-[#E83708] md:flex">
                    <Sparkles size={17} />
                  </div>
                  <h1 className="max-w-xl text-balance font-sans text-2xl font-semibold leading-tight tracking-[-0.02em] text-[#F4F1E9] md:text-3xl">
                    What do you want to create?
                  </h1>
                  <p className="mt-2.5 max-w-lg text-[0.9375rem] leading-6 text-[#9E988E]">
                    Lyra, your prompt assistant, turns a rough idea into a prompt you can refine and keep.
                  </p>

                  <div className="mt-4 flex flex-wrap gap-1.5">
                    {PROMPT_MODES.map((item) => {
                      const selected = mode === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          aria-pressed={selected}
                          onClick={() => {
                            setMode(item.id);
                            trackEvent('prompt_studio.mode_select', { mode: item.id });
                          }}
                          className={`min-h-11 rounded-[6px] border px-3 py-1 text-xs font-medium transition-colors duration-150 ${
                            selected
                              ? 'border-[#E83708] bg-[#E83708]/15 text-[#EAE6DC]'
                              : 'border-[#23262B] bg-[#121417] text-[#9E988E] hover:border-[#343942] hover:text-[#EAE6DC]'
                          }`}
                        >
                          {item.label}
                        </button>
                      );
                    })}
                  </div>
                </motion.div>

                <AnimatePresence mode="wait">
                  <motion.div
                    key={activeMode.id}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.2, ease: EASE_OUT }}
                    className="mt-4 grid gap-2 md:mt-6"
                  >
                    {activeMode.suggestions.map((suggestion) => (
                      <button
                        key={suggestion}
                        onClick={() => void submit(suggestion, 'suggestion')}
                        className="group flex min-h-11 items-center justify-between gap-3 rounded-[8px] border border-[#23262B] bg-[#121417] px-3.5 py-2.5 text-left text-[0.9375rem] text-[#9E988E] transition-colors duration-150 hover:border-[#E83708]/50 hover:text-[#EAE6DC]"
                      >
                        <span>{suggestion}</span>
                        <ArrowRight size={15} className="shrink-0 text-[#9E988E] transition-colors duration-150 group-hover:text-[#E83708]" />
                      </button>
                    ))}
                  </motion.div>
                </AnimatePresence>

                {!isSignedIn && (
                  <p className="mt-4 text-xs leading-5 text-[#9E988E]">
                    {remaining === null ? '5 guest generations each day' : `${remaining} guest generations left today`} · Sign in to save history and download project files
                  </p>
                )}
              </div>
            ) : (
              <div className="mx-auto w-full max-w-[680px] px-4 pb-6 pt-5 md:px-8 md:pt-8">
                {messages.map((message) => (
                  <motion.article
                    key={message.id}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.22, ease: EASE_OUT }}
                    className={`mb-6 min-w-0 ${message.role === 'user' ? 'ml-auto max-w-[85%]' : 'max-w-full'}`}
                  >
                    <div className="mb-1.5 flex items-center gap-2 text-xs font-medium text-[#9E988E]">
                      {message.role === 'assistant' ? (
                        <span className="flex h-4 w-4 items-center justify-center rounded-[4px] bg-[#E83708] text-[#0B0C0E]">
                          <Sparkles size={10} />
                        </span>
                      ) : (
                        <span className="h-4 w-4 rounded-[4px] bg-[#3A3E44]" />
                      )}
                      {message.role === 'assistant' ? 'Lyra' : 'You'}
                    </div>
                    <div
                      className={`whitespace-pre-wrap break-words [overflow-wrap:anywhere] text-[0.9375rem] leading-6 ${
                        message.role === 'user'
                          ? 'rounded-[8px] border border-[#23262B] bg-[#181A1D] px-3.5 py-2.5 text-[#EAE6DC]'
                          : 'text-[#EAE6DC]'
                      }`}
                    >
                      {message.content}
                    </div>
                    {message.result && (
                      <PromptOutput
                        result={message.result}
                        signedIn={Boolean(isSignedIn)}
                        conversationId={conversationId}
                        activeFile={activeFile}
                        setActiveFile={setActiveFile}
                        busy={busy}
                        rating={ratings[message.id]}
                        onRate={(vote) => void rateOutput(message.id, vote)}
                        onRefine={(instruction, label) => {
                          trackEvent('prompt_studio.refine_click', { label });
                          void submit(instruction, 'refinement');
                        }}
                        onGenerateFiles={() => {
                          trackEvent('prompt_studio.generate_files', { signedIn: Boolean(isSignedIn) });
                          void submit('Please create the relevant project documentation files for the prompt we just made. Keep the optimized prompt intact and return any useful files for download.', 'generate_files');
                        }}
                      />
                    )}
                  </motion.article>
                ))}

                <AnimatePresence>
                  {busy && (
                    <motion.div
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -4 }}
                      transition={{ duration: 0.18, ease: EASE_OUT }}
                      className="mb-6 flex items-center justify-between gap-3 rounded-lg border border-white/[0.07] bg-[#181B20] px-3.5 py-2.5 text-xs text-[#9E988E]"
                    >
                      <span className="flex items-center gap-2.5">
                        <span className="flex items-center gap-1" aria-hidden="true">
                          <span className="prompt-pulse-dot h-1.5 w-1.5 rounded-full bg-[#E83708]" />
                          <span className="prompt-pulse-dot h-1.5 w-1.5 rounded-full bg-[#E83708]" style={{ animationDelay: '180ms' }} />
                          <span className="prompt-pulse-dot h-1.5 w-1.5 rounded-full bg-[#E83708]" style={{ animationDelay: '360ms' }} />
                        </span>
                        <span>Lyra is shaping your prompt</span>
                        <span className="font-mono tabular-nums text-[#EAE6DC]" aria-label={`Elapsed time ${elapsedSec} seconds`}>
                          {elapsedSec}s
                        </span>
                      </span>
                      <button
                        type="button"
                        onClick={cancelRequest}
                        className="inline-flex min-h-11 items-center gap-1.5 rounded-[6px] border border-[#23262B] px-2.5 py-1 text-xs text-[#EAE6DC] transition-colors hover:border-[#E83708] hover:text-[#E83708]"
                      >
                        <Square size={10} className="fill-current" /> Stop
                      </button>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            )}
            {(error || (clarifying && !busy)) && (
              <div className="mx-auto w-full max-w-[680px] shrink-0 px-4 pb-3">
                {error && (
                  <div role="alert" className="mx-auto mb-2 max-w-[680px] rounded-[6px] border border-[#E83708]/50 bg-[#E83708]/10 px-3 py-2 text-xs leading-5 text-[#EAE6DC]">
                    {error}
                    {error.includes('Sign in') && (
                      <SignInButton mode="modal" {...promptStudioRedirect}>
                        <button className="ml-2 underline underline-offset-4">Sign in</button>
                      </SignInButton>
                    )}
                  </div>
                )}
                {clarifying && !busy && (
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2 rounded-[6px] border border-[#23262B] bg-[#121417] px-3 py-2">
                    <span className="text-xs text-[#9E988E]">
                      Answer above, or use Lyra&apos;s recommended defaults:
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => void submit('Yes, accept all your recommended answers and continue.', 'custom')}
                        className="min-h-11 rounded-[6px] border border-[#E83708]/60 bg-[#E83708]/15 px-2.5 py-1 text-xs font-medium text-[#EAE6DC] transition-colors duration-150 hover:bg-[#E83708]/25"
                      >
                        Accept recommended
                      </button>
                      <button
                        type="button"
                        onClick={() => void submit('Just go ahead and generate the final optimized prompt now using sensible defaults.', 'custom')}
                        className="min-h-11 rounded-[6px] border border-[#23262B] bg-[#181A1F] px-2.5 py-1 text-xs text-[#9E988E] transition-colors duration-150 hover:text-[#EAE6DC]"
                      >
                        Generate now
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          <div onFocusCapture={(event) => {
            if (isMobile && event.target instanceof HTMLTextAreaElement && optionsRef.current) optionsRef.current.open = false;
          }} className="prompt-composer shrink-0 border-t border-[#414548] bg-[#111315] px-3 pb-[max(8px,env(safe-area-inset-bottom))] md:px-6 md:pb-4">
            <div className="mx-auto max-w-[680px]">
              <details ref={optionsRef} className="prompt-options group">
                <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 text-xs text-[#B6B0A4] [&::-webkit-details-marker]:hidden">
                  <span className="flex shrink-0 items-center gap-2"><SlidersHorizontal size={14} /> Options</span>
                  <span className="flex min-w-0 items-center gap-2">
                    <span className="truncate">{DETAIL_LEVELS.find((item) => item.id === detailLevel)?.label} · {TARGET_AIS.find((item) => item.id === targetAi)?.label}</span>
                    <ChevronDown size={14} className="shrink-0 group-open:rotate-180" />
                  </span>
                </summary>
                <div className="mb-2 max-h-[calc(var(--prompt-viewport-height,100dvh)*0.35)] overflow-y-auto overscroll-contain rounded-md border border-[#414548] bg-[#202326] p-3">
                  <div className="grid gap-3 sm:grid-cols-3">
                    <label className="grid min-w-0 gap-1 text-xs text-[#B6B0A4]">
                      Focus
                      <select aria-label="Prompt focus mode" value={mode} onChange={(event) => {
                        const next = event.target.value as PromptModeId;
                        setMode(next);
                        if (hasMessages) showSettingsNotice();
                        trackEvent('prompt_studio.mode_select', { mode: next });
                      }} className="min-h-11 w-full min-w-0 rounded border border-[#414548] bg-[#111315] px-2 text-base text-[#F4F1E9]">
                        {PROMPT_MODES.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
                      </select>
                    </label>
                    <label className="grid min-w-0 gap-1 text-xs text-[#B6B0A4]">
                      Detail
                      <select aria-label="Prompt detail level" value={detailLevel} onChange={(event) => {
                        const next = event.target.value as DetailLevelId;
                        setDetailLevel(next);
                        if (hasMessages) showSettingsNotice();
                        trackEvent('prompt_studio.detail_select', { detailLevel: next });
                      }} className="min-h-11 w-full min-w-0 rounded border border-[#414548] bg-[#111315] px-2 text-base text-[#F4F1E9]">
                        {DETAIL_LEVELS.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
                      </select>
                    </label>
                    <label className="grid min-w-0 gap-1 text-xs text-[#B6B0A4]">
                      Target AI
                      <select id="target-ai-select" aria-label="Target AI" value={targetAi} onChange={(event) => {
                        const next = event.target.value as TargetAiId;
                        setTargetAi(next);
                        if (hasMessages) showSettingsNotice();
                        trackEvent('prompt_studio.target_ai_select', { targetAi: next });
                      }} className="min-h-11 w-full min-w-0 rounded border border-[#414548] bg-[#111315] px-2 text-base text-[#F4F1E9]">
                        {TARGET_AIS.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
                      </select>
                    </label>
                  </div>
                  <p className="mt-2 text-xs leading-5 text-[#B6B0A4]">{DETAIL_LEVELS.find((item) => item.id === detailLevel)?.description}. {TARGET_AIS.find((item) => item.id === targetAi)?.description}.</p>
                  {settingsChangedNotice && <p role="status" className="mt-1 text-xs text-[#E2A18D]">These settings apply to your next message.</p>}
                  <div className="mt-2 flex items-center justify-between gap-2 border-t border-[#414548] pt-2">
                    <span className="text-xs leading-5 text-[#B6B0A4]">{!isSignedIn ? 'Saved in this browser. Sign in for searchable history and file downloads.' : 'Your prompt history is saved to your account.'}</span>
                    <button type="button" onClick={() => { if (optionsRef.current) { optionsRef.current.open = false; optionsRef.current.querySelector('summary')?.focus(); } }} className="min-h-11 shrink-0 rounded border border-[#414548] px-3 text-sm text-[#F4F1E9] hover:bg-[#414548]">Done</button>
                  </div>
                </div>
              </details>

              <PromptInput
                ref={inputRef}
                value={text}
                onChange={setText}
                onSubmit={(message) => void submit(message)}
                placeholder={clarifying ? "Answer Lyra's questions or accept recommended defaults…" : undefined}
                disabled={busy}
                isSubmitting={busy}
              />
              <div className="mt-1 flex items-center justify-between gap-2 px-1 text-[11px] leading-4 text-[#B6B0A4]">
                <span>{!isSignedIn ? (remaining === null ? '5 free turns/day' : `${remaining} turns left today`) : 'History saved'}</span>
                <span>Review AI output before use.</span>
              </div>
            </div>
          </div>
        </section>
      </main>
    </MotionConfig>
  );
}

function PromptOutput({ result, signedIn, conversationId, activeFile, setActiveFile, onGenerateFiles, onRefine, onRate, rating, busy }: {
  result: Result;
  signedIn: boolean;
  conversationId: string | null;
  activeFile: string | null;
  setActiveFile: (path: string | null) => void;
  onGenerateFiles: () => void;
  onRefine: (instruction: string, label: string) => void;
  onRate: (vote: 'up' | 'down') => void;
  rating?: 'up' | 'down';
  busy: boolean;
}) {
  const [copied, setCopied] = useState(false);
  const [copiedFile, setCopiedFile] = useState<string | null>(null);

  const handleCopyPrompt = async () => {
    try {
      await navigator.clipboard.writeText(result.prompt);
      trackEvent('prompt_studio.copy', { signedIn });
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard write may be blocked in restricted browser contexts.
    }
  };

  const copyFileContent = async (path: string, content: string) => {
    try {
      await navigator.clipboard.writeText(content);
      trackEvent('prompt_studio.copy_file', { path });
      setCopiedFile(path);
      window.setTimeout(() => setCopiedFile((cur) => (cur === path ? null : cur)), 1600);
    } catch {
      // Clipboard write may be blocked in restricted browser contexts.
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.24, ease: EASE_OUT }}
      className="mt-4 space-y-3.5"
    >
      <section className="overflow-hidden rounded-[8px] border border-[#23262B] bg-[#181B20]">
        <div className="flex min-h-11 flex-wrap items-center justify-between border-b border-[#23262B] px-3.5">
          <div className="flex items-center gap-2 text-xs font-medium text-[#EAE6DC]">
            <span className="h-1.5 w-1.5 rounded-[2px] bg-[#E83708]" />
            Optimized prompt
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => onRate('up')}
              aria-label="Helpful prompt"
              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-[4px] transition-colors ${rating === 'up' ? 'bg-[#E83708]/20 text-[#E83708]' : 'text-[#9E988E] hover:text-[#EAE6DC]'}`}
            >
              <ThumbsUp size={13} />
            </button>
            <button
              type="button"
              onClick={() => onRate('down')}
              aria-label="Needs improvement"
              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-[4px] transition-colors ${rating === 'down' ? 'bg-[#E83708]/20 text-[#E83708]' : 'text-[#9E988E] hover:text-[#EAE6DC]'}`}
            >
              <ThumbsDown size={13} />
            </button>
            <button
              type="button"
              onClick={() => void handleCopyPrompt()}
              className="flex min-h-11 shrink-0 items-center gap-1.5 rounded-[4px] px-2 text-xs text-[#9E988E] transition-colors hover:bg-white/[0.05] hover:text-[#EAE6DC]"
            >
              {copied ? <Check size={13} className="text-[#E83708]" /> : <Copy size={13} />}
              {copied ? 'Copied' : 'Copy'}
            </button>
          </div>
        </div>
        <pre className="max-h-[min(420px,55dvh)] overflow-auto whitespace-pre-wrap break-words [overflow-wrap:anywhere] px-4 py-3.5 font-sans text-[0.9375rem] leading-6 text-[#EAE6DC]">
          {result.prompt}
        </pre>
        <div className="flex flex-wrap items-center gap-1.5 border-t border-[#23262B] bg-[#15181C] px-3.5 py-2">
          <span className="mr-1 text-xs text-[#9E988E]">Refine:</span>
          {REFINEMENTS.map((item) => (
            <button
              key={item.label}
              type="button"
              disabled={busy}
              onClick={() => onRefine(item.instruction, item.label)}
              className="min-h-11 rounded-[6px] border border-[#23262B] bg-[#1A1D22] px-2.5 py-1 text-xs text-[#9E988E] transition-colors hover:border-[#E83708]/50 hover:text-[#EAE6DC] disabled:opacity-50"
            >
              {item.label}
            </button>
          ))}
        </div>
      </section>

      {result.notes && <p className="text-xs leading-5 text-[#9E988E]">{result.notes}</p>}

      {!signedIn && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-[8px] border border-[#23262B] bg-[#16181C] px-3.5 py-3">
          <div>
            <p className="text-xs font-medium text-[#EAE6DC]">Need project files for this prompt?</p>
            <p className="mt-0.5 text-xs leading-4 text-[#9E988E]">Sign in to generate documentation, keep prompt history, and download a ZIP.</p>
          </div>
          <SignInButton mode="modal" {...promptStudioRedirect}>
            <button className="min-h-11 rounded-[6px] border border-[#23262B] bg-[#121417] px-3 py-1.5 text-xs text-[#EAE6DC] transition-colors hover:border-[#343942]">
              Sign in
            </button>
          </SignInButton>
        </div>
      )}

      {signedIn && result.files.length === 0 && (
        <button
          type="button"
          disabled={busy}
          onClick={onGenerateFiles}
          className="min-h-11 rounded-[6px] border border-[#23262B] bg-[#121417] px-3 py-1.5 text-xs text-[#EAE6DC] transition-colors hover:border-[#343942] disabled:cursor-not-allowed disabled:opacity-50"
        >
          Generate supporting files
        </button>
      )}

      {result.files.length > 0 && (
        <section className="overflow-hidden rounded-[8px] border border-[#23262B] bg-[#16181C]">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#23262B] px-3.5 py-2.5">
            <div>
              <h2 className="text-xs font-medium text-[#EAE6DC]">
                Project files <span className="ml-1 text-[#9E988E]">{result.files.length}</span>
              </h2>
              <p className="mt-0.5 text-xs text-[#9E988E]">Markdown documents for your target AI.</p>
            </div>
            {signedIn && conversationId ? (
              <a
                href={`/api/prompt/conversations/${encodeURIComponent(conversationId)}/download`}
                onClick={() => trackEvent('prompt_studio.download_zip', { fileCount: result.files.length })}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-[6px] border border-[#23262B] bg-[#121417] px-2.5 py-1.5 text-xs text-[#EAE6DC] transition-colors hover:border-[#343942]"
              >
                <Download size={13} /> Download ZIP
              </a>
            ) : (
              <SignInButton mode="modal" {...promptStudioRedirect}>
                <button
                  data-track="prompt_studio.sign_in_click"
                  data-track-label="view_files"
                  className="min-h-11 rounded-[6px] border border-[#23262B] bg-[#121417] px-2.5 py-1.5 text-xs text-[#EAE6DC] transition-colors hover:border-[#343942]"
                >
                  Sign in to view files
                </button>
              </SignInButton>
            )}
          </div>
          {signedIn && (
            <div className="divide-y divide-[#23262B]">
              {result.files.map((file) => (
                <div key={file.path}>
                  <div className="flex items-center justify-between pr-2.5 transition-colors hover:bg-white/[0.025]">
                    <button
                      onClick={() => setActiveFile(activeFile === file.path ? null : file.path)}
                      className="flex min-h-10 flex-1 items-center gap-2 px-3.5 py-2 text-left text-xs text-[#9E988E] hover:text-[#EAE6DC]"
                    >
                      <FileText size={13} className="text-[#E83708]" />
                      {file.path}
                    </button>
                    <button
                      type="button"
                      onClick={() => void copyFileContent(file.path, file.content)}
                      className="flex min-h-11 shrink-0 items-center gap-1 rounded-[4px] px-2 text-xs text-[#9E988E] transition-colors hover:text-[#EAE6DC]"
                    >
                      {copiedFile === file.path ? <Check size={12} className="text-[#E83708]" /> : <Copy size={12} />}
                      {copiedFile === file.path ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                  <AnimatePresence initial={false}>
                    {activeFile === file.path && (
                      <motion.pre
                        initial={{ opacity: 0, y: -4 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -4 }}
                        transition={{ duration: 0.16, ease: EASE_OUT }}
                        className="max-h-72 overflow-auto border-t border-[#23262B] bg-[#121417] p-3.5 text-xs leading-5 text-[#9E988E]"
                      >
                        {file.content}
                      </motion.pre>
                    )}
                  </AnimatePresence>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </motion.div>
  );
}

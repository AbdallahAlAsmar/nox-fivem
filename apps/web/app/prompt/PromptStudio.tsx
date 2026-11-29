'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { SignInButton, UserButton, useUser } from '@clerk/nextjs';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import { ArrowLeft, ArrowRight, Check, Copy, Download, FileText, MessageSquarePlus, PanelLeftClose, PanelLeftOpen, Search, Sparkles, Square, ThumbsDown, ThumbsUp } from 'lucide-react';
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

const DETAIL_LEVELS = [
  { id: 'basic', label: 'Basic', hint: 'Keep the prompt concise, simple, and ready to paste without unnecessary bloat.' },
  { id: 'detailed', label: 'Detailed', hint: 'Create a thorough, well-structured prompt with clear sections, constraints, and edge cases.' },
  {
    id: 'grill',
    label: 'Grill me',
    hint: 'ACTIVATE GRILL ME SKILL: Interview me in rounds (status="clarifying", empty prompt/files) walking down the design tree of my project/idea. Ask numbered questions (Q1, Q2, ...) with a concrete "-> Recommended: ..." answer for each so I can reply "yes" to accept defaults or answer specifically. Keep grilling across rounds until every key ambiguity is resolved or I tell you to generate.',
  },
] as const;

type DetailLevelId = (typeof DETAIL_LEVELS)[number]['id'];

const TARGET_AIS = [
  { id: 'auto', label: 'Any AI', hint: '' },
  { id: 'chatgpt', label: 'ChatGPT', hint: 'Tailor the prompt for ChatGPT (clear role, step-by-step instructions, and explicit output format).' },
  { id: 'claude', label: 'Claude', hint: 'Tailor the prompt for Claude (clear XML/markdown structure, explicit context, and direct constraints).' },
  { id: 'antigravity', label: 'Antigravity', hint: 'Tailor the prompt for Antigravity agentic coding (clear goal, codebase context, verification steps, and tool-friendly structure).' },
  { id: 'lovable', label: 'Lovable', hint: 'Tailor the prompt for Lovable app building (clear UI/UX flow, pages, components, data model, and visual style).' },
  { id: 'cursor', label: 'Cursor', hint: 'Tailor the prompt for Cursor IDE (file-aware instructions, tech stack, architecture rules, and acceptance criteria).' },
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
  const [copied, setCopied] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [activeFile, setActiveFile] = useState<string | null>(null);
  const [historyQuery, setHistoryQuery] = useState('');
  const [mode, setMode] = useState<PromptModeId>('general');
  const [detailLevel, setDetailLevel] = useState<DetailLevelId>('detailed');
  const [targetAi, setTargetAi] = useState<TargetAiId>('auto');
  const [clarifying, setClarifying] = useState(false);
  const [ratings, setRatings] = useState<Record<string, 'up' | 'down'>>({});
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const visitTrackedRef = useRef(false);

  useEffect(() => {
    if (window.innerWidth < 768) {
      setSidebarOpen(false);
    }
  }, []);

  useEffect(() => {
    if (!isLoaded || visitTrackedRef.current) return;
    visitTrackedRef.current = true;
    trackEvent('prompt_studio.visit', { signedIn: Boolean(isSignedIn) });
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
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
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
    const selectedMode = PROMPT_MODES.find((item) => item.id === mode);
    const selectedDetail = DETAIL_LEVELS.find((item) => item.id === detailLevel);
    const selectedAi = TARGET_AIS.find((item) => item.id === targetAi);

    const isGrillMe = detailLevel === 'grill';
    const contextHints: string[] = [];
    if (messages.length === 0 && selectedMode?.hint) {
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
          conversationId,
          history: conversationId ? undefined : messages.map(({ role, content, result }) => ({ role, content, result })),
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Prompt generation failed. Please try again.');
      if (data.conversationId) setConversationId(data.conversationId);
      if (typeof data.remaining === 'number') setRemaining(data.remaining);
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
        setError('Generation cancelled.');
        return;
      }
      if (await recoverSavedConversation(payloadMessage, conversationId)) return;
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

  const copyPrompt = async (prompt: string) => {
    await navigator.clipboard.writeText(prompt);
    trackEvent('prompt_studio.copy', { signedIn: Boolean(isSignedIn) });
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  };

  const hasMessages = messages.length > 0;
  const activeMode = PROMPT_MODES.find((item) => item.id === mode) ?? PROMPT_MODES[0];
  const filteredConversations = historyQuery.trim()
    ? conversations.filter((c) => c.title.toLowerCase().includes(historyQuery.trim().toLowerCase()))
    : conversations;

  return (
    <MotionConfig reducedMotion="user">
      <main className="prompt-studio relative flex h-[100dvh] overflow-hidden bg-[#0B0C0E] text-[#EAE6DC]">

        {/* Mobile drawer backdrop */}
        <AnimatePresence>
          {sidebarOpen && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2, ease: EASE_OUT }}
              onClick={() => setSidebarOpen(false)}
              className="fixed inset-0 z-20 bg-black/55 backdrop-blur-[2px] md:hidden"
            />
          )}
        </AnimatePresence>

        <aside
          className={`${sidebarOpen ? 'w-[252px]' : 'w-0'} relative z-30 shrink-0 overflow-hidden border-r border-white/[0.06] bg-[#16181C] transition-[width] duration-300 [transition-timing-function:cubic-bezier(0.32,0.72,0,1)] max-md:fixed max-md:inset-y-0 max-md:left-0 ${sidebarOpen ? 'max-md:w-[252px]' : 'max-md:w-0 max-md:border-r-0'}`}
        >
          <div className="flex h-full w-[252px] flex-col">
            <div className="flex h-14 items-center justify-between px-4">
              <Link href="/" className="flex items-center gap-2 transition-opacity hover:opacity-85" aria-label="Noxes Studio home">
                <Image src="/brand/noxes-wordmark.svg" width={96} height={29} alt="NOXES" priority />
              </Link>
              <button
                onClick={() => setSidebarOpen(false)}
                className="flex h-8 w-8 items-center justify-center rounded-md text-[#9E988E] transition-colors hover:bg-white/[0.06] hover:text-[#EAE6DC] active:scale-[0.95]"
                aria-label="Close history sidebar"
              >
                <PanelLeftClose size={16} />
              </button>
            </div>

            <button
              onClick={startNew}
              className="mx-3 mt-1 flex h-9 items-center gap-2 rounded-md border border-[#E83708]/40 bg-[#E83708]/12 px-3 text-xs font-medium text-[#EAE6DC] transition-[background-color,border-color,transform] duration-150 hover:border-[#E83708]/70 hover:bg-[#E83708]/20 active:scale-[0.97]"
            >
              <MessageSquarePlus size={14} className="text-[#E83708]" /> New prompt
            </button>

            <div className="px-4 pb-1.5 pt-5 text-[10px] font-medium uppercase tracking-[0.12em] text-[#6E6B64]">History</div>
            {isSignedIn && conversations.length > 0 && (
              <div className="px-3 pb-2">
                <div className="relative">
                  <Search size={12} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[#6E6B64]" />
                  <input
                    type="text"
                    value={historyQuery}
                    onChange={(e) => setHistoryQuery(e.target.value)}
                    placeholder="Search prompts…"
                    className="h-8 w-full rounded-md border border-white/[0.07] bg-[#121417] pl-7 pr-2.5 text-xs text-[#EAE6DC] placeholder:text-[#6E6B64] transition-colors focus:border-[#E83708]/50 focus:outline-none"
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
                      className={`mb-0.5 w-full truncate rounded-md px-2.5 py-2 text-left text-xs transition-colors duration-150 active:scale-[0.98] ${
                        conversation.id === conversationId
                          ? 'bg-white/[0.08] font-medium text-[#EAE6DC]'
                          : 'text-[#9E988E] hover:bg-white/[0.04] hover:text-[#EAE6DC]'
                      }`}
                    >
                      {conversation.title}
                    </button>
                  ))
                ) : (
                  <p className="px-2.5 py-2 text-xs leading-5 text-[#6E6B64]">
                    {conversations.length ? 'No matching prompts.' : 'Your saved prompt chats will appear here.'}
                  </p>
                )
              ) : (
                <div className="mx-1 mt-1 rounded-md border border-white/[0.06] bg-[#121417]/60 px-3 py-3 text-xs leading-5 text-[#9E988E]">
                  Sign in to keep a searchable history of your prompt projects.
                </div>
              )}
            </div>

            <div className="border-t border-white/[0.06] p-3">
              {isSignedIn ? (
                <div className="flex items-center gap-2.5 text-xs text-[#9E988E]">
                  <UserButton /> <span className="truncate">Signed in · history saved</span>
                </div>
              ) : (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] text-[#9E988E]">Saved in this browser</span>
                  <SignInButton mode="modal" {...promptStudioRedirect}>
                    <button
                      data-track="prompt_studio.sign_in_click"
                      data-track-label="sidebar"
                      className="rounded-md border border-white/[0.1] bg-white/[0.04] px-2.5 py-1.5 text-xs text-[#EAE6DC] transition-colors hover:bg-white/[0.08] active:scale-[0.97]"
                    >
                      Sign in
                    </button>
                  </SignInButton>
                </div>
              )}
            </div>
          </div>
        </aside>

        <section className="relative z-10 flex min-w-0 flex-1 flex-col">
          <header className="flex h-14 shrink-0 items-center justify-between border-b border-white/[0.05] px-4 md:px-6">
            <div className="flex items-center gap-3">
              {!sidebarOpen && (
                <button
                  onClick={() => setSidebarOpen(true)}
                  className="flex h-8 w-8 items-center justify-center rounded-md text-[#9E988E] transition-colors hover:bg-white/[0.06] hover:text-[#EAE6DC] active:scale-[0.95]"
                  aria-label="Open history sidebar"
                >
                  <PanelLeftOpen size={16} />
                </button>
              )}
              <div className="flex items-center gap-2.5">
                <Link href="/ai-studio" className="inline-flex items-center gap-1 text-xs text-[#6E6B64] transition-colors hover:text-[#E83708]">
                  <ArrowLeft aria-hidden="true" size={12} /> AI Studio
                </Link>
                <span className="text-white/[0.12]">/</span>
                <span className="text-xs font-medium text-[#EAE6DC]">Prompt Studio</span>
                <span className="hidden rounded-full border border-white/[0.08] bg-white/[0.03] px-2 py-0.5 text-[10px] text-[#9E988E] sm:inline-block">
                  {activeMode.label}
                </span>
              </div>
            </div>
            <div className="flex items-center gap-2.5">
              {isLoaded && !isSignedIn && (
                <SignInButton mode="modal" {...promptStudioRedirect}>
                  <button
                    data-track="prompt_studio.sign_in_click"
                    data-track-label="header"
                    className="rounded-md border border-white/[0.1] bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-[#EAE6DC] transition-colors hover:bg-white/[0.08] active:scale-[0.97]"
                  >
                    Sign in
                  </button>
                </SignInButton>
              )}
              {isLoaded && isSignedIn && <UserButton />}
            </div>
          </header>

          <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto">
            {!hasMessages ? (
              <div className="mx-auto flex min-h-full max-w-[680px] flex-col justify-center px-5 pb-12 pt-6 md:px-8">
                <motion.div
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.3, ease: EASE_OUT }}
                >
                  <div className="mb-4 flex h-9 w-9 items-center justify-center rounded-lg border border-[#E83708]/30 bg-[#E83708]/10 text-[#E83708]">
                    <Sparkles size={17} />
                  </div>
                  <h1 className="max-w-xl text-balance font-sans text-2xl font-semibold leading-[1.2] tracking-[-0.03em] text-[#EAE6DC] md:text-[2rem]">
                    What do you want to create?
                  </h1>
                  <p className="mt-2.5 max-w-lg text-[14px] leading-6 text-[#9E988E]">
                    Start with a rough thought. Lyra shapes it into a structured prompt you can refine and keep.
                  </p>

                  <div className="mt-5 flex flex-wrap gap-1.5">
                    {PROMPT_MODES.map((item) => {
                      const selected = mode === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => {
                            setMode(item.id);
                            trackEvent('prompt_studio.mode_select', { mode: item.id });
                          }}
                          className={`rounded-[6px] border px-3 py-1 text-xs font-medium transition-colors duration-150 ${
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
                    className="mt-6 grid gap-2"
                  >
                    {activeMode.suggestions.map((suggestion) => (
                      <button
                        key={suggestion}
                        onClick={() => void submit(suggestion, 'suggestion')}
                        className="group flex min-h-11 items-center justify-between gap-3 rounded-lg border border-white/[0.07] bg-[#181B20]/80 px-3.5 py-2.5 text-left text-[13px] text-[#9E988E] transition-[background-color,border-color,color,transform] duration-150 hover:border-[#E83708]/40 hover:bg-[#1E2228] hover:text-[#EAE6DC] active:scale-[0.99]"
                      >
                        <span>{suggestion}</span>
                        <ArrowRight size={15} className="shrink-0 text-[#6E6B64] transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-[#E83708]" />
                      </button>
                    ))}
                  </motion.div>
                </AnimatePresence>

                {!isSignedIn && (
                  <p className="mt-4 text-[11px] leading-5 text-[#6E6B64]">
                    {remaining === null ? '5 guest generations each day' : `${remaining} guest generations left today`} · Sign in to save history and download project files
                  </p>
                )}
              </div>
            ) : (
              <div className="mx-auto max-w-[680px] px-4 pb-24 pt-6 md:px-8 md:pt-8">
                {messages.map((message) => (
                  <motion.article
                    key={message.id}
                    initial={{ opacity: 0, y: 8, scale: 0.99 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    transition={{ duration: 0.24, ease: EASE_OUT }}
                    className={`mb-6 ${message.role === 'user' ? 'ml-auto max-w-[85%]' : 'max-w-full'}`}
                  >
                    <div className="mb-1.5 flex items-center gap-2 text-[11px] font-medium text-[#9E988E]">
                      {message.role === 'assistant' ? (
                        <span className="flex h-4 w-4 items-center justify-center rounded bg-[#E83708] text-[#121417]">
                          <Sparkles size={10} />
                        </span>
                      ) : (
                        <span className="h-4 w-4 rounded-full bg-[#3A3E44]" />
                      )}
                      {message.role === 'assistant' ? 'Lyra' : 'You'}
                    </div>
                    <div
                      className={`whitespace-pre-wrap text-[14px] leading-6 ${
                        message.role === 'user'
                          ? 'rounded-xl rounded-tr-sm border border-white/[0.06] bg-[#1B1E23] px-3.5 py-2.5 text-[#EAE6DC]'
                          : 'text-[#D8D3C7]'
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
                        onCopy={copyPrompt}
                        copied={copied}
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
                        Lyra is shaping your prompt…
                      </span>
                      <button
                        type="button"
                        onClick={cancelRequest}
                        className="inline-flex items-center gap-1.5 rounded border border-white/[0.1] px-2.5 py-1 text-[11px] text-[#EAE6DC] transition-colors hover:border-[#E83708] hover:text-[#E83708] active:scale-[0.96]"
                      >
                        <Square size={10} className="fill-current" /> Stop
                      </button>
                    </motion.div>
                  )}
                </AnimatePresence>

                {error && (
                  <div role="alert" className="mb-5 rounded-r border-l-2 border-[#E83708] bg-[#E83708]/[0.06] px-3.5 py-2 text-xs leading-5 text-[#EAE6DC]">
                    {error}
                    {error.includes('Sign in') && (
                      <SignInButton mode="modal" {...promptStudioRedirect}>
                        <button className="ml-2 underline underline-offset-4">Sign in</button>
                      </SignInButton>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="shrink-0 border-t border-[#23262B] bg-[#0B0C0E] px-4 pb-3 pt-2.5 md:px-6 md:pb-5">
            {error && !hasMessages && <p role="alert" className="mx-auto mb-2 max-w-[680px] text-xs text-[#E83708]">{error}</p>}
            <div className="mx-auto max-w-[680px]">
              {clarifying && !busy && (
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2 rounded-[6px] border border-[#23262B] bg-[#121417] px-3 py-2">
                  <span className="text-[11px] text-[#9E988E]">
                    Answer above, or accept Lyra&apos;s recommended answers:
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void submit('Yes, accept all your recommended answers and continue.', 'custom')}
                      className="rounded-[6px] border border-[#E83708]/60 bg-[#E83708]/15 px-2.5 py-1 text-[11px] font-medium text-[#EAE6DC] transition-colors duration-150 hover:bg-[#E83708]/25"
                    >
                      Yes, use recommended
                    </button>
                    <button
                      type="button"
                      onClick={() => void submit('Just go ahead and generate the final optimized prompt now using sensible defaults.', 'custom')}
                      className="rounded-[6px] border border-[#23262B] bg-[#181A1F] px-2.5 py-1 text-[11px] text-[#9E988E] transition-colors duration-150 hover:text-[#EAE6DC]"
                    >
                      Generate now
                    </button>
                  </div>
                </div>
              )}
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2 px-0.5">
                <div className="flex flex-wrap items-center gap-1">
                  {DETAIL_LEVELS.map((item) => {
                    const selected = detailLevel === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          setDetailLevel(item.id);
                          trackEvent('prompt_studio.detail_select', { detailLevel: item.id });
                        }}
                        className={`rounded-[6px] border px-2.5 py-0.5 text-[11px] font-medium transition-colors duration-150 ${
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

                <div className="flex flex-wrap items-center gap-1">
                  {TARGET_AIS.map((item) => {
                    const selected = targetAi === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          setTargetAi(item.id);
                          trackEvent('prompt_studio.target_ai_select', { targetAi: item.id });
                        }}
                        className={`rounded-[6px] border px-2.5 py-0.5 text-[11px] font-medium transition-colors duration-150 ${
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
              </div>

              <PromptInput
                ref={inputRef}
                value={text}
                onChange={setText}
                onSubmit={(message) => void submit(message)}
                disabled={busy}
                isSubmitting={busy}
              />
              <div className="mt-1.5 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-1 text-[11px] leading-4 text-[#6E6B64]">
                <span>
                  {detailLevel === 'grill'
                    ? 'Grill me active — Lyra interviews you with recommended defaults before generating'
                    : !isSignedIn && `Saved locally in browser · ${remaining === null ? '5 free turns/day' : `${remaining} left today`}`}
                </span>
                <span>AI can make mistakes. Review before use.</span>
              </div>
            </div>
          </div>
        </section>
      </main>
    </MotionConfig>
  );
}

function PromptOutput({ result, signedIn, conversationId, activeFile, setActiveFile, onCopy, onGenerateFiles, onRefine, onRate, rating, busy, copied }: {
  result: Result;
  signedIn: boolean;
  conversationId: string | null;
  activeFile: string | null;
  setActiveFile: (path: string | null) => void;
  onCopy: (prompt: string) => void;
  onGenerateFiles: () => void;
  onRefine: (instruction: string, label: string) => void;
  onRate: (vote: 'up' | 'down') => void;
  rating?: 'up' | 'down';
  busy: boolean;
  copied: boolean;
}) {
  const [copiedFile, setCopiedFile] = useState<string | null>(null);

  const copyFileContent = async (path: string, content: string) => {
    await navigator.clipboard.writeText(content);
    trackEvent('prompt_studio.copy_file', { path });
    setCopiedFile(path);
    window.setTimeout(() => setCopiedFile((cur) => (cur === path ? null : cur)), 1600);
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.24, ease: EASE_OUT }}
      className="mt-4 space-y-3.5"
    >
      <section className="overflow-hidden rounded-lg border border-white/[0.1] bg-[#181B20]">
        <div className="flex h-11 items-center justify-between border-b border-white/[0.07] px-3.5">
          <div className="flex items-center gap-2 text-xs font-medium text-[#EAE6DC]">
            <span className="h-1.5 w-1.5 rounded-full bg-[#E83708]" />
            Your optimized prompt
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => onRate('up')}
              aria-label="Helpful prompt"
              className={`flex h-7 w-7 items-center justify-center rounded transition-colors active:scale-[0.94] ${rating === 'up' ? 'bg-[#E83708]/20 text-[#E83708]' : 'text-[#6E6B64] hover:text-[#EAE6DC]'}`}
            >
              <ThumbsUp size={13} />
            </button>
            <button
              type="button"
              onClick={() => onRate('down')}
              aria-label="Needs improvement"
              className={`flex h-7 w-7 items-center justify-center rounded transition-colors active:scale-[0.94] ${rating === 'down' ? 'bg-[#E83708]/20 text-[#E83708]' : 'text-[#6E6B64] hover:text-[#EAE6DC]'}`}
            >
              <ThumbsDown size={13} />
            </button>
            <button
              onClick={() => void onCopy(result.prompt)}
              className="flex h-7 items-center gap-1.5 rounded px-2 text-xs text-[#9E988E] transition-colors hover:bg-white/[0.05] hover:text-[#EAE6DC] active:scale-[0.96]"
            >
              {copied ? <Check size={13} className="text-[#E83708]" /> : <Copy size={13} />}
              {copied ? 'Copied' : 'Copy'}
            </button>
          </div>
        </div>
        <pre className="max-h-[420px] overflow-auto whitespace-pre-wrap break-words px-4 py-3.5 font-sans text-[13.5px] leading-6 text-[#EAE6DC]">
          {result.prompt}
        </pre>
        <div className="flex flex-wrap items-center gap-1.5 border-t border-white/[0.06] bg-[#15181C] px-3.5 py-2">
          <span className="mr-1 text-[11px] text-[#6E6B64]">Refine:</span>
          {REFINEMENTS.map((item) => (
            <button
              key={item.label}
              type="button"
              disabled={busy}
              onClick={() => onRefine(item.instruction, item.label)}
              className="rounded-md border border-white/[0.07] bg-[#1A1D22] px-2.5 py-1 text-[11px] text-[#9E988E] transition-colors hover:border-[#E83708]/50 hover:text-[#EAE6DC] active:scale-[0.97] disabled:opacity-50"
            >
              {item.label}
            </button>
          ))}
        </div>
      </section>

      {result.notes && <p className="text-xs leading-5 text-[#9E988E]">{result.notes}</p>}

      {!signedIn && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-white/[0.08] bg-[#16181C] px-3.5 py-3">
          <div>
            <p className="text-xs font-medium text-[#EAE6DC]">Need project files for this prompt?</p>
            <p className="mt-0.5 text-[11px] leading-4 text-[#9E988E]">Sign in to generate documentation, keep prompt history, and download a ZIP.</p>
          </div>
          <SignInButton mode="modal" {...promptStudioRedirect}>
            <button className="rounded-md border border-white/[0.1] bg-white/[0.04] px-3 py-1.5 text-xs text-[#EAE6DC] transition-colors hover:bg-white/[0.08] active:scale-[0.97]">
              Sign in
            </button>
          </SignInButton>
        </div>
      )}

      {signedIn && result.files.length === 0 && (
        <button
          onClick={onGenerateFiles}
          className="rounded-md border border-white/[0.1] bg-white/[0.04] px-3 py-1.5 text-xs text-[#EAE6DC] transition-colors hover:bg-white/[0.08] active:scale-[0.97]"
        >
          Generate supporting files
        </button>
      )}

      {result.files.length > 0 && (
        <section className="overflow-hidden rounded-lg border border-white/[0.08] bg-[#16181C]">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.07] px-3.5 py-2.5">
            <div>
              <h2 className="text-xs font-medium text-[#EAE6DC]">
                Project files <span className="ml-1 text-[#9E988E]">{result.files.length}</span>
              </h2>
              <p className="mt-0.5 text-[11px] text-[#6E6B64]">Markdown documents for your target AI.</p>
            </div>
            {signedIn && conversationId ? (
              <a
                href={`/api/prompt/conversations/${encodeURIComponent(conversationId)}/download`}
                onClick={() => trackEvent('prompt_studio.download_zip', { fileCount: result.files.length })}
                className="inline-flex items-center gap-1.5 rounded-md border border-white/[0.1] bg-white/[0.04] px-2.5 py-1.5 text-xs text-[#EAE6DC] transition-colors hover:bg-white/[0.08] active:scale-[0.97]"
              >
                <Download size={13} /> Download ZIP
              </a>
            ) : (
              <SignInButton mode="modal" {...promptStudioRedirect}>
                <button
                  data-track="prompt_studio.sign_in_click"
                  data-track-label="view_files"
                  className="rounded-md border border-white/[0.1] bg-white/[0.04] px-2.5 py-1.5 text-xs text-[#EAE6DC] transition-colors hover:bg-white/[0.08] active:scale-[0.97]"
                >
                  Sign in to view files
                </button>
              </SignInButton>
            )}
          </div>
          {signedIn && (
            <div className="divide-y divide-white/[0.06]">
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
                      className="flex h-7 items-center gap-1 rounded px-2 text-[11px] text-[#9E988E] transition-colors hover:text-[#EAE6DC] active:scale-[0.96]"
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
                        className="max-h-72 overflow-auto border-t border-white/[0.06] bg-[#121417] p-3.5 text-xs leading-5 text-[#9E988E]"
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

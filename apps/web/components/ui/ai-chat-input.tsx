'use client';

import * as React from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowUp, LoaderCircle, Mic, Square } from 'lucide-react';
import { cn } from '@/lib/utils';

type SpeechResult = {
  isFinal: boolean;
  0: { transcript: string };
};

type SpeechRecognizer = {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: { resultIndex: number; results: ArrayLike<SpeechResult> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};

type SpeechWindow = Window & {
  SpeechRecognition?: new () => SpeechRecognizer;
  webkitSpeechRecognition?: new () => SpeechRecognizer;
};

export interface PromptInputProps {
  value: string;
  onChange: (value: string) => void;
  onSubmit: (value: string) => void;
  placeholder?: string;
  className?: string;
  disabled?: boolean;
  isSubmitting?: boolean;
  maxLength?: number;
}

export const PromptInput = React.forwardRef<HTMLTextAreaElement, PromptInputProps>(
  function PromptInput(
    {
      value,
      onChange,
      onSubmit,
      placeholder = 'Describe the prompt you want to create…',
      className,
      disabled = false,
      isSubmitting = false,
      maxLength = 12_000,
    },
    forwardedRef,
  ) {
    const textareaRef = useRef<HTMLTextAreaElement>(null);
    const recognitionRef = useRef<SpeechRecognizer | null>(null);
    const speechBaseRef = useRef('');
    const speechFinalRef = useRef('');
    const textareaHeightRef = useRef(56);
    const [listening, setListening] = useState(false);
    const [voiceError, setVoiceError] = useState('');
    const [textareaHeight, setTextareaHeight] = useState(56);
    const [isMobileInput, setIsMobileInput] = useState(false);
    const hasValue = value.trim().length > 0;

    React.useImperativeHandle(forwardedRef, () => textareaRef.current as HTMLTextAreaElement, []);

    useEffect(() => {
      const mediaQuery = window.matchMedia('(max-width: 767px), (pointer: coarse)');
      const updateInputMode = () => setIsMobileInput(mediaQuery.matches);
      updateInputMode();
      mediaQuery.addEventListener?.('change', updateInputMode);
      return () => mediaQuery.removeEventListener?.('change', updateInputMode);
    }, []);

    const resizeTextarea = useCallback(() => {
      const textarea = textareaRef.current;
      if (!textarea) return;

      // Keep the conversation visible, including when the phone keyboard opens.
      // Resize immediately so typing never makes the surrounding content animate.
      textarea.style.height = 'auto';
      const viewportHeight = window.visualViewport?.height ?? window.innerHeight;
      const compact = window.innerWidth < 768 || viewportHeight < 500;
      const minHeight = compact ? 56 : 80;
      const maxHeight = Math.max(minHeight, Math.min(compact ? 144 : 240, viewportHeight * 0.25));
      const nextHeight = Math.min(Math.max(textarea.scrollHeight, minHeight), maxHeight);
      textarea.style.height = `${textareaHeightRef.current}px`;

      if (nextHeight !== textareaHeightRef.current) {
        textareaHeightRef.current = nextHeight;
        setTextareaHeight(nextHeight);
      }
    }, []);

    useEffect(() => {
      resizeTextarea();
    }, [hasValue, resizeTextarea, value]);

    useEffect(() => {
      window.addEventListener('resize', resizeTextarea);
      window.visualViewport?.addEventListener('resize', resizeTextarea);
      return () => {
        window.removeEventListener('resize', resizeTextarea);
        window.visualViewport?.removeEventListener('resize', resizeTextarea);
      };
    }, [resizeTextarea]);

    const stopVoiceInput = useCallback(() => {
      recognitionRef.current?.stop();
      recognitionRef.current = null;
      setListening(false);
    }, []);

    useEffect(() => () => recognitionRef.current?.stop(), []);

    const startVoiceInput = () => {
      const SpeechRecognition = (window as SpeechWindow).SpeechRecognition
        || (window as SpeechWindow).webkitSpeechRecognition;
      if (!SpeechRecognition) {
        setVoiceError('Voice input is not supported by this browser.');
        return;
      }

      setVoiceError('');
      speechBaseRef.current = value.trimEnd();
      speechFinalRef.current = '';

      try {
        const recognition = new SpeechRecognition();
        recognition.continuous = true;
        recognition.interimResults = true;
        recognition.lang = navigator.language || 'en-US';
        recognition.onresult = (event) => {
          let interim = '';
          for (let index = event.resultIndex; index < event.results.length; index += 1) {
            const result = event.results[index];
            if (result.isFinal) speechFinalRef.current += result[0].transcript;
            else interim += result[0].transcript;
          }

          const transcript = [speechBaseRef.current, speechFinalRef.current, interim]
            .filter(Boolean)
            .join(' ')
            .trim();
          onChange(transcript.slice(0, maxLength));
        };
        recognition.onerror = (event) => {
          setListening(false);
          recognitionRef.current = null;
          if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
            setVoiceError('Allow microphone access in your browser to use voice input.');
          } else if (event.error !== 'aborted' && event.error !== 'no-speech') {
            setVoiceError('Voice input stopped. You can continue typing.');
          }
        };
        recognition.onend = () => {
          setListening(false);
          recognitionRef.current = null;
        };
        recognitionRef.current = recognition;
        recognition.start();
        setListening(true);
      } catch {
        recognitionRef.current = null;
        setListening(false);
        setVoiceError('Could not start voice input. You can continue typing.');
      }
    };

    const handleSubmit = () => {
      const message = value.trim();
      if (!message || disabled || listening) return;
      if (isMobileInput) textareaRef.current?.blur();
      onSubmit(message);
    };

    return (
      <div className={cn('w-full', className)}>
        <div
          className={cn(
            'relative grid grid-cols-[minmax(0,1fr)_auto] items-end gap-x-2 overflow-hidden rounded-lg border bg-[#202326] p-2 transition-colors duration-150 sm:p-3',
            disabled ? 'border-[#414548] opacity-70' : 'border-[#414548] focus-within:border-[#B6B0A4] focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[#B6B0A4]',
          )}
        >
          <div className="col-span-2 flex items-center justify-between gap-2 px-1 pb-1">
            <label htmlFor="prompt-input" className="text-xs font-medium text-[#B6B0A4]">Message Lyra</label>
            <div className="flex items-center gap-3">
              {value.length >= 1500 && (
                <div className="flex items-center gap-2" aria-label={`${value.length.toLocaleString()} of ${maxLength.toLocaleString()} characters`}>
                  <div className="h-1 w-14 overflow-hidden rounded-[2px] bg-[#121417]" aria-hidden="true">
                    <div
                      className={`h-full transition-[width,background-color] duration-150 ${
                        value.length >= maxLength
                          ? 'bg-[#E83708]'
                          : value.length >= maxLength * 0.8
                            ? 'bg-[#f59e0b]'
                            : 'bg-[#9E988E]'
                      }`}
                      style={{ width: `${Math.min(100, Math.round((value.length / maxLength) * 100))}%` }}
                    />
                  </div>
                  <span
                    className={`font-mono text-xs tabular-nums ${
                      value.length >= maxLength
                        ? 'text-[#E83708]'
                        : value.length >= maxLength * 0.8
                          ? 'text-[#f59e0b]'
                          : 'text-[#9E988E]'
                    }`}
                  >
                    {value.length.toLocaleString()}/{maxLength.toLocaleString()}
                  </span>
                </div>
              )}
              {listening && <span className="flex items-center gap-2 text-xs text-[#E2A18D]"><span className="h-2 w-2 rounded-full bg-[#E83708]" />Listening</span>}
            </div>
          </div>
          <textarea
            id="prompt-input"
            ref={textareaRef}
            value={value}
            onChange={(event) => onChange(event.target.value.slice(0, maxLength))}
            onFocus={() => setVoiceError('')}
            onKeyDown={(event) => {
              // On touch/coarse-pointer devices, Enter must insert a newline
              // instead of submitting; Send button handles submission.
              const isTouchDevice = isMobileInput || 'ontouchstart' in window;
              if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                if (isTouchDevice) {
                  event.preventDefault();
                  const el = event.currentTarget;
                  const { selectionStart, selectionEnd } = el;
                  const next = value.slice(0, selectionStart) + '\n' + value.slice(selectionEnd);
                  onChange(next);
                  // Restore caret after the inserted newline
                  requestAnimationFrame(() => {
                    el.selectionStart = el.selectionEnd = selectionStart + 1;
                  });
                  return;
                }
                event.preventDefault();
                handleSubmit();
              }
            }}
            maxLength={maxLength}
            rows={2}
            disabled={disabled || listening}
            placeholder={placeholder}
            aria-describedby={voiceError ? 'prompt-input-error' : 'prompt-input-hint'}
            style={{ height: `${textareaHeight}px` }}
            className="prompt-studio-textarea block w-full min-w-0 resize-none overflow-y-auto bg-transparent px-1 py-1 text-base leading-6 text-[#F4F1E9] outline-none placeholder:text-[#9E988E] disabled:cursor-not-allowed"
          />

            <button
              type="button"
              onClick={listening ? stopVoiceInput : hasValue ? handleSubmit : startVoiceInput}
              disabled={disabled}
              aria-label={isSubmitting ? 'Sending message' : listening ? 'Stop voice input' : hasValue ? 'Send message' : 'Start voice input'}
              aria-pressed={listening || undefined}
              className="brand-button-primary flex h-11 min-h-11 min-w-11 cursor-pointer rounded-lg px-3 shadow-none transition-colors disabled:cursor-not-allowed disabled:border-[#414548] disabled:bg-[#414548] disabled:text-[#B6B0A4] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B6B0A4]"
            >
              {isSubmitting ? <LoaderCircle size={17} className="animate-spin" /> : listening ? <Square size={14} /> : hasValue ? <ArrowUp size={18} /> : <Mic size={17} />}
              <span className="hidden text-sm md:inline">{isSubmitting ? 'Working' : listening ? 'Stop' : hasValue ? 'Send' : 'Voice'}</span>
            </button>
          <p id="prompt-input-hint" className="sr-only col-span-2 text-xs leading-5 text-[#B6B0A4] md:not-sr-only md:mt-2">
            {listening ? 'Listening… select stop when you’re done.' : isMobileInput ? 'Enter for a new line. Use Send to submit.' : 'Enter to send · Shift + Enter for a new line'}
          </p>
        </div>
        <p id="prompt-input-error" role="status" aria-live="polite" className={cn('text-xs leading-5 text-[#E2A18D]', voiceError ? 'mt-2' : 'sr-only')}>
          {voiceError}
        </p>
      </div>
    );
  },
);

PromptInput.displayName = 'PromptInput';

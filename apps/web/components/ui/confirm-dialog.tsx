'use client';

import { useState, useCallback, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { AlertCircle } from 'lucide-react';

interface ConfirmDialogProps {
  isOpen: boolean;
  title: string;
  message: string;
  confirmText?: string;
  cancelText?: string;
  requireConfirmText?: string;
  onConfirm: () => void;
  onCancel: () => void;
  variant?: 'danger' | 'warning' | 'info';
}

export function ConfirmDialog({
  isOpen,
  title,
  message,
  confirmText = 'Confirm',
  cancelText = 'Cancel',
  requireConfirmText,
  onConfirm,
  onCancel,
  variant = 'danger',
}: ConfirmDialogProps) {
  const [isConfirming, setIsConfirming] = useState(false);
  const [typedConfirm, setTypedConfirm] = useState('');
  const confirmMatches = !requireConfirmText || typedConfirm.trim() === requireConfirmText;

  useEffect(() => {
    setTypedConfirm('');
  }, [isOpen, requireConfirmText]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isConfirming) {
        onCancel();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, isConfirming, onCancel]);

  const variantStyles = {
    danger: {
      border: 'border-[#dc2626]/40',
      confirm: 'bg-[#dc2626] hover:bg-[#b91c1c] text-[#F4F1E9]',
      icon: 'text-[#dc2626]',
      bg: 'bg-[#dc2626]/10',
    },
    warning: {
      border: 'border-[#f59e0b]/40',
      confirm: 'bg-[#f59e0b] hover:bg-[#d97706] text-[#0B0C0E]',
      icon: 'text-[#f59e0b]',
      bg: 'bg-[#f59e0b]/10',
    },
    info: {
      border: 'border-[#E83708]/40',
      confirm: 'bg-[#E83708] hover:bg-[#d43106] text-[#0B0C0E]',
      icon: 'text-[#E83708]',
      bg: 'bg-[#E83708]/10',
    },
  };

  const styles = variantStyles[variant];

  const handleConfirm = async () => {
    setIsConfirming(true);
    try {
      await onConfirm();
      setTypedConfirm('');
    } finally {
      setIsConfirming(false);
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onCancel}
            className="fixed inset-0 bg-[#0B0C0E]/80 z-50"
          />
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby="confirm-dialog-title"
            aria-describedby="confirm-dialog-message"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 6 }}
            transition={{ duration: 0.16, ease: 'easeOut' }}
            className="fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[calc(100%-2rem)] max-w-sm z-50"
          >
            <div className={`bg-[#121417] border ${styles.border} p-5 rounded-[8px]`}>
              <div className={`w-10 h-10 rounded-[6px] ${styles.bg} flex items-center justify-center mx-auto mb-4`}>
                <AlertCircle className={`w-5 h-5 ${styles.icon}`} />
              </div>
              <h3 id="confirm-dialog-title" className="font-sans text-sm font-semibold text-[#F4F1E9] text-center mb-2">{title}</h3>
              <p id="confirm-dialog-message" className="font-sans text-xs text-[#9E988E] text-center mb-4 leading-relaxed">{message}</p>
              {requireConfirmText && (
                <div className="mb-4">
                  <label htmlFor="confirm-dialog-input" className="block font-sans text-xs text-[#B6B0A4] mb-1.5">
                    Type <span className="font-mono text-[#F4F1E9]">{requireConfirmText}</span> to confirm
                  </label>
                  <input
                    id="confirm-dialog-input"
                    type="text"
                    value={typedConfirm}
                    onChange={(e) => setTypedConfirm(e.target.value)}
                    placeholder={requireConfirmText}
                    autoFocus
                    className="w-full px-3 py-2 rounded-[6px] border border-[#414548] bg-[#181A1D] text-[#F4F1E9] font-mono text-xs placeholder:text-[#9E988E] focus:outline-none focus:border-[#E83708]"
                  />
                </div>
              )}
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setTypedConfirm('');
                    onCancel();
                  }}
                  className="flex-1 px-3 py-2 rounded-[6px] bg-[#181A1D] border border-[#23262B] hover:border-[#414548] text-[#B6B0A4] font-sans text-xs font-medium transition-colors"
                >
                  {cancelText}
                </button>
                <button
                  type="button"
                  onClick={handleConfirm}
                  disabled={isConfirming || !confirmMatches}
                  className={`flex-1 px-3 py-2 rounded-[6px] font-sans text-xs font-semibold transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${styles.confirm}`}
                >
                  {isConfirming ? (
                    <span className="flex items-center justify-center gap-2">
                      <span className="w-3 h-3 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                      Processing
                    </span>
                  ) : (
                    confirmText
                  )}
                </button>
              </div>
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}

export function useConfirmDialog() {
  const [dialog, setDialog] = useState<{
    title: string;
    message: string;
    confirmText: string;
    cancelText: string;
    requireConfirmText?: string;
    onConfirm: () => Promise<void> | void;
    variant: 'danger' | 'warning' | 'info';
  } | null>(null);

  const confirm = useCallback((opts: {
    title: string;
    message: string;
    confirmText?: string;
    cancelText?: string;
    requireConfirmText?: string;
    onConfirm: () => Promise<void> | void;
    variant?: 'danger' | 'warning' | 'info';
  }) => {
    setDialog({
      ...opts,
      confirmText: opts.confirmText || 'Confirm',
      cancelText: opts.cancelText || 'Cancel',
      variant: opts.variant || 'danger',
    });
  }, []);

  const close = useCallback(() => setDialog(null), []);

  return { dialog, confirm, close };
}
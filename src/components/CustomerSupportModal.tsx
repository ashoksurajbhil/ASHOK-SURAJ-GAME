import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Headphones,
  X,
  Send,
  MessageCircle,
  ExternalLink,
  ShieldCheck,
  AlertCircle,
} from 'lucide-react';
import { SiteConfig, SupportMessage, UserAccount } from '../types/game';
import {
  buildWhatsAppSupportUrl,
  sanitizeSupportTelegramUrl,
} from '../utils/security';

interface CustomerSupportModalProps {
  isOpen: boolean;
  currentUser: UserAccount;
  siteConfig: SiteConfig;
  messages: SupportMessage[];
  onClose: () => void;
  onSendMessage: (text: string) => Promise<{ ok: boolean; error?: string }>;
}

const QUICK_ISSUE_CHIPS = [
  'Deposit Issue',
  'Withdrawal Pending',
  'Game / Account Help',
] as const;

function formatMsgTime(ts: number): string {
  try {
    return new Date(ts).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

export const CustomerSupportModal: React.FC<CustomerSupportModalProps> = ({
  isOpen,
  currentUser,
  siteConfig,
  messages,
  onClose,
  onSendMessage,
}) => {
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const brandName = siteConfig.siteName?.trim() || 'ASHOK SURAJ GAME';

  const whatsappUrl = useMemo(() => {
    const prefill = `Hi ${brandName} Support Team, I need help. My UID: ${currentUser.uid}, Mobile: ${currentUser.mobile}`;
    return buildWhatsAppSupportUrl(siteConfig.supportWhatsapp, prefill);
  }, [siteConfig.supportWhatsapp, brandName, currentUser.uid, currentUser.mobile]);

  const telegramUrl = useMemo(
    () => sanitizeSupportTelegramUrl(siteConfig.supportTelegram),
    [siteConfig.supportTelegram]
  );

  useEffect(() => {
    if (!isOpen) return;
    setErrorText(null);
    const id = window.setTimeout(() => {
      endRef.current?.scrollIntoView({ behavior: 'smooth' });
    }, 60);
    return () => window.clearTimeout(id);
  }, [isOpen, messages.length]);

  const submitMessage = async (rawText: string) => {
    const clean = rawText.trim();
    if (!clean || sending) return;
    setSending(true);
    setErrorText(null);
    try {
      const res = await onSendMessage(clean);
      if (res.ok) {
        setDraft('');
      } else {
        setErrorText(res.error || 'Could not send message. Please try again.');
      }
    } finally {
      setSending(false);
    }
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await submitMessage(draft);
  };

  const handleQuickChip = async (chip: string) => {
    if (sending) return;
    if (draft.trim()) {
      setDraft((prev) => `${prev.trim()} — ${chip}`);
      inputRef.current?.focus();
      return;
    }
    await submitMessage(`${chip}: Please assist me.`);
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={onClose}
        >
          <motion.div
            initial={{ y: 40, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 40, opacity: 0 }}
            transition={{ type: 'spring', damping: 28, stiffness: 320 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-[#F5F6FA] rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[88vh]"
          >
            {/* Header */}
            <div className="bg-gradient-to-r from-[#DF2626] via-[#EC3A35] to-[#F95959] px-4 py-3.5 text-white shrink-0">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-10 h-10 rounded-2xl bg-white/15 border border-white/25 flex items-center justify-center shrink-0">
                    <Headphones className="w-5 h-5 text-white" />
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-sm font-extrabold tracking-tight leading-snug truncate">
                      {brandName} Support Team
                    </h2>
                    <div className="mt-0.5 inline-flex items-center gap-1.5 text-[11px] font-bold text-white/95">
                      <span className="w-2 h-2 rounded-full bg-emerald-300 animate-pulse" />
                      <span>24/7 Live Help</span>
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close Support Modal"
                  className="w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center transition cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Direct Contact Buttons (WhatsApp & Telegram) */}
            {(whatsappUrl || telegramUrl) && (
              <div className="px-3.5 pt-3 pb-2 bg-white border-b border-slate-100 shrink-0">
                <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400 mb-2">
                  Instant Direct Contact
                </div>
                <div
                  className={`grid gap-2 ${
                    whatsappUrl && telegramUrl ? 'grid-cols-2' : 'grid-cols-1'
                  }`}
                >
                  {whatsappUrl && (
                    <a
                      href={whatsappUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="h-10 px-3 rounded-xl bg-gradient-to-r from-[#17B15E] to-[#129A50] hover:brightness-105 active:scale-[0.98] text-white text-xs font-extrabold flex items-center justify-center gap-1.5 shadow-xs transition"
                    >
                      <MessageCircle className="w-4 h-4 shrink-0" />
                      <span className="truncate">Chat on WhatsApp</span>
                      <ExternalLink className="w-3 h-3 opacity-80 shrink-0" />
                    </a>
                  )}
                  {telegramUrl && (
                    <a
                      href={telegramUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="h-10 px-3 rounded-xl bg-gradient-to-r from-[#229ED9] to-[#1A84B8] hover:brightness-105 active:scale-[0.98] text-white text-xs font-extrabold flex items-center justify-center gap-1.5 shadow-xs transition"
                    >
                      <Send className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">Join Telegram Support</span>
                      <ExternalLink className="w-3 h-3 opacity-80 shrink-0" />
                    </a>
                  )}
                </div>
              </div>
            )}

            {/* In-App Live Chat Feed */}
            <div className="flex-1 overflow-y-auto px-3.5 py-3 space-y-2.5 min-h-[240px]">
              {/* Welcome Support Card */}
              <div className="flex items-start gap-2">
                <div className="w-7 h-7 rounded-full bg-red-100 text-[#E52B2B] flex items-center justify-center shrink-0 mt-0.5">
                  <ShieldCheck className="w-4 h-4" />
                </div>
                <div className="max-w-[85%] bg-white border border-slate-100 rounded-2xl rounded-tl-md px-3.5 py-2.5 shadow-xs">
                  <div className="text-[10px] font-extrabold text-[#E52B2B] mb-0.5">
                    Support Team
                  </div>
                  <p className="text-xs text-slate-700 leading-relaxed">
                    Hello <span className="font-bold text-slate-900">{currentUser.nickname}</span>!
                    Send us a message here anytime for fast help with deposits, withdrawals, or
                    your account.
                  </p>
                </div>
              </div>

              {messages.map((msg) => {
                const isUser = msg.sender === 'user';
                return (
                  <div
                    key={msg.id}
                    className={`flex ${isUser ? 'justify-end' : 'justify-start'}`}
                  >
                    <div
                      className={`max-w-[82%] rounded-2xl px-3.5 py-2.5 shadow-xs ${
                        isUser
                          ? 'bg-gradient-to-br from-[#F95959] to-[#E52B2B] text-white rounded-br-md'
                          : 'bg-white border border-slate-100 text-slate-800 rounded-bl-md'
                      }`}
                    >
                      {!isUser && (
                        <div className="text-[10px] font-extrabold text-[#E52B2B] mb-0.5">
                          Support Team
                        </div>
                      )}
                      <p className="text-xs leading-relaxed whitespace-pre-wrap break-words">
                        {msg.text}
                      </p>
                      <div
                        className={`mt-1 text-[9.5px] font-medium text-right ${
                          isUser ? 'text-white/80' : 'text-slate-400'
                        }`}
                      >
                        {formatMsgTime(msg.createdAt)}
                      </div>
                    </div>
                  </div>
                );
              })}
              <div ref={endRef} />
            </div>

            {/* Quick-Issue Chips & Message Composer */}
            <div className="bg-white border-t border-slate-100 px-3.5 pt-2.5 pb-3.5 shrink-0 space-y-2">
              {/* Quick-Issue Chips */}
              <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
                {QUICK_ISSUE_CHIPS.map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    disabled={sending}
                    onClick={() => void handleQuickChip(chip)}
                    className="shrink-0 px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-red-50 hover:text-[#E52B2B] border border-slate-200/80 text-[11px] font-bold text-slate-700 transition cursor-pointer active:scale-95 disabled:opacity-50"
                  >
                    {chip}
                  </button>
                ))}
              </div>

              {errorText && (
                <div className="flex items-start gap-1.5 text-[11px] font-semibold text-red-700 bg-red-50 border border-red-200 rounded-xl px-2.5 py-1.5">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>{errorText}</span>
                </div>
              )}

              <form onSubmit={handleFormSubmit} className="flex items-center gap-2">
                <input
                  ref={inputRef}
                  type="text"
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  maxLength={500}
                  placeholder="Type your message to Support..."
                  className="flex-1 h-10 px-3.5 rounded-xl bg-[#F5F6FA] border border-slate-200 text-xs font-semibold text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#E52B2B]"
                />
                <button
                  type="submit"
                  disabled={!draft.trim() || sending}
                  aria-label="Send support message"
                  className="h-10 px-4 rounded-xl bg-gradient-to-r from-[#F95959] to-[#E52B2B] hover:brightness-105 disabled:opacity-45 active:scale-95 text-white text-xs font-extrabold inline-flex items-center gap-1.5 shadow-sm transition cursor-pointer disabled:cursor-not-allowed shrink-0"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{sending ? '...' : 'Send'}</span>
                </button>
              </form>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

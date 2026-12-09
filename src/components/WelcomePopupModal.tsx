import React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ShieldCheck,
  Globe,
  Headphones,
  ExternalLink,
  CheckCircle2,
  Sparkles,
  Crown,
} from 'lucide-react';
import { SiteConfig } from '../types/game';
import { sanitizeWebsiteUrl } from '../utils/security';
import { DEFAULT_WEBSITE_URL } from './WebsiteQrModal';

interface WelcomePopupModalProps {
  isOpen: boolean;
  siteConfig: SiteConfig;
  onConfirm: () => void;
  onOpenSupport: () => void;
}

export const WelcomePopupModal: React.FC<WelcomePopupModalProps> = ({
  isOpen,
  siteConfig,
  onConfirm,
  onOpenSupport,
}) => {
  const brandName = siteConfig.siteName?.trim() || 'ASHOK SURAJ GAME';
  const officialUrl = sanitizeWebsiteUrl(siteConfig.websiteUrl) || DEFAULT_WEBSITE_URL;

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-[2px] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`Welcome ${brandName}`}
        >
          <motion.div
            initial={{ scale: 0.92, opacity: 0, y: 18 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            exit={{ scale: 0.92, opacity: 0, y: 18 }}
            transition={{ type: 'spring', damping: 24, stiffness: 320 }}
            className="w-full max-w-sm bg-white rounded-3xl shadow-2xl overflow-hidden border border-amber-300/60 flex flex-col"
          >
            {/* Royal Crimson & Gold Welcome Header */}
            <div className="bg-gradient-to-br from-[#99111B] via-[#DF2626] to-[#F24B3B] px-4 pt-5 pb-4 text-center text-white relative overflow-hidden">
              <div
                className="pointer-events-none absolute -top-10 -right-10 w-32 h-32 rounded-full bg-amber-300/20 blur-xl"
                aria-hidden="true"
              />
              <div className="relative z-10 flex flex-col items-center">
                <div className="w-11 h-11 rounded-2xl bg-amber-300/20 border border-amber-300/45 flex items-center justify-center mb-2 shadow-inner">
                  <Crown className="w-6 h-6 text-amber-300" />
                </div>
                <h2 className="text-base font-black tracking-tight leading-snug">
                  ✌️ Welcome {brandName} ✌️
                </h2>
                <div className="mt-1 inline-flex items-center gap-1 text-[10.5px] font-bold text-amber-200">
                  <Sparkles className="w-3 h-3" />
                  <span>Official Royal Announcement &amp; Safety Notice</span>
                </div>
              </div>
            </div>

            {/* Body */}
            <div className="p-4 space-y-3 text-xs text-slate-700 bg-[#F8F9FC]">
              {/* Official Safety Notice */}
              <div className="bg-white rounded-2xl p-3.5 border border-slate-100 shadow-xs space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-extrabold text-slate-900">
                  <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>Important Account Safety Guidelines</span>
                </div>
                <ul className="space-y-1.5 text-[11.5px] text-slate-600 leading-relaxed">
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                    <span>
                      Only recharge through the official UPI ID / QR shown inside the in-app
                      Deposit screen. Never transfer money to unknown personal accounts.
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                    <span>
                      Keep your password confidential. Our Support Team will never ask for
                      your login password or OTP.
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                    <span>
                      Enjoy instant First Deposit Bonuses, 7-Day Attendance rewards, and
                      fast, safe &amp; stable withdrawals 24/7.
                    </span>
                  </li>
                </ul>
              </div>

              {/* Clickable Official Website & Live Support Links */}
              <div className="grid grid-cols-1 gap-2">
                <a
                  href={officialUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-between gap-2 bg-white hover:bg-amber-50/70 border border-slate-200 rounded-xl px-3 py-2.5 transition"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="w-7 h-7 rounded-lg bg-red-50 text-[#DF2626] flex items-center justify-center shrink-0">
                      <Globe className="w-3.5 h-3.5" />
                    </span>
                    <div className="min-w-0">
                      <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                        Official Website
                      </div>
                      <div className="font-mono-num text-[11px] font-bold text-slate-800 truncate">
                        {officialUrl}
                      </div>
                    </div>
                  </div>
                  <ExternalLink className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                </a>

                <button
                  type="button"
                  onClick={onOpenSupport}
                  className="flex items-center justify-between gap-2 bg-white hover:bg-emerald-50/70 border border-slate-200 rounded-xl px-3 py-2.5 text-left transition cursor-pointer"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="w-7 h-7 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                      <Headphones className="w-3.5 h-3.5" />
                    </span>
                    <div className="min-w-0">
                      <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                        24/7 Customer Support
                      </div>
                      <div className="text-[11px] font-bold text-slate-800 truncate">
                        Open Live In-App Support Team Chat
                      </div>
                    </div>
                  </div>
                  <span className="text-[10px] font-extrabold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded-full shrink-0">
                    Live
                  </span>
                </button>
              </div>
            </div>

            {/* Confirm CTA */}
            <div className="p-4 pt-2 bg-[#F8F9FC]">
              <button
                type="button"
                onClick={onConfirm}
                className="w-full h-11 rounded-full bg-gradient-to-r from-[#F95959] via-[#E52B2B] to-[#C81B22] hover:brightness-105 active:scale-[0.98] text-white font-extrabold text-sm shadow-[0_6px_18px_rgba(229,43,43,0.35)] transition cursor-pointer"
              >
                Confirm
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

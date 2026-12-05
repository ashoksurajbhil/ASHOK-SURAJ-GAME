import React, { useState } from 'react';
import {
  Volume2,
  VolumeX,
  RefreshCw,
  Megaphone,
  Wallet as WalletIcon,
  Globe,
} from 'lucide-react';
import { Language } from '../types/game';
import { formatINR } from '../utils/gameLogic';
import { t } from '../utils/i18n';

interface WalletHeaderProps {
  balance: number;
  language: Language;
  soundEnabled: boolean;
  marqueeItems: string[];
  onToggleSound: () => void;
  onToggleLanguage: () => void;
  onRefreshBalance: () => void;
  onOpenDeposit: () => void;
  onOpenWithdraw: () => void;
}

export const WalletHeader: React.FC<WalletHeaderProps> = ({
  balance,
  language,
  soundEnabled,
  marqueeItems,
  onToggleSound,
  onToggleLanguage,
  onRefreshBalance,
  onOpenDeposit,
  onOpenWithdraw,
}) => {
  const [refreshing, setRefreshing] = useState(false);

  const handleRefresh = () => {
    setRefreshing(true);
    onRefreshBalance();
    setTimeout(() => setRefreshing(false), 600);
  };

  return (
    <div className="relative">
      {/* Curved Crimson Header Backdrop */}
      <div className="bg-gradient-to-b from-[#DF2626] via-[#EC3A35] to-[#F95959] pt-3.5 pb-16 px-4 rounded-b-[28px] shadow-sm">
        {/* Top App Bar */}
        <div className="flex items-center justify-between">
          {/* Brand Logo */}
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-white/15 backdrop-blur-sm border border-white/25 flex items-center justify-center shadow-inner">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none">
                <path
                  d="M3 7L7.5 11.5L12 5L16.5 11.5L21 7L19 18H5L3 7Z"
                  fill="#FDE047"
                  stroke="#FFFFFF"
                  strokeWidth="1.5"
                  strokeLinejoin="round"
                />
                <circle cx="12" cy="14" r="1.8" fill="#DC2626" />
              </svg>
            </div>
            <span className="text-xl font-extrabold tracking-tight text-white whitespace-nowrap">
              WinGo<span className="text-amber-300 font-black">Pro</span>
            </span>
          </div>

          {/* Right Functional Controls */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onToggleLanguage}
              className="h-9 px-2.5 rounded-full bg-white/15 hover:bg-white/25 active:scale-95 text-white text-xs font-bold flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
              aria-label="Switch language"
            >
              <Globe className="w-3.5 h-3.5" />
              <span>{language === 'en' ? 'EN' : 'हिन्दी'}</span>
            </button>
            <button
              type="button"
              onClick={onToggleSound}
              className="w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 active:scale-95 text-white flex items-center justify-center transition cursor-pointer"
              aria-label={soundEnabled ? 'Mute sound' : 'Unmute sound'}
            >
              {soundEnabled ? (
                <Volume2 className="w-4 h-4" />
              ) : (
                <VolumeX className="w-4 h-4 text-white/70" />
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Floating Wallet Card */}
      <div className="px-3.5 -mt-12 relative z-10">
        <div className="bg-white rounded-2xl shadow-[0_8px_24px_rgba(24,26,32,0.08)] border border-slate-100 p-4">
          {/* Balance Row */}
          <div className="flex flex-col items-center">
            <div className="flex items-center gap-2">
              <span className="font-mono-num text-[26px] leading-tight font-extrabold text-[#181A20] tracking-tight">
                {formatINR(balance)}
              </span>
              <button
                type="button"
                onClick={handleRefresh}
                className="w-8 h-8 rounded-full hover:bg-slate-100 active:scale-90 flex items-center justify-center text-slate-500 hover:text-red-600 transition cursor-pointer"
                aria-label="Refresh wallet balance"
              >
                <RefreshCw
                  className={`w-4 h-4 transition-transform duration-500 ${
                    refreshing ? 'rotate-360 text-red-600' : ''
                  }`}
                />
              </button>
            </div>
            <div className="flex items-center gap-1.5 mt-0.5 text-xs font-medium text-slate-500">
              <WalletIcon className="w-3.5 h-3.5 text-red-500" />
              <span>{t(language, 'walletBalance')}</span>
            </div>
          </div>

          {/* Action Buttons: Withdraw (Red/Orange) & Deposit (Green) */}
          <div className="grid grid-cols-2 gap-3 mt-4">
            <button
              type="button"
              onClick={onOpenWithdraw}
              className="h-11 rounded-full bg-gradient-to-r from-[#F95959] to-[#FA7B3F] hover:brightness-105 active:scale-[0.98] text-white font-bold text-sm shadow-[0_4px_12px_rgba(249,89,89,0.32)] transition cursor-pointer whitespace-nowrap"
            >
              {t(language, 'withdraw')}
            </button>
            <button
              type="button"
              onClick={onOpenDeposit}
              className="h-11 rounded-full bg-gradient-to-r from-[#17B15E] to-[#23C96E] hover:brightness-105 active:scale-[0.98] text-white font-bold text-sm shadow-[0_4px_12px_rgba(23,177,94,0.32)] transition cursor-pointer whitespace-nowrap"
            >
              {t(language, 'deposit')}
            </button>
          </div>
        </div>

        {/* Scrolling Winner Announcement Marquee */}
        <div className="mt-3 bg-white rounded-full px-3 py-2 shadow-[0_2px_10px_rgba(0,0,0,0.04)] border border-slate-100 flex items-center gap-2 overflow-hidden">
          <div className="shrink-0 w-6 h-6 rounded-full bg-red-50 text-red-600 flex items-center justify-center">
            <Megaphone className="w-3.5 h-3.5" />
          </div>
          <div className="flex-1 overflow-hidden relative">
            <div className="animate-wingo-marquee flex items-center gap-8 text-xs font-medium text-slate-700 whitespace-nowrap">
              {[...marqueeItems, ...marqueeItems].map((item, idx) => (
                <span key={idx} className="inline-flex items-center gap-2">
                  <span>{item}</span>
                  <span className="text-slate-300" aria-hidden="true">
                    ·
                  </span>
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

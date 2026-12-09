import React, { useState } from 'react';
import {
  Volume2,
  VolumeX,
  RefreshCw,
  Megaphone,
  Wallet as WalletIcon,
  Globe,
  Crown,
  ChevronRight,
} from 'lucide-react';
import { Language } from '../types/game';
import { formatINR } from '../utils/gameLogic';
import { t } from '../utils/i18n';
import { BrandLogo } from './BrandLogo';

interface WalletHeaderProps {
  siteName: string;
  balance: number;
  language: Language;
  soundEnabled: boolean;
  marqueeItems: string[];
  isAdmin?: boolean;
  pendingRequestsCount?: number;
  onOpenAdminPanel?: () => void;
  onToggleSound: () => void;
  onToggleLanguage: () => void;
  onRefreshBalance: () => void;
  onOpenDeposit: () => void;
  onOpenWithdraw: () => void;
}

export const WalletHeader: React.FC<WalletHeaderProps> = ({
  siteName,
  balance,
  language,
  soundEnabled,
  marqueeItems,
  isAdmin = false,
  pendingRequestsCount = 0,
  onOpenAdminPanel,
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
        <div className="flex items-center justify-between gap-1.5">
          {/* Brand Logo */}
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <BrandLogo alt={siteName} sizeClass="w-8 h-8 sm:w-9 sm:h-9" />
            <span className="text-[14px] sm:text-base font-extrabold tracking-tight text-white truncate">
              {siteName}
            </span>
          </div>

          {/* Right Functional Controls */}
          <div className="flex items-center gap-1.5 shrink-0">
            {isAdmin && onOpenAdminPanel && (
              <button
                type="button"
                onClick={onOpenAdminPanel}
                className="h-8 sm:h-9 px-2.5 rounded-full bg-[#181B24] hover:bg-[#232836] active:scale-95 border border-amber-400/75 text-amber-300 text-xs font-extrabold flex items-center gap-1 shadow-md transition cursor-pointer whitespace-nowrap shrink-0"
                aria-label="Open Admin Panel"
              >
                <Crown className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                <span>Admin</span>
              </button>
            )}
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

          {/* Direct One-Tap Admin Panel Shortcut Banner (Admin Only) */}
          {isAdmin && onOpenAdminPanel && (
            <button
              type="button"
              onClick={onOpenAdminPanel}
              className="mt-3 w-full h-12 px-3.5 rounded-xl bg-gradient-to-r from-[#181B24] via-[#262C3D] to-[#181B24] hover:brightness-110 active:scale-[0.98] border border-amber-400/60 text-white shadow-[0_6px_16px_rgba(24,27,36,0.22)] flex items-center justify-between gap-2 transition cursor-pointer"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-8 h-8 rounded-lg bg-amber-400/15 border border-amber-400/40 flex items-center justify-center shrink-0">
                  <Crown className="w-4 h-4 text-amber-300" />
                </span>
                <div className="text-left min-w-0">
                  <div className="text-xs font-extrabold tracking-tight text-amber-300 truncate">
                    {t(language, 'openAdminPanel')}
                  </div>
                  <div className="text-[10px] font-medium text-slate-300 truncate">
                    Result Lock • Payment Requests • Users
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {pendingRequestsCount > 0 && (
                  <span className="font-mono-num px-2 py-0.5 rounded-full bg-red-500 text-white text-[10px] font-extrabold">
                    {pendingRequestsCount}
                  </span>
                )}
                <ChevronRight className="w-4 h-4 text-amber-300" />
              </div>
            </button>
          )}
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

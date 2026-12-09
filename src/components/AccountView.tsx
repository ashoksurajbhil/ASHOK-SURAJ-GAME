import React, { useState, useRef } from 'react';
import {
  Copy,
  Volume2,
  Globe,
  Timer,
  Shield,
  Check,
  Edit3,
  Crown,
  LogOut,
  ChevronRight,
  ChevronDown,
  KeyRound,
  Eye,
  EyeOff,
  AlertCircle,
  CheckCircle2,
  Headphones,
  QrCode,
} from 'lucide-react';
import { UserAccount, UserBet, UserSettings } from '../types/game';
import { formatINR } from '../utils/gameLogic';
import { t } from '../utils/i18n';
import { isConfiguredAdminMobile } from '../utils/security';

interface AccountViewProps {
  currentUser: UserAccount;
  settings: UserSettings;
  userBets: UserBet[];
  onUpdateSettings: (partial: Partial<UserSettings>) => void;
  onUpdateNickname: (nickname: string) => void;
  onChangePassword: (params: {
    currentPassword: string;
    newPassword: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  onCopy: (text: string, label: string) => void;
  onOpenRules: () => void;
  onOpenSupport: () => void;
  onOpenWebsiteQr: () => void;
  onOpenAdminPanel: () => void;
  onLogout: () => void;
}

export const AccountView: React.FC<AccountViewProps> = ({
  currentUser,
  settings,
  userBets,
  onUpdateSettings,
  onUpdateNickname,
  onChangePassword,
  onCopy,
  onOpenRules,
  onOpenSupport,
  onOpenWebsiteQr,
  onOpenAdminPanel,
  onLogout,
}) => {
  const [editingName, setEditingName] = useState(false);
  const [draftName, setDraftName] = useState(currentUser.nickname);

  // Change Password form state
  const [passwordFormOpen, setPasswordFormOpen] = useState(false);
  const [currentPass, setCurrentPass] = useState('');
  const [newPass, setNewPass] = useState('');
  const [confirmPass, setConfirmPass] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [passError, setPassError] = useState<string | null>(null);
  const [passSuccess, setPassSuccess] = useState<string | null>(null);
  const [changingPass, setChangingPass] = useState(false);
  const passLockRef = useRef(false);

  const totalWagered = userBets.reduce((s, b) => s + b.totalAmount, 0);
  const vipLevel = Math.min(10, Math.floor(totalWagered / 2500) + 1);
  const vipProgress = Math.min(100, Math.round(((totalWagered % 2500) / 2500) * 100));

  const saveNickname = () => {
    const trimmed = draftName.trim();
    if (trimmed) {
      onUpdateNickname(trimmed.slice(0, 20));
    }
    setEditingName(false);
  };

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (changingPass || passLockRef.current) return;
    setPassError(null);
    setPassSuccess(null);

    if (!currentPass) {
      setPassError('Please enter your current password.');
      return;
    }
    if (newPass.length < 6) {
      setPassError('New password must be at least 6 characters long.');
      return;
    }
    if (newPass === currentPass) {
      setPassError('New password must be different from your current password.');
      return;
    }
    if (newPass !== confirmPass) {
      setPassError('New passwords do not match.');
      return;
    }

    passLockRef.current = true;
    setChangingPass(true);
    try {
      const res = await onChangePassword({
        currentPassword: currentPass,
        newPassword: newPass,
      });
      if (!res.ok) {
        setPassError(res.error || 'Could not update password. Please try again.');
      } else {
        setPassSuccess('Password updated successfully!');
        setCurrentPass('');
        setNewPass('');
        setConfirmPass('');
      }
    } finally {
      passLockRef.current = false;
      setChangingPass(false);
    }
  };

  return (
    <div className="pb-6">
      {/* Profile Hero */}
      <div className="bg-gradient-to-br from-[#DF2626] via-[#EC3A35] to-[#F95959] px-4 pt-6 pb-12 rounded-b-[28px] text-white">
        {/* Prominent Admin Panel Button for Admin Role */}
        {(currentUser.role === 'admin' || isConfiguredAdminMobile(currentUser.mobile)) && (
          <button
            type="button"
            onClick={onOpenAdminPanel}
            className="mb-4 w-full h-12 px-4 rounded-2xl bg-gradient-to-r from-[#181B24] via-[#262B3A] to-[#181B24] border border-amber-400/50 text-white shadow-lg flex items-center justify-between hover:brightness-110 active:scale-[0.98] transition cursor-pointer"
          >
            <div className="flex items-center gap-2.5">
              <span className="text-lg leading-none" aria-hidden="true">
                👑
              </span>
              <span className="text-sm font-extrabold tracking-tight text-amber-300">
                {t(settings.language, 'openAdminPanel')}
              </span>
            </div>
            <ChevronRight className="w-4 h-4 text-amber-300" />
          </button>
        )}

        <div className="flex items-center gap-3.5">
          {/* Avatar */}
          <div className="w-16 h-16 rounded-full bg-white/20 border-2 border-white/60 flex items-center justify-center text-2xl font-black shadow-md shrink-0">
            {currentUser.nickname.charAt(0).toUpperCase()}
          </div>

          <div className="flex-1 min-w-0">
            {editingName ? (
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={draftName}
                  onChange={(e) => setDraftName(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && saveNickname()}
                  autoFocus
                  className="h-8 px-2.5 rounded-lg bg-white text-slate-900 text-sm font-bold w-36 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={saveNickname}
                  className="w-8 h-8 rounded-lg bg-emerald-500 text-white flex items-center justify-center cursor-pointer"
                  aria-label="Save nickname"
                >
                  <Check className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <h1 className="text-lg font-extrabold truncate">
                  {currentUser.nickname}
                </h1>
                <button
                  type="button"
                  onClick={() => {
                    setDraftName(currentUser.nickname);
                    setEditingName(true);
                  }}
                  className="w-7 h-7 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer"
                  aria-label="Edit nickname"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            <div className="mt-1 flex items-center gap-2 flex-wrap">
              <span className="font-mono-num text-xs bg-black/20 px-2.5 py-0.5 rounded-full">
                UID | {currentUser.uid}
              </span>
              <button
                type="button"
                onClick={() => onCopy(currentUser.uid, 'UID')}
                className="p-1 hover:bg-white/15 rounded cursor-pointer"
                aria-label="Copy UID"
              >
                <Copy className="w-3.5 h-3.5" />
              </button>
              <span className="font-mono-num text-[11px] text-white/85">
                +91 {currentUser.mobile}
              </span>
            </div>
          </div>
        </div>

        {/* VIP Tier Bar */}
        <div className="mt-4 bg-black/15 rounded-xl p-3">
          <div className="flex items-center justify-between text-xs font-bold">
            <span className="inline-flex items-center gap-1.5 text-amber-300">
              <Crown className="w-4 h-4" />
              <span>VIP {vipLevel}</span>
            </span>
            <span className="font-mono-num text-white/90">
              {formatINR(currentUser.balance)}
            </span>
          </div>
          <div className="mt-2 h-1.5 rounded-full bg-white/20 overflow-hidden">
            <div
              className="h-full bg-amber-300 rounded-full transition-all"
              style={{ width: `${vipProgress}%` }}
            />
          </div>
        </div>
      </div>

      {/* Settings List */}
      <div className="px-3.5 -mt-6 space-y-3.5">
        {/* Customer Support / Help Center Card */}
        <button
          type="button"
          onClick={onOpenSupport}
          className="w-full bg-white rounded-2xl shadow-[0_6px_20px_rgba(24,26,32,0.06)] border border-slate-100 px-4 py-3.5 flex items-center justify-between hover:bg-slate-50 active:scale-[0.99] transition text-left cursor-pointer"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#F95959] to-[#E52B2B] text-white flex items-center justify-center shadow-xs shrink-0">
              <Headphones className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs font-extrabold text-slate-900">
                  Customer Support / Help Center
                </span>
                <span className="text-[9.5px] font-extrabold px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200/70">
                  24/7 Live
                </span>
              </div>
              <div className="text-[11px] text-slate-400 truncate mt-0.5">
                Live in-app chat, WhatsApp &amp; Telegram support
              </div>
            </div>
          </div>
          <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
        </button>

        <div className="bg-white rounded-2xl shadow-[0_6px_20px_rgba(24,26,32,0.06)] border border-slate-100 divide-y divide-slate-100 overflow-hidden">
          {/* Sound Toggle */}
          <div className="px-4 py-3.5 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-red-50 text-red-600 flex items-center justify-center">
                <Volume2 className="w-4 h-4" />
              </div>
              <div>
                <div className="text-xs font-extrabold text-slate-900">
                  {t(settings.language, 'soundEffects')}
                </div>
                <div className="text-[11px] text-slate-400">
                  Countdown ticks & win chimes
                </div>
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={settings.soundEnabled}
              onClick={() =>
                onUpdateSettings({ soundEnabled: !settings.soundEnabled })
              }
              className={`w-12 h-7 rounded-full p-1 transition-colors cursor-pointer ${
                settings.soundEnabled ? 'bg-[#17B15E]' : 'bg-slate-200'
              }`}
            >
              <div
                className={`w-5 h-5 rounded-full bg-white shadow-sm transition-transform ${
                  settings.soundEnabled ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          {/* Language Switcher */}
          <div className="px-4 py-3.5 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
                <Globe className="w-4 h-4" />
              </div>
              <div>
                <div className="text-xs font-extrabold text-slate-900">
                  {t(settings.language, 'language')}
                </div>
                <div className="text-[11px] text-slate-400">
                  English / हिन्दी interface
                </div>
              </div>
            </div>
            <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => onUpdateSettings({ language: 'en' })}
                className={`px-2.5 py-1 text-xs font-bold rounded-md transition cursor-pointer ${
                  settings.language === 'en'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-500'
                }`}
              >
                EN
              </button>
              <button
                type="button"
                onClick={() => onUpdateSettings({ language: 'hi' })}
                className={`px-2.5 py-1 text-xs font-bold rounded-md transition cursor-pointer ${
                  settings.language === 'hi'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-500'
                }`}
              >
                हिन्दी
              </button>
            </div>
          </div>

          {/* Auto-close Result Modal */}
          <div className="px-4 py-3.5 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
                <Timer className="w-4 h-4" />
              </div>
              <div>
                <div className="text-xs font-extrabold text-slate-900">
                  {t(settings.language, 'autoClosePopup')}
                </div>
                <div className="text-[11px] text-slate-400">
                  Dismiss win/loss popup after 3s
                </div>
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={settings.autoCloseResult}
              onClick={() =>
                onUpdateSettings({ autoCloseResult: !settings.autoCloseResult })
              }
              className={`w-12 h-7 rounded-full p-1 transition-colors cursor-pointer ${
                settings.autoCloseResult ? 'bg-[#17B15E]' : 'bg-slate-200'
              }`}
            >
              <div
                className={`w-5 h-5 rounded-full bg-white shadow-sm transition-transform ${
                  settings.autoCloseResult ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          {/* Change Password Accordion */}
          <div>
            <button
              type="button"
              onClick={() => {
                setPasswordFormOpen((v) => !v);
                setPassError(null);
                setPassSuccess(null);
              }}
              className="w-full px-4 py-3.5 flex items-center justify-between hover:bg-slate-50 transition text-left cursor-pointer"
            >
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
                  <KeyRound className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-xs font-extrabold text-slate-900">
                    Change Password
                  </div>
                  <div className="text-[11px] text-slate-400">
                    Update your account login password securely
                  </div>
                </div>
              </div>
              <ChevronDown
                className={`w-4 h-4 text-slate-400 transition-transform ${
                  passwordFormOpen ? 'rotate-180 text-red-500' : ''
                }`}
              />
            </button>

            {passwordFormOpen && (
              <form
                onSubmit={handlePasswordSubmit}
                className="px-4 pb-4 pt-1 space-y-2.5 bg-[#FAFBFD] border-t border-slate-100"
              >
                {passError && (
                  <div className="flex items-start gap-2 text-[11px] font-semibold text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <span>{passError}</span>
                  </div>
                )}
                {passSuccess && (
                  <div className="flex items-start gap-2 text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2">
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <span>{passSuccess}</span>
                  </div>
                )}

                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Current Password
                  </label>
                  <input
                    type={showPasswords ? 'text' : 'password'}
                    autoComplete="current-password"
                    placeholder="Enter current password"
                    value={currentPass}
                    onChange={(e) => setCurrentPass(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl bg-white border border-slate-200 text-xs font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-red-400"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    New Password (min 6 characters)
                  </label>
                  <input
                    type={showPasswords ? 'text' : 'password'}
                    autoComplete="new-password"
                    placeholder="Enter new password"
                    value={newPass}
                    onChange={(e) => setNewPass(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl bg-white border border-slate-200 text-xs font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-red-400"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    Confirm New Password
                  </label>
                  <input
                    type={showPasswords ? 'text' : 'password'}
                    autoComplete="new-password"
                    placeholder="Re-enter new password"
                    value={confirmPass}
                    onChange={(e) => setConfirmPass(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl bg-white border border-slate-200 text-xs font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-red-400"
                  />
                </div>

                <div className="flex items-center justify-between pt-0.5">
                  <button
                    type="button"
                    onClick={() => setShowPasswords((v) => !v)}
                    className="inline-flex items-center gap-1.5 text-[11px] font-bold text-slate-500 hover:text-slate-700 cursor-pointer"
                  >
                    {showPasswords ? (
                      <>
                        <EyeOff className="w-3.5 h-3.5" />
                        <span>Hide passwords</span>
                      </>
                    ) : (
                      <>
                        <Eye className="w-3.5 h-3.5" />
                        <span>Show passwords</span>
                      </>
                    )}
                  </button>

                  <button
                    type="submit"
                    disabled={changingPass}
                    className="h-9 px-4 rounded-full bg-gradient-to-r from-[#F95959] to-[#E52B2B] hover:brightness-105 active:scale-95 disabled:opacity-55 text-white text-xs font-extrabold shadow-xs transition cursor-pointer disabled:cursor-not-allowed"
                  >
                    {changingPass ? 'Updating...' : 'Update Password'}
                  </button>
                </div>
              </form>
            )}
          </div>

          {/* Website QR Code Button */}
          <button
            type="button"
            onClick={onOpenWebsiteQr}
            className="w-full px-4 py-3.5 flex items-center justify-between hover:bg-slate-50 transition text-left cursor-pointer"
          >
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-rose-50 text-[#E52B2B] flex items-center justify-center">
                <QrCode className="w-4 h-4" />
              </div>
              <div>
                <div className="text-xs font-extrabold text-slate-900">
                  Website QR Code
                </div>
                <div className="text-[11px] text-slate-400">
                  Scan, download, or share official app QR
                </div>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-slate-400" />
          </button>

          {/* Rules Link */}
          <button
            type="button"
            onClick={onOpenRules}
            className="w-full px-4 py-3.5 flex items-center justify-between hover:bg-slate-50 transition text-left cursor-pointer"
          >
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center">
                <Shield className="w-4 h-4" />
              </div>
              <div>
                <div className="text-xs font-extrabold text-slate-900">
                  Game Rules & Fair Play
                </div>
                <div className="text-[11px] text-slate-400">
                  Payout multipliers & 2% fee rules
                </div>
              </div>
            </div>
            <span className="text-xs font-bold text-slate-400">View</span>
          </button>
        </div>

        {/* Log Out Button */}
        <button
          type="button"
          onClick={onLogout}
          className="w-full h-12 rounded-full border-2 border-[#E52B2B] bg-white hover:bg-red-50 active:scale-[0.98] text-[#E52B2B] font-extrabold text-sm flex items-center justify-center gap-2 shadow-xs transition cursor-pointer"
        >
          <LogOut className="w-4 h-4" />
          <span>{t(settings.language, 'logOut')}</span>
        </button>

        {/* Compact 18+ & Responsible Gaming / Terms Notice */}
        <div className="bg-slate-100/90 border border-slate-200/80 rounded-2xl px-3.5 py-3 flex items-start gap-2.5">
          <span className="shrink-0 w-7 h-7 rounded-full bg-red-600 text-white font-mono-num text-[11px] font-black flex items-center justify-center">
            18+
          </span>
          <div className="text-[11px] text-slate-600 leading-relaxed">
            <span className="font-extrabold text-slate-800">
              Responsible Gaming & Terms:
            </span>{' '}
            Strictly for users aged 18+ only. Play responsibly within your personal limits.
            Use of this platform is subject to fair-play rules, privacy guidelines, and
            applicable local regulations.
          </div>
        </div>
      </div>
    </div>
  );
};

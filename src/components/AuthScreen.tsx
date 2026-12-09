import React, { useState, useEffect } from 'react';
import {
  Phone,
  Lock,
  Eye,
  EyeOff,
  Check,
  Globe,
  Gift,
  AlertCircle,
  ShieldAlert,
  ShieldCheck,
  Crown,
  X,
  UserPlus,
  LogIn,
  Headphones,
  MessageCircle,
  Send,
  ExternalLink,
  CheckCircle2,
} from 'lucide-react';
import { Language, SiteConfig } from '../types/game';
import { formatINR } from '../utils/gameLogic';
import { t } from '../utils/i18n';
import {
  buildWhatsAppSupportUrl,
  getLoginRateLimitState,
  MAX_LOGIN_ATTEMPTS,
  recordFailedLoginAttempt,
  resetLoginRateLimit,
  sanitizeSupportTelegramUrl,
} from '../utils/security';
import { BrandLogo } from './BrandLogo';

const LOGIN_HELP_CHIPS = [
  'Forgot Password',
  'Cannot Login',
  'OTP / Registration Issue',
] as const;

interface AuthScreenProps {
  siteConfig: SiteConfig;
  language: Language;
  rememberedMobile: string;
  rememberDefault: boolean;
  onToggleLanguage: () => void;
  onLogin: (params: {
    mobile: string;
    password: string;
    remember: boolean;
  }) => Promise<{ error?: string; countAsFailure?: boolean } | null>;
  onRegister: (params: {
    mobile: string;
    password: string;
    inviteCode: string;
  }) => Promise<string | null> | string | null;
  onAdminLogin: (params: {
    mobile: string;
    password: string;
  }) => Promise<{ error?: string; countAsFailure?: boolean } | null>;
  supportModalOpen: boolean;
  onOpenSupport: () => void;
  onCloseSupport: () => void;
  onSendGuestSupport: (params: {
    mobile: string;
    text: string;
  }) => Promise<{ ok: boolean; error?: string }>;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({
  siteConfig,
  language,
  rememberedMobile,
  rememberDefault,
  onToggleLanguage,
  onLogin,
  onRegister,
  onAdminLogin,
  supportModalOpen,
  onOpenSupport,
  onCloseSupport,
  onSendGuestSupport,
}) => {
  const initialInviteCode =
    typeof window !== 'undefined'
      ? (new URLSearchParams(window.location.search).get('invite') ?? '')
          .trim()
          .toUpperCase()
          .slice(0, 16)
      : '';

  const [tab, setTab] = useState<'login' | 'register'>(
    initialInviteCode ? 'register' : 'login'
  );

  // Login fields (never pre-populate plaintext passwords from localStorage)
  const [loginMobile, setLoginMobile] = useState(rememberedMobile);
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPass, setShowLoginPass] = useState(false);
  const [remember, setRemember] = useState(rememberDefault);

  // Brute-force protection (5 failed attempts -> 60s lockout with live countdown)
  const [lockSeconds, setLockSeconds] = useState<number>(
    () => getLoginRateLimitState().remainingSeconds
  );
  const [failedAttempts, setFailedAttempts] = useState<number>(
    () => getLoginRateLimitState().attempts
  );

  // Register fields
  const [regMobile, setRegMobile] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regConfirm, setRegConfirm] = useState('');
  const [regInvite, setRegInvite] = useState(initialInviteCode);
  const [showRegPass, setShowRegPass] = useState(false);
  const [showRegConfirm, setShowRegConfirm] = useState(false);
  const [agreePrivacy, setAgreePrivacy] = useState(true);

  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Direct Admin Panel Access modal state
  const [adminModalOpen, setAdminModalOpen] = useState(false);
  const [adminMobile, setAdminMobile] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [showAdminPass, setShowAdminPass] = useState(false);
  const [adminError, setAdminError] = useState<string | null>(null);
  const [adminSubmitting, setAdminSubmitting] = useState(false);

  // Logged-out Support Modal ("Login / Account Help") form state
  const [guestSupportMobile, setGuestSupportMobile] = useState('');
  const [guestSupportText, setGuestSupportText] = useState('');
  const [guestSupportError, setGuestSupportError] = useState<string | null>(null);
  const [guestSupportSent, setGuestSupportSent] = useState(false);
  const [guestSupportSending, setGuestSupportSending] = useState(false);

  // Live 1-second countdown during login lockout
  useEffect(() => {
    if (lockSeconds <= 0) return;
    const timer = window.setInterval(() => {
      const st = getLoginRateLimitState();
      setLockSeconds(st.remainingSeconds);
      setFailedAttempts(st.attempts);
      if (st.remainingSeconds <= 0) {
        window.clearInterval(timer);
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [lockSeconds]);

  const sanitizeMobile = (raw: string) => raw.replace(/\D/g, '').slice(0, 10);

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    const currentLimit = getLoginRateLimitState();
    if (currentLimit.remainingSeconds > 0) {
      setLockSeconds(currentLimit.remainingSeconds);
      setError(
        `Too many wrong password attempts. Login locked for ${currentLimit.remainingSeconds}s.`
      );
      return;
    }

    setError(null);
    if (loginMobile.length !== 10) {
      setError('Please enter a valid 10-digit mobile number.');
      return;
    }
    if (!loginPassword) {
      setError('Please enter your password.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await onLogin({
        mobile: loginMobile,
        password: loginPassword,
        remember,
      });

      if (!res || !res.error) {
        resetLoginRateLimit();
        setFailedAttempts(0);
        setLockSeconds(0);
        return;
      }

      if (res.countAsFailure) {
        const updated = recordFailedLoginAttempt();
        setFailedAttempts(updated.attempts);
        setLockSeconds(updated.remainingSeconds);
        if (updated.remainingSeconds > 0) {
          setError(
            `Too many failed attempts (${MAX_LOGIN_ATTEMPTS}/${MAX_LOGIN_ATTEMPTS}). Login locked for ${updated.remainingSeconds}s.`
          );
        } else {
          const left = MAX_LOGIN_ATTEMPTS - updated.attempts;
          setError(
            `${res.error} (${left} ${left === 1 ? 'attempt' : 'attempts'} left before 60s lock)`
          );
        }
      } else {
        setError(res.error);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError(null);
    if (regMobile.length !== 10) {
      setError('Please enter a valid 10-digit mobile number.');
      return;
    }
    if (regPassword.length < 6) {
      setError('Password must be at least 6 characters long.');
      return;
    }
    if (regPassword !== regConfirm) {
      setError('Passwords do not match.');
      return;
    }
    if (!agreePrivacy) {
      setError('Please agree to the Privacy Agreement to register.');
      return;
    }
    setSubmitting(true);
    try {
      const err = await onRegister({
        mobile: regMobile,
        password: regPassword,
        inviteCode: regInvite.trim(),
      });
      if (err) setError(err);
    } finally {
      setSubmitting(false);
    }
  };

  const openAdminModal = () => {
    setAdminError(null);
    if (!adminMobile) {
      const candidate = sanitizeMobile(loginMobile || rememberedMobile);
      if (candidate.length === 10) {
        setAdminMobile(candidate);
      }
    }
    setAdminPassword('');
    setShowAdminPass(false);
    setAdminModalOpen(true);
  };

  const handleAdminSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (adminSubmitting) return;

    const currentLimit = getLoginRateLimitState();
    if (currentLimit.remainingSeconds > 0) {
      setLockSeconds(currentLimit.remainingSeconds);
      setAdminError(
        `Too many wrong attempts. Try again in ${currentLimit.remainingSeconds}s.`
      );
      return;
    }

    setAdminError(null);
    if (adminMobile.length !== 10) {
      setAdminError('Please enter a valid 10-digit Admin mobile number.');
      return;
    }
    if (!adminPassword) {
      setAdminError('Please enter the Admin password.');
      return;
    }

    setAdminSubmitting(true);
    try {
      const res = await onAdminLogin({
        mobile: adminMobile,
        password: adminPassword,
      });

      if (!res || !res.error) {
        resetLoginRateLimit();
        setFailedAttempts(0);
        setLockSeconds(0);
        setAdminModalOpen(false);
        return;
      }

      if (res.countAsFailure) {
        const updated = recordFailedLoginAttempt();
        setFailedAttempts(updated.attempts);
        setLockSeconds(updated.remainingSeconds);
        if (updated.remainingSeconds > 0) {
          setAdminError(
            `Too many failed attempts (${MAX_LOGIN_ATTEMPTS}/${MAX_LOGIN_ATTEMPTS}). Locked for ${updated.remainingSeconds}s.`
          );
        } else {
          setAdminError(res.error);
        }
      } else {
        setAdminError(res.error);
      }
    } finally {
      setAdminSubmitting(false);
    }
  };

  const isLockedOut = lockSeconds > 0;
  const brandName = siteConfig.siteName?.trim() || 'ASHOK SURAJ GAME';

  const guestWhatsappUrl = buildWhatsAppSupportUrl(
    siteConfig.supportWhatsapp?.trim() || '9571157445',
    `Hi ${brandName} Support Team, I need help with Login / Registration.${
      guestSupportMobile.length === 10 ? ` Mobile: ${guestSupportMobile}` : ''
    }`
  );
  const guestTelegramUrl = sanitizeSupportTelegramUrl(siteConfig.supportTelegram);

  const handleOpenSupportClick = () => {
    setGuestSupportError(null);
    setGuestSupportSent(false);
    if (!guestSupportMobile) {
      const candidate = sanitizeMobile(loginMobile || regMobile || rememberedMobile);
      if (candidate.length === 10) {
        setGuestSupportMobile(candidate);
      }
    }
    onOpenSupport();
  };

  const handleGuestHelpChip = (chip: string) => {
    setGuestSupportSent(false);
    setGuestSupportError(null);
    setGuestSupportText((prev) => {
      const trimmed = prev.trim();
      if (!trimmed) return `${chip}: `;
      if (trimmed.toLowerCase().includes(chip.toLowerCase())) return prev;
      return `${trimmed} — ${chip}`;
    });
  };

  const handleGuestSupportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (guestSupportSending) return;
    setGuestSupportError(null);
    setGuestSupportSent(false);

    if (guestSupportMobile.length !== 10) {
      setGuestSupportError('Please enter your valid 10-digit mobile number.');
      return;
    }
    if (!guestSupportText.trim()) {
      setGuestSupportError('Please describe your login or registration issue.');
      return;
    }

    setGuestSupportSending(true);
    try {
      const res = await onSendGuestSupport({
        mobile: guestSupportMobile,
        text: guestSupportText.trim(),
      });
      if (res.ok) {
        setGuestSupportSent(true);
        setGuestSupportText('');
      } else {
        setGuestSupportError(
          res.error || 'Could not send message. Please try WhatsApp support above.'
        );
      }
    } finally {
      setGuestSupportSending(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#11131A] flex justify-center">
      <div className="w-full max-w-md mx-auto min-h-screen bg-[#F5F6FA] shadow-[0_0_60px_rgba(0,0,0,0.45)] flex flex-col overflow-x-hidden">
        {/* Red-and-White Gaming Header */}
        <div className="bg-gradient-to-br from-[#DF2626] via-[#EC3A35] to-[#F95959] px-5 pt-4 pb-10 rounded-b-[28px] text-white relative overflow-hidden">
          <div
            className="pointer-events-none absolute -top-12 -right-12 w-40 h-40 rounded-full bg-white/10"
            aria-hidden="true"
          />

          {/* Top Bar: Brand Logo + Direct Admin Button + Language Switch */}
          <div className="relative z-10 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <BrandLogo alt={siteConfig.siteName} sizeClass="w-10 h-10" />
              <span className="text-base sm:text-lg font-extrabold tracking-tight text-white truncate">
                {siteConfig.siteName}
              </span>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={openAdminModal}
                aria-label="Admin Panel Access"
                title="Admin Panel Access"
                className="h-9 px-2.5 rounded-full bg-[#181A20]/90 hover:bg-[#181A20] border border-amber-400/50 active:scale-95 text-amber-300 text-xs font-extrabold flex items-center gap-1.5 shadow-sm transition cursor-pointer"
              >
                <Crown className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                <span>Admin</span>
              </button>

              <button
                type="button"
                onClick={onToggleLanguage}
                className="h-9 px-2.5 rounded-full bg-white/15 hover:bg-white/25 active:scale-95 text-white text-xs font-bold flex items-center gap-1 transition cursor-pointer"
              >
                <Globe className="w-3.5 h-3.5" />
                <span>{language === 'en' ? 'EN' : 'हिन्दी'}</span>
              </button>
            </div>
          </div>

          <div className="relative z-10 mt-5">
            <h1 className="text-2xl font-black tracking-tight">
              {tab === 'login' ? t(language, 'login') : t(language, 'register')}
            </h1>
            <p className="text-xs text-white/85 mt-1 leading-relaxed">
              {tab === 'login'
                ? 'Please log in with your registered mobile number and password.'
                : `Create an account to receive a ${formatINR(siteConfig.welcomeBonus)} welcome bonus instantly.`}
            </p>
          </div>
        </div>

        {/* Mode Tabs */}
        <div className="px-4 -mt-5 relative z-10">
          <div className="bg-white rounded-2xl p-1.5 shadow-[0_6px_20px_rgba(24,26,32,0.08)] border border-slate-100 grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => {
                setTab('login');
                setError(null);
              }}
              className={`h-11 rounded-xl text-sm font-extrabold flex items-center justify-center gap-2 transition cursor-pointer ${
                tab === 'login'
                  ? 'bg-gradient-to-r from-[#F95959] to-[#E52B2B] text-white shadow-sm'
                  : 'text-slate-500 hover:bg-slate-50'
              }`}
            >
              <LogIn className="w-4 h-4" />
              <span>{t(language, 'login')}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setTab('register');
                setError(null);
              }}
              className={`h-11 rounded-xl text-sm font-extrabold flex items-center justify-center gap-2 transition cursor-pointer ${
                tab === 'register'
                  ? 'bg-gradient-to-r from-[#F95959] to-[#E52B2B] text-white shadow-sm'
                  : 'text-slate-500 hover:bg-slate-50'
              }`}
            >
              <UserPlus className="w-4 h-4" />
              <span>{t(language, 'register')}</span>
            </button>
          </div>
        </div>

        {/* Form Card */}
        <div className="px-4 mt-4 pb-20 flex-1">
          <div className="bg-white rounded-2xl p-5 shadow-[0_4px_18px_rgba(0,0,0,0.04)] border border-slate-100">
            {/* Brute-force lockout banner */}
            {tab === 'login' && isLockedOut && (
              <div className="mb-4 flex items-center gap-2.5 text-xs font-bold text-amber-900 bg-amber-50 border border-amber-300 rounded-xl px-3.5 py-3">
                <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0" />
                <span>
                  Login temporarily locked after {MAX_LOGIN_ATTEMPTS} failed attempts. Try
                  again in{' '}
                  <span className="font-mono-num font-black text-red-600">
                    {lockSeconds}s
                  </span>
                  .
                </span>
              </div>
            )}

            {error && !isLockedOut && (
              <div className="mb-4 flex items-start gap-2 text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-xl px-3.5 py-2.5">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            {/* LOGIN FORM */}
            {tab === 'login' ? (
              <form onSubmit={handleLoginSubmit} className="space-y-4">
                {/* Mobile Number (+91) */}
                <div>
                  <label className="flex items-center gap-1.5 text-xs font-bold text-slate-700 mb-1.5">
                    <Phone className="w-3.5 h-3.5 text-red-500" />
                    <span>{t(language, 'phoneNumber')}</span>
                  </label>
                  <div className="flex items-center rounded-xl bg-[#F5F6FA] border border-slate-200 focus-within:border-red-400 focus-within:ring-2 focus-within:ring-red-100 overflow-hidden transition">
                    <span className="px-3.5 h-12 flex items-center font-mono-num text-sm font-extrabold text-slate-700 border-r border-slate-200 bg-slate-100/70">
                      +91
                    </span>
                    <input
                      type="tel"
                      inputMode="numeric"
                      autoComplete="tel"
                      placeholder="Enter 10-digit mobile number"
                      value={loginMobile}
                      onChange={(e) => setLoginMobile(sanitizeMobile(e.target.value))}
                      className="flex-1 h-12 px-3.5 bg-transparent font-mono-num text-sm font-semibold text-slate-900 placeholder:font-sans placeholder:font-normal placeholder:text-slate-400 focus:outline-none"
                    />
                  </div>
                </div>

                {/* Password */}
                <div>
                  <label className="flex items-center gap-1.5 text-xs font-bold text-slate-700 mb-1.5">
                    <Lock className="w-3.5 h-3.5 text-red-500" />
                    <span>{t(language, 'password')}</span>
                  </label>
                  <div className="flex items-center rounded-xl bg-[#F5F6FA] border border-slate-200 focus-within:border-red-400 focus-within:ring-2 focus-within:ring-red-100 overflow-hidden transition">
                    <input
                      type={showLoginPass ? 'text' : 'password'}
                      autoComplete="current-password"
                      placeholder="Enter password"
                      value={loginPassword}
                      onChange={(e) => setLoginPassword(e.target.value)}
                      className="flex-1 h-12 px-3.5 bg-transparent text-sm font-semibold text-slate-900 placeholder:font-normal placeholder:text-slate-400 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowLoginPass((v) => !v)}
                      className="w-11 h-12 flex items-center justify-center text-slate-400 hover:text-slate-600 cursor-pointer"
                      aria-label={showLoginPass ? 'Hide password' : 'Show password'}
                    >
                      {showLoginPass ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>

                {/* Remember Mobile Checkbox */}
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={remember}
                    onClick={() => setRemember((v) => !v)}
                    className="flex items-center gap-2.5 text-xs font-semibold text-slate-600 cursor-pointer py-1"
                  >
                    <span
                      className={`w-5 h-5 rounded-full flex items-center justify-center border transition ${
                        remember
                          ? 'bg-red-500 border-red-500 text-white'
                          : 'border-slate-300 bg-white'
                      }`}
                    >
                      {remember && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                    </span>
                    <span>Remember mobile number</span>
                  </button>

                  {failedAttempts > 0 && !isLockedOut && (
                    <span className="font-mono-num text-[11px] font-bold text-amber-600">
                      {failedAttempts}/{MAX_LOGIN_ATTEMPTS} failed
                    </span>
                  )}
                </div>

                {/* Primary & Secondary Buttons */}
                <div className="space-y-3 pt-1">
                  <button
                    type="submit"
                    disabled={submitting || isLockedOut}
                    className="w-full h-12 rounded-full bg-gradient-to-r from-[#F95959] to-[#E52B2B] hover:brightness-105 active:scale-[0.98] disabled:opacity-55 disabled:cursor-not-allowed text-white font-extrabold text-base shadow-[0_6px_16px_rgba(229,43,43,0.32)] transition cursor-pointer"
                  >
                    {isLockedOut
                      ? `Locked (${lockSeconds}s)`
                      : submitting
                      ? 'Verifying...'
                      : t(language, 'login')}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setTab('register');
                      setError(null);
                    }}
                    className="w-full h-12 rounded-full border-2 border-[#E52B2B] bg-white hover:bg-red-50 active:scale-[0.98] text-[#E52B2B] font-extrabold text-base transition cursor-pointer"
                  >
                    {t(language, 'register')}
                  </button>

                  <div className="pt-1 flex justify-center">
                    <button
                      type="button"
                      onClick={openAdminModal}
                      className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-500 hover:text-slate-900 transition py-1 px-2 rounded-lg cursor-pointer"
                    >
                      <ShieldCheck className="w-3.5 h-3.5 text-amber-600" />
                      <span>Admin Panel Access</span>
                    </button>
                  </div>
                </div>
              </form>
            ) : (
              /* REGISTER FORM */
              <form onSubmit={handleRegisterSubmit} className="space-y-3.5">
                {/* Welcome Bonus Banner */}
                <div className="rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2.5 flex items-center justify-between text-xs">
                  <span className="font-bold text-amber-800 flex items-center gap-1.5">
                    <Gift className="w-4 h-4 text-amber-600" />
                    <span>New Member Bonus</span>
                  </span>
                  <span className="font-mono-num font-extrabold text-amber-900">
                    +{formatINR(siteConfig.welcomeBonus)}
                  </span>
                </div>

                {/* Mobile Number */}
                <div>
                  <label className="flex items-center gap-1.5 text-xs font-bold text-slate-700 mb-1.5">
                    <Phone className="w-3.5 h-3.5 text-red-500" />
                    <span>{t(language, 'phoneNumber')}</span>
                  </label>
                  <div className="flex items-center rounded-xl bg-[#F5F6FA] border border-slate-200 focus-within:border-red-400 focus-within:ring-2 focus-within:ring-red-100 overflow-hidden transition">
                    <span className="px-3.5 h-11 flex items-center font-mono-num text-sm font-extrabold text-slate-700 border-r border-slate-200 bg-slate-100/70">
                      +91
                    </span>
                    <input
                      type="tel"
                      inputMode="numeric"
                      autoComplete="tel"
                      placeholder="10-digit mobile number"
                      value={regMobile}
                      onChange={(e) => setRegMobile(sanitizeMobile(e.target.value))}
                      className="flex-1 h-11 px-3.5 bg-transparent font-mono-num text-sm font-semibold text-slate-900 placeholder:font-sans placeholder:font-normal placeholder:text-slate-400 focus:outline-none"
                    />
                  </div>
                </div>

                {/* Set Password */}
                <div>
                  <label className="flex items-center gap-1.5 text-xs font-bold text-slate-700 mb-1.5">
                    <Lock className="w-3.5 h-3.5 text-red-500" />
                    <span>{t(language, 'setPassword')}</span>
                  </label>
                  <div className="flex items-center rounded-xl bg-[#F5F6FA] border border-slate-200 focus-within:border-red-400 focus-within:ring-2 focus-within:ring-red-100 overflow-hidden transition">
                    <input
                      type={showRegPass ? 'text' : 'password'}
                      autoComplete="new-password"
                      placeholder="Minimum 6 characters"
                      value={regPassword}
                      onChange={(e) => setRegPassword(e.target.value)}
                      className="flex-1 h-11 px-3.5 bg-transparent text-sm font-semibold text-slate-900 placeholder:font-normal placeholder:text-slate-400 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowRegPass((v) => !v)}
                      className="w-11 h-11 flex items-center justify-center text-slate-400 hover:text-slate-600 cursor-pointer"
                      aria-label={showRegPass ? 'Hide password' : 'Show password'}
                    >
                      {showRegPass ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>

                {/* Confirm Password */}
                <div>
                  <label className="flex items-center gap-1.5 text-xs font-bold text-slate-700 mb-1.5">
                    <Lock className="w-3.5 h-3.5 text-red-500" />
                    <span>{t(language, 'confirmPassword')}</span>
                  </label>
                  <div className="flex items-center rounded-xl bg-[#F5F6FA] border border-slate-200 focus-within:border-red-400 focus-within:ring-2 focus-within:ring-red-100 overflow-hidden transition">
                    <input
                      type={showRegConfirm ? 'text' : 'password'}
                      autoComplete="new-password"
                      placeholder="Re-enter password"
                      value={regConfirm}
                      onChange={(e) => setRegConfirm(e.target.value)}
                      className="flex-1 h-11 px-3.5 bg-transparent text-sm font-semibold text-slate-900 placeholder:font-normal placeholder:text-slate-400 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowRegConfirm((v) => !v)}
                      className="w-11 h-11 flex items-center justify-center text-slate-400 hover:text-slate-600 cursor-pointer"
                      aria-label={
                        showRegConfirm ? 'Hide confirm password' : 'Show confirm password'
                      }
                    >
                      {showRegConfirm ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>

                {/* Invite Code (Optional) */}
                <div>
                  <label className="flex items-center gap-1.5 text-xs font-bold text-slate-700 mb-1.5">
                    <Gift className="w-3.5 h-3.5 text-red-500" />
                    <span>{t(language, 'inviteCode')}</span>
                  </label>
                  <input
                    type="text"
                    placeholder="Enter referral code if you have one"
                    value={regInvite}
                    onChange={(e) => setRegInvite(e.target.value.toUpperCase())}
                    className="w-full h-11 px-3.5 rounded-xl bg-[#F5F6FA] border border-slate-200 font-mono-num text-sm font-semibold text-slate-900 placeholder:font-sans placeholder:font-normal placeholder:text-slate-400 focus:outline-none focus:border-red-400 focus:ring-2 focus:ring-red-100 transition"
                  />
                </div>

                {/* Privacy Agreement */}
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={agreePrivacy}
                  onClick={() => setAgreePrivacy((v) => !v)}
                  className="flex items-center gap-2.5 text-xs font-medium text-slate-600 cursor-pointer pt-1 text-left"
                >
                  <span
                    className={`w-5 h-5 rounded-full shrink-0 flex items-center justify-center border transition ${
                      agreePrivacy
                        ? 'bg-red-500 border-red-500 text-white'
                        : 'border-slate-300 bg-white'
                    }`}
                  >
                    {agreePrivacy && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                  </span>
                  <span>
                    {t(language, 'privacyAgree')}{' '}
                    <span className="text-red-600 font-bold">
                      《{t(language, 'privacyPolicy')}》
                    </span>
                  </span>
                </button>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full h-12 rounded-full bg-gradient-to-r from-[#F95959] to-[#E52B2B] hover:brightness-105 active:scale-[0.98] disabled:opacity-60 text-white font-extrabold text-base shadow-[0_6px_16px_rgba(229,43,43,0.32)] transition cursor-pointer mt-2"
                >
                  {submitting ? 'Creating account...' : t(language, 'register')}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setTab('login');
                    setError(null);
                  }}
                  className="w-full text-center text-xs font-bold text-slate-500 hover:text-red-600 pt-1 cursor-pointer"
                >
                  Already have an account? <span className="text-red-600">Log in</span>
                </button>
              </form>
            )}
          </div>

          {/* Compact 18+ & Responsible Gaming / Terms Notice */}
          <div className="mt-4 bg-white/80 border border-slate-200/80 rounded-2xl px-3.5 py-3 flex items-start gap-2.5">
            <span className="shrink-0 w-7 h-7 rounded-full bg-red-600 text-white font-mono-num text-[11px] font-black flex items-center justify-center">
              18+
            </span>
            <p className="text-[11px] text-slate-600 leading-relaxed">
              <span className="font-extrabold text-slate-800">
                18+ Only · Responsible Gaming:
              </span>{' '}
              By logging in or registering, you confirm you are at least 18 years old and
              agree to our Platform Terms & Privacy Policy. Please play responsibly.
            </p>
          </div>
        </div>
      </div>

      {/* Direct Admin Panel Access Modal */}
      {adminModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-[2px] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Admin Panel Access"
        >
          <div className="w-full max-w-sm rounded-2xl bg-white shadow-2xl overflow-hidden border border-slate-200">
            {/* Dark Obsidian + Gold Modal Header */}
            <div className="bg-gradient-to-r from-[#181A20] via-[#222632] to-[#181A20] px-5 py-4 text-white flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-9 h-9 rounded-xl bg-amber-400/15 border border-amber-400/35 flex items-center justify-center shrink-0">
                  <ShieldCheck className="w-5 h-5 text-amber-400" />
                </span>
                <div className="min-w-0">
                  <h2 className="text-sm font-black tracking-tight text-amber-300">
                    Admin Panel Access
                  </h2>
                  <p className="text-[11px] text-slate-300 truncate">
                    Direct administrator verification
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  if (!adminSubmitting) setAdminModalOpen(false);
                }}
                aria-label="Close Admin modal"
                className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white/80 cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleAdminSubmit} className="p-5 space-y-4">
              {isLockedOut && (
                <div className="flex items-center gap-2 text-xs font-bold text-amber-900 bg-amber-50 border border-amber-300 rounded-xl px-3 py-2.5">
                  <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>
                    Locked for{' '}
                    <span className="font-mono-num font-black text-red-600">
                      {lockSeconds}s
                    </span>
                    .
                  </span>
                </div>
              )}

              {adminError && !isLockedOut && (
                <div className="flex items-start gap-2 text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2.5">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{adminError}</span>
                </div>
              )}

              <div>
                <label className="flex items-center gap-1.5 text-xs font-bold text-slate-700 mb-1.5">
                  <Phone className="w-3.5 h-3.5 text-amber-600" />
                  <span>Admin Mobile Number</span>
                </label>
                <div className="flex items-center rounded-xl bg-[#F5F6FA] border border-slate-200 focus-within:border-amber-500 focus-within:ring-2 focus-within:ring-amber-100 overflow-hidden transition">
                  <span className="px-3 h-11 flex items-center font-mono-num text-sm font-extrabold text-slate-700 border-r border-slate-200 bg-slate-100/70">
                    +91
                  </span>
                  <input
                    type="tel"
                    inputMode="numeric"
                    autoComplete="username"
                    placeholder="Enter 10-digit Admin mobile"
                    value={adminMobile}
                    onChange={(e) => setAdminMobile(sanitizeMobile(e.target.value))}
                    className="flex-1 h-11 px-3 bg-transparent font-mono-num text-sm font-semibold text-slate-900 placeholder:font-sans placeholder:font-normal placeholder:text-slate-400 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="flex items-center gap-1.5 text-xs font-bold text-slate-700 mb-1.5">
                  <Lock className="w-3.5 h-3.5 text-amber-600" />
                  <span>Admin Password</span>
                </label>
                <div className="flex items-center rounded-xl bg-[#F5F6FA] border border-slate-200 focus-within:border-amber-500 focus-within:ring-2 focus-within:ring-amber-100 overflow-hidden transition">
                  <input
                    type={showAdminPass ? 'text' : 'password'}
                    autoComplete="current-password"
                    placeholder="Enter Admin password"
                    value={adminPassword}
                    onChange={(e) => setAdminPassword(e.target.value)}
                    className="flex-1 h-11 px-3 bg-transparent text-sm font-semibold text-slate-900 placeholder:font-normal placeholder:text-slate-400 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowAdminPass((v) => !v)}
                    aria-label={showAdminPass ? 'Hide password' : 'Show password'}
                    className="w-10 h-11 flex items-center justify-center text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    {showAdminPass ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-2.5 pt-1">
                <button
                  type="button"
                  disabled={adminSubmitting}
                  onClick={() => setAdminModalOpen(false)}
                  className="h-11 px-4 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 text-xs font-bold transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={adminSubmitting || isLockedOut}
                  className="flex-1 h-11 rounded-xl bg-gradient-to-r from-[#181A20] to-[#2C3140] hover:brightness-110 active:scale-[0.98] disabled:opacity-55 disabled:cursor-not-allowed text-amber-300 font-extrabold text-xs shadow-md flex items-center justify-center gap-1.5 transition cursor-pointer"
                >
                  <Crown className="w-4 h-4 text-amber-400" />
                  <span>
                    {adminSubmitting ? 'Verifying...' : 'Open Admin Panel'}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Floating Support Team Button for Logged-Out Users */}
      <div className="fixed bottom-5 left-1/2 -translate-x-1/2 w-full max-w-md z-40 pointer-events-none">
        <button
          type="button"
          onClick={handleOpenSupportClick}
          aria-label="Open Support Team"
          className="pointer-events-auto absolute bottom-0 right-4 flex items-center gap-1.5 pl-3 pr-3.5 py-2 rounded-full bg-gradient-to-r from-[#DF2626] to-[#F95959] text-white shadow-[0_6px_18px_rgba(229,43,43,0.42)] border-2 border-white hover:brightness-105 active:scale-95 transition cursor-pointer"
        >
          <Headphones className="w-4 h-4 shrink-0" />
          <span className="text-[11px] font-extrabold tracking-tight leading-none">
            Support
          </span>
        </button>
      </div>

      {/* Logged-Out Customer Support Modal */}
      {supportModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`${brandName} Support Team`}
          onClick={() => {
            if (!guestSupportSending) onCloseSupport();
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-[#F5F6FA] rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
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
                  onClick={() => {
                    if (!guestSupportSending) onCloseSupport();
                  }}
                  aria-label="Close Support Modal"
                  className="w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center transition cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Direct 1-Tap Contact Buttons (WhatsApp & Telegram) */}
            {(guestWhatsappUrl || guestTelegramUrl) && (
              <div className="px-4 pt-3.5 pb-3 bg-white border-b border-slate-100 shrink-0">
                <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400 mb-2">
                  Instant Direct Contact
                </div>
                <div
                  className={`grid gap-2 ${
                    guestWhatsappUrl && guestTelegramUrl ? 'grid-cols-2' : 'grid-cols-1'
                  }`}
                >
                  {guestWhatsappUrl && (
                    <a
                      href={guestWhatsappUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="h-10 px-3 rounded-xl bg-gradient-to-r from-[#17B15E] to-[#129A50] hover:brightness-105 active:scale-[0.98] text-white text-xs font-extrabold flex items-center justify-center gap-1.5 shadow-xs transition"
                    >
                      <MessageCircle className="w-4 h-4 shrink-0" />
                      <span className="truncate">Chat on WhatsApp</span>
                      <ExternalLink className="w-3 h-3 opacity-80 shrink-0" />
                    </a>
                  )}
                  {guestTelegramUrl && (
                    <a
                      href={guestTelegramUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="h-10 px-3 rounded-xl bg-gradient-to-r from-[#229ED9] to-[#1A84B8] hover:brightness-105 active:scale-[0.98] text-white text-xs font-extrabold flex items-center justify-center gap-1.5 shadow-xs transition"
                    >
                      <Send className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">Join Telegram</span>
                      <ExternalLink className="w-3 h-3 opacity-80 shrink-0" />
                    </a>
                  )}
                </div>
              </div>
            )}

            {/* Login / Account Help Form */}
            <form
              onSubmit={handleGuestSupportSubmit}
              className="p-4 space-y-3.5 overflow-y-auto"
            >
              <div>
                <h3 className="text-xs font-extrabold text-slate-900">
                  Login / Account Help
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5 leading-relaxed">
                  Having trouble signing in or creating an account? Send your mobile
                  number and issue directly to our Support Team.
                </p>
              </div>

              {/* Quick-Issue Chips */}
              <div className="flex flex-wrap gap-1.5">
                {LOGIN_HELP_CHIPS.map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    disabled={guestSupportSending}
                    onClick={() => handleGuestHelpChip(chip)}
                    className="px-2.5 py-1.5 rounded-xl bg-white hover:bg-red-50 hover:text-[#E52B2B] border border-slate-200 text-[11px] font-bold text-slate-700 transition cursor-pointer active:scale-95 disabled:opacity-50"
                  >
                    {chip}
                  </button>
                ))}
              </div>

              {guestSupportSent && (
                <div className="flex items-start gap-2 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span>
                    Message sent to Support Team! Our team will review your request and
                    assist you shortly.
                  </span>
                </div>
              )}

              {guestSupportError && (
                <div className="flex items-start gap-2 text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2.5">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{guestSupportError}</span>
                </div>
              )}

              {/* 10-Digit Mobile Number */}
              <div>
                <label className="flex items-center gap-1.5 text-xs font-bold text-slate-700 mb-1.5">
                  <Phone className="w-3.5 h-3.5 text-red-500" />
                  <span>10-Digit Mobile Number</span>
                </label>
                <div className="flex items-center rounded-xl bg-white border border-slate-200 focus-within:border-red-400 focus-within:ring-2 focus-within:ring-red-100 overflow-hidden transition">
                  <span className="px-3 h-11 flex items-center font-mono-num text-sm font-extrabold text-slate-700 border-r border-slate-200 bg-slate-100/70">
                    +91
                  </span>
                  <input
                    type="tel"
                    inputMode="numeric"
                    placeholder="Enter your 10-digit mobile number"
                    value={guestSupportMobile}
                    onChange={(e) => {
                      setGuestSupportMobile(sanitizeMobile(e.target.value));
                      setGuestSupportError(null);
                    }}
                    className="flex-1 h-11 px-3 bg-transparent font-mono-num text-sm font-semibold text-slate-900 placeholder:font-sans placeholder:font-normal placeholder:text-slate-400 focus:outline-none"
                  />
                </div>
              </div>

              {/* Problem Description */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Problem Description
                </label>
                <textarea
                  rows={3}
                  maxLength={500}
                  placeholder="Describe your login or registration problem..."
                  value={guestSupportText}
                  onChange={(e) => {
                    setGuestSupportText(e.target.value);
                    setGuestSupportError(null);
                  }}
                  className="w-full px-3 py-2.5 rounded-xl bg-white border border-slate-200 text-xs font-semibold text-slate-900 placeholder:font-normal placeholder:text-slate-400 focus:outline-none focus:border-red-400 focus:ring-2 focus:ring-red-100 resize-none transition"
                />
              </div>

              <button
                type="submit"
                disabled={
                  guestSupportSending ||
                  guestSupportMobile.length !== 10 ||
                  !guestSupportText.trim()
                }
                className="w-full h-11 rounded-xl bg-gradient-to-r from-[#F95959] to-[#E52B2B] hover:brightness-105 active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed text-white font-extrabold text-xs shadow-[0_6px_16px_rgba(229,43,43,0.28)] flex items-center justify-center gap-1.5 transition cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{guestSupportSending ? 'Sending...' : 'Send Message'}</span>
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

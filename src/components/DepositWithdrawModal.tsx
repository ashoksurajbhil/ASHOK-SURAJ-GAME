import React, { useState, useEffect, useRef } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import QRCode from 'qrcode';
import {
  X,
  ArrowDownToLine,
  ArrowUpFromLine,
  AlertCircle,
  Check,
  Copy,
  Clock,
  Landmark,
  Smartphone,
  QrCode,
} from 'lucide-react';
import { BankAccountDetails, SiteConfig } from '../types/game';
import {
  formatINR,
  MIN_DEPOSIT_AMOUNT,
  MIN_WITHDRAW_AMOUNT,
} from '../utils/gameLogic';

export interface PaymentSubmitPayload {
  type: 'deposit' | 'withdraw';
  amount: number;
  reference: string;
  method: 'upi' | 'bank';
  bankAccount?: BankAccountDetails;
  upiId?: string;
}

interface DepositWithdrawModalProps {
  mode: 'deposit' | 'withdraw' | null;
  balance: number;
  siteConfig: SiteConfig;
  savedBankAccount?: BankAccountDetails;
  savedUpiId?: string;
  onClose: () => void;
  onSubmitRequest: (
    payload: PaymentSubmitPayload
  ) => Promise<boolean | { ok: boolean; error?: string }>;
  onCopy: (text: string, label: string) => void;
}

const DEPOSIT_PRESETS = [100, 300, 500, 1000, 2000, 5000];
const WITHDRAW_PRESETS = [110, 300, 500, 1000, 2000, 5000];

export const DepositWithdrawModal: React.FC<DepositWithdrawModalProps> = ({
  mode,
  balance,
  siteConfig,
  savedBankAccount,
  savedUpiId,
  onClose,
  onSubmitRequest,
  onCopy,
}) => {
  const [amountStr, setAmountStr] = useState('500');
  const [utr, setUtr] = useState('');
  const [withdrawMethod, setWithdrawMethod] = useState<'upi' | 'bank'>('upi');
  const [upiId, setUpiId] = useState('');
  const [holderName, setHolderName] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [ifsc, setIfsc] = useState('');
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [customQrFailed, setCustomQrFailed] = useState(false);
  const [upiCopied, setUpiCopied] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const submitLockRef = useRef(false);

  const isDeposit = mode === 'deposit';
  const adminUpi = (siteConfig.upiId || 'ashoksurajgame.pay@okaxis').trim();
  const adminUpiName = (
    siteConfig.upiName ||
    siteConfig.siteName ||
    'ASHOK SURAJ GAME'
  ).trim();

  // Only allow safe http(s) or relative image URLs for Admin custom QR
  const rawQrUrl = (siteConfig.upiQrUrl ?? '').trim();
  const customQrUrl = (() => {
    if (!rawQrUrl) return '';
    if (rawQrUrl.startsWith('/') && !rawQrUrl.startsWith('//')) return rawQrUrl;
    try {
      const parsed = new URL(rawQrUrl);
      return parsed.protocol === 'https:' || parsed.protocol === 'http:'
        ? parsed.toString()
        : '';
    } catch {
      return '';
    }
  })();

  useEffect(() => {
    setCustomQrFailed(false);
  }, [customQrUrl]);

  useEffect(() => {
    if (mode) {
      setAmountStr(mode === 'deposit' ? '500' : '300');
      setUtr('');
      setUpiId(savedUpiId ?? '');
      setHolderName(savedBankAccount?.holderName ?? '');
      setAccountNumber(savedBankAccount?.accountNumber ?? '');
      setIfsc(savedBankAccount?.ifsc ?? '');
      setWithdrawMethod(savedBankAccount && !savedUpiId ? 'bank' : 'upi');
      setCustomQrFailed(false);
      setUpiCopied(false);
      setSubmitting(false);
      setSubmitError(null);
      submitLockRef.current = false;
    }
  }, [mode, savedBankAccount, savedUpiId]);

  const parsedRaw = Number(amountStr);
  const numericAmount =
    Number.isFinite(parsedRaw) && parsedRaw > 0
      ? Math.round((parsedRaw + Number.EPSILON) * 100) / 100
      : 0;
  const safeBalance = Number.isFinite(balance) ? Math.max(0, balance) : 0;

  // Generate crisp scannable UPI QR code directly from Admin UPI ID & selected deposit amount
  useEffect(() => {
    if (!isDeposit || !mode) return;
    let cancelled = false;
    const qrAmt = numericAmount >= MIN_DEPOSIT_AMOUNT ? numericAmount : MIN_DEPOSIT_AMOUNT;
    const upiUri = `upi://pay?pa=${encodeURIComponent(adminUpi)}&pn=${encodeURIComponent(
      adminUpiName
    )}&am=${qrAmt}&cu=INR`;

    QRCode.toDataURL(upiUri, {
      width: 280,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: { dark: '#111827', light: '#FFFFFF' },
    })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl('');
      });

    return () => {
      cancelled = true;
    };
  }, [isDeposit, mode, adminUpi, adminUpiName, numericAmount]);

  const cleanUtr = utr.replace(/\D/g, '').slice(0, 12);
  const cleanUpi = upiId.trim();
  const cleanHolder = holderName.trim();
  const cleanAcc = accountNumber.replace(/\D/g, '').slice(0, 18);
  const cleanIfsc = ifsc.trim().toUpperCase().slice(0, 11);

  const minAmount = isDeposit ? MIN_DEPOSIT_AMOUNT : MIN_WITHDRAW_AMOUNT;
  const depositValid = cleanUtr.length === 12;
  const withdrawUpiValid = cleanUpi.length >= 5 && cleanUpi.includes('@');
  const withdrawBankValid =
    cleanHolder.length >= 2 &&
    cleanAcc.length >= 9 &&
    /^[A-Z]{4}0[A-Z0-9]{6}$/.test(cleanIfsc);

  const detailsValid = isDeposit
    ? depositValid
    : withdrawMethod === 'upi'
    ? withdrawUpiValid
    : withdrawBankValid;

  const invalid =
    submitting ||
    numericAmount < minAmount ||
    numericAmount > 500000 ||
    (!isDeposit && numericAmount > safeBalance) ||
    !detailsValid;

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mode || invalid || submitLockRef.current) return;

    const payload: PaymentSubmitPayload = isDeposit
      ? {
          type: 'deposit',
          amount: numericAmount,
          reference: cleanUtr,
          method: 'upi',
        }
      : withdrawMethod === 'upi'
      ? {
          type: 'withdraw',
          amount: numericAmount,
          reference: `UPI: ${cleanUpi}`,
          method: 'upi',
          upiId: cleanUpi,
        }
      : {
          type: 'withdraw',
          amount: numericAmount,
          reference: `Bank: ${cleanHolder} | A/C ${cleanAcc} | IFSC ${cleanIfsc}`,
          method: 'bank',
          bankAccount: {
            holderName: cleanHolder,
            accountNumber: cleanAcc,
            ifsc: cleanIfsc,
          },
        };

    submitLockRef.current = true;
    setSubmitting(true);
    setSubmitError(null);
    try {
      const result = await onSubmitRequest(payload);
      const ok = typeof result === 'boolean' ? result : result.ok;
      if (ok) {
        onClose();
      } else if (typeof result === 'object' && result.error) {
        setSubmitError(result.error);
      }
    } finally {
      submitLockRef.current = false;
      setSubmitting(false);
    }
  };

  const presets = isDeposit ? DEPOSIT_PRESETS : WITHDRAW_PRESETS;
  const showCustomQr = Boolean(customQrUrl) && !customQrFailed;

  return (
    <AnimatePresence>
      {mode && (
        <div className="fixed inset-0 z-50 flex items-end justify-center">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => {
              if (!submitting) onClose();
            }}
            className="fixed inset-0 bg-black/55 backdrop-blur-[2px]"
          />

          <motion.div
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%' }}
            transition={{ type: 'spring', damping: 28, stiffness: 320 }}
            className="relative z-10 w-full max-w-md max-h-[90vh] flex flex-col bg-white rounded-t-3xl overflow-hidden shadow-2xl"
          >
            {/* Header */}
            <div
              className={`px-5 py-4 text-white flex items-center justify-between shrink-0 ${
                isDeposit
                  ? 'bg-gradient-to-r from-[#17B15E] to-[#23C96E]'
                  : 'bg-gradient-to-r from-[#F95959] to-[#FA7B3F]'
              }`}
            >
              <div className="flex items-center gap-2 font-extrabold text-base">
                {isDeposit ? (
                  <ArrowDownToLine className="w-5 h-5" />
                ) : (
                  <ArrowUpFromLine className="w-5 h-5" />
                )}
                <span>
                  {isDeposit ? 'Deposit via UPI / QR' : 'Withdraw Funds'}
                </span>
              </div>
              <button
                type="button"
                disabled={submitting}
                onClick={onClose}
                className="w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer disabled:opacity-50"
                aria-label="Close modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={handleConfirm}
              className="p-5 space-y-3.5 overflow-y-auto"
            >
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>Wallet Balance</span>
                <span className="font-mono-num font-bold text-slate-900">
                  {formatINR(safeBalance)}
                </span>
              </div>

              {/* Admin UPI ID & Scannable QR Code for Deposits */}
              {isDeposit && (
                <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-3.5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-[10px] font-bold text-emerald-700 flex items-center gap-1">
                        <QrCode className="w-3 h-3" />
                        <span>Pay to Official UPI ID ({adminUpiName})</span>
                      </div>
                      <div className="font-mono-num text-xs font-extrabold text-emerald-950 truncate mt-0.5">
                        {adminUpi}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        onCopy(adminUpi, 'UPI ID');
                        setUpiCopied(true);
                        window.setTimeout(() => setUpiCopied(false), 1800);
                      }}
                      className="shrink-0 h-8 px-2.5 rounded-lg bg-white border border-emerald-200 text-emerald-700 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer active:scale-95"
                    >
                      {upiCopied ? (
                        <>
                          <Check className="w-3 h-3 text-emerald-600" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3" />
                          <span>Copy UPI ID</span>
                        </>
                      )}
                    </button>
                  </div>

                  {/* Live Scannable UPI QR with automatic fallback */}
                  <div className="flex flex-col items-center bg-white rounded-xl p-2.5 border border-emerald-100">
                    {showCustomQr ? (
                      <img
                        src={customQrUrl}
                        alt="Admin Deposit QR"
                        onError={() => setCustomQrFailed(true)}
                        onLoad={(e) => {
                          if (e.currentTarget.naturalWidth === 0) {
                            setCustomQrFailed(true);
                          }
                        }}
                        className="w-40 h-40 object-contain rounded-lg"
                      />
                    ) : qrDataUrl ? (
                      <img
                        src={qrDataUrl}
                        alt="UPI Payment QR Code"
                        className="w-40 h-40 object-contain rounded-lg"
                      />
                    ) : (
                      <div className="w-40 h-40 rounded-lg bg-slate-100 flex items-center justify-center text-[11px] text-slate-400">
                        Generating QR...
                      </div>
                    )}
                    <div className="text-[10px] font-semibold text-slate-500 mt-1.5 text-center">
                      Scan with PhonePe, GPay, Paytm or BHIM · Enter 12-digit UTR below
                    </div>
                  </div>
                </div>
              )}

              {/* Withdraw Method Toggle: UPI vs Bank Account */}
              {!isDeposit && (
                <div className="grid grid-cols-2 gap-2 p-1 bg-[#F5F6FA] rounded-xl border border-slate-200">
                  <button
                    type="button"
                    onClick={() => setWithdrawMethod('upi')}
                    className={`h-9 rounded-lg text-xs font-extrabold inline-flex items-center justify-center gap-1.5 transition cursor-pointer ${
                      withdrawMethod === 'upi'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-500'
                    }`}
                  >
                    <Smartphone className="w-3.5 h-3.5 text-red-500" />
                    <span>UPI ID</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setWithdrawMethod('bank')}
                    className={`h-9 rounded-lg text-xs font-extrabold inline-flex items-center justify-center gap-1.5 transition cursor-pointer ${
                      withdrawMethod === 'bank'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-500'
                    }`}
                  >
                    <Landmark className="w-3.5 h-3.5 text-red-500" />
                    <span>Bank Account</span>
                  </button>
                </div>
              )}

              {/* Preset Amounts Grid */}
              <div className="grid grid-cols-3 gap-2">
                {presets.map((amt) => {
                  const selected = numericAmount === amt;
                  return (
                    <button
                      key={amt}
                      type="button"
                      onClick={() => setAmountStr(String(amt))}
                      className={`h-9 rounded-xl font-mono-num text-xs font-extrabold border transition cursor-pointer ${
                        selected
                          ? isDeposit
                            ? 'bg-[#17B15E] text-white border-[#17B15E]'
                            : 'bg-[#F95959] text-white border-[#F95959]'
                          : 'bg-[#F5F6FA] text-slate-700 border-slate-200 hover:bg-slate-200/60'
                      }`}
                    >
                      ₹{amt.toLocaleString('en-IN')}
                    </button>
                  );
                })}
              </div>

              {/* Amount Input */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-bold text-slate-700">
                    Amount (Min ₹{minAmount})
                  </label>
                  {!isDeposit && safeBalance >= MIN_WITHDRAW_AMOUNT && (
                    <button
                      type="button"
                      onClick={() => setAmountStr(String(Math.floor(safeBalance)))}
                      className="text-[11px] font-extrabold text-red-600 hover:underline cursor-pointer"
                    >
                      Withdraw All
                    </button>
                  )}
                </div>
                <div className="relative">
                  <span className="absolute left-3.5 top-1/2 -translate-y-1/2 font-mono-num font-bold text-slate-500">
                    ₹
                  </span>
                  <input
                    type="number"
                    min={minAmount}
                    max={isDeposit ? 500000 : safeBalance}
                    value={amountStr}
                    onChange={(e) => setAmountStr(e.target.value)}
                    className="w-full h-11 pl-8 pr-4 rounded-xl bg-[#F5F6FA] border border-slate-200 font-mono-num text-sm font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-red-400"
                  />
                </div>
              </div>

              {/* Deposit: 12-Digit UTR Input */}
              {isDeposit && (
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-bold text-slate-700">
                      12-Digit UTR / Reference Number
                    </label>
                    <span
                      className={`font-mono-num text-[11px] font-extrabold ${
                        cleanUtr.length === 12 ? 'text-emerald-600' : 'text-slate-400'
                      }`}
                    >
                      {cleanUtr.length} / 12
                    </span>
                  </div>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={12}
                    required
                    placeholder="Enter 12-digit UTR e.g. 432198765432"
                    value={cleanUtr}
                    onChange={(e) => {
                      setSubmitError(null);
                      setUtr(e.target.value.replace(/\D/g, '').slice(0, 12));
                    }}
                    className="w-full h-11 px-3.5 rounded-xl bg-[#F5F6FA] border border-slate-200 font-mono-num text-sm font-bold tracking-wider text-slate-900 placeholder:font-sans placeholder:font-normal placeholder:tracking-normal placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-400"
                  />
                </div>
              )}

              {/* Withdraw: UPI ID Fields */}
              {!isDeposit && withdrawMethod === 'upi' && (
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Your UPI ID
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. playername@okhdfcbank"
                    value={upiId}
                    onChange={(e) => setUpiId(e.target.value)}
                    className="w-full h-11 px-3.5 rounded-xl bg-[#F5F6FA] border border-slate-200 font-mono-num text-sm font-semibold text-slate-900 placeholder:font-sans placeholder:font-normal placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-red-400"
                  />
                </div>
              )}

              {/* Withdraw: Bank Account Fields */}
              {!isDeposit && withdrawMethod === 'bank' && (
                <div className="space-y-2.5 bg-[#F8F9FC] p-3 rounded-xl border border-slate-200/80">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      Account Holder Name
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="Full name as on bank passbook"
                      value={holderName}
                      onChange={(e) => setHolderName(e.target.value)}
                      className="w-full h-10 px-3 rounded-lg bg-white border border-slate-200 text-xs font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-red-400"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      Bank Account Number
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={18}
                      required
                      placeholder="9 to 18 digit account number"
                      value={cleanAcc}
                      onChange={(e) =>
                        setAccountNumber(e.target.value.replace(/\D/g, '').slice(0, 18))
                      }
                      className="w-full h-10 px-3 rounded-lg bg-white border border-slate-200 font-mono-num text-xs font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-red-400"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      IFSC Code (11 characters)
                    </label>
                    <input
                      type="text"
                      maxLength={11}
                      required
                      placeholder="e.g. SBIN0001234"
                      value={cleanIfsc}
                      onChange={(e) =>
                        setIfsc(
                          e.target.value
                            .toUpperCase()
                            .replace(/[^A-Z0-9]/g, '')
                            .slice(0, 11)
                        )
                      }
                      className="w-full h-10 px-3 rounded-lg bg-white border border-slate-200 font-mono-num text-xs font-bold uppercase text-slate-900 focus:outline-none focus:ring-2 focus:ring-red-400"
                    />
                  </div>
                </div>
              )}

              {/* Status Info Notice */}
              <div className="flex items-start gap-2 text-[11px] text-slate-500 bg-[#F8F9FC] border border-slate-100 rounded-xl px-3 py-2">
                <Clock className="w-3.5 h-3.5 text-amber-500 shrink-0 mt-0.5" />
                <span>
                  {isDeposit
                    ? 'Request is saved as Pending. Your wallet is credited immediately once Admin verifies your UTR.'
                    : 'Amount is held immediately from your wallet. If rejected by Admin, it is automatically refunded.'}
                </span>
              </div>

              {!isDeposit && numericAmount > safeBalance && (
                <div className="flex items-center gap-2 text-xs font-semibold text-red-600 bg-red-50 border border-red-200 rounded-xl px-3 py-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>Withdraw amount exceeds your wallet balance.</span>
                </div>
              )}

              {numericAmount > 0 && numericAmount < minAmount && (
                <div className="flex items-center gap-2 text-xs font-semibold text-amber-700 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>
                    Minimum {isDeposit ? 'deposit' : 'withdrawal'} amount is ₹{minAmount}.
                  </span>
                </div>
              )}

              {submitError && (
                <div className="flex items-start gap-2 text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
                  <span>{submitError}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={invalid}
                className={`w-full h-12 rounded-full text-white font-extrabold text-sm shadow-md transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                  isDeposit
                    ? 'bg-gradient-to-r from-[#17B15E] to-[#23C96E]'
                    : 'bg-gradient-to-r from-[#F95959] to-[#FA7B3F]'
                }`}
              >
                {submitting
                  ? 'Submitting to Firestore...'
                  : isDeposit
                  ? `Submit Deposit ${formatINR(numericAmount)}`
                  : `Submit Withdraw ${formatINR(numericAmount)}`}
              </button>
            </form>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};

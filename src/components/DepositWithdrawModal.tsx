import React, { useState, useEffect } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  X,
  ArrowDownToLine,
  ArrowUpFromLine,
  AlertCircle,
  Copy,
  Clock,
} from 'lucide-react';
import { formatINR } from '../utils/gameLogic';

interface DepositWithdrawModalProps {
  mode: 'deposit' | 'withdraw' | null;
  balance: number;
  onClose: () => void;
  onSubmitRequest: (
    type: 'deposit' | 'withdraw',
    amount: number,
    reference: string
  ) => Promise<void> | void;
  onCopy: (text: string, label: string) => void;
}

const PRESETS = [100, 500, 1000, 2000, 5000, 10000];
const PLATFORM_UPI = 'ashoksurajgame.pay@okaxis';

export const DepositWithdrawModal: React.FC<DepositWithdrawModalProps> = ({
  mode,
  balance,
  onClose,
  onSubmitRequest,
  onCopy,
}) => {
  const [amountStr, setAmountStr] = useState('1000');
  const [reference, setReference] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (mode) {
      setAmountStr(mode === 'deposit' ? '1000' : '500');
      setReference('');
      setSubmitting(false);
    }
  }, [mode]);

  const parsedRaw = Number(amountStr);
  const numericAmount =
    Number.isFinite(parsedRaw) && parsedRaw > 0
      ? Math.round((parsedRaw + Number.EPSILON) * 100) / 100
      : 0;
  const safeBalance = Number.isFinite(balance) ? Math.max(0, balance) : 0;
  const isDeposit = mode === 'deposit';
  const trimmedRef = reference.trim();
  const invalid =
    submitting ||
    numericAmount < 100 ||
    numericAmount > 500000 ||
    (!isDeposit && numericAmount > safeBalance) ||
    trimmedRef.length < 4;

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mode || invalid) return;
    setSubmitting(true);
    try {
      await onSubmitRequest(mode, numericAmount, trimmedRef);
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AnimatePresence>
      {mode && (
        <div className="fixed inset-0 z-50 flex items-end justify-center">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/55 backdrop-blur-[2px]"
          />

          <motion.div
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%' }}
            transition={{ type: 'spring', damping: 28, stiffness: 320 }}
            className="relative z-10 w-full max-w-md bg-white rounded-t-3xl overflow-hidden shadow-2xl"
          >
            {/* Header */}
            <div
              className={`px-5 py-4 text-white flex items-center justify-between ${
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
                  {isDeposit ? 'Deposit Request (UPI)' : 'Withdraw Request (UPI)'}
                </span>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer"
                aria-label="Close modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleConfirm} className="p-5 space-y-3.5">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>Wallet Balance</span>
                <span className="font-mono-num font-bold text-slate-900">
                  {formatINR(safeBalance)}
                </span>
              </div>

              {/* Platform UPI Box for Deposits */}
              {isDeposit && (
                <div className="bg-emerald-50 border border-emerald-200 rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[10px] font-bold text-emerald-700">
                      Pay to Official Demo UPI ID
                    </div>
                    <div className="font-mono-num text-xs font-extrabold text-emerald-950 truncate">
                      {PLATFORM_UPI}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onCopy(PLATFORM_UPI, 'UPI ID')}
                    className="shrink-0 h-8 px-2.5 rounded-lg bg-white border border-emerald-200 text-emerald-700 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer active:scale-95"
                  >
                    <Copy className="w-3 h-3" />
                    <span>Copy</span>
                  </button>
                </div>
              )}

              {/* Preset Amounts Grid */}
              <div className="grid grid-cols-3 gap-2">
                {PRESETS.map((amt) => {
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
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Amount (Min ₹100)
                </label>
                <div className="relative">
                  <span className="absolute left-3.5 top-1/2 -translate-y-1/2 font-mono-num font-bold text-slate-500">
                    ₹
                  </span>
                  <input
                    type="number"
                    min={100}
                    max={isDeposit ? 500000 : safeBalance}
                    value={amountStr}
                    onChange={(e) => setAmountStr(e.target.value)}
                    className="w-full h-11 pl-8 pr-4 rounded-xl bg-[#F5F6FA] border border-slate-200 font-mono-num text-sm font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-red-400"
                  />
                </div>
              </div>

              {/* UTR / UPI Reference Input */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  {isDeposit ? '12-Digit UTR / Transaction ID' : 'Your UPI ID'}
                </label>
                <input
                  type="text"
                  required
                  placeholder={
                    isDeposit ? 'e.g. 432198765432' : 'e.g. player@okhdfcbank'
                  }
                  value={reference}
                  onChange={(e) => setReference(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-xl bg-[#F5F6FA] border border-slate-200 font-mono-num text-sm font-semibold text-slate-900 placeholder:font-sans placeholder:font-normal placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-red-400"
                />
              </div>

              {/* Status Info Notice */}
              <div className="flex items-start gap-2 text-[11px] text-slate-500 bg-[#F8F9FC] border border-slate-100 rounded-xl px-3 py-2">
                <Clock className="w-3.5 h-3.5 text-amber-500 shrink-0 mt-0.5" />
                <span>
                  {isDeposit
                    ? 'Request will be submitted as Pending. Wallet is credited once approved by Admin.'
                    : 'Withdrawal amount is held immediately. If rejected by Admin, it is automatically refunded.'}
                </span>
              </div>

              {!isDeposit && numericAmount > safeBalance && (
                <div className="flex items-center gap-2 text-xs font-semibold text-red-600 bg-red-50 border border-red-200 rounded-xl px-3 py-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>Withdraw amount exceeds your wallet balance.</span>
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
                {isDeposit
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

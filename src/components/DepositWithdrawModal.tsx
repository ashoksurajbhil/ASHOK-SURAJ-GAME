import React, { useState, useEffect } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { X, ArrowDownToLine, ArrowUpFromLine, AlertCircle } from 'lucide-react';
import { formatINR } from '../utils/gameLogic';

interface DepositWithdrawModalProps {
  mode: 'deposit' | 'withdraw' | null;
  balance: number;
  onClose: () => void;
  onSubmit: (type: 'deposit' | 'withdraw', amount: number) => void;
}

const PRESETS = [500, 1000, 2000, 5000, 10000, 25000];

export const DepositWithdrawModal: React.FC<DepositWithdrawModalProps> = ({
  mode,
  balance,
  onClose,
  onSubmit,
}) => {
  const [amountStr, setAmountStr] = useState('1000');

  useEffect(() => {
    if (mode) {
      setAmountStr(mode === 'deposit' ? '1000' : '500');
    }
  }, [mode]);

  const numericAmount = Number(amountStr) || 0;
  const isDeposit = mode === 'deposit';
  const invalid =
    numericAmount < 100 || (!isDeposit && numericAmount > balance);

  const handleConfirm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!mode || invalid) return;
    onSubmit(mode, numericAmount);
    onClose();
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
                  {isDeposit ? 'Virtual Deposit' : 'Virtual Withdraw'}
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

            <form onSubmit={handleConfirm} className="p-5 space-y-4">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>Current Demo Balance</span>
                <span className="font-mono-num font-bold text-slate-900">
                  {formatINR(balance)}
                </span>
              </div>

              {/* Preset Amounts Grid */}
              <div className="grid grid-cols-3 gap-2">
                {PRESETS.map((amt) => {
                  const selected = numericAmount === amt;
                  return (
                    <button
                      key={amt}
                      type="button"
                      onClick={() => setAmountStr(String(amt))}
                      className={`h-10 rounded-xl font-mono-num text-xs font-extrabold border transition cursor-pointer ${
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

              {/* Custom Input */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Amount (Min ₹100)
                </label>
                <div className="relative">
                  <span className="absolute left-3.5 top-1/2 -translate-y-1/2 font-mono-num font-bold text-slate-500">
                    ₹
                  </span>
                  <input
                    type="number"
                    min={100}
                    max={isDeposit ? 500000 : balance}
                    value={amountStr}
                    onChange={(e) => setAmountStr(e.target.value)}
                    className="w-full h-11 pl-8 pr-4 rounded-xl bg-[#F5F6FA] border border-slate-200 font-mono-num text-sm font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-red-400"
                  />
                </div>
              </div>

              {!isDeposit && numericAmount > balance && (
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
                  ? `Confirm Deposit ${formatINR(numericAmount)}`
                  : `Confirm Withdraw ${formatINR(numericAmount)}`}
              </button>
            </form>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};

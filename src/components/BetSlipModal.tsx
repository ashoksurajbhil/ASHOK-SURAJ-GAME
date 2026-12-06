import React, { useState, useEffect, useRef } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Minus, Plus, Check, AlertCircle } from 'lucide-react';
import { BetSelection, GameModeId, Language } from '../types/game';
import {
  formatINR,
  getEstimatedMultiplier,
  MODE_MAP,
  PLATFORM_FEE_RATE,
  roundCurrency,
} from '../utils/gameLogic';
import { t } from '../utils/i18n';

interface BetSlipModalProps {
  isOpen: boolean;
  selection: BetSelection | null;
  mode: GameModeId;
  period: string;
  balance: number;
  initialMultiplier: number;
  language: Language;
  onClose: () => void;
  onConfirmBet: (params: {
    selection: BetSelection;
    unitAmount: number;
    quantity: number;
    multiplier: number;
  }) => Promise<void> | void;
  isSubmitting?: boolean;
  timeLeft?: number;
  isBettingClosed?: boolean;
  onOpenRules: () => void;
}

const UNIT_CHIPS = [1, 10, 100, 1000];
const MULTIPLIERS = [1, 5, 10, 20, 50, 100];

function getSelectionTheme(selection: BetSelection | null) {
  if (!selection) {
    return {
      headerBg: 'from-[#F95959] to-[#D92626]',
      btnBg: 'bg-[#E52B2B] hover:bg-[#CC1F28]',
      activeChip: 'bg-[#E52B2B] text-white',
    };
  }
  if (selection.category === 'color') {
    if (selection.value === 'green') {
      return {
        headerBg: 'from-[#23C96E] to-[#139B50]',
        btnBg: 'bg-[#17B15E] hover:bg-[#129A50]',
        activeChip: 'bg-[#17B15E] text-white',
      };
    }
    if (selection.value === 'violet') {
      return {
        headerBg: 'from-[#AB5BFF] to-[#7E22CE]',
        btnBg: 'bg-[#9333EA] hover:bg-[#7E22CE]',
        activeChip: 'bg-[#9333EA] text-white',
      };
    }
    return {
      headerBg: 'from-[#FF5555] to-[#D92626]',
      btnBg: 'bg-[#EE3E3E] hover:bg-[#D92626]',
      activeChip: 'bg-[#EE3E3E] text-white',
    };
  }
  if (selection.category === 'size') {
    if (selection.value === 'big') {
      return {
        headerBg: 'from-[#FFA82E] to-[#F5820D]',
        btnBg: 'bg-[#F59E0B] hover:bg-[#D97706]',
        activeChip: 'bg-[#F59E0B] text-white',
      };
    }
    return {
      headerBg: 'from-[#5EA2FA] to-[#3B79F6]',
      btnBg: 'bg-[#3B79F6] hover:bg-[#2563EB]',
      activeChip: 'bg-[#3B79F6] text-white',
    };
  }
  const n = Number(selection.value);
  if (n === 0) {
    return {
      headerBg: 'from-[#EE3E3E] via-[#C026D3] to-[#7E22CE]',
      btnBg: 'bg-gradient-to-r from-[#EE3E3E] to-[#9333EA]',
      activeChip: 'bg-[#EE3E3E] text-white',
    };
  }
  if (n === 5) {
    return {
      headerBg: 'from-[#17B15E] via-[#4F46E5] to-[#7E22CE]',
      btnBg: 'bg-gradient-to-r from-[#17B15E] to-[#9333EA]',
      activeChip: 'bg-[#17B15E] text-white',
    };
  }
  if (n % 2 === 1) {
    return {
      headerBg: 'from-[#23C96E] to-[#139B50]',
      btnBg: 'bg-[#17B15E] hover:bg-[#129A50]',
      activeChip: 'bg-[#17B15E] text-white',
    };
  }
  return {
    headerBg: 'from-[#FF5555] to-[#D92626]',
    btnBg: 'bg-[#EE3E3E] hover:bg-[#D92626]',
    activeChip: 'bg-[#EE3E3E] text-white',
  };
}

export const BetSlipModal: React.FC<BetSlipModalProps> = ({
  isOpen,
  selection,
  mode,
  period,
  balance,
  initialMultiplier,
  language,
  onClose,
  onConfirmBet,
  isSubmitting = false,
  timeLeft,
  isBettingClosed = false,
  onOpenRules,
}) => {
  const [unitAmount, setUnitAmount] = useState<number>(10);
  const [quantity, setQuantity] = useState<number>(1);
  const [multiplier, setMultiplier] = useState<number>(initialMultiplier);
  const [agreed, setAgreed] = useState<boolean>(true);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const confirmLockRef = useRef<boolean>(false);

  useEffect(() => {
    if (isOpen) {
      setMultiplier(initialMultiplier);
      setQuantity(1);
      setAgreed(true);
      setSubmitting(false);
      confirmLockRef.current = false;
    }
  }, [isOpen, initialMultiplier, selection]);

  const safeBalance = Number.isFinite(balance) ? Math.max(0, balance) : 0;
  const safeQuantity = Number.isFinite(quantity) && quantity >= 1 ? Math.floor(quantity) : 1;
  const theme = getSelectionTheme(selection);
  const totalAmount = roundCurrency(unitAmount * safeQuantity * multiplier);
  const fee = roundCurrency(totalAmount * PLATFORM_FEE_RATE);
  const contractAmount = roundCurrency(totalAmount - fee);
  const estMult = selection ? getEstimatedMultiplier(selection) : 2;
  const estPayout = roundCurrency(contractAmount * estMult);
  const halfVioletPayout =
    selection?.category === 'color' &&
    (selection.value === 'green' || selection.value === 'red')
      ? roundCurrency(contractAmount * 1.5)
      : null;

  const isBusy = submitting || isSubmitting;
  const cutoffLocked =
    isBettingClosed || (typeof timeLeft === 'number' && timeLeft <= 5);
  const insufficient = totalAmount > safeBalance;
  const invalidAmount = !Number.isFinite(totalAmount) || totalAmount < 1;
  const canConfirm = Boolean(
    selection && agreed && !invalidAmount && !insufficient && !isBusy && !cutoffLocked
  );

  const handleConfirm = async () => {
    if (!canConfirm || !selection || isBusy || cutoffLocked || confirmLockRef.current) return;
    confirmLockRef.current = true;
    setSubmitting(true);
    try {
      await onConfirmBet({ selection, unitAmount, quantity: safeQuantity, multiplier });
    } finally {
      confirmLockRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <AnimatePresence>
      {isOpen && selection && (
        <div className="fixed inset-0 z-50 flex items-end justify-center">
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={() => {
              if (!isBusy) onClose();
            }}
            className="fixed inset-0 bg-black/55 backdrop-blur-[2px]"
          />

          {/* Bottom Sheet */}
          <motion.div
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%' }}
            transition={{ type: 'spring', damping: 28, stiffness: 320 }}
            className="relative z-10 w-full max-w-md bg-white rounded-t-3xl overflow-hidden shadow-2xl"
          >
            {/* Colored Header */}
            <div
              className={`bg-gradient-to-r ${theme.headerBg} px-5 pt-4 pb-6 text-center text-white relative`}
            >
              <div className="text-base font-extrabold tracking-tight">
                {MODE_MAP[mode].label}
              </div>
              <div className="mt-2 inline-flex items-center justify-center bg-white text-[#181A20] rounded-lg px-6 py-1.5 text-sm font-extrabold shadow-sm">
                Select {selection.label}
              </div>
              <div className="mt-1.5 text-[11px] font-mono-num text-white/85">
                {t(language, 'period')} {period}
              </div>
              <div
                className="absolute bottom-0 left-0 right-0 h-3 bg-white"
                style={{
                  clipPath: 'polygon(0 100%, 50% 0, 100% 100%)',
                }}
              />
            </div>

            {/* Body Controls */}
            <div className="px-5 pt-4 pb-5 space-y-3.5">
              {/* Preset Balance Chips */}
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-bold text-slate-700">
                  {t(language, 'balance')}
                </span>
                <div className="flex items-center gap-1.5">
                  {UNIT_CHIPS.map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      onClick={() => setUnitAmount(chip)}
                      className={`h-9 min-w-[50px] px-2 rounded-lg text-xs font-extrabold font-mono-num transition cursor-pointer active:scale-95 ${
                        unitAmount === chip
                          ? theme.activeChip
                          : 'bg-[#F3F4F8] text-slate-700 hover:bg-slate-200'
                      }`}
                    >
                      ₹{chip}
                    </button>
                  ))}
                </div>
              </div>

              {/* Quantity Stepper */}
              <div className="flex items-center justify-between">
                <span className="text-sm font-bold text-slate-700">
                  {t(language, 'quantity')}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                    className={`w-9 h-9 rounded-lg flex items-center justify-center transition cursor-pointer active:scale-90 ${theme.activeChip}`}
                    aria-label="Decrease quantity"
                  >
                    <Minus className="w-4 h-4" />
                  </button>
                  <input
                    type="number"
                    min={1}
                    max={999}
                    value={safeQuantity}
                    onChange={(e) => {
                      const val = parseInt(e.target.value, 10);
                      if (!Number.isNaN(val)) {
                        setQuantity(Math.max(1, Math.min(999, val)));
                      } else if (e.target.value === '') {
                        setQuantity(1);
                      }
                    }}
                    className="w-20 h-9 text-center font-mono-num text-sm font-bold bg-[#F3F4F8] border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-400"
                  />
                  <button
                    type="button"
                    onClick={() => setQuantity((q) => Math.min(999, q + 1))}
                    className={`w-9 h-9 rounded-lg flex items-center justify-center transition cursor-pointer active:scale-90 ${theme.activeChip}`}
                    aria-label="Increase quantity"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Multiplier Pills */}
              <div className="grid grid-cols-6 gap-1.5">
                {MULTIPLIERS.map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setMultiplier(m)}
                    className={`h-9 rounded-lg text-xs font-extrabold font-mono-num transition cursor-pointer active:scale-95 ${
                      multiplier === m
                        ? theme.activeChip
                        : 'bg-[#F3F4F8] text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    X{m}
                  </button>
                ))}
              </div>

              {/* Transparent Official WinGo Contract & Fee Breakdown */}
              <div className="bg-[#F8F9FC] rounded-xl px-3.5 py-2.5 border border-slate-100 space-y-1.5 text-[11px] text-slate-600">
                <div className="flex items-center justify-between">
                  <span>
                    {language === 'hi' ? 'सर्विस फीस (2%):' : 'Service Fee (2%):'}
                  </span>
                  <span className="font-mono-num font-bold text-slate-800">
                    {formatINR(fee)}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span>
                    {language === 'hi'
                      ? 'कॉन्ट्रैक्ट राशि (98%):'
                      : 'Contract Amount (98%):'}
                  </span>
                  <span className="font-mono-num font-bold text-slate-900">
                    {formatINR(contractAmount)}
                  </span>
                </div>
                <div className="pt-1 border-t border-slate-200/70 flex items-center justify-between">
                  <span className="font-bold text-slate-700">
                    {language === 'hi'
                      ? `अनुमानित जीत (${estMult}x):`
                      : `Est. Payout (${estMult}x):`}
                  </span>
                  <span className="font-mono-num font-extrabold text-emerald-600">
                    {formatINR(estPayout)}
                    {halfVioletPayout !== null && (
                      <span className="text-[10px] font-semibold text-purple-600 ml-1">
                        ({formatINR(halfVioletPayout)} on{' '}
                        {selection.value === 'green' ? '5' : '0'})
                      </span>
                    )}
                  </span>
                </div>
              </div>

              {/* Betting Closed Cutoff Warning */}
              {cutoffLocked && (
                <div className="flex items-center gap-2 text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
                  <AlertCircle className="w-4 h-4 shrink-0 text-amber-600" />
                  <span>{t(language, 'lockedBetting')}</span>
                </div>
              )}

              {/* Insufficient Balance Warning */}
              {insufficient && (
                <div className="flex items-center gap-2 text-xs font-semibold text-red-600 bg-red-50 border border-red-200 rounded-xl px-3 py-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>
                    Insufficient balance ({formatINR(safeBalance)} available). Deposit
                    funds or lower your stake.
                  </span>
                </div>
              )}

              {/* Pre-sale Rules Agreement */}
              <div className="flex items-center gap-2.5 pt-0.5">
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={agreed}
                  onClick={() => setAgreed((v) => !v)}
                  className={`w-5 h-5 rounded-full flex items-center justify-center border transition cursor-pointer ${
                    agreed
                      ? 'bg-red-500 border-red-500 text-white'
                      : 'border-slate-300 bg-white'
                  }`}
                >
                  {agreed && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                </button>
                <span className="text-xs text-slate-600 font-medium">
                  {t(language, 'agreeRules')}{' '}
                  <button
                    type="button"
                    onClick={onOpenRules}
                    className="text-red-600 font-bold hover:underline cursor-pointer"
                  >
                    《{t(language, 'preSaleRules')}》
                  </button>
                </span>
              </div>
            </div>

            {/* Bottom Split Confirm Bar */}
            <div className="grid grid-cols-12 border-t border-slate-100">
              <button
                type="button"
                disabled={isBusy}
                onClick={onClose}
                className="col-span-4 h-13 bg-[#F3F4F8] hover:bg-slate-200 disabled:opacity-50 text-slate-700 text-sm font-bold transition cursor-pointer disabled:cursor-not-allowed"
              >
                {t(language, 'cancel')}
              </button>
              <button
                type="button"
                disabled={!canConfirm}
                onClick={handleConfirm}
                className={`col-span-8 h-13 text-white text-sm font-extrabold font-mono-num transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${theme.btnBg}`}
              >
                {isBusy
                  ? 'Placing Bet...'
                  : `${t(language, 'totalAmount')} ${formatINR(totalAmount)}`}
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};

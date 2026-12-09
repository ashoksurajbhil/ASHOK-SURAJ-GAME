import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Gift, X, Sparkles, Check, ArrowRight, ShieldCheck } from 'lucide-react';
import { SiteConfig } from '../types/game';
import { DEFAULT_PROMO_CONFIG, sanitizePromoConfig } from '../services/firestoreSync';
import { formatINR } from '../utils/gameLogic';

export const FIRST_DEPOSIT_DISMISS_STORAGE_KEY = 'asg_first_deposit_popup_dismissed_ist_v1';

interface FirstDepositBonusModalProps {
  isOpen: boolean;
  siteConfig: SiteConfig;
  alreadyClaimed?: boolean;
  totalDeposited?: number;
  todayIstDate: string;
  onClose: () => void;
  onDepositNow: () => void;
  onOpenActivity?: () => void;
}

export const FirstDepositBonusModal: React.FC<FirstDepositBonusModalProps> = ({
  isOpen,
  siteConfig,
  alreadyClaimed = false,
  totalDeposited = 0,
  todayIstDate,
  onClose,
  onDepositNow,
  onOpenActivity,
}) => {
  const [noRemindToday, setNoRemindToday] = useState(false);

  const promo = useMemo(
    () =>
      siteConfig.promoConfig
        ? sanitizePromoConfig(siteConfig.promoConfig)
        : DEFAULT_PROMO_CONFIG,
    [siteConfig.promoConfig]
  );

  const sortedSlabs = useMemo(
    () => [...promo.firstDepositSlabs].sort((a, b) => b.target - a.target),
    [promo.firstDepositSlabs]
  );

  const maxBonus = useMemo(
    () => sortedSlabs.reduce((max, s) => Math.max(max, s.bonus), 0),
    [sortedSlabs]
  );

  const brandName = siteConfig.siteName?.trim() || 'ASHOK SURAJ GAME';
  const safeDeposited = Math.max(0, Number(totalDeposited) || 0);

  const persistDismissIfChecked = () => {
    if (!noRemindToday) return;
    try {
      localStorage.setItem(FIRST_DEPOSIT_DISMISS_STORAGE_KEY, todayIstDate);
    } catch {
      // Ignore storage errors
    }
  };

  const handleClose = () => {
    persistDismissIfChecked();
    onClose();
  };

  const handleDepositClick = () => {
    persistDismissIfChecked();
    onClose();
    onDepositNow();
  };

  const handleActivityClick = () => {
    persistDismissIfChecked();
    onClose();
    if (onOpenActivity) {
      onOpenActivity();
    }
  };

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
          aria-label="Extra first deposit bonus"
          onClick={handleClose}
        >
          <motion.div
            initial={{ scale: 0.94, opacity: 0, y: 18 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            exit={{ scale: 0.94, opacity: 0, y: 18 }}
            transition={{ type: 'spring', damping: 26, stiffness: 320 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm flex flex-col items-center"
          >
            {/* Main Modal Card */}
            <div className="w-full bg-[#F5F6FA] rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[78vh] border border-amber-300/50">
              {/* Crimson & Gold Header */}
              <div className="bg-gradient-to-br from-[#B91522] via-[#E52B2B] to-[#F95959] px-4 pt-4 pb-4 text-white text-center relative shrink-0">
                <div className="inline-flex items-center gap-1 text-[10px] font-extrabold uppercase tracking-wider text-amber-200 mb-0.5">
                  <Sparkles className="w-3 h-3" />
                  <span>{brandName} Exclusive</span>
                </div>
                <h2 className="text-base font-black tracking-tight leading-tight">
                  Extra first deposit bonus
                </h2>
                <p className="mt-1 text-[11px] text-white/90 font-medium">
                  {alreadyClaimed
                    ? `First deposit claimed! Enjoy ${promo.dailyReloadPercent}% Daily Reload up to ${formatINR(
                        promo.dailyReloadMax
                      )}.`
                    : `Each account can only receive rewards once (Up to ${formatINR(maxBonus)})`}
                </p>
              </div>

              {/* Dynamic First Deposit Slabs List with Progress Bars */}
              <div className="p-3.5 space-y-2.5 overflow-y-auto flex-1">
                {sortedSlabs.length === 0 ? (
                  <div className="bg-white rounded-2xl p-5 text-center text-xs text-slate-500 border border-slate-100">
                    No first deposit bonus slabs are currently active.
                  </div>
                ) : (
                  sortedSlabs.map((slab, idx) => {
                    const currentVal = Math.min(safeDeposited, slab.target);
                    const pct =
                      slab.target > 0
                        ? Math.min(100, Math.round((currentVal / slab.target) * 100))
                        : 0;
                    return (
                      <div
                        key={`${slab.target}-${slab.bonus}-${idx}`}
                        className="bg-white rounded-2xl p-3 border border-slate-100 shadow-xs space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="text-xs font-extrabold text-slate-900 flex items-center gap-1.5">
                            <Gift className="w-3.5 h-3.5 text-[#E52B2B] shrink-0" />
                            <span>
                              First deposit{' '}
                              <span className="font-mono-num text-[#E52B2B]">
                                ₹{slab.target.toLocaleString('en-IN')}
                              </span>
                            </span>
                          </div>
                          <span className="font-mono-num text-xs font-black text-amber-700 bg-amber-50 border border-amber-200 px-2.5 py-0.5 rounded-full">
                            + ₹{slab.bonus.toLocaleString('en-IN')}
                          </span>
                        </div>

                        <p className="text-[10.5px] text-slate-500 font-medium leading-snug">
                          Deposit ₹{slab.target.toLocaleString('en-IN')} for the first time
                          and receive{' '}
                          <span className="font-bold text-slate-700">
                            ₹{slab.bonus.toLocaleString('en-IN')}
                          </span>{' '}
                          bonus ({slab.wagerMultiplier}x wager)
                        </p>

                        <div className="flex items-center gap-2.5">
                          <div className="flex-1">
                            <div className="relative h-4 rounded-full bg-slate-200 overflow-hidden">
                              <div
                                className="h-full rounded-full bg-gradient-to-r from-[#F95959] to-[#FA913F] transition-all duration-300"
                                style={{ width: `${pct}%` }}
                              />
                              <span className="absolute inset-0 flex items-center justify-center font-mono-num text-[9.5px] font-extrabold text-slate-800 drop-shadow-[0_1px_0_rgba(255,255,255,0.65)]">
                                {currentVal.toLocaleString('en-IN')}/
                                {slab.target.toLocaleString('en-IN')}
                              </span>
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={handleDepositClick}
                            className="shrink-0 h-7 px-3 rounded-full border border-[#E52B2B] bg-white hover:bg-[#E52B2B] text-[#E52B2B] hover:text-white active:scale-95 text-[11px] font-extrabold inline-flex items-center gap-1 transition cursor-pointer"
                          >
                            <span>Deposit</span>
                            <ArrowRight className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}

                {/* Subsequent Daily Reload Notice */}
                {promo.dailyReloadPercent > 0 && (
                  <div className="rounded-xl bg-amber-50 border border-amber-200/80 px-3 py-2 flex items-start gap-2 text-[11px] text-amber-900">
                    <ShieldCheck className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <span>
                      <span className="font-extrabold">Subsequent Deposits:</span>{' '}
                      <span className="font-mono-num font-black">
                        {promo.dailyReloadPercent}%
                      </span>{' '}
                      Daily Reload Bonus up to{' '}
                      <span className="font-mono-num font-black">
                        ₹{promo.dailyReloadMax.toLocaleString('en-IN')}
                      </span>{' '}
                      auto-credited on Admin approval.
                    </span>
                  </div>
                )}
              </div>

              {/* Footer Controls: No more reminders today + Activity button */}
              <div className="px-4 py-3 bg-white border-t border-slate-100 flex items-center justify-between gap-2 shrink-0">
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={noRemindToday}
                  onClick={() => setNoRemindToday((v) => !v)}
                  className="flex items-center gap-2 text-[11px] font-semibold text-slate-600 cursor-pointer"
                >
                  <span
                    className={`w-4 h-4 rounded-full flex items-center justify-center border transition ${
                      noRemindToday
                        ? 'bg-[#E52B2B] border-[#E52B2B] text-white'
                        : 'border-slate-300 bg-white'
                    }`}
                  >
                    {noRemindToday && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                  </span>
                  <span>No more reminders today</span>
                </button>

                <button
                  type="button"
                  onClick={handleActivityClick}
                  className="h-9 px-4 rounded-full bg-gradient-to-r from-[#F95959] to-[#E52B2B] hover:brightness-105 active:scale-95 text-white text-xs font-extrabold shadow-xs transition cursor-pointer shrink-0"
                >
                  Activity
                </button>
              </div>
            </div>

            {/* Circular X Close Button Below Modal */}
            <button
              type="button"
              onClick={handleClose}
              aria-label="Close First Deposit Bonus popup"
              className="mt-3.5 w-10 h-10 rounded-full bg-black/55 hover:bg-black/75 border-2 border-white/80 text-white flex items-center justify-center shadow-lg active:scale-90 transition cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

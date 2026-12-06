import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Trophy, X, Check, Frown } from 'lucide-react';
import { Language, ResultPopupData } from '../types/game';
import { formatINR, MODE_MAP } from '../utils/gameLogic';
import { t } from '../utils/i18n';
import { NumberBall } from './NumberBall';

interface ResultModalProps {
  data: ResultPopupData | null;
  autoCloseEnabled: boolean;
  onToggleAutoClose: () => void;
  onClose: () => void;
  language: Language;
}

export const ResultModal: React.FC<ResultModalProps> = ({
  data,
  autoCloseEnabled,
  onToggleAutoClose,
  onClose,
  language,
}) => {
  const [countdown, setCountdown] = useState(3);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!data) return;
    let remaining = 3;
    setCountdown(remaining);
    if (!autoCloseEnabled) return;

    const interval = window.setInterval(() => {
      remaining -= 1;
      if (remaining <= 0) {
        window.clearInterval(interval);
        setCountdown(0);
        onCloseRef.current();
      } else {
        setCountdown(remaining);
      }
    }, 1000);

    return () => window.clearInterval(interval);
  }, [data, autoCloseEnabled]);

  return (
    <AnimatePresence>
      {data && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-5">
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/65 backdrop-blur-[3px]"
          />

          {/* Modal Card */}
          <motion.div
            initial={{ scale: 0.84, opacity: 0, y: 20 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            exit={{ scale: 0.88, opacity: 0, y: 12 }}
            transition={{ type: 'spring', damping: 22, stiffness: 300 }}
            className="relative z-10 w-full max-w-[330px] flex flex-col items-center"
          >
            {/* Top Emblem */}
            <div
              className={`-mb-9 z-20 w-20 h-20 rounded-full flex items-center justify-center shadow-xl border-4 border-white ${
                data.isWin
                  ? 'bg-gradient-to-b from-amber-300 via-amber-400 to-orange-500 text-white'
                  : 'bg-gradient-to-b from-slate-400 to-slate-600 text-white'
              }`}
            >
              {data.isWin ? (
                <Trophy className="w-10 h-10 drop-shadow" />
              ) : (
                <Frown className="w-10 h-10 drop-shadow" />
              )}
            </div>

            {/* Ticket Body */}
            <div
              className={`w-full rounded-3xl overflow-hidden shadow-2xl pt-12 pb-5 px-5 text-center ${
                data.isWin
                  ? 'bg-gradient-to-b from-[#FF594F] via-[#EA322F] to-[#C81E27] text-white'
                  : 'bg-gradient-to-b from-[#64748B] via-[#475569] to-[#334155] text-white'
              }`}
            >
              <h3 className="text-2xl font-black tracking-tight">
                {data.isWin
                  ? t(language, 'congratulations')
                  : t(language, 'sorry')}
              </h3>

              {/* Lottery Results Row */}
              <div className="mt-4 bg-black/15 rounded-2xl p-3 flex flex-col items-center gap-2">
                <span className="text-[11px] font-semibold text-white/80">
                  {t(language, 'lotteryResults')}
                </span>
                <div className="flex items-center gap-3">
                  <NumberBall num={data.result.number} size="md" />
                  <div className="text-left space-y-1">
                    <div className="flex items-center gap-1.5">
                      {data.result.colors.map((c) => (
                        <span
                          key={c}
                          className="text-xs font-extrabold capitalize bg-white/20 px-2 py-0.5 rounded"
                        >
                          {c}
                        </span>
                      ))}
                    </div>
                    <div className="text-xs font-bold text-white/90 capitalize">
                      {data.result.size === 'big'
                        ? t(language, 'big')
                        : t(language, 'small')}
                    </div>
                  </div>
                </div>
              </div>

              {/* Ticket White Payout Box */}
              <div className="mt-4 bg-white rounded-2xl p-4 text-[#181A20] shadow-inner">
                <div
                  className={`text-xs font-extrabold tracking-wide ${
                    data.isWin ? 'text-red-500' : 'text-slate-500'
                  }`}
                >
                  {data.isWin ? t(language, 'bonus') : t(language, 'lose')}
                </div>
                <div
                  className={`mt-1 font-mono-num text-2xl font-black ${
                    data.isWin ? 'text-[#E52B2B]' : 'text-slate-700'
                  }`}
                >
                  {data.isWin
                    ? `+${formatINR(data.totalPayout)}`
                    : formatINR(-data.totalBet)}
                </div>
                <div className="mt-2 pt-2 border-t border-slate-100 text-[11px] text-slate-500 font-medium space-y-0.5">
                  <div>
                    {t(language, 'period')}: {MODE_MAP[data.mode].label} ·{' '}
                    <span className="font-mono-num text-slate-700">
                      {data.period}
                    </span>
                  </div>
                  <div>
                    Stake: <span className="font-mono-num">{formatINR(data.totalBet)}</span>{' '}
                    · Net:{' '}
                    <span
                      className={`font-mono-num font-bold ${
                        data.netProfit >= 0 ? 'text-emerald-600' : 'text-red-600'
                      }`}
                    >
                      {data.netProfit >= 0 ? '+' : ''}
                      {formatINR(data.netProfit)}
                    </span>
                  </div>
                </div>
              </div>

              {/* Auto-Close Toggle */}
              <button
                type="button"
                onClick={onToggleAutoClose}
                className="mt-4 inline-flex items-center gap-2 text-xs text-white/90 hover:text-white cursor-pointer"
              >
                <span
                  className={`w-4 h-4 rounded-full border flex items-center justify-center transition ${
                    autoCloseEnabled
                      ? 'bg-white border-white text-red-600'
                      : 'border-white/60'
                  }`}
                >
                  {autoCloseEnabled && <Check className="w-3 h-3 stroke-[3]" />}
                </span>
                <span>
                  {t(language, 'autoClose')}
                  {autoCloseEnabled ? ` (${countdown}s)` : ''}
                </span>
              </button>
            </div>

            {/* Close Circle Button */}
            <button
              type="button"
              onClick={onClose}
              className="mt-4 w-10 h-10 rounded-full border-2 border-white/80 bg-black/30 hover:bg-black/50 text-white flex items-center justify-center transition cursor-pointer active:scale-90"
              aria-label="Close result popup"
            >
              <X className="w-5 h-5" />
            </button>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};

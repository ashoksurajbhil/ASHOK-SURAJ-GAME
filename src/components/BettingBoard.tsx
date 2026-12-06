import React, { useState, useRef, useEffect } from 'react';
import { Loader2, Lock, Shuffle } from 'lucide-react';
import { BetSelection, Language, UserBet } from '../types/game';
import { formatINR } from '../utils/gameLogic';
import { t } from '../utils/i18n';
import { NumberBall } from './NumberBall';

interface BettingBoardProps {
  timeLeft: number;
  waitingPeriod?: string | null;
  selectedMultiplier: number;
  onSelectMultiplier: (m: number) => void;
  onOpenBetSlip: (selection: BetSelection) => void;
  onLockedAttempt?: (reason: 'countdown' | 'waiting') => void;
  activeRoundBets: UserBet[];
  language: Language;
}

const MULTIPLIERS = [1, 5, 10, 20, 50, 100];
const NUMBERS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];

export const BettingBoard: React.FC<BettingBoardProps> = ({
  timeLeft,
  waitingPeriod,
  selectedMultiplier,
  onSelectMultiplier,
  onOpenBetSlip,
  onLockedAttempt,
  activeRoundBets,
  language,
}) => {
  const isWaitingResult = Boolean(waitingPeriod);
  const isCountdownLocked = timeLeft <= 5;
  const isLocked = isWaitingResult || isCountdownLocked;
  const isLockedRef = useRef<boolean>(isLocked);
  isLockedRef.current = isLocked;
  const [randomHighlight, setRandomHighlight] = useState<number | null>(null);
  const [isSpinning, setIsSpinning] = useState(false);
  const spinTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (spinTimerRef.current) window.clearTimeout(spinTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (isLocked && isSpinning) {
      if (spinTimerRef.current) window.clearTimeout(spinTimerRef.current);
      setIsSpinning(false);
      setRandomHighlight(null);
    }
  }, [isLocked, isSpinning]);

  const handleRandomPick = () => {
    if (isLockedRef.current || isSpinning) return;
    setIsSpinning(true);
    let step = 0;
    const totalSteps = 12;
    const targetNum = Math.floor(Math.random() * 10);

    const tick = () => {
      if (isLockedRef.current) {
        setIsSpinning(false);
        setRandomHighlight(null);
        return;
      }
      step++;
      if (step < totalSteps) {
        setRandomHighlight(Math.floor(Math.random() * 10));
        spinTimerRef.current = window.setTimeout(tick, 60 + step * 8);
      } else {
        setRandomHighlight(targetNum);
        spinTimerRef.current = window.setTimeout(() => {
          setIsSpinning(false);
          setRandomHighlight(null);
          if (isLockedRef.current) return;
          onOpenBetSlip({
            category: 'number',
            value: targetNum,
            label: `${t(language, 'number')} ${targetNum}`,
          });
        }, 220);
      }
    };
    tick();
  };

  const totalRoundStake = activeRoundBets.reduce((sum, b) => sum + b.totalAmount, 0);
  const lockDigit = String(Math.max(0, Math.min(5, timeLeft)));

  const handleSelectBet = (selection: BetSelection) => {
    if (isLockedRef.current) {
      onLockedAttempt?.(isWaitingResult ? 'waiting' : 'countdown');
      return;
    }
    onOpenBetSlip(selection);
  };

  return (
    <div className="px-3.5 mt-3">
      <div className="relative bg-white rounded-2xl p-3.5 shadow-[0_6px_20px_rgba(24,26,32,0.05)] border border-slate-100 overflow-hidden">
        {/* Row 1: Color Buttons (Green 2x, Violet 4.5x, Red 2x) */}
        <div className="grid grid-cols-3 gap-2.5">
          <button
            type="button"
            disabled={isLocked}
            onClick={() =>
              handleSelectBet({
                category: 'color',
                value: 'green',
                label: t(language, 'joinGreen'),
              })
            }
            className="relative h-12 rounded-tr-xl rounded-bl-xl rounded-tl-md rounded-br-md bg-gradient-to-b from-[#23C96E] to-[#139B50] hover:brightness-105 active:scale-[0.97] text-white shadow-[0_4px_10px_rgba(23,177,94,0.3)] flex flex-col items-center justify-center transition cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
          >
            <span className="text-sm font-extrabold leading-none">
              {t(language, 'joinGreen')}
            </span>
            <span className="text-[10px] font-semibold text-white/85 mt-0.5">2x</span>
          </button>

          <button
            type="button"
            disabled={isLocked}
            onClick={() =>
              handleSelectBet({
                category: 'color',
                value: 'violet',
                label: t(language, 'joinViolet'),
              })
            }
            className="relative h-12 rounded-xl bg-gradient-to-b from-[#AB5BFF] to-[#7E22CE] hover:brightness-105 active:scale-[0.97] text-white shadow-[0_4px_10px_rgba(147,51,234,0.3)] flex flex-col items-center justify-center transition cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
          >
            <span className="text-sm font-extrabold leading-none">
              {t(language, 'joinViolet')}
            </span>
            <span className="text-[10px] font-semibold text-white/85 mt-0.5">4.5x</span>
          </button>

          <button
            type="button"
            disabled={isLocked}
            onClick={() =>
              handleSelectBet({
                category: 'color',
                value: 'red',
                label: t(language, 'joinRed'),
              })
            }
            className="relative h-12 rounded-tl-xl rounded-br-xl rounded-tr-md rounded-bl-md bg-gradient-to-b from-[#FF5555] to-[#D92626] hover:brightness-105 active:scale-[0.97] text-white shadow-[0_4px_10px_rgba(238,62,62,0.3)] flex flex-col items-center justify-center transition cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
          >
            <span className="text-sm font-extrabold leading-none">
              {t(language, 'joinRed')}
            </span>
            <span className="text-[10px] font-semibold text-white/85 mt-0.5">2x</span>
          </button>
        </div>

        {/* Row 2: 0–9 Number Balls (2x5 Grid) */}
        <div className="mt-3 bg-[#F3F4F8] rounded-xl p-3 relative">
          <div className="flex items-center justify-between mb-2 px-0.5">
            <span className="text-[11px] font-semibold text-slate-500">
              {t(language, 'number')} 0–9
            </span>
            <span className="text-[11px] font-extrabold text-red-600 font-mono-num">
              Payout 9x
            </span>
          </div>
          <div className="grid grid-cols-5 gap-y-2.5 gap-x-1.5 place-items-center">
            {NUMBERS.map((num) => (
              <button
                key={num}
                type="button"
                disabled={isLocked}
                onClick={() =>
                  handleSelectBet({
                    category: 'number',
                    value: num,
                    label: `${t(language, 'number')} ${num}`,
                  })
                }
                className="group relative flex items-center justify-center rounded-full active:scale-90 hover:scale-105 transition-transform cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500 disabled:opacity-60 disabled:cursor-not-allowed"
                aria-label={`Bet on number ${num}`}
              >
                <NumberBall
                  num={num}
                  size="md"
                  highlighted={randomHighlight === num}
                />
              </button>
            ))}
          </div>
        </div>

        {/* Row 3: Quick Multiplier Strip */}
        <div className="mt-3 flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
          <button
            type="button"
            disabled={isLocked || isSpinning}
            onClick={handleRandomPick}
            className="shrink-0 h-9 px-3 rounded-lg border border-red-400 text-red-600 bg-red-50/60 hover:bg-red-50 active:scale-95 text-xs font-bold inline-flex items-center gap-1 transition cursor-pointer whitespace-nowrap disabled:opacity-50"
          >
            <Shuffle className={`w-3.5 h-3.5 ${isSpinning ? 'animate-spin' : ''}`} />
            <span>{t(language, 'random')}</span>
          </button>

          {MULTIPLIERS.map((m) => {
            const active = selectedMultiplier === m;
            return (
              <button
                key={m}
                type="button"
                disabled={isLocked}
                onClick={() => onSelectMultiplier(m)}
                className={`shrink-0 h-9 min-w-[42px] px-2.5 rounded-lg text-xs font-extrabold font-mono-num transition cursor-pointer active:scale-95 ${
                  active
                    ? 'bg-[#17B15E] text-white shadow-sm'
                    : 'bg-[#F3F4F8] text-slate-700 hover:bg-slate-200/70'
                }`}
              >
                X{m}
              </button>
            );
          })}
        </div>

        {/* Row 4: Big / Small Split Toggle */}
        <div className="mt-3 grid grid-cols-2 rounded-full overflow-hidden shadow-[0_4px_12px_rgba(0,0,0,0.12)]">
          <button
            type="button"
            disabled={isLocked}
            onClick={() =>
              handleSelectBet({
                category: 'size',
                value: 'big',
                label: t(language, 'big'),
              })
            }
            className="h-11 bg-gradient-to-r from-[#FFA82E] to-[#F5820D] hover:brightness-105 active:brightness-95 text-white flex items-center justify-center gap-1.5 transition cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
          >
            <span className="text-[15px] font-extrabold">{t(language, 'big')}</span>
            <span className="text-[11px] font-semibold text-white/90">5–9 · 2x</span>
          </button>

          <button
            type="button"
            disabled={isLocked}
            onClick={() =>
              handleSelectBet({
                category: 'size',
                value: 'small',
                label: t(language, 'small'),
              })
            }
            className="h-11 bg-gradient-to-r from-[#5EA2FA] to-[#3B79F6] hover:brightness-105 active:brightness-95 text-white flex items-center justify-center gap-1.5 transition cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
          >
            <span className="text-[15px] font-extrabold">{t(language, 'small')}</span>
            <span className="text-[11px] font-semibold text-white/90">0–4 · 2x</span>
          </button>
        </div>

        {/* Active Bets Indicator for Current Round */}
        {activeRoundBets.length > 0 && (
          <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between text-xs">
            <span className="text-slate-600 font-medium">
              {t(language, 'activeBets')} ({activeRoundBets.length})
            </span>
            <span className="font-mono-num font-bold text-red-600">
              {formatINR(totalRoundStake)}
            </span>
          </div>
        )}

        {/* Waiting for Official Firestore Result Lock Overlay (Zero Flashing) */}
        {isWaitingResult && (
          <div
            onClick={() => onLockedAttempt?.('waiting')}
            className="absolute inset-0 z-20 bg-[#12141C]/80 backdrop-blur-[3px] flex flex-col items-center justify-center px-6 text-center cursor-not-allowed"
          >
            <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-[#F95959] to-[#CC1F28] shadow-[0_12px_30px_rgba(229,43,43,0.45)] flex items-center justify-center">
              <Loader2 className="w-8 h-8 text-white animate-spin" />
            </div>
            <p className="mt-4 text-sm font-extrabold tracking-wide text-white">
              {t(language, 'waitingForResult')}
            </p>
            <p className="mt-1 font-mono-num text-[11px] font-bold text-amber-300 bg-black/40 px-3 py-1 rounded-full">
              Period {waitingPeriod}
            </p>
          </div>
        )}

        {/* Last 5 Seconds Lock Overlay */}
        {!isWaitingResult && isCountdownLocked && (
          <div
            onClick={() => onLockedAttempt?.('countdown')}
            className="absolute inset-0 z-20 bg-[#12141C]/78 backdrop-blur-[2.5px] flex flex-col items-center justify-center px-4 text-center cursor-not-allowed select-none"
          >
            <div
              key={timeLeft}
              className="animate-countdown-pop flex items-center gap-3.5"
            >
              <div className="w-[82px] h-[112px] rounded-2xl bg-gradient-to-b from-white to-slate-100 shadow-[0_12px_30px_rgba(0,0,0,0.45)] flex items-center justify-center relative overflow-hidden">
                <span className="font-mono-num text-[72px] font-black text-[#E52B2B] leading-none">
                  0
                </span>
                <div className="absolute inset-x-0 top-1/2 h-[2px] bg-black/10" />
              </div>
              <div className="w-[82px] h-[112px] rounded-2xl bg-gradient-to-b from-white to-slate-100 shadow-[0_12px_30px_rgba(0,0,0,0.45)] flex items-center justify-center relative overflow-hidden">
                <span className="font-mono-num text-[72px] font-black text-[#E52B2B] leading-none">
                  {lockDigit}
                </span>
                <div className="absolute inset-x-0 top-1/2 h-[2px] bg-black/10" />
              </div>
            </div>
            <div className="mt-4 inline-flex items-center gap-1.5 text-xs font-extrabold tracking-wide text-white bg-black/65 border border-white/15 px-4 py-1.5 rounded-full shadow-lg">
              <Lock className="w-3.5 h-3.5 text-amber-300 shrink-0" />
              <span>{t(language, 'lockedBetting')}</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

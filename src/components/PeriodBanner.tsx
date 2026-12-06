import React from 'react';
import { HelpCircle } from 'lucide-react';
import { GameModeId, Language, RoundResult } from '../types/game';
import { formatTimeMMSS, MODE_MAP } from '../utils/gameLogic';
import { t } from '../utils/i18n';
import { NumberBall } from './NumberBall';

interface PeriodBannerProps {
  mode: GameModeId;
  period: string;
  timeLeft: number;
  recentResults: RoundResult[];
  waitingPeriod?: string | null;
  language: Language;
  onOpenHowToPlay: () => void;
}

const FlipDigit: React.FC<{ value: string; urgent?: boolean }> = ({ value, urgent }) => (
  <div
    className={`relative w-[27px] h-[36px] rounded-md flex items-center justify-center font-mono-num text-[21px] font-extrabold shadow-sm overflow-hidden transition-colors ${
      urgent
        ? 'bg-amber-300 text-[#B91C1C]'
        : 'bg-white text-[#D92626]'
    }`}
  >
    <span className="relative z-10">{value}</span>
    {/* Subtle flip-clock horizontal crease */}
    <div className="absolute inset-x-0 top-1/2 h-[1px] bg-black/10 pointer-events-none" />
  </div>
);

export const PeriodBanner: React.FC<PeriodBannerProps> = ({
  mode,
  period,
  timeLeft,
  recentResults,
  waitingPeriod,
  language,
  onOpenHowToPlay,
}) => {
  const modeCfg = MODE_MAP[mode];
  const { m1, m2, s1, s2 } = formatTimeMMSS(timeLeft);
  const isUrgent = timeLeft <= 5;
  const lastBalls = waitingPeriod ? recentResults.slice(0, 4) : recentResults.slice(0, 5);

  return (
    <div className="px-3.5 mt-3">
      <div className="relative rounded-2xl bg-gradient-to-br from-[#F95959] via-[#E93535] to-[#CC1F28] text-white p-3.5 shadow-[0_8px_20px_rgba(220,38,38,0.26)] overflow-hidden">
        {/* Subtle decorative arc */}
        <div
          className="pointer-events-none absolute -top-10 -left-10 w-36 h-36 rounded-full bg-white/10"
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute -bottom-12 -right-8 w-40 h-40 rounded-full bg-black/10"
          aria-hidden="true"
        />

        {/* Ticket semicircular cutouts */}
        <div
          className="pointer-events-none absolute top-0 left-1/2 -translate-x-1/2 -translate-y-1/2 w-4 h-4 rounded-full bg-[#F5F6FA]"
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute bottom-0 left-1/2 -translate-x-1/2 translate-y-1/2 w-4 h-4 rounded-full bg-[#F5F6FA]"
          aria-hidden="true"
        />

        <div className="relative z-10 grid grid-cols-2 gap-3 items-center">
          {/* Left Half: How to play + Active Game + Last 5 Balls */}
          <div className="pr-2 border-r border-dashed border-white/30 flex flex-col justify-between h-full">
            <div>
              <button
                type="button"
                onClick={onOpenHowToPlay}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full border border-white/65 bg-white/10 hover:bg-white/20 active:scale-95 text-[11px] font-semibold text-white transition cursor-pointer whitespace-nowrap"
              >
                <HelpCircle className="w-3.5 h-3.5" />
                <span>{t(language, 'howToPlay')}</span>
              </button>

              <div className="mt-2 text-sm font-extrabold tracking-tight text-white">
                {modeCfg.label}
              </div>
            </div>

            {/* Last 5 winning balls (never shows a guessed ball while awaiting Firestore confirmation) */}
            <div className="flex items-center gap-1.5 mt-2.5">
              {waitingPeriod && (
                <div
                  title={t(language, 'waitingForResult')}
                  className="w-6 h-6 rounded-full bg-amber-300/25 border border-amber-200/80 text-amber-100 flex items-center justify-center font-mono-num text-[11px] font-black animate-pulse"
                >
                  ?
                </div>
              )}
              {lastBalls.map((r) => (
                <NumberBall key={r.period} num={r.number} size="xs" />
              ))}
            </div>
          </div>

          {/* Right Half: Time remaining + Flip Digits + Period Number */}
          <div className="pl-1 flex flex-col items-end justify-between h-full">
            <span className="text-[11px] font-semibold text-white/90">
              {t(language, 'timeRemaining')}
            </span>

            {/* Digital Flip-Style Timer */}
            <div className="flex items-center gap-1 my-1.5">
              <FlipDigit value={m1} urgent={isUrgent} />
              <FlipDigit value={m2} urgent={isUrgent} />
              <span className="font-mono-num text-xl font-black text-white px-0.5 leading-none">
                :
              </span>
              <FlipDigit value={s1} urgent={isUrgent} />
              <FlipDigit value={s2} urgent={isUrgent} />
            </div>

            {/* Period Number */}
            <div className="font-mono-num text-[12px] font-bold tracking-tight text-white/95">
              {period}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

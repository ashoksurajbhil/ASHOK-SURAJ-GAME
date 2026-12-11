import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Clock,
  Crown,
  History,
  Lock,
  Sparkles,
  Swords,
  Trophy,
  Zap,
} from 'lucide-react';
import {
  DragonTigerBet,
  DragonTigerRoundResult,
  DragonTigerSide,
  PlayingCard,
  SiteConfig,
} from '../types/game';
import { formatINR } from '../utils/gameLogic';
import { sanitizeSafeQrImageUrl } from '../utils/security';
import {
  DT_BETTING_DURATION_SEC,
  evaluateDragonTigerBet,
  getDragonTigerPeriodInfo,
} from '../utils/dragonTiger';

import fireDragonArt from '../assets/images/fire_dragon_emblem_1796839736245.jpg';
import royalTigerArt from '../assets/images/royal_golden_tiger_1796839737206.jpg';

const CHIP_VALUES = [10, 50, 100, 500, 1000, 5000] as const;

const COIN_PARTICLES = [
  { id: 0, left: '6%', delay: 0.0, dur: 1.35, drift: 14, size: 20 },
  { id: 1, left: '14%', delay: 0.18, dur: 1.5, drift: -12, size: 18 },
  { id: 2, left: '22%', delay: 0.35, dur: 1.25, drift: 18, size: 22 },
  { id: 3, left: '31%', delay: 0.1, dur: 1.45, drift: -15, size: 19 },
  { id: 4, left: '40%', delay: 0.28, dur: 1.3, drift: 10, size: 21 },
  { id: 5, left: '49%', delay: 0.05, dur: 1.4, drift: -10, size: 22 },
  { id: 6, left: '58%', delay: 0.42, dur: 1.35, drift: 16, size: 18 },
  { id: 7, left: '66%', delay: 0.15, dur: 1.5, drift: -14, size: 20 },
  { id: 8, left: '74%', delay: 0.32, dur: 1.28, drift: 12, size: 21 },
  { id: 9, left: '82%', delay: 0.08, dur: 1.42, drift: -16, size: 19 },
  { id: 10, left: '90%', delay: 0.24, dur: 1.38, drift: -12, size: 20 },
  { id: 11, left: '26%', delay: 0.52, dur: 1.3, drift: 15, size: 17 },
  { id: 12, left: '62%', delay: 0.48, dur: 1.4, drift: -15, size: 18 },
  { id: 13, left: '85%', delay: 0.56, dur: 1.32, drift: -10, size: 17 },
] as const;

interface DragonTigerGameProps {
  nowMs: number;
  balance: number;
  siteConfig: SiteConfig;
  history: DragonTigerRoundResult[];
  userBets: DragonTigerBet[];
  isBlocked: boolean;
  onPlaceBet: (params: {
    period: string;
    side: DragonTigerSide;
    amount: number;
  }) => Promise<boolean>;
  onRevealRound: (period: string) => Promise<DragonTigerRoundResult | null>;
}

/** Built-in high-detail vector emblem fallback so there is never a broken image */
const EmblemArtwork: React.FC<{
  side: 'dragon' | 'tiger';
  src?: string;
  fallbackSrc?: string;
  sizeClass?: string;
  isActiveWinner?: boolean;
}> = ({
  side,
  src,
  fallbackSrc,
  sizeClass = 'w-14 h-14',
  isActiveWinner = false,
}) => {
  const [imgStage, setImgStage] = useState<'primary' | 'fallback' | 'svg'>('primary');

  useEffect(() => {
    setImgStage('primary');
  }, [src, fallbackSrc]);

  const isDragon = side === 'dragon';
  const activeSrc =
    imgStage === 'primary'
      ? src
      : imgStage === 'fallback'
      ? fallbackSrc
      : undefined;

  return (
    <div
      className={`relative ${sizeClass} rounded-2xl p-[2px] shrink-0 overflow-hidden transition-transform ${
        isDragon
          ? 'bg-gradient-to-br from-[#FFF3B0] via-[#F59E0B] to-[#B91C1C]'
          : 'bg-gradient-to-br from-[#FFF3B0] via-[#FBBF24] to-[#047857]'
      } ${
        isActiveWinner
          ? 'shadow-[0_0_28px_rgba(251,191,36,0.85)] ring-2 ring-amber-200'
          : 'shadow-[0_6px_16px_rgba(0,0,0,0.45)]'
      }`}
    >
      <div className="w-full h-full rounded-[14px] overflow-hidden bg-[#1D0408] flex items-center justify-center">
        {activeSrc ? (
          <img
            src={activeSrc}
            alt={isDragon ? 'Fire Dragon' : 'Royal Golden Tiger'}
            referrerPolicy="no-referrer"
            onError={() =>
              setImgStage((prev) =>
                prev === 'primary' && fallbackSrc ? 'fallback' : 'svg'
              )
            }
            className="w-full h-full object-cover select-none"
          />
        ) : isDragon ? (
          <svg
            viewBox="0 0 64 64"
            className="w-full h-full bg-gradient-to-b from-[#7F1D1D] to-[#2B0408] p-1.5"
            aria-hidden="true"
          >
            <path
              d="M14 20 L22 10 L26 20 L32 8 L38 20 L42 10 L50 20 L45 34 L52 40 L40 46 L32 56 L24 46 L12 40 L19 34 Z"
              fill="#F59E0B"
              stroke="#FEF08A"
              strokeWidth="2"
            />
            <circle cx="24" cy="30" r="3" fill="#FEF08A" />
            <circle cx="40" cy="30" r="3" fill="#FEF08A" />
            <path
              d="M24 41 Q32 48 40 41"
              fill="none"
              stroke="#7F1D1D"
              strokeWidth="3"
              strokeLinecap="round"
            />
          </svg>
        ) : (
          <svg
            viewBox="0 0 64 64"
            className="w-full h-full bg-gradient-to-b from-[#065F46] to-[#022C22] p-1.5"
            aria-hidden="true"
          >
            <circle
              cx="32"
              cy="34"
              r="20"
              fill="#F59E0B"
              stroke="#FEF08A"
              strokeWidth="2"
            />
            <path d="M16 18 L24 14 L22 24 Z" fill="#F59E0B" stroke="#FEF08A" strokeWidth="1.5" />
            <path d="M48 18 L40 14 L42 24 Z" fill="#F59E0B" stroke="#FEF08A" strokeWidth="1.5" />
            <path d="M26 16 L32 22 L38 16" fill="none" stroke="#1E293B" strokeWidth="2.5" />
            <circle cx="25" cy="31" r="2.8" fill="#0F172A" />
            <circle cx="39" cy="31" r="2.8" fill="#0F172A" />
            <polygon points="29,37 35,37 32,41" fill="#991B1B" />
          </svg>
        )}
      </div>
    </div>
  );
};

const PlayingCardSlot: React.FC<{
  label: 'DRAGON' | 'TIGER';
  accent: 'crimson' | 'emerald';
  artworkSrc?: string;
  fallbackArtworkSrc?: string;
  card: PlayingCard | null;
  revealed: boolean;
  isWinner: boolean;
  isTie: boolean;
  delaySec?: number;
}> = ({
  label,
  accent,
  artworkSrc,
  fallbackArtworkSrc,
  card,
  revealed,
  isWinner,
  isTie,
  delaySec = 0,
}) => {
  const isCrimson = accent === 'crimson';

  return (
    <div className="flex flex-col items-center gap-2">
      {/* High-Detail Character Crest + Title Above Card Slot */}
      <div className="flex flex-col items-center gap-1">
        <EmblemArtwork
          side={isCrimson ? 'dragon' : 'tiger'}
          src={artworkSrc}
          fallbackSrc={fallbackArtworkSrc}
          sizeClass="w-14 h-14"
          isActiveWinner={isWinner}
        />
        <span
          className={`text-[11px] font-black tracking-[0.16em] ${
            isCrimson ? 'text-amber-300' : 'text-emerald-300'
          }`}
        >
          {label}
        </span>
      </div>

      {/* 3D Flip Card Container */}
      <div
        className="relative w-[114px] sm:w-[122px] h-[156px]"
        style={{ perspective: '900px' }}
      >
        <motion.div
          animate={{ rotateY: revealed && card ? 180 : 0 }}
          transition={{
            duration: 0.55,
            delay: revealed ? delaySec : 0,
            ease: [0.22, 1, 0.36, 1],
          }}
          className="relative w-full h-full"
          style={{ transformStyle: 'preserve-3d' }}
        >
          {/* Card Back (Face Down during Betting Open) */}
          <div
            className={`absolute inset-0 rounded-2xl border-2 p-1.5 shadow-[0_10px_24px_rgba(0,0,0,0.45)] flex items-center justify-center ${
              isCrimson
                ? 'bg-gradient-to-br from-[#8E0E1A] via-[#5C0710] to-[#2B0307] border-amber-400/65'
                : 'bg-gradient-to-br from-[#065F46] via-[#064E3B] to-[#022C22] border-amber-300/60'
            }`}
            style={{ backfaceVisibility: 'hidden' }}
          >
            <div className="w-full h-full rounded-xl border border-amber-300/35 bg-[radial-gradient(circle_at_center,rgba(251,191,36,0.16),transparent_70%)] flex flex-col items-center justify-center gap-1.5">
              <Crown className="w-7 h-7 text-amber-300/90 drop-shadow" />
              <span className="text-[9px] font-extrabold tracking-[0.18em] text-amber-200/80">
                ROYAL
              </span>
            </div>
          </div>

          {/* Card Front (Revealed 52-Card Face) */}
          <div
            className={`absolute inset-0 w-full h-full rounded-2xl bg-gradient-to-b from-white to-slate-100 border-2 p-2.5 flex flex-col justify-between overflow-hidden shadow-[0_12px_28px_rgba(0,0,0,0.5)] ${
              isWinner
                ? 'border-amber-400 ring-2 ring-amber-300/80 shadow-[0_0_26px_rgba(251,191,36,0.55)]'
                : isTie
                ? 'border-amber-300 ring-1 ring-amber-200/60'
                : 'border-slate-200'
            }`}
            style={{
              backfaceVisibility: 'hidden',
              transform: 'rotateY(180deg)',
            }}
          >
            {card ? (
              <div
                className={`relative w-full h-full flex flex-col justify-between select-none ${
                  card.color === 'red' ? 'text-[#D61F2C]' : 'text-[#0F172A]'
                }`}
              >
                <div className="relative z-10 flex flex-col items-start leading-none">
                  <span className="font-mono-num tabular-nums text-3xl sm:text-4xl font-black leading-none">
                    {card.label}
                  </span>
                  <span className="text-2xl leading-none mt-0.5">{card.symbol}</span>
                </div>

                <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                  <span className="text-5xl sm:text-6xl leading-none opacity-95">
                    {card.symbol}
                  </span>
                </div>

                <div className="relative z-10 flex items-end justify-end leading-none">
                  <span className="font-mono-num tabular-nums text-2xl sm:text-3xl font-black leading-none whitespace-nowrap">
                    {card.label}
                    {card.symbol}
                  </span>
                </div>
              </div>
            ) : null}
          </div>
        </motion.div>
      </div>
    </div>
  );
};

/** GIF-Style Animated Winner Celebration Overlay with Coin Shower & Winner GIF */
const WinnerCelebrationOverlay: React.FC<{
  result: DragonTigerRoundResult;
  dragonSrc: string;
  tigerSrc: string;
  dragonWinGifUrl?: string;
  tigerWinGifUrl?: string;
  playerRoundPayout: number;
  playerRoundStake: number;
  playerWasRefundOnly: boolean;
}> = ({
  result,
  dragonSrc,
  tigerSrc,
  dragonWinGifUrl,
  tigerWinGifUrl,
  playerRoundPayout,
  playerRoundStake,
  playerWasRefundOnly,
}) => {
  const [winGifError, setWinGifError] = useState(false);

  const dragonWinGif = sanitizeSafeQrImageUrl(dragonWinGifUrl) || '/dragon.gif';
  const tigerWinGif = sanitizeSafeQrImageUrl(tigerWinGifUrl) || '/tiger.gif';
  const activeWinGif =
    result.winner === 'dragon'
      ? dragonWinGif
      : result.winner === 'tiger'
      ? tigerWinGif
      : '';

  useEffect(() => {
    setWinGifError(false);
  }, [result.period, activeWinGif]);

  const isDragon = result.winner === 'dragon';
  const isTiger = result.winner === 'tiger';
  const isTie = result.winner === 'tie';

  return (
    <motion.div
      key={`dt-winner-${result.period}`}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.2 }}
      className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm px-4"
    >
      <motion.div
        initial={{ scale: 0.9, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        exit={{ scale: 0.94, opacity: 0 }}
        transition={{ duration: 0.25 }}
        className={`relative w-full max-w-sm rounded-3xl overflow-hidden flex flex-col items-center justify-center px-5 py-6 text-center border-2 shadow-[0_24px_60px_rgba(0,0,0,0.85)] ${
          isDragon
            ? 'border-amber-300/75 bg-[radial-gradient(circle_at_center,rgba(185,21,34,0.95)_0%,rgba(45,4,8,0.97)_78%)]'
            : isTiger
            ? 'border-amber-300/75 bg-[radial-gradient(circle_at_center,rgba(6,95,70,0.95)_0%,rgba(4,34,26,0.97)_78%)]'
            : 'border-amber-200/80 bg-[radial-gradient(circle_at_center,rgba(180,83,9,0.96)_0%,rgba(36,12,4,0.98)_78%)]'
        }`}
      >
      {/* Animated Flying Gold Rupee Coin Shower */}
      {COIN_PARTICLES.map((coin) => (
        <motion.div
          key={coin.id}
          initial={{ y: -36, x: 0, opacity: 0, rotate: 0, scale: 0.7 }}
          animate={{
            y: ['-15%', '120%'],
            x: [0, coin.drift, -coin.drift * 0.6],
            opacity: [0, 1, 1, 0],
            rotate: [0, 180, 360],
            scale: [0.85, 1.05, 0.9],
          }}
          transition={{
            duration: coin.dur,
            delay: coin.delay,
            repeat: Infinity,
            ease: 'easeIn',
          }}
          style={{ left: coin.left, width: coin.size, height: coin.size }}
          className="absolute top-0 rounded-full bg-gradient-to-br from-[#FFF7C2] via-[#FBBF24] to-[#B45309] border border-amber-100 shadow-[0_0_10px_rgba(251,191,36,0.75)] flex items-center justify-center text-[10px] font-black text-[#4A1C03]"
        >
          ₹
        </motion.div>
      ))}

      {/* Expanding Flame / Lightning Aura Rings */}
      <motion.div
        animate={{ scale: [0.85, 1.3, 0.85], opacity: [0.55, 0.15, 0.55] }}
        transition={{ duration: 1.2, repeat: Infinity, ease: 'easeInOut' }}
        className={`absolute w-64 h-64 rounded-full border-2 ${
          isDragon
            ? 'border-amber-300/70 shadow-[0_0_50px_rgba(239,68,68,0.8)]'
            : isTiger
            ? 'border-amber-300/80 shadow-[0_0_50px_rgba(251,191,36,0.85)]'
            : 'border-amber-200/80 shadow-[0_0_50px_rgba(245,158,11,0.85)]'
        }`}
      />

      {/* Roaring Winner Emblem (/dragon.gif or /tiger.gif or Admin GIF, with Built-in Animated Loop Fallback) */}
      <div className="relative z-10 flex items-center justify-center">
        {activeWinGif && !winGifError ? (
          <motion.img
            src={activeWinGif}
            alt={isDragon ? 'Dragon Wins' : 'Tiger Wins'}
            referrerPolicy="no-referrer"
            onError={() => setWinGifError(true)}
            animate={{ scale: [0.96, 1.04, 0.96] }}
            transition={{ duration: 0.9, repeat: Infinity, ease: 'easeInOut' }}
            className="w-60 h-60 rounded-2xl object-contain mx-auto border-2 border-amber-300 shadow-[0_0_30px_rgba(251,191,36,0.7)] bg-black/30"
          />
        ) : isTie ? (
          <div className="flex items-center justify-center gap-2">
            <motion.div
              animate={{ x: [0, 6, 0], rotate: [-4, 2, -4] }}
              transition={{ duration: 0.7, repeat: Infinity, ease: 'easeInOut' }}
            >
              <EmblemArtwork
                side="dragon"
                src={dragonSrc}
                fallbackSrc={fireDragonArt}
                sizeClass="w-24 h-24"
                isActiveWinner
              />
            </motion.div>
            <motion.div
              animate={{ scale: [1, 1.25, 1], rotate: [0, 12, -12, 0] }}
              transition={{ duration: 0.7, repeat: Infinity }}
              className="w-10 h-10 rounded-full bg-gradient-to-b from-amber-200 to-amber-500 text-[#3B1602] flex items-center justify-center shadow-[0_0_24px_rgba(251,191,36,0.9)]"
            >
              <Swords className="w-5 h-5" />
            </motion.div>
            <motion.div
              animate={{ x: [0, -6, 0], rotate: [4, -2, 4] }}
              transition={{ duration: 0.7, repeat: Infinity, ease: 'easeInOut' }}
            >
              <EmblemArtwork
                side="tiger"
                src={tigerSrc}
                fallbackSrc={royalTigerArt}
                sizeClass="w-24 h-24"
                isActiveWinner
              />
            </motion.div>
          </div>
        ) : (
          <motion.div
            animate={{
              scale: [1, 1.1, 1.03, 1.12, 1],
              rotate: [0, -3, 3, -2, 0],
            }}
            transition={{ duration: 0.95, repeat: Infinity, ease: 'easeInOut' }}
            className="relative"
          >
            <EmblemArtwork
              side={isDragon ? 'dragon' : 'tiger'}
              src={isDragon ? dragonSrc : tigerSrc}
              fallbackSrc={isDragon ? fireDragonArt : royalTigerArt}
              sizeClass="w-48 h-48"
              isActiveWinner
            />
            {isTiger && (
              <motion.span
                animate={{ opacity: [0.3, 1, 0.3], scale: [0.9, 1.2, 0.9] }}
                transition={{ duration: 0.55, repeat: Infinity }}
                className="absolute -top-2 -right-2 w-7 h-7 rounded-full bg-amber-300 text-[#3B1602] flex items-center justify-center shadow-lg"
              >
                <Zap className="w-4 h-4 fill-current" />
              </motion.span>
            )}
          </motion.div>
        )}
      </div>

      {/* Celebratory Winner Banner */}
      <motion.div
        animate={{ scale: [1, 1.04, 1] }}
        transition={{ duration: 0.8, repeat: Infinity, ease: 'easeInOut' }}
        className={`relative z-10 mt-2.5 px-4 py-1.5 rounded-full font-black text-sm tracking-wide shadow-[0_6px_22px_rgba(0,0,0,0.45)] border ${
          isDragon
            ? 'bg-gradient-to-r from-[#DC2626] via-[#F59E0B] to-[#DC2626] text-white border-amber-200'
            : isTiger
            ? 'bg-gradient-to-r from-[#059669] via-[#FBBF24] to-[#059669] text-[#171204] border-amber-100'
            : 'bg-gradient-to-r from-[#F59E0B] via-[#FEF08A] to-[#F59E0B] text-[#3B1602] border-white'
        }`}
      >
        {isDragon
          ? '🐉 DRAGON WINS!'
          : isTiger
          ? '🐯 TIGER WINS!'
          : '⚔️ TIE! 9X PAYOUT'}
      </motion.div>

      {/* Dealt Cards Scoreline */}
      <div className="relative z-10 mt-1.5 font-mono-num tabular-nums text-[11.5px] font-extrabold text-amber-100 bg-black/45 px-3 py-1 rounded-full border border-white/15">
        Dragon {result.dragonCard.label}
        {result.dragonCard.symbol} ({result.dragonCard.rank}) vs Tiger{' '}
        {result.tigerCard.label}
        {result.tigerCard.symbol} ({result.tigerCard.rank})
      </div>

      {/* Player Payout Badge (if player placed a bet in this round) */}
      {playerRoundStake > 0 && playerRoundPayout > 0 && (
        <motion.div
          initial={{ y: 8, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          className="relative z-10 mt-2 inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full bg-emerald-400 text-[#022C22] font-mono-num tabular-nums text-xs font-black shadow-[0_0_20px_rgba(52,211,153,0.75)]"
        >
          <Trophy className="w-3.5 h-3.5" />
          <span>
            {playerWasRefundOnly
              ? `50% TIE REFUND +${formatINR(playerRoundPayout)}`
              : `YOU WON +${formatINR(playerRoundPayout)}!`}
          </span>
        </motion.div>
      )}
      </motion.div>
    </motion.div>
  );
};

export const DragonTigerGame: React.FC<DragonTigerGameProps> = ({
  nowMs,
  balance,
  siteConfig,
  history,
  userBets,
  isBlocked,
  onPlaceBet,
  onRevealRound,
}) => {
  const [selectedChip, setSelectedChip] = useState<number>(100);
  const [submittingSide, setSubmittingSide] = useState<DragonTigerSide | null>(null);
  const [revealedResult, setRevealedResult] = useState<DragonTigerRoundResult | null>(
    null
  );
  const [dragonCardOpened, setDragonCardOpened] = useState(false);
  const [tigerCardOpened, setTigerCardOpened] = useState(false);
  const [showWinnerPopup, setShowWinnerPopup] = useState(false);
  const [activeWinnerOverlay, setActiveWinnerOverlay] = useState<{
    result: DragonTigerRoundResult;
    playerRoundPayout: number;
    playerRoundStake: number;
    playerWasRefundOnly: boolean;
  } | null>(null);
  const triggeredRevealPeriodRef = useRef<string>('');
  const waitingWinnerForPeriodRef = useRef<string | null>(null);
  const betLockRef = useRef<boolean>(false);

  const periodInfo = useMemo(() => getDragonTigerPeriodInfo(nowMs), [nowMs]);
  const isBettingOpen = periodInfo.phase === 'betting';
  const isResultPhase = periodInfo.phase === 'dealing';

  const resolvedDragonArt =
    sanitizeSafeQrImageUrl(siteConfig.dragonImageUrl) || '/dragon.png';
  const resolvedTigerArt =
    sanitizeSafeQrImageUrl(siteConfig.tigerImageUrl) || '/tiger.png';

  // Find official settled result for current period from live Firestore history if available
  const historyMatchForPeriod = useMemo(
    () => history.find((r) => r.period === periodInfo.period) ?? null,
    [history, periodInfo.period]
  );

  // Trigger synchronized reveal & settlement once the round enters the 5-second Dealing Cards phase
  useEffect(() => {
    if (!isResultPhase) {
      setRevealedResult((prev) => (prev && prev.period !== periodInfo.period ? null : prev));
      return;
    }

    if (historyMatchForPeriod) {
      setRevealedResult(historyMatchForPeriod);
    }

    if (triggeredRevealPeriodRef.current === periodInfo.period) return;
    triggeredRevealPeriodRef.current = periodInfo.period;

    let cancelled = false;
    void onRevealRound(periodInfo.period).then((res) => {
      if (!cancelled && res) {
        setRevealedResult(res);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [isResultPhase, periodInfo.period, historyMatchForPeriod, onRevealRound]);

  const activeReveal = isResultPhase
    ? historyMatchForPeriod ??
      (revealedResult?.period === periodInfo.period ? revealedResult : null)
    : null;

  // Player's live stakes placed in the current active period
  const currentRoundStakes = useMemo(() => {
    let dragon = 0;
    let tiger = 0;
    let tie = 0;
    for (const b of userBets) {
      if (b.period !== periodInfo.period) continue;
      if (b.side === 'dragon') dragon += b.amount;
      else if (b.side === 'tiger') tiger += b.amount;
      else if (b.side === 'tie') tie += b.amount;
    }
    return { dragon, tiger, tie, total: dragon + tiger + tie };
  }, [userBets, periodInfo.period]);

  // Compute player's payout for the active revealed round so the celebration badge displays instantly
  const playerRevealOutcome = useMemo(() => {
    if (!activeReveal) {
      return { stake: 0, payout: 0, refundOnly: false };
    }
    let stake = 0;
    let payout = 0;
    let hadWin = false;
    let hadRefund = false;
    for (const b of userBets) {
      if (b.period !== activeReveal.period) continue;
      stake += b.amount;
      const evalRes = evaluateDragonTigerBet(b.side, b.amount, activeReveal.winner);
      payout += evalRes.payout;
      if (evalRes.status === 'won') hadWin = true;
      if (evalRes.status === 'refund') hadRefund = true;
    }
    return { stake, payout, refundOnly: !hadWin && hadRefund };
  }, [activeReveal, userBets]);

  const latestRevealSnapshotRef = useRef<{
    result: DragonTigerRoundResult | null;
    playerRoundPayout: number;
    playerRoundStake: number;
    playerWasRefundOnly: boolean;
  }>({
    result: null,
    playerRoundPayout: 0,
    playerRoundStake: 0,
    playerWasRefundOnly: false,
  });

  latestRevealSnapshotRef.current = {
    result: activeReveal,
    playerRoundPayout: playerRevealOutcome.payout,
    playerRoundStake: playerRevealOutcome.stake,
    playerWasRefundOnly: playerRevealOutcome.refundOnly,
  };

  // Sequential card reveal triggered strictly once per period: Dragon (0ms) -> Tiger (1500ms) -> Winner Popup (3200ms)
  useEffect(() => {
    if (!isResultPhase) {
      waitingWinnerForPeriodRef.current = null;
      setDragonCardOpened(false);
      setTigerCardOpened(false);
      return;
    }

    const targetPeriod = periodInfo.period;
    waitingWinnerForPeriodRef.current = null;
    setDragonCardOpened(true);
    setTigerCardOpened(false);

    const tigerTimer = window.setTimeout(() => {
      setTigerCardOpened(true);
    }, 1500);

    const winnerTimer = window.setTimeout(() => {
      const snap = latestRevealSnapshotRef.current;
      if (snap.result && snap.result.period === targetPeriod) {
        setActiveWinnerOverlay({
          result: snap.result,
          playerRoundPayout: snap.playerRoundPayout,
          playerRoundStake: snap.playerRoundStake,
          playerWasRefundOnly: snap.playerWasRefundOnly,
        });
        setShowWinnerPopup(true);
      } else {
        waitingWinnerForPeriodRef.current = targetPeriod;
      }
    }, 3200);

    return () => {
      window.clearTimeout(tigerTimer);
      window.clearTimeout(winnerTimer);
    };
  }, [isResultPhase, periodInfo.period]);

  // If the 3200ms timer elapsed while the network result was still arriving, open immediately once it resolves
  useEffect(() => {
    if (
      activeReveal &&
      waitingWinnerForPeriodRef.current === activeReveal.period
    ) {
      waitingWinnerForPeriodRef.current = null;
      setActiveWinnerOverlay({
        result: activeReveal,
        playerRoundPayout: playerRevealOutcome.payout,
        playerRoundStake: playerRevealOutcome.stake,
        playerWasRefundOnly: playerRevealOutcome.refundOnly,
      });
      setShowWinnerPopup(true);
    }
  }, [activeReveal, playerRevealOutcome]);

  // Keep WinnerCelebrationOverlay mounted and visible for 2800ms even if next period's betting countdown has started
  useEffect(() => {
    if (!showWinnerPopup || !activeWinnerOverlay) return;
    const hideTimer = window.setTimeout(() => {
      setShowWinnerPopup(false);
      setActiveWinnerOverlay(null);
    }, 2800);
    return () => {
      window.clearTimeout(hideTimer);
    };
  }, [showWinnerPopup, activeWinnerOverlay]);

  // Recent history stats (Dragon / Tiger / Tie distribution)
  const trendStats = useMemo(() => {
    const sample = history.slice(0, 20);
    if (sample.length === 0) return { dragon: 50, tiger: 45, tie: 5 };
    const d = sample.filter((r) => r.winner === 'dragon').length;
    const t = sample.filter((r) => r.winner === 'tiger').length;
    const tie = sample.filter((r) => r.winner === 'tie').length;
    return {
      dragon: Math.round((d / sample.length) * 100),
      tiger: Math.round((t / sample.length) * 100),
      tie: Math.round((tie / sample.length) * 100),
    };
  }, [history]);

  const handleZoneClick = async (side: DragonTigerSide) => {
    if (!isBettingOpen || isBlocked || betLockRef.current || submittingSide) return;
    betLockRef.current = true;
    setSubmittingSide(side);
    try {
      await onPlaceBet({
        period: periodInfo.period,
        side,
        amount: selectedChip,
      });
    } finally {
      betLockRef.current = false;
      setSubmittingSide(null);
    }
  };

  const progressPct = isBettingOpen
    ? Math.max(
        0,
        Math.min(100, (periodInfo.bettingTimeLeft / DT_BETTING_DURATION_SEC) * 100)
      )
    : 0;

  return (
    <div className="px-3.5 mt-3 space-y-3.5 pb-4">
      {/* ROYAL CASINO TABLE ARENA */}
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-b from-[#43060E] via-[#260408] to-[#130204] border border-amber-400/30 shadow-[0_12px_32px_rgba(24,4,6,0.45)] text-white p-4">
        {/* Ambient Gold Table Highlights */}
        <div
          className="pointer-events-none absolute -top-14 left-1/2 -translate-x-1/2 w-72 h-32 rounded-full bg-amber-400/12 blur-2xl"
          aria-hidden="true"
        />
        {/* Top Arena GIF Banner */}
        <div className="relative z-10 w-full rounded-xl overflow-hidden border border-amber-400/50 bg-[#240101] mb-3">
          <img
            src="/dragon-tiger-arena.gif"
            alt="Dragon vs Tiger Live Arena"
            className="w-full h-44 object-contain mx-auto"
          />
        </div>

        {/* Top Bar: Period ID + Phase + Live Countdown */}
        <div className="relative z-10 flex items-center justify-between gap-2 pb-3 border-b border-amber-300/15">
          <div>
            <div className="flex items-center gap-1.5">
              <Swords className="w-3.5 h-3.5 text-amber-300" />
              <span className="text-[11px] font-black tracking-wide text-amber-200">
                DRAGON TIGER LIVE
              </span>
            </div>
            <div className="mt-0.5 font-mono-num tabular-nums text-[11px] font-bold text-white/75">
              Period {periodInfo.period}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span
              className={`px-2.5 py-1 rounded-lg text-[10px] font-extrabold tracking-wide border ${
                isBettingOpen
                  ? 'bg-emerald-500/20 border-emerald-400/40 text-emerald-200'
                  : 'bg-amber-400/20 border-amber-300/50 text-amber-200'
              }`}
            >
              {isBettingOpen ? 'Betting Open' : 'Dealing Cards'}
            </span>

            <div
              className={`min-w-[54px] h-9 px-2.5 rounded-xl flex items-center justify-center gap-1 font-mono-num tabular-nums font-black text-base border ${
                isBettingOpen
                  ? periodInfo.bettingTimeLeft <= 5
                    ? 'bg-red-600/35 border-red-400 text-amber-200'
                    : 'bg-black/45 border-amber-300/35 text-amber-300'
                  : 'bg-amber-400 text-[#2b0603] border-amber-200'
              }`}
            >
              <Clock className="w-3.5 h-3.5 shrink-0" />
              <span>
                {String(
                  isBettingOpen ? periodInfo.bettingTimeLeft : periodInfo.timeLeft
                ).padStart(2, '0')}
                s
              </span>
            </div>
          </div>
        </div>

        {/* Smooth Betting Countdown Bar */}
        <div className="relative z-10 mt-2.5 h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
          <div
            className={`h-full rounded-full transition-all duration-700 ${
              isBettingOpen
                ? periodInfo.bettingTimeLeft <= 5
                  ? 'bg-gradient-to-r from-red-500 to-amber-400'
                  : 'bg-gradient-to-r from-emerald-400 via-amber-300 to-amber-400'
                : 'bg-amber-400'
            }`}
            style={{ width: `${isBettingOpen ? progressPct : 100}%` }}
          />
        </div>

        {/* Centerpiece Arena: Fire Dragon vs Royal Golden Tiger + 3D Cards + Celebratory Winner Overlay */}
        <div className="relative z-10 mt-4 rounded-2xl bg-black/25 border border-amber-300/15 px-2.5 py-4 min-h-[376px] flex flex-col justify-center overflow-hidden">
          <div className="flex items-center justify-between gap-2">
            <PlayingCardSlot
              label="DRAGON"
              accent="crimson"
              artworkSrc={resolvedDragonArt}
              fallbackArtworkSrc={fireDragonArt}
              card={activeReveal?.dragonCard ?? null}
              revealed={dragonCardOpened}
              isWinner={(tigerCardOpened || showWinnerPopup) && activeReveal?.winner === 'dragon'}
              isTie={(tigerCardOpened || showWinnerPopup) && activeReveal?.winner === 'tie'}
              delaySec={0}
            />

            <div className="flex flex-col items-center justify-center gap-1.5 px-1">
              <div className="w-12 h-12 rounded-full bg-gradient-to-b from-[#FFF3B0] via-[#FBBF24] to-[#B45309] p-[2px] shadow-[0_0_24px_rgba(251,191,36,0.55)]">
                <div className="w-full h-full rounded-full bg-[#240408] flex items-center justify-center font-black text-xs text-amber-300">
                  VS
                </div>
              </div>
              <span className="text-[9.5px] font-bold text-amber-200/80 text-center leading-tight">
                A=1 Low
                <br />
                K=13 High
              </span>
            </div>

            <PlayingCardSlot
              label="TIGER"
              accent="emerald"
              artworkSrc={resolvedTigerArt}
              fallbackArtworkSrc={royalTigerArt}
              card={activeReveal?.tigerCard ?? null}
              revealed={tigerCardOpened}
              isWinner={(tigerCardOpened || showWinnerPopup) && activeReveal?.winner === 'tiger'}
              isTie={(tigerCardOpened || showWinnerPopup) && activeReveal?.winner === 'tie'}
              delaySec={0}
            />
          </div>
        </div>

        {/* Status Callout Line */}
        <div className="relative z-10 mt-3 min-h-[26px] flex items-center justify-center">
          <div className="text-[11px] font-semibold text-amber-100/85 flex items-center gap-1.5">
            {isBettingOpen ? (
              <>
                <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                <span>Select a chip below &amp; tap Dragon, Tie, or Tiger</span>
              </>
            ) : (
              <>
                <Lock className="w-3.5 h-3.5 text-amber-300" />
                <span>Round locked — next betting opens in {periodInfo.timeLeft}s</span>
              </>
            )}
          </div>
        </div>

        {/* 3 BETTING ZONES (DRAGON 2x | TIE 9x | TIGER 2x) */}
        <div className="relative z-10 mt-2.5 grid grid-cols-3 gap-2">
          {/* DRAGON */}
          <button
            type="button"
            disabled={!isBettingOpen || isBlocked || Boolean(submittingSide)}
            onClick={() => void handleZoneClick('dragon')}
            className="relative rounded-2xl bg-gradient-to-b from-[#C81B22] via-[#9E111B] to-[#6E0912] border border-amber-300/45 p-3 text-center shadow-lg hover:brightness-110 active:scale-[0.97] disabled:opacity-55 disabled:cursor-not-allowed transition cursor-pointer flex flex-col items-center justify-between min-h-[104px]"
          >
            <span className="text-[10px] font-extrabold tracking-widest text-amber-200">
              2x PAYOUT
            </span>
            <span className="text-base font-black tracking-tight text-white">
              DRAGON
            </span>
            <span className="font-mono-num tabular-nums text-[10.5px] font-bold px-2 py-0.5 rounded-full bg-black/35 text-amber-200 border border-amber-300/30">
              {submittingSide === 'dragon'
                ? 'Placing...'
                : currentRoundStakes.dragon > 0
                ? `Bet ${formatINR(currentRoundStakes.dragon)}`
                : `+₹${selectedChip}`}
            </span>
          </button>

          {/* TIE */}
          <button
            type="button"
            disabled={!isBettingOpen || isBlocked || Boolean(submittingSide)}
            onClick={() => void handleZoneClick('tie')}
            className="relative rounded-2xl bg-gradient-to-b from-[#D97706] via-[#B45309] to-[#78350F] border border-amber-200/60 p-3 text-center shadow-lg hover:brightness-110 active:scale-[0.97] disabled:opacity-55 disabled:cursor-not-allowed transition cursor-pointer flex flex-col items-center justify-between min-h-[104px]"
          >
            <span className="text-[10px] font-extrabold tracking-widest text-amber-100">
              9x PAYOUT
            </span>
            <span className="text-base font-black tracking-tight text-white">
              TIE
            </span>
            <span className="font-mono-num tabular-nums text-[10.5px] font-bold px-2 py-0.5 rounded-full bg-black/35 text-amber-100 border border-amber-200/35">
              {submittingSide === 'tie'
                ? 'Placing...'
                : currentRoundStakes.tie > 0
                ? `Bet ${formatINR(currentRoundStakes.tie)}`
                : `+₹${selectedChip}`}
            </span>
          </button>

          {/* TIGER */}
          <button
            type="button"
            disabled={!isBettingOpen || isBlocked || Boolean(submittingSide)}
            onClick={() => void handleZoneClick('tiger')}
            className="relative rounded-2xl bg-gradient-to-b from-[#059669] via-[#047857] to-[#064E3B] border border-emerald-300/45 p-3 text-center shadow-lg hover:brightness-110 active:scale-[0.97] disabled:opacity-55 disabled:cursor-not-allowed transition cursor-pointer flex flex-col items-center justify-between min-h-[104px]"
          >
            <span className="text-[10px] font-extrabold tracking-widest text-emerald-100">
              2x PAYOUT
            </span>
            <span className="text-base font-black tracking-tight text-white">
              TIGER
            </span>
            <span className="font-mono-num tabular-nums text-[10.5px] font-bold px-2 py-0.5 rounded-full bg-black/35 text-emerald-100 border border-emerald-300/30">
              {submittingSide === 'tiger'
                ? 'Placing...'
                : currentRoundStakes.tiger > 0
                ? `Bet ${formatINR(currentRoundStakes.tiger)}`
                : `+₹${selectedChip}`}
            </span>
          </button>
        </div>

        {/* CHIP SELECTOR */}
        <div className="relative z-10 mt-3.5 pt-3 border-t border-white/10">
          <div className="flex items-center justify-between text-[11px] mb-2">
            <span className="font-bold text-amber-200/90">Select Chip Amount</span>
            <span className="font-mono-num tabular-nums text-white/75">
              Wallet:{' '}
              <strong className="text-amber-300">{formatINR(balance)}</strong>
            </span>
          </div>
          <div className="grid grid-cols-6 gap-1.5">
            {CHIP_VALUES.map((chip) => {
              const active = selectedChip === chip;
              return (
                <button
                  key={chip}
                  type="button"
                  onClick={() => setSelectedChip(chip)}
                  className={`h-10 rounded-xl font-mono-num tabular-nums text-[11px] font-black transition cursor-pointer active:scale-95 border ${
                    active
                      ? 'bg-gradient-to-b from-[#FFF1B8] via-[#FCD34D] to-[#F59E0B] text-[#3B1602] border-white shadow-[0_0_14px_rgba(251,191,36,0.5)] scale-[1.03]'
                      : 'bg-white/10 text-white border-white/15 hover:bg-white/15'
                  }`}
                >
                  ₹{chip >= 1000 ? `${chip / 1000}K` : chip}
                </button>
              );
            })}
          </div>
          <div className="mt-2.5 flex items-center justify-between text-[10px] text-white/65">
            <span>Tie refunds 50% of Dragon &amp; Tiger bets</span>
            {currentRoundStakes.total > 0 && (
              <span className="font-mono-num tabular-nums font-bold text-amber-300">
                Round Stake: {formatINR(currentRoundStakes.total)}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* RECENT RESULTS STRIP */}
      <div className="bg-white rounded-2xl p-3.5 border border-slate-100 shadow-[0_4px_16px_rgba(15,23,42,0.05)]">
        <div className="flex items-center justify-between gap-2 mb-2.5">
          <span className="text-xs font-extrabold text-slate-900">
            Recent Results
          </span>
          <div className="flex items-center gap-2 text-[10.5px] font-bold tabular-nums">
            <span className="text-red-600">D {trendStats.dragon}%</span>
            <span className="text-slate-300">·</span>
            <span className="text-emerald-600">T {trendStats.tiger}%</span>
            <span className="text-slate-300">·</span>
            <span className="text-amber-600">Tie {trendStats.tie}%</span>
          </div>
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {history.slice(0, 18).map((item) => (
            <div
              key={item.period}
              title={`${item.period}: D ${item.dragonCard.label}${item.dragonCard.symbol} vs T ${item.tigerCard.label}${item.tigerCard.symbol}`}
              className={`shrink-0 w-8 h-8 rounded-full font-black text-[11px] flex items-center justify-center shadow-xs ${
                item.winner === 'dragon'
                  ? 'bg-gradient-to-b from-[#EF4444] to-[#B91C1C] text-white'
                  : item.winner === 'tiger'
                  ? 'bg-gradient-to-b from-[#10B981] to-[#047857] text-white'
                  : 'bg-gradient-to-b from-[#F59E0B] to-[#B45309] text-white text-[10px]'
              }`}
            >
              {item.winner === 'dragon'
                ? 'D'
                : item.winner === 'tiger'
                ? 'T'
                : 'Tie'}
            </div>
          ))}
        </div>
      </div>

      {/* MY DRAGON TIGER BETS HISTORY */}
      <div className="bg-white rounded-2xl p-3.5 border border-slate-100 shadow-[0_4px_16px_rgba(15,23,42,0.05)]">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-1.5">
            <History className="w-4 h-4 text-[#E52B2B]" />
            <h3 className="text-xs font-extrabold text-slate-900">
              My Dragon Tiger Bets
            </h3>
          </div>
          <span className="font-mono-num tabular-nums text-[10.5px] font-bold text-slate-400">
            {userBets.length} {userBets.length === 1 ? 'bet' : 'bets'}
          </span>
        </div>

        {userBets.length === 0 ? (
          <div className="py-7 text-center text-xs text-slate-400">
            No Dragon Tiger bets placed yet. Select a chip and tap Dragon, Tie, or Tiger
            above!
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {userBets.slice(0, 20).map((b) => {
              const sideColor =
                b.side === 'dragon'
                  ? 'bg-red-50 text-red-700 border-red-200'
                  : b.side === 'tiger'
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : 'bg-amber-50 text-amber-800 border-amber-200';
              return (
                <div
                  key={b.id}
                  className="py-2.5 flex items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`px-2 py-0.5 rounded-md border text-[10px] font-extrabold uppercase ${sideColor}`}
                      >
                        {b.side}
                      </span>
                      <span className="font-mono-num tabular-nums text-[11px] font-bold text-slate-700 truncate">
                        {b.period}
                      </span>
                    </div>
                    <div className="mt-1 text-[10.5px] text-slate-500 flex items-center gap-2">
                      <span className="font-mono-num tabular-nums">
                        Stake: {formatINR(b.amount)}
                      </span>
                      {b.dragonCard && b.tigerCard && (
                        <span className="font-mono-num tabular-nums font-semibold text-slate-600">
                          D:{b.dragonCard.label}
                          {b.dragonCard.symbol} vs T:{b.tigerCard.label}
                          {b.tigerCard.symbol}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    {b.status === 'pending' ? (
                      <span className="text-[11px] font-extrabold text-amber-600">
                        Pending
                      </span>
                    ) : b.status === 'won' ? (
                      <div>
                        <div className="font-mono-num tabular-nums text-xs font-black text-emerald-600">
                          +{formatINR(b.payout)}
                        </div>
                        <div className="text-[10px] font-bold text-emerald-600/80">
                          Won
                        </div>
                      </div>
                    ) : b.status === 'refund' ? (
                      <div>
                        <div className="font-mono-num tabular-nums text-xs font-black text-amber-600">
                          +{formatINR(b.payout)}
                        </div>
                        <div className="text-[10px] font-bold text-amber-600">
                          50% Tie Refund
                        </div>
                      </div>
                    ) : (
                      <div>
                        <div className="font-mono-num tabular-nums text-xs font-black text-red-500">
                          -{formatINR(b.amount)}
                        </div>
                        <div className="text-[10px] font-bold text-slate-400">
                          Lost
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* GIF-Style Animated Celebratory Winner Overlay (Full-Screen Fixed Above Arena) */}
      <AnimatePresence>
        {showWinnerPopup && activeWinnerOverlay && (
          <WinnerCelebrationOverlay
            result={activeWinnerOverlay.result}
            dragonSrc={resolvedDragonArt}
            tigerSrc={resolvedTigerArt}
            dragonWinGifUrl={siteConfig.dragonWinGifUrl}
            tigerWinGifUrl={siteConfig.tigerWinGifUrl}
            playerRoundPayout={activeWinnerOverlay.playerRoundPayout}
            playerRoundStake={activeWinnerOverlay.playerRoundStake}
            playerWasRefundOnly={activeWinnerOverlay.playerWasRefundOnly}
          />
        )}
      </AnimatePresence>
    </div>
  );
};

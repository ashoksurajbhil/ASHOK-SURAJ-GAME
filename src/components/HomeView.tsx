import React, { useState } from 'react';
import {
  ArrowLeft,
  ChevronRight,
  Clock,
  Crown,
  Flame,
  Gamepad2,
  Shield,
  Sparkles,
  Swords,
  Trophy,
} from 'lucide-react';
import {
  BetSelection,
  DragonTigerBet,
  DragonTigerControlState,
  DragonTigerRoundResult,
  DragonTigerSide,
  GameModeId,
  HomeGameId,
  Language,
  PromoBannerTarget,
  RoundResult,
  SiteConfig,
  UserAccount,
  UserBet,
} from '../types/game';
import { sanitizeSafeQrImageUrl } from '../utils/security';
import { getDragonTigerPeriodInfo } from '../utils/dragonTiger';
import { WalletHeader } from './WalletHeader';
import { HomePromoSlider } from './HomePromoSlider';
import { GameModeTabs } from './GameModeTabs';
import { PeriodBanner } from './PeriodBanner';
import { BettingBoard } from './BettingBoard';
import { HistorySection } from './HistorySection';
import { DragonTigerGame } from './DragonTigerGame';

import wingoBallsArt from '../assets/images/wingo_lottery_balls_1796839736135.jpg';
import fireDragonArt from '../assets/images/fire_dragon_emblem_1796839736245.jpg';
import royalTigerArt from '../assets/images/royal_golden_tiger_1796839737206.jpg';

interface HomeViewProps {
  currentUser: UserAccount;
  siteConfig: SiteConfig;
  language: Language;
  soundEnabled: boolean;
  marqueeItems: string[];
  isAdmin: boolean;
  pendingRequestsCount: number;
  selectedGame: HomeGameId;
  onSelectGame: (game: HomeGameId) => void;
  nowMs: number;
  // WinGo props
  activeMode: GameModeId;
  activePeriod: string;
  activeTimeLeft: number;
  activeModeHistory: RoundResult[];
  activeWaitingPeriod: string | null;
  quickMultiplier: number;
  activeRoundBets: UserBet[];
  currentUserBets: UserBet[];
  onSelectMode: (mode: GameModeId) => void;
  onSelectMultiplier: (m: number) => void;
  onLockedAttempt: (reason: 'countdown' | 'waiting') => void;
  onOpenBetSlip: (sel: BetSelection) => void;
  onOpenHowToPlay: () => void;
  onOpenMyHistory: () => void;
  // Dragon Tiger props
  dragonTigerState: DragonTigerControlState;
  dragonTigerUserBets: DragonTigerBet[];
  onPlaceDragonTigerBet: (params: {
    period: string;
    side: DragonTigerSide;
    amount: number;
  }) => Promise<boolean>;
  onRevealDragonTigerRound: (period: string) => Promise<DragonTigerRoundResult | null>;
  // Header & Promo actions
  onOpenAdminPanel: () => void;
  onToggleSound: () => void;
  onToggleLanguage: () => void;
  onRefreshBalance: () => void;
  onOpenDeposit: () => void;
  onOpenWithdraw: () => void;
  onSelectPromoTarget: (target: PromoBannerTarget) => void;
}

export const HomeView: React.FC<HomeViewProps> = ({
  currentUser,
  siteConfig,
  language,
  soundEnabled,
  marqueeItems,
  isAdmin,
  pendingRequestsCount,
  selectedGame,
  onSelectGame,
  nowMs,
  activeMode,
  activePeriod,
  activeTimeLeft,
  activeModeHistory,
  activeWaitingPeriod,
  quickMultiplier,
  activeRoundBets,
  currentUserBets,
  onSelectMode,
  onSelectMultiplier,
  onLockedAttempt,
  onOpenBetSlip,
  onOpenHowToPlay,
  onOpenMyHistory,
  dragonTigerState,
  dragonTigerUserBets,
  onPlaceDragonTigerBet,
  onRevealDragonTigerRound,
  onOpenAdminPanel,
  onToggleSound,
  onToggleLanguage,
  onRefreshBalance,
  onOpenDeposit,
  onOpenWithdraw,
  onSelectPromoTarget,
}) => {
  const [wingoImgErr, setWingoImgErr] = useState(false);
  const [dragonImgErr, setDragonImgErr] = useState(false);
  const [tigerImgErr, setTigerImgErr] = useState(false);

  const dtClock = getDragonTigerPeriodInfo(nowMs);
  const customDragonImg = sanitizeSafeQrImageUrl(siteConfig.dragonImageUrl);
  const customTigerImg = sanitizeSafeQrImageUrl(siteConfig.tigerImageUrl);
  const resolvedDragonImg = !dragonImgErr ? customDragonImg || fireDragonArt : '';
  const resolvedTigerImg = !tigerImgErr ? customTigerImg || royalTigerArt : '';

  return (
    <main className="pb-6">
      {/* Persistent Royal Wallet Header + Admin Dashboard Card (strict 9571157445 only) */}
      <WalletHeader
        siteName={siteConfig.siteName}
        balance={currentUser.balance}
        language={language}
        soundEnabled={soundEnabled}
        marqueeItems={marqueeItems}
        isAdmin={isAdmin}
        pendingRequestsCount={pendingRequestsCount}
        onOpenAdminPanel={onOpenAdminPanel}
        onToggleSound={onToggleSound}
        onToggleLanguage={onToggleLanguage}
        onRefreshBalance={onRefreshBalance}
        onOpenDeposit={onOpenDeposit}
        onOpenWithdraw={onOpenWithdraw}
      />

      {/* Home Promotional Banners Slider */}
      <HomePromoSlider
        siteConfig={siteConfig}
        onSelectTarget={onSelectPromoTarget}
      />

      {/* MODE 1: ALL GAMES LOBBY LAUNCHER (NEVER MOUNTS BOTH GAMES AT ONCE) */}
      {selectedGame === 'lobby' && (
        <section className="px-3.5 mt-4 space-y-3.5" aria-label="All Games">
          <div className="flex items-center justify-between px-0.5">
            <div className="flex items-center gap-2">
              <span className="w-7 h-7 rounded-xl bg-gradient-to-br from-[#C81B22] to-[#E53935] text-amber-200 flex items-center justify-center shadow-xs">
                <Gamepad2 className="w-4 h-4" />
              </span>
              <div>
                <h2 className="text-[15px] font-black tracking-tight text-slate-900 leading-none">
                  All Games
                </h2>
                <p className="text-[10.5px] font-semibold text-slate-500 mt-0.5">
                  Choose a live room to play instantly
                </p>
              </div>
            </div>
            <span className="text-[11px] font-bold text-slate-400">
              2 Live Rooms
            </span>
          </div>

          {/* 2 Separate, Richly Styled Game Launcher Cards */}
          <div className="grid grid-cols-1 gap-3.5">
            {/* CARD 1: WINGO LOTTERY */}
            <div className="group relative overflow-hidden rounded-[22px] bg-gradient-to-br from-[#7A0914] via-[#B91522] to-[#E53935] border border-amber-300/45 shadow-[0_10px_28px_rgba(185,21,34,0.28)] text-white">
              {/* Top Visual Artwork Strip */}
              <div className="relative h-36 w-full overflow-hidden bg-[#42050B]">
                {!wingoImgErr ? (
                  <img
                    src={wingoBallsArt}
                    alt="WinGo Lottery Balls"
                    referrerPolicy="no-referrer"
                    onError={() => setWingoImgErr(true)}
                    className="w-full h-full object-cover object-center group-hover:scale-[1.03] transition-transform duration-300"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center gap-3 bg-gradient-to-br from-[#8E0E1A] to-[#4A050B]">
                    {[
                      { n: '1', bg: 'from-emerald-400 to-emerald-600' },
                      { n: '0', bg: 'from-red-500 via-purple-500 to-purple-700' },
                      { n: '5', bg: 'from-emerald-400 via-purple-500 to-purple-700' },
                      { n: '8', bg: 'from-red-400 to-red-600' },
                    ].map((b) => (
                      <div
                        key={b.n}
                        className={`w-12 h-12 rounded-full bg-gradient-to-br ${b.bg} border-2 border-amber-200/80 shadow-lg flex items-center justify-center font-mono-num font-black text-lg text-white`}
                      >
                        {b.n}
                      </div>
                    ))}
                  </div>
                )}

                {/* Contrast Scrim */}
                <div
                  className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#6E0912] via-[#6E0912]/25 to-black/25"
                  aria-hidden="true"
                />

                {/* Top Badges */}
                <div className="absolute top-3 inset-x-3 flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-black/55 backdrop-blur-md border border-amber-300/45 text-[10.5px] font-extrabold text-amber-200">
                    <Sparkles className="w-3 h-3 text-amber-300" />
                    <span>30s • 1m • 3m • 5m</span>
                  </span>

                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-300 text-[#3B1602] font-mono-num tabular-nums text-[10.5px] font-black shadow-sm">
                    <Clock className="w-3 h-3" />
                    <span>{String(activeTimeLeft).padStart(2, '0')}s</span>
                  </span>
                </div>
              </div>

              {/* Card Body & Play Button */}
              <div className="p-4 pt-2.5 flex items-end justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-[10px] font-extrabold tracking-[0.1em] text-amber-200/95 uppercase">
                    Color &amp; Number Prediction
                  </div>
                  <h3 className="mt-0.5 text-lg font-black tracking-tight leading-tight text-white">
                    WinGo Lottery
                  </h3>
                  <p className="mt-1 text-[11.5px] text-white/85 leading-snug">
                    Predict Green, Red, Violet, Big/Small or exact 0–9 with instant 2x to 9x payouts.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => onSelectGame('wingo')}
                  className="shrink-0 h-11 px-4 rounded-xl bg-gradient-to-b from-[#FFF1B8] via-[#FCD34D] to-[#F59E0B] hover:brightness-105 active:scale-95 text-[#3B1602] font-black text-xs shadow-[0_6px_18px_rgba(251,191,36,0.4)] flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
                >
                  <Trophy className="w-4 h-4 shrink-0" />
                  <span>Play WinGo</span>
                  <ChevronRight className="w-3.5 h-3.5 shrink-0" />
                </button>
              </div>
            </div>

            {/* CARD 2: DRAGON TIGER LIVE */}
            <div className="group relative overflow-hidden rounded-[22px] bg-gradient-to-br from-[#3C050C] via-[#1B121C] to-[#054030] border border-amber-300/45 shadow-[0_10px_28px_rgba(12,18,24,0.34)] text-white">
              {/* Split Fire Dragon vs Royal Golden Tiger Artwork Header */}
              <div className="relative h-36 w-full overflow-hidden grid grid-cols-2 bg-[#160306]">
                {/* Left: Fire Dragon */}
                <div className="relative h-full overflow-hidden border-r border-amber-300/20">
                  {resolvedDragonImg ? (
                    <img
                      src={resolvedDragonImg}
                      alt="Fire Dragon"
                      referrerPolicy="no-referrer"
                      onError={() => setDragonImgErr(true)}
                      className="w-full h-full object-cover object-center group-hover:scale-[1.04] transition-transform duration-300"
                    />
                  ) : (
                    <div className="w-full h-full bg-gradient-to-br from-[#8E0E1A] to-[#3B0309] flex items-center justify-center">
                      <Flame className="w-12 h-12 text-amber-300" />
                    </div>
                  )}
                  <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#24040A]/90 via-transparent to-black/30" />
                  <span className="absolute bottom-2 left-3 text-[10px] font-black tracking-[0.14em] text-amber-200 drop-shadow">
                    DRAGON
                  </span>
                </div>

                {/* Right: Royal Golden Tiger */}
                <div className="relative h-full overflow-hidden">
                  {resolvedTigerImg ? (
                    <img
                      src={resolvedTigerImg}
                      alt="Royal Golden Tiger"
                      referrerPolicy="no-referrer"
                      onError={() => setTigerImgErr(true)}
                      className="w-full h-full object-cover object-center group-hover:scale-[1.04] transition-transform duration-300"
                    />
                  ) : (
                    <div className="w-full h-full bg-gradient-to-br from-[#065F46] to-[#022C22] flex items-center justify-center">
                      <Shield className="w-12 h-12 text-emerald-200" />
                    </div>
                  )}
                  <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#042E22]/90 via-transparent to-black/30" />
                  <span className="absolute bottom-2 right-3 text-[10px] font-black tracking-[0.14em] text-emerald-200 drop-shadow">
                    TIGER
                  </span>
                </div>

                {/* Center Glowing VS Emblem */}
                <div className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-11 h-11 rounded-full bg-gradient-to-b from-[#FFF3B0] via-[#FBBF24] to-[#B45309] p-[2px] shadow-[0_0_24px_rgba(251,191,36,0.65)]">
                  <div className="w-full h-full rounded-full bg-[#1C0408] flex items-center justify-center font-black text-xs text-amber-300">
                    VS
                  </div>
                </div>

                {/* Top Badges */}
                <div className="absolute top-3 inset-x-3 flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-black/60 backdrop-blur-md border border-amber-300/45 text-[10.5px] font-extrabold text-amber-200">
                    <Crown className="w-3 h-3 text-amber-300" />
                    <span>30s Live • 2x / 9x Payout</span>
                  </span>

                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-400 text-[#03251B] font-mono-num tabular-nums text-[10.5px] font-black shadow-sm">
                    <Clock className="w-3 h-3" />
                    <span>{String(dtClock.timeLeft).padStart(2, '0')}s</span>
                  </span>
                </div>
              </div>

              {/* Card Body & Play Button */}
              <div className="p-4 pt-3 flex items-end justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-[10px] font-extrabold tracking-[0.1em] text-emerald-200/95 uppercase">
                    Royal 52-Card Live Arena
                  </div>
                  <h3 className="mt-0.5 text-lg font-black tracking-tight leading-tight text-white">
                    Dragon Tiger Live
                  </h3>
                  <p className="mt-1 text-[11.5px] text-white/85 leading-snug">
                    High card wins (A=1 to K=13). 2x Dragon/Tiger, 50% Tie refund &amp; 9x Tie jackpot.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => onSelectGame('dragontiger')}
                  className="shrink-0 h-11 px-3.5 rounded-xl bg-gradient-to-b from-[#FFF1B8] via-[#FCD34D] to-[#F59E0B] hover:brightness-105 active:scale-95 text-[#3B1602] font-black text-xs shadow-[0_6px_18px_rgba(251,191,36,0.4)] flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
                >
                  <Swords className="w-4 h-4 shrink-0" />
                  <span>Play Dragon Tiger</span>
                </button>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* ACTIVE GAME TOP NAVIGATION BAR ("← All Games" + Quick Switcher) */}
      {selectedGame !== 'lobby' && (
        <div className="px-3.5 mt-3">
          <div className="bg-white rounded-2xl p-1.5 border border-slate-200/90 shadow-xs flex items-center justify-between gap-1.5">
            <button
              type="button"
              onClick={() => onSelectGame('lobby')}
              className="h-9 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 active:scale-95 text-slate-800 text-xs font-extrabold inline-flex items-center gap-1.5 transition cursor-pointer shrink-0 whitespace-nowrap"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>All Games</span>
            </button>

            <div className="grid grid-cols-2 gap-1 flex-1">
              <button
                type="button"
                onClick={() => onSelectGame('wingo')}
                className={`h-9 px-2.5 rounded-xl text-[11.5px] font-extrabold inline-flex items-center justify-center gap-1.5 transition cursor-pointer whitespace-nowrap ${
                  selectedGame === 'wingo'
                    ? 'bg-gradient-to-r from-[#C81B22] to-[#E53935] text-white shadow-xs'
                    : 'text-slate-600 hover:bg-slate-50'
                }`}
              >
                <Trophy className="w-3.5 h-3.5 shrink-0" />
                <span>WinGo</span>
              </button>

              <button
                type="button"
                onClick={() => onSelectGame('dragontiger')}
                className={`h-9 px-2.5 rounded-xl text-[11.5px] font-extrabold inline-flex items-center justify-center gap-1.5 transition cursor-pointer whitespace-nowrap ${
                  selectedGame === 'dragontiger'
                    ? 'bg-gradient-to-r from-[#5E0912] to-[#065F46] text-amber-200 shadow-xs'
                    : 'text-slate-600 hover:bg-slate-50'
                }`}
              >
                <Swords className="w-3.5 h-3.5 shrink-0" />
                <span>Dragon Tiger</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODE 2: WINGO LOTTERY ONLY */}
      {selectedGame === 'wingo' && (
        <>
          <GameModeTabs activeMode={activeMode} onSelectMode={onSelectMode} />

          <PeriodBanner
            mode={activeMode}
            period={activePeriod}
            timeLeft={activeTimeLeft}
            recentResults={activeModeHistory}
            waitingPeriod={activeWaitingPeriod}
            language={language}
            onOpenHowToPlay={onOpenHowToPlay}
          />

          <BettingBoard
            timeLeft={activeTimeLeft}
            waitingPeriod={activeWaitingPeriod}
            selectedMultiplier={quickMultiplier}
            onSelectMultiplier={onSelectMultiplier}
            onLockedAttempt={onLockedAttempt}
            onOpenBetSlip={onOpenBetSlip}
            activeRoundBets={activeRoundBets}
            language={language}
          />

          <HistorySection
            activeMode={activeMode}
            history={activeModeHistory}
            waitingPeriod={activeWaitingPeriod}
            userBets={currentUserBets}
            language={language}
            onOpenMyHistory={onOpenMyHistory}
          />
        </>
      )}

      {/* MODE 3: DRAGON TIGER LIVE ONLY */}
      {selectedGame === 'dragontiger' && (
        <DragonTigerGame
          nowMs={nowMs}
          balance={currentUser.balance}
          siteConfig={siteConfig}
          history={dragonTigerState.history}
          userBets={dragonTigerUserBets}
          isBlocked={currentUser.status === 'blocked'}
          onPlaceBet={onPlaceDragonTigerBet}
          onRevealRound={onRevealDragonTigerRound}
        />
      )}
    </main>
  );
};

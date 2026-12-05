import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { CheckCircle2, Info } from 'lucide-react';
import {
  ActivityState,
  BetSelection,
  GameModeId,
  NavTab,
  ResultPopupData,
  RoundResult,
  UserBet,
  UserSettings,
  WalletTransaction,
} from './types/game';
import {
  evaluateBet,
  formatINR,
  GAME_MODES,
  generateRoundResult,
  getPeriodInfoForTime,
  INITIAL_BALANCE,
  INITIAL_MARQUEE_WINNERS,
  MODE_MAP,
  PLATFORM_FEE_RATE,
  seedInitialHistory,
} from './utils/gameLogic';
import { soundEngine } from './utils/sound';
import { WalletHeader } from './components/WalletHeader';
import { GameModeTabs } from './components/GameModeTabs';
import { PeriodBanner } from './components/PeriodBanner';
import { BettingBoard } from './components/BettingBoard';
import { HistorySection } from './components/HistorySection';
import { BetSlipModal } from './components/BetSlipModal';
import { ResultModal } from './components/ResultModal';
import { HowToPlayModal } from './components/HowToPlayModal';
import { DepositWithdrawModal } from './components/DepositWithdrawModal';
import { ActivityView } from './components/ActivityView';
import { PromotionView } from './components/PromotionView';
import { WalletView } from './components/WalletView';
import { AccountView } from './components/AccountView';
import { BottomNav } from './components/BottomNav';

const STORAGE_KEY = 'wingo_pro_state_v1';

interface PersistedState {
  balance: number;
  historyByMode: Record<GameModeId, RoundResult[]>;
  userBets: UserBet[];
  transactions: WalletTransaction[];
  activity: ActivityState;
  settings: UserSettings;
}

function createDefaultSettings(): UserSettings {
  const randomUid = String(100000 + Math.floor(Math.random() * 899999));
  return {
    soundEnabled: true,
    language: 'en',
    autoCloseResult: true,
    nickname: 'Player_' + randomUid.slice(-4),
    uid: randomUid,
    inviteCode: 'WG' + randomUid.slice(-6),
  };
}

function createInitialState(): PersistedState {
  const now = Date.now();
  return {
    balance: INITIAL_BALANCE,
    historyByMode: seedInitialHistory(now),
    userBets: [],
    transactions: [
      {
        id: 'tx-welcome',
        type: 'bonus',
        amount: INITIAL_BALANCE,
        balanceAfter: INITIAL_BALANCE,
        title: 'Demo Wallet Initialized',
        subtitle: 'Virtual starting credit',
        timestamp: now,
      },
    ],
    activity: {
      checkInStreak: 0,
      lastCheckInDate: null,
      claimedMissions: [],
    },
    settings: createDefaultSettings(),
  };
}

function loadState(): PersistedState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createInitialState();
    const parsed = JSON.parse(raw) as Partial<PersistedState>;
    const fallback = createInitialState();
    return {
      balance:
        typeof parsed.balance === 'number' && Number.isFinite(parsed.balance)
          ? parsed.balance
          : fallback.balance,
      historyByMode:
        parsed.historyByMode &&
        parsed.historyByMode['30s']?.length &&
        parsed.historyByMode['1m']?.length &&
        parsed.historyByMode['3m']?.length &&
        parsed.historyByMode['5m']?.length
          ? parsed.historyByMode
          : fallback.historyByMode,
      userBets: Array.isArray(parsed.userBets) ? parsed.userBets : [],
      transactions: Array.isArray(parsed.transactions)
        ? parsed.transactions
        : fallback.transactions,
      activity: parsed.activity ?? fallback.activity,
      settings: { ...fallback.settings, ...(parsed.settings ?? {}) },
    };
  } catch {
    return createInitialState();
  }
}

interface ToastMessage {
  id: number;
  text: string;
  tone: 'success' | 'info';
}

export default function App() {
  const [state, setState] = useState<PersistedState>(() => loadState());
  const [navTab, setNavTab] = useState<NavTab>('home');
  const [activeMode, setActiveMode] = useState<GameModeId>('1m');
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [quickMultiplier, setQuickMultiplier] = useState<number>(1);
  const [betSelection, setBetSelection] = useState<BetSelection | null>(null);
  const [howToPlayOpen, setHowToPlayOpen] = useState<boolean>(false);
  const [walletModalMode, setWalletModalMode] = useState<'deposit' | 'withdraw' | null>(null);
  const [resultPopup, setResultPopup] = useState<ResultPopupData | null>(null);
  const [marqueeItems, setMarqueeItems] = useState<string[]>(INITIAL_MARQUEE_WINNERS);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const toastTimerRef = useRef<number | null>(null);
  const lastPeriodMapRef = useRef<Record<GameModeId, string>>({
    '30s': getPeriodInfoForTime('30s', Date.now()).period,
    '1m': getPeriodInfoForTime('1m', Date.now()).period,
    '3m': getPeriodInfoForTime('3m', Date.now()).period,
    '5m': getPeriodInfoForTime('5m', Date.now()).period,
  });

  // Sync audio preference
  useEffect(() => {
    soundEngine.setEnabled(state.settings.soundEnabled);
  }, [state.settings.soundEnabled]);

  // Persist state to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage quota errors
    }
  }, [state]);

  const showToast = useCallback((text: string, tone: 'success' | 'info' = 'success') => {
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    const id = Date.now();
    setToast({ id, text, tone });
    toastTimerRef.current = window.setTimeout(() => {
      setToast((curr) => (curr?.id === id ? null : curr));
    }, 2600);
  }, []);

  // Compute live period info for active mode
  const activePeriodInfo = useMemo(
    () => getPeriodInfoForTime(activeMode, nowMs),
    [activeMode, nowMs]
  );

  // Auto-close bet slip if active mode enters final 5-second lock
  useEffect(() => {
    if (activePeriodInfo.timeLeft <= 5 && betSelection) {
      setBetSelection(null);
    }
  }, [activePeriodInfo.timeLeft, betSelection]);

  // Play countdown tick sound during final 5 seconds on Home tab
  const prevTickSecRef = useRef<number>(-1);
  useEffect(() => {
    const tl = activePeriodInfo.timeLeft;
    if (navTab === 'home' && tl <= 5 && tl > 0 && prevTickSecRef.current !== tl) {
      prevTickSecRef.current = tl;
      soundEngine.playTick(tl <= 2);
    } else if (tl > 5) {
      prevTickSecRef.current = -1;
    }
  }, [activePeriodInfo.timeLeft, navTab]);

  // Master 1-second synchronized multi-mode timer & round settlement engine
  useEffect(() => {
    const interval = window.setInterval(() => {
      const currentNow = Date.now();
      setNowMs(currentNow);

      const rolledModes: { mode: GameModeId; finishedPeriod: string }[] = [];

      for (const cfg of GAME_MODES) {
        const info = getPeriodInfoForTime(cfg.id, currentNow);
        const prevPeriod = lastPeriodMapRef.current[cfg.id];
        if (info.period !== prevPeriod) {
          rolledModes.push({ mode: cfg.id, finishedPeriod: prevPeriod });
          lastPeriodMapRef.current[cfg.id] = info.period;
        }
      }

      if (rolledModes.length > 0) {
        let popupToShow: ResultPopupData | null = null;
        const newMarqueeWins: string[] = [];

        setState((prev) => {
          let nextBalance = prev.balance;
          const nextHistory = { ...prev.historyByMode };
          let nextBets = [...prev.userBets];
          const newTxs: WalletTransaction[] = [];

          for (const { mode, finishedPeriod } of rolledModes) {
            // Avoid duplicate results for the same period
            const existingList = nextHistory[mode] ?? [];
            const alreadyExists = existingList.some((r) => r.period === finishedPeriod);
            const roundResult = alreadyExists
              ? existingList.find((r) => r.period === finishedPeriod)!
              : generateRoundResult(mode, finishedPeriod, currentNow);

            if (!alreadyExists) {
              nextHistory[mode] = [roundResult, ...existingList].slice(0, 100);
            }

            // Find all pending bets for this mode & period (or any older stale period of this mode)
            const matchingPending = nextBets.filter(
              (b) =>
                b.status === 'pending' &&
                b.mode === mode &&
                b.period <= finishedPeriod
            );

            if (matchingPending.length > 0) {
              let roundTotalBet = 0;
              let roundTotalPayout = 0;

              nextBets = nextBets.map((bet) => {
                if (
                  bet.status === 'pending' &&
                  bet.mode === mode &&
                  bet.period <= finishedPeriod
                ) {
                  const settled = evaluateBet(bet, roundResult);
                  roundTotalBet += settled.totalAmount;
                  roundTotalPayout += settled.payout;
                  return settled;
                }
                return bet;
              });

              if (roundTotalPayout > 0) {
                nextBalance = Number((nextBalance + roundTotalPayout).toFixed(2));
                newTxs.push({
                  id: `tx-win-${mode}-${finishedPeriod}-${Math.random().toString(36).slice(2, 6)}`,
                  type: 'win',
                  amount: roundTotalPayout,
                  balanceAfter: nextBalance,
                  title: `WinGo ${MODE_MAP[mode].shortLabel} Payout`,
                  subtitle: `Period ${finishedPeriod} · Result ${roundResult.number}`,
                  timestamp: currentNow,
                });
                newMarqueeWins.push(
                  `You (${prev.settings.nickname}) won ${formatINR(roundTotalPayout)} in ${MODE_MAP[mode].label}`
                );
              }

              const netProfit = Number((roundTotalPayout - roundTotalBet).toFixed(2));
              popupToShow = {
                period: finishedPeriod,
                mode,
                result: roundResult,
                totalBet: roundTotalBet,
                totalPayout: roundTotalPayout,
                netProfit,
                isWin: roundTotalPayout > 0,
                betsCount: matchingPending.length,
              };
            }
          }

          return {
            ...prev,
            balance: nextBalance,
            historyByMode: nextHistory,
            userBets: nextBets,
            transactions:
              newTxs.length > 0
                ? [...newTxs, ...prev.transactions].slice(0, 100)
                : prev.transactions,
          };
        });

        if (newMarqueeWins.length > 0) {
          setMarqueeItems((prev) => [...newMarqueeWins, ...prev].slice(0, 10));
        }

        if (popupToShow) {
          const finalPopup = popupToShow as ResultPopupData;
          setResultPopup(finalPopup);
          if (finalPopup.isWin) {
            soundEngine.playWin();
          } else {
            soundEngine.playLoss();
          }
        }
      }
    }, 1000);

    return () => window.clearInterval(interval);
  }, []);

  // Handlers
  const handleConfirmBet = useCallback(
    ({
      selection,
      unitAmount,
      quantity,
      multiplier,
    }: {
      selection: BetSelection;
      unitAmount: number;
      quantity: number;
      multiplier: number;
    }) => {
      const currentInfo = getPeriodInfoForTime(activeMode, Date.now());
      if (currentInfo.timeLeft <= 5) {
        showToast('Betting is locked for the final 5 seconds.', 'info');
        setBetSelection(null);
        return;
      }

      const totalAmount = unitAmount * quantity * multiplier;
      if (totalAmount > state.balance) {
        showToast('Insufficient wallet balance.', 'info');
        return;
      }

      const fee = Number((totalAmount * PLATFORM_FEE_RATE).toFixed(2));
      const contractAmount = Number((totalAmount - fee).toFixed(2));
      const now = Date.now();
      const orderNumber = `WG${now}${Math.floor(100 + Math.random() * 900)}`;

      const newBet: UserBet = {
        id: `bet-${now}-${Math.random().toString(36).slice(2, 7)}`,
        orderNumber,
        period: currentInfo.period,
        mode: activeMode,
        selection,
        unitAmount,
        quantity,
        multiplier,
        totalAmount,
        fee,
        contractAmount,
        status: 'pending',
        payout: 0,
        netProfit: 0,
        createdAt: now,
      };

      setState((prev) => {
        const nextBalance = Number((prev.balance - totalAmount).toFixed(2));
        const tx: WalletTransaction = {
          id: `tx-bet-${now}`,
          type: 'bet',
          amount: -totalAmount,
          balanceAfter: nextBalance,
          title: `Bet on ${selection.label}`,
          subtitle: `${MODE_MAP[activeMode].label} · ${currentInfo.period}`,
          timestamp: now,
        };
        return {
          ...prev,
          balance: nextBalance,
          userBets: [newBet, ...prev.userBets].slice(0, 120),
          transactions: [tx, ...prev.transactions].slice(0, 100),
        };
      });

      soundEngine.playBetConfirm();
      setBetSelection(null);
      showToast(`Bet placed: ${formatINR(totalAmount)} on ${selection.label}`);
    },
    [activeMode, state.balance, showToast]
  );

  const handleDepositWithdraw = useCallback(
    (type: 'deposit' | 'withdraw', amount: number) => {
      const now = Date.now();
      setState((prev) => {
        const delta = type === 'deposit' ? amount : -amount;
        const nextBalance = Number(Math.max(0, prev.balance + delta).toFixed(2));
        const tx: WalletTransaction = {
          id: `tx-${type}-${now}`,
          type,
          amount: delta,
          balanceAfter: nextBalance,
          title: type === 'deposit' ? 'Virtual Deposit' : 'Virtual Withdraw',
          subtitle: 'Instant demo transfer',
          timestamp: now,
        };
        return {
          ...prev,
          balance: nextBalance,
          transactions: [tx, ...prev.transactions].slice(0, 100),
        };
      });
      soundEngine.playBetConfirm();
      showToast(
        type === 'deposit'
          ? `Deposited ${formatINR(amount)} to demo wallet`
          : `Withdrew ${formatINR(amount)} from demo wallet`
      );
    },
    [showToast]
  );

  const handleResetDemoBalance = useCallback(() => {
    const now = Date.now();
    setState((prev) => {
      const diff = Number((INITIAL_BALANCE - prev.balance).toFixed(2));
      const tx: WalletTransaction = {
        id: `tx-reset-${now}`,
        type: 'reset',
        amount: diff,
        balanceAfter: INITIAL_BALANCE,
        title: 'Demo Balance Reset',
        subtitle: 'Restored to ₹10,000.00',
        timestamp: now,
      };
      return {
        ...prev,
        balance: INITIAL_BALANCE,
        transactions: [tx, ...prev.transactions].slice(0, 100),
      };
    });
    soundEngine.playClick();
    showToast(`Wallet balance reset to ${formatINR(INITIAL_BALANCE)}`);
  }, [showToast]);

  const handleClaimCheckIn = useCallback(
    (reward: number) => {
      const todayStr = new Date().toISOString().slice(0, 10);
      const now = Date.now();
      setState((prev) => {
        if (prev.activity.lastCheckInDate === todayStr) return prev;
        const nextStreak = prev.activity.checkInStreak >= 7 ? 1 : prev.activity.checkInStreak + 1;
        const nextBalance = Number((prev.balance + reward).toFixed(2));
        const tx: WalletTransaction = {
          id: `tx-checkin-${now}`,
          type: 'bonus',
          amount: reward,
          balanceAfter: nextBalance,
          title: `Day ${nextStreak} Attendance Bonus`,
          subtitle: 'Daily check-in reward',
          timestamp: now,
        };
        return {
          ...prev,
          balance: nextBalance,
          activity: {
            ...prev.activity,
            checkInStreak: nextStreak,
            lastCheckInDate: todayStr,
          },
          transactions: [tx, ...prev.transactions].slice(0, 100),
        };
      });
      soundEngine.playWin();
      showToast(`Check-in claimed! +${formatINR(reward)} added to wallet`);
    },
    [showToast]
  );

  const handleClaimMission = useCallback(
    (missionId: string, reward: number, title: string) => {
      const now = Date.now();
      setState((prev) => {
        if (prev.activity.claimedMissions.includes(missionId)) return prev;
        const nextBalance = Number((prev.balance + reward).toFixed(2));
        const tx: WalletTransaction = {
          id: `tx-mission-${now}`,
          type: 'bonus',
          amount: reward,
          balanceAfter: nextBalance,
          title: `Mission: ${title}`,
          subtitle: 'Activity milestone reward',
          timestamp: now,
        };
        return {
          ...prev,
          balance: nextBalance,
          activity: {
            ...prev.activity,
            claimedMissions: [...prev.activity.claimedMissions, missionId],
          },
          transactions: [tx, ...prev.transactions].slice(0, 100),
        };
      });
      soundEngine.playWin();
      showToast(`Mission reward claimed! +${formatINR(reward)}`);
    },
    [showToast]
  );

  const handleUpdateSettings = useCallback((partial: Partial<UserSettings>) => {
    setState((prev) => ({
      ...prev,
      settings: { ...prev.settings, ...partial },
    }));
  }, []);

  const handleCopy = useCallback(
    (text: string, label: string) => {
      if (navigator.clipboard) {
        navigator.clipboard.writeText(text).catch(() => {});
      }
      soundEngine.playClick();
      showToast(`${label} copied to clipboard`, 'info');
    },
    [showToast]
  );

  const handleClearAllData = useCallback(() => {
    localStorage.removeItem(STORAGE_KEY);
    const fresh = createInitialState();
    setState(fresh);
    setResultPopup(null);
    setBetSelection(null);
    showToast('All local data reset to fresh demo state', 'info');
  }, [showToast]);

  const activeRoundBets = useMemo(
    () =>
      state.userBets.filter(
        (b) =>
          b.mode === activeMode &&
          b.period === activePeriodInfo.period &&
          b.status === 'pending'
      ),
    [state.userBets, activeMode, activePeriodInfo.period]
  );

  const activeModeHistory = state.historyByMode[activeMode] ?? [];

  return (
    <div className="min-h-screen bg-[#11131A] flex justify-center">
      {/* Responsive Mobile-First Container (max-w-md mx-auto) */}
      <div className="relative w-full max-w-md mx-auto min-h-screen bg-[#F5F6FA] shadow-[0_0_60px_rgba(0,0,0,0.45)] pb-20 overflow-x-hidden">
        {/* Toast Notification */}
        <AnimatePresence>
          {toast && (
            <motion.div
              key={toast.id}
              initial={{ opacity: 0, y: -16 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -16 }}
              transition={{ duration: 0.18 }}
              className="fixed top-4 left-1/2 -translate-x-1/2 z-[60] w-[calc(100%-32px)] max-w-[400px] pointer-events-none"
            >
              <div className="bg-[#181A20]/95 backdrop-blur-md text-white px-4 py-2.5 rounded-xl shadow-xl border border-white/10 flex items-center gap-2.5 text-xs font-semibold">
                {toast.tone === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                ) : (
                  <Info className="w-4 h-4 text-amber-400 shrink-0" />
                )}
                <span className="leading-snug">{toast.text}</span>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* TAB 1: HOME (WINGO GAME LOBBY) */}
        {navTab === 'home' && (
          <main>
            <WalletHeader
              balance={state.balance}
              language={state.settings.language}
              soundEnabled={state.settings.soundEnabled}
              marqueeItems={marqueeItems}
              onToggleSound={() => {
                const next = !state.settings.soundEnabled;
                handleUpdateSettings({ soundEnabled: next });
                showToast(next ? 'Sound effects ON' : 'Sound effects OFF', 'info');
              }}
              onToggleLanguage={() => {
                const next = state.settings.language === 'en' ? 'hi' : 'en';
                handleUpdateSettings({ language: next });
                soundEngine.playClick();
                showToast(
                  next === 'hi' ? 'भाषा हिन्दी में बदली गई' : 'Switched to English',
                  'info'
                );
              }}
              onRefreshBalance={() => {
                soundEngine.playClick();
                showToast(`Balance synced: ${formatINR(state.balance)}`, 'info');
              }}
              onOpenDeposit={() => {
                soundEngine.playClick();
                setWalletModalMode('deposit');
              }}
              onOpenWithdraw={() => {
                soundEngine.playClick();
                setWalletModalMode('withdraw');
              }}
            />

            <GameModeTabs
              activeMode={activeMode}
              onSelectMode={(m) => {
                soundEngine.playClick();
                setActiveMode(m);
              }}
            />

            <PeriodBanner
              mode={activeMode}
              period={activePeriodInfo.period}
              timeLeft={activePeriodInfo.timeLeft}
              recentResults={activeModeHistory}
              language={state.settings.language}
              onOpenHowToPlay={() => {
                soundEngine.playClick();
                setHowToPlayOpen(true);
              }}
            />

            <BettingBoard
              timeLeft={activePeriodInfo.timeLeft}
              selectedMultiplier={quickMultiplier}
              onSelectMultiplier={(m) => {
                soundEngine.playClick();
                setQuickMultiplier(m);
              }}
              onOpenBetSlip={(sel) => {
                soundEngine.playClick();
                setBetSelection(sel);
              }}
              activeRoundBets={activeRoundBets}
              language={state.settings.language}
            />

            <HistorySection
              activeMode={activeMode}
              history={activeModeHistory}
              userBets={state.userBets}
              language={state.settings.language}
            />
          </main>
        )}

        {/* TAB 2: ACTIVITY */}
        {navTab === 'activity' && (
          <ActivityView
            activity={state.activity}
            userBets={state.userBets}
            language={state.settings.language}
            onClaimCheckIn={handleClaimCheckIn}
            onClaimMission={handleClaimMission}
          />
        )}

        {/* TAB 3: PROMOTION */}
        {navTab === 'promotion' && (
          <PromotionView settings={state.settings} onCopy={handleCopy} />
        )}

        {/* TAB 4: WALLET */}
        {navTab === 'wallet' && (
          <WalletView
            balance={state.balance}
            transactions={state.transactions}
            userBets={state.userBets}
            language={state.settings.language}
            onOpenDeposit={() => {
              soundEngine.playClick();
              setWalletModalMode('deposit');
            }}
            onOpenWithdraw={() => {
              soundEngine.playClick();
              setWalletModalMode('withdraw');
            }}
            onResetDemoBalance={handleResetDemoBalance}
          />
        )}

        {/* TAB 5: ACCOUNT */}
        {navTab === 'account' && (
          <AccountView
            settings={state.settings}
            balance={state.balance}
            userBets={state.userBets}
            onUpdateSettings={handleUpdateSettings}
            onCopy={handleCopy}
            onOpenRules={() => setHowToPlayOpen(true)}
            onClearAllData={handleClearAllData}
          />
        )}

        {/* Fixed 5-Tab Bottom Navigation Bar */}
        <BottomNav
          activeTab={navTab}
          language={state.settings.language}
          onSelectTab={(tab) => {
            soundEngine.playClick();
            setNavTab(tab);
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
        />

        {/* Interactive Bet Slip Modal */}
        <BetSlipModal
          isOpen={Boolean(betSelection)}
          selection={betSelection}
          mode={activeMode}
          period={activePeriodInfo.period}
          balance={state.balance}
          initialMultiplier={quickMultiplier}
          language={state.settings.language}
          onClose={() => setBetSelection(null)}
          onConfirmBet={handleConfirmBet}
          onOpenRules={() => setHowToPlayOpen(true)}
        />

        {/* Celebratory Win / Sorry Loss Result Modal */}
        <ResultModal
          data={resultPopup}
          autoCloseEnabled={state.settings.autoCloseResult}
          onToggleAutoClose={() =>
            handleUpdateSettings({
              autoCloseResult: !state.settings.autoCloseResult,
            })
          }
          onClose={() => setResultPopup(null)}
          language={state.settings.language}
        />

        {/* How to Play & Pre-sale Rules Modal */}
        <HowToPlayModal
          isOpen={howToPlayOpen}
          onClose={() => setHowToPlayOpen(false)}
        />

        {/* Virtual Deposit / Withdraw Modal */}
        <DepositWithdrawModal
          mode={walletModalMode}
          balance={state.balance}
          onClose={() => setWalletModalMode(null)}
          onSubmit={handleDepositWithdraw}
        />
      </div>
    </div>
  );
}

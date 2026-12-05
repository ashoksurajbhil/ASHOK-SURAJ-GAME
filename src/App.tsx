import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { CheckCircle2, Info } from 'lucide-react';
import {
  BetSelection,
  ForcedResultsMap,
  GameModeId,
  NavTab,
  PaymentRequest,
  ResultPopupData,
  RoundResult,
  SiteConfig,
  UserAccount,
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
import { AuthScreen } from './components/AuthScreen';
import { AdminPanel } from './components/AdminPanel';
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

const STORAGE_KEY = 'wingo_pro_platform_v2';

interface RememberedLogin {
  mobile: string;
  password: string;
  remember: boolean;
}

interface PersistedState {
  users: UserAccount[];
  currentUserId: string | null;
  rememberedLogin: RememberedLogin;
  historyByMode: Record<GameModeId, RoundResult[]>;
  allBets: UserBet[];
  transactions: WalletTransaction[];
  paymentRequests: PaymentRequest[];
  siteConfig: SiteConfig;
  forcedResults: ForcedResultsMap;
  preferences: {
    soundEnabled: boolean;
    language: 'en' | 'hi';
    autoCloseResult: boolean;
  };
}

function generateUniqueUid(existingUsers: UserAccount[]): string {
  const used = new Set(existingUsers.map((u) => u.uid));
  for (let attempt = 0; attempt < 50; attempt++) {
    const candidate = String(100000 + Math.floor(Math.random() * 899999));
    if (!used.has(candidate)) return candidate;
  }
  return String(Date.now()).slice(-6);
}

function createInitialState(): PersistedState {
  const now = Date.now();
  const adminUser: UserAccount = {
    id: 'user-admin-1',
    uid: '100001',
    mobile: '9999999999',
    password: 'admin123',
    nickname: 'Admin Master',
    inviteCode: 'WGADMIN1',
    role: 'admin',
    status: 'active',
    balance: INITIAL_BALANCE,
    createdAt: now - 86400000 * 7,
    activity: { checkInStreak: 2, lastCheckInDate: null, claimedMissions: [] },
  };

  const samplePlayer: UserAccount = {
    id: 'user-demo-1',
    uid: '482910',
    mobile: '9876543210',
    password: '123456',
    nickname: 'Player_910',
    inviteCode: 'WG482910',
    role: 'user',
    status: 'active',
    balance: INITIAL_BALANCE,
    createdAt: now - 86400000 * 2,
    activity: { checkInStreak: 1, lastCheckInDate: null, claimedMissions: [] },
  };

  return {
    users: [adminUser, samplePlayer],
    currentUserId: null,
    rememberedLogin: { mobile: '', password: '', remember: true },
    historyByMode: seedInitialHistory(now),
    allBets: [],
    transactions: [
      {
        id: 'tx-init-admin',
        userId: adminUser.id,
        type: 'bonus',
        amount: INITIAL_BALANCE,
        balanceAfter: INITIAL_BALANCE,
        title: 'Demo Wallet Initialized',
        subtitle: 'Virtual starting credit',
        timestamp: now,
      },
      {
        id: 'tx-init-demo',
        userId: samplePlayer.id,
        type: 'bonus',
        amount: INITIAL_BALANCE,
        balanceAfter: INITIAL_BALANCE,
        title: 'Demo Wallet Initialized',
        subtitle: 'Virtual starting credit',
        timestamp: now,
      },
    ],
    paymentRequests: [],
    siteConfig: {
      siteName: 'WinGoPro',
      announcement:
        'Welcome to WinGoPro! Enjoy instant 30s, 1Min, 3Min & 5Min color prediction rounds.',
      welcomeBonus: 100,
    },
    forcedResults: {
      '30s': null,
      '1m': null,
      '3m': null,
      '5m': null,
    },
    preferences: {
      soundEnabled: true,
      language: 'en',
      autoCloseResult: true,
    },
  };
}

function loadState(): PersistedState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createInitialState();
    const parsed = JSON.parse(raw) as Partial<PersistedState>;
    const fallback = createInitialState();

    // Ensure built-in admin account always exists
    let users = Array.isArray(parsed.users) && parsed.users.length > 0
      ? parsed.users
      : fallback.users;
    if (!users.some((u) => u.mobile === '9999999999')) {
      users = [fallback.users[0], ...users];
    }

    return {
      users,
      currentUserId:
        typeof parsed.currentUserId === 'string' &&
        users.some((u) => u.id === parsed.currentUserId && u.status === 'active')
          ? parsed.currentUserId
          : null,
      rememberedLogin: parsed.rememberedLogin ?? fallback.rememberedLogin,
      historyByMode:
        parsed.historyByMode &&
        parsed.historyByMode['30s']?.length &&
        parsed.historyByMode['1m']?.length &&
        parsed.historyByMode['3m']?.length &&
        parsed.historyByMode['5m']?.length
          ? parsed.historyByMode
          : fallback.historyByMode,
      allBets: Array.isArray(parsed.allBets) ? parsed.allBets : [],
      transactions: Array.isArray(parsed.transactions)
        ? parsed.transactions
        : fallback.transactions,
      paymentRequests: Array.isArray(parsed.paymentRequests)
        ? parsed.paymentRequests
        : [],
      siteConfig: { ...fallback.siteConfig, ...(parsed.siteConfig ?? {}) },
      forcedResults: { ...fallback.forcedResults, ...(parsed.forcedResults ?? {}) },
      preferences: { ...fallback.preferences, ...(parsed.preferences ?? {}) },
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
  const [adminViewOpen, setAdminViewOpen] = useState<boolean>(false);
  const [navTab, setNavTab] = useState<NavTab>('home');
  const [activeMode, setActiveMode] = useState<GameModeId>('1m');
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [quickMultiplier, setQuickMultiplier] = useState<number>(1);
  const [betSelection, setBetSelection] = useState<BetSelection | null>(null);
  const [howToPlayOpen, setHowToPlayOpen] = useState<boolean>(false);
  const [walletModalMode, setWalletModalMode] = useState<'deposit' | 'withdraw' | null>(null);
  const [resultPopup, setResultPopup] = useState<ResultPopupData | null>(null);
  const [recentWinMarquee, setRecentWinMarquee] = useState<string[]>(INITIAL_MARQUEE_WINNERS);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const toastTimerRef = useRef<number | null>(null);
  const adminViewOpenRef = useRef<boolean>(adminViewOpen);
  adminViewOpenRef.current = adminViewOpen;

  const lastPeriodMapRef = useRef<Record<GameModeId, string>>({
    '30s': getPeriodInfoForTime('30s', Date.now()).period,
    '1m': getPeriodInfoForTime('1m', Date.now()).period,
    '3m': getPeriodInfoForTime('3m', Date.now()).period,
    '5m': getPeriodInfoForTime('5m', Date.now()).period,
  });

  const currentUser = useMemo(
    () => state.users.find((u) => u.id === state.currentUserId) ?? null,
    [state.users, state.currentUserId]
  );

  // Sync document title with Admin site name
  useEffect(() => {
    document.title = `${state.siteConfig.siteName} — Live Color Prediction Game`;
  }, [state.siteConfig.siteName]);

  // Sync audio preference
  useEffect(() => {
    soundEngine.setEnabled(state.preferences.soundEnabled);
  }, [state.preferences.soundEnabled]);

  // Persist entire platform state to localStorage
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
    }, 2800);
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

  // Play countdown tick sound during final 5 seconds on Home tab (Player View)
  const prevTickSecRef = useRef<number>(-1);
  useEffect(() => {
    const tl = activePeriodInfo.timeLeft;
    if (
      currentUser &&
      !adminViewOpen &&
      navTab === 'home' &&
      tl <= 5 &&
      tl > 0 &&
      prevTickSecRef.current !== tl
    ) {
      prevTickSecRef.current = tl;
      soundEngine.playTick(tl <= 2);
    } else if (tl > 5) {
      prevTickSecRef.current = -1;
    }
  }, [activePeriodInfo.timeLeft, navTab, currentUser, adminViewOpen]);

  // Master 1-second synchronized multi-mode timer & round settlement engine (respects Admin Forced Results!)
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
        let popupForCurrentUser: ResultPopupData | null = null;
        const newMarqueeWins: string[] = [];

        setState((prev) => {
          const nextHistory = { ...prev.historyByMode };
          const nextForced = { ...prev.forcedResults };
          let nextUsers = [...prev.users];
          let nextBets = [...prev.allBets];
          const newTxs: WalletTransaction[] = [];

          for (const { mode, finishedPeriod } of rolledModes) {
            const existingList = nextHistory[mode] ?? [];
            const alreadyExists = existingList.some((r) => r.period === finishedPeriod);

            // Use Admin-locked forced result if set, then reset to Auto/Random for subsequent round
            const forcedNum = nextForced[mode];
            const roundResult = alreadyExists
              ? existingList.find((r) => r.period === finishedPeriod)!
              : generateRoundResult(mode, finishedPeriod, currentNow, forcedNum);

            if (!alreadyExists) {
              nextHistory[mode] = [roundResult, ...existingList].slice(0, 100);
            }
            nextForced[mode] = null;

            // Find all pending bets across ALL users for this mode & finishedPeriod
            const matchingPending = nextBets.filter(
              (b) =>
                b.status === 'pending' &&
                b.mode === mode &&
                b.period <= finishedPeriod
            );

            if (matchingPending.length > 0) {
              // Group settlements by userId
              const userRoundStats: Record<
                string,
                { totalBet: number; totalPayout: number; count: number }
              > = {};

              nextBets = nextBets.map((bet) => {
                if (
                  bet.status === 'pending' &&
                  bet.mode === mode &&
                  bet.period <= finishedPeriod
                ) {
                  const settled = evaluateBet(bet, roundResult);
                  if (!userRoundStats[settled.userId]) {
                    userRoundStats[settled.userId] = {
                      totalBet: 0,
                      totalPayout: 0,
                      count: 0,
                    };
                  }
                  userRoundStats[settled.userId].totalBet += settled.totalAmount;
                  userRoundStats[settled.userId].totalPayout += settled.payout;
                  userRoundStats[settled.userId].count += 1;
                  return settled;
                }
                return bet;
              });

              // Credit winnings to each winning user
              nextUsers = nextUsers.map((u) => {
                const stats = userRoundStats[u.id];
                if (!stats || stats.totalPayout <= 0) return u;
                const nextBal = Number((u.balance + stats.totalPayout).toFixed(2));
                newTxs.push({
                  id: `tx-win-${u.id}-${mode}-${finishedPeriod}-${Math.random()
                    .toString(36)
                    .slice(2, 6)}`,
                  userId: u.id,
                  type: 'win',
                  amount: stats.totalPayout,
                  balanceAfter: nextBal,
                  title: `WinGo ${MODE_MAP[mode].shortLabel} Payout`,
                  subtitle: `Period ${finishedPeriod} · Result ${roundResult.number}`,
                  timestamp: currentNow,
                });
                newMarqueeWins.push(
                  `${u.nickname} won ${formatINR(stats.totalPayout)} in ${MODE_MAP[mode].label}`
                );
                return { ...u, balance: nextBal };
              });

              // Prepare popup if current logged-in user participated
              if (prev.currentUserId && userRoundStats[prev.currentUserId]) {
                const myStats = userRoundStats[prev.currentUserId];
                popupForCurrentUser = {
                  period: finishedPeriod,
                  mode,
                  result: roundResult,
                  totalBet: myStats.totalBet,
                  totalPayout: myStats.totalPayout,
                  netProfit: Number((myStats.totalPayout - myStats.totalBet).toFixed(2)),
                  isWin: myStats.totalPayout > 0,
                  betsCount: myStats.count,
                };
              }
            }
          }

          return {
            ...prev,
            users: nextUsers,
            historyByMode: nextHistory,
            forcedResults: nextForced,
            allBets: nextBets,
            transactions:
              newTxs.length > 0
                ? [...newTxs, ...prev.transactions].slice(0, 250)
                : prev.transactions,
          };
        });

        if (newMarqueeWins.length > 0) {
          setRecentWinMarquee((prev) => [...newMarqueeWins, ...prev].slice(0, 10));
        }

        if (popupForCurrentUser && !adminViewOpenRef.current) {
          const finalPopup = popupForCurrentUser as ResultPopupData;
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

  // AUTH HANDLERS
  const handleLogin = useCallback(
    ({
      mobile,
      password,
      remember,
    }: {
      mobile: string;
      password: string;
      remember: boolean;
    }): string | null => {
      const found = state.users.find((u) => u.mobile === mobile);
      if (!found) {
        return 'Account not found. Please check your mobile number or register.';
      }
      if (found.password !== password) {
        return 'Incorrect password. Please try again.';
      }
      if (found.status === 'blocked') {
        return 'Your account has been blocked by the administrator.';
      }

      setState((prev) => ({
        ...prev,
        currentUserId: found.id,
        rememberedLogin: remember
          ? { mobile, password, remember: true }
          : { mobile: '', password: '', remember: false },
      }));
      setNavTab('home');
      setAdminViewOpen(false);
      soundEngine.playBetConfirm();
      showToast(`Welcome back, ${found.nickname}!`);
      return null;
    },
    [state.users, showToast]
  );

  const handleRegister = useCallback(
    ({
      mobile,
      password,
      inviteCode,
    }: {
      mobile: string;
      password: string;
      inviteCode: string;
    }): string | null => {
      if (state.users.some((u) => u.mobile === mobile)) {
        return 'This mobile number is already registered. Please log in.';
      }

      const now = Date.now();
      const uid = generateUniqueUid(state.users);
      const welcomeBonus = Math.max(0, state.siteConfig.welcomeBonus);
      const newUser: UserAccount = {
        id: `user-${now}-${Math.random().toString(36).slice(2, 6)}`,
        uid,
        mobile,
        password,
        nickname: `Player_${uid.slice(-4)}`,
        inviteCode: `WG${uid}`,
        referredBy: inviteCode || undefined,
        role: 'user',
        status: 'active',
        balance: welcomeBonus,
        createdAt: now,
        activity: {
          checkInStreak: 0,
          lastCheckInDate: null,
          claimedMissions: [],
        },
      };

      const welcomeTx: WalletTransaction = {
        id: `tx-welcome-${now}`,
        userId: newUser.id,
        type: 'bonus',
        amount: welcomeBonus,
        balanceAfter: welcomeBonus,
        title: 'Welcome Registration Bonus',
        subtitle: `UID ${uid}`,
        timestamp: now,
      };

      setState((prev) => ({
        ...prev,
        users: [newUser, ...prev.users],
        currentUserId: newUser.id,
        transactions: [welcomeTx, ...prev.transactions].slice(0, 250),
      }));
      setNavTab('home');
      setAdminViewOpen(false);
      soundEngine.playWin();
      showToast(
        `Registered! UID ${uid} created with ${formatINR(welcomeBonus)} welcome bonus.`
      );
      return null;
    },
    [state.users, state.siteConfig.welcomeBonus, showToast]
  );

  const handleLogout = useCallback(() => {
    setState((prev) => ({ ...prev, currentUserId: null }));
    setAdminViewOpen(false);
    setBetSelection(null);
    setResultPopup(null);
    setWalletModalMode(null);
    soundEngine.playClick();
    showToast('Logged out successfully', 'info');
  }, [showToast]);

  // GAMEPLAY HANDLERS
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
      if (!currentUser) return;
      if (currentUser.status === 'blocked') {
        showToast('Your account is blocked and cannot place bets.', 'info');
        setBetSelection(null);
        return;
      }

      const currentInfo = getPeriodInfoForTime(activeMode, Date.now());
      if (currentInfo.timeLeft <= 5) {
        showToast('Betting is locked for the final 5 seconds.', 'info');
        setBetSelection(null);
        return;
      }

      const totalAmount = unitAmount * quantity * multiplier;
      if (totalAmount > currentUser.balance) {
        showToast('Insufficient wallet balance.', 'info');
        return;
      }

      const fee = Number((totalAmount * PLATFORM_FEE_RATE).toFixed(2));
      const contractAmount = Number((totalAmount - fee).toFixed(2));
      const now = Date.now();
      const orderNumber = `WG${now}${Math.floor(100 + Math.random() * 900)}`;

      const newBet: UserBet = {
        id: `bet-${now}-${Math.random().toString(36).slice(2, 7)}`,
        userId: currentUser.id,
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
        const nextBalance = Number((currentUser.balance - totalAmount).toFixed(2));
        const tx: WalletTransaction = {
          id: `tx-bet-${now}-${Math.random().toString(36).slice(2, 5)}`,
          userId: currentUser.id,
          type: 'bet',
          amount: -totalAmount,
          balanceAfter: nextBalance,
          title: `Bet on ${selection.label}`,
          subtitle: `${MODE_MAP[activeMode].label} · ${currentInfo.period}`,
          timestamp: now,
        };
        return {
          ...prev,
          users: prev.users.map((u) =>
            u.id === currentUser.id ? { ...u, balance: nextBalance } : u
          ),
          allBets: [newBet, ...prev.allBets].slice(0, 300),
          transactions: [tx, ...prev.transactions].slice(0, 250),
        };
      });

      soundEngine.playBetConfirm();
      setBetSelection(null);
      showToast(`Bet placed: ${formatINR(totalAmount)} on ${selection.label}`);
    },
    [activeMode, currentUser, showToast]
  );

  // PLAYER DEPOSIT / WITHDRAW REQUEST SUBMISSION
  const handleSubmitPaymentRequest = useCallback(
    (type: 'deposit' | 'withdraw', amount: number, reference: string) => {
      if (!currentUser) return;
      const now = Date.now();

      const newRequest: PaymentRequest = {
        id: `req-${now}-${Math.random().toString(36).slice(2, 6)}`,
        userId: currentUser.id,
        userUid: currentUser.uid,
        userMobile: currentUser.mobile,
        type,
        amount,
        reference,
        status: 'pending',
        createdAt: now,
      };

      setState((prev) => {
        let nextUsers = prev.users;
        let nextTxs = prev.transactions;

        if (type === 'withdraw') {
          const nextBal = Number(Math.max(0, currentUser.balance - amount).toFixed(2));
          nextUsers = prev.users.map((u) =>
            u.id === currentUser.id ? { ...u, balance: nextBal } : u
          );
          const tx: WalletTransaction = {
            id: `tx-wreq-${now}`,
            userId: currentUser.id,
            type: 'withdraw',
            amount: -amount,
            balanceAfter: nextBal,
            title: 'Withdraw Request (Pending)',
            subtitle: `UPI: ${reference}`,
            timestamp: now,
          };
          nextTxs = [tx, ...prev.transactions].slice(0, 250);
        }

        return {
          ...prev,
          users: nextUsers,
          transactions: nextTxs,
          paymentRequests: [newRequest, ...prev.paymentRequests],
        };
      });

      soundEngine.playBetConfirm();
      showToast(
        type === 'deposit'
          ? `Deposit request of ${formatINR(amount)} submitted (Pending approval)`
          : `Withdraw request of ${formatINR(amount)} submitted (Pending approval)`
      );
    },
    [currentUser, showToast]
  );

  const handleResetDemoBalance = useCallback(() => {
    if (!currentUser) return;
    const now = Date.now();
    setState((prev) => {
      const diff = Number((INITIAL_BALANCE - currentUser.balance).toFixed(2));
      const tx: WalletTransaction = {
        id: `tx-reset-${now}`,
        userId: currentUser.id,
        type: 'reset',
        amount: diff,
        balanceAfter: INITIAL_BALANCE,
        title: 'Demo Balance Reset',
        subtitle: 'Restored to ₹10,000.00',
        timestamp: now,
      };
      return {
        ...prev,
        users: prev.users.map((u) =>
          u.id === currentUser.id ? { ...u, balance: INITIAL_BALANCE } : u
        ),
        transactions: [tx, ...prev.transactions].slice(0, 250),
      };
    });
    soundEngine.playClick();
    showToast(`Wallet balance reset to ${formatINR(INITIAL_BALANCE)}`);
  }, [currentUser, showToast]);

  const handleClaimCheckIn = useCallback(
    (reward: number) => {
      if (!currentUser) return;
      const todayStr = new Date().toISOString().slice(0, 10);
      const now = Date.now();
      setState((prev) => {
        const user = prev.users.find((u) => u.id === currentUser.id);
        if (!user || user.activity.lastCheckInDate === todayStr) return prev;
        const nextStreak =
          user.activity.checkInStreak >= 7 ? 1 : user.activity.checkInStreak + 1;
        const nextBalance = Number((user.balance + reward).toFixed(2));
        const tx: WalletTransaction = {
          id: `tx-checkin-${now}`,
          userId: user.id,
          type: 'bonus',
          amount: reward,
          balanceAfter: nextBalance,
          title: `Day ${nextStreak} Attendance Bonus`,
          subtitle: 'Daily check-in reward',
          timestamp: now,
        };
        return {
          ...prev,
          users: prev.users.map((u) =>
            u.id === user.id
              ? {
                  ...u,
                  balance: nextBalance,
                  activity: {
                    ...u.activity,
                    checkInStreak: nextStreak,
                    lastCheckInDate: todayStr,
                  },
                }
              : u
          ),
          transactions: [tx, ...prev.transactions].slice(0, 250),
        };
      });
      soundEngine.playWin();
      showToast(`Check-in claimed! +${formatINR(reward)} added to wallet`);
    },
    [currentUser, showToast]
  );

  const handleClaimMission = useCallback(
    (missionId: string, reward: number, title: string) => {
      if (!currentUser) return;
      const now = Date.now();
      setState((prev) => {
        const user = prev.users.find((u) => u.id === currentUser.id);
        if (!user || user.activity.claimedMissions.includes(missionId)) return prev;
        const nextBalance = Number((user.balance + reward).toFixed(2));
        const tx: WalletTransaction = {
          id: `tx-mission-${now}`,
          userId: user.id,
          type: 'bonus',
          amount: reward,
          balanceAfter: nextBalance,
          title: `Mission: ${title}`,
          subtitle: 'Activity milestone reward',
          timestamp: now,
        };
        return {
          ...prev,
          users: prev.users.map((u) =>
            u.id === user.id
              ? {
                  ...u,
                  balance: nextBalance,
                  activity: {
                    ...u.activity,
                    claimedMissions: [...u.activity.claimedMissions, missionId],
                  },
                }
              : u
          ),
          transactions: [tx, ...prev.transactions].slice(0, 250),
        };
      });
      soundEngine.playWin();
      showToast(`Mission reward claimed! +${formatINR(reward)}`);
    },
    [currentUser, showToast]
  );

  // ADMIN HANDLERS
  const handleSetForcedResult = useCallback(
    (mode: GameModeId, number: number | null) => {
      setState((prev) => ({
        ...prev,
        forcedResults: { ...prev.forcedResults, [mode]: number },
      }));
      soundEngine.playClick();
      showToast(
        number !== null
          ? `Locked ${MODE_MAP[mode].label} next result to #${number}`
          : `${MODE_MAP[mode].label} switched to Auto / Random mode`,
        'info'
      );
    },
    [showToast]
  );

  const handleAdjustUserBalance = useCallback(
    (userId: string, delta: number) => {
      const now = Date.now();
      setState((prev) => {
        const target = prev.users.find((u) => u.id === userId);
        if (!target) return prev;
        const nextBal = Number(Math.max(0, target.balance + delta).toFixed(2));
        const actualDelta = Number((nextBal - target.balance).toFixed(2));
        const tx: WalletTransaction = {
          id: `tx-admin-${now}-${Math.random().toString(36).slice(2, 5)}`,
          userId,
          type: 'admin_adjust',
          amount: actualDelta,
          balanceAfter: nextBal,
          title: actualDelta >= 0 ? 'Admin Credit' : 'Admin Deduction',
          subtitle: 'Balance updated by Administrator',
          timestamp: now,
        };
        return {
          ...prev,
          users: prev.users.map((u) =>
            u.id === userId ? { ...u, balance: nextBal } : u
          ),
          transactions: [tx, ...prev.transactions].slice(0, 250),
        };
      });
      soundEngine.playBetConfirm();
      showToast(
        delta >= 0
          ? `Added ${formatINR(delta)} to user wallet`
          : `Deducted ${formatINR(Math.abs(delta))} from user wallet`
      );
    },
    [showToast]
  );

  const handleToggleBlockUser = useCallback(
    (userId: string) => {
      let nextStatus: 'active' | 'blocked' = 'blocked';
      setState((prev) => {
        const target = prev.users.find((u) => u.id === userId);
        if (!target || target.id === prev.currentUserId) return prev;
        nextStatus = target.status === 'blocked' ? 'active' : 'blocked';
        return {
          ...prev,
          users: prev.users.map((u) =>
            u.id === userId ? { ...u, status: nextStatus } : u
          ),
        };
      });
      soundEngine.playClick();
      showToast(
        nextStatus === 'blocked' ? 'User account blocked' : 'User account unblocked',
        'info'
      );
    },
    [showToast]
  );

  const handleProcessRequest = useCallback(
    (requestId: string, action: 'approve' | 'reject') => {
      const now = Date.now();
      let toastText = '';

      setState((prev) => {
        const req = prev.paymentRequests.find((r) => r.id === requestId);
        if (!req || req.status !== 'pending') return prev;

        const nextStatus = action === 'approve' ? 'approved' : 'rejected';
        let nextUsers = prev.users;
        let nextTxs = prev.transactions;

        if (req.type === 'deposit' && action === 'approve') {
          const target = prev.users.find((u) => u.id === req.userId);
          if (target) {
            const nextBal = Number((target.balance + req.amount).toFixed(2));
            nextUsers = prev.users.map((u) =>
              u.id === req.userId ? { ...u, balance: nextBal } : u
            );
            const tx: WalletTransaction = {
              id: `tx-dep-ok-${now}`,
              userId: req.userId,
              type: 'deposit',
              amount: req.amount,
              balanceAfter: nextBal,
              title: 'Deposit Approved',
              subtitle: `UTR: ${req.reference}`,
              timestamp: now,
            };
            nextTxs = [tx, ...prev.transactions].slice(0, 250);
          }
          toastText = `Approved deposit of ${formatINR(req.amount)}`;
        } else if (req.type === 'deposit' && action === 'reject') {
          toastText = `Rejected deposit request (${formatINR(req.amount)})`;
        } else if (req.type === 'withdraw' && action === 'approve') {
          toastText = `Approved withdrawal of ${formatINR(req.amount)}`;
        } else if (req.type === 'withdraw' && action === 'reject') {
          // Refund back to user's wallet
          const target = prev.users.find((u) => u.id === req.userId);
          if (target) {
            const nextBal = Number((target.balance + req.amount).toFixed(2));
            nextUsers = prev.users.map((u) =>
              u.id === req.userId ? { ...u, balance: nextBal } : u
            );
            const refundTx: WalletTransaction = {
              id: `tx-w-refund-${now}`,
              userId: req.userId,
              type: 'refund',
              amount: req.amount,
              balanceAfter: nextBal,
              title: 'Withdrawal Rejected — Refunded',
              subtitle: `UPI: ${req.reference}`,
              timestamp: now,
            };
            nextTxs = [refundTx, ...prev.transactions].slice(0, 250);
          }
          toastText = `Rejected withdrawal & refunded ${formatINR(req.amount)}`;
        }

        return {
          ...prev,
          users: nextUsers,
          transactions: nextTxs,
          paymentRequests: prev.paymentRequests.map((r) =>
            r.id === requestId ? { ...r, status: nextStatus, processedAt: now } : r
          ),
        };
      });

      soundEngine.playBetConfirm();
      if (toastText) showToast(toastText);
    },
    [showToast]
  );

  const handleSaveSiteConfig = useCallback(
    (config: SiteConfig) => {
      setState((prev) => ({ ...prev, siteConfig: config }));
      soundEngine.playBetConfirm();
      showToast('Platform settings saved!');
    },
    [showToast]
  );

  const handleUpdatePreferences = useCallback((partial: Partial<UserSettings>) => {
    setState((prev) => ({
      ...prev,
      preferences: {
        soundEnabled: partial.soundEnabled ?? prev.preferences.soundEnabled,
        language: partial.language ?? prev.preferences.language,
        autoCloseResult: partial.autoCloseResult ?? prev.preferences.autoCloseResult,
      },
    }));
  }, []);

  const handleUpdateNickname = useCallback(
    (nickname: string) => {
      if (!currentUser) return;
      setState((prev) => ({
        ...prev,
        users: prev.users.map((u) =>
          u.id === currentUser.id ? { ...u, nickname } : u
        ),
      }));
      showToast('Profile name updated', 'info');
    },
    [currentUser, showToast]
  );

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
    setAdminViewOpen(false);
    setResultPopup(null);
    setBetSelection(null);
    showToast('Factory reset complete', 'info');
  }, [showToast]);

  // Derived user-scoped data
  const currentUserBets = useMemo(
    () => (currentUser ? state.allBets.filter((b) => b.userId === currentUser.id) : []),
    [state.allBets, currentUser]
  );

  const currentUserTxs = useMemo(
    () =>
      currentUser ? state.transactions.filter((t) => t.userId === currentUser.id) : [],
    [state.transactions, currentUser]
  );

  const currentUserRequests = useMemo(
    () =>
      currentUser
        ? state.paymentRequests.filter((r) => r.userId === currentUser.id)
        : [],
    [state.paymentRequests, currentUser]
  );

  const activeRoundBets = useMemo(
    () =>
      currentUserBets.filter(
        (b) =>
          b.mode === activeMode &&
          b.period === activePeriodInfo.period &&
          b.status === 'pending'
      ),
    [currentUserBets, activeMode, activePeriodInfo.period]
  );

  const activeModeHistory = state.historyByMode[activeMode] ?? [];

  const combinedMarquee = useMemo(() => {
    const ann = state.siteConfig.announcement.trim();
    return ann ? [ann, ...recentWinMarquee] : recentWinMarquee;
  }, [state.siteConfig.announcement, recentWinMarquee]);

  // Toast Overlay (shared across Auth, Player, and Admin screens)
  const toastOverlay = (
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
  );

  // ROUTE 1: LOGIN / REGISTER SCREEN
  if (!currentUser) {
    return (
      <>
        {toastOverlay}
        <AuthScreen
          siteConfig={state.siteConfig}
          language={state.preferences.language}
          rememberedMobile={state.rememberedLogin.mobile}
          rememberedPassword={state.rememberedLogin.password}
          rememberDefault={state.rememberedLogin.remember}
          onToggleLanguage={() => {
            const next = state.preferences.language === 'en' ? 'hi' : 'en';
            handleUpdatePreferences({ language: next });
          }}
          onLogin={handleLogin}
          onRegister={handleRegister}
        />
      </>
    );
  }

  // ROUTE 2: ADMIN PANEL DASHBOARD
  if (adminViewOpen && currentUser.role === 'admin') {
    return (
      <>
        {toastOverlay}
        <AdminPanel
          currentAdminId={currentUser.id}
          nowMs={nowMs}
          users={state.users}
          allBets={state.allBets}
          paymentRequests={state.paymentRequests}
          siteConfig={state.siteConfig}
          forcedResults={state.forcedResults}
          onExitToPlayer={() => {
            soundEngine.playClick();
            setAdminViewOpen(false);
          }}
          onLogout={handleLogout}
          onSetForcedResult={handleSetForcedResult}
          onAdjustUserBalance={handleAdjustUserBalance}
          onToggleBlockUser={handleToggleBlockUser}
          onProcessRequest={handleProcessRequest}
          onSaveSiteConfig={handleSaveSiteConfig}
        />
      </>
    );
  }

  // UserSettings adapter for child components
  const userSettingsAdapter: UserSettings = {
    soundEnabled: state.preferences.soundEnabled,
    language: state.preferences.language,
    autoCloseResult: state.preferences.autoCloseResult,
    nickname: currentUser.nickname,
    uid: currentUser.uid,
    inviteCode: currentUser.inviteCode,
  };

  // ROUTE 3: MAIN PLAYER APPLICATION
  return (
    <div className="min-h-screen bg-[#11131A] flex justify-center">
      {toastOverlay}

      <div className="relative w-full max-w-md mx-auto min-h-screen bg-[#F5F6FA] shadow-[0_0_60px_rgba(0,0,0,0.45)] pb-20 overflow-x-hidden">
        {/* TAB 1: HOME (WINGO GAME LOBBY) */}
        {navTab === 'home' && (
          <main>
            <WalletHeader
              siteName={state.siteConfig.siteName}
              balance={currentUser.balance}
              language={state.preferences.language}
              soundEnabled={state.preferences.soundEnabled}
              marqueeItems={combinedMarquee}
              onToggleSound={() => {
                const next = !state.preferences.soundEnabled;
                handleUpdatePreferences({ soundEnabled: next });
                showToast(next ? 'Sound effects ON' : 'Sound effects OFF', 'info');
              }}
              onToggleLanguage={() => {
                const next = state.preferences.language === 'en' ? 'hi' : 'en';
                handleUpdatePreferences({ language: next });
                soundEngine.playClick();
                showToast(
                  next === 'hi' ? 'भाषा हिन्दी में बदली गई' : 'Switched to English',
                  'info'
                );
              }}
              onRefreshBalance={() => {
                soundEngine.playClick();
                showToast(`Balance synced: ${formatINR(currentUser.balance)}`, 'info');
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
              language={state.preferences.language}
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
              language={state.preferences.language}
            />

            <HistorySection
              activeMode={activeMode}
              history={activeModeHistory}
              userBets={currentUserBets}
              language={state.preferences.language}
            />
          </main>
        )}

        {/* TAB 2: ACTIVITY */}
        {navTab === 'activity' && (
          <ActivityView
            activity={currentUser.activity}
            userBets={currentUserBets}
            language={state.preferences.language}
            onClaimCheckIn={handleClaimCheckIn}
            onClaimMission={handleClaimMission}
          />
        )}

        {/* TAB 3: PROMOTION */}
        {navTab === 'promotion' && (
          <PromotionView settings={userSettingsAdapter} onCopy={handleCopy} />
        )}

        {/* TAB 4: WALLET */}
        {navTab === 'wallet' && (
          <WalletView
            balance={currentUser.balance}
            transactions={currentUserTxs}
            paymentRequests={currentUserRequests}
            userBets={currentUserBets}
            language={state.preferences.language}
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
            currentUser={currentUser}
            settings={userSettingsAdapter}
            userBets={currentUserBets}
            onUpdateSettings={handleUpdatePreferences}
            onUpdateNickname={handleUpdateNickname}
            onCopy={handleCopy}
            onOpenRules={() => setHowToPlayOpen(true)}
            onOpenAdminPanel={() => {
              soundEngine.playClick();
              setAdminViewOpen(true);
            }}
            onLogout={handleLogout}
            onClearAllData={handleClearAllData}
          />
        )}

        {/* Fixed 5-Tab Bottom Navigation Bar */}
        <BottomNav
          activeTab={navTab}
          language={state.preferences.language}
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
          balance={currentUser.balance}
          initialMultiplier={quickMultiplier}
          language={state.preferences.language}
          onClose={() => setBetSelection(null)}
          onConfirmBet={handleConfirmBet}
          onOpenRules={() => setHowToPlayOpen(true)}
        />

        {/* Celebratory Win / Sorry Loss Result Modal */}
        <ResultModal
          data={resultPopup}
          autoCloseEnabled={state.preferences.autoCloseResult}
          onToggleAutoClose={() =>
            handleUpdatePreferences({
              autoCloseResult: !state.preferences.autoCloseResult,
            })
          }
          onClose={() => setResultPopup(null)}
          language={state.preferences.language}
        />

        {/* How to Play & Pre-sale Rules Modal */}
        <HowToPlayModal
          isOpen={howToPlayOpen}
          onClose={() => setHowToPlayOpen(false)}
        />

        {/* Deposit / Withdraw Request Modal */}
        <DepositWithdrawModal
          mode={walletModalMode}
          balance={currentUser.balance}
          onClose={() => setWalletModalMode(null)}
          onSubmitRequest={handleSubmitPaymentRequest}
          onCopy={handleCopy}
        />
      </div>
    </div>
  );
}

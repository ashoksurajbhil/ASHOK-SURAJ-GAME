import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  CheckCircle2,
  Headphones,
  Info,
  RefreshCw,
  WifiOff,
} from 'lucide-react';
import {
  BetSelection,
  DragonTigerBet,
  DragonTigerControlState,
  DragonTigerRoundResult,
  DragonTigerSide,
  ForcedResultsMap,
  GameModeId,
  HomeGameId,
  NavTab,
  PaymentRequest,
  PeriodPresetsMap,
  PromoBannerTarget,
  ResultPopupData,
  RoundResult,
  SiteConfig,
  SupportMessage,
  UserAccount,
  UserBet,
  UserSettings,
  WalletTransaction,
} from './types/game';
import {
  buildContinuousHistory,
  formatINR,
  GAME_MODES,
  generateRoundResult,
  getIstDateKey,
  getPeriodInfoForTime,
  getServerNowMs,
  INITIAL_MARQUEE_WINNERS,
  MODE_MAP,
  roundCurrency,
  seedInitialHistory,
  syncServerTimeFromHttpHeader,
} from './utils/gameLogic';
import { soundEngine } from './utils/sound';
import {
  getOrCreateDeviceId,
  isConfiguredAdminMobile,
  sanitizeSafeQrImageUrl,
} from './utils/security';
import {
  getDragonTigerPeriodInfo,
  seedDragonTigerHistory,
} from './utils/dragonTiger';
import {
  auth,
  authEmailToMobile,
  ensureActiveFirebaseAuthSession,
  isPermissionDeniedError,
  signOutFirebaseAuth,
  subscribeToFirebaseAuthState,
  testFirestoreConnection,
} from './firebase';
import {
  adjustUserBalanceInFirestore,
  bootstrapFirestoreDefaults,
  changeAdminPasswordInFirestore,
  changeUserPasswordInFirestore,
  claimCheckInInFirestore,
  claimMissionInFirestore,
  claimPromotionCommissionInFirestore,
  DEFAULT_HERO_GIF_URL,
  DEFAULT_SITE_CONFIG,
  ensureConfiguredAdminRoleInFirestore,
  getAuthoritativeServerNowMs,
  loginUserFromFirestore,
  markSupportMessagesReadInFirestore,
  placeBetInFirestore,
  placeDragonTigerBetInFirestore,
  processPaymentRequestInFirestore,
  registerUserInFirestore,
  rollRoundAndSettleInFirestore,
  saveGlobalSettingsInFirestore,
  sendSupportMessageInFirestore,
  setDragonTigerPresetInFirestore,
  setPeriodPresetInFirestore,
  settleDragonTigerRoundInFirestore,
  settleOverduePendingBetsInFirestore,
  submitPaymentRequestInFirestore,
  subscribeToAdminPresets,
  subscribeToAllDragonTigerBets,
  subscribeToAllSupportMessages,
  subscribeToBets,
  subscribeToDragonTigerControl,
  subscribeToDragonTigerUserBets,
  subscribeToGameState,
  subscribeToLevel2Referrals,
  subscribeToPendingPaymentRequests,
  subscribeToRoundDoc,
  subscribeToRounds,
  subscribeToSettings,
  subscribeToSingleUser,
  subscribeToSubordinateBets,
  subscribeToTransactions,
  subscribeToUserBets,
  subscribeToUserReferrals,
  subscribeToUsers,
  subscribeToUserSupportMessages,
  subscribeToUserTransactions,
  toggleUserBlockedInFirestore,
  updateUserNicknameInFirestore,
  verifyAdminRoleInFirestore,
} from './services/firestoreSync';
import { AuthScreen } from './components/AuthScreen';
import { AdminPanel } from './components/AdminPanel';
import { HomeView } from './components/HomeView';
import { BetSlipModal } from './components/BetSlipModal';
import { ResultModal } from './components/ResultModal';
import { HowToPlayModal } from './components/HowToPlayModal';
import { CustomerSupportModal } from './components/CustomerSupportModal';
import { WebsiteQrModal } from './components/WebsiteQrModal';
import { PostLoginGifSplash } from './components/PostLoginGifSplash';
import { WelcomePopupModal } from './components/WelcomePopupModal';
import {
  FIRST_DEPOSIT_DISMISS_STORAGE_KEY,
  FirstDepositBonusModal,
} from './components/FirstDepositBonusModal';
import {
  DepositWithdrawModal,
  PaymentSubmitPayload,
} from './components/DepositWithdrawModal';
import { ActivityView } from './components/ActivityView';
import { PromotionView } from './components/PromotionView';
import { WalletView } from './components/WalletView';
import { AccountView } from './components/AccountView';
import { BottomNav } from './components/BottomNav';
import { BrandLogo } from './components/BrandLogo';

const DEVICE_SESSION_KEY = 'wingo_pro_device_session_v3';

interface DeviceSession {
  currentUserMobile: string | null;
  rememberedLogin: {
    mobile: string;
    remember: boolean;
  };
  preferences: {
    soundEnabled: boolean;
    language: 'en' | 'hi';
    autoCloseResult: boolean;
  };
}

function loadDeviceSession(): DeviceSession {
  const fallback: DeviceSession = {
    currentUserMobile: null,
    rememberedLogin: { mobile: '', remember: true },
    preferences: { soundEnabled: true, language: 'en', autoCloseResult: true },
  };
  try {
    const raw = localStorage.getItem(DEVICE_SESSION_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<DeviceSession>;
    const rawDigits =
      typeof parsed.currentUserMobile === 'string'
        ? parsed.currentUserMobile.replace(/\D/g, '').slice(-10)
        : '';
    const rawMobile = /^\d{10}$/.test(rawDigits) ? rawDigits : null;
    const remMobile =
      typeof parsed.rememberedLogin?.mobile === 'string'
        ? parsed.rememberedLogin.mobile.replace(/\D/g, '').slice(-10)
        : '';
    return {
      currentUserMobile: rawMobile,
      rememberedLogin: {
        mobile: remMobile,
        remember:
          typeof parsed.rememberedLogin?.remember === 'boolean'
            ? parsed.rememberedLogin.remember
            : fallback.rememberedLogin.remember,
      },
      preferences: {
        ...fallback.preferences,
        ...(parsed.preferences ?? {}),
      },
    };
  } catch {
    return fallback;
  }
}

interface ToastMessage {
  id: number;
  text: string;
  tone: 'success' | 'info';
}

export default function App() {
  // Per-device session & UI preferences (stored in localStorage)
  const [session, setSession] = useState<DeviceSession>(() => loadDeviceSession());

  // Live Firestore-synced platform state (shared across all mobile phones in real time)
  const [users, setUsers] = useState<UserAccount[]>([]);
  const [usersLoaded, setUsersLoaded] = useState<boolean>(false);
  const [historyByMode, setHistoryByMode] = useState<Record<GameModeId, RoundResult[]>>(
    () => seedInitialHistory(Date.now())
  );
  const [forcedResults, setForcedResults] = useState<ForcedResultsMap>({
    '30s': null,
    '1m': null,
    '3m': null,
    '5m': null,
  });
  const [periodPresets, setPeriodPresets] = useState<PeriodPresetsMap>({
    '30s': {},
    '1m': {},
    '3m': {},
    '5m': {},
  });
  const [waitingPeriodByMode, setWaitingPeriodByMode] = useState<
    Record<GameModeId, string | null>
  >({
    '30s': null,
    '1m': null,
    '3m': null,
    '5m': null,
  });
  const [allBets, setAllBets] = useState<UserBet[]>([]);
  const [level2Referrals, setLevel2Referrals] = useState<UserAccount[]>([]);
  const [subordinateBets, setSubordinateBets] = useState<UserBet[]>([]);
  const [transactions, setTransactions] = useState<WalletTransaction[]>([]);
  const [paymentRequests, setPaymentRequests] = useState<PaymentRequest[]>([]);
  const [pendingPaymentRequests, setPendingPaymentRequests] = useState<PaymentRequest[]>([]);
  const [supportMessages, setSupportMessages] = useState<SupportMessage[]>([]);
  const [activeUserRole, setActiveUserRole] = useState<'admin' | 'user' | null>(null);
  const [siteConfig, setSiteConfig] = useState<SiteConfig>(DEFAULT_SITE_CONFIG);

  // Active UI state
  const [adminViewOpen, setAdminViewOpen] = useState<boolean>(false);
  const [navTab, setNavTab] = useState<NavTab>('home');
  const [selectedGame, setSelectedGame] = useState<HomeGameId>('lobby');
  const [activeMode, setActiveMode] = useState<GameModeId>('1m');
  const [dragonTigerState, setDragonTigerState] = useState<DragonTigerControlState>(() => ({
    forcedResult: null,
    periodPresets: {},
    history: seedDragonTigerHistory(16),
  }));
  const [dragonTigerBets, setDragonTigerBets] = useState<DragonTigerBet[]>([]);
  const [nowMs, setNowMs] = useState<number>(() => getServerNowMs());
  const [quickMultiplier, setQuickMultiplier] = useState<number>(1);
  const [betSelection, setBetSelection] = useState<BetSelection | null>(null);
  const [betSubmitting, setBetSubmitting] = useState<boolean>(false);
  const [howToPlayOpen, setHowToPlayOpen] = useState<boolean>(false);
  const [supportModalOpen, setSupportModalOpen] = useState<boolean>(false);
  const [websiteQrModalOpen, setWebsiteQrModalOpen] = useState<boolean>(false);
  const [showPostLoginGif, setShowPostLoginGif] = useState<boolean>(false);
  const [showWelcomePopup, setShowWelcomePopup] = useState<boolean>(false);
  const [firstDepositModalOpen, setFirstDepositModalOpen] = useState<boolean>(false);
  const hasPlayedGifForSessionRef = useRef<boolean>(false);
  const [walletModalMode, setWalletModalMode] = useState<'deposit' | 'withdraw' | null>(null);
  const [resultPopup, setResultPopup] = useState<ResultPopupData | null>(null);
  const [recentWinMarquee, setRecentWinMarquee] = useState<string[]>(INITIAL_MARQUEE_WINNERS);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [firestoreRetryKey, setFirestoreRetryKey] = useState<number>(0);
  const [authUid, setAuthUid] = useState<string | null>(() => auth.currentUser?.uid ?? null);
  const [authReady, setAuthReady] = useState<boolean>(false);
  const [connectionStatus, setConnectionStatus] = useState<
    'connecting' | 'online' | 'offline' | 'permission-denied'
  >('online');
  const [retryingConnection, setRetryingConnection] = useState<boolean>(false);

  const firestoreConnectedRef = useRef<boolean>(false);
  // Strictly in-memory session credentials for silent Firebase Auth handshake (never persisted to storage)
  const sessionAuthCredRef = useRef<{ mobile: string; password: string } | null>(null);
  const silentAuthRetriedRef = useRef<boolean>(false);
  const betTxLockRef = useRef<boolean>(false);
  const paymentTxLockRef = useRef<boolean>(false);
  const checkInTxLockRef = useRef<boolean>(false);
  const missionTxLockRef = useRef<boolean>(false);
  const commissionTxLockRef = useRef<boolean>(false);
  const overdueSettleLockRef = useRef<boolean>(false);
  const lastOverdueSettleAtRef = useRef<number>(0);
  const adminOpenLockRef = useRef<boolean>(false);
  const toastTimerRef = useRef<number | null>(null);
  const adminViewOpenRef = useRef<boolean>(adminViewOpen);
  adminViewOpenRef.current = adminViewOpen;

  const activeModeRef = useRef<GameModeId>(activeMode);
  activeModeRef.current = activeMode;

  const navTabRef = useRef<NavTab>(navTab);
  navTabRef.current = navTab;

  const currentUserMobileRef = useRef<string | null>(session.currentUserMobile);
  currentUserMobileRef.current = session.currentUserMobile;

  const activeUserRoleRef = useRef<'admin' | 'user' | null>(activeUserRole);
  activeUserRoleRef.current = activeUserRole;

  const usersRef = useRef<UserAccount[]>(users);
  usersRef.current = users;

  const supportMessagesRef = useRef<SupportMessage[]>(supportMessages);
  supportMessagesRef.current = supportMessages;

  const rollingPeriodsRef = useRef<Set<string>>(new Set());

  // Immutable per-mode cache of officially confirmed Firestore rounds (once shown, NEVER flips!)
  const immutableRoundsRef = useRef<Record<GameModeId, Record<string, RoundResult>>>({
    '30s': {},
    '1m': {},
    '3m': {},
    '5m': {},
  });

  // Track each Firestore preset source separately so clearing a lock removes it cleanly from UI state
  const gameStatePresetsRef = useRef<PeriodPresetsMap>({
    '30s': {},
    '1m': {},
    '3m': {},
    '5m': {},
  });
  const adminPresetsRef = useRef<PeriodPresetsMap>({
    '30s': {},
    '1m': {},
    '3m': {},
    '5m': {},
  });
  const settingsPresetsRef = useRef<PeriodPresetsMap>({
    '30s': {},
    '1m': {},
    '3m': {},
    '5m': {},
  });

  const syncMergedPeriodPresets = useCallback(() => {
    setPeriodPresets({
      '30s': {
        ...settingsPresetsRef.current['30s'],
        ...gameStatePresetsRef.current['30s'],
        ...adminPresetsRef.current['30s'],
      },
      '1m': {
        ...settingsPresetsRef.current['1m'],
        ...gameStatePresetsRef.current['1m'],
        ...adminPresetsRef.current['1m'],
      },
      '3m': {
        ...settingsPresetsRef.current['3m'],
        ...gameStatePresetsRef.current['3m'],
        ...adminPresetsRef.current['3m'],
      },
      '5m': {
        ...settingsPresetsRef.current['5m'],
        ...gameStatePresetsRef.current['5m'],
        ...adminPresetsRef.current['5m'],
      },
    });
  }, []);

  const handleCloseResultPopup = useCallback(() => {
    setResultPopup(null);
  }, []);

  const waitingPeriodRef = useRef<Record<GameModeId, string | null>>({
    '30s': null,
    '1m': null,
    '3m': null,
    '5m': null,
  });

  const lastPeriodMapRef = useRef<Record<GameModeId, string>>({
    '30s': getPeriodInfoForTime('30s', getServerNowMs()).period,
    '1m': getPeriodInfoForTime('1m', getServerNowMs()).period,
    '3m': getPeriodInfoForTime('3m', getServerNowMs()).period,
    '5m': getPeriodInfoForTime('5m', getServerNowMs()).period,
  });

  /**
   * Locks an officially confirmed Firestore RoundResult into memory (write-once per period)
   * and clears any active "Waiting for Result..." overlay for that period.
   */
  const confirmOfficialRound = useCallback((mode: GameModeId, round: RoundResult) => {
    const modeCache = immutableRoundsRef.current[mode];
    const canonical = modeCache[round.period] ?? round;
    if (!modeCache[round.period]) {
      modeCache[round.period] = canonical;
      // Keep cache bounded to recent 100 periods per mode
      const keys = Object.keys(modeCache);
      if (keys.length > 100) {
        keys.sort();
        for (const k of keys.slice(0, keys.length - 100)) {
          delete modeCache[k];
        }
      }
    }

    if (waitingPeriodRef.current[mode] === canonical.period) {
      waitingPeriodRef.current[mode] = null;
      setWaitingPeriodByMode((prev) =>
        prev[mode] === canonical.period ? { ...prev, [mode]: null } : prev
      );
    }

    const now = getServerNowMs();
    setHistoryByMode((prev) => {
      const exclude = waitingPeriodRef.current[mode]
        ? new Set([waitingPeriodRef.current[mode]!])
        : undefined;
      return {
        ...prev,
        [mode]: buildContinuousHistory(
          mode,
          now,
          [canonical, ...Object.values(modeCache), ...(prev[mode] ?? [])],
          60,
          exclude
        ),
      };
    });
  }, []);

  const showToast = useCallback((text: string, tone: 'success' | 'info' = 'success') => {
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    const id = Date.now();
    setToast({ id, text, tone });
    toastTimerRef.current = window.setTimeout(() => {
      setToast((curr) => (curr?.id === id ? null : curr));
    }, 3000);
  }, []);

  // Persist device session preferences locally
  useEffect(() => {
    try {
      localStorage.setItem(DEVICE_SESSION_KEY, JSON.stringify(session));
    } catch {
      // Ignore storage quota errors
    }
  }, [session]);

  // Sync audio & install mobile browser first-tap AudioContext unlock
  useEffect(() => {
    soundEngine.setEnabled(session.preferences.soundEnabled);
  }, [session.preferences.soundEnabled]);

  useEffect(() => {
    return soundEngine.installAutoUnlock();
  }, []);

  useEffect(() => {
    document.title = `${siteConfig.siteName} — Live Color Prediction Game`;
  }, [siteConfig.siteName]);

  // ============================================================================
  // FIREBASE BOOTSTRAP + REAL-TIME onSnapshot LISTENERS + OFFLINE/CLOCK RECOVERY
  // ============================================================================
  const hasActiveSession = Boolean(session.currentUserMobile);
  const isStrictAdmin = Boolean(
    session.currentUserMobile &&
      session.currentUserMobile.replace(/\D/g, '').slice(-10) === '9571157445'
  );
  const shouldLoadAdminFeeds = isStrictAdmin;

  const reauthenticateActiveSession = useCallback(async (): Promise<boolean> => {
    const mobile = currentUserMobileRef.current;
    const memCred =
      sessionAuthCredRef.current &&
      (!mobile || sessionAuthCredRef.current.mobile === mobile)
        ? sessionAuthCredRef.current
        : null;
    const res = await ensureActiveFirebaseAuthSession({
      mobile: memCred?.mobile ?? mobile,
      password: memCred?.password ?? null,
    });
    if (res.ok && res.uid) {
      setAuthUid(res.uid);
    }
    return res.ok;
  }, []);

  const handleRetryConnection = useCallback(async () => {
    if (retryingConnection) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setConnectionStatus('offline');
      showToast('No internet connection detected. Please check your network.', 'info');
      return;
    }

    setRetryingConnection(true);
    try {
      await reauthenticateActiveSession();
      const conn = await testFirestoreConnection();
      if (!conn.ok && conn.reason === 'offline') {
        firestoreConnectedRef.current = false;
        setConnectionStatus('offline');
        showToast('Still offline — please check your internet connection.', 'info');
        return;
      }

      firestoreConnectedRef.current = true;
      silentAuthRetriedRef.current = false;
      setConnectionStatus('online');
      setFirestoreRetryKey((k) => k + 1);
      showToast('Reconnected to live server!', 'success');
    } finally {
      setRetryingConnection(false);
    }
  }, [retryingConnection, reauthenticateActiveSession, showToast]);

  useEffect(() => {
    let active = true;
    const unsubs: Array<() => void> = [];

    // Calibrate client clock offset against hosting server HTTP Date header immediately
    void syncServerTimeFromHttpHeader().then((offset) => {
      if (active && offset !== null) {
        const synced = getServerNowMs();
        setNowMs(synced);
        for (const cfg of GAME_MODES) {
          lastPeriodMapRef.current[cfg.id] = getPeriodInfoForTime(cfg.id, synced).period;
        }
      }
    });

    // Wait for Firebase Auth initial hydration (`onAuthStateChanged`) before opening Firestore listeners
    if (!authReady) {
      return () => {
        active = false;
      };
    }

    // When not yet signed in (Login/Register screen), NEVER attach protected collection listeners
    // or show permission error banners/toasts before the user has logged in.
    if (!hasActiveSession) {
      setUsersLoaded(true);
      setConnectionStatus(
        typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : 'online'
      );
      // Quietly read public brand/welcomeBonus settings if readable; suppress permission errors cleanly
      unsubs.push(
        subscribeToSettings(
          (cfg) => {
            if (active) setSiteConfig(cfg);
          },
          () => {
            // Suppress background permission errors while unauthenticated
          },
          true
        )
      );
      return () => {
        active = false;
        for (const unsub of unsubs) unsub();
      };
    }

    // Anti-freeze failsafe: NEVER let hydration splash hang indefinitely on dead networks
    const hydrationFailsafe = window.setTimeout(() => {
      if (active) {
        setUsersLoaded(true);
      }
    }, 5500);

    const markLiveReadSucceeded = () => {
      if (!active) return;
      firestoreConnectedRef.current = true;
      setConnectionStatus((prev) => (prev !== 'online' ? 'online' : prev));
    };

    const handleSnapshotError = (err: unknown) => {
      if (!active) return;
      setUsersLoaded(true);
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        firestoreConnectedRef.current = false;
        setConnectionStatus('offline');
        return;
      }
      if (isPermissionDeniedError(err)) {
        // Never stick a yellow restricted banner from an initial/passive listener race.
        // Silently re-establish Firebase Auth once in the background and reconnect listeners.
        if (!silentAuthRetriedRef.current) {
          silentAuthRetriedRef.current = true;
          void reauthenticateActiveSession().then((ok) => {
            if (active && ok) {
              setFirestoreRetryKey((k) => k + 1);
            }
          });
        }
        return;
      }
    };

    (async () => {
      // 1. Check real device offline state first
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        firestoreConnectedRef.current = false;
        setConnectionStatus('offline');
        setUsersLoaded(true);
        return;
      }

      // 2. Complete Firebase Auth handshake (`signInWithEmailAndPassword` / `createUserWithEmailAndPassword`
      //    + token refresh) BEFORE attaching protected `onSnapshot` listeners so `request.auth` is valid.
      await reauthenticateActiveSession();
      if (!active) return;

      const conn = await testFirestoreConnection();
      if (!active) return;

      if (!conn.ok && conn.reason === 'offline') {
        firestoreConnectedRef.current = false;
        setConnectionStatus('offline');
        setUsersLoaded(true);
        showToast(
          'Network offline — live sync will resume automatically when your internet reconnects.',
          'info'
        );
        return;
      }

      firestoreConnectedRef.current = true;
      setConnectionStatus('online');

      // Always subscribe to the active user's own document so balance/role sync cleanly
      if (session.currentUserMobile) {
        unsubs.push(
          subscribeToSingleUser(
            session.currentUserMobile,
            (liveUser) => {
              markLiveReadSucceeded();
              setActiveUserRole(
                isConfiguredAdminMobile(liveUser.mobile) ? 'admin' : 'user'
              );
              setUsers((prev) =>
                prev.some((u) => u.mobile === liveUser.mobile)
                  ? prev.map((u) => (u.mobile === liveUser.mobile ? liveUser : u))
                  : [liveUser, ...prev]
              );
              setUsersLoaded(true);
            },
            handleSnapshotError
          )
        );
      }

      if (shouldLoadAdminFeeds) {
        // Admin gets full sorted users list (up to 500)
        unsubs.push(
          subscribeToUsers(
            (list) => {
              markLiveReadSucceeded();
              setUsers((prev) => {
                if (list.length === 0) return prev;
                const activeMobile = currentUserMobileRef.current;
                if (
                  activeMobile &&
                  !list.some((u) => u.mobile === activeMobile)
                ) {
                  const existingLocal = prev.find((u) => u.mobile === activeMobile);
                  return existingLocal ? [existingLocal, ...list] : list;
                }
                return list;
              });
              setUsersLoaded(true);
            },
            handleSnapshotError
          )
        );
      } else if (session.currentUserMobile) {
        // Regular players only load their own direct referrals (protects privacy & Firestore quota)
        unsubs.push(
          subscribeToUserReferrals(
            session.currentUserMobile,
            (referrals) => {
              markLiveReadSucceeded();
              setUsers((prev) => {
                const self = prev.find((u) => u.mobile === session.currentUserMobile);
                const merged = new Map<string, UserAccount>();
                if (self) merged.set(self.mobile, self);
                for (const r of referrals) merged.set(r.mobile, r);
                return Array.from(merged.values());
              });
              setUsersLoaded(true);
            },
            handleSnapshotError
          )
        );
      }

      unsubs.push(
        subscribeToGameState(
          (histUpdate, forcedUpdate, presetsUpdate) => {
            markLiveReadSucceeded();
            const now = getServerNowMs();

            for (const cfg of GAME_MODES) {
              const m = cfg.id;
              const rows = histUpdate[m];
              const waitingP = waitingPeriodRef.current[m];
              if (rows && waitingP) {
                const confirmedRow = rows.find((r) => r.period === waitingP);
                if (confirmedRow) {
                  confirmOfficialRound(m, confirmedRow);
                }
              }
            }

            setHistoryByMode((prev) => {
              const next = { ...prev };
              for (const cfg of GAME_MODES) {
                const m = cfg.id;
                if (!histUpdate[m]) continue;
                const waitingP = waitingPeriodRef.current[m];
                const exclude = waitingP ? new Set([waitingP]) : undefined;
                const immutableList = Object.values(immutableRoundsRef.current[m]);
                next[m] = buildContinuousHistory(
                  m,
                  now,
                  [...immutableList, ...histUpdate[m]!, ...prev[m]],
                  60,
                  exclude
                );
              }
              return next;
            });

            setForcedResults((prev) => ({
              '30s': forcedUpdate['30s'] !== undefined ? forcedUpdate['30s'] : prev['30s'],
              '1m': forcedUpdate['1m'] !== undefined ? forcedUpdate['1m'] : prev['1m'],
              '3m': forcedUpdate['3m'] !== undefined ? forcedUpdate['3m'] : prev['3m'],
              '5m': forcedUpdate['5m'] !== undefined ? forcedUpdate['5m'] : prev['5m'],
            }));

            if (presetsUpdate['30s'] !== undefined) {
              gameStatePresetsRef.current['30s'] = presetsUpdate['30s'];
            }
            if (presetsUpdate['1m'] !== undefined) {
              gameStatePresetsRef.current['1m'] = presetsUpdate['1m'];
            }
            if (presetsUpdate['3m'] !== undefined) {
              gameStatePresetsRef.current['3m'] = presetsUpdate['3m'];
            }
            if (presetsUpdate['5m'] !== undefined) {
              gameStatePresetsRef.current['5m'] = presetsUpdate['5m'];
            }
            syncMergedPeriodPresets();
          },
          handleSnapshotError
        )
      );

      unsubs.push(
        subscribeToAdminPresets((adminPresetsByMode) => {
          markLiveReadSucceeded();
          adminPresetsRef.current = {
            '30s': adminPresetsByMode['30s'] ?? {},
            '1m': adminPresetsByMode['1m'] ?? {},
            '3m': adminPresetsByMode['3m'] ?? {},
            '5m': adminPresetsByMode['5m'] ?? {},
          };
          syncMergedPeriodPresets();
        })
      );

      unsubs.push(
        subscribeToRounds((roundsByMode) => {
          markLiveReadSucceeded();
          const now = getServerNowMs();
          for (const cfg of GAME_MODES) {
            const m = cfg.id;
            const rows = roundsByMode[m];
            if (!rows || rows.length === 0) continue;
            for (const r of rows) {
              if (!immutableRoundsRef.current[m][r.period]) {
                immutableRoundsRef.current[m][r.period] = r;
              }
              if (waitingPeriodRef.current[m] === r.period) {
                waitingPeriodRef.current[m] = null;
                setWaitingPeriodByMode((prev) =>
                  prev[m] === r.period ? { ...prev, [m]: null } : prev
                );
              }
            }
          }
          setHistoryByMode((prev) => {
            const next = { ...prev };
            for (const cfg of GAME_MODES) {
              const m = cfg.id;
              if (!roundsByMode[m]) continue;
              const waitingP = waitingPeriodRef.current[m];
              const exclude = waitingP ? new Set([waitingP]) : undefined;
              const immutableList = Object.values(immutableRoundsRef.current[m]);
              next[m] = buildContinuousHistory(
                m,
                now,
                [...immutableList, ...roundsByMode[m]!, ...prev[m]],
                60,
                exclude
              );
            }
            return next;
          });
        })
      );

      if (shouldLoadAdminFeeds) {
        unsubs.push(
          subscribeToBets(
            (list) => {
              markLiveReadSucceeded();
              setAllBets(list);
            },
            handleSnapshotError
          )
        );

        unsubs.push(
          subscribeToTransactions(
            (ledger, reqs) => {
              markLiveReadSucceeded();
              setTransactions(ledger);
              setPaymentRequests(reqs);
            },
            handleSnapshotError
          )
        );

        unsubs.push(
          subscribeToPendingPaymentRequests(
            (pendingReqs) => {
              markLiveReadSucceeded();
              setPendingPaymentRequests(pendingReqs);
            },
            handleSnapshotError
          )
        );

        unsubs.push(
          subscribeToAllSupportMessages(
            (msgs) => {
              markLiveReadSucceeded();
              setSupportMessages(msgs);
            },
            () => {
              // Suppress transient support_messages permission errors until rules are published
            }
          )
        );

        unsubs.push(
          subscribeToAllDragonTigerBets((dtList) => {
            setDragonTigerBets(dtList);
          })
        );
      } else if (session.currentUserMobile) {
        setPendingPaymentRequests([]);
        unsubs.push(
          subscribeToUserBets(
            session.currentUserMobile,
            (list) => {
              markLiveReadSucceeded();
              setAllBets(list);
            },
            handleSnapshotError
          )
        );

        unsubs.push(
          subscribeToDragonTigerUserBets(session.currentUserMobile, (dtList) => {
            setDragonTigerBets(dtList);
          })
        );

        unsubs.push(
          subscribeToUserTransactions(
            session.currentUserMobile,
            (ledger, reqs) => {
              markLiveReadSucceeded();
              setTransactions(ledger);
              setPaymentRequests(reqs);
            },
            handleSnapshotError
          )
        );

        unsubs.push(
          subscribeToUserSupportMessages(
            session.currentUserMobile,
            (msgs) => {
              markLiveReadSucceeded();
              setSupportMessages(msgs);
            },
            () => {
              // Suppress transient support_messages permission errors
            }
          )
        );
      }

      unsubs.push(
        subscribeToDragonTigerControl((dtState) => {
          setDragonTigerState(dtState);
        })
      );

      unsubs.push(
        subscribeToSettings(
          (cfg, settingsPresets) => {
            markLiveReadSucceeded();
            setSiteConfig(cfg);
            settingsPresetsRef.current = {
              '30s': settingsPresets?.['30s'] ?? {},
              '1m': settingsPresets?.['1m'] ?? {},
              '3m': settingsPresets?.['3m'] ?? {},
              '5m': settingsPresets?.['5m'] ?? {},
            };
            syncMergedPeriodPresets();
          },
          undefined,
          true
        )
      );

      await bootstrapFirestoreDefaults();
    })();

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void syncServerTimeFromHttpHeader();
        if (!firestoreConnectedRef.current) {
          setFirestoreRetryKey((k) => k + 1);
        }
      }
    };
    const handleOnline = () => {
      showToast('Back online! Re-syncing live game & wallet data...', 'success');
      void syncServerTimeFromHttpHeader();
      setFirestoreRetryKey((k) => k + 1);
    };
    const handleOffline = () => {
      firestoreConnectedRef.current = false;
      setConnectionStatus('offline');
      showToast(
        'You are offline. Reconnecting automatically when internet returns.',
        'info'
      );
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    // Ensure persistent deviceId is initialized on first visit and keep clock drift calibrated every 60s
    getOrCreateDeviceId();
    const driftSyncInterval = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void syncServerTimeFromHttpHeader();
      }
    }, 60_000);

    return () => {
      active = false;
      window.clearTimeout(hydrationFailsafe);
      window.clearInterval(driftSyncInterval);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      for (const unsub of unsubs) {
        unsub();
      }
    };
  }, [
    showToast,
    firestoreRetryKey,
    confirmOfficialRound,
    hasActiveSession,
    shouldLoadAdminFeeds,
    authReady,
    session.currentUserMobile,
    reauthenticateActiveSession,
    syncMergedPeriodPresets,
  ]);

  // Direct real-time listener on `rounds/{waitingPeriod}` for the active mode so
  // the moment Firestore confirms the official doc, the lock screen clears immediately.
  const activeWaitingPeriod = waitingPeriodByMode[activeMode];
  useEffect(() => {
    if (!activeWaitingPeriod || !firestoreConnectedRef.current) return;
    return subscribeToRoundDoc(activeMode, activeWaitingPeriod, (confirmed) => {
      confirmOfficialRound(activeMode, confirmed);
    });
  }, [activeMode, activeWaitingPeriod, confirmOfficialRound]);

  // Live Promotion subordinate network & bet volume subscriptions for regular players
  const directReferralMobilesKey = useMemo(() => {
    if (shouldLoadAdminFeeds || !session.currentUserMobile) return '';
    return users
      .filter((u) => u.mobile !== session.currentUserMobile)
      .map((u) => u.mobile)
      .sort()
      .join(',');
  }, [shouldLoadAdminFeeds, session.currentUserMobile, users]);

  useEffect(() => {
    if (!authReady || shouldLoadAdminFeeds || !directReferralMobilesKey) {
      setLevel2Referrals([]);
      return;
    }
    const directMobiles = directReferralMobilesKey.split(',').filter(Boolean);
    return subscribeToLevel2Referrals(directMobiles, (l2Users) => {
      setLevel2Referrals(l2Users);
    });
  }, [authReady, shouldLoadAdminFeeds, directReferralMobilesKey]);

  const allSubordinateMobilesKey = useMemo(() => {
    if (shouldLoadAdminFeeds || !session.currentUserMobile) return '';
    const mobiles = new Set<string>();
    if (directReferralMobilesKey) {
      for (const m of directReferralMobilesKey.split(',')) {
        if (m) mobiles.add(m);
      }
    }
    for (const u of level2Referrals) {
      if (u.mobile && u.mobile !== session.currentUserMobile) {
        mobiles.add(u.mobile);
      }
    }
    return Array.from(mobiles).sort().join(',');
  }, [shouldLoadAdminFeeds, session.currentUserMobile, directReferralMobilesKey, level2Referrals]);

  useEffect(() => {
    if (!authReady || shouldLoadAdminFeeds || !allSubordinateMobilesKey) {
      setSubordinateBets([]);
      return;
    }
    const mobiles = allSubordinateMobilesKey.split(',').filter(Boolean);
    return subscribeToSubordinateBets(mobiles, (bets) => {
      setSubordinateBets(bets);
    });
  }, [authReady, shouldLoadAdminFeeds, allSubordinateMobilesKey]);

  const promotionUsers = useMemo(() => {
    if (shouldLoadAdminFeeds || level2Referrals.length === 0) return users;
    const merged = new Map<string, UserAccount>();
    for (const u of users) merged.set(u.mobile, u);
    for (const u of level2Referrals) {
      if (!merged.has(u.mobile)) merged.set(u.mobile, u);
    }
    return Array.from(merged.values());
  }, [shouldLoadAdminFeeds, users, level2Referrals]);

  const promotionBets = useMemo(() => {
    if (shouldLoadAdminFeeds || subordinateBets.length === 0) return allBets;
    const merged = new Map<string, UserBet>();
    for (const b of allBets) merged.set(b.id, b);
    for (const b of subordinateBets) merged.set(b.id, b);
    return Array.from(merged.values());
  }, [shouldLoadAdminFeeds, allBets, subordinateBets]);

  // Live current user derived from Firestore `users` snapshot (with safe fallback for configured Admin during hydration)
  const currentUser = useMemo<UserAccount | null>(() => {
    if (!session.currentUserMobile) return null;
    const cleanSessionMobile =
      session.currentUserMobile.replace(/\D/g, '').slice(-10) ||
      session.currentUserMobile;
    const found = users.find(
      (u) =>
        u.mobile === session.currentUserMobile ||
        u.mobile === cleanSessionMobile
    );
    if (found) return found;
    if (
      (usersLoaded || adminViewOpen) &&
      (isConfiguredAdminMobile(cleanSessionMobile) || activeUserRole === 'admin')
    ) {
      const uid = cleanSessionMobile.slice(-6);
      return {
        id: cleanSessionMobile,
        uid,
        mobile: cleanSessionMobile,
        password: '',
        nickname: 'Admin Master',
        inviteCode: `WG${uid}`,
        role: 'admin',
        status: 'active',
        balance: 0,
        createdAt: getServerNowMs(),
        activity: {
          checkInStreak: 0,
          lastCheckInDate: null,
          claimedMissions: {},
          commissionBalance: 0,
          totalCommissionEarned: 0,
          commissionHistory: [],
        },
      };
    }
    return null;
  }, [users, session.currentUserMobile, usersLoaded, adminViewOpen, activeUserRole]);

  // Strict Admin visibility: ONLY when logged in as 9571157445 inside the dashboard
  const isCurrentUserAdmin = isStrictAdmin;

  // Auto-Admin Role Safeguard: if the configured Admin mobile logs in / restores session
  // and its Firestore doc doesn't yet have `role: 'admin'`, automatically sync it.
  useEffect(() => {
    if (!session.currentUserMobile || connectionStatus !== 'online') return;
    if (
      isConfiguredAdminMobile(session.currentUserMobile) &&
      currentUser?.role !== 'admin'
    ) {
      void ensureConfiguredAdminRoleInFirestore(session.currentUserMobile);
    }
  }, [session.currentUserMobile, currentUser, connectionStatus]);

  // Strict Session Integrity: verify blocked status, account existence, and admin role from live Firestore snapshot
  // Never close Admin Panel or wipe an admin session while Firestore snapshots are still loading or offline
  useEffect(() => {
    if (!session.currentUserMobile) {
      if (adminViewOpen) setAdminViewOpen(false);
      return;
    }

    if (
      currentUser &&
      currentUser.status === 'blocked' &&
      !isConfiguredAdminMobile(currentUser.mobile)
    ) {
      setSession((prev) => ({ ...prev, currentUserMobile: null }));
      setAdminViewOpen(false);
      setBetSelection(null);
      setWalletModalMode(null);
      showToast('Your account has been blocked by the administrator.', 'info');
      return;
    }

    if (usersLoaded && !currentUser) {
      if (
        connectionStatus !== 'online' ||
        users.length === 0 ||
        isConfiguredAdminMobile(session.currentUserMobile) ||
        activeUserRole === 'admin'
      ) {
        // Never erroneously wipe a valid session when offline, permission-restricted, admin, or still hydrating
        return;
      }
      setSession((prev) => ({ ...prev, currentUserMobile: null }));
      setAdminViewOpen(false);
      setBetSelection(null);
      setWalletModalMode(null);
      showToast('Your session has expired. Please log in again.', 'info');
      return;
    }

    if (
      adminViewOpen &&
      usersLoaded &&
      connectionStatus === 'online' &&
      !isCurrentUserAdmin
    ) {
      setAdminViewOpen(false);
    }
  }, [
    currentUser,
    isCurrentUserAdmin,
    activeUserRole,
    users.length,
    usersLoaded,
    session.currentUserMobile,
    adminViewOpen,
    connectionStatus,
    showToast,
  ]);

  // Synchronize Firebase Auth state (`onAuthStateChanged`) with active player session
  useEffect(() => {
    const unsub = subscribeToFirebaseAuthState((fbUser) => {
      setAuthUid(fbUser?.uid ?? null);
      setAuthReady(true);
      if (!fbUser || fbUser.isAnonymous) return;
      const authMobile = authEmailToMobile(fbUser.email);
      if (authMobile && !currentUserMobileRef.current) {
        setSession((prev) =>
          prev.currentUserMobile ? prev : { ...prev, currentUserMobile: authMobile }
        );
      }
    });
    return () => unsub();
  }, []);

  // Deduplicated overdue pending-bet settlement runner (login, refresh, tab resume, Home, My History)
  const triggerOverdueSettlement = useCallback(
    async (force = false, explicitNowMs?: number) => {
      const mobile = currentUserMobileRef.current;
      if (!mobile || !firestoreConnectedRef.current) return;
      if (overdueSettleLockRef.current) return;

      const now = Date.now();
      if (!force && now - lastOverdueSettleAtRef.current < 3000) return;

      overdueSettleLockRef.current = true;
      lastOverdueSettleAtRef.current = now;
      try {
        const res = await settleOverduePendingBetsInFirestore(
          mobile,
          explicitNowMs ?? getServerNowMs()
        );
        if (res.settledCount > 0) {
          if (res.totalPayout > 0) {
            soundEngine.playWin();
            showToast(
              `Settled ${res.settledCount} pending bet${
                res.settledCount > 1 ? 's' : ''
              } · +${formatINR(res.totalPayout)} credited to wallet!`
            );
          } else {
            showToast(
              `Settled ${res.settledCount} completed pending bet${
                res.settledCount > 1 ? 's' : ''
              }.`,
              'info'
            );
          }
        }
      } finally {
        overdueSettleLockRef.current = false;
      }
    },
    [showToast]
  );

  // Calibrate server time via Firestore serverTimestamp & recover any overdue pending bets
  // (e.g. if player logged out, refreshed, closed the app, or lost internet before 00:00)
  const recoveredSessionRef = useRef<string>('');
  useEffect(() => {
    if (!currentUser || connectionStatus !== 'online') return;
    const key = `${currentUser.mobile}:${firestoreRetryKey}`;
    if (recoveredSessionRef.current === key) return;
    recoveredSessionRef.current = key;

    void getAuthoritativeServerNowMs(currentUser.mobile).then((serverNow) => {
      setNowMs(serverNow);
      void triggerOverdueSettlement(true, serverNow);
    });
  }, [currentUser, connectionStatus, firestoreRetryKey, triggerOverdueSettlement]);

  // Also auto-settle overdue pending bets when returning to the app/tab
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible' && currentUserMobileRef.current) {
        void triggerOverdueSettlement(false);
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [triggerOverdueSettlement]);

  // Auto-settle if the user opens Home while any of their pending bets belong to an ended period
  useEffect(() => {
    if (!currentUser || navTab !== 'home' || connectionStatus !== 'online') return;
    const serverNow = getServerNowMs();
    const hasOverdueWinGo = allBets.some(
      (b) =>
        b.userId === currentUser.mobile &&
        b.status === 'pending' &&
        Boolean(MODE_MAP[b.mode]) &&
        b.period < getPeriodInfoForTime(b.mode, serverNow).period
    );
    const currentDtPeriod = getDragonTigerPeriodInfo(serverNow).period;
    const hasOverdueDt = dragonTigerBets.some(
      (b) =>
        b.userId === currentUser.mobile &&
        b.status === 'pending' &&
        Boolean(b.period) &&
        b.period < currentDtPeriod
    );
    if (hasOverdueWinGo || hasOverdueDt) {
      void triggerOverdueSettlement(false, serverNow);
    }
  }, [
    currentUser,
    navTab,
    connectionStatus,
    allBets,
    dragonTigerBets,
    triggerOverdueSettlement,
  ]);

  // Eagerly preload the Royal Girl & Tiger GIF on mount so it renders with 0ms delay after login
  useEffect(() => {
    const gifUrl =
      sanitizeSafeQrImageUrl(siteConfig.heroBannerGifUrl) ||
      DEFAULT_HERO_GIF_URL ||
      '/royal-hero.gif';
    const preloader = new Image();
    preloader.src = gifUrl;
  }, [siteConfig.heroBannerGifUrl]);

  // Strict one-way Post-Login transition: PostLoginGifSplash -> WelcomePopupModal -> FirstDepositBonusModal
  const handlePostLoginGifFinish = useCallback(() => {
    if (hasPlayedGifForSessionRef.current) return;
    hasPlayedGifForSessionRef.current = true;
    setShowPostLoginGif(false);
    setShowWelcomePopup(true);
  }, []);

  const handleConfirmWelcomePopup = useCallback(() => {
    soundEngine.playClick();
    setShowWelcomePopup(false);
    const todayIst = getIstDateKey(getServerNowMs());
    let dismissedToday = false;
    try {
      dismissedToday =
        localStorage.getItem(FIRST_DEPOSIT_DISMISS_STORAGE_KEY) === todayIst;
    } catch {
      dismissedToday = false;
    }
    if (!dismissedToday) {
      setFirstDepositModalOpen(true);
    }
  }, []);

  const handlePromoBannerTarget = useCallback((target: PromoBannerTarget) => {
    soundEngine.playClick();
    if (target === 'first_deposit') {
      setFirstDepositModalOpen(true);
    } else if (target === 'deposit') {
      setWalletModalMode('deposit');
    } else if (target === 'promotion') {
      setNavTab('promotion');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else {
      setNavTab('activity');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, []);

  // Compute live period info for active mode
  const activePeriodInfo = useMemo(
    () => getPeriodInfoForTime(activeMode, nowMs),
    [activeMode, nowMs]
  );

  // Auto-close bet slip during strict final 5-second lock or while awaiting Firestore result
  useEffect(() => {
    if ((activePeriodInfo.timeLeft <= 5 || activeWaitingPeriod) && betSelection) {
      setBetSelection(null);
    }
  }, [activePeriodInfo.timeLeft, activeWaitingPeriod, betSelection]);

  // Authentic WinGo countdown beep strictly once per second at 5, 4, 3, 2, 1
  const lastCountdownKeyRef = useRef<string>('');
  useEffect(() => {
    const tl = activePeriodInfo.timeLeft;
    if (
      currentUser &&
      !adminViewOpen &&
      navTab === 'home' &&
      tl <= 5 &&
      tl >= 1
    ) {
      const beepKey = `${activeMode}:${activePeriodInfo.period}:${tl}`;
      if (lastCountdownKeyRef.current !== beepKey) {
        lastCountdownKeyRef.current = beepKey;
        soundEngine.playCountdownBeep(beepKey);
      }
    } else if (tl > 5) {
      lastCountdownKeyRef.current = '';
    }
  }, [
    activeMode,
    activePeriodInfo.period,
    activePeriodInfo.timeLeft,
    navTab,
    currentUser,
    adminViewOpen,
  ]);

  // Play Win or Loss sound strictly ONCE per settled round right when ResultModal opens
  const lastResultSoundRoundRef = useRef<string>('');
  useEffect(() => {
    if (!resultPopup) return;
    const roundKey = `${resultPopup.mode}:${resultPopup.period}`;
    if (lastResultSoundRoundRef.current === roundKey) return;
    lastResultSoundRoundRef.current = roundKey;

    if (resultPopup.isWin) {
      soundEngine.playWin(roundKey);
    } else {
      soundEngine.playLoss(roundKey);
    }
  }, [resultPopup]);

  // ============================================================================
  // MASTER 1-SECOND MULTI-MODE CLOCK & ATOMIC FIRESTORE ROUND SETTLEMENT
  // ============================================================================
  useEffect(() => {
    let lastWholeSecond = Math.floor(getServerNowMs() / 1000);

    const interval = window.setInterval(() => {
      const currentNow = getServerNowMs();
      const wholeSecond = Math.floor(currentNow / 1000);
      if (wholeSecond === lastWholeSecond) return;
      lastWholeSecond = wholeSecond;

      setNowMs(currentNow);

      for (const cfg of GAME_MODES) {
        const info = getPeriodInfoForTime(cfg.id, currentNow);
        const prevPeriod = lastPeriodMapRef.current[cfg.id];
        if (info.period !== prevPeriod) {
          lastPeriodMapRef.current[cfg.id] = info.period;

          // At 0 seconds (round close / reveal), play distinct confirmation chime for active mode
          if (
            cfg.id === activeModeRef.current &&
            currentUserMobileRef.current &&
            !adminViewOpenRef.current &&
            navTabRef.current === 'home'
          ) {
            soundEngine.playRoundCloseChime(`${cfg.id}:${prevPeriod}`);
          }

          const rollKey = `${cfg.id}-${prevPeriod}`;
          if (rollingPeriodsRef.current.has(rollKey)) continue;
          rollingPeriodsRef.current.add(rollKey);

          if (!firestoreConnectedRef.current || !currentUserMobileRef.current) {
            const localResult = generateRoundResult(cfg.id, prevPeriod, currentNow, null);
            confirmOfficialRound(cfg.id, localResult);
            continue;
          }

          // Enter "Waiting for Result..." lock screen synchronously in the SAME batched render
          // as setNowMs(currentNow) so NO guessed or seeded number EVER flashes at 00:00!
          if (!immutableRoundsRef.current[cfg.id][prevPeriod]) {
            waitingPeriodRef.current[cfg.id] = prevPeriod;
            setWaitingPeriodByMode((prev) => ({ ...prev, [cfg.id]: prevPeriod }));
          }

          rollRoundAndSettleInFirestore({
            mode: cfg.id,
            finishedPeriod: prevPeriod,
            nextPeriod: info.period,
            nowMs: currentNow,
            currentUserMobile: currentUserMobileRef.current,
          })
            .then(({ roundResult, currentUserSummary, winnerAnnouncements }) => {
              // Lock official Firestore result immutably & clear "Waiting for Result..." screen
              confirmOfficialRound(cfg.id, roundResult);

              if (winnerAnnouncements.length > 0) {
                setRecentWinMarquee((curr) =>
                  [...winnerAnnouncements, ...curr].slice(0, 10)
                );
              }
              if (currentUserSummary && !adminViewOpenRef.current) {
                const netProfit = roundCurrency(
                  currentUserSummary.totalPayout - currentUserSummary.totalBet
                );
                const isWin = currentUserSummary.totalPayout > 0;
                setResultPopup({
                  period: prevPeriod,
                  mode: cfg.id,
                  result: roundResult,
                  totalBet: currentUserSummary.totalBet,
                  totalPayout: currentUserSummary.totalPayout,
                  netProfit,
                  isWin,
                  betsCount: currentUserSummary.betsCount,
                });
              }
            })
            .catch(() => {
              // Retry once after brief backoff if network flickered during rollover
              window.setTimeout(() => {
                if (waitingPeriodRef.current[cfg.id] !== prevPeriod) return;
                rollRoundAndSettleInFirestore({
                  mode: cfg.id,
                  finishedPeriod: prevPeriod,
                  nextPeriod: info.period,
                  nowMs: getServerNowMs(),
                  currentUserMobile: currentUserMobileRef.current,
                })
                  .then(({ roundResult }) => {
                    confirmOfficialRound(cfg.id, roundResult);
                  })
                  .catch(() => {
                    if (waitingPeriodRef.current[cfg.id] === prevPeriod) {
                      waitingPeriodRef.current[cfg.id] = null;
                      setWaitingPeriodByMode((prev) =>
                        prev[cfg.id] === prevPeriod ? { ...prev, [cfg.id]: null } : prev
                      );
                    }
                  });
              }, 1500);
            })
            .finally(() => {
              // Keep rollingPeriodsRef bounded
              if (rollingPeriodsRef.current.size > 40) {
                const first = rollingPeriodsRef.current.values().next().value;
                if (first) rollingPeriodsRef.current.delete(first);
              }
            });
        }
      }
    }, 200);

    return () => window.clearInterval(interval);
  }, [confirmOfficialRound]);

  // ============================================================================
  // AUTH HANDLERS (LIVE FIRESTORE)
  // ============================================================================
  const handleLogin = useCallback(
    async ({
      mobile,
      password,
      remember,
    }: {
      mobile: string;
      password: string;
      remember: boolean;
    }): Promise<{ error?: string; countAsFailure?: boolean } | null> => {
      const res = await loginUserFromFirestore(mobile, password);
      if (res.error || !res.user) {
        return {
          error: res.error || 'Login failed. Please check your credentials.',
          countAsFailure: res.countAsFailure,
        };
      }

      firestoreConnectedRef.current = true;
      silentAuthRetriedRef.current = false;
      sessionAuthCredRef.current = { mobile: res.user.mobile, password };
      setActiveUserRole(
        isConfiguredAdminMobile(res.user.mobile) ? 'admin' : 'user'
      );
      setConnectionStatus('online');
      setUsersLoaded(true);
      // Ensure user exists in local state immediately while live listeners mount with fresh Auth token
      setUsers((prev) =>
        prev.some((u) => u.mobile === res.user!.mobile)
          ? prev.map((u) => (u.mobile === res.user!.mobile ? res.user! : u))
          : [res.user!, ...prev]
      );
      setSession((prev) => ({
        ...prev,
        currentUserMobile: res.user!.mobile,
        rememberedLogin: remember
          ? { mobile, remember: true }
          : { mobile: '', remember: false },
      }));
      setFirestoreRetryKey((k) => k + 1);
      setNavTab('home');
      setAdminViewOpen(false);
      setSupportModalOpen(false);
      // Trigger Step 1 of post-login sequence ONLY ONCE on fresh login: 2.2s Royal GIF -> Welcome -> First Deposit
      hasPlayedGifForSessionRef.current = false;
      setShowWelcomePopup(false);
      setFirstDepositModalOpen(false);
      setShowPostLoginGif(true);
      soundEngine.playBetConfirm();
      showToast(`Welcome back, ${res.user.nickname}!`);
      return null;
    },
    [showToast]
  );

  const handleRegister = useCallback(
    async ({
      mobile,
      password,
      inviteCode,
    }: {
      mobile: string;
      password: string;
      inviteCode: string;
    }): Promise<string | null> => {
      const deviceId = getOrCreateDeviceId();
      const res = await registerUserInFirestore({
        mobile,
        password,
        inviteCode,
        existingUsers: usersRef.current,
        welcomeBonus: siteConfig.welcomeBonus,
        deviceId,
      });
      if (res.error || !res.user) {
        return res.error || 'Registration failed.';
      }

      firestoreConnectedRef.current = true;
      silentAuthRetriedRef.current = false;
      sessionAuthCredRef.current = { mobile: res.user.mobile, password };
      setConnectionStatus('online');
      setUsersLoaded(true);
      setUsers((prev) =>
        prev.some((u) => u.mobile === res.user!.mobile)
          ? prev
          : [res.user!, ...prev]
      );
      setSession((prev) => ({
        ...prev,
        currentUserMobile: res.user!.mobile,
      }));
      setFirestoreRetryKey((k) => k + 1);
      setNavTab('home');
      setAdminViewOpen(false);
      setSupportModalOpen(false);
      // Trigger Step 1 of post-login sequence ONLY ONCE on fresh registration
      hasPlayedGifForSessionRef.current = false;
      setShowWelcomePopup(false);
      setFirstDepositModalOpen(false);
      setShowPostLoginGif(true);
      soundEngine.playWin();
      showToast(
        res.duplicateDeviceRestricted || res.user.balance <= 0
          ? `Registered! UID ${res.user.uid} created.`
          : `Registered! UID ${res.user.uid} created with ${formatINR(
              res.user.balance
            )} welcome bonus.`
      );
      return null;
    },
    [siteConfig.welcomeBonus, showToast]
  );

  const handleLogout = useCallback(() => {
    sessionAuthCredRef.current = null;
    silentAuthRetriedRef.current = false;
    void signOutFirebaseAuth();
    setSession((prev) => ({ ...prev, currentUserMobile: null }));
    setActiveUserRole(null);
    setUsers([]);
    setLevel2Referrals([]);
    setAllBets([]);
    setDragonTigerBets([]);
    setSubordinateBets([]);
    setTransactions([]);
    setPaymentRequests([]);
    setPendingPaymentRequests([]);
    setSupportMessages([]);
    setConnectionStatus('online');
    setAdminViewOpen(false);
    setSelectedGame('lobby');
    setSupportModalOpen(false);
    setWebsiteQrModalOpen(false);
    hasPlayedGifForSessionRef.current = false;
    setShowPostLoginGif(false);
    setShowWelcomePopup(false);
    setFirstDepositModalOpen(false);
    setBetSelection(null);
    setResultPopup(null);
    setWalletModalMode(null);
    soundEngine.playClick();
    showToast('Logged out successfully', 'info');
  }, [showToast]);

  // ============================================================================
  // DRAGON TIGER LIVE HANDLERS (WALLET BET, SETTLEMENT & ADMIN OVERRIDE)
  // ============================================================================
  const handlePlaceDragonTigerBet = useCallback(
    async ({
      period,
      side,
      amount,
    }: {
      period: string;
      side: DragonTigerSide;
      amount: number;
    }): Promise<boolean> => {
      const mobile = currentUserMobileRef.current;
      if (!mobile) return false;

      const res = await placeDragonTigerBetInFirestore({
        userMobile: mobile,
        period,
        side,
        amount,
      });

      if (!res.ok) {
        showToast(res.error || 'Could not place bet right now.', 'info');
        return false;
      }

      soundEngine.playBetConfirm();
      const sideLabel =
        side === 'dragon' ? 'Dragon' : side === 'tiger' ? 'Tiger' : 'Tie';
      showToast(`Bet ${formatINR(amount)} placed on ${sideLabel}!`);
      return true;
    },
    [showToast]
  );

  const handleRevealDragonTigerRound = useCallback(
    async (period: string): Promise<DragonTigerRoundResult | null> => {
      const mobile = currentUserMobileRef.current ?? '';
      const res = await settleDragonTigerRoundInFirestore({
        period,
        userMobile: mobile,
      });

      if (res.result) {
        setDragonTigerState((prev) => ({
          ...prev,
          history: [
            res.result!,
            ...prev.history.filter((r) => r.period !== res.result!.period),
          ].slice(0, 30),
        }));
      }

      if (res.settledCount > 0) {
        if (res.totalPayout > 0 && res.netProfit >= 0) {
          soundEngine.playWin(`dt:${period}`);
          showToast(
            `Dragon Tiger Win! +${formatINR(res.totalPayout)} credited to wallet`
          );
        } else if (res.totalPayout > 0) {
          soundEngine.playClick();
          showToast(
            `Tie! 50% stake refund (+${formatINR(res.totalPayout)}) credited`,
            'info'
          );
        } else {
          soundEngine.playLoss(`dt:${period}`);
        }
      }

      return res.result ?? null;
    },
    [showToast]
  );

  const handleSetDragonTigerPreset = useCallback(
    async ({
      periodId,
      side,
      isCurrentPeriod,
    }: {
      periodId: string;
      side: DragonTigerSide | null;
      isCurrentPeriod: boolean;
    }): Promise<{ ok: boolean; error?: string }> => {
      const rawMobile = currentUserMobileRef.current;
      if (!rawMobile) {
        return { ok: false, error: 'Unauthorized: admin privileges required.' };
      }
      const adminMobile = rawMobile.replace(/\D/g, '').slice(-10) || rawMobile;
      if (!isConfiguredAdminMobile(adminMobile)) {
        showToast('Unauthorized: verified admin privileges required.', 'info');
        return { ok: false, error: 'Unauthorized: verified admin privileges required.' };
      }

      const res = await setDragonTigerPresetInFirestore({
        periodId,
        side,
        isCurrentPeriod,
        adminMobile,
      });
      if (res.ok) {
        showToast(
          side
            ? `Dragon Tiger locked to ${side.toUpperCase()} for ${periodId}`
            : `Dragon Tiger reset to Auto Fair for ${periodId}`
        );
      } else if (res.error) {
        showToast(res.error, 'info');
      }
      return res;
    },
    [showToast]
  );

  // ============================================================================
  // PLAYER GAMEPLAY & WALLET HANDLERS (ATOMIC FIRESTORE TRANSACTIONS)
  // ============================================================================
  const handleConfirmBet = useCallback(
    async ({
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
      // Strict transaction lock prevents double-tap or rapid bet spam
      if (betTxLockRef.current) return;

      const mobile = currentUserMobileRef.current;
      if (!mobile) return;

      const liveUser = usersRef.current.find((u) => u.mobile === mobile);
      if (!liveUser) {
        showToast('Session expired. Please log in again.', 'info');
        setBetSelection(null);
        return;
      }
      if (liveUser.status === 'blocked') {
        showToast('Your account is blocked.', 'info');
        setBetSelection(null);
        return;
      }

      // Strict input validation: reject NaN, negative, < ₹1, or > live Firestore balance
      if (
        !Number.isFinite(unitAmount) ||
        !Number.isFinite(quantity) ||
        !Number.isFinite(multiplier) ||
        unitAmount < 1 ||
        quantity < 1 ||
        multiplier < 1
      ) {
        showToast('Invalid bet amount. Minimum bet is ₹1.', 'info');
        return;
      }

      const computedTotal = roundCurrency(unitAmount * quantity * multiplier);
      if (!Number.isFinite(computedTotal) || computedTotal < 1) {
        showToast('Invalid bet amount. Minimum bet is ₹1.', 'info');
        return;
      }
      if (computedTotal > liveUser.balance) {
        showToast('Insufficient wallet balance. Please deposit funds to continue.', 'info');
        return;
      }

      const serverNow = getServerNowMs();
      const currentInfo = getPeriodInfoForTime(activeMode, serverNow);
      if (currentInfo.timeLeft <= 5 || currentInfo.periodEndMs - serverNow <= 5000) {
        showToast('Betting Closed — Calculating Result', 'info');
        setBetSelection(null);
        return;
      }

      betTxLockRef.current = true;
      setBetSubmitting(true);
      try {
        let res = await placeBetInFirestore({
          mobile,
          mode: activeMode,
          period: currentInfo.period,
          selection,
          unitAmount,
          quantity,
          multiplier,
        });

        // If direct write failed due to auth/permission, silently refresh Firebase Auth & retry once
        if ((res.error || !res.bet) && res.error?.toLowerCase().includes('unable to complete')) {
          const reauthed = await reauthenticateActiveSession();
          if (reauthed) {
            res = await placeBetInFirestore({
              mobile,
              mode: activeMode,
              period: currentInfo.period,
              selection,
              unitAmount,
              quantity,
              multiplier,
            });
          }
          if (res.error || !res.bet) {
            setConnectionStatus(
              typeof navigator !== 'undefined' && navigator.onLine === false
                ? 'offline'
                : 'permission-denied'
            );
          }
        }

        if (res.error || !res.bet) {
          showToast(res.error || 'Could not place bet.', 'info');
          return;
        }

        setConnectionStatus('online');
        soundEngine.playBetConfirm();
        setBetSelection(null);
        showToast(
          `Bet placed: ${formatINR(res.bet.totalAmount)} (Contract ${formatINR(
            res.bet.contractAmount
          )}) on ${selection.label}`
        );
      } finally {
        betTxLockRef.current = false;
        setBetSubmitting(false);
      }
    },
    [activeMode, reauthenticateActiveSession, showToast]
  );

  const handleSubmitPaymentRequest = useCallback(
    async (
      payload: PaymentSubmitPayload
    ): Promise<{ ok: boolean; error?: string }> => {
      if (paymentTxLockRef.current) {
        return { ok: false, error: 'Submitting request, please wait...' };
      }
      const mobile = currentUserMobileRef.current;
      if (!mobile) {
        showToast('Your session has expired. Please log in again.', 'info');
        return { ok: false, error: 'Your session has expired. Please log in again.' };
      }

      paymentTxLockRef.current = true;
      try {
        let res = await submitPaymentRequestInFirestore({
          mobile,
          type: payload.type,
          amount: payload.amount,
          reference: payload.reference,
          method: payload.method,
          bankAccount: payload.bankAccount,
          upiId: payload.upiId,
        });
        if (!res.ok && res.error?.toLowerCase().includes('unable to complete')) {
          const reauthed = await reauthenticateActiveSession();
          if (reauthed) {
            res = await submitPaymentRequestInFirestore({
              mobile,
              type: payload.type,
              amount: payload.amount,
              reference: payload.reference,
              method: payload.method,
              bankAccount: payload.bankAccount,
              upiId: payload.upiId,
            });
          }
          if (!res.ok) {
            setConnectionStatus(
              typeof navigator !== 'undefined' && navigator.onLine === false
                ? 'offline'
                : 'permission-denied'
            );
          }
        }
        if (!res.ok) {
          const errMsg = res.error || 'Request failed. Please try again.';
          showToast(errMsg, 'info');
          return { ok: false, error: errMsg };
        }

        setConnectionStatus('online');
        soundEngine.playBetConfirm();
        showToast(
          payload.type === 'deposit'
            ? `Deposit request of ${formatINR(payload.amount)} submitted (Pending Admin verification)`
            : `Withdraw request of ${formatINR(payload.amount)} submitted (Held pending Admin payout)`
        );
        return { ok: true };
      } finally {
        paymentTxLockRef.current = false;
      }
    },
    [reauthenticateActiveSession, showToast]
  );



  const handleClaimCheckIn = useCallback(async () => {
    if (checkInTxLockRef.current) return;
    const mobile = currentUserMobileRef.current;
    if (!mobile) return;
    checkInTxLockRef.current = true;
    try {
      const res = await claimCheckInInFirestore(mobile);
      if (res.ok && res.reward) {
        soundEngine.playWin();
        showToast(
          `Day ${res.day} Check-in claimed! +${formatINR(res.reward)} added to wallet`
        );
      } else if (res.error) {
        showToast(res.error, 'info');
      }
    } finally {
      checkInTxLockRef.current = false;
    }
  }, [showToast]);

  const handleClaimMission = useCallback(
    async (missionId: string, reward: number, title: string) => {
      if (missionTxLockRef.current) return;
      const mobile = currentUserMobileRef.current;
      if (!mobile) return;
      missionTxLockRef.current = true;
      try {
        const res = await claimMissionInFirestore(mobile, missionId, reward, title);
        if (res.ok) {
          soundEngine.playWin();
          showToast(
            `Daily mission claimed! +${formatINR(res.reward ?? reward)} added to wallet`
          );
        } else if (res.error) {
          showToast(res.error, 'info');
        }
      } finally {
        missionTxLockRef.current = false;
      }
    },
    [showToast]
  );

  const handleClaimCommission = useCallback(async () => {
    if (commissionTxLockRef.current) return;
    const mobile = currentUserMobileRef.current;
    if (!mobile) return;
    commissionTxLockRef.current = true;
    try {
      const res = await claimPromotionCommissionInFirestore(mobile);
      if (res.ok && res.amount) {
        soundEngine.playWin();
        showToast(
          `Transferred ${formatINR(res.amount)} commission to your Main Wallet!`
        );
      } else if (res.error) {
        showToast(res.error, 'info');
      }
    } finally {
      commissionTxLockRef.current = false;
    }
  }, [showToast]);

  // ============================================================================
  // ADMIN PANEL HANDLERS (REAL-TIME FIRESTORE SYNC ACROSS ALL PHONES)
  // ============================================================================
  const getVerifiedAdminMobile = useCallback((): string | null => {
    const rawMobile = currentUserMobileRef.current;
    if (!rawMobile) return null;
    const mobile = rawMobile.replace(/\D/g, '').slice(-10) || rawMobile;
    if (isConfiguredAdminMobile(mobile)) return mobile;
    showToast('Unauthorized: verified admin privileges required.', 'info');
    return null;
  }, [showToast]);

  const handleOpenAdminPanel = useCallback(async () => {
    const rawMobile = currentUserMobileRef.current;
    if (!rawMobile) return;
    const mobile = rawMobile.replace(/\D/g, '').slice(-10) || rawMobile;

    if (isConfiguredAdminMobile(mobile)) {
      setActiveUserRole('admin');
      soundEngine.playClick();
      setAdminViewOpen(true);
      void ensureConfiguredAdminRoleInFirestore(mobile);
      return;
    }

    if (adminOpenLockRef.current) return;
    adminOpenLockRef.current = true;
    try {
      const isVerifiedAdmin = await verifyAdminRoleInFirestore(mobile);
      if (!isVerifiedAdmin) {
        showToast('Unauthorized: verified admin privileges required.', 'info');
        return;
      }
      setActiveUserRole('admin');
      soundEngine.playClick();
      setAdminViewOpen(true);
    } finally {
      adminOpenLockRef.current = false;
    }
  }, [showToast]);

  const handleSetPeriodPreset = useCallback(
    async ({
      mode,
      periodId,
      number,
      isCurrentPeriod,
    }: {
      mode: GameModeId;
      periodId: string;
      number: number | null;
      isCurrentPeriod: boolean;
    }): Promise<{ ok: boolean; error?: string }> => {
      const adminMobile = getVerifiedAdminMobile();
      if (!adminMobile) {
        return { ok: false, error: 'Unauthorized: verified admin privileges required.' };
      }
      let res = await setPeriodPresetInFirestore({
        mode,
        periodId,
        number,
        isCurrentPeriod,
        adminMobile,
      });
      if (!res.ok) {
        const reauthed = await reauthenticateActiveSession();
        if (reauthed) {
          res = await setPeriodPresetInFirestore({
            mode,
            periodId,
            number,
            isCurrentPeriod,
            adminMobile,
          });
        }
      }
      if (!res.ok) {
        if (typeof navigator !== 'undefined' && navigator.onLine === false) {
          setConnectionStatus('offline');
        }
        const errMsg =
          res.error || 'Could not save result lock to Firestore. Please retry.';
        showToast(errMsg, 'info');
        return { ok: false, error: errMsg };
      }

      // Immediately reflect locked/cleared result across all preset source refs & UI state
      if (number === null) {
        const nextAdmin = { ...(adminPresetsRef.current[mode] ?? {}) };
        delete nextAdmin[periodId];
        adminPresetsRef.current = { ...adminPresetsRef.current, [mode]: nextAdmin };

        const nextGame = { ...(gameStatePresetsRef.current[mode] ?? {}) };
        delete nextGame[periodId];
        gameStatePresetsRef.current = { ...gameStatePresetsRef.current, [mode]: nextGame };

        const nextSettings = { ...(settingsPresetsRef.current[mode] ?? {}) };
        delete nextSettings[periodId];
        settingsPresetsRef.current = { ...settingsPresetsRef.current, [mode]: nextSettings };
      } else {
        adminPresetsRef.current = {
          ...adminPresetsRef.current,
          [mode]: {
            ...(adminPresetsRef.current[mode] ?? {}),
            [periodId]: number,
          },
        };
      }
      syncMergedPeriodPresets();
      if (isCurrentPeriod) {
        setForcedResults((prev) => ({ ...prev, [mode]: number }));
      }
      firestoreConnectedRef.current = true;
      setConnectionStatus('online');
      soundEngine.playBetConfirm();
      showToast(
        number !== null
          ? `Locked #${number} for ${MODE_MAP[mode].label} Period ${periodId}`
          : `Cleared lock for ${MODE_MAP[mode].label} Period ${periodId} (Auto mode)`,
        'success'
      );
      return { ok: true };
    },
    [getVerifiedAdminMobile, reauthenticateActiveSession, showToast]
  );

  const handleAdjustUserBalance = useCallback(
    async (
      mobile: string,
      delta: number
    ): Promise<{ ok: boolean; error?: string }> => {
      const adminMobile = getVerifiedAdminMobile();
      if (!adminMobile) {
        const errMsg = 'Unauthorized: verified Admin privileges required.';
        showToast(errMsg, 'info');
        return { ok: false, error: errMsg };
      }
      let res = await adjustUserBalanceInFirestore(mobile, delta, adminMobile);
      if (!res.ok) {
        const reauthed = await reauthenticateActiveSession();
        if (reauthed) {
          res = await adjustUserBalanceInFirestore(mobile, delta, adminMobile);
        }
      }
      if (!res.ok) {
        const errMsg =
          res.error || 'Could not adjust user balance. Please retry.';
        showToast(errMsg, 'info');
        return { ok: false, error: errMsg };
      }

      const cleanTarget = mobile.replace(/\D/g, '').slice(-10) || mobile;
      if (typeof res.nextBalance === 'number') {
        const nextBal = res.nextBalance;
        setUsers((prev) =>
          prev.map((u) =>
            u.mobile === cleanTarget || u.id === mobile
              ? { ...u, balance: nextBal }
              : u
          )
        );
      }

      firestoreConnectedRef.current = true;
      setConnectionStatus('online');
      soundEngine.playBetConfirm();
      const actualDelta = res.actualDelta ?? delta;
      const nick = res.nickname || cleanTarget;
      showToast(
        actualDelta >= 0
          ? `Added ${formatINR(actualDelta)} to ${nick}'s wallet`
          : `Deducted ${formatINR(Math.abs(actualDelta))} from ${nick}'s wallet`
      );
      return { ok: true };
    },
    [getVerifiedAdminMobile, reauthenticateActiveSession, showToast]
  );

  const handleToggleBlockUser = useCallback(
    async (mobile: string) => {
      const adminMobile = getVerifiedAdminMobile();
      if (!adminMobile || mobile === adminMobile) return;
      let res = await toggleUserBlockedInFirestore(mobile, adminMobile);
      if (!res) {
        const reauthed = await reauthenticateActiveSession();
        if (reauthed) {
          res = await toggleUserBlockedInFirestore(mobile, adminMobile);
        }
      }
      if (!res) {
        showToast('Could not update user status. Please retry.', 'info');
        return;
      }
      setConnectionStatus('online');
      soundEngine.playClick();
      showToast(
        res.nextBlocked
          ? `Blocked ${res.nickname} (+91 ${mobile})`
          : `Unblocked ${res.nickname} (+91 ${mobile})`,
        'info'
      );
    },
    [getVerifiedAdminMobile, reauthenticateActiveSession, showToast]
  );

  const handleProcessRequest = useCallback(
    async (requestId: string, action: 'approve' | 'reject') => {
      const adminMobile = getVerifiedAdminMobile();
      if (!adminMobile) return;
      let res = await processPaymentRequestInFirestore(
        requestId,
        action,
        adminMobile
      );
      if (!res.ok) {
        const reauthed = await reauthenticateActiveSession();
        if (reauthed) {
          res = await processPaymentRequestInFirestore(
            requestId,
            action,
            adminMobile
          );
        }
      }
      if (res.ok && res.toastText) {
        setConnectionStatus('online');
        soundEngine.playBetConfirm();
        showToast(res.toastText);
      } else if (!res.ok) {
        showToast(res.error || 'Could not process payment request.', 'info');
      }
    },
    [getVerifiedAdminMobile, reauthenticateActiveSession, showToast]
  );

  const handleSaveSiteConfig = useCallback(
    async (config: SiteConfig): Promise<{ ok: boolean; error?: string }> => {
      const adminMobile = getVerifiedAdminMobile();
      if (!adminMobile) {
        return { ok: false, error: 'Unauthorized: admin access required.' };
      }
      let res = await saveGlobalSettingsInFirestore(config, adminMobile);
      if (!res.ok) {
        const reauthed = await reauthenticateActiveSession();
        if (reauthed) {
          res = await saveGlobalSettingsInFirestore(config, adminMobile);
        }
      }
      if (res.ok) {
        setConnectionStatus('online');
        soundEngine.playBetConfirm();
        showToast('Global UPI/QR & platform settings synced to Firebase!');
      } else {
        showToast(res.error || 'Could not save settings to Firebase.', 'info');
      }
      return res;
    },
    [getVerifiedAdminMobile, reauthenticateActiveSession, showToast]
  );

  const handleChangeAdminPassword = useCallback(
    async ({
      currentPassword,
      newPassword,
    }: {
      currentPassword: string;
      newPassword: string;
    }): Promise<{ ok: boolean; error?: string }> => {
      const mobile = currentUserMobileRef.current;
      const isAllowed = Boolean(mobile && isConfiguredAdminMobile(mobile));
      if (!mobile || !isAllowed) {
        return { ok: false, error: 'Unauthorized: admin access required.' };
      }

      const res = await changeAdminPasswordInFirestore({
        mobile,
        currentPassword,
        newPassword,
      });
      if (res.ok) {
        sessionAuthCredRef.current = { mobile, password: newPassword };
        soundEngine.playBetConfirm();
        showToast('Admin password updated and encrypted with SHA-256!');
      }
      return res;
    },
    [showToast]
  );

  const handleUpdatePreferences = useCallback((partial: Partial<UserSettings>) => {
    if (typeof partial.soundEnabled === 'boolean') {
      soundEngine.setEnabled(partial.soundEnabled);
      if (partial.soundEnabled) {
        soundEngine.unlock();
        soundEngine.playClick();
      }
    }
    setSession((prev) => ({
      ...prev,
      preferences: {
        soundEnabled: partial.soundEnabled ?? prev.preferences.soundEnabled,
        language: partial.language ?? prev.preferences.language,
        autoCloseResult: partial.autoCloseResult ?? prev.preferences.autoCloseResult,
      },
    }));
  }, []);

  const handleChangeUserPassword = useCallback(
    async ({
      currentPassword,
      newPassword,
    }: {
      currentPassword: string;
      newPassword: string;
    }): Promise<{ ok: boolean; error?: string }> => {
      const mobile = currentUserMobileRef.current;
      if (!mobile) {
        return { ok: false, error: 'Your session has expired. Please log in again.' };
      }
      const res = await changeUserPasswordInFirestore({
        mobile,
        currentPassword,
        newPassword,
      });
      if (res.ok) {
        sessionAuthCredRef.current = { mobile, password: newPassword };
        soundEngine.playBetConfirm();
        showToast('Password updated successfully!');
      }
      return res;
    },
    [showToast]
  );

  const handleUpdateNickname = useCallback(
    async (nickname: string) => {
      const mobile = currentUserMobileRef.current;
      if (!mobile) return;
      await updateUserNicknameInFirestore(mobile, nickname);
      showToast('Profile name updated', 'info');
    },
    [showToast]
  );

  // ============================================================================
  // CUSTOMER SUPPORT CHAT HANDLERS (PLAYER & ADMIN)
  // ============================================================================
  const handleSendUserSupportMessage = useCallback(
    async (text: string): Promise<{ ok: boolean; error?: string }> => {
      const rawMobile = currentUserMobileRef.current;
      if (!rawMobile) {
        return { ok: false, error: 'Your session has expired. Please log in again.' };
      }
      const cleanMobile = rawMobile.replace(/\D/g, '').slice(-10) || rawMobile;
      const liveUser = usersRef.current.find((u) => u.mobile === cleanMobile);
      const payload = {
        userMobile: cleanMobile,
        userUid: liveUser?.uid || cleanMobile.slice(-6),
        userNickname: liveUser?.nickname || `Player_${cleanMobile.slice(-4)}`,
        sender: 'user' as const,
        text,
      };
      let res = await sendSupportMessageInFirestore(payload);
      if (!res.ok) {
        const reauthed = await reauthenticateActiveSession();
        if (reauthed) {
          res = await sendSupportMessageInFirestore(payload);
        }
      }
      if (res.ok) {
        soundEngine.playClick();
      }
      return { ok: res.ok, error: res.error };
    },
    [reauthenticateActiveSession]
  );

  const handleSendGuestSupportMessage = useCallback(
    async ({
      mobile,
      text,
    }: {
      mobile: string;
      text: string;
    }): Promise<{ ok: boolean; error?: string }> => {
      const cleanMobile = mobile.replace(/\D/g, '').slice(-10);
      if (cleanMobile.length !== 10) {
        return { ok: false, error: 'Please enter a valid 10-digit mobile number.' };
      }
      const trimmed = text.trim();
      if (!trimmed) {
        return { ok: false, error: 'Please describe your login or account issue.' };
      }
      const res = await sendSupportMessageInFirestore({
        userMobile: cleanMobile,
        userUid: 'guest',
        userNickname: `Login Help (${cleanMobile.slice(-4)})`,
        sender: 'user',
        text: trimmed,
      });
      if (res.ok) {
        soundEngine.playBetConfirm();
        showToast('Message sent to Support Team! They will assist you shortly.');
      }
      return { ok: res.ok, error: res.error };
    },
    [showToast]
  );

  const handleMarkSupportThreadRead = useCallback((userMobile: string) => {
    const cleanMobile = userMobile.replace(/\D/g, '').slice(-10) || userMobile;
    const unreadIds = supportMessagesRef.current
      .filter(
        (m) => m.userMobile === cleanMobile && m.sender === 'user' && !m.readByAdmin
      )
      .map((m) => m.id);
    if (unreadIds.length === 0) return;

    const unreadSet = new Set(unreadIds);
    setSupportMessages((prev) =>
      prev.map((m) => (unreadSet.has(m.id) ? { ...m, readByAdmin: true } : m))
    );
    void markSupportMessagesReadInFirestore(unreadIds);
  }, []);

  const handleAdminReplySupport = useCallback(
    async (params: {
      userMobile: string;
      userUid: string;
      userNickname: string;
      text: string;
    }): Promise<{ ok: boolean; error?: string }> => {
      const adminMobile = getVerifiedAdminMobile();
      if (!adminMobile) {
        return { ok: false, error: 'Unauthorized: verified Admin privileges required.' };
      }
      const payload = {
        userMobile: params.userMobile,
        userUid: params.userUid,
        userNickname: params.userNickname,
        sender: 'admin' as const,
        text: params.text,
      };
      let res = await sendSupportMessageInFirestore(payload);
      if (!res.ok) {
        const reauthed = await reauthenticateActiveSession();
        if (reauthed) {
          res = await sendSupportMessageInFirestore(payload);
        }
      }
      if (res.ok) {
        handleMarkSupportThreadRead(params.userMobile);
        soundEngine.playBetConfirm();
      } else if (res.error) {
        showToast(res.error, 'info');
      }
      return { ok: res.ok, error: res.error };
    },
    [
      getVerifiedAdminMobile,
      reauthenticateActiveSession,
      handleMarkSupportThreadRead,
      showToast,
    ]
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

  // Merge dedicated pending payment requests with recent requests so pending approvals never drop off
  const mergedPaymentRequests = useMemo(() => {
    const byId = new Map<string, PaymentRequest>();
    for (const r of paymentRequests) byId.set(r.id, r);
    for (const r of pendingPaymentRequests) byId.set(r.id, r);
    return Array.from(byId.values()).sort(
      (a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0)
    );
  }, [paymentRequests, pendingPaymentRequests]);

  // Derived user-scoped data
  const currentUserBets = useMemo(
    () => (currentUser ? allBets.filter((b) => b.userId === currentUser.mobile) : []),
    [allBets, currentUser]
  );

  const currentUserTxs = useMemo(
    () =>
      currentUser ? transactions.filter((t) => t.userId === currentUser.mobile) : [],
    [transactions, currentUser]
  );

  const currentUserRequests = useMemo(
    () =>
      currentUser
        ? mergedPaymentRequests.filter((r) => r.userId === currentUser.mobile)
        : [],
    [mergedPaymentRequests, currentUser]
  );

  const currentUserSupportMessages = useMemo(
    () =>
      currentUser
        ? supportMessages.filter((m) => m.userMobile === currentUser.mobile)
        : [],
    [supportMessages, currentUser]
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

  const activeModeHistory = useMemo(() => {
    const exclude = activeWaitingPeriod ? new Set([activeWaitingPeriod]) : undefined;
    const immutableList = Object.values(immutableRoundsRef.current[activeMode]);
    return buildContinuousHistory(
      activeMode,
      activePeriodInfo.periodStartMs,
      [...immutableList, ...(historyByMode[activeMode] ?? [])],
      60,
      exclude
    );
  }, [activeMode, activePeriodInfo.periodStartMs, historyByMode, activeWaitingPeriod]);

  const combinedMarquee = useMemo(() => {
    const ann = siteConfig.announcement.trim();
    return ann ? [ann, ...recentWinMarquee] : recentWinMarquee;
  }, [siteConfig.announcement, recentWinMarquee]);

  // Toast Overlay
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

  // Non-blocking Offline / Write-Failure Recovery Strip
  // Only shown if device is truly offline or if a direct Firestore write failed after auth retry
  const isDeviceOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
  const connectionBanner =
    isDeviceOffline ||
    connectionStatus === 'offline' ||
    connectionStatus === 'permission-denied' ? (
      <div className="bg-amber-500 text-slate-950 px-3.5 py-2 flex items-center justify-between gap-2 text-[11px] font-bold">
        <div className="flex items-center gap-1.5 min-w-0">
          <WifiOff className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">
            {isDeviceOffline || connectionStatus === 'offline'
              ? 'Offline — waiting to reconnect'
              : 'Sync paused — tap Retry to reconnect'}
          </span>
        </div>
        <button
          type="button"
          disabled={retryingConnection}
          onClick={() => {
            void handleRetryConnection();
          }}
          className="shrink-0 px-2.5 py-1 rounded-md bg-slate-950 text-white text-[10px] font-extrabold inline-flex items-center gap-1 cursor-pointer active:scale-95 disabled:opacity-60"
        >
          <RefreshCw className={`w-3 h-3 ${retryingConnection ? 'animate-spin' : ''}`} />
          <span>{retryingConnection ? 'Retrying...' : 'Retry'}</span>
        </button>
      </div>
    ) : null;

  // ROUTE 2: ADMIN PANEL DASHBOARD (render immediately when open so hydration never hides it)
  if (adminViewOpen && isCurrentUserAdmin && session.currentUserMobile) {
    const resolvedAdminId =
      currentUser?.mobile ??
      (session.currentUserMobile.replace(/\D/g, '').slice(-10) ||
        session.currentUserMobile);
    return (
      <>
        {toastOverlay}
        <AdminPanel
          currentAdminId={resolvedAdminId}
          nowMs={nowMs}
          users={users}
          allBets={allBets}
          paymentRequests={mergedPaymentRequests}
          supportMessages={supportMessages}
          siteConfig={siteConfig}
          forcedResults={forcedResults}
          periodPresets={periodPresets}
          dragonTigerState={dragonTigerState}
          dragonTigerBets={dragonTigerBets}
          onExitToPlayer={() => {
            soundEngine.playClick();
            setAdminViewOpen(false);
          }}
          onLogout={handleLogout}
          onSetPeriodPreset={handleSetPeriodPreset}
          onSetDragonTigerPreset={handleSetDragonTigerPreset}
          onAdjustUserBalance={handleAdjustUserBalance}
          onToggleBlockUser={handleToggleBlockUser}
          onProcessRequest={handleProcessRequest}
          onSaveSiteConfig={handleSaveSiteConfig}
          onChangeAdminPassword={handleChangeAdminPassword}
          onAdminReplySupport={handleAdminReplySupport}
          onMarkSupportThreadRead={handleMarkSupportThreadRead}
        />
      </>
    );
  }

  // Brief hydration guard when restoring a saved session while Firestore snapshot loads
  if (session.currentUserMobile && !currentUser && !usersLoaded) {
    return (
      <div className="min-h-screen bg-[#11131A] flex justify-center">
        <div className="w-full max-w-md mx-auto min-h-screen bg-[#F5F6FA] flex flex-col items-center justify-center p-6 text-center overflow-x-hidden">
          <div className="p-1 rounded-full bg-gradient-to-br from-[#F95959] to-[#E52B2B] shadow-lg animate-pulse">
            <BrandLogo alt={siteConfig.siteName} sizeClass="w-14 h-14" />
          </div>
          <p className="mt-4 text-sm font-extrabold text-slate-800">
            {siteConfig.siteName}
          </p>
          <p className="mt-1 text-xs text-slate-500">Syncing live wallet & game data...</p>
        </div>
      </div>
    );
  }

  // ROUTE 1: LOGIN / REGISTER SCREEN (renders immediately with zero pre-login splash)
  if (!currentUser) {
    return (
      <>
        {toastOverlay}
        <AuthScreen
          siteConfig={siteConfig}
          language={session.preferences.language}
          rememberedMobile={session.rememberedLogin.mobile}
          rememberDefault={session.rememberedLogin.remember}
          onToggleLanguage={() => {
            const next = session.preferences.language === 'en' ? 'hi' : 'en';
            handleUpdatePreferences({ language: next });
          }}
          onLogin={handleLogin}
          onRegister={handleRegister}
          supportModalOpen={supportModalOpen && !session.currentUserMobile}
          onOpenSupport={() => {
            soundEngine.playClick();
            setSupportModalOpen(true);
          }}
          onCloseSupport={() => setSupportModalOpen(false)}
          onSendGuestSupport={handleSendGuestSupportMessage}
        />
      </>
    );
  }

  // UserSettings adapter for child components
  const userSettingsAdapter: UserSettings = {
    soundEnabled: session.preferences.soundEnabled,
    language: session.preferences.language,
    autoCloseResult: session.preferences.autoCloseResult,
    nickname: currentUser.nickname,
    uid: currentUser.uid,
    inviteCode: currentUser.inviteCode,
  };

  const pendingPaymentRequestsCount = mergedPaymentRequests.filter(
    (r) => r.status === 'pending'
  ).length;

  // ROUTE 3: MAIN PLAYER APPLICATION
  return (
    <div className="min-h-screen bg-[#11131A] flex justify-center">
      {toastOverlay}

      <div className="relative w-full max-w-md mx-auto min-h-screen bg-[#F5F6FA] shadow-[0_0_60px_rgba(0,0,0,0.45)] pb-20 overflow-x-hidden">
        {connectionBanner}
        {/* TAB 1: HOME (ALL GAMES LOBBY + ON-DEMAND WINGO / DRAGON TIGER) */}
        {navTab === 'home' && (
          <HomeView
            currentUser={currentUser}
            siteConfig={siteConfig}
            language={session.preferences.language}
            soundEnabled={session.preferences.soundEnabled}
            marqueeItems={combinedMarquee}
            isAdmin={isCurrentUserAdmin}
            pendingRequestsCount={pendingPaymentRequestsCount}
            selectedGame={selectedGame}
            onSelectGame={(game) => {
              soundEngine.playClick();
              setSelectedGame(game);
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            nowMs={nowMs}
            activeMode={activeMode}
            activePeriod={activePeriodInfo.period}
            activeTimeLeft={activePeriodInfo.timeLeft}
            activeModeHistory={activeModeHistory}
            activeWaitingPeriod={activeWaitingPeriod}
            quickMultiplier={quickMultiplier}
            activeRoundBets={activeRoundBets}
            currentUserBets={currentUserBets}
            onSelectMode={(m) => {
              soundEngine.playClick();
              setActiveMode(m);
            }}
            onSelectMultiplier={(m) => {
              soundEngine.playClick();
              setQuickMultiplier(m);
            }}
            onLockedAttempt={(reason) => {
              showToast(
                reason === 'waiting'
                  ? 'Waiting for official result confirmation...'
                  : 'Betting Closed — Calculating Result',
                'info'
              );
            }}
            onOpenBetSlip={(sel) => {
              if (activeWaitingPeriod) {
                showToast('Waiting for official result confirmation...', 'info');
                return;
              }
              const liveNow = getServerNowMs();
              const liveInfo = getPeriodInfoForTime(activeMode, liveNow);
              if (
                activePeriodInfo.timeLeft <= 5 ||
                liveInfo.timeLeft <= 5 ||
                liveInfo.periodEndMs - liveNow <= 5000
              ) {
                showToast('Betting Closed — Calculating Result', 'info');
                return;
              }
              if (currentUser.status === 'blocked') {
                showToast('Your account is blocked.', 'info');
                return;
              }
              soundEngine.playClick();
              setBetSelection(sel);
            }}
            onOpenHowToPlay={() => {
              soundEngine.playClick();
              setHowToPlayOpen(true);
            }}
            onOpenMyHistory={() => {
              void triggerOverdueSettlement(true);
            }}
            dragonTigerState={dragonTigerState}
            dragonTigerUserBets={dragonTigerBets.filter(
              (b) => b.userId === currentUser.mobile
            )}
            onPlaceDragonTigerBet={handlePlaceDragonTigerBet}
            onRevealDragonTigerRound={handleRevealDragonTigerRound}
            onOpenAdminPanel={handleOpenAdminPanel}
            onToggleSound={() => {
              const next = !session.preferences.soundEnabled;
              handleUpdatePreferences({ soundEnabled: next });
              showToast(next ? 'Sound effects ON' : 'Sound effects OFF', 'info');
            }}
            onToggleLanguage={() => {
              const next = session.preferences.language === 'en' ? 'hi' : 'en';
              handleUpdatePreferences({ language: next });
              soundEngine.playClick();
              showToast(
                next === 'hi' ? 'भाषा हिन्दी में बदली गई' : 'Switched to English',
                'info'
              );
            }}
            onRefreshBalance={() => {
              soundEngine.playClick();
              showToast(`Live balance: ${formatINR(currentUser.balance)}`, 'info');
            }}
            onOpenDeposit={() => {
              soundEngine.playClick();
              setWalletModalMode('deposit');
            }}
            onOpenWithdraw={() => {
              soundEngine.playClick();
              setWalletModalMode('withdraw');
            }}
            onSelectPromoTarget={handlePromoBannerTarget}
          />
        )}

        {/* TAB 2: ACTIVITY */}
        {navTab === 'activity' && (
          <ActivityView
            currentUser={currentUser}
            activity={currentUser.activity}
            userBets={currentUserBets}
            siteConfig={siteConfig}
            nowMs={nowMs}
            language={session.preferences.language}
            onClaimCheckIn={handleClaimCheckIn}
            onClaimMission={handleClaimMission}
            onOpenDeposit={() => {
              soundEngine.playClick();
              setWalletModalMode('deposit');
            }}
            onOpenFirstDepositModal={() => {
              soundEngine.playClick();
              setFirstDepositModalOpen(true);
            }}
            onNavigatePromotion={() => {
              soundEngine.playClick();
              setNavTab('promotion');
            }}
            onNavigateHome={() => {
              soundEngine.playClick();
              setNavTab('home');
            }}
          />
        )}

        {/* TAB 3: PROMOTION */}
        {navTab === 'promotion' && (
          <PromotionView
            currentUser={currentUser}
            allUsers={promotionUsers}
            allBets={promotionBets}
            siteConfig={siteConfig}
            onClaimCommission={handleClaimCommission}
            onCopy={handleCopy}
          />
        )}

        {/* TAB 4: WALLET */}
        {navTab === 'wallet' && (
          <WalletView
            balance={currentUser.balance}
            transactions={currentUserTxs}
            paymentRequests={currentUserRequests}
            userBets={currentUserBets}
            language={session.preferences.language}
            onOpenDeposit={() => {
              soundEngine.playClick();
              setWalletModalMode('deposit');
            }}
            onOpenWithdraw={() => {
              soundEngine.playClick();
              setWalletModalMode('withdraw');
            }}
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
            onChangePassword={handleChangeUserPassword}
            onCopy={handleCopy}
            onOpenRules={() => setHowToPlayOpen(true)}
            onOpenSupport={() => {
              soundEngine.playClick();
              setSupportModalOpen(true);
            }}
            onOpenWebsiteQr={() => {
              soundEngine.playClick();
              setWebsiteQrModalOpen(true);
            }}
            onOpenAdminPanel={handleOpenAdminPanel}
            onLogout={handleLogout}
          />
        )}

        {/* Sleek Floating Support Team Button above BottomNav */}
        <div className="fixed bottom-20 left-1/2 -translate-x-1/2 w-full max-w-md z-40 pointer-events-none">
          <button
            type="button"
            onClick={() => {
              soundEngine.playClick();
              setSupportModalOpen(true);
            }}
            aria-label="Open Support Team"
            className="pointer-events-auto absolute bottom-0 right-4 flex items-center gap-1.5 pl-3 pr-3.5 py-2 rounded-full bg-gradient-to-r from-[#DF2626] to-[#F95959] text-white shadow-[0_6px_18px_rgba(229,43,43,0.42)] border-2 border-white hover:brightness-105 active:scale-95 transition cursor-pointer"
          >
            <Headphones className="w-4 h-4 shrink-0" />
            <span className="text-[11px] font-extrabold tracking-tight leading-none">
              Support
            </span>
          </button>
        </div>

        {/* Fixed 5-Tab Bottom Navigation Bar */}
        <BottomNav
          activeTab={navTab}
          language={session.preferences.language}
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
          language={session.preferences.language}
          isSubmitting={betSubmitting}
          timeLeft={activePeriodInfo.timeLeft}
          isBettingClosed={
            activePeriodInfo.timeLeft <= 5 || Boolean(activeWaitingPeriod)
          }
          onClose={() => {
            if (!betSubmitting) setBetSelection(null);
          }}
          onConfirmBet={handleConfirmBet}
          onOpenRules={() => setHowToPlayOpen(true)}
        />

        {/* Celebratory Win / Sorry Loss Result Modal */}
        <ResultModal
          data={resultPopup}
          autoCloseEnabled={session.preferences.autoCloseResult}
          onToggleAutoClose={() =>
            handleUpdatePreferences({
              autoCloseResult: !session.preferences.autoCloseResult,
            })
          }
          onClose={handleCloseResultPopup}
          language={session.preferences.language}
        />

        {/* How to Play & Pre-sale Rules Modal */}
        <HowToPlayModal
          isOpen={howToPlayOpen}
          language={session.preferences.language}
          onClose={() => setHowToPlayOpen(false)}
        />

        {/* Customer Support Team Live Chat & Direct Contact Modal */}
        <CustomerSupportModal
          isOpen={supportModalOpen}
          currentUser={currentUser}
          siteConfig={siteConfig}
          messages={currentUserSupportMessages}
          onClose={() => setSupportModalOpen(false)}
          onSendMessage={handleSendUserSupportMessage}
        />

        {/* Official Website / App QR Code Modal */}
        <WebsiteQrModal
          isOpen={websiteQrModalOpen}
          siteConfig={siteConfig}
          onClose={() => setWebsiteQrModalOpen(false)}
          onCopy={handleCopy}
        />

        {/* Step 1: Post-Login Full-Size Uncropped Royal GIF (unmounts immediately when false) */}
        {showPostLoginGif && (
          <PostLoginGifSplash
            gifUrl={siteConfig.heroBannerGifUrl}
            durationMs={2200}
            onFinish={handlePostLoginGifFinish}
          />
        )}

        {/* Step 2: Welcome Announcement & Official Links */}
        <WelcomePopupModal
          isOpen={showWelcomePopup}
          siteConfig={siteConfig}
          onConfirm={handleConfirmWelcomePopup}
          onOpenSupport={() => {
            soundEngine.playClick();
            setShowWelcomePopup(false);
            setSupportModalOpen(true);
          }}
        />

        {/* Step 3: Extra First Deposit Bonus Modal */}
        <FirstDepositBonusModal
          isOpen={firstDepositModalOpen}
          siteConfig={siteConfig}
          alreadyClaimed={currentUser.firstDepositBonusClaimed === true}
          totalDeposited={currentUser.totalDeposited ?? 0}
          todayIstDate={getIstDateKey(nowMs)}
          onClose={() => setFirstDepositModalOpen(false)}
          onDepositNow={() => setWalletModalMode('deposit')}
          onOpenActivity={() => {
            soundEngine.playClick();
            setNavTab('activity');
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
        />

        {/* Deposit / Withdraw Request Modal */}
        <DepositWithdrawModal
          mode={walletModalMode}
          balance={currentUser.balance}
          siteConfig={siteConfig}
          savedBankAccount={currentUser.activity.bankAccount}
          savedUpiId={currentUser.activity.upiId}
          onClose={() => setWalletModalMode(null)}
          onSubmitRequest={handleSubmitPaymentRequest}
          onCopy={handleCopy}
        />
      </div>
    </div>
  );
}

import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  attemptFirebaseEmailSignIn,
  auth,
  authEmailToMobile,
  db,
  ensureFirebaseAuthSession,
  ensureFirebaseEmailAccount,
  formatFriendlyFirebaseError,
  isPermissionDeniedError,
  mobileToAuthEmail,
  OperationType,
  reportFirestoreError,
  signOutFirebaseAuth,
  syncFirebaseAuthPassword,
  updateFirebaseUserPassword,
  withTimeout,
} from '../firebase';
import {
  BankAccountDetails,
  BetSelection,
  CommissionEntry,
  DragonTigerBet,
  DragonTigerControlState,
  DragonTigerRoundResult,
  DragonTigerSide,
  ForcedResultsMap,
  GameModeId,
  PaymentRequest,
  PaymentRequestStatus,
  PaymentRequestType,
  PeriodPresetsMap,
  FirstDepositSlab,
  PromoBannerItem,
  PromoBannerTarget,
  PromoConfig,
  RoundResult,
  SiteConfig,
  SupportMessage,
  SupportSender,
  UserAccount,
  UserBet,
  WagerRebateSlab,
  WalletTransaction,
  WinStreakSlab,
} from '../types/game';
import {
  buildContinuousHistory,
  DAILY_CHECKIN_REWARDS,
  DAILY_MISSIONS_CATALOG,
  evaluateBet,
  GAME_MODES,
  generateRoundResult,
  getColorsForNumber,
  getIstDateKey,
  getPeriodInfoForTime,
  getServerNowMs,
  getSizeForNumber,
  getStartOfIstDayMs,
  getYesterdayIstDateKey,
  INITIAL_BALANCE,
  isBetWin,
  MIN_DEPOSIT_AMOUNT,
  MIN_WITHDRAW_AMOUNT,
  MODE_MAP,
  normalizeClaimedMissionsMap,
  normalizeMissionId,
  PLATFORM_FEE_RATE,
  REFERRAL_COMMISSION_RATE,
  REFERRAL_SIGNUP_BONUS,
  roundCurrency,
  seedInitialHistory,
  setServerTimeOffsetMs,
  syncServerTimeFromHttpHeader,
} from '../utils/gameLogic';
import {
  evaluateDragonTigerBet,
  generateDragonTigerRound,
  getDragonTigerPeriodInfo,
  seedDragonTigerHistory,
} from '../utils/dragonTiger';
import {
  constantTimeEqual,
  DEFAULT_ADMIN_MOBILE,
  DEFAULT_ADMIN_PASSWORD_HASH,
  getOrCreateDeviceId,
  hashPasswordSHA256,
  isConfiguredAdminMobile,
  isSha256Hash,
  LEGACY_ADMIN_PASSWORD_HASH,
  matchesConfiguredAdminPasswordHash,
  sanitizeDeviceId,
  sanitizeSafeQrImageUrl,
  sanitizeSupportTelegramUrl,
  sanitizeSupportWhatsapp,
  sanitizeWebsiteUrl,
} from '../utils/security';

export interface FirestoreTransactionDoc extends WalletTransaction {
  isPaymentRequest?: boolean;
  requestType?: PaymentRequestType;
  requestStatus?: PaymentRequestStatus;
  reference?: string;
  utr?: string;
  method?: 'upi' | 'bank';
  userUid?: string;
  userMobile?: string;
  bonusCredited?: number;
  totalCredited?: number;
  bonusType?: 'first_deposit' | 'daily_reload' | null;
  bonusTitle?: string;
  approvedAt?: number;
  processedAt?: number;
}

export interface GameStateDoc {
  mode: GameModeId;
  periodId: string;
  forcedNextNumber: number | null;
  periodPresets?: Record<string, number>;
  history: RoundResult[];
  updatedAt: number;
}

function sanitizePeriodPresets(
  raw: unknown,
  minKeepPeriod?: string
): Record<string, number> {
  const cleaned: Record<string, number> = {};
  if (!raw || typeof raw !== 'object') return cleaned;
  const entries = Object.entries(raw as Record<string, unknown>)
    .filter(([k, v]) => {
      if (!/^\d{10,20}$/.test(k)) return false;
      if (minKeepPeriod && k < minKeepPeriod) return false;
      return typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 9;
    })
    .sort(([a], [b]) => b.localeCompare(a))
    .slice(0, 12);
  for (const [k, v] of entries) {
    cleaned[k] = v as number;
  }
  return cleaned;
}

export const DEFAULT_HERO_GIF_URL = '/royal-hero.gif';

export const DEFAULT_PROMO_BANNERS: PromoBannerItem[] = [
  {
    id: 'banner-first-deposit',
    title: 'Extra First Deposit Bonus',
    subtitle: 'Deposit ₹1,000+ & get up to ₹588 instant bonus (1x wager)',
    imageUrl: '',
    badge: 'FIRST DEPOSIT',
    targetTab: 'first_deposit',
  },
  {
    id: 'banner-7day-attendance',
    title: '7-Day Consecutive Attendance',
    subtitle: 'Check in daily (IST) to claim Day 1 ₹18 up to Day 7 ₹588',
    imageUrl: '',
    badge: 'DAILY CHECK-IN',
    targetTab: 'activity',
  },
  {
    id: 'banner-refer-earn',
    title: 'Refer & Earn + 3-Level Agent',
    subtitle: 'Invite friends for ₹100 bonus + lifetime team commission',
    imageUrl: '',
    badge: 'REFER & EARN',
    targetTab: 'promotion',
  },
];

export function sanitizePromoBanners(raw?: unknown): PromoBannerItem[] {
  if (!Array.isArray(raw)) {
    return DEFAULT_PROMO_BANNERS.map((b) => ({ ...b }));
  }
  const allowedTargets: PromoBannerTarget[] = [
    'activity',
    'deposit',
    'promotion',
    'first_deposit',
  ];
  const parsed: PromoBannerItem[] = raw
    .map((item, idx): PromoBannerItem | null => {
      if (!item || typeof item !== 'object') return null;
      const obj = item as Record<string, unknown>;
      const title = typeof obj.title === 'string' ? obj.title.trim().slice(0, 80) : '';
      const subtitle =
        typeof obj.subtitle === 'string' ? obj.subtitle.trim().slice(0, 140) : '';
      if (!title) return null;
      const rawTarget = typeof obj.targetTab === 'string' ? obj.targetTab : 'activity';
      const targetTab: PromoBannerTarget = allowedTargets.includes(
        rawTarget as PromoBannerTarget
      )
        ? (rawTarget as PromoBannerTarget)
        : 'activity';
      const safeImg = sanitizeSafeQrImageUrl(
        typeof obj.imageUrl === 'string' ? obj.imageUrl : ''
      );
      return {
        id:
          typeof obj.id === 'string' && obj.id.trim()
            ? obj.id.trim().slice(0, 48)
            : `banner-${idx + 1}`,
        title,
        subtitle,
        imageUrl: safeImg,
        badge:
          typeof obj.badge === 'string' && obj.badge.trim()
            ? obj.badge.trim().slice(0, 24)
            : undefined,
        targetTab,
      };
    })
    .filter((b): b is PromoBannerItem => b !== null);

  return parsed.length > 0 ? parsed : DEFAULT_PROMO_BANNERS.map((b) => ({ ...b }));
}

export const DEFAULT_PROMO_CONFIG: PromoConfig = {
  firstDepositSlabs: [
    { target: 50000, bonus: 588, wagerMultiplier: 1 },
    { target: 10000, bonus: 288, wagerMultiplier: 1 },
    { target: 5000, bonus: 188, wagerMultiplier: 1 },
    { target: 1000, bonus: 68, wagerMultiplier: 1 },
  ],
  dailyReloadPercent: 5,
  dailyReloadMax: 1000,
  wagerRebateSlabs: [
    { wagerTarget: 5000, cashback: 58 },
    { wagerTarget: 25000, cashback: 388 },
    { wagerTarget: 100000, cashback: 2500 },
  ],
  checkInRewards: [18, 28, 58, 88, 128, 228, 588],
  referralBonusPerUser: 100,
  levelCommissions: [0.6, 0.3, 0.1],
  winStreakSlabs: [
    { streak: 5, reward: 188 },
    { streak: 8, reward: 588 },
    { streak: 12, reward: 1888 },
  ],
};

export function sanitizePromoConfig(raw?: unknown): PromoConfig {
  const cloneDefaults = (): PromoConfig => ({
    firstDepositSlabs: DEFAULT_PROMO_CONFIG.firstDepositSlabs.map((s) => ({ ...s })),
    dailyReloadPercent: DEFAULT_PROMO_CONFIG.dailyReloadPercent,
    dailyReloadMax: DEFAULT_PROMO_CONFIG.dailyReloadMax,
    wagerRebateSlabs: DEFAULT_PROMO_CONFIG.wagerRebateSlabs.map((s) => ({ ...s })),
    checkInRewards: [...DEFAULT_PROMO_CONFIG.checkInRewards],
    referralBonusPerUser: DEFAULT_PROMO_CONFIG.referralBonusPerUser,
    levelCommissions: [...DEFAULT_PROMO_CONFIG.levelCommissions] as [
      number,
      number,
      number,
    ],
    winStreakSlabs: DEFAULT_PROMO_CONFIG.winStreakSlabs.map((s) => ({ ...s })),
  });

  if (!raw || typeof raw !== 'object') {
    return cloneDefaults();
  }
  const obj = raw as Record<string, unknown>;

  const firstDepositSlabs: FirstDepositSlab[] = Array.isArray(obj.firstDepositSlabs)
    ? obj.firstDepositSlabs
        .map((item): FirstDepositSlab | null => {
          if (!item || typeof item !== 'object') return null;
          const s = item as Record<string, unknown>;
          const target = Number(s.target);
          const bonus = Number(s.bonus);
          const wagerMultiplier = Number(s.wagerMultiplier);
          if (!Number.isFinite(target) || target <= 0 || !Number.isFinite(bonus) || bonus < 0) {
            return null;
          }
          return {
            target: roundCurrency(target),
            bonus: roundCurrency(bonus),
            wagerMultiplier:
              Number.isFinite(wagerMultiplier) && wagerMultiplier > 0
                ? roundCurrency(wagerMultiplier)
                : 1,
          };
        })
        .filter((s): s is FirstDepositSlab => s !== null)
    : DEFAULT_PROMO_CONFIG.firstDepositSlabs.map((s) => ({ ...s }));

  const rawReloadPercent = Number(obj.dailyReloadPercent);
  const dailyReloadPercent =
    obj.dailyReloadPercent !== undefined && Number.isFinite(rawReloadPercent)
      ? Math.max(0, roundCurrency(rawReloadPercent))
      : DEFAULT_PROMO_CONFIG.dailyReloadPercent;

  const rawReloadMax = Number(obj.dailyReloadMax);
  const dailyReloadMax =
    obj.dailyReloadMax !== undefined && Number.isFinite(rawReloadMax) && rawReloadMax > 0
      ? roundCurrency(rawReloadMax)
      : DEFAULT_PROMO_CONFIG.dailyReloadMax;

  const wagerRebateSlabs: WagerRebateSlab[] = Array.isArray(obj.wagerRebateSlabs)
    ? obj.wagerRebateSlabs
        .map((item): WagerRebateSlab | null => {
          if (!item || typeof item !== 'object') return null;
          const s = item as Record<string, unknown>;
          const wagerTarget = Number(s.wagerTarget);
          const cashback = Number(s.cashback);
          if (
            !Number.isFinite(wagerTarget) ||
            wagerTarget <= 0 ||
            !Number.isFinite(cashback) ||
            cashback < 0
          ) {
            return null;
          }
          return {
            wagerTarget: roundCurrency(wagerTarget),
            cashback: roundCurrency(cashback),
          };
        })
        .filter((s): s is WagerRebateSlab => s !== null)
    : DEFAULT_PROMO_CONFIG.wagerRebateSlabs.map((s) => ({ ...s }));

  const checkInRewards: number[] = Array.isArray(obj.checkInRewards)
    ? Array.from({ length: 7 }, (_, i) => {
        const val = Number((obj.checkInRewards as unknown[])[i]);
        return Number.isFinite(val) && val >= 0
          ? roundCurrency(val)
          : DEFAULT_PROMO_CONFIG.checkInRewards[i];
      })
    : [...DEFAULT_PROMO_CONFIG.checkInRewards];

  const rawRefBonus = Number(obj.referralBonusPerUser);
  const referralBonusPerUser =
    obj.referralBonusPerUser !== undefined && Number.isFinite(rawRefBonus)
      ? Math.max(0, roundCurrency(rawRefBonus))
      : DEFAULT_PROMO_CONFIG.referralBonusPerUser;

  const rawLevels = Array.isArray(obj.levelCommissions) ? obj.levelCommissions : [];
  const levelCommissions: [number, number, number] = [0, 1, 2].map((i) => {
    const val = Number(rawLevels[i]);
    return Number.isFinite(val) && val >= 0
      ? Math.round((val + Number.EPSILON) * 100) / 100
      : DEFAULT_PROMO_CONFIG.levelCommissions[i];
  }) as [number, number, number];

  const winStreakSlabs: WinStreakSlab[] = Array.isArray(obj.winStreakSlabs)
    ? obj.winStreakSlabs
        .map((item): WinStreakSlab | null => {
          if (!item || typeof item !== 'object') return null;
          const s = item as Record<string, unknown>;
          const streak = Math.floor(Number(s.streak));
          const reward = Number(s.reward);
          if (!Number.isFinite(streak) || streak <= 0 || !Number.isFinite(reward) || reward < 0) {
            return null;
          }
          return {
            streak,
            reward: roundCurrency(reward),
          };
        })
        .filter((s): s is WinStreakSlab => s !== null)
    : DEFAULT_PROMO_CONFIG.winStreakSlabs.map((s) => ({ ...s }));

  return {
    firstDepositSlabs,
    dailyReloadPercent,
    dailyReloadMax,
    wagerRebateSlabs,
    checkInRewards,
    referralBonusPerUser,
    levelCommissions,
    winStreakSlabs,
  };
}

export interface DepositBonusResult {
  bonusAmount: number;
  bonusType: 'first_deposit' | 'daily_reload' | null;
  bonusTitle: string;
  wagerMultiplier: number;
  totalCredit: number;
}

/**
 * Computes automated deposit bonus from `siteConfig.promoConfig`:
 * - First Deposit (one-time per account): highest qualifying slab in `firstDepositSlabs`
 * - Subsequent Deposits: `dailyReloadPercent` capped at `dailyReloadMax || 1000`
 */
export function calculateDepositBonus(
  depositAmount: number,
  userDoc?: Pick<UserAccount, 'firstDepositBonusClaimed'> | null,
  promoConfig?: PromoConfig | null
): DepositBonusResult {
  const safeAmount =
    typeof depositAmount === 'number' && Number.isFinite(depositAmount) && depositAmount > 0
      ? roundCurrency(depositAmount)
      : 0;

  if (safeAmount <= 0) {
    return {
      bonusAmount: 0,
      bonusType: null,
      bonusTitle: '',
      wagerMultiplier: 1,
      totalCredit: safeAmount,
    };
  }

  const cfg = promoConfig ? sanitizePromoConfig(promoConfig) : DEFAULT_PROMO_CONFIG;

  // 1. First Deposit Bonus (One-Time Per Account)
  if (!userDoc?.firstDepositBonusClaimed) {
    const sortedSlabs = [...(cfg.firstDepositSlabs ?? [])]
      .filter(
        (slab) =>
          slab &&
          typeof slab.target === 'number' &&
          Number.isFinite(slab.target) &&
          slab.target > 0 &&
          typeof slab.bonus === 'number' &&
          Number.isFinite(slab.bonus) &&
          slab.bonus > 0
      )
      .sort((a, b) => b.target - a.target);

    const matchedSlab = sortedSlabs.find((slab) => safeAmount >= slab.target);
    if (matchedSlab) {
      const bonusAmount = roundCurrency(Math.max(0, matchedSlab.bonus));
      const wagerMultiplier =
        typeof matchedSlab.wagerMultiplier === 'number' &&
        Number.isFinite(matchedSlab.wagerMultiplier) &&
        matchedSlab.wagerMultiplier > 0
          ? matchedSlab.wagerMultiplier
          : 1;
      return {
        bonusAmount,
        bonusType: 'first_deposit',
        bonusTitle: 'Extra First Deposit Bonus',
        wagerMultiplier,
        totalCredit: roundCurrency(safeAmount + bonusAmount),
      };
    }

    return {
      bonusAmount: 0,
      bonusType: null,
      bonusTitle: '',
      wagerMultiplier: 1,
      totalCredit: safeAmount,
    };
  }

  // 2. Subsequent Deposits (Daily Reload Bonus)
  if (userDoc.firstDepositBonusClaimed === true && cfg.dailyReloadPercent > 0) {
    const maxCap =
      typeof cfg.dailyReloadMax === 'number' &&
      Number.isFinite(cfg.dailyReloadMax) &&
      cfg.dailyReloadMax > 0
        ? cfg.dailyReloadMax
        : 1000;
    const bonusAmount = roundCurrency(
      Math.min(Math.floor((safeAmount * cfg.dailyReloadPercent) / 100), maxCap)
    );
    if (bonusAmount > 0) {
      return {
        bonusAmount,
        bonusType: 'daily_reload',
        bonusTitle: 'Daily Reload Deposit Bonus',
        wagerMultiplier: 1,
        totalCredit: roundCurrency(safeAmount + bonusAmount),
      };
    }
  }

  return {
    bonusAmount: 0,
    bonusType: null,
    bonusTitle: '',
    wagerMultiplier: 1,
    totalCredit: safeAmount,
  };
}

export const DEFAULT_SITE_CONFIG: SiteConfig = {
  siteName: 'ASHOK SURAJ GAME',
  announcement:
    'Welcome to ASHOK SURAJ GAME! Enjoy instant 30s, 1Min, 3Min & 5Min color prediction rounds.',
  welcomeBonus: 100,
  upiId: 'ashoksurajgame.pay@okaxis',
  upiName: 'ASHOK SURAJ GAME',
  upiQrUrl: '',
  qrUrl: '',
  supportWhatsapp: '',
  supportTelegram: '',
  websiteUrl: 'https://ashok-suraj-game.vercel.app',
  websiteQrUrl: '',
  heroBannerGifUrl: DEFAULT_HERO_GIF_URL,
  dragonImageUrl: '',
  tigerImageUrl: '',
  dragonWinGifUrl: '',
  tigerWinGifUrl: '',
  promoBanners: DEFAULT_PROMO_BANNERS,
  promoConfig: DEFAULT_PROMO_CONFIG,
};

function normalizeUserDoc(
  docId: string,
  data: Record<string, unknown>,
  includePassword = false
): UserAccount {
  const mobile = typeof data.mobile === 'string' && data.mobile ? data.mobile : docId;
  const blocked = data.blocked === true || data.status === 'blocked';
  const rawBal =
    typeof data.balance === 'number'
      ? data.balance
      : typeof data.balance === 'string' &&
        data.balance.trim() !== '' &&
        Number.isFinite(Number(data.balance))
      ? Number(data.balance)
      : 0;
  const activityRaw = (data.activity as Partial<UserAccount['activity']>) ?? {
    checkInStreak: 0,
    lastCheckInDate: null,
    claimedMissions: {},
  };
  const mergedClaimedMissions = normalizeClaimedMissionsMap(
    activityRaw.claimedMissions,
    data.claimedMissions
  );
  const rawCommBal =
    typeof activityRaw.commissionBalance === 'number' &&
    Number.isFinite(activityRaw.commissionBalance)
      ? Math.max(0, roundCurrency(activityRaw.commissionBalance))
      : 0;
  const rawTotalComm =
    typeof activityRaw.totalCommissionEarned === 'number' &&
    Number.isFinite(activityRaw.totalCommissionEarned)
      ? Math.max(0, roundCurrency(activityRaw.totalCommissionEarned))
      : 0;
  const rawBank = activityRaw.bankAccount;
  const bankAccount =
    rawBank &&
    typeof rawBank.holderName === 'string' &&
    typeof rawBank.accountNumber === 'string' &&
    typeof rawBank.ifsc === 'string'
      ? {
          holderName: rawBank.holderName,
          accountNumber: rawBank.accountNumber,
          ifsc: rawBank.ifsc,
        }
      : undefined;

  return {
    id: mobile,
    uid: typeof data.uid === 'string' && data.uid ? data.uid : mobile.slice(-6),
    mobile,
    password:
      includePassword && typeof data.password === 'string' ? data.password : '',
    nickname:
      typeof data.nickname === 'string' && data.nickname
        ? data.nickname
        : `Player_${mobile.slice(-4)}`,
    inviteCode:
      typeof data.inviteCode === 'string' && data.inviteCode
        ? data.inviteCode
        : `WG${mobile.slice(-6)}`,
    referredBy: typeof data.referredBy === 'string' ? data.referredBy : undefined,
    referredByCode:
      typeof data.referredByCode === 'string' ? data.referredByCode : undefined,
    ...(typeof data.deviceId === 'string' && data.deviceId.trim()
      ? { deviceId: data.deviceId.trim() }
      : {}),
    ...(data.referralCommissionDisabled === true
      ? { referralCommissionDisabled: true }
      : {}),
    role: data.role === 'admin' ? 'admin' : 'user',
    status: blocked ? 'blocked' : 'active',
    balance: roundCurrency(Math.max(0, Number.isFinite(rawBal) ? rawBal : 0)),
    firstDepositBonusClaimed: data.firstDepositBonusClaimed === true,
    totalDeposited:
      typeof data.totalDeposited === 'number' && Number.isFinite(data.totalDeposited)
        ? Math.max(0, roundCurrency(data.totalDeposited))
        : 0,
    totalBonusReceived:
      typeof data.totalBonusReceived === 'number' && Number.isFinite(data.totalBonusReceived)
        ? Math.max(0, roundCurrency(data.totalBonusReceived))
        : 0,
    requiredWager:
      typeof data.requiredWager === 'number' && Number.isFinite(data.requiredWager)
        ? Math.max(0, roundCurrency(data.requiredWager))
        : 0,
    createdAt: typeof data.createdAt === 'number' ? data.createdAt : getServerNowMs(),
    activity: {
      checkInStreak:
        typeof activityRaw.checkInStreak === 'number' ? activityRaw.checkInStreak : 0,
      lastCheckInDate:
        typeof activityRaw.lastCheckInDate === 'string'
          ? activityRaw.lastCheckInDate
          : null,
      claimedMissions: mergedClaimedMissions,
      commissionBalance: rawCommBal,
      totalCommissionEarned: rawTotalComm,
      commissionHistory: Array.isArray(activityRaw.commissionHistory)
        ? activityRaw.commissionHistory.slice(0, 30)
        : [],
      ...(bankAccount ? { bankAccount } : {}),
      ...(typeof activityRaw.upiId === 'string' && activityRaw.upiId.trim()
        ? { upiId: activityRaw.upiId.trim() }
        : {}),
    },
  };
}

/**
 * Resolves true Google Cloud / server UTC time so changing a phone's local
 * date or timezone CANNOT bypass 24-hour check-in locks or reset Daily Missions early.
 * Uses Firestore `serverTimestamp()` on the user's own doc when logged in, falling
 * back to HTTP Date header calibration if unavailable.
 */
export async function getAuthoritativeServerNowMs(mobile?: string): Promise<number> {
  if (mobile && /^\d{10}$/.test(mobile)) {
    try {
      const userRef = doc(db, 'users', mobile);
      const t0 = Date.now();
      await withTimeout(
        updateDoc(userRef, { lastServerPingAt: serverTimestamp() }),
        4000
      );
      const snap = await withTimeout(getDoc(userRef), 4000);
      const t1 = Date.now();
      if (snap.exists()) {
        const ping = snap.data()?.lastServerPingAt;
        if (ping instanceof Timestamp) {
          const serverMs = ping.toMillis();
          setServerTimeOffsetMs(serverMs - (t0 + t1) / 2);
          return serverMs;
        }
      }
    } catch {
      // Fall through to HTTP header calibration
    }
  }
  await syncServerTimeFromHttpHeader();
  return getServerNowMs();
}

function generateUniqueUidFromList(existingUsers: UserAccount[]): string {
  const used = new Set(existingUsers.map((u) => u.uid));
  for (let attempt = 0; attempt < 50; attempt++) {
    const candidate = String(100000 + Math.floor(Math.random() * 899999));
    if (!used.has(candidate)) return candidate;
  }
  return String(Date.now()).slice(-6);
}

/**
 * Idempotently seeds required Firestore documents if missing:
 * - users/9571157445 (Primary Admin account)
 * - settings/global (Default Website Name, Announcement, Welcome Bonus)
 * - gameState/{30s,1m,3m,5m} (Shared live periodId, forcedNextNumber, and history)
 */
export async function bootstrapFirestoreDefaults(): Promise<void> {
  const now = getServerNowMs();

  // 1. Pre-seed Primary Admin (doc ID = 9571157445) with SHA-256 hashed password if missing,
  //    or ensure active admin role without exposing plaintext credentials
  try {
    const adminRef = doc(db, 'users', DEFAULT_ADMIN_MOBILE);
    const adminSnap = await getDoc(adminRef);
    if (!adminSnap.exists()) {
      await setDoc(adminRef, {
        id: DEFAULT_ADMIN_MOBILE,
        uid: '100001',
        mobile: DEFAULT_ADMIN_MOBILE,
        password: DEFAULT_ADMIN_PASSWORD_HASH,
        nickname: 'Admin Master',
        inviteCode: 'WGADMIN1',
        role: 'admin',
        status: 'active',
        blocked: false,
        balance: INITIAL_BALANCE,
        createdAt: now,
        claimedMissions: {},
        activity: {
          checkInStreak: 0,
          lastCheckInDate: null,
          claimedMissions: {},
        },
      });
    } else {
      const existingData = adminSnap.data() as Record<string, unknown>;
      const storedPass =
        typeof existingData.password === 'string' ? existingData.password : '';
      const updates: Record<string, unknown> = {};
      if (
        existingData.role !== 'admin' ||
        existingData.status !== 'active' ||
        existingData.blocked === true
      ) {
        updates.role = 'admin';
        updates.status = 'active';
        updates.blocked = false;
      }
      if (!storedPass) {
        updates.password = DEFAULT_ADMIN_PASSWORD_HASH;
      } else if (!isSha256Hash(storedPass)) {
        const storedHash = await hashPasswordSHA256(storedPass);
        updates.password = constantTimeEqual(storedHash, LEGACY_ADMIN_PASSWORD_HASH)
          ? DEFAULT_ADMIN_PASSWORD_HASH
          : storedHash;
      }
      if (Object.keys(updates).length > 0) {
        await updateDoc(adminRef, updates);
      }
    }

    // Revoke admin role from any non-configured legacy admin accounts (only DEFAULT_ADMIN_MOBILE keeps admin)
    try {
      const adminSnap = await getDocs(
        query(collection(db, 'users'), where('role', '==', 'admin'))
      );
      for (const docSnap of adminSnap.docs) {
        if (!isConfiguredAdminMobile(docSnap.id)) {
          await updateDoc(docSnap.ref, { role: 'user' }).catch(() => {});
        }
      }
    } catch {
      // Non-fatal
    }
  } catch (error) {
    reportFirestoreError(error, OperationType.WRITE, `users/${DEFAULT_ADMIN_MOBILE}`);
  }

  // 2. Pre-seed settings/global if missing, or migrate legacy WinGoPro default name
  try {
    const settingsRef = doc(db, 'settings', 'global');
    const settingsSnap = await getDoc(settingsRef);
    if (!settingsSnap.exists()) {
      await setDoc(settingsRef, {
        ...DEFAULT_SITE_CONFIG,
        updatedAt: now,
      });
    } else {
      const existing = settingsSnap.data() as Partial<SiteConfig>;
      const legacyName =
        typeof existing.siteName === 'string' &&
        /^wingo\s*pro$/i.test(existing.siteName.trim());
      const legacyAnnouncement =
        typeof existing.announcement === 'string' &&
        /wingo\s*pro/i.test(existing.announcement);
      if (legacyName || legacyAnnouncement) {
        await setDoc(
          settingsRef,
          {
            ...(legacyName ? { siteName: DEFAULT_SITE_CONFIG.siteName } : {}),
            ...(legacyAnnouncement && typeof existing.announcement === 'string'
              ? {
                  announcement: existing.announcement.replace(
                    /wingo\s*pro/gi,
                    'ASHOK SURAJ GAME'
                  ),
                }
              : {}),
            updatedAt: now,
          },
          { merge: true }
        );
      }
    }
  } catch (error) {
    reportFirestoreError(error, OperationType.WRITE, 'settings/global');
  }

  // 3. Pre-seed gameState/{30s, 1m, 3m, 5m} if missing
  const seeded = seedInitialHistory(now);
  for (const cfg of GAME_MODES) {
    try {
      const modeRef = doc(db, 'gameState', cfg.id);
      const modeSnap = await getDoc(modeRef);
      if (!modeSnap.exists()) {
        const currentInfo = getPeriodInfoForTime(cfg.id, now);
        await setDoc(modeRef, {
          mode: cfg.id,
          periodId: currentInfo.period,
          forcedNextNumber: null,
          history: seeded[cfg.id].slice(0, 50),
          updatedAt: now,
        });
      }
    } catch (error) {
      reportFirestoreError(error, OperationType.WRITE, `gameState/${cfg.id}`);
    }
  }
}

// ============================================================================
// REAL-TIME onSnapshot SUBSCRIPTIONS
// ============================================================================

export function subscribeToUsers(
  onData: (users: UserAccount[]) => void,
  onError?: (err: unknown) => void
) {
  // Do NOT filter by orderBy('createdAt') in Firestore so manually-created or migrated
  // user/admin documents missing `createdAt` are never silently excluded; sort client-side below.
  const q = query(collection(db, 'users'), limit(500));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => normalizeUserDoc(d.id, d.data() as Record<string, unknown>))
        .sort((a, b) => b.createdAt - a.createdAt);
      onData(list);
    },
    (err) => {
      if (!isPermissionDeniedError(err)) {
        reportFirestoreError(err, OperationType.LIST, 'users');
      }
      onError?.(err);
    }
  );
}

/**
 * Real-time listener on a single user's profile (`users/{mobile}`).
 * Ensures the logged-in user's balance & role stay live-synced even if collection listing is restricted.
 */
export function subscribeToSingleUser(
  mobile: string,
  onData: (user: UserAccount) => void,
  onError?: (err: unknown) => void
) {
  const clean = mobile.replace(/\D/g, '').slice(-10);
  const ref = doc(db, 'users', clean);
  return onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) return;
      onData(normalizeUserDoc(snap.id, snap.data() as Record<string, unknown>));
    },
    (err) => {
      if (!isPermissionDeniedError(err)) {
        reportFirestoreError(err, OperationType.GET, `users/${clean}`);
      }
      onError?.(err);
    }
  );
}

/**
 * Scoped real-time listener for a regular player's direct referrals (`referredBy == mobile`).
 * Avoids downloading unrelated players while keeping Promotion stats live.
 */
export function subscribeToUserReferrals(
  mobile: string,
  onData: (referrals: UserAccount[]) => void,
  onError?: (err: unknown) => void
) {
  const clean = mobile.replace(/\D/g, '').slice(-10);
  const q = query(
    collection(db, 'users'),
    where('referredBy', '==', clean),
    limit(100)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => normalizeUserDoc(d.id, d.data() as Record<string, unknown>))
        .sort((a, b) => b.createdAt - a.createdAt);
      onData(list);
    },
    (err) => {
      if (!isPermissionDeniedError(err)) {
        reportFirestoreError(err, OperationType.LIST, 'users');
      }
      onError?.(err);
    }
  );
}

/**
 * Scoped real-time listener for Level-2 referrals (users invited by a player's direct referrals).
 * Chunks queries into batches of 30 (`in` operator limit) so Team Subordinates stay live.
 */
export function subscribeToLevel2Referrals(
  directMobiles: string[],
  onData: (referrals: UserAccount[]) => void
) {
  const unique = Array.from(
    new Set(
      directMobiles
        .map((m) => m.replace(/\D/g, '').slice(-10))
        .filter((m) => m.length === 10)
    )
  ).slice(0, 90);

  if (unique.length === 0) {
    onData([]);
    return () => {};
  }

  const chunks: string[][] = [];
  for (let i = 0; i < unique.length; i += 30) {
    chunks.push(unique.slice(i, i + 30));
  }

  const chunkResults = new Map<number, UserAccount[]>();
  const emitMerged = () => {
    const merged = new Map<string, UserAccount>();
    for (const list of chunkResults.values()) {
      for (const u of list) {
        merged.set(u.mobile, u);
      }
    }
    onData(Array.from(merged.values()).sort((a, b) => b.createdAt - a.createdAt));
  };

  const unsubs = chunks.map((chunk, idx) => {
    const q = query(
      collection(db, 'users'),
      where('referredBy', 'in', chunk),
      limit(100)
    );
    return onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) =>
          normalizeUserDoc(d.id, d.data() as Record<string, unknown>)
        );
        chunkResults.set(idx, list);
        emitMerged();
      },
      () => {
        // Silently ignore if restricted by Firestore rules
      }
    );
  });

  return () => {
    for (const unsub of unsubs) unsub();
  };
}

export function subscribeToGameState(
  onData: (
    historyByMode: Partial<Record<GameModeId, RoundResult[]>>,
    forcedResults: Partial<ForcedResultsMap>,
    periodPresets: Partial<PeriodPresetsMap>
  ) => void,
  onError?: (err: unknown) => void
) {
  const unsubs = GAME_MODES.map((cfg) => {
    const mode = cfg.id;
    const ref = doc(db, 'gameState', mode);
    return onSnapshot(
      ref,
      (snap) => {
        if (!snap.exists()) return;
        const data = snap.data() as Partial<GameStateDoc>;
        const historyUpdate: Partial<Record<GameModeId, RoundResult[]>> = {};
        if (Array.isArray(data.history) && data.history.length > 0) {
          historyUpdate[mode] = data.history;
        }
        const forcedUpdate: Partial<ForcedResultsMap> = {
          [mode]:
            typeof data.forcedNextNumber === 'number' &&
            data.forcedNextNumber >= 0 &&
            data.forcedNextNumber <= 9
              ? data.forcedNextNumber
              : null,
        };
        const presetsUpdate: Partial<PeriodPresetsMap> = {
          [mode]: sanitizePeriodPresets(data.periodPresets),
        };
        onData(historyUpdate, forcedUpdate, presetsUpdate);
      },
      (err) => {
        reportFirestoreError(err, OperationType.GET, `gameState/${mode}`);
        onError?.(err);
      }
    );
  });

  return () => {
    for (const unsub of unsubs) {
      unsub();
    }
  };
}

/**
 * Live subscription to `admin_presets` collection so direct Admin result locks
 * (`admin_presets/{periodId}`) immediately reflect across the Admin Panel and clients.
 */
export function subscribeToAdminPresets(
  onData: (presetsByMode: Partial<PeriodPresetsMap>) => void
) {
  const q = query(collection(db, 'admin_presets'), limit(60));
  return onSnapshot(
    q,
    (snap) => {
      const grouped: Partial<PeriodPresetsMap> = {};
      for (const d of snap.docs) {
        const raw = d.data() as {
          period?: unknown;
          mode?: unknown;
          number?: unknown;
        };
        const mode = raw.mode as GameModeId | undefined;
        if (!mode || !MODE_MAP[mode]) continue;
        if (
          typeof raw.number !== 'number' ||
          !Number.isInteger(raw.number) ||
          raw.number < 0 ||
          raw.number > 9
        ) {
          continue;
        }
        const period =
          typeof raw.period === 'string' && /^\d{10,20}$/.test(raw.period)
            ? raw.period
            : /^\d{10,20}$/.test(d.id)
            ? d.id
            : null;
        if (!period) continue;
        if (!grouped[mode]) grouped[mode] = {};
        grouped[mode]![period] = raw.number;
      }
      onData(grouped);
    },
    () => {
      // Silently ignore if `admin_presets` collection isn't readable yet
    }
  );
}

/**
 * Direct real-time listener on a specific `rounds/{periodId}` document.
 * Used while a client is on the "Waiting for Result..." screen so the moment
 * Firestore confirms the official document, it displays immediately with zero flash.
 */
export function subscribeToRoundDoc(
  mode: GameModeId,
  periodId: string,
  onConfirmed: (result: RoundResult) => void
): () => void {
  const ref = doc(db, 'rounds', periodId);
  return onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) return;
      const raw = snap.data() as Partial<RoundResult>;
      if (typeof raw.number !== 'number' || raw.number < 0 || raw.number > 9) return;
      onConfirmed({
        period: periodId,
        mode: raw.mode && MODE_MAP[raw.mode] ? raw.mode : mode,
        number: raw.number,
        colors: getColorsForNumber(raw.number),
        size: getSizeForNumber(raw.number),
        timestamp: typeof raw.timestamp === 'number' ? raw.timestamp : Date.now(),
      });
    },
    () => {
      // Silently ignore if `rounds` rules are not enabled yet (gameState listener will confirm)
    }
  );
}

/**
 * Optional live subscription to per-period canonical round documents (`rounds/{periodId}`).
 * Silently no-ops if Firestore rules have not enabled the `rounds` collection yet so
 * backward compatibility with existing security rules is preserved 100%.
 */
export function subscribeToRounds(
  onData: (roundsByMode: Partial<Record<GameModeId, RoundResult[]>>) => void
) {
  const q = query(collection(db, 'rounds'), orderBy('timestamp', 'desc'), limit(120));
  return onSnapshot(
    q,
    (snap) => {
      const grouped: Partial<Record<GameModeId, RoundResult[]>> = {};
      for (const d of snap.docs) {
        const raw = d.data() as Partial<RoundResult>;
        const mode = raw.mode;
        if (!mode || !MODE_MAP[mode]) continue;
        if (typeof raw.number !== 'number' || raw.number < 0 || raw.number > 9) continue;
        const period = typeof raw.period === 'string' && raw.period ? raw.period : d.id;
        const normalized: RoundResult = {
          period,
          mode,
          number: raw.number,
          colors: getColorsForNumber(raw.number),
          size: getSizeForNumber(raw.number),
          timestamp: typeof raw.timestamp === 'number' ? raw.timestamp : Date.now(),
        };
        if (!grouped[mode]) grouped[mode] = [];
        grouped[mode]!.push(normalized);
      }
      onData(grouped);
    },
    () => {
      // Silently ignore if `rounds` collection is not yet permitted by Firestore rules
    }
  );
}

export function subscribeToBets(
  onData: (bets: UserBet[]) => void,
  onError?: (err: unknown) => void
) {
  const q = query(collection(db, 'bets'), orderBy('createdAt', 'desc'), limit(300));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => d.data() as UserBet & { gameType?: string })
        .filter((b) => b && (b.mode as string) !== 'dragon_tiger' && b.gameType !== 'dragon_tiger');
      onData(list);
    },
    (err) => {
      reportFirestoreError(err, OperationType.LIST, 'bets');
      onError?.(err);
    }
  );
}

/**
 * Scoped real-time listener for a single player's bets (`where('userId', '==', mobile)`).
 * Sorted client-side so no composite Firestore index is required and quota usage stays minimal.
 */
export function subscribeToUserBets(
  mobile: string,
  onData: (bets: UserBet[]) => void,
  onError?: (err: unknown) => void
) {
  const clean = mobile.replace(/\D/g, '').slice(-10);
  const q = query(
    collection(db, 'bets'),
    where('userId', '==', clean),
    limit(150)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => d.data() as UserBet & { gameType?: string })
        .filter((b) => b && (b.mode as string) !== 'dragon_tiger' && b.gameType !== 'dragon_tiger')
        .sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));
      onData(list);
    },
    (err) => {
      reportFirestoreError(err, OperationType.LIST, 'bets');
      onError?.(err);
    }
  );
}

/**
 * Scoped real-time listener for bets placed by a player's direct/team subordinates
 * so Promotion tab bet volumes and per-subordinate wagered totals reflect live Firestore data.
 */
export function subscribeToSubordinateBets(
  subordinateMobiles: string[],
  onData: (bets: UserBet[]) => void
) {
  const unique = Array.from(
    new Set(
      subordinateMobiles
        .map((m) => m.replace(/\D/g, '').slice(-10))
        .filter((m) => m.length === 10)
    )
  ).slice(0, 90);

  if (unique.length === 0) {
    onData([]);
    return () => {};
  }

  const chunks: string[][] = [];
  for (let i = 0; i < unique.length; i += 30) {
    chunks.push(unique.slice(i, i + 30));
  }

  const chunkResults = new Map<number, UserBet[]>();
  const emitMerged = () => {
    const merged = new Map<string, UserBet>();
    for (const list of chunkResults.values()) {
      for (const bet of list) {
        if (bet && bet.id) merged.set(bet.id, bet);
      }
    }
    onData(
      Array.from(merged.values()).sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0))
    );
  };

  const unsubs = chunks.map((chunk, idx) => {
    const q = query(
      collection(db, 'bets'),
      where('userId', 'in', chunk),
      limit(300)
    );
    return onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => {
          const raw = d.data() as UserBet & { amount?: number };
          const safeTotal =
            typeof raw.totalAmount === 'number' && Number.isFinite(raw.totalAmount)
              ? raw.totalAmount
              : typeof raw.amount === 'number' && Number.isFinite(raw.amount)
              ? raw.amount
              : 0;
          return {
            ...raw,
            totalAmount: safeTotal,
          } as UserBet;
        });
        chunkResults.set(idx, list);
        emitMerged();
      },
      () => {
        // Silently ignore if restricted by Firestore rules
      }
    );
  });

  return () => {
    for (const unsub of unsubs) unsub();
  };
}

function splitTransactionDocs(
  docs: Array<{ id: string; data: () => unknown }>
): { ledger: WalletTransaction[]; requests: PaymentRequest[] } {
  const ledger: WalletTransaction[] = [];
  const requests: PaymentRequest[] = [];

  for (const d of docs) {
    const raw = d.data() as FirestoreTransactionDoc;
    if (raw.isPaymentRequest) {
      requests.push({
        id: raw.id || d.id,
        userId: raw.userId,
        userUid: raw.userUid || raw.userId.slice(-6),
        userMobile: raw.userMobile || raw.userId,
        type: raw.requestType === 'withdraw' ? 'withdraw' : 'deposit',
        amount: roundCurrency(Math.abs(raw.amount)),
        reference: raw.reference || '',
        method: raw.method === 'bank' ? 'bank' : 'upi',
        status: raw.requestStatus || raw.status || 'pending',
        ...(typeof raw.bonusCredited === 'number' && Number.isFinite(raw.bonusCredited)
          ? { bonusCredited: roundCurrency(Math.max(0, raw.bonusCredited)) }
          : {}),
        ...(typeof raw.totalCredited === 'number' && Number.isFinite(raw.totalCredited)
          ? { totalCredited: roundCurrency(Math.max(0, raw.totalCredited)) }
          : {}),
        ...(raw.bonusType === 'first_deposit' || raw.bonusType === 'daily_reload'
          ? { bonusType: raw.bonusType }
          : {}),
        ...(typeof raw.bonusTitle === 'string' && raw.bonusTitle
          ? { bonusTitle: raw.bonusTitle }
          : {}),
        createdAt: raw.timestamp,
        ...(typeof raw.approvedAt === 'number' ? { approvedAt: raw.approvedAt } : {}),
        processedAt: raw.processedAt,
      });
    } else {
      ledger.push({
        id: raw.id || d.id,
        userId: raw.userId,
        type: raw.type,
        amount: raw.amount,
        balanceAfter: raw.balanceAfter,
        title: raw.title,
        subtitle: raw.subtitle,
        ...(raw.status ? { status: raw.status } : {}),
        timestamp: raw.timestamp,
      });
    }
  }

  ledger.sort((a, b) => (b.timestamp ?? 0) - (a.timestamp ?? 0));
  requests.sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));
  return { ledger, requests };
}

export function subscribeToTransactions(
  onData: (
    ledgerTxs: WalletTransaction[],
    paymentRequests: PaymentRequest[]
  ) => void,
  onError?: (err: unknown) => void
) {
  const q = query(
    collection(db, 'transactions'),
    orderBy('timestamp', 'desc'),
    limit(300)
  );
  return onSnapshot(
    q,
    (snap) => {
      const { ledger, requests } = splitTransactionDocs(snap.docs);
      onData(ledger, requests);
    },
    (err) => {
      reportFirestoreError(err, OperationType.LIST, 'transactions');
      onError?.(err);
    }
  );
}

/**
 * Scoped real-time listener for a single player's wallet transactions & payment requests.
 */
export function subscribeToUserTransactions(
  mobile: string,
  onData: (
    ledgerTxs: WalletTransaction[],
    paymentRequests: PaymentRequest[]
  ) => void,
  onError?: (err: unknown) => void
) {
  const clean = mobile.replace(/\D/g, '').slice(-10);
  const q = query(
    collection(db, 'transactions'),
    where('userId', '==', clean),
    limit(150)
  );
  return onSnapshot(
    q,
    (snap) => {
      const { ledger, requests } = splitTransactionDocs(snap.docs);
      onData(ledger, requests);
    },
    (err) => {
      reportFirestoreError(err, OperationType.LIST, 'transactions');
      onError?.(err);
    }
  );
}

/**
 * Dedicated Admin listener for ALL pending deposit/withdrawal requests (`requestStatus == 'pending'`).
 * Ensures pending payment approvals are never pushed out of view by high bet transaction volume.
 */
export function subscribeToPendingPaymentRequests(
  onData: (pendingRequests: PaymentRequest[]) => void,
  onError?: (err: unknown) => void
) {
  const q = query(
    collection(db, 'transactions'),
    where('requestStatus', '==', 'pending'),
    limit(100)
  );
  return onSnapshot(
    q,
    (snap) => {
      const { requests } = splitTransactionDocs(snap.docs);
      onData(requests);
    },
    (err) => {
      if (!isPermissionDeniedError(err)) {
        reportFirestoreError(err, OperationType.LIST, 'transactions');
      }
      onError?.(err);
    }
  );
}

export function subscribeToSettings(
  onData: (
    config: SiteConfig,
    settingsPresets?: Partial<PeriodPresetsMap>
  ) => void,
  onError?: (err: unknown) => void,
  silentOnPermissionDenied = false
) {
  const ref = doc(db, 'settings', 'global');
  return onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) return;
      const d = snap.data() as Partial<SiteConfig> & {
        adminPeriodPresets?: Record<string, Record<string, unknown>>;
      };
      const settingsPresets: Partial<PeriodPresetsMap> = {};
      if (d.adminPeriodPresets && typeof d.adminPeriodPresets === 'object') {
        for (const cfg of GAME_MODES) {
          const modeRaw = d.adminPeriodPresets[cfg.id];
          if (modeRaw && typeof modeRaw === 'object') {
            settingsPresets[cfg.id] = sanitizePeriodPresets(modeRaw);
          }
        }
      }
      onData(
        {
          siteName:
            typeof d.siteName === 'string' && d.siteName.trim()
              ? d.siteName.trim()
              : DEFAULT_SITE_CONFIG.siteName,
          announcement:
            typeof d.announcement === 'string'
              ? d.announcement
              : DEFAULT_SITE_CONFIG.announcement,
          welcomeBonus:
            typeof d.welcomeBonus === 'number' && Number.isFinite(d.welcomeBonus)
              ? Math.max(0, roundCurrency(d.welcomeBonus))
              : DEFAULT_SITE_CONFIG.welcomeBonus,
          upiId:
            typeof d.upiId === 'string' && d.upiId.trim()
              ? d.upiId.trim()
              : DEFAULT_SITE_CONFIG.upiId,
          upiName:
            typeof d.upiName === 'string' && d.upiName.trim()
              ? d.upiName.trim()
              : DEFAULT_SITE_CONFIG.upiName,
          upiQrUrl: sanitizeSafeQrImageUrl(
            typeof d.qrUrl === 'string' && d.qrUrl.trim()
              ? d.qrUrl
              : typeof d.upiQrUrl === 'string'
              ? d.upiQrUrl
              : ''
          ),
          qrUrl: sanitizeSafeQrImageUrl(
            typeof d.qrUrl === 'string' && d.qrUrl.trim()
              ? d.qrUrl
              : typeof d.upiQrUrl === 'string'
              ? d.upiQrUrl
              : ''
          ),
          supportWhatsapp:
            typeof d.supportWhatsapp === 'string'
              ? d.supportWhatsapp.trim()
              : DEFAULT_SITE_CONFIG.supportWhatsapp,
          supportTelegram:
            typeof d.supportTelegram === 'string'
              ? d.supportTelegram.trim()
              : DEFAULT_SITE_CONFIG.supportTelegram,
          websiteUrl:
            typeof d.websiteUrl === 'string' && sanitizeWebsiteUrl(d.websiteUrl)
              ? sanitizeWebsiteUrl(d.websiteUrl)
              : DEFAULT_SITE_CONFIG.websiteUrl,
          websiteQrUrl: sanitizeSafeQrImageUrl(
            typeof d.websiteQrUrl === 'string' ? d.websiteQrUrl : ''
          ),
          heroBannerGifUrl:
            sanitizeSafeQrImageUrl(
              typeof d.heroBannerGifUrl === 'string' ? d.heroBannerGifUrl : ''
            ) || DEFAULT_HERO_GIF_URL,
          dragonImageUrl: sanitizeSafeQrImageUrl(
            typeof d.dragonImageUrl === 'string' ? d.dragonImageUrl : ''
          ),
          tigerImageUrl: sanitizeSafeQrImageUrl(
            typeof d.tigerImageUrl === 'string' ? d.tigerImageUrl : ''
          ),
          dragonWinGifUrl: sanitizeSafeQrImageUrl(
            typeof d.dragonWinGifUrl === 'string' ? d.dragonWinGifUrl : ''
          ),
          tigerWinGifUrl: sanitizeSafeQrImageUrl(
            typeof d.tigerWinGifUrl === 'string' ? d.tigerWinGifUrl : ''
          ),
          promoBanners: sanitizePromoBanners(d.promoBanners),
          promoConfig: sanitizePromoConfig(d.promoConfig),
        },
        settingsPresets
      );
    },
    (err) => {
      if (!(silentOnPermissionDenied && isPermissionDeniedError(err))) {
        reportFirestoreError(err, OperationType.GET, 'settings/global');
      }
      onError?.(err);
    }
  );
}

// ============================================================================
// ATOMIC FIRESTORE MUTATIONS
// ============================================================================

function buildDefaultAdminAccount(
  cleanMobile: string,
  passwordHash: string,
  now: number,
  syncedAuthUid?: string
): UserAccount & { blocked: boolean; authEmail?: string; authUid?: string } {
  return {
    id: cleanMobile,
    uid: '100001',
    mobile: cleanMobile,
    password: passwordHash,
    nickname: 'Admin Master',
    inviteCode: 'WGADMIN1',
    ...(syncedAuthUid
      ? { authEmail: mobileToAuthEmail(cleanMobile), authUid: syncedAuthUid }
      : {}),
    role: 'admin',
    status: 'active',
    blocked: false,
    balance: INITIAL_BALANCE,
    createdAt: now,
    claimedMissions: {},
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

export async function loginUserFromFirestore(
  mobile: string,
  password: string
): Promise<{ user?: UserAccount; error?: string; countAsFailure?: boolean }> {
  const cleanMobile = mobile.replace(/\D/g, '').slice(-10);
  if (cleanMobile.length !== 10 || !password) {
    return {
      error: 'Please enter a valid 10-digit mobile number and password.',
      countAsFailure: false,
    };
  }

  try {
    // Clear any leftover Firebase Auth session from a different account before signing in
    const currentAuthMobile = authEmailToMobile(auth.currentUser?.email);
    if (auth.currentUser && currentAuthMobile !== cleanMobile) {
      await signOutFirebaseAuth();
    }

    // Step A: Try Firebase Email/Password sign-in (`${mobile}@ashoksuraj.app`).
    // Any provider/config/network/not-found/invalid-credential error falls through cleanly to Firestore.
    const authAttempt = await attemptFirebaseEmailSignIn(cleanMobile, password);
    if (authAttempt.rateLimitedError) {
      return { error: authAttempt.rateLimitedError, countAsFailure: false };
    }

    const inputHash = await hashPasswordSHA256(password);
    const trimmedPass = password.trim();
    const trimmedHash =
      trimmedPass && trimmedPass !== password
        ? await hashPasswordSHA256(trimmedPass)
        : null;
    const isAdminMobile = isConfiguredAdminMobile(cleanMobile);
    const isPrimaryDefaultAdminLogin =
      isAdminMobile &&
      (matchesConfiguredAdminPasswordHash(inputHash) ||
        Boolean(trimmedHash && matchesConfiguredAdminPasswordHash(trimmedHash)));

    const userRef = doc(db, 'users', cleanMobile);
    let syncedAuthUid = authAttempt.uid;

    // For configured Admin credentials, establish or create Firebase Auth session first
    // (`9571157445@ashoksuraj.app`) whenever Email/Password Auth is enabled.
    if (!authAttempt.signedIn && isPrimaryDefaultAdminLogin) {
      const adminAuth = await ensureFirebaseEmailAccount(cleanMobile, password);
      if (adminAuth.ok && adminAuth.uid) {
        syncedAuthUid = adminAuth.uid;
      } else {
        await ensureFirebaseAuthSession();
      }
    }

    // Step B: Read `users/{mobile}` directly from Firestore (fallback when Firebase Auth fails).
    let snap = null;
    try {
      snap = await withTimeout(getDoc(userRef), 9000);
    } catch (readErr) {
      if (isPermissionDeniedError(readErr)) {
        const anonOk = await ensureFirebaseAuthSession();
        if (anonOk) {
          try {
            snap = await withTimeout(getDoc(userRef), 9000);
          } catch {
            snap = null;
          }
        }
      } else if (!isPrimaryDefaultAdminLogin) {
        throw readErr;
      }
    }

    // If Firestore couldn't be read at all
    if (!snap) {
      if (isPrimaryDefaultAdminLogin) {
        const now = getServerNowMs();
        const fallbackAdmin = buildDefaultAdminAccount(
          cleanMobile,
          inputHash,
          now,
          syncedAuthUid
        );
        try {
          await withTimeout(setDoc(userRef, fallbackAdmin, { merge: true }), 8000);
        } catch {
          // Proceed cleanly with verified Admin session so Admin is never locked out
        }
        return { user: { ...fallbackAdmin, password: '' } };
      }
      if (authAttempt.signedIn) {
        // Firebase Auth verified the user, construct minimal active profile
        const now = getServerNowMs();
        const uid = cleanMobile.slice(-6);
        const recoveredUser: UserAccount = {
          id: cleanMobile,
          uid,
          mobile: cleanMobile,
          password: '',
          nickname: `Player_${cleanMobile.slice(-4)}`,
          inviteCode: `WG${uid}`,
          role: isAdminMobile ? 'admin' : 'user',
          status: 'active',
          balance: INITIAL_BALANCE,
          createdAt: now,
          claimedMissions: {},
          activity: {
            checkInStreak: 0,
            lastCheckInDate: null,
            claimedMissions: {},
            commissionBalance: 0,
            totalCommissionEarned: 0,
            commissionHistory: [],
          },
        };
        return { user: recoveredUser };
      }
      return {
        error:
          'Incorrect mobile number or password. If you are a new user, please tap Register.',
        countAsFailure: true,
      };
    }

    if (!snap.exists()) {
      // First-time Primary Admin provisioning on login when doc hasn't been seeded yet
      if (isPrimaryDefaultAdminLogin) {
        const now = getServerNowMs();
        const newAdminDoc = buildDefaultAdminAccount(
          cleanMobile,
          inputHash,
          now,
          syncedAuthUid
        );
        try {
          await withTimeout(setDoc(userRef, newAdminDoc, { merge: true }), 9000);
        } catch {
          // Non-fatal: still unlock Admin Panel for verified Admin credentials
        }
        return { user: { ...newAdminDoc, password: '' } };
      }

      return {
        error: 'No account found for this mobile number. Please check or register.',
        countAsFailure: true,
      };
    }

    const rawDocData = snap.data() as Record<string, unknown>;
    const userWithPass = normalizeUserDoc(snap.id, rawDocData, true);
    const stored = userWithPass.password;

    let passwordMatches = false;
    let shouldMigrateToHash: string | null = null;
    let shouldPromoteAdmin = false;

    if (isSha256Hash(stored)) {
      passwordMatches =
        constantTimeEqual(stored, inputHash) ||
        Boolean(trimmedHash && constantTimeEqual(stored, trimmedHash));
    } else if (stored) {
      // Legacy plaintext account in Firestore: verify & auto-migrate to SHA-256
      const storedHash = await hashPasswordSHA256(stored);
      if (
        isAdminMobile &&
        constantTimeEqual(storedHash, LEGACY_ADMIN_PASSWORD_HASH)
      ) {
        if (
          matchesConfiguredAdminPasswordHash(inputHash) ||
          Boolean(trimmedHash && matchesConfiguredAdminPasswordHash(trimmedHash))
        ) {
          passwordMatches = true;
          shouldMigrateToHash = trimmedHash && matchesConfiguredAdminPasswordHash(trimmedHash)
            ? trimmedHash
            : inputHash;
        }
      } else if (
        constantTimeEqual(storedHash, inputHash) ||
        Boolean(trimmedHash && constantTimeEqual(storedHash, trimmedHash))
      ) {
        passwordMatches = true;
        shouldMigrateToHash = storedHash;
      }
    }

    // For configured Admin (`9571157445`), accept EITHER the stored password hash in Firestore
    // OR the configured Admin password hash so Admin access is never locked out by stale hashes.
    if (isPrimaryDefaultAdminLogin) {
      passwordMatches = true;
      if (!isSha256Hash(stored)) {
        const nextHash =
          trimmedHash && matchesConfiguredAdminPasswordHash(trimmedHash)
            ? trimmedHash
            : inputHash;
        if (stored !== nextHash) {
          shouldMigrateToHash = nextHash;
        }
      }
    }

    if (authAttempt.signedIn && !passwordMatches) {
      // Firebase Auth verified the credentials -> keep Firestore SHA-256 hash in sync
      passwordMatches = true;
      shouldMigrateToHash = inputHash;
    }

    if (!passwordMatches) {
      return {
        error: 'Incorrect mobile number or password. Please try again.',
        countAsFailure: true,
      };
    }

    // Auto-Admin Role Safeguard: always ensure configured Admin (`9571157445`) has
    // `{ role: 'admin', status: 'active', blocked: false }` in Firestore.
    if (
      isAdminMobile &&
      (userWithPass.role !== 'admin' ||
        userWithPass.status !== 'active' ||
        rawDocData.blocked === true)
    ) {
      shouldPromoteAdmin = true;
    }

    if (userWithPass.status === 'blocked' && !shouldPromoteAdmin) {
      return {
        error: 'Your account has been blocked by the administrator.',
        countAsFailure: false,
      };
    }

    // Legacy user verified against Firestore -> create/link Firebase Auth account when possible
    if (!authAttempt.signedIn && !syncedAuthUid) {
      const migrated = await ensureFirebaseEmailAccount(cleanMobile, password);
      if (migrated.ok && migrated.uid) {
        syncedAuthUid = migrated.uid;
      }
    }

    const currentDeviceId = getOrCreateDeviceId();
    const shouldStampDeviceId = !userWithPass.deviceId && Boolean(currentDeviceId);

    if (shouldMigrateToHash || syncedAuthUid || shouldPromoteAdmin || shouldStampDeviceId) {
      try {
        await withTimeout(
          updateDoc(userRef, {
            ...(shouldMigrateToHash ? { password: shouldMigrateToHash } : {}),
            ...(shouldPromoteAdmin
              ? { role: 'admin', status: 'active', blocked: false }
              : {}),
            ...(syncedAuthUid
              ? { authEmail: mobileToAuthEmail(cleanMobile), authUid: syncedAuthUid }
              : {}),
            ...(shouldStampDeviceId ? { deviceId: currentDeviceId } : {}),
          }),
          8000
        );
      } catch {
        // Non-fatal; will retry linking on next login
      }
    }

    // Never expose password hash to React state
    return {
      user: {
        ...userWithPass,
        ...(shouldPromoteAdmin || isAdminMobile
          ? { role: 'admin' as const, status: 'active' as const }
          : {}),
        password: '',
      },
    };
  } catch (error) {
    reportFirestoreError(error, OperationType.GET, `users/${cleanMobile}`);
    return {
      error: formatFriendlyFirebaseError(
        error,
        'Unable to reach server. Please check your internet connection and try again.'
      ),
      countAsFailure: false,
    };
  }
}

/**
 * Direct Admin Panel login entry point from the Login screen modal.
 * Authenticates or provisions Firebase Auth (`${mobile}@ashoksuraj.app`),
 * ensures `users/{mobile}` has `role: 'admin'`, and returns the Admin account
 * ready to open the Admin Panel immediately without permission blocks.
 */
export async function adminDirectLoginInFirestore(
  mobile: string,
  password: string
): Promise<{ user?: UserAccount; error?: string; countAsFailure?: boolean }> {
  const cleanMobile = mobile.replace(/\D/g, '').slice(-10);
  if (cleanMobile.length !== 10 || !password) {
    return {
      error: 'Please enter a valid 10-digit Admin mobile number and password.',
      countAsFailure: false,
    };
  }

  const res = await loginUserFromFirestore(cleanMobile, password);
  if (res.error || !res.user) {
    return {
      error: res.error || 'Invalid Admin credentials. Please try again.',
      countAsFailure: res.countAsFailure ?? true,
    };
  }

  const isConfigured = isConfiguredAdminMobile(cleanMobile);
  if (!isConfigured) {
    return {
      error: 'This account does not have Administrator privileges.',
      countAsFailure: true,
    };
  }

  // Ensure configured Admin doc (`users/9571157445`) has `{ role: 'admin', status: 'active', blocked: false }`
  await ensureConfiguredAdminRoleInFirestore(cleanMobile);

  return {
    user: {
      ...res.user,
      role: 'admin',
      status: 'active',
    },
  };
}

export async function changeUserPasswordInFirestore(params: {
  mobile: string;
  currentPassword: string;
  newPassword: string;
}): Promise<{ ok: boolean; error?: string }> {
  const { mobile, currentPassword, newPassword } = params;
  const cleanMobile = mobile.replace(/\D/g, '').slice(-10);
  if (cleanMobile.length !== 10 || !currentPassword || !newPassword) {
    return { ok: false, error: 'Please fill in all password fields.' };
  }
  if (newPassword.length < 6) {
    return { ok: false, error: 'New password must be at least 6 characters long.' };
  }
  if (newPassword === currentPassword) {
    return {
      ok: false,
      error: 'New password must be different from your current password.',
    };
  }

  try {
    const currentHash = await hashPasswordSHA256(currentPassword);
    const nextHash = await hashPasswordSHA256(newPassword);

    // 1. Verify current credentials & account status inside a Firestore transaction
    await withTimeout(
      runTransaction(db, async (tx) => {
        const userRef = doc(db, 'users', cleanMobile);
        const snap = await tx.get(userRef);
        if (!snap.exists()) throw new Error('USER_NOT_FOUND');
        const user = normalizeUserDoc(
          snap.id,
          snap.data() as Record<string, unknown>,
          true
        );
        if (user.status === 'blocked') throw new Error('USER_BLOCKED');

        let verified = false;
        if (isSha256Hash(user.password)) {
          verified = constantTimeEqual(user.password, currentHash);
        } else if (user.password) {
          const legacyStoredHash = await hashPasswordSHA256(user.password);
          verified =
            constantTimeEqual(legacyStoredHash, currentHash) ||
            (cleanMobile === DEFAULT_ADMIN_MOBILE &&
              constantTimeEqual(legacyStoredHash, LEGACY_ADMIN_PASSWORD_HASH) &&
              constantTimeEqual(currentHash, DEFAULT_ADMIN_PASSWORD_HASH));
        }
        if (!verified) throw new Error('WRONG_CURRENT_PASSWORD');
      }),
      10000
    );

    // 2. Update password in Firebase Auth (`updatePassword` with automatic re-auth / migration)
    const authRes = await updateFirebaseUserPassword(
      cleanMobile,
      currentPassword,
      newPassword
    );
    if (!authRes.ok && authRes.error) {
      return { ok: false, error: authRes.error };
    }

    // 3. Persist new SHA-256 hash & linked Firebase Auth UID in Firestore (never plain text)
    await withTimeout(
      updateDoc(doc(db, 'users', cleanMobile), {
        password: nextHash,
        ...(authRes.uid
          ? { authEmail: mobileToAuthEmail(cleanMobile), authUid: authRes.uid }
          : {}),
      }),
      10000
    );

    return { ok: true };
  } catch (error) {
    if (error instanceof Error) {
      if (error.message === 'WRONG_CURRENT_PASSWORD') {
        return { ok: false, error: 'Current password is incorrect.' };
      }
      if (error.message === 'USER_NOT_FOUND') {
        return { ok: false, error: 'Account not found. Please log in again.' };
      }
      if (error.message === 'USER_BLOCKED') {
        return { ok: false, error: 'Your account is blocked.' };
      }
    }
    reportFirestoreError(error, OperationType.UPDATE, `users/${cleanMobile}`);
    return {
      ok: false,
      error: formatFriendlyFirebaseError(
        error,
        'Could not update your password right now. Please try again.'
      ),
    };
  }
}

export async function changeAdminPasswordInFirestore(params: {
  mobile: string;
  currentPassword: string;
  newPassword: string;
}): Promise<{ ok: boolean; error?: string }> {
  const { mobile, currentPassword, newPassword } = params;
  if (!currentPassword || !newPassword) {
    return { ok: false, error: 'Please fill in all password fields.' };
  }
  if (newPassword.length < 8) {
    return { ok: false, error: 'New admin password must be at least 8 characters.' };
  }
  if (newPassword === currentPassword) {
    return {
      ok: false,
      error: 'New password must be different from your current password.',
    };
  }

  try {
    const currentHash = await hashPasswordSHA256(currentPassword);
    const nextHash = await hashPasswordSHA256(newPassword);

    await withTimeout(
      runTransaction(db, async (tx) => {
        const userRef = doc(db, 'users', mobile);
        const snap = await tx.get(userRef);
        if (!snap.exists()) throw new Error('ADMIN_NOT_FOUND');
        const adminUser = normalizeUserDoc(
          snap.id,
          snap.data() as Record<string, unknown>,
          true
        );
        const isAllowedAdmin =
          (adminUser.role === 'admin' && adminUser.status === 'active') ||
          isConfiguredAdminMobile(mobile);
        if (!isAllowedAdmin) {
          throw new Error('NOT_ADMIN');
        }

        let verified = false;
        if (isSha256Hash(adminUser.password)) {
          verified = constantTimeEqual(adminUser.password, currentHash);
        } else if (adminUser.password) {
          const legacyStoredHash = await hashPasswordSHA256(adminUser.password);
          verified =
            constantTimeEqual(legacyStoredHash, currentHash) ||
            (constantTimeEqual(legacyStoredHash, LEGACY_ADMIN_PASSWORD_HASH) &&
              constantTimeEqual(currentHash, DEFAULT_ADMIN_PASSWORD_HASH));
        } else if (isConfiguredAdminMobile(mobile)) {
          verified = matchesConfiguredAdminPasswordHash(currentHash);
        }
        if (!verified) throw new Error('WRONG_CURRENT_PASSWORD');

        tx.update(userRef, {
          password: nextHash,
          role: 'admin',
          status: 'active',
          blocked: false,
        });
      }),
      12000
    );

    // Keep Firebase Auth password synced alongside Firestore
    await syncFirebaseAuthPassword(mobile, currentPassword, newPassword);

    return { ok: true };
  } catch (error) {
    if (error instanceof Error) {
      if (error.message === 'WRONG_CURRENT_PASSWORD') {
        return { ok: false, error: 'Current password is incorrect.' };
      }
      if (error.message === 'NOT_ADMIN') {
        return { ok: false, error: 'Only administrators can perform this action.' };
      }
    }
    reportFirestoreError(error, OperationType.UPDATE, `users/${mobile}`);
    return {
      ok: false,
      error: formatFriendlyFirebaseError(
        error,
        'Failed to update password. Please try again.'
      ),
    };
  }
}

export async function registerUserInFirestore(params: {
  mobile: string;
  password: string;
  inviteCode: string;
  existingUsers: UserAccount[];
  welcomeBonus: number;
  deviceId?: string;
}): Promise<{
  user?: UserAccount;
  error?: string;
  duplicateDeviceRestricted?: boolean;
}> {
  const { password, existingUsers, welcomeBonus } = params;
  const mobile = params.mobile.replace(/\D/g, '').slice(-10);
  const cleanInvite = params.inviteCode.trim().toUpperCase();
  if (mobile.length !== 10) {
    return { error: 'Please enter a valid 10-digit mobile number.' };
  }
  if (password.length < 6) {
    return { error: 'Password must be at least 6 characters long.' };
  }

  // Establish Firebase Email/Password Auth account (`${mobile}@ashoksuraj.app`) gracefully;
  // any provider/config/network Auth error falls back seamlessly to Firestore registration.
  const authRes = await ensureFirebaseEmailAccount(mobile, password);
  if (authRes.weakPasswordError) {
    return { error: authRes.weakPasswordError };
  }
  if (!authRes.ok) {
    await ensureFirebaseAuthSession();
  }

  // Device Anti-Fraud: resolve persistent deviceId and check how many accounts already share it
  const resolvedDeviceId = sanitizeDeviceId(params.deviceId) || getOrCreateDeviceId();
  const sameDeviceMobiles = new Set<string>();
  for (const u of existingUsers) {
    if (u.mobile !== mobile && u.deviceId && u.deviceId === resolvedDeviceId) {
      sameDeviceMobiles.add(u.mobile);
    }
  }
  try {
    const qDevice = query(
      collection(db, 'users'),
      where('deviceId', '==', resolvedDeviceId),
      limit(5)
    );
    const deviceSnap = await withTimeout(getDocs(qDevice), 5000);
    for (const d of deviceSnap.docs) {
      if (d.id !== mobile) {
        sameDeviceMobiles.add(d.id);
      }
    }
  } catch {
    // Non-fatal if collection query is restricted before auth; local check still applies
  }

  // If more than 2 accounts already exist on this deviceId, allow registration with ₹0 welcome bonus
  // and disable referral commission payouts to prevent bonus farming.
  const duplicateDeviceRestricted = sameDeviceMobiles.size > 2;

  // Resolve referrer by matching inviteCode (or UID / mobile), querying Firestore
  // safely if `existingUsers` hasn't loaded yet on the pre-login screen
  let matchedReferrerMobile: string | null = null;
  if (cleanInvite) {
    const localMatch = existingUsers.find(
      (u) =>
        u.mobile !== mobile &&
        (u.inviteCode.toUpperCase() === cleanInvite ||
          u.uid === cleanInvite ||
          u.mobile === cleanInvite)
    );
    if (localMatch) {
      matchedReferrerMobile = localMatch.mobile;
    } else {
      try {
        if (/^\d{10}$/.test(cleanInvite) && cleanInvite !== mobile) {
          const refSnap = await withTimeout(getDoc(doc(db, 'users', cleanInvite)), 5000);
          if (refSnap.exists()) matchedReferrerMobile = refSnap.id;
        } else {
          const qCode = query(
            collection(db, 'users'),
            where('inviteCode', '==', cleanInvite),
            limit(1)
          );
          const codeSnap = await withTimeout(getDocs(qCode), 5000);
          if (!codeSnap.empty && codeSnap.docs[0].id !== mobile) {
            matchedReferrerMobile = codeSnap.docs[0].id;
          } else if (/^\d{6}$/.test(cleanInvite)) {
            const qUid = query(
              collection(db, 'users'),
              where('uid', '==', cleanInvite),
              limit(1)
            );
            const uidSnap = await withTimeout(getDocs(qUid), 5000);
            if (!uidSnap.empty && uidSnap.docs[0].id !== mobile) {
              matchedReferrerMobile = uidSnap.docs[0].id;
            }
          }
        }
      } catch {
        // Non-fatal: still allow registration even if referrer lookup isn't readable
      }
    }
  }

  const now = getServerNowMs();
  const uid = generateUniqueUidFromList(existingUsers);
  const safeBonus = duplicateDeviceRestricted
    ? 0
    : roundCurrency(Number.isFinite(welcomeBonus) ? Math.max(0, welcomeBonus) : 0);
  const assignedRole: 'admin' | 'user' = isConfiguredAdminMobile(mobile) ? 'admin' : 'user';

  const hashedPassword = await hashPasswordSHA256(password);
  const userRef = doc(db, 'users', mobile);
  const referrerRef = matchedReferrerMobile
    ? doc(db, 'users', matchedReferrerMobile)
    : null;

  const buildNewUserDoc = (
    validReferrer: UserAccount | null
  ): UserAccount & {
    blocked: boolean;
    authEmail?: string;
    authUid?: string;
  } => ({
    id: mobile,
    uid,
    mobile,
    password: hashedPassword,
    nickname: assignedRole === 'admin' ? 'Admin Master' : `Player_${uid.slice(-4)}`,
    inviteCode: `WG${uid}`,
    deviceId: resolvedDeviceId,
    ...(duplicateDeviceRestricted ? { referralCommissionDisabled: true } : {}),
    ...(authRes.uid
      ? { authEmail: mobileToAuthEmail(mobile), authUid: authRes.uid }
      : {}),
    ...(validReferrer
      ? {
          referredBy: validReferrer.mobile,
          referredByCode: validReferrer.inviteCode,
        }
      : cleanInvite
      ? { referredByCode: cleanInvite }
      : {}),
    role: assignedRole,
    status: 'active',
    blocked: false,
    balance: safeBonus,
    createdAt: now,
    claimedMissions: {},
    activity: {
      checkInStreak: 0,
      lastCheckInDate: null,
      claimedMissions: {},
      commissionBalance: 0,
      totalCommissionEarned: 0,
      commissionHistory: [],
    },
  });

  try {
    const newUser = await withTimeout(
      runTransaction(db, async (tx) => {
        // All reads MUST execute before writes in a Firestore transaction
        const existing = await tx.get(userRef);
        if (existing.exists()) {
          throw new Error('MOBILE_EXISTS');
        }
        const referrerSnap = referrerRef ? await tx.get(referrerRef) : null;
        const validReferrer =
          referrerSnap && referrerSnap.exists()
            ? normalizeUserDoc(
                referrerSnap.id,
                referrerSnap.data() as Record<string, unknown>
              )
            : null;

        const userObj = buildNewUserDoc(validReferrer);
        tx.set(userRef, userObj);

        if (safeBonus > 0) {
          const txId = `tx-welcome-${mobile}-${now}`;
          const txDoc: FirestoreTransactionDoc = {
            id: txId,
            userId: mobile,
            type: 'bonus',
            amount: safeBonus,
            balanceAfter: safeBonus,
            title: 'Welcome Registration Bonus',
            subtitle: `UID ${uid}`,
            timestamp: now,
          };
          tx.set(doc(db, 'transactions', txId), txDoc);
        }

        // Instant signup referral commission credited only when device is NOT flagged as duplicate
        if (
          !duplicateDeviceRestricted &&
          validReferrer &&
          referrerRef &&
          validReferrer.status !== 'blocked'
        ) {
          const entry: CommissionEntry = {
            id: `comm-signup-${uid}-${now}`,
            fromUid: uid,
            source: 'signup',
            baseAmount: safeBonus,
            commission: REFERRAL_SIGNUP_BONUS,
            timestamp: now,
          };
          const prevCommBal = validReferrer.activity.commissionBalance ?? 0;
          const prevTotalComm = validReferrer.activity.totalCommissionEarned ?? 0;
          const prevHistory = validReferrer.activity.commissionHistory ?? [];

          tx.update(referrerRef, {
            activity: {
              ...validReferrer.activity,
              commissionBalance: roundCurrency(prevCommBal + REFERRAL_SIGNUP_BONUS),
              totalCommissionEarned: roundCurrency(
                prevTotalComm + REFERRAL_SIGNUP_BONUS
              ),
              commissionHistory: [entry, ...prevHistory].slice(0, 30),
            },
          });
        }

        return userObj;
      }),
      12000
    );

    return {
      user: { ...newUser, password: '' },
      duplicateDeviceRestricted,
    };
  } catch (error) {
    if (error instanceof Error && error.message === 'MOBILE_EXISTS') {
      return {
        error: 'This mobile number is already registered. Please log in.',
      };
    }

    // Fallback: if transaction failed due to secondary write restrictions, create `users/{mobile}` directly
    try {
      const existingSnap = await withTimeout(getDoc(userRef), 6000);
      if (existingSnap.exists()) {
        return {
          error: 'This mobile number is already registered. Please log in.',
        };
      }
      const fallbackUser = buildNewUserDoc(null);
      await withTimeout(setDoc(userRef, fallbackUser), 8000);
      return {
        user: { ...fallbackUser, password: '' },
        duplicateDeviceRestricted,
      };
    } catch (fallbackErr) {
      reportFirestoreError(fallbackErr, OperationType.CREATE, `users/${mobile}`);
      return {
        error: formatFriendlyFirebaseError(
          fallbackErr,
          'Registration failed. Please check your internet connection and try again.'
        ),
      };
    }
  }
}

export async function placeBetInFirestore(params: {
  mobile: string;
  mode: GameModeId;
  period: string;
  selection: BetSelection;
  unitAmount: number;
  quantity: number;
  multiplier: number;
}): Promise<{ bet?: UserBet; error?: string }> {
  const { mobile, mode, period, selection, unitAmount, quantity, multiplier } = params;

  // Strict anti-cheat numeric validation
  if (
    !Number.isFinite(unitAmount) ||
    !Number.isFinite(quantity) ||
    !Number.isFinite(multiplier) ||
    unitAmount <= 0 ||
    quantity < 1 ||
    multiplier < 1 ||
    !Number.isInteger(quantity) ||
    !Number.isInteger(multiplier)
  ) {
    return { error: 'Invalid bet parameters.' };
  }

  const totalAmount = roundCurrency(unitAmount * quantity * multiplier);
  if (!Number.isFinite(totalAmount) || totalAmount < 1) {
    return { error: 'Minimum bet amount is ₹1.' };
  }

  // Enforce strict 5-second cutoff & clock-drift safety using server-synced IST clock
  let serverNow = getServerNowMs();
  let livePeriodInfo = getPeriodInfoForTime(mode, serverNow);
  if (livePeriodInfo.periodEndMs - serverNow <= 7000) {
    // Borderline near cutoff: quickly recalibrate clock drift against server Date header
    try {
      await withTimeout(syncServerTimeFromHttpHeader(), 1200);
    } catch {
      // Keep existing calibrated offset if header check times out
    }
    serverNow = getServerNowMs();
    livePeriodInfo = getPeriodInfoForTime(mode, serverNow);
  }
  if (
    livePeriodInfo.timeLeft <= 5 ||
    livePeriodInfo.periodEndMs - serverNow <= 5000 ||
    livePeriodInfo.period !== period
  ) {
    return {
      error: 'Betting Closed — Calculating Result. Please wait for the next period.',
    };
  }

  const fee = roundCurrency(totalAmount * PLATFORM_FEE_RATE);
  const contractAmount = roundCurrency(totalAmount - fee);
  const now = serverNow;
  const orderNumber = `WG${now}${Math.floor(100 + Math.random() * 900)}`;
  const betId = `bet-${now}-${Math.random().toString(36).slice(2, 7)}`;

  try {
    const userRef = doc(db, 'users', mobile);
    const betRef = doc(db, 'bets', betId);
    const txId = `tx-bet-${mobile}-${now}-${Math.random().toString(36).slice(2, 5)}`;
    const txRef = doc(db, 'transactions', txId);

    const createdBet = await withTimeout(
      runTransaction(db, async (tx) => {
        // Re-verify strict 5-second cutoff inside the transaction to block in-flight late bets
        const txNow = getServerNowMs();
        const txPeriodInfo = getPeriodInfoForTime(mode, txNow);
        if (
          txPeriodInfo.period !== period ||
          txPeriodInfo.timeLeft <= 5 ||
          txPeriodInfo.periodEndMs - txNow <= 5000
        ) {
          throw new Error('BETTING_CLOSED');
        }

        const userSnap = await tx.get(userRef);
        if (!userSnap.exists()) throw new Error('USER_NOT_FOUND');
        const user = normalizeUserDoc(userSnap.id, userSnap.data() as Record<string, unknown>);
        if (user.status === 'blocked') throw new Error('USER_BLOCKED');
        if (!Number.isFinite(user.balance) || totalAmount > user.balance) {
          throw new Error('INSUFFICIENT_BALANCE');
        }

      // Check referrer before performing writes (all tx.get before tx.update/set).
      // Skip referral commission payout if this user's device was flagged as duplicate (>2 existing accounts).
      const referrerMobile =
        !user.referralCommissionDisabled &&
        user.referredBy &&
        /^\d{10}$/.test(user.referredBy) &&
        user.referredBy !== mobile
          ? user.referredBy
          : null;
      const referrerRef = referrerMobile ? doc(db, 'users', referrerMobile) : null;
      const referrerSnap = referrerRef ? await tx.get(referrerRef) : null;

      const nextBalance = roundCurrency(Math.max(0, user.balance - totalAmount));
      const newBet: UserBet = {
        id: betId,
        userId: mobile,
        orderNumber,
        period,
        mode,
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
        createdAt: txNow,
      };

      const txDoc: FirestoreTransactionDoc = {
        id: txId,
        userId: mobile,
        type: 'bet',
        amount: -totalAmount,
        balanceAfter: nextBalance,
        title: `Bet on ${selection.label}`,
        subtitle: `${MODE_MAP[mode].label} · ${period}`,
        timestamp: txNow,
      };

      tx.update(userRef, { balance: nextBalance });
      tx.set(betRef, newBet);
      tx.set(txRef, txDoc);

      // Credit 5% subordinate bet commission directly to referrer's promotion wallet
      if (referrerRef && referrerSnap && referrerSnap.exists()) {
        const refUser = normalizeUserDoc(
          referrerSnap.id,
          referrerSnap.data() as Record<string, unknown>
        );
        const commAmt = roundCurrency(totalAmount * REFERRAL_COMMISSION_RATE);
        if (refUser.status !== 'blocked' && commAmt >= 0.01) {
          const entry: CommissionEntry = {
            id: `comm-bet-${betId}`,
            fromUid: user.uid,
            source: 'bet',
            baseAmount: totalAmount,
            commission: commAmt,
            timestamp: txNow,
          };
          tx.update(referrerRef, {
            activity: {
              ...refUser.activity,
              commissionBalance: roundCurrency(
                (refUser.activity.commissionBalance ?? 0) + commAmt
              ),
              totalCommissionEarned: roundCurrency(
                (refUser.activity.totalCommissionEarned ?? 0) + commAmt
              ),
              commissionHistory: [
                entry,
                ...(refUser.activity.commissionHistory ?? []),
              ].slice(0, 30),
            },
          });
        }
      }

      return newBet;
    }),
      12000
    );

    return { bet: createdBet };
  } catch (error) {
    if (error instanceof Error) {
      if (error.message === 'BETTING_CLOSED') {
        return {
          error: 'Betting Closed — Calculating Result. Please wait for the next period.',
        };
      }
      if (error.message === 'USER_BLOCKED') {
        return { error: 'Your account is blocked and cannot place bets.' };
      }
      if (error.message === 'INSUFFICIENT_BALANCE') {
        return { error: 'Insufficient wallet balance.' };
      }
    }
    reportFirestoreError(error, OperationType.WRITE, `bets/${betId}`);
    return {
      error: formatFriendlyFirebaseError(
        error,
        'Failed to place bet. Please check your connection and try again.'
      ),
    };
  }
}

/**
 * Reads the official Admin preset strictly in priority order:
 * 1) `admin_presets/{periodId}`
 * 2) `settings/global.adminPeriodPresets.{mode}.{periodId}` fallback
 */
async function readAdminPresetDoc(
  periodId: string,
  mode?: GameModeId
): Promise<number | null> {
  try {
    const snap = await withTimeout(getDoc(doc(db, 'admin_presets', periodId)), 5000);
    if (snap.exists()) {
      const data = snap.data() as { number?: unknown };
      if (
        typeof data.number === 'number' &&
        Number.isInteger(data.number) &&
        data.number >= 0 &&
        data.number <= 9
      ) {
        return data.number;
      }
    }
  } catch {
    // Fall through to settings fallback
  }

  if (mode) {
    try {
      const settingsSnap = await withTimeout(getDoc(doc(db, 'settings', 'global')), 4000);
      if (settingsSnap.exists()) {
        const raw = (
          settingsSnap.data() as {
            adminPeriodPresets?: Record<string, Record<string, unknown>>;
          }
        ).adminPeriodPresets?.[mode]?.[periodId];
        if (typeof raw === 'number' && Number.isInteger(raw) && raw >= 0 && raw <= 9) {
          return raw;
        }
      }
    } catch {
      // Ignore fallback read error
    }
  }

  return null;
}

function normalizeStoredRound(
  mode: GameModeId,
  period: string,
  raw: Partial<RoundResult>,
  fallbackTs: number
): RoundResult | null {
  if (
    typeof raw.number !== 'number' ||
    !Number.isInteger(raw.number) ||
    raw.number < 0 ||
    raw.number > 9
  ) {
    return null;
  }
  return {
    period,
    mode,
    number: raw.number,
    colors: getColorsForNumber(raw.number),
    size: getSizeForNumber(raw.number),
    timestamp: typeof raw.timestamp === 'number' ? raw.timestamp : fallbackTs,
  };
}

/**
 * Multi-device atomic round rollover with STRICT SINGLE-WRITE LOCK:
 * 1. Always checks existing `rounds/{finishedPeriod}` FIRST — once written, it can NEVER
 *    be overwritten or altered (`tx.set(roundRef, ...)` is strictly create-only).
 * 2. If `rounds/{finishedPeriod}` does not exist yet, checks Admin preset strictly in order:
 *    a) `admin_presets/{finishedPeriod}`
 *    b) `gameState/{mode}.periodPresets[finishedPeriod]`
 *    c) `gameState/{mode}.forcedNextNumber`
 *    d) Deterministic seeded hash ONLY when Admin did NOT set a target number.
 * 3. Atomically creates `rounds/{finishedPeriod}` AND updates `gameState/{mode}` in the
 *    same Firestore transaction (consuming ONLY the finished period's preset while keeping
 *    any future period presets intact). Falls back cleanly to `gameState/{mode}`-only
 *    atomic transaction if `rounds` rules are not yet enabled in Firebase Console.
 * 4. Transactionally settles all pending bets for `finishedPeriod` strictly against that
 *    exact confirmed `roundResult`.
 */
export async function rollRoundAndSettleInFirestore(params: {
  mode: GameModeId;
  finishedPeriod: string;
  nextPeriod: string;
  nowMs: number;
  currentUserMobile: string | null;
}): Promise<{
  roundResult: RoundResult;
  currentUserSummary: {
    totalBet: number;
    totalPayout: number;
    betsCount: number;
  } | null;
  winnerAnnouncements: string[];
}> {
  const { mode, finishedPeriod, nextPeriod, nowMs, currentUserMobile } = params;
  const modeRef = doc(db, 'gameState', mode);
  const roundRef = doc(db, 'rounds', finishedPeriod);
  const presetRef = doc(db, 'admin_presets', finishedPeriod);

  // Step 1a: Pre-read Admin preset (including `settings/global` fallback) before transaction
  const preReadAdminPreset = await readAdminPresetDoc(finishedPeriod, mode);

  const extractValidPresetNumber = (raw: unknown): number | null => {
    if (!raw || typeof raw !== 'object') return null;
    const n = (raw as { number?: unknown }).number;
    return typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= 9 ? n : null;
  };

  // Helper to compute next `gameState/{mode}` payload given current doc data + resolved round
  const buildNextModePayload = (
    data: Partial<GameStateDoc>,
    resolved: RoundResult,
    consumedForcedFallback: boolean
  ) => {
    const existingHistory = Array.isArray(data.history) ? data.history : [];
    const continuousHistory = buildContinuousHistory(
      mode,
      nowMs,
      [resolved, ...existingHistory],
      60
    );
    const cleanedPresets = sanitizePeriodPresets(data.periodPresets, nextPeriod);
    delete cleanedPresets[finishedPeriod];

    // If Next Period already has an explicit preset, mirror it to forcedNextNumber;
    // otherwise clear forcedNextNumber if it was consumed for finishedPeriod
    const nextPeriodPreset =
      typeof cleanedPresets[nextPeriod] === 'number' ? cleanedPresets[nextPeriod] : null;
    const nextForced =
      nextPeriodPreset !== null
        ? nextPeriodPreset
        : consumedForcedFallback
        ? null
        : typeof data.forcedNextNumber === 'number' &&
          data.forcedNextNumber >= 0 &&
          data.forcedNextNumber <= 9
        ? data.forcedNextNumber
        : null;

    return {
      payload: {
        mode,
        periodId: nextPeriod,
        forcedNextNumber: nextForced,
        periodPresets: cleanedPresets,
        history: continuousHistory,
        updatedAt: nowMs,
      },
      history: continuousHistory,
    };
  };

  // Step 1b: Single atomic transaction reading `rounds/{finishedPeriod}`, `admin_presets/{finishedPeriod}`,
  // AND `gameState/{mode}` together so all connected devices agree 100% with zero conflicting numbers.
  let roundResult: RoundResult;
  let canonicalHistorySnapshot: RoundResult[] = [];

  try {
    const txOutcome = await withTimeout(
      runTransaction(db, async (tx) => {
        // ALL reads strictly before any writes
        const roundSnap = await tx.get(roundRef);
        const presetSnap = await tx.get(presetRef);
        const modeSnap = await tx.get(modeRef);
        const modeData = modeSnap.exists() ? (modeSnap.data() as Partial<GameStateDoc>) : {};
        const existingHistory = Array.isArray(modeData.history) ? modeData.history : [];

        // Case 1: Official immutable `rounds/{finishedPeriod}` already exists -> NEVER overwrite!
        if (roundSnap.exists()) {
          const locked = normalizeStoredRound(
            mode,
            finishedPeriod,
            roundSnap.data() as Partial<RoundResult>,
            nowMs
          );
          if (locked) {
            const { payload, history } = buildNextModePayload(modeData, locked, false);
            if (
              modeData.periodId !== nextPeriod ||
              !existingHistory.some((r) => r.period === finishedPeriod && r.number === locked.number)
            ) {
              tx.set(modeRef, payload);
            }
            return { resolved: locked, history };
          }
        }

        // Case 2: Check if `gameState/{mode}.history` already recorded this period
        const existingInHistory = existingHistory.find((r) => r.period === finishedPeriod);
        const normalizedFromHistory = existingInHistory
          ? normalizeStoredRound(mode, finishedPeriod, existingInHistory, nowMs)
          : null;
        if (normalizedFromHistory) {
          if (!roundSnap.exists()) {
            tx.set(roundRef, normalizedFromHistory);
          }
          const { payload, history } = buildNextModePayload(modeData, normalizedFromHistory, false);
          if (modeData.periodId !== nextPeriod) {
            tx.set(modeRef, payload);
          }
          return { resolved: normalizedFromHistory, history };
        }

        // Case 3: Fresh settlement -> ALWAYS check `admin_presets/{finishedPeriod}` FIRST inside tx!
        const txPresetNumber = presetSnap.exists()
          ? extractValidPresetNumber(presetSnap.data())
          : null;
        const effectiveDedicatedPreset =
          txPresetNumber !== null ? txPresetNumber : preReadAdminPreset;

        const mapPresets = sanitizePeriodPresets(modeData.periodPresets);
        const presetFromMap =
          typeof mapPresets[finishedPeriod] === 'number' ? mapPresets[finishedPeriod] : null;
        const legacyForced =
          typeof modeData.forcedNextNumber === 'number' &&
          Number.isInteger(modeData.forcedNextNumber) &&
          modeData.forcedNextNumber >= 0 &&
          modeData.forcedNextNumber <= 9
            ? modeData.forcedNextNumber
            : null;

        const adminChosenNumber =
          effectiveDedicatedPreset !== null
            ? effectiveDedicatedPreset
            : presetFromMap !== null
            ? presetFromMap
            : legacyForced;

        const consumedForcedFallback =
          effectiveDedicatedPreset === null && presetFromMap === null && legacyForced !== null;

        // Uses exact Admin locked number if present, else deterministic hash of Period ID (never random)
        const generated = generateRoundResult(mode, finishedPeriod, nowMs, adminChosenNumber);

        // STRICT CREATE-ONLY write on `rounds/{finishedPeriod}` (never updates an existing doc!)
        tx.set(roundRef, {
          ...generated,
          source: adminChosenNumber !== null ? 'admin' : 'deterministic',
        });

        const { payload, history } = buildNextModePayload(
          modeData,
          generated,
          consumedForcedFallback || presetFromMap !== null || effectiveDedicatedPreset !== null
        );
        tx.set(modeRef, payload);

        return { resolved: generated, history };
      }),
      12000
    );

    roundResult = txOutcome.resolved;
    canonicalHistorySnapshot = txOutcome.history;
  } catch (combinedErr) {
    // Recovery Path A: Dedicated atomic `rounds/{finishedPeriod}`-only transaction (avoids `gameState` contention)
    let roundsOnlyResolved: RoundResult | null = null;
    try {
      roundsOnlyResolved = await withTimeout(
        runTransaction(db, async (tx) => {
          const roundSnap = await tx.get(roundRef);
          if (roundSnap.exists()) {
            const existing = normalizeStoredRound(
              mode,
              finishedPeriod,
              roundSnap.data() as Partial<RoundResult>,
              nowMs
            );
            if (existing) return existing;
          }
          let txPreset: number | null = preReadAdminPreset;
          try {
            const presetSnap = await tx.get(presetRef);
            const fromDoc = presetSnap.exists()
              ? extractValidPresetNumber(presetSnap.data())
              : null;
            if (fromDoc !== null) txPreset = fromDoc;
          } catch {
            // Use preReadAdminPreset if admin_presets read is restricted
          }
          const generated = generateRoundResult(mode, finishedPeriod, nowMs, txPreset);
          tx.set(roundRef, {
            ...generated,
            source: txPreset !== null ? 'admin' : 'deterministic',
          });
          return generated;
        }),
        10000
      );
    } catch {
      roundsOnlyResolved = null;
    }

    if (roundsOnlyResolved) {
      roundResult = roundsOnlyResolved;
      canonicalHistorySnapshot = [roundsOnlyResolved];
      // Best-effort mirror into `gameState/{mode}` so history list stays synchronized
      try {
        await withTimeout(
          runTransaction(db, async (tx) => {
            const modeSnap = await tx.get(modeRef);
            const modeData = modeSnap.exists() ? (modeSnap.data() as Partial<GameStateDoc>) : {};
            const { payload, history } = buildNextModePayload(
              modeData,
              roundsOnlyResolved!,
              preReadAdminPreset !== null
            );
            tx.set(modeRef, payload);
            canonicalHistorySnapshot = history;
          }),
          8000
        );
      } catch {
        // `rounds/{finishedPeriod}` is already canonically locked
      }
    } else {
      // Recovery Path B: Fallback to atomic write-once transaction on `gameState/{mode}`
      // ONLY if `rounds` collection is not yet permitted in Firebase Console rules
      try {
        const fallbackOutcome = await withTimeout(
          runTransaction(db, async (tx) => {
            const modeSnap = await tx.get(modeRef);
            const modeData = modeSnap.exists() ? (modeSnap.data() as Partial<GameStateDoc>) : {};
            const existingHistory = Array.isArray(modeData.history) ? modeData.history : [];

            const existingInHistory = existingHistory.find((r) => r.period === finishedPeriod);
            const normalizedFromHistory = existingInHistory
              ? normalizeStoredRound(mode, finishedPeriod, existingInHistory, nowMs)
              : null;
            if (normalizedFromHistory) {
              const { payload, history } = buildNextModePayload(modeData, normalizedFromHistory, false);
              if (modeData.periodId !== nextPeriod) {
                tx.set(modeRef, payload);
              }
              return { resolved: normalizedFromHistory, history };
            }

            const mapPresets = sanitizePeriodPresets(modeData.periodPresets);
            const presetFromMap =
              typeof mapPresets[finishedPeriod] === 'number' ? mapPresets[finishedPeriod] : null;
            const legacyForced =
              typeof modeData.forcedNextNumber === 'number' &&
              Number.isInteger(modeData.forcedNextNumber) &&
              modeData.forcedNextNumber >= 0 &&
              modeData.forcedNextNumber <= 9
                ? modeData.forcedNextNumber
                : null;

            const adminChosenNumber =
              preReadAdminPreset !== null
                ? preReadAdminPreset
                : presetFromMap !== null
                ? presetFromMap
                : legacyForced;

            const generated = generateRoundResult(mode, finishedPeriod, nowMs, adminChosenNumber);
            const { payload, history } = buildNextModePayload(
              modeData,
              generated,
              adminChosenNumber !== null
            );
            tx.set(modeRef, payload);
            return { resolved: generated, history };
          }),
          10000
        );

        roundResult = fallbackOutcome.resolved;
        canonicalHistorySnapshot = fallbackOutcome.history;
      } catch (fallbackErr) {
        reportFirestoreError(fallbackErr ?? combinedErr, OperationType.WRITE, `gameState/${mode}`);
        throw fallbackErr;
      }
    }
  }

  // Step 2: Query pending bets for this mode and settle each atomically against exact confirmed result
  let myTotalBet = 0;
  let myTotalPayout = 0;
  let myCount = 0;
  const winnerAnnouncements: string[] = [];
  const historyLookup = new Map<string, RoundResult>(
    canonicalHistorySnapshot.map((r) => [r.period, r])
  );
  historyLookup.set(roundResult.period, roundResult);

  try {
    const pendingQ = query(
      collection(db, 'bets'),
      where('mode', '==', mode),
      where('status', '==', 'pending'),
      limit(100)
    );
    const pendingSnap = await getDocs(pendingQ);

    const eligible = pendingSnap.docs
      .map((d) => d.data() as UserBet & { gameType?: string })
      .filter(
        (b) =>
          b &&
          (b.mode as string) !== 'dragon_tiger' &&
          b.gameType !== 'dragon_tiger' &&
          !b.id?.startsWith('dt-') &&
          Boolean(b.selection) &&
          typeof b.selection.category === 'string' &&
          b.period <= finishedPeriod
      );

    for (const candidate of eligible) {
      try {
        const betRoundResult =
          historyLookup.get(candidate.period) ??
          generateRoundResult(mode, candidate.period, nowMs);
        const settledOutcome = await settleSingleBetAtomically({
          betId: candidate.id,
          mode,
          roundResult: betRoundResult,
          nowMs,
        });

        if (settledOutcome) {
          if (
            settledOutcome.freshlySettled &&
            settledOutcome.settled.payout > 0
          ) {
            winnerAnnouncements.push(
              `${settledOutcome.nickname} won ₹${settledOutcome.settled.payout.toFixed(
                2
              )} in ${MODE_MAP[mode].label}`
            );
          }
          if (
            currentUserMobile &&
            settledOutcome.settled.userId === currentUserMobile &&
            settledOutcome.settled.period === finishedPeriod
          ) {
            myTotalBet = roundCurrency(
              myTotalBet + settledOutcome.settled.totalAmount
            );
            myTotalPayout = roundCurrency(
              myTotalPayout + settledOutcome.settled.payout
            );
            myCount += 1;
          }
        }
      } catch (err) {
        reportFirestoreError(err, OperationType.UPDATE, `bets/${candidate.id}`);
      }
    }

    // Fallback for multi-device sync: if another phone already settled this user's bet
    // for finishedPeriod milliseconds earlier, still fetch its settled outcome for local ResultModal & sound
    if (currentUserMobile && myCount === 0) {
      const mySettledQ = query(
        collection(db, 'bets'),
        where('userId', '==', currentUserMobile),
        where('mode', '==', mode),
        where('period', '==', finishedPeriod),
        limit(50)
      );
      const mySettledSnap = await getDocs(mySettledQ);
      for (const d of mySettledSnap.docs) {
        const b = d.data() as UserBet;
        if (b.status !== 'pending') {
          myTotalBet = roundCurrency(myTotalBet + b.totalAmount);
          myTotalPayout = roundCurrency(myTotalPayout + b.payout);
          myCount += 1;
        }
      }
    }
  } catch (err) {
    reportFirestoreError(err, OperationType.LIST, 'bets');
  }

  return {
    roundResult,
    currentUserSummary:
      myCount > 0
        ? { totalBet: myTotalBet, totalPayout: myTotalPayout, betsCount: myCount }
        : null,
    winnerAnnouncements,
  };
}

/**
 * Atomic single-payout bet settlement transaction:
 * - Reads `bets/{betId}`, `users/{mobile}`, and deterministic `transactions/tx-win-{betId}`
 *   strictly BEFORE any writes.
 * - Verifies `betDoc.data().status === 'pending'` and `!winTxSnap.exists()` before crediting
 *   winnings, guaranteeing a bet can NEVER be paid out twice across multiple tabs or refreshes.
 */
async function settleSingleBetAtomically(params: {
  betId: string;
  mode: GameModeId;
  roundResult: RoundResult;
  nowMs: number;
}): Promise<{ settled: UserBet; freshlySettled: boolean; nickname: string } | null> {
  const { betId, mode, roundResult, nowMs } = params;
  return withTimeout(
    runTransaction(db, async (tx) => {
      // 1. ALL FIRESTORE READS STRICTLY BEFORE ANY WRITES
      const betRef = doc(db, 'bets', betId);
      const betSnap = await tx.get(betRef);
      if (!betSnap.exists()) return null;
      const liveBet = betSnap.data() as UserBet & { gameType?: string };

      // Strict guard: never evaluate Dragon Tiger or malformed bets as WinGo bets
      if (
        (liveBet.mode as string) === 'dragon_tiger' ||
        liveBet.gameType === 'dragon_tiger' ||
        betId.startsWith('dt-') ||
        !liveBet.selection ||
        typeof liveBet.selection.category !== 'string'
      ) {
        return null;
      }

      // Strict atomic single-payout guard: abort immediately if not pending
      if (liveBet.status !== 'pending') {
        return { settled: liveBet, freshlySettled: false, nickname: '' };
      }

      const settled = evaluateBet(liveBet, roundResult);
      const userRef = doc(db, 'users', liveBet.userId);
      const winTxId = `tx-win-${liveBet.id}`;
      const winTxRef = doc(db, 'transactions', winTxId);

      const userSnap = settled.payout > 0 ? await tx.get(userRef) : null;
      const winTxSnap = settled.payout > 0 ? await tx.get(winTxRef) : null;

      // 2. ALL ATOMIC WRITES TOGETHER (bet status + user balance + payout ledger)
      tx.update(betRef, {
        status: settled.status,
        payout: settled.payout,
        netProfit: settled.netProfit,
        resultNumber: settled.resultNumber,
        resultColors: settled.resultColors,
        resultSize: settled.resultSize,
        settledAt: nowMs,
      });

      let nickname = `Player_${liveBet.userId.slice(-4)}`;
      if (
        settled.payout > 0 &&
        userSnap &&
        userSnap.exists() &&
        (!winTxSnap || !winTxSnap.exists())
      ) {
        const u = normalizeUserDoc(
          userSnap.id,
          userSnap.data() as Record<string, unknown>
        );
        nickname = u.nickname;
        const nextBal = roundCurrency(u.balance + settled.payout);
        tx.update(userRef, { balance: nextBal });

        const winTx: FirestoreTransactionDoc = {
          id: winTxId,
          userId: liveBet.userId,
          type: 'win',
          amount: settled.payout,
          balanceAfter: nextBal,
          title: `WinGo ${MODE_MAP[mode].shortLabel} Payout`,
          subtitle: `Period ${liveBet.period} · Result ${roundResult.number}`,
          timestamp: nowMs,
        };
        tx.set(winTxRef, winTx);
      }

      return { settled, freshlySettled: true, nickname };
    }),
    12000
  );
}

export interface OverdueSettlementSummary {
  settledCount: number;
  winsCount: number;
  totalPayout: number;
}

/**
 * Ensures a configured Admin mobile number (`9571157445`) automatically has `role: 'admin'`,
 * `status: 'active'`, and `blocked: false` synced on its Firestore profile document.
 */
export async function ensureConfiguredAdminRoleInFirestore(
  mobile: string
): Promise<boolean> {
  const cleanMobile = mobile.replace(/\D/g, '').slice(-10);
  if (!isConfiguredAdminMobile(cleanMobile)) return false;
  try {
    const userRef = doc(db, 'users', cleanMobile);
    const snap = await withTimeout(getDoc(userRef), 6000);
    if (!snap.exists()) {
      const now = getServerNowMs();
      await withTimeout(
        setDoc(
          userRef,
          buildDefaultAdminAccount(cleanMobile, DEFAULT_ADMIN_PASSWORD_HASH, now),
          { merge: true }
        ),
        8000
      );
      return true;
    }
    const rawData = snap.data() as Record<string, unknown>;
    const u = normalizeUserDoc(snap.id, rawData);
    const missingCreatedAt = typeof rawData.createdAt !== 'number';
    if (
      u.role !== 'admin' ||
      u.status !== 'active' ||
      rawData.blocked === true ||
      missingCreatedAt
    ) {
      await withTimeout(
        updateDoc(userRef, {
          role: 'admin',
          status: 'active',
          blocked: false,
          ...(missingCreatedAt ? { createdAt: getServerNowMs() } : {}),
        }),
        8000
      );
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Verifies directly against Firestore `users/{adminMobile}` that the user
 * currently holds an active `role === 'admin'` account. If the user is a
 * configured Admin mobile (`9571157445`), automatically ensures
 * `{ role: 'admin', status: 'active', blocked: false }` in Firestore first.
 */
export async function verifyAdminRoleInFirestore(
  adminMobile: string
): Promise<boolean> {
  const cleanMobile = adminMobile.replace(/\D/g, '').slice(-10);
  if (!cleanMobile || !/^\d{10}$/.test(cleanMobile)) return false;
  if (!isConfiguredAdminMobile(cleanMobile)) {
    return false;
  }
  await ensureConfiguredAdminRoleInFirestore(cleanMobile);
  return true;
}

/**
 * Recovers and atomically settles any overdue `pending` bets for a player who logged out,
 * refreshed, closed the app, or lost internet before 00:00:
 * - Resolves the official result strictly in order:
 *   1) Immutable `rounds/{period}` document
 *   2) `gameState/{mode}.history`
 *   3) Admin preset (`admin_presets/{period}` or `gameState/{mode}.periodPresets[period]`)
 *   4) Deterministic seeded result
 * - Persists `rounds/{period}` create-only atomically if missing so all devices agree.
 * - Uses `settleSingleBetAtomically` so each bet can only ever be paid out once.
 */
export async function settleOverduePendingBetsInFirestore(
  mobile: string,
  nowMs: number = getServerNowMs()
): Promise<OverdueSettlementSummary> {
  const empty: OverdueSettlementSummary = {
    settledCount: 0,
    winsCount: 0,
    totalPayout: 0,
  };
  if (!mobile || !/^\d{10}$/.test(mobile)) return empty;
  try {
    const q = query(
      collection(db, 'bets'),
      where('userId', '==', mobile),
      where('status', '==', 'pending'),
      limit(40)
    );
    const snap = await withTimeout(getDocs(q), 8000);
    if (snap.empty) return empty;

    let settledCount = 0;
    let winsCount = 0;
    let totalPayout = 0;
    const roundCache = new Map<string, RoundResult>();
    const modeStateCache = new Map<GameModeId, Partial<GameStateDoc> | null>();
    const settledDtPeriods = new Set<string>();
    const currentDtPeriod = getDragonTigerPeriodInfo(nowMs).period;

    const getModeStateCached = async (
      mode: GameModeId
    ): Promise<Partial<GameStateDoc> | null> => {
      if (modeStateCache.has(mode)) return modeStateCache.get(mode) ?? null;
      try {
        const mSnap = await withTimeout(getDoc(doc(db, 'gameState', mode)), 6000);
        const val = mSnap.exists() ? (mSnap.data() as Partial<GameStateDoc>) : null;
        modeStateCache.set(mode, val);
        return val;
      } catch {
        modeStateCache.set(mode, null);
        return null;
      }
    };

    for (const d of snap.docs) {
      const raw = d.data() as Partial<UserBet> & { gameType?: string };
      const isDragonTiger =
        (raw.mode as string) === 'dragon_tiger' ||
        raw.gameType === 'dragon_tiger' ||
        d.id.startsWith('dt-') ||
        !raw.selection;

      if (isDragonTiger) {
        const dtPeriod = typeof raw.period === 'string' ? raw.period : '';
        if (dtPeriod && dtPeriod < currentDtPeriod && !settledDtPeriods.has(dtPeriod)) {
          settledDtPeriods.add(dtPeriod);
          const dtRes = await settleDragonTigerRoundInFirestore({
            period: dtPeriod,
            userMobile: mobile,
          });
          if (dtRes.ok && dtRes.settledCount > 0) {
            settledCount += dtRes.settledCount;
            if (dtRes.totalPayout > 0) {
              winsCount += 1;
              totalPayout = roundCurrency(totalPayout + dtRes.totalPayout);
            }
          }
        }
        continue;
      }

      const bet = raw as UserBet;
      if (
        (bet.mode !== '30s' &&
          bet.mode !== '1m' &&
          bet.mode !== '3m' &&
          bet.mode !== '5m') ||
        typeof bet.selection?.category !== 'string'
      ) {
        continue;
      }
      const mode: GameModeId = bet.mode;
      const currentPeriod = getPeriodInfoForTime(mode, nowMs).period;
      if (bet.period >= currentPeriod) continue; // Still running

      let resolved = roundCache.get(bet.period) ?? null;
      if (!resolved) {
        // 1. Prefer official immutable `rounds/{period}` doc
        try {
          const rSnap = await withTimeout(getDoc(doc(db, 'rounds', bet.period)), 6000);
          if (rSnap.exists()) {
            resolved = normalizeStoredRound(
              mode,
              bet.period,
              rSnap.data() as Partial<RoundResult>,
              nowMs
            );
          }
        } catch {
          // Ignore if rounds collection not yet enabled
        }

        // 2. Fallback to `gameState/{mode}.history` and check Admin presets
        let adminPreset: number | null = null;
        if (!resolved) {
          const modeState = await getModeStateCached(mode);
          if (modeState && Array.isArray(modeState.history)) {
            const match = modeState.history.find((r) => r.period === bet.period);
            if (match) {
              resolved = normalizeStoredRound(mode, bet.period, match, nowMs);
            }
          }

          if (!resolved) {
            // 3. Check Admin preset strictly before deterministic fallback
            const dedicatedPreset = await readAdminPresetDoc(bet.period, mode);
            if (dedicatedPreset !== null) {
              adminPreset = dedicatedPreset;
            } else if (modeState) {
              const presetsMap = sanitizePeriodPresets(modeState.periodPresets);
              if (typeof presetsMap[bet.period] === 'number') {
                adminPreset = presetsMap[bet.period];
              } else if (
                modeState.periodId === bet.period &&
                typeof modeState.forcedNextNumber === 'number' &&
                Number.isInteger(modeState.forcedNextNumber) &&
                modeState.forcedNextNumber >= 0 &&
                modeState.forcedNextNumber <= 9
              ) {
                adminPreset = modeState.forcedNextNumber;
              }
            }

            const candidate = generateRoundResult(mode, bet.period, nowMs, adminPreset);

            // 4. Atomically persist `rounds/{period}` create-only so all devices stay identical
            try {
              const roundRef = doc(db, 'rounds', bet.period);
              const presetRef = doc(db, 'admin_presets', bet.period);
              resolved = await withTimeout(
                runTransaction(db, async (tx) => {
                  const existingSnap = await tx.get(roundRef);
                  if (existingSnap.exists()) {
                    const existing = normalizeStoredRound(
                      mode,
                      bet.period,
                      existingSnap.data() as Partial<RoundResult>,
                      nowMs
                    );
                    if (existing) return existing;
                  }
                  let txPreset = adminPreset;
                  try {
                    const pSnap = await tx.get(presetRef);
                    const pNum = pSnap.exists()
                      ? (pSnap.data() as { number?: unknown }).number
                      : null;
                    if (
                      typeof pNum === 'number' &&
                      Number.isInteger(pNum) &&
                      pNum >= 0 &&
                      pNum <= 9
                    ) {
                      txPreset = pNum;
                    }
                  } catch {
                    // Use pre-read preset
                  }
                  const finalRound = generateRoundResult(mode, bet.period, nowMs, txPreset);
                  tx.set(roundRef, {
                    ...finalRound,
                    source: txPreset !== null ? 'admin' : 'deterministic',
                  });
                  return finalRound;
                }),
                8000
              );
            } catch {
              resolved = candidate;
            }
          }
        }

        roundCache.set(bet.period, resolved);
      }

      try {
        const res = await settleSingleBetAtomically({
          betId: bet.id,
          mode,
          roundResult: resolved,
          nowMs,
        });
        if (res?.freshlySettled) {
          settledCount += 1;
          if (res.settled.payout > 0) {
            winsCount += 1;
            totalPayout = roundCurrency(totalPayout + res.settled.payout);
          }
        }
      } catch (err) {
        reportFirestoreError(err, OperationType.UPDATE, `bets/${bet.id}`);
      }
    }
    return { settledCount, winsCount, totalPayout };
  } catch (err) {
    reportFirestoreError(err, OperationType.LIST, 'bets');
    return empty;
  }
}

/**
 * Locks or clears a target number (0-9) for an EXACT Period ID (Current or Next Period).
 * - Writes DIRECTLY to `admin_presets/{periodId}` (`period`, `mode`, `number`, `updatedAt`)
 *   using `setDoc` without blocking on a strict `auth.currentUser` or `users/{adminMobile}` check.
 * - Mirrors into `gameState/{mode}` and (if needed) `settings/global.adminPeriodPresets`
 *   so all connected screens and 00:00 rollover immediately see the exact locked number.
 */
export async function setPeriodPresetInFirestore(params: {
  mode: GameModeId;
  periodId: string;
  number: number | null;
  isCurrentPeriod: boolean;
  adminMobile?: string;
}): Promise<{ ok: boolean; error?: string }> {
  const { mode, periodId, number, isCurrentPeriod, adminMobile } = params;
  if (number !== null && (!Number.isInteger(number) || number < 0 || number > 9)) {
    return { ok: false, error: 'Please select a valid number between 0 and 9.' };
  }

  // Non-blocking best-effort auth check: if no auth session exists yet, try anonymous silently
  if (!auth.currentUser) {
    try {
      await ensureFirebaseAuthSession();
    } catch {
      // Proceed with direct Firestore write regardless
    }
  }

  const now = Date.now();
  const serverNow = getServerNowMs();
  const currentInfo = getPeriodInfoForTime(mode, serverNow);
  let adminPresetSaved = false;
  let gameStateSaved = false;
  let settingsFallbackSaved = false;
  let lastError: unknown = null;

  // 1. Direct primary write to `admin_presets/{periodId}` using `setDoc` (or `deleteDoc` on clear)
  try {
    const presetRef = doc(db, 'admin_presets', periodId);
    if (number === null) {
      await withTimeout(deleteDoc(presetRef), 9000);
    } else {
      await withTimeout(
        setDoc(presetRef, {
          period: periodId,
          mode,
          number,
          updatedAt: now,
        }),
        9000
      );
    }
    adminPresetSaved = true;
  } catch (presetErr) {
    lastError = presetErr;
    reportFirestoreError(presetErr, OperationType.WRITE, `admin_presets/${periodId}`);
  }

  // 2. Mirror lock into `gameState/{mode}` so all clients stay live-synced across all modes
  try {
    const modeRef = doc(db, 'gameState', mode);
    let data: Partial<GameStateDoc> = {};
    let modeDocExists = false;
    try {
      const snap = await withTimeout(getDoc(modeRef), 6000);
      if (snap.exists()) {
        modeDocExists = true;
        data = snap.data() as Partial<GameStateDoc>;
      }
    } catch {
      // Proceed with write even if read timed out
    }

    const nextPresets = sanitizePeriodPresets(data.periodPresets, currentInfo.period);
    if (number === null) {
      delete nextPresets[periodId];
    } else {
      nextPresets[periodId] = number;
    }

    const nextForced = isCurrentPeriod
      ? number
      : typeof nextPresets[currentInfo.period] === 'number'
      ? nextPresets[currentInfo.period]
      : typeof data.forcedNextNumber === 'number' &&
        data.forcedNextNumber >= 0 &&
        data.forcedNextNumber <= 9
      ? data.forcedNextNumber
      : null;

    if (modeDocExists) {
      // Use updateDoc so `periodPresets` replaces the entire map and genuinely removes cleared keys
      await withTimeout(
        updateDoc(modeRef, {
          mode,
          periodId: data.periodId || currentInfo.period,
          forcedNextNumber: nextForced,
          periodPresets: nextPresets,
          updatedAt: now,
        }),
        9000
      );
    } else {
      await withTimeout(
        setDoc(modeRef, {
          mode,
          periodId: data.periodId || currentInfo.period,
          forcedNextNumber: nextForced,
          periodPresets: nextPresets,
          ...(Array.isArray(data.history) ? { history: data.history } : {}),
          updatedAt: now,
        }),
        9000
      );
    }
    gameStateSaved = true;
  } catch (modeErr) {
    lastError = lastError ?? modeErr;
    reportFirestoreError(modeErr, OperationType.UPDATE, `gameState/${mode}`);
  }

  // 3. Fallback mirror into `settings/global` (also clean up any stale fallback entry on clear)
  if ((!adminPresetSaved && !gameStateSaved) || number === null) {
    try {
      const settingsRef = doc(db, 'settings', 'global');
      let existingModePresets: Record<string, number> = {};
      let settingsDocExists = false;
      let hadTargetInSettings = false;
      try {
        const sSnap = await withTimeout(getDoc(settingsRef), 5000);
        if (sSnap.exists()) {
          settingsDocExists = true;
          const rawMap = (
            sSnap.data() as {
              adminPeriodPresets?: Record<string, Record<string, unknown>>;
            }
          ).adminPeriodPresets?.[mode];
          if (rawMap && Object.prototype.hasOwnProperty.call(rawMap, periodId)) {
            hadTargetInSettings = true;
          }
          existingModePresets = sanitizePeriodPresets(rawMap, currentInfo.period);
        }
      } catch {
        // Proceed with write if needed
      }

      if (number === null) {
        delete existingModePresets[periodId];
        if (settingsDocExists && (hadTargetInSettings || (!adminPresetSaved && !gameStateSaved))) {
          await withTimeout(
            updateDoc(settingsRef, {
              [`adminPeriodPresets.${mode}`]: existingModePresets,
              updatedAt: now,
            }),
            9000
          );
          settingsFallbackSaved = true;
        }
      } else {
        existingModePresets[periodId] = number;
        if (settingsDocExists) {
          await withTimeout(
            updateDoc(settingsRef, {
              [`adminPeriodPresets.${mode}`]: existingModePresets,
              updatedAt: now,
            }),
            9000
          );
        } else {
          await withTimeout(
            setDoc(
              settingsRef,
              {
                adminPeriodPresets: {
                  [mode]: existingModePresets,
                },
                updatedAt: now,
              },
              { merge: true }
            ),
            9000
          );
        }
        settingsFallbackSaved = true;
      }
    } catch (settingsErr) {
      if (!adminPresetSaved && !gameStateSaved) {
        lastError = lastError ?? settingsErr;
        reportFirestoreError(settingsErr, OperationType.UPDATE, 'settings/global');
      }
    }
  }

  // 4. Keep configured Admin profile synced in background
  if (adminMobile && isConfiguredAdminMobile(adminMobile)) {
    void ensureConfiguredAdminRoleInFirestore(adminMobile);
  }

  if (adminPresetSaved || gameStateSaved || settingsFallbackSaved) {
    return { ok: true };
  }

  if (isPermissionDeniedError(lastError)) {
    return {
      ok: false,
      error: !auth.currentUser
        ? 'Firebase Auth session is not active for this Admin account. Please log out and sign in again, or verify Firestore Rules allow writes.'
        : 'Firestore Security Rules blocked writing to admin_presets. Please publish updated Firestore Rules in Firebase Console.',
    };
  }

  return {
    ok: false,
    error: formatFriendlyFirebaseError(
      lastError,
      'Could not save result lock to Firestore. Please check your connection and try again.'
    ),
  };
}

export async function setForcedNumberInFirestore(
  mode: GameModeId,
  forcedNextNumber: number | null,
  adminMobile?: string
): Promise<boolean> {
  const currentInfo = getPeriodInfoForTime(mode, getServerNowMs());
  const res = await setPeriodPresetInFirestore({
    mode,
    periodId: currentInfo.period,
    number: forcedNextNumber,
    isCurrentPeriod: true,
    adminMobile,
  });
  return res.ok;
}

export async function submitPaymentRequestInFirestore(params: {
  mobile: string;
  type: PaymentRequestType;
  amount: number;
  reference: string;
  method?: 'upi' | 'bank';
  bankAccount?: BankAccountDetails;
  upiId?: string;
}): Promise<{ ok: boolean; error?: string }> {
  const { mobile, type, method = 'upi', bankAccount, upiId } = params;
  const reference = params.reference.trim();
  const amount = roundCurrency(params.amount);

  if (type === 'deposit') {
    if (!Number.isFinite(amount) || amount < MIN_DEPOSIT_AMOUNT) {
      return { ok: false, error: `Minimum deposit amount is ₹${MIN_DEPOSIT_AMOUNT}.` };
    }
    if (!/^\d{12}$/.test(reference)) {
      return { ok: false, error: 'Please enter a valid 12-digit UTR / Reference number.' };
    }
  } else {
    if (!Number.isFinite(amount) || amount < MIN_WITHDRAW_AMOUNT) {
      return { ok: false, error: `Minimum withdrawal amount is ₹${MIN_WITHDRAW_AMOUNT}.` };
    }
    if (method === 'upi') {
      const cleanUpi = (upiId ?? '').trim();
      if (cleanUpi.length < 5 || !cleanUpi.includes('@')) {
        return { ok: false, error: 'Please enter a valid UPI ID (e.g. name@okaxis).' };
      }
    } else if (method === 'bank') {
      if (
        !bankAccount ||
        bankAccount.holderName.trim().length < 2 ||
        !/^\d{9,18}$/.test(bankAccount.accountNumber.trim()) ||
        !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(bankAccount.ifsc.trim().toUpperCase())
      ) {
        return {
          ok: false,
          error: 'Please enter valid Bank Account Holder Name, Account Number, and IFSC code.',
        };
      }
    } else if (reference.length < 4) {
      return { ok: false, error: 'Please enter valid UPI ID or Bank Account details.' };
    }
  }

  const now = getServerNowMs();

  // Duplicate 12-Digit UTR Prevention (Layer 1: query existing `transactions` by BOTH `utr` and `reference` + `used_utrs/{utr}`)
  if (type === 'deposit') {
    try {
      const [utrSnap, refSnap] = await withTimeout(
        Promise.all([
          getDocs(
            query(
              collection(db, 'transactions'),
              where('utr', '==', reference),
              limit(15)
            )
          ),
          getDocs(
            query(
              collection(db, 'transactions'),
              where('reference', '==', reference),
              limit(15)
            )
          ),
        ]),
        8000
      );

      const isActiveDuplicateDeposit = (raw: FirestoreTransactionDoc) => {
        if (!raw.isPaymentRequest || raw.requestType === 'withdraw') return false;
        return (
          raw.requestStatus === 'pending' ||
          raw.requestStatus === 'approved' ||
          !raw.requestStatus
        );
      };

      const hasExistingDeposit =
        utrSnap.docs.some((d) =>
          isActiveDuplicateDeposit(d.data() as FirestoreTransactionDoc)
        ) ||
        refSnap.docs.some((d) =>
          isActiveDuplicateDeposit(d.data() as FirestoreTransactionDoc)
        );

      if (hasExistingDeposit) {
        return { ok: false, error: 'This UTR number has already been submitted.' };
      }
    } catch (dupErr) {
      reportFirestoreError(dupErr, OperationType.LIST, 'transactions');
      return {
        ok: false,
        error: formatFriendlyFirebaseError(
          dupErr,
          'Could not verify UTR number. Please check your internet connection and retry.'
        ),
      };
    }

    // Optional dedicated `used_utrs/{utr}` check (safe try/catch if rules don't expose collection)
    try {
      const usedUtrSnap = await withTimeout(
        getDoc(doc(db, 'used_utrs', reference)),
        4000
      );
      if (usedUtrSnap.exists()) {
        const status = usedUtrSnap.data()?.status;
        if (status !== 'rejected') {
          return { ok: false, error: 'This UTR number has already been submitted.' };
        }
      }
    } catch {
      // Non-fatal: primary atomic lock runs inside `transactions/dep-utr-{reference}` below
    }
  }

  // Deterministic doc ID for deposits (`dep-utr-{12digitUTR}`) guarantees atomic race-free uniqueness
  const reqId =
    type === 'deposit'
      ? `dep-utr-${reference}`
      : `req-${now}-${Math.random().toString(36).slice(2, 6)}`;

  try {
    await withTimeout(
      runTransaction(db, async (tx) => {
        // 1. ALL FIRESTORE READS STRICTLY BEFORE ANY WRITES
        const userRef = doc(db, 'users', mobile);
        const reqRef = doc(db, 'transactions', reqId);
        const userSnap = await tx.get(userRef);
        const existingReqSnap = type === 'deposit' ? await tx.get(reqRef) : null;

        if (!userSnap.exists()) throw new Error('USER_NOT_FOUND');
        const user = normalizeUserDoc(
          userSnap.id,
          userSnap.data() as Record<string, unknown>
        );
        if (user.status === 'blocked') throw new Error('USER_BLOCKED');

        // Duplicate 12-Digit UTR Prevention (Layer 2: Atomic Transaction Lock across concurrent tabs)
        if (type === 'deposit' && existingReqSnap && existingReqSnap.exists()) {
          const prevReq = existingReqSnap.data() as FirestoreTransactionDoc;
          if (
            prevReq.requestStatus === 'pending' ||
            prevReq.requestStatus === 'approved' ||
            !prevReq.requestStatus
          ) {
            throw new Error('DUPLICATE_UTR');
          }
        }

        // 2. ALL ATOMIC WRITES TOGETHER
        let balanceAfter = user.balance;
        if (type === 'withdraw') {
          if (amount > user.balance) throw new Error('INSUFFICIENT_BALANCE');
          balanceAfter = roundCurrency(Math.max(0, user.balance - amount));

          const nextActivity = {
            ...user.activity,
            ...(method === 'bank' && bankAccount ? { bankAccount } : {}),
            ...(method === 'upi' && upiId ? { upiId: upiId.trim() } : {}),
          };
          tx.update(userRef, {
            balance: balanceAfter,
            activity: nextActivity,
          });

          const holdTxId = `tx-wreq-${now}-${Math.random().toString(36).slice(2, 5)}`;
          const holdTx: FirestoreTransactionDoc = {
            id: holdTxId,
            userId: mobile,
            type: 'withdraw',
            amount: -amount,
            balanceAfter,
            title: 'Withdraw Request (Pending Hold)',
            subtitle: reference,
            timestamp: now,
          };
          tx.set(doc(db, 'transactions', holdTxId), holdTx);
        }

        const reqDoc: FirestoreTransactionDoc = {
          id: reqId,
          userId: mobile,
          userUid: user.uid,
          userMobile: user.mobile,
          type: type === 'deposit' ? 'deposit' : 'withdraw',
          amount,
          balanceAfter,
          title: type === 'deposit' ? 'Deposit Request' : 'Withdraw Request',
          subtitle: reference,
          timestamp: now,
          isPaymentRequest: true,
          requestType: type,
          requestStatus: 'pending',
          method: type === 'deposit' ? 'upi' : method,
          reference,
          ...(type === 'deposit' ? { utr: reference } : {}),
        };
        tx.set(reqRef, reqDoc);
      }),
      12000
    );

    // Best-effort mirror to `used_utrs/{utr}` (non-blocking if rules omit collection)
    if (type === 'deposit') {
      try {
        await setDoc(doc(db, 'used_utrs', reference), {
          utr: reference,
          userId: mobile,
          amount,
          status: 'pending',
          requestId: reqId,
          createdAt: now,
        });
      } catch {
        // Primary atomic uniqueness already enforced in `transactions/dep-utr-{reference}`
      }
    }

    return { ok: true };
  } catch (error) {
    if (error instanceof Error && error.message === 'DUPLICATE_UTR') {
      return { ok: false, error: 'This UTR number has already been submitted.' };
    }
    if (error instanceof Error && error.message === 'USER_NOT_FOUND') {
      return { ok: false, error: 'Your session has expired. Please log in again.' };
    }
    if (error instanceof Error && error.message === 'USER_BLOCKED') {
      return { ok: false, error: 'Your account is blocked.' };
    }
    if (error instanceof Error && error.message === 'INSUFFICIENT_BALANCE') {
      return { ok: false, error: 'Insufficient wallet balance for withdrawal.' };
    }
    reportFirestoreError(error, OperationType.CREATE, `transactions/${reqId}`);
    return {
      ok: false,
      error: formatFriendlyFirebaseError(
        error,
        'Could not submit request. Please check your connection and try again.'
      ),
    };
  }
}

export async function processPaymentRequestInFirestore(
  requestId: string,
  action: 'approve' | 'reject',
  adminMobile?: string
): Promise<{ ok: boolean; toastText?: string; error?: string }> {
  const now = getServerNowMs();
  try {
    const outcome = await withTimeout(
      runTransaction(db, async (tx) => {
        // 1. ALL READS STRICTLY BEFORE ANY WRITES
        if (adminMobile && !isConfiguredAdminMobile(adminMobile)) {
          const adminSnap = await tx.get(doc(db, 'users', adminMobile));
          if (!adminSnap.exists()) throw new Error('UNAUTHORIZED_ADMIN');
          const adminData = normalizeUserDoc(
            adminSnap.id,
            adminSnap.data() as Record<string, unknown>
          );
          if (adminData.role !== 'admin' || adminData.status !== 'active') {
            throw new Error('UNAUTHORIZED_ADMIN');
          }
        }

        const reqRef = doc(db, 'transactions', requestId);
        const reqSnap = await tx.get(reqRef);
        if (!reqSnap.exists()) {
          return { ok: false, error: 'Payment request not found.' };
        }
        const req = reqSnap.data() as FirestoreTransactionDoc;
        const currentReqStatus = req.requestStatus ?? req.status;
        if (!req.isPaymentRequest || currentReqStatus !== 'pending') {
          return { ok: false, error: 'This request was already processed.' };
        }

        const nextStatus: PaymentRequestStatus =
          action === 'approve' ? 'approved' : 'rejected';
        const amt = roundCurrency(Math.abs(req.amount));
        const userRef = doc(db, 'users', req.userId);

        // Deterministic idempotency ledger IDs prevent double-credit or double-refund
        if (req.requestType === 'deposit' && action === 'approve') {
          const creditTxId = `tx-dep-ok-${requestId}`;
          const creditTxRef = doc(db, 'transactions', creditTxId);
          const bonusTxId = `tx-dep-bonus-${requestId}`;
          const bonusTxRef = doc(db, 'transactions', bonusTxId);
          const settingsRef = doc(db, 'settings', 'global');

          const [userSnap, creditTxSnap, bonusTxSnap, settingsSnap] = await Promise.all([
            tx.get(userRef),
            tx.get(creditTxRef),
            tx.get(bonusTxRef),
            tx.get(settingsRef),
          ]);

          const u = userSnap.exists()
            ? normalizeUserDoc(userSnap.id, userSnap.data() as Record<string, unknown>)
            : null;

          const livePromoConfig = settingsSnap.exists()
            ? sanitizePromoConfig(
                (settingsSnap.data() as Record<string, unknown>).promoConfig
              )
            : DEFAULT_PROMO_CONFIG;
          const bonusCalc = calculateDepositBonus(amt, u, livePromoConfig);
          const bonusAmount = bonusCalc.bonusAmount;
          const totalCredited = roundCurrency(amt + bonusAmount);
          const wagerIncrement = roundCurrency(
            amt * 1 + bonusAmount * bonusCalc.wagerMultiplier
          );

          const referrerMobile =
            u && u.referredBy && /^\d{10}$/.test(u.referredBy) && u.referredBy !== req.userId
              ? u.referredBy
              : null;
          const referrerRef = referrerMobile ? doc(db, 'users', referrerMobile) : null;
          const referrerSnap = referrerRef ? await tx.get(referrerRef) : null;

          // 2. ALL ATOMIC WRITES TOGETHER
          if (u && !creditTxSnap.exists()) {
            const balanceAfterDeposit = roundCurrency(u.balance + amt);
            const nextBal = roundCurrency(u.balance + totalCredited);
            const nextTotalDeposited = roundCurrency((u.totalDeposited ?? 0) + amt);
            const nextTotalBonusReceived = roundCurrency(
              (u.totalBonusReceived ?? 0) + bonusAmount
            );
            const nextRequiredWager = roundCurrency(
              (u.requiredWager ?? 0) + wagerIncrement
            );

            const userUpdates: Record<string, unknown> = {
              balance: nextBal,
              totalDeposited: nextTotalDeposited,
              totalBonusReceived: nextTotalBonusReceived,
              requiredWager: nextRequiredWager,
            };
            if (bonusCalc.bonusType === 'first_deposit') {
              userUpdates.firstDepositBonusClaimed = true;
            }
            tx.update(userRef, userUpdates);

            // Transaction 1: Approved Deposit
            const creditTx: FirestoreTransactionDoc = {
              id: creditTxId,
              userId: req.userId,
              type: 'deposit',
              amount: amt,
              balanceAfter: balanceAfterDeposit,
              status: 'approved',
              title: 'Deposit Approved',
              subtitle: `UTR: ${req.reference || ''}`,
              timestamp: now,
            };
            tx.set(creditTxRef, creditTx);

            // Transaction 2: Auto Bonus (only when bonusAmount > 0)
            if (bonusAmount > 0 && !bonusTxSnap.exists()) {
              const bonusTx: FirestoreTransactionDoc = {
                id: bonusTxId,
                userId: req.userId,
                type: 'bonus',
                amount: bonusAmount,
                balanceAfter: nextBal,
                status: 'approved',
                title: bonusCalc.bonusTitle,
                subtitle: `${
                  bonusCalc.bonusType === 'first_deposit'
                    ? 'First Deposit Bonus'
                    : 'Daily Reload'
                } on ₹${amt.toFixed(0)} deposit · ${bonusCalc.wagerMultiplier}x wager`,
                timestamp: now + 1,
              };
              tx.set(bonusTxRef, bonusTx);
            }

            // Credit 5% deposit referral commission only when user's device is not duplicate-flagged
            if (
              !u.referralCommissionDisabled &&
              referrerRef &&
              referrerSnap &&
              referrerSnap.exists()
            ) {
              const refUser = normalizeUserDoc(
                referrerSnap.id,
                referrerSnap.data() as Record<string, unknown>
              );
              const commAmt = roundCurrency(amt * REFERRAL_COMMISSION_RATE);
              const commId = `comm-dep-${requestId}`;
              const alreadyCommissioned = (refUser.activity.commissionHistory ?? []).some(
                (c) => c.id === commId
              );
              if (refUser.status !== 'blocked' && commAmt >= 0.01 && !alreadyCommissioned) {
                const entry: CommissionEntry = {
                  id: commId,
                  fromUid: u.uid,
                  source: 'deposit',
                  baseAmount: amt,
                  commission: commAmt,
                  timestamp: now,
                };
                tx.update(referrerRef, {
                  activity: {
                    ...refUser.activity,
                    commissionBalance: roundCurrency(
                      (refUser.activity.commissionBalance ?? 0) + commAmt
                    ),
                    totalCommissionEarned: roundCurrency(
                      (refUser.activity.totalCommissionEarned ?? 0) + commAmt
                    ),
                    commissionHistory: [
                      entry,
                      ...(refUser.activity.commissionHistory ?? []),
                    ].slice(0, 30),
                  },
                });
              }
            }
          }

          tx.update(reqRef, {
            requestStatus: nextStatus,
            status: nextStatus,
            bonusCredited: bonusAmount,
            totalCredited,
            ...(bonusCalc.bonusType
              ? { bonusType: bonusCalc.bonusType, bonusTitle: bonusCalc.bonusTitle }
              : {}),
            approvedAt: now,
            processedAt: now,
          });
          return {
            ok: true,
            utrToSync:
              req.reference && /^\d{12}$/.test(req.reference)
                ? { utr: req.reference, status: nextStatus }
                : undefined,
            toastText:
              bonusAmount > 0
                ? `Approved ₹${amt.toFixed(2)} + Auto Bonus ₹${bonusAmount.toFixed(
                    2
                  )} = Total ₹${totalCredited.toFixed(2)} for UID ${req.userUid || req.userId}`
                : `Approved deposit of ₹${amt.toFixed(2)} for UID ${req.userUid || req.userId}`,
          };
        }

        if (req.requestType === 'withdraw' && action === 'reject') {
          const refundTxId = `tx-w-ref-${requestId}`;
          const refundTxRef = doc(db, 'transactions', refundTxId);
          const userSnap = await tx.get(userRef);
          const refundTxSnap = await tx.get(refundTxRef);

          if (userSnap.exists() && !refundTxSnap.exists()) {
            const u = normalizeUserDoc(
              userSnap.id,
              userSnap.data() as Record<string, unknown>
            );
            const nextBal = roundCurrency(u.balance + amt);
            tx.update(userRef, { balance: nextBal });

            const refundTx: FirestoreTransactionDoc = {
              id: refundTxId,
              userId: req.userId,
              type: 'refund',
              amount: amt,
              balanceAfter: nextBal,
              title: 'Withdrawal Rejected — Refunded',
              subtitle: req.reference || '',
              timestamp: now,
            };
            tx.set(refundTxRef, refundTx);
          }

          tx.update(reqRef, { requestStatus: nextStatus, processedAt: now });
          return {
            ok: true,
            toastText: `Rejected withdrawal & refunded ₹${amt.toFixed(2)} to UID ${req.userUid || req.userId}`,
          };
        }

        tx.update(reqRef, { requestStatus: nextStatus, processedAt: now });
        return {
          ok: true,
          utrToSync:
            req.requestType === 'deposit' && req.reference && /^\d{12}$/.test(req.reference)
              ? { utr: req.reference, status: nextStatus }
              : undefined,
          toastText:
            req.requestType === 'deposit'
              ? `Rejected deposit request (₹${amt.toFixed(2)})`
              : `Approved withdrawal of ₹${amt.toFixed(2)} for UID ${req.userUid || req.userId}`,
        };
      }),
      12000
    );

    // Keep optional `used_utrs/{utr}` status in sync if Admin approved or rejected a deposit
    if (outcome.ok) {
      const maybeUtr =
        'utrToSync' in outcome && outcome.utrToSync
          ? outcome.utrToSync
          : requestId.startsWith('dep-utr-')
          ? {
              utr: requestId.slice('dep-utr-'.length),
              status: action === 'approve' ? 'approved' : 'rejected',
            }
          : null;
      if (maybeUtr && /^\d{12}$/.test(maybeUtr.utr)) {
        try {
          await setDoc(
            doc(db, 'used_utrs', maybeUtr.utr),
            { status: maybeUtr.status, processedAt: now },
            { merge: true }
          );
        } catch {
          // Non-fatal
        }
      }
    }

    return { ok: outcome.ok, toastText: outcome.toastText, error: outcome.error };
  } catch (error) {
    if (error instanceof Error && error.message === 'UNAUTHORIZED_ADMIN') {
      return { ok: false, error: 'Unauthorized: Administrator access required.' };
    }
    reportFirestoreError(error, OperationType.UPDATE, `transactions/${requestId}`);
    return {
      ok: false,
      error: formatFriendlyFirebaseError(
        error,
        'Could not process payment request. Please retry.'
      ),
    };
  }
}

export async function adjustUserBalanceInFirestore(
  mobile: string,
  rawDelta: number,
  adminMobile?: string
): Promise<{
  ok: boolean;
  actualDelta?: number;
  nextBalance?: number;
  nickname?: string;
  error?: string;
}> {
  if (!Number.isFinite(rawDelta) || rawDelta === 0) {
    return { ok: false, error: 'Please enter a valid non-zero amount.' };
  }

  const trimmedInput = String(mobile || '').trim();
  const digitsOnly = trimmedInput.replace(/\D/g, '');
  const cleanMobile =
    digitsOnly.length >= 10 ? digitsOnly.slice(-10) : trimmedInput;
  if (!cleanMobile) {
    return { ok: false, error: 'Invalid user ID.' };
  }

  const delta = roundCurrency(rawDelta);
  const now = getServerNowMs();

  const cleanAdminMobile = adminMobile
    ? adminMobile.replace(/\D/g, '').slice(-10) || adminMobile.trim()
    : undefined;

  // Best-effort auth check if Firebase Auth is not yet hydrated
  if (!auth.currentUser) {
    try {
      await ensureFirebaseAuthSession();
    } catch {
      // Proceed and let Firestore rules respond
    }
  }

  // Ensure primary configured Admin doc (`users/9571157445`) has active admin role before transaction
  if (cleanAdminMobile && isConfiguredAdminMobile(cleanAdminMobile)) {
    await ensureConfiguredAdminRoleInFirestore(cleanAdminMobile);
  }

  // Resolve exact Firestore user document reference (handles standard `users/{mobile}` and any legacy doc IDs)
  let resolvedUserRef = doc(db, 'users', cleanMobile);
  let resolvedMobile = cleanMobile;
  try {
    const directSnap = await withTimeout(getDoc(resolvedUserRef), 7000);
    if (!directSnap.exists()) {
      let foundAlt = false;
      if (trimmedInput !== cleanMobile) {
        const altRef = doc(db, 'users', trimmedInput);
        const altSnap = await withTimeout(getDoc(altRef), 6000);
        if (altSnap.exists()) {
          resolvedUserRef = altRef;
          foundAlt = true;
        }
      }
      if (!foundAlt) {
        const q = query(
          collection(db, 'users'),
          where('mobile', '==', cleanMobile),
          limit(1)
        );
        const qSnap = await withTimeout(getDocs(q), 6000);
        if (!qSnap.empty) {
          resolvedUserRef = qSnap.docs[0].ref;
          const foundData = qSnap.docs[0].data() as Record<string, unknown>;
          if (typeof foundData.mobile === 'string' && foundData.mobile.trim()) {
            resolvedMobile = foundData.mobile.trim();
          }
        }
      }
    }
  } catch {
    // Proceed with primary `users/{cleanMobile}` ref inside the transaction
  }

  const txId = `tx-admin-${now}-${Math.random().toString(36).slice(2, 6)}`;

  // 1. Primary path: atomic Firestore transaction updating `users/{id}.balance` + `transactions/{txId}`
  try {
    const txOutcome = await withTimeout(
      runTransaction(db, async (tx) => {
        // ALL FIRESTORE READS STRICTLY BEFORE ANY WRITES
        if (cleanAdminMobile && !isConfiguredAdminMobile(cleanAdminMobile)) {
          const adminSnap = await tx.get(doc(db, 'users', cleanAdminMobile));
          if (!adminSnap.exists()) throw new Error('UNAUTHORIZED_ADMIN');
          const adminUser = normalizeUserDoc(
            adminSnap.id,
            adminSnap.data() as Record<string, unknown>
          );
          if (adminUser.role !== 'admin' || adminUser.status !== 'active') {
            throw new Error('UNAUTHORIZED_ADMIN');
          }
        }

        const snap = await tx.get(resolvedUserRef);
        if (!snap.exists()) {
          throw new Error('USER_NOT_FOUND');
        }
        const u = normalizeUserDoc(snap.id, snap.data() as Record<string, unknown>);
        const nextBal = roundCurrency(Math.max(0, u.balance + delta));
        const actualDelta = roundCurrency(nextBal - u.balance);

        tx.update(resolvedUserRef, {
          balance: nextBal,
          updatedAt: now,
        });

        const txDoc: FirestoreTransactionDoc = {
          id: txId,
          userId: u.mobile || resolvedMobile,
          type: 'admin_adjust',
          amount: actualDelta,
          balanceAfter: nextBal,
          title: actualDelta >= 0 ? 'Admin Credit' : 'Admin Deduction',
          subtitle: 'Balance updated by Administrator',
          timestamp: now,
        };
        tx.set(doc(db, 'transactions', txId), txDoc);
        return { actualDelta, nextBalance: nextBal, nickname: u.nickname };
      }),
      12000
    );

    return {
      ok: true,
      actualDelta: txOutcome.actualDelta,
      nextBalance: txOutcome.nextBalance,
      nickname: txOutcome.nickname,
    };
  } catch (txError) {
    if (txError instanceof Error && txError.message === 'UNAUTHORIZED_ADMIN') {
      return { ok: false, error: 'Unauthorized: verified Admin privileges required.' };
    }
    if (txError instanceof Error && txError.message === 'USER_NOT_FOUND') {
      return {
        ok: false,
        error: `User account (${cleanMobile}) not found in Firestore.`,
      };
    }

    reportFirestoreError(txError, OperationType.UPDATE, `users/${resolvedUserRef.id}`);

    // 2. Resilient fallback: update user balance directly via updateDoc, then record transaction separately
    // (Prevents contention or secondary `transactions` rule failures from rolling back the balance update)
    try {
      const snap = await withTimeout(getDoc(resolvedUserRef), 7000);
      if (!snap.exists()) {
        return {
          ok: false,
          error: `User account (${cleanMobile}) not found in Firestore.`,
        };
      }
      const u = normalizeUserDoc(snap.id, snap.data() as Record<string, unknown>);
      const nextBal = roundCurrency(Math.max(0, u.balance + delta));
      const actualDelta = roundCurrency(nextBal - u.balance);

      await withTimeout(
        updateDoc(resolvedUserRef, {
          balance: nextBal,
          updatedAt: now,
        }),
        9000
      );

      // Best-effort ledger write so Wallet transaction history also reflects the adjustment
      try {
        const txDoc: FirestoreTransactionDoc = {
          id: txId,
          userId: u.mobile || resolvedMobile,
          type: 'admin_adjust',
          amount: actualDelta,
          balanceAfter: nextBal,
          title: actualDelta >= 0 ? 'Admin Credit' : 'Admin Deduction',
          subtitle: 'Balance updated by Administrator',
          timestamp: now,
        };
        await withTimeout(setDoc(doc(db, 'transactions', txId), txDoc), 7000);
      } catch (ledgerErr) {
        reportFirestoreError(ledgerErr, OperationType.CREATE, `transactions/${txId}`);
      }

      return {
        ok: true,
        actualDelta,
        nextBalance: nextBal,
        nickname: u.nickname,
      };
    } catch (fallbackErr) {
      reportFirestoreError(fallbackErr, OperationType.UPDATE, `users/${resolvedUserRef.id}`);
      if (isPermissionDeniedError(fallbackErr) || isPermissionDeniedError(txError)) {
        return {
          ok: false,
          error: !auth.currentUser
            ? 'Admin Firebase Auth session expired. Please log out and sign in as Admin again.'
            : 'Firestore Security Rules blocked updating this user balance. Please publish the updated Firestore Rules in Firebase Console.',
        };
      }
      return {
        ok: false,
        error: formatFriendlyFirebaseError(
          fallbackErr,
          'Could not adjust user balance. Please check your connection and retry.'
        ),
      };
    }
  }
}

export async function toggleUserBlockedInFirestore(
  mobile: string,
  adminMobile?: string
): Promise<{ nextBlocked: boolean; nickname: string } | null> {
  if (adminMobile && adminMobile === mobile) return null;
  try {
    return await withTimeout(
      runTransaction(db, async (tx) => {
        // ALL FIRESTORE READS STRICTLY BEFORE ANY WRITES
        if (adminMobile && !isConfiguredAdminMobile(adminMobile)) {
          const adminSnap = await tx.get(doc(db, 'users', adminMobile));
          if (!adminSnap.exists()) throw new Error('UNAUTHORIZED_ADMIN');
          const adminUser = normalizeUserDoc(
            adminSnap.id,
            adminSnap.data() as Record<string, unknown>
          );
          if (adminUser.role !== 'admin' || adminUser.status !== 'active') {
            throw new Error('UNAUTHORIZED_ADMIN');
          }
        }

        const userRef = doc(db, 'users', mobile);
        const snap = await tx.get(userRef);
        if (!snap.exists()) return null;
        const u = normalizeUserDoc(snap.id, snap.data() as Record<string, unknown>);
        const nextBlocked = u.status !== 'blocked';
        tx.update(userRef, {
          blocked: nextBlocked,
          status: nextBlocked ? 'blocked' : 'active',
        });
        return { nextBlocked, nickname: u.nickname };
      }),
      12000
    );
  } catch (error) {
    reportFirestoreError(error, OperationType.UPDATE, `users/${mobile}`);
    return null;
  }
}



export async function claimCheckInInFirestore(
  mobile: string
): Promise<{ ok: boolean; reward?: number; day?: number; error?: string }> {
  // Tamper-proof server-synced UTC -> IST date (`serverNow + 19800000`)
  const serverNow = await getAuthoritativeServerNowMs(mobile);
  const todayStr = getIstDateKey(serverNow);
  const yesterdayStr = getYesterdayIstDateKey(serverNow);
  const checkinTxId = `tx-checkin-${mobile}-${todayStr}`;

  try {
    return await withTimeout(
      runTransaction(db, async (tx) => {
        // 1. ALL FIRESTORE READS STRICTLY BEFORE ANY WRITES
        const userRef = doc(db, 'users', mobile);
        const checkinTxRef = doc(db, 'transactions', checkinTxId);
        const settingsRef = doc(db, 'settings', 'global');
        const [snap, checkinTxSnap, settingsSnap] = await Promise.all([
          tx.get(userRef),
          tx.get(checkinTxRef),
          tx.get(settingsRef),
        ]);

        if (!snap.exists()) {
          return { ok: false, error: 'Your session has expired. Please log in again.' };
        }
        const u = normalizeUserDoc(snap.id, snap.data() as Record<string, unknown>);
        if (u.status === 'blocked') return { ok: false, error: 'Account is blocked.' };

        // Block same-day or future-dated (clock-tampered) check-ins
        if (
          checkinTxSnap.exists() ||
          (u.activity.lastCheckInDate && u.activity.lastCheckInDate >= todayStr)
        ) {
          return {
            ok: false,
            error: 'Already checked in today (IST). Come back tomorrow!',
          };
        }

        // Consecutive IST daily streak: continue if yesterday, otherwise restart at Day 1
        const isConsecutive = u.activity.lastCheckInDate === yesterdayStr;
        const nextStreak = isConsecutive
          ? u.activity.checkInStreak >= 7
            ? 1
            : u.activity.checkInStreak + 1
          : 1;
        const livePromo = settingsSnap.exists()
          ? sanitizePromoConfig(
              (settingsSnap.data() as Record<string, unknown>).promoConfig
            )
          : DEFAULT_PROMO_CONFIG;
        const reward =
          livePromo.checkInRewards[nextStreak - 1] ??
          DAILY_CHECKIN_REWARDS[nextStreak - 1] ??
          18;
        const nextBal = roundCurrency(u.balance + reward);

        // 2. ALL ATOMIC WRITES TOGETHER
        tx.update(userRef, {
          balance: nextBal,
          lastCheckInServerAt: serverTimestamp(),
          activity: {
            ...u.activity,
            checkInStreak: nextStreak,
            lastCheckInDate: todayStr,
          },
        });
        const txDoc: FirestoreTransactionDoc = {
          id: checkinTxId,
          userId: mobile,
          type: 'bonus',
          amount: reward,
          balanceAfter: nextBal,
          title: `Day ${nextStreak} Attendance Bonus`,
          subtitle: `Daily check-in (${todayStr} IST)`,
          timestamp: serverNow,
        };
        tx.set(checkinTxRef, txDoc);
        return { ok: true, reward, day: nextStreak };
      }),
      12000
    );
  } catch (error) {
    reportFirestoreError(error, OperationType.UPDATE, `users/${mobile}`);
    return {
      ok: false,
      error: formatFriendlyFirebaseError(
        error,
        'Could not claim check-in. Please check your internet connection and retry.'
      ),
    };
  }
}

export async function claimMissionInFirestore(
  mobile: string,
  rawMissionId: string,
  _clientReward: number,
  fallbackTitle: string
): Promise<{ ok: boolean; reward?: number; error?: string }> {
  const canonicalId = normalizeMissionId(rawMissionId);
  const catalogMission = DAILY_MISSIONS_CATALOG.find((m) => m.id === canonicalId);
  if (!catalogMission) {
    return { ok: false, error: 'Unknown daily mission.' };
  }

  // Always use authoritative catalog reward (never trust client-tampered reward amounts)
  const safeReward = roundCurrency(catalogMission.reward);
  const missionTitle = catalogMission.title || fallbackTitle;

  // Tamper-proof server-synced UTC -> IST date (`serverNow + 19800000`)
  const serverNow = await getAuthoritativeServerNowMs(mobile);
  const todayStr = getIstDateKey(serverNow);
  const startOfTodayMs = getStartOfIstDayMs(serverNow);
  const missionTxId = `tx-mission-${mobile}-${todayStr}-${canonicalId}`;

  // Verify real mission progress directly from Firestore bets before paying out
  try {
    const userBetsQ = query(
      collection(db, 'bets'),
      where('userId', '==', mobile),
      limit(200)
    );
    const betsSnap = await withTimeout(getDocs(userBetsQ), 8000);
    let todayBetsCount = 0;
    let todayWinsCount = 0;
    let todayWagerVolume = 0;
    for (const d of betsSnap.docs) {
      const b = d.data() as Partial<UserBet>;
      if (typeof b.createdAt === 'number' && b.createdAt >= startOfTodayMs) {
        todayBetsCount += 1;
        if (b.status && isBetWin(b.status)) todayWinsCount += 1;
        if (typeof b.totalAmount === 'number' && Number.isFinite(b.totalAmount)) {
          todayWagerVolume = roundCurrency(todayWagerVolume + Math.max(0, b.totalAmount));
        }
      }
    }

    const actualProgress =
      catalogMission.unit === 'bets'
        ? todayBetsCount
        : catalogMission.unit === 'wins'
        ? todayWinsCount
        : todayWagerVolume;

    if (actualProgress < catalogMission.target) {
      return {
        ok: false,
        error: `Mission target not completed yet (${actualProgress}/${catalogMission.target}).`,
      };
    }
  } catch (verifyErr) {
    reportFirestoreError(verifyErr, OperationType.LIST, 'bets');
    return {
      ok: false,
      error: formatFriendlyFirebaseError(
        verifyErr,
        'Could not verify mission progress right now. Please retry.'
      ),
    };
  }

  try {
    return await withTimeout(
      runTransaction(db, async (tx) => {
        // 1. ALL FIRESTORE READS STRICTLY BEFORE ANY WRITES
        const userRef = doc(db, 'users', mobile);
        const missionTxRef = doc(db, 'transactions', missionTxId);
        const snap = await tx.get(userRef);
        const missionTxSnap = await tx.get(missionTxRef);

        if (!snap.exists()) {
          return { ok: false, error: 'Your session has expired. Please log in again.' };
        }
        const u = normalizeUserDoc(snap.id, snap.data() as Record<string, unknown>);
        if (u.status === 'blocked') return { ok: false, error: 'Account is blocked.' };

        const currentMap = normalizeClaimedMissionsMap(u.activity.claimedMissions);
        const claimedToday = currentMap[todayStr] ?? [];
        if (claimedToday.includes(canonicalId) || missionTxSnap.exists()) {
          return { ok: false, error: 'Mission reward already claimed today (IST).' };
        }

        const nextBal = roundCurrency(u.balance + safeReward);
        const nextMap = normalizeClaimedMissionsMap({
          ...currentMap,
          [todayStr]: [...claimedToday, canonicalId],
        });

        // 2. ALL ATOMIC WRITES TOGETHER (stores date-keyed `claimedMissions: { "YYYY-MM-DD": [...] }`)
        tx.update(userRef, {
          balance: nextBal,
          claimedMissions: nextMap,
          activity: {
            ...u.activity,
            claimedMissions: nextMap,
          },
        });
        const txDoc: FirestoreTransactionDoc = {
          id: missionTxId,
          userId: mobile,
          type: 'bonus',
          amount: safeReward,
          balanceAfter: nextBal,
          title: `Daily Mission: ${missionTitle}`,
          subtitle: `Milestone reward (${todayStr} IST)`,
          timestamp: serverNow,
        };
        tx.set(missionTxRef, txDoc);
        return { ok: true, reward: safeReward };
      }),
      12000
    );
  } catch (error) {
    reportFirestoreError(error, OperationType.UPDATE, `users/${mobile}`);
    return {
      ok: false,
      error: formatFriendlyFirebaseError(
        error,
        'Could not claim mission reward. Please check your connection and retry.'
      ),
    };
  }
}

export async function claimPromotionCommissionInFirestore(
  mobile: string
): Promise<{ ok: boolean; amount?: number; error?: string }> {
  const now = getServerNowMs();
  try {
    return await withTimeout(
      runTransaction(db, async (tx) => {
        const userRef = doc(db, 'users', mobile);
        const snap = await tx.get(userRef);
        if (!snap.exists()) {
          return { ok: false, error: 'Your session has expired. Please log in again.' };
        }
        const u = normalizeUserDoc(snap.id, snap.data() as Record<string, unknown>);
        if (u.status === 'blocked') return { ok: false, error: 'Account is blocked.' };

        const claimable = roundCurrency(u.activity.commissionBalance ?? 0);
        if (!Number.isFinite(claimable) || claimable < 1) {
          return { ok: false, error: 'Minimum ₹1.00 commission required to transfer.' };
        }

        const nextBal = roundCurrency(u.balance + claimable);
        tx.update(userRef, {
          balance: nextBal,
          activity: {
            ...u.activity,
            commissionBalance: 0,
          },
        });

        const txId = `tx-promo-${mobile}-${now}`;
        const txDoc: FirestoreTransactionDoc = {
          id: txId,
          userId: mobile,
          type: 'bonus',
          amount: claimable,
          balanceAfter: nextBal,
          title: 'Promotion Commission Transfer',
          subtitle: 'Transferred from Referral Wallet to Main Wallet',
          timestamp: now,
        };
        tx.set(doc(db, 'transactions', txId), txDoc);
        return { ok: true, amount: claimable };
      }),
      12000
    );
  } catch (error) {
    reportFirestoreError(error, OperationType.UPDATE, `users/${mobile}`);
    return {
      ok: false,
      error: formatFriendlyFirebaseError(
        error,
        'Could not transfer commission right now. Please retry.'
      ),
    };
  }
}

export async function updateUserNicknameInFirestore(
  mobile: string,
  nickname: string
): Promise<void> {
  try {
    await updateDoc(doc(db, 'users', mobile), { nickname });
  } catch (error) {
    reportFirestoreError(error, OperationType.UPDATE, `users/${mobile}`);
  }
}

export async function saveGlobalSettingsInFirestore(
  config: SiteConfig,
  adminMobile?: string
): Promise<{ ok: boolean; error?: string }> {
  const now = getServerNowMs();
  const safeQrUrl = sanitizeSafeQrImageUrl(config.qrUrl ?? config.upiQrUrl ?? '');
  const rawWhatsapp = typeof config.supportWhatsapp === 'string' ? config.supportWhatsapp.trim() : '';
  const safeWhatsapp = rawWhatsapp ? sanitizeSupportWhatsapp(rawWhatsapp) || rawWhatsapp : '';
  const rawTelegram = typeof config.supportTelegram === 'string' ? config.supportTelegram.trim() : '';
  const safeTelegram = rawTelegram ? sanitizeSupportTelegramUrl(rawTelegram) : '';
  const safeWebsiteUrl =
    sanitizeWebsiteUrl(config.websiteUrl) || DEFAULT_SITE_CONFIG.websiteUrl || 'https://ashok-suraj-game.vercel.app';
  const safeWebsiteQrUrl = sanitizeSafeQrImageUrl(config.websiteQrUrl ?? '');
  const safeHeroBannerGifUrl =
    sanitizeSafeQrImageUrl(config.heroBannerGifUrl ?? '') || DEFAULT_HERO_GIF_URL;
  const safeDragonImageUrl = sanitizeSafeQrImageUrl(config.dragonImageUrl ?? '');
  const safeTigerImageUrl = sanitizeSafeQrImageUrl(config.tigerImageUrl ?? '');
  const safeDragonWinGifUrl = sanitizeSafeQrImageUrl(config.dragonWinGifUrl ?? '');
  const safeTigerWinGifUrl = sanitizeSafeQrImageUrl(config.tigerWinGifUrl ?? '');
  const payload = {
    siteName: config.siteName.trim() || DEFAULT_SITE_CONFIG.siteName,
    announcement: config.announcement,
    welcomeBonus: roundCurrency(Math.max(0, config.welcomeBonus)),
    upiId: config.upiId.trim() || DEFAULT_SITE_CONFIG.upiId,
    upiName: config.upiName.trim() || DEFAULT_SITE_CONFIG.upiName,
    upiQrUrl: safeQrUrl,
    qrUrl: safeQrUrl,
    supportWhatsapp: safeWhatsapp,
    supportTelegram: safeTelegram,
    websiteUrl: safeWebsiteUrl,
    websiteQrUrl: safeWebsiteQrUrl,
    heroBannerGifUrl: safeHeroBannerGifUrl,
    dragonImageUrl: safeDragonImageUrl,
    tigerImageUrl: safeTigerImageUrl,
    dragonWinGifUrl: safeDragonWinGifUrl,
    tigerWinGifUrl: safeTigerWinGifUrl,
    promoBanners: sanitizePromoBanners(config.promoBanners),
    promoConfig: sanitizePromoConfig(config.promoConfig),
    updatedAt: now,
  };

  try {
    if (adminMobile && !isConfiguredAdminMobile(adminMobile)) {
      await withTimeout(
        runTransaction(db, async (tx) => {
          const adminSnap = await tx.get(doc(db, 'users', adminMobile));
          if (!adminSnap.exists()) throw new Error('UNAUTHORIZED_ADMIN');
          const adminUser = normalizeUserDoc(
            adminSnap.id,
            adminSnap.data() as Record<string, unknown>
          );
          if (adminUser.role !== 'admin' || adminUser.status !== 'active') {
            throw new Error('UNAUTHORIZED_ADMIN');
          }
          tx.set(doc(db, 'settings', 'global'), payload, { merge: true });
        }),
        12000
      );
    } else {
      // Direct write for configured Admin so missing/unsynced role doc never blocks saving settings
      await withTimeout(
        setDoc(doc(db, 'settings', 'global'), payload, { merge: true }),
        10000
      );
      if (adminMobile && isConfiguredAdminMobile(adminMobile)) {
        void ensureConfiguredAdminRoleInFirestore(adminMobile);
      }
    }
    return { ok: true };
  } catch (error) {
    if (error instanceof Error && error.message === 'UNAUTHORIZED_ADMIN') {
      return { ok: false, error: 'Unauthorized: Administrator access required.' };
    }
    reportFirestoreError(error, OperationType.WRITE, 'settings/global');
    return {
      ok: false,
      error: formatFriendlyFirebaseError(
        error,
        'Failed to save platform settings. Please try again.'
      ),
    };
  }
}

// ============================================================================
// CUSTOMER SUPPORT LIVE CHAT (`support_messages` COLLECTION)
// ============================================================================

function normalizeSupportMessageDoc(
  docId: string,
  data: Record<string, unknown>
): SupportMessage {
  const rawMobile = typeof data.userMobile === 'string' ? data.userMobile : '';
  const cleanMobile = rawMobile.replace(/\D/g, '').slice(-10) || rawMobile;
  const sender: SupportSender = data.sender === 'admin' ? 'admin' : 'user';
  const createdAt =
    typeof data.createdAt === 'number' && Number.isFinite(data.createdAt)
      ? data.createdAt
      : data.createdAt instanceof Timestamp
      ? data.createdAt.toMillis()
      : Date.now();
  return {
    id: typeof data.id === 'string' && data.id ? data.id : docId,
    userMobile: cleanMobile,
    userUid:
      typeof data.userUid === 'string' && data.userUid
        ? data.userUid
        : cleanMobile.slice(-6),
    userNickname:
      typeof data.userNickname === 'string' && data.userNickname.trim()
        ? data.userNickname.trim()
        : `Player_${cleanMobile.slice(-4) || 'User'}`,
    sender,
    text: typeof data.text === 'string' ? data.text : '',
    createdAt,
    readByAdmin:
      typeof data.readByAdmin === 'boolean'
        ? data.readByAdmin
        : sender === 'admin',
  };
}

/**
 * Real-time listener for a logged-in player's own Support Chat history.
 */
export function subscribeToUserSupportMessages(
  userMobile: string,
  onData: (messages: SupportMessage[]) => void,
  onError?: (err: unknown) => void
) {
  const cleanMobile = userMobile.replace(/\D/g, '').slice(-10);
  if (!cleanMobile) {
    onData([]);
    return () => {};
  }
  const q = query(
    collection(db, 'support_messages'),
    where('userMobile', '==', cleanMobile),
    limit(150)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) =>
          normalizeSupportMessageDoc(d.id, d.data() as Record<string, unknown>)
        )
        .sort((a, b) => a.createdAt - b.createdAt);
      onData(list);
    },
    (err) => {
      if (!isPermissionDeniedError(err)) {
        reportFirestoreError(err, OperationType.LIST, 'support_messages');
      }
      onError?.(err);
    }
  );
}

/**
 * Real-time listener for Admin Support Tab: streams latest messages across all users.
 */
export function subscribeToAllSupportMessages(
  onData: (messages: SupportMessage[]) => void,
  onError?: (err: unknown) => void
) {
  const q = query(
    collection(db, 'support_messages'),
    orderBy('createdAt', 'desc'),
    limit(500)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) =>
          normalizeSupportMessageDoc(d.id, d.data() as Record<string, unknown>)
        )
        .sort((a, b) => a.createdAt - b.createdAt);
      onData(list);
    },
    (err) => {
      if (!isPermissionDeniedError(err)) {
        reportFirestoreError(err, OperationType.LIST, 'support_messages');
      }
      onError?.(err);
    }
  );
}

/**
 * Sends a support message (either player -> support or admin -> player) to `support_messages`.
 */
export async function sendSupportMessageInFirestore(params: {
  userMobile: string;
  userUid: string;
  userNickname: string;
  sender: SupportSender;
  text: string;
}): Promise<{ ok: boolean; message?: SupportMessage; error?: string }> {
  const cleanMobile = params.userMobile.replace(/\D/g, '').slice(-10);
  const trimmedText = params.text.trim().slice(0, 1000);
  if (!cleanMobile || cleanMobile.length !== 10) {
    return { ok: false, error: 'Invalid account mobile number.' };
  }
  if (!trimmedText) {
    return { ok: false, error: 'Please enter a message.' };
  }

  if (!auth.currentUser) {
    try {
      await ensureFirebaseAuthSession();
    } catch {
      // Proceed and let Firestore respond
    }
  }

  const now = getServerNowMs();
  const id = `sup-${cleanMobile}-${now}-${Math.random().toString(36).slice(2, 6)}`;
  const docPayload: SupportMessage = {
    id,
    userMobile: cleanMobile,
    userUid: params.userUid || cleanMobile.slice(-6),
    userNickname: params.userNickname.trim() || `Player_${cleanMobile.slice(-4)}`,
    sender: params.sender,
    text: trimmedText,
    createdAt: now,
    readByAdmin: params.sender === 'admin',
  };

  try {
    await withTimeout(setDoc(doc(db, 'support_messages', id), docPayload), 10000);
    return { ok: true, message: docPayload };
  } catch (error) {
    reportFirestoreError(error, OperationType.CREATE, `support_messages/${id}`);
    return {
      ok: false,
      error: formatFriendlyFirebaseError(
        error,
        'Could not send support message. Please check your connection and retry.'
      ),
    };
  }
}

/**
 * Marks unread user messages in a support thread as read by Admin.
 */
export async function markSupportMessagesReadInFirestore(
  messageIds: string[]
): Promise<boolean> {
  const uniqueIds = Array.from(new Set(messageIds.filter(Boolean))).slice(0, 100);
  if (uniqueIds.length === 0) return true;
  try {
    const batch = writeBatch(db);
    for (const msgId of uniqueIds) {
      batch.update(doc(db, 'support_messages', msgId), { readByAdmin: true });
    }
    await withTimeout(batch.commit(), 8000);
    return true;
  } catch (error) {
    if (!isPermissionDeniedError(error)) {
      reportFirestoreError(error, OperationType.UPDATE, 'support_messages');
    }
    return false;
  }
}

// ============================================================================
// DRAGON TIGER LIVE — REAL-TIME FIRESTORE SYNC, WALLET BETS & ADMIN OVERRIDE
// ============================================================================

const DT_DOC_ID = 'dragon_tiger';

function isValidDragonTigerSide(val: unknown): val is DragonTigerSide {
  return val === 'dragon' || val === 'tiger' || val === 'tie';
}

function sanitizeDragonTigerPresets(
  raw: unknown
): Record<string, DragonTigerSide> {
  if (!raw || typeof raw !== 'object') return {};
  const out: Record<string, DragonTigerSide> = {};
  const entries = Object.entries(raw as Record<string, unknown>)
    .filter(([k, v]) => typeof k === 'string' && k.length >= 8 && isValidDragonTigerSide(v))
    .sort(([a], [b]) => b.localeCompare(a))
    .slice(0, 12);
  for (const [k, v] of entries) {
    out[k] = v as DragonTigerSide;
  }
  return out;
}

function sanitizeDragonTigerHistory(raw: unknown): DragonTigerRoundResult[] {
  if (!Array.isArray(raw)) return [];
  const valid: DragonTigerRoundResult[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Partial<DragonTigerRoundResult>;
    if (
      typeof obj.period === 'string' &&
      obj.dragonCard &&
      obj.tigerCard &&
      isValidDragonTigerSide(obj.winner)
    ) {
      valid.push({
        period: obj.period,
        dragonCard: obj.dragonCard,
        tigerCard: obj.tigerCard,
        winner: obj.winner,
        timestamp: typeof obj.timestamp === 'number' ? obj.timestamp : Date.now(),
      });
    }
  }
  return valid
    .sort((a, b) => b.period.localeCompare(a.period))
    .slice(0, 30);
}

/**
 * Real-time subscription to Dragon Tiger round history + Admin forced overrides
 * from authorized `gameState/dragon_tiger` and `admin_presets/dragon_tiger`.
 */
export function subscribeToDragonTigerControl(
  onData: (state: DragonTigerControlState) => void
) {
  let gameStateForced: DragonTigerSide | null = null;
  let adminPresetForced: DragonTigerSide | null = null;
  let gameStatePresets: Record<string, DragonTigerSide> = {};
  let adminPresets: Record<string, DragonTigerSide> = {};
  let history: DragonTigerRoundResult[] = seedDragonTigerHistory(16);

  const emit = () => {
    onData({
      forcedResult: adminPresetForced ?? gameStateForced,
      periodPresets: { ...gameStatePresets, ...adminPresets },
      history: history.length > 0 ? history : seedDragonTigerHistory(16),
    });
  };

  const unsubGame = onSnapshot(
    doc(db, 'gameState', DT_DOC_ID),
    (snap) => {
      if (snap.exists()) {
        const d = snap.data() as Record<string, unknown>;
        gameStateForced = isValidDragonTigerSide(d.forcedResult)
          ? d.forcedResult
          : null;
        gameStatePresets = sanitizeDragonTigerPresets(d.periodPresets);
        const parsedHistory = sanitizeDragonTigerHistory(d.history);
        if (parsedHistory.length > 0) {
          history = parsedHistory;
        }
      }
      emit();
    },
    () => {
      emit();
    }
  );

  const unsubAdmin = onSnapshot(
    doc(db, 'admin_presets', DT_DOC_ID),
    (snap) => {
      if (snap.exists()) {
        const d = snap.data() as Record<string, unknown>;
        adminPresetForced = isValidDragonTigerSide(d.preset) ? d.preset : null;
        adminPresets = sanitizeDragonTigerPresets(d.periodPresets);
      } else {
        adminPresetForced = null;
        adminPresets = {};
      }
      emit();
    },
    () => {
      // Silently ignore if admin_presets is restricted for standard users
    }
  );

  return () => {
    unsubGame();
    unsubAdmin();
  };
}

/**
 * Real-time listener for a player's Dragon Tiger bets (`bets` collection filtered to `mode === 'dragon_tiger'`).
 */
export function subscribeToDragonTigerUserBets(
  mobile: string,
  onData: (bets: DragonTigerBet[]) => void
) {
  const clean = mobile.replace(/\D/g, '').slice(-10);
  const q = query(
    collection(db, 'bets'),
    where('userId', '==', clean),
    limit(150)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => d.data() as Partial<DragonTigerBet>)
        .filter(
          (b): b is DragonTigerBet =>
            Boolean(b) &&
            (b.mode === 'dragon_tiger' || b.gameType === 'dragon_tiger') &&
            isValidDragonTigerSide(b.side)
        )
        .sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));
      onData(list);
    },
    () => {
      // Silently ignore background listener errors
    }
  );
}

/**
 * Real-time listener for all recent Dragon Tiger bets (for Admin live round volume breakdown).
 */
export function subscribeToAllDragonTigerBets(
  onData: (bets: DragonTigerBet[]) => void
) {
  const q = query(collection(db, 'bets'), orderBy('createdAt', 'desc'), limit(250));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => d.data() as Partial<DragonTigerBet>)
        .filter(
          (b): b is DragonTigerBet =>
            Boolean(b) &&
            (b.mode === 'dragon_tiger' || b.gameType === 'dragon_tiger') &&
            isValidDragonTigerSide(b.side)
        );
      onData(list);
    },
    () => {
      // Silently ignore background listener errors
    }
  );
}

/**
 * Admin-only override for Dragon Tiger: force Dragon, Tiger, Tie, or reset to Auto (null).
 */
export async function setDragonTigerPresetInFirestore(params: {
  periodId: string;
  side: DragonTigerSide | null;
  isCurrentPeriod: boolean;
  adminMobile: string;
}): Promise<{ ok: boolean; error?: string }> {
  const cleanAdmin = params.adminMobile.replace(/\D/g, '').slice(-10);
  if (!isConfiguredAdminMobile(cleanAdmin)) {
    return { ok: false, error: 'Unauthorized: admin privileges required.' };
  }
  const now = getServerNowMs();

  try {
    await withTimeout(
      runTransaction(db, async (tx) => {
        const gsRef = doc(db, 'gameState', DT_DOC_ID);
        const apRef = doc(db, 'admin_presets', DT_DOC_ID);

        const [gsSnap, apSnap] = await Promise.all([tx.get(gsRef), tx.get(apRef)]);
        const gsData = gsSnap.exists() ? (gsSnap.data() as Record<string, unknown>) : {};
        const apData = apSnap.exists() ? (apSnap.data() as Record<string, unknown>) : {};

        const mergedPresets: Record<string, DragonTigerSide> = {
          ...sanitizeDragonTigerPresets(gsData.periodPresets),
          ...sanitizeDragonTigerPresets(apData.periodPresets),
        };

        if (params.side === null) {
          delete mergedPresets[params.periodId];
        } else {
          mergedPresets[params.periodId] = params.side;
        }

        const nextForced: DragonTigerSide | null = params.isCurrentPeriod
          ? params.side
          : isValidDragonTigerSide(gsData.forcedResult)
          ? gsData.forcedResult
          : null;

        tx.set(
          gsRef,
          {
            mode: DT_DOC_ID,
            forcedResult: nextForced,
            periodPresets: mergedPresets,
            updatedAt: now,
            updatedBy: cleanAdmin,
          },
          { merge: true }
        );

        tx.set(
          apRef,
          {
            mode: DT_DOC_ID,
            preset: nextForced,
            periodPresets: mergedPresets,
            updatedAt: now,
            updatedBy: cleanAdmin,
          },
          { merge: true }
        );
      }),
      10000
    );
    return { ok: true };
  } catch (error) {
    reportFirestoreError(error, OperationType.WRITE, 'admin_presets/dragon_tiger');
    return {
      ok: false,
      error: formatFriendlyFirebaseError(
        error,
        'Could not save Dragon Tiger override. Please retry.'
      ),
    };
  }
}

/**
 * Atomic Dragon Tiger bet placement:
 * - Verifies balance & active status
 * - Deducts stake from `users/{mobile}.balance`
 * - Increments `completedWager` and `totalWagered`
 * - Writes pending bet in `bets` (`mode: 'dragon_tiger'`)
 * - Logs `'bet'` entry in `transactions`
 */
export async function placeDragonTigerBetInFirestore(params: {
  userMobile: string;
  period: string;
  side: DragonTigerSide;
  amount: number;
}): Promise<{ ok: boolean; error?: string; bet?: DragonTigerBet; balanceAfter?: number }> {
  const cleanMobile = params.userMobile.replace(/\D/g, '').slice(-10);
  const amount = roundCurrency(params.amount);

  if (cleanMobile.length !== 10) {
    return { ok: false, error: 'Please log in to place a bet.' };
  }
  if (!Number.isFinite(amount) || amount < 10) {
    return { ok: false, error: 'Minimum bet amount is ₹10.' };
  }
  if (amount > 500000) {
    return { ok: false, error: 'Maximum bet amount per tap is ₹5,00,000.' };
  }

  const periodInfo = getDragonTigerPeriodInfo(getServerNowMs());
  if (periodInfo.phase !== 'betting' || periodInfo.period !== params.period) {
    return { ok: false, error: 'Betting closed — dealing cards for this round.' };
  }

  const now = getServerNowMs();
  const betId = `dt-${cleanMobile}-${params.period}-${now}-${Math.random()
    .toString(36)
    .slice(2, 6)}`;
  const orderNumber = `DT${params.period.slice(-6)}${String(now).slice(-5)}`;
  const sideLabel =
    params.side === 'dragon' ? 'Dragon' : params.side === 'tiger' ? 'Tiger' : 'Tie';

  try {
    let createdBet: DragonTigerBet | undefined;
    let finalBalance = 0;

    await withTimeout(
      runTransaction(db, async (tx) => {
        const userRef = doc(db, 'users', cleanMobile);
        const userSnap = await tx.get(userRef);
        if (!userSnap.exists()) {
          throw new Error('Account not found.');
        }
        const userData = userSnap.data() as UserAccount;
        if (userData.status === 'blocked') {
          throw new Error('Your account is blocked.');
        }
        const currentBalance = roundCurrency(Number(userData.balance) || 0);
        if (currentBalance < amount) {
          throw new Error('Insufficient wallet balance.');
        }

        const balanceAfter = roundCurrency(currentBalance - amount);
        const prevCompletedWager = roundCurrency(Number(userData.completedWager) || 0);
        const prevTotalWagered = roundCurrency(Number(userData.totalWagered) || 0);
        finalBalance = balanceAfter;

        tx.update(userRef, {
          balance: balanceAfter,
          completedWager: roundCurrency(prevCompletedWager + amount),
          totalWagered: roundCurrency(prevTotalWagered + amount),
          updatedAt: serverTimestamp(),
        });

        const betDoc: DragonTigerBet = {
          id: betId,
          userId: cleanMobile,
          mode: 'dragon_tiger',
          gameType: 'dragon_tiger',
          orderNumber,
          period: params.period,
          side: params.side,
          amount,
          status: 'pending',
          payout: 0,
          netProfit: -amount,
          createdAt: now,
        };
        createdBet = betDoc;
        tx.set(doc(db, 'bets', betId), betDoc);

        const txId = `tx-dtbet-${cleanMobile}-${now}-${Math.random()
          .toString(36)
          .slice(2, 6)}`;
        const txDoc: WalletTransaction = {
          id: txId,
          userId: cleanMobile,
          type: 'bet',
          amount: -amount,
          balanceAfter,
          title: `Dragon Tiger Bet • ${sideLabel}`,
          subtitle: `Period ${params.period} • Order ${orderNumber}`,
          timestamp: now,
        };
        tx.set(doc(db, 'transactions', txId), txDoc);
      }),
      10000
    );

    return { ok: true, bet: createdBet, balanceAfter: finalBalance };
  } catch (error) {
    const msg =
      error instanceof Error &&
      (error.message.includes('Insufficient') ||
        error.message.includes('blocked') ||
        error.message.includes('Account not found'))
        ? error.message
        : formatFriendlyFirebaseError(error, 'Could not place Dragon Tiger bet. Please retry.');
    return { ok: false, error: msg };
  }
}

/**
 * Atomic Dragon Tiger round roll & settlement for a period:
 * - Ensures all devices receive the exact same Dragon & Tiger cards (saved in `gameState/dragon_tiger.history`)
 * - Respects Admin forced override (`dragon` / `tiger` / `tie`) if set for that period
 * - Atomically settles all pending Dragon Tiger bets for `userMobile` in `period`
 * - Credits payouts (2x Dragon/Tiger, 50% Tie refund, 9x Tie) and logs `'win'` / `'refund'` transactions
 */
export async function settleDragonTigerRoundInFirestore(params: {
  period: string;
  userMobile: string;
}): Promise<{
  ok: boolean;
  result?: DragonTigerRoundResult;
  totalBet: number;
  totalPayout: number;
  netProfit: number;
  settledCount: number;
}> {
  const cleanMobile = params.userMobile.replace(/\D/g, '').slice(-10);
  const now = getServerNowMs();

  try {
    // Query this player's pending bets for the period before entering transaction
    let pendingBetIds: string[] = [];
    if (cleanMobile.length === 10) {
      const q = query(
        collection(db, 'bets'),
        where('userId', '==', cleanMobile),
        limit(120)
      );
      const snap = await withTimeout(getDocs(q), 8000);
      pendingBetIds = snap.docs
        .filter((d) => {
          const data = d.data() as Partial<DragonTigerBet>;
          return (
            (data.mode === 'dragon_tiger' || data.gameType === 'dragon_tiger') &&
            data.period === params.period &&
            data.status === 'pending'
          );
        })
        .map((d) => d.id);
    }

    let officialResult: DragonTigerRoundResult | undefined;
    let totalBet = 0;
    let totalPayout = 0;
    let totalNet = 0;
    let settledCount = 0;

    await withTimeout(
      runTransaction(db, async (tx) => {
        const gsRef = doc(db, 'gameState', DT_DOC_ID);
        const apRef = doc(db, 'admin_presets', DT_DOC_ID);
        const userRef = cleanMobile.length === 10 ? doc(db, 'users', cleanMobile) : null;

        const [gsSnap, apSnap, userSnap, ...betSnaps] = await Promise.all([
          tx.get(gsRef),
          tx.get(apRef).catch(() => null),
          userRef ? tx.get(userRef) : Promise.resolve(null),
          ...pendingBetIds.map((id) => tx.get(doc(db, 'bets', id))),
        ]);

        const gsData = gsSnap.exists() ? (gsSnap.data() as Record<string, unknown>) : {};
        const apData =
          apSnap && apSnap.exists() ? (apSnap.data() as Record<string, unknown>) : {};

        const existingHistory = sanitizeDragonTigerHistory(gsData.history);
        const alreadyRolled = existingHistory.find((r) => r.period === params.period);

        if (alreadyRolled) {
          officialResult = alreadyRolled;
        } else {
          const gsPresets = sanitizeDragonTigerPresets(gsData.periodPresets);
          const apPresets = sanitizeDragonTigerPresets(apData.periodPresets);
          const periodOverride = apPresets[params.period] ?? gsPresets[params.period];
          const globalForced = isValidDragonTigerSide(apData.preset)
            ? apData.preset
            : isValidDragonTigerSide(gsData.forcedResult)
            ? gsData.forcedResult
            : null;
          const forcedSide = periodOverride ?? globalForced;

          officialResult = generateDragonTigerRound(params.period, now, forcedSide);

          const nextHistory = [
            officialResult,
            ...existingHistory.filter((r) => r.period !== params.period),
          ]
            .sort((a, b) => b.period.localeCompare(a.period))
            .slice(0, 30);

          const currentDtPeriod = getDragonTigerPeriodInfo(now).period;
          const isCurrentOrNewerRound = params.period >= currentDtPeriod;

          const remainingPresets = { ...gsPresets };
          delete remainingPresets[params.period];

          tx.set(
            gsRef,
            {
              mode: DT_DOC_ID,
              history: nextHistory,
              ...(isCurrentOrNewerRound ? { forcedResult: null } : {}),
              periodPresets: remainingPresets,
              ...(isCurrentOrNewerRound ? { lastSettledPeriod: params.period } : {}),
              updatedAt: now,
            },
            { merge: true }
          );
        }

        // Settle this player's pending bets for this period
        if (userRef && userSnap && userSnap.exists() && officialResult) {
          const userData = userSnap.data() as UserAccount;
          let runningBalance = roundCurrency(Number(userData.balance) || 0);
          let balanceChanged = false;

          for (const bSnap of betSnaps) {
            if (!bSnap.exists()) continue;
            const b = bSnap.data() as DragonTigerBet;
            if (b.status !== 'pending' || b.period !== params.period) continue;

            const evalRes = evaluateDragonTigerBet(
              b.side,
              b.amount,
              officialResult.winner
            );

            totalBet = roundCurrency(totalBet + b.amount);
            totalPayout = roundCurrency(totalPayout + evalRes.payout);
            totalNet = roundCurrency(totalNet + evalRes.netProfit);
            settledCount += 1;

            tx.update(bSnap.ref, {
              status: evalRes.status,
              payout: evalRes.payout,
              netProfit: evalRes.netProfit,
              dragonCard: officialResult.dragonCard,
              tigerCard: officialResult.tigerCard,
              winner: officialResult.winner,
            });

            if (evalRes.payout > 0) {
              runningBalance = roundCurrency(runningBalance + evalRes.payout);
              balanceChanged = true;

              const txId = `tx-dtwin-${cleanMobile}-${b.id.slice(-8)}-${now}`;
              const winnerLabel =
                officialResult.winner === 'dragon'
                  ? 'Dragon'
                  : officialResult.winner === 'tiger'
                  ? 'Tiger'
                  : 'Tie';
              const txDoc: WalletTransaction = {
                id: txId,
                userId: cleanMobile,
                type: evalRes.status === 'refund' ? 'refund' : 'win',
                amount: evalRes.payout,
                balanceAfter: runningBalance,
                title:
                  evalRes.status === 'refund'
                    ? 'Dragon Tiger Tie Refund (50%)'
                    : `Dragon Tiger Win • ${winnerLabel}`,
                subtitle: `Period ${params.period} • D:${officialResult.dragonCard.label}${officialResult.dragonCard.symbol} vs T:${officialResult.tigerCard.label}${officialResult.tigerCard.symbol}`,
                timestamp: now,
              };
              tx.set(doc(db, 'transactions', txId), txDoc);
            }
          }

          if (balanceChanged) {
            tx.update(userRef, {
              balance: runningBalance,
              updatedAt: serverTimestamp(),
            });
          }
        }
      }),
      10000
    );

    return {
      ok: true,
      result: officialResult,
      totalBet,
      totalPayout,
      netProfit: totalNet,
      settledCount,
    };
  } catch {
    // Graceful fallback if offline
    return {
      ok: false,
      result: generateDragonTigerRound(params.period, now, null),
      totalBet: 0,
      totalPayout: 0,
      netProfit: 0,
      settledCount: 0,
    };
  }
}


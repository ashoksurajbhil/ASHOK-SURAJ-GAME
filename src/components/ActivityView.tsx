import React, { useState, useMemo, useRef } from 'react';
import {
  Gift,
  CalendarCheck,
  Trophy,
  CheckCircle2,
  Sparkles,
  Flame,
  Users,
  Repeat,
  Coins,
  Crown,
  ShieldCheck,
  ChevronRight,
  X,
  FileText,
  ArrowRight,
} from 'lucide-react';
import {
  ActivityState,
  Language,
  SiteConfig,
  UserAccount,
  UserBet,
} from '../types/game';
import {
  DAILY_MISSIONS_CATALOG,
  formatINR,
  getIstDateKey,
  getServerNowMs,
  getYesterdayIstDateKey,
  isBetWin,
  roundCurrency,
} from '../utils/gameLogic';
import { DEFAULT_PROMO_CONFIG, sanitizePromoConfig } from '../services/firestoreSync';

interface ActivityViewProps {
  currentUser: UserAccount;
  activity: ActivityState;
  userBets: UserBet[];
  siteConfig: SiteConfig;
  nowMs?: number;
  language: Language;
  onClaimCheckIn: () => Promise<void> | void;
  onClaimMission: (
    missionId: string,
    reward: number,
    title: string
  ) => Promise<void> | void;
  onOpenDeposit?: () => void;
  onOpenFirstDepositModal?: () => void;
  onNavigatePromotion?: () => void;
  onNavigateHome?: () => void;
}

type OfferBannerId =
  | 'first_deposit'
  | 'daily_reload'
  | 'wager_rebate'
  | 'attendance_7d'
  | 'refer_commission'
  | 'win_streak'
  | 'vip_salary'
  | 'fast_withdrawal';

interface OfferDetailData {
  id: OfferBannerId;
  tag: string;
  title: string;
  subtitle: string;
  rewardPill: string;
  pillVariant: 'gold' | 'light';
  gradient: string;
  iconBg: string;
  icon: React.ReactNode;
  progressLabel: string;
  progressCurrent: number;
  progressTarget: number;
  progressText: string;
  tableHeaders: [string, string, string];
  tableRows: Array<[string, string, string]>;
  terms: string[];
  ctaLabel: string;
  ctaAction: () => void;
}

const VIP_TIERS = [
  { level: 'VIP 1', wagerReq: 10000, levelUpBonus: 68, monthlySalary: 188 },
  { level: 'VIP 2', wagerReq: 50000, levelUpBonus: 188, monthlySalary: 588 },
  { level: 'VIP 3', wagerReq: 150000, levelUpBonus: 588, monthlySalary: 1288 },
  { level: 'VIP 4', wagerReq: 400000, levelUpBonus: 1288, monthlySalary: 2888 },
  { level: 'VIP 5', wagerReq: 1000000, levelUpBonus: 2888, monthlySalary: 6888 },
  { level: 'VIP 6', wagerReq: 2500000, levelUpBonus: 5888, monthlySalary: 12888 },
  { level: 'VIP 7', wagerReq: 6000000, levelUpBonus: 12888, monthlySalary: 25888 },
  { level: 'VIP 8', wagerReq: 15000000, levelUpBonus: 28888, monthlySalary: 58888 },
] as const;

function formatStreakList(streaks: number[]): string {
  if (streaks.length === 0) return '5, 8, or 12';
  if (streaks.length === 1) return String(streaks[0]);
  if (streaks.length === 2) return `${streaks[0]} or ${streaks[1]}`;
  return `${streaks.slice(0, -1).join(', ')}, or ${streaks[streaks.length - 1]}`;
}

export const ActivityView: React.FC<ActivityViewProps> = ({
  currentUser,
  activity,
  userBets,
  siteConfig,
  nowMs,
  onClaimCheckIn,
  onClaimMission,
  onOpenDeposit,
  onOpenFirstDepositModal,
  onNavigatePromotion,
  onNavigateHome,
}) => {
  const [claimingCheckIn, setClaimingCheckIn] = useState(false);
  const [claimingMissionId, setClaimingMissionId] = useState<string | null>(null);
  const [selectedBannerId, setSelectedBannerId] = useState<OfferBannerId | null>(null);
  const checkInLockRef = useRef(false);
  const missionLockRef = useRef(false);

  const promo = useMemo(
    () =>
      siteConfig.promoConfig
        ? sanitizePromoConfig(siteConfig.promoConfig)
        : DEFAULT_PROMO_CONFIG,
    [siteConfig.promoConfig]
  );

  const checkInRewards = promo.checkInRewards;
  const sortedFirstDepositSlabs = useMemo(
    () => [...promo.firstDepositSlabs].sort((a, b) => a.target - b.target),
    [promo.firstDepositSlabs]
  );
  const maxFirstDepositBonus = useMemo(
    () => sortedFirstDepositSlabs.reduce((max, s) => Math.max(max, s.bonus), 0),
    [sortedFirstDepositSlabs]
  );
  const sortedWagerRebateSlabs = useMemo(
    () => [...promo.wagerRebateSlabs].sort((a, b) => a.wagerTarget - b.wagerTarget),
    [promo.wagerRebateSlabs]
  );
  const maxWagerCashback = useMemo(
    () => sortedWagerRebateSlabs.reduce((max, s) => Math.max(max, s.cashback), 0),
    [sortedWagerRebateSlabs]
  );
  const sortedWinStreakSlabs = useMemo(
    () => [...promo.winStreakSlabs].sort((a, b) => a.streak - b.streak),
    [promo.winStreakSlabs]
  );
  const maxStreakReward = useMemo(
    () => sortedWinStreakSlabs.reduce((max, s) => Math.max(max, s.reward), 0),
    [sortedWinStreakSlabs]
  );
  const totalCommissionRate = useMemo(
    () =>
      roundCurrency(
        (promo.levelCommissions[0] ?? 0) +
          (promo.levelCommissions[1] ?? 0) +
          (promo.levelCommissions[2] ?? 0)
      ),
    [promo.levelCommissions]
  );

  const syncedNow = nowMs ?? getServerNowMs();
  const todayStr = getIstDateKey(syncedNow);
  const yesterdayStr = getYesterdayIstDateKey(syncedNow);

  const alreadyCheckedIn =
    Boolean(activity.lastCheckInDate) && activity.lastCheckInDate! >= todayStr;
  const streakIsActive =
    activity.lastCheckInDate === todayStr || activity.lastCheckInDate === yesterdayStr;
  const effectiveStreak = streakIsActive
    ? Math.min(Math.max(activity.checkInStreak, 0), 7)
    : 0;

  const nextDayIndex = alreadyCheckedIn
    ? effectiveStreak >= 7
      ? 0
      : effectiveStreak
    : effectiveStreak >= 7
    ? 0
    : effectiveStreak;
  const nextReward = checkInRewards[nextDayIndex] ?? checkInRewards[0] ?? 18;
  const day7Reward = checkInRewards[6] ?? 588;

  // Live IST bet stats + lifetime wager & best consecutive win streak
  const { todayBets, todayWins, todayWager, totalLifetimeWager, bestWinStreak } =
    useMemo(() => {
      let betsCount = 0;
      let winsCount = 0;
      let wagerToday = 0;
      let lifetimeWager = 0;
      let curStreak = 0;
      let maxStreak = 0;

      const chronoBets = [...userBets].sort((a, b) => a.createdAt - b.createdAt);
      for (const b of chronoBets) {
        lifetimeWager += b.totalAmount;
        if (getIstDateKey(b.createdAt) === todayStr) {
          betsCount += 1;
          wagerToday += b.totalAmount;
          if (isBetWin(b.status)) {
            winsCount += 1;
          }
        }
        if (b.status !== 'pending') {
          if (isBetWin(b.status)) {
            curStreak += 1;
            if (curStreak > maxStreak) maxStreak = curStreak;
          } else {
            curStreak = 0;
          }
        }
      }
      return {
        todayBets: betsCount,
        todayWins: winsCount,
        todayWager: roundCurrency(wagerToday),
        totalLifetimeWager: roundCurrency(lifetimeWager),
        bestWinStreak: maxStreak,
      };
    }, [userBets, todayStr]);

  const missions = DAILY_MISSIONS_CATALOG.map((def) => {
    let progress = 0;
    if (def.id === 'first_bet') progress = Math.min(todayBets, def.target);
    else if (def.id === 'bet_5') progress = Math.min(todayBets, def.target);
    else if (def.id === 'first_win') progress = Math.min(todayWins, def.target);
    else if (def.id === 'wager_1000') progress = Math.min(todayWager, def.target);
    return { ...def, progress };
  });

  const claimedTodayIds = activity.claimedMissions[todayStr] ?? [];

  const handleCheckInClick = async () => {
    if (alreadyCheckedIn || claimingCheckIn || checkInLockRef.current) return;
    checkInLockRef.current = true;
    setClaimingCheckIn(true);
    try {
      await onClaimCheckIn();
    } finally {
      checkInLockRef.current = false;
      setClaimingCheckIn(false);
    }
  };

  const handleMissionClaimClick = async (
    missionId: string,
    reward: number,
    title: string
  ) => {
    if (claimingMissionId || missionLockRef.current) return;
    missionLockRef.current = true;
    setClaimingMissionId(missionId);
    try {
      await onClaimMission(missionId, reward, title);
    } finally {
      missionLockRef.current = false;
      setClaimingMissionId(null);
    }
  };

  const userDeposited = Math.max(0, Number(currentUser.totalDeposited) || 0);
  const userRequiredWager = Math.max(0, Number(currentUser.requiredWager) || 0);
  const brandName = siteConfig.siteName?.trim() || 'ASHOK SURAJ GAME';

  const nextDepositTarget =
    sortedFirstDepositSlabs.find((s) => userDeposited < s.target)?.target ??
    sortedFirstDepositSlabs[sortedFirstDepositSlabs.length - 1]?.target ??
    1000;
  const nextRebateTarget =
    sortedWagerRebateSlabs.find((s) => todayWager < s.wagerTarget)?.wagerTarget ??
    sortedWagerRebateSlabs[sortedWagerRebateSlabs.length - 1]?.wagerTarget ??
    5000;
  const nextStreakTarget =
    sortedWinStreakSlabs.find((s) => bestWinStreak < s.streak)?.streak ??
    sortedWinStreakSlabs[sortedWinStreakSlabs.length - 1]?.streak ??
    5;
  const nextVipTier =
    VIP_TIERS.find((v) => totalLifetimeWager < v.wagerReq) ??
    VIP_TIERS[VIP_TIERS.length - 1];

  // 8 Professionally Styled & Aligned Executive Promotional Offer Banners
  const offerBanners: OfferDetailData[] = [
    {
      id: 'first_deposit',
      tag: 'NEW MEMBER • ONE-TIME',
      title: 'First Deposit Welcome Bonus',
      subtitle: `Deposit once & unlock extra bonus up to ₹${maxFirstDepositBonus.toLocaleString('en-IN')}`,
      rewardPill: `Up to ₹${maxFirstDepositBonus.toLocaleString('en-IN')}`,
      pillVariant: 'gold',
      gradient: 'from-[#8E0E1A] via-[#C61A26] to-[#E53935]',
      iconBg: 'bg-amber-300/20 border-amber-200/35 text-amber-200',
      icon: <Gift className="w-5 h-5" />,
      progressLabel: 'First Deposit Qualification Progress',
      progressCurrent: Math.min(userDeposited, nextDepositTarget),
      progressTarget: nextDepositTarget,
      progressText: currentUser.firstDepositBonusClaimed
        ? 'Claimed ✓'
        : `₹${Math.min(userDeposited, nextDepositTarget).toLocaleString(
            'en-IN'
          )} / ₹${nextDepositTarget.toLocaleString('en-IN')}`,
      tableHeaders: ['First Deposit', 'Bonus Credit', 'Wager Rule'],
      tableRows: sortedFirstDepositSlabs.map((s) => [
        `₹${s.target.toLocaleString('en-IN')}+`,
        `+ ₹${s.bonus.toLocaleString('en-IN')}`,
        `${s.wagerMultiplier}x Wager`,
      ]),
      terms: [
        `Valid exclusively on a player's very first approved deposit on ${brandName}.`,
        'Each registered mobile number, bank account, UPI ID, and device is eligible to claim this one-time welcome reward once.',
        'The highest qualifying bonus slab is automatically calculated and credited to your wallet immediately upon Admin deposit approval.',
        'A separate transaction entry labeled "Extra First Deposit Bonus" is recorded in your Wallet Ledger for full transparency.',
        'Bonus funds carry the specified wager turnover multiplier (default 1x) before withdrawal eligibility.',
        'Splitting one deposit into multiple smaller transactions does not combine or stack first-deposit tiers.',
        'Any duplicate-account abuse or invalid UTR submissions will result in immediate bonus forfeiture and account review.',
        `${brandName} reserves the right to adjust promotional slab amounts live via official platform settings.`,
      ],
      ctaLabel: 'View First Deposit Slabs / Deposit',
      ctaAction: () => {
        setSelectedBannerId(null);
        if (onOpenFirstDepositModal) {
          onOpenFirstDepositModal();
        } else if (onOpenDeposit) {
          onOpenDeposit();
        }
      },
    },
    {
      id: 'daily_reload',
      tag: `EVERY RECHARGE • ${promo.dailyReloadPercent}% EXTRA`,
      title: 'Daily Reload Deposit Bonus',
      subtitle: `Get ${promo.dailyReloadPercent}% instant bonus on every daily deposit`,
      rewardPill: `Max ₹${promo.dailyReloadMax.toLocaleString('en-IN')}`,
      pillVariant: 'light',
      gradient: 'from-[#065F46] via-[#047857] to-[#059669]',
      iconBg: 'bg-emerald-200/20 border-emerald-200/35 text-emerald-100',
      icon: <Repeat className="w-5 h-5" />,
      progressLabel: 'Cumulative Approved Deposits',
      progressCurrent: Math.min(userDeposited, 10000),
      progressTarget: 10000,
      progressText: `₹${userDeposited.toLocaleString('en-IN')} Deposited`,
      tableHeaders: [
        'Deposit Example',
        `Reload (${promo.dailyReloadPercent}%)`,
        'Bonus Credited',
      ],
      tableRows: [500, 2000, 5000, 20000].map((amt) => {
        const calc = Math.min(
          promo.dailyReloadMax,
          roundCurrency((amt * promo.dailyReloadPercent) / 100)
        );
        return [
          `₹${amt.toLocaleString('en-IN')}`,
          `${promo.dailyReloadPercent}%`,
          `+ ₹${calc.toLocaleString('en-IN')}`,
        ];
      }),
      terms: [
        'Automatically active on every approved deposit made after your one-time First Deposit Welcome Bonus has been claimed.',
        `Each qualifying recharge earns ${promo.dailyReloadPercent}% instant bonus capped at ₹${promo.dailyReloadMax.toLocaleString('en-IN')} per transaction.`,
        'Reload bonus is auto-calculated and credited simultaneously with your deposit principal when Admin verifies the UTR.',
        'All reload bonuses carry a simple 1x wagering turnover requirement on WinGo rounds before withdrawal.',
        'Deposits must be completed using the official in-app UPI ID or verified payment QR code.',
        'Invalid, duplicate, or reversed UTR references are rejected and do not earn reload rewards.',
        'Every Daily Reload Bonus credit is logged separately inside your Wallet Ledger for clear tracking.',
        'Platform fair-play policies apply to all reload bonus credits and associated gameplay.',
      ],
      ctaLabel: 'Deposit Now & Get Reload Bonus',
      ctaAction: () => {
        setSelectedBannerId(null);
        onOpenDeposit?.();
      },
    },
    {
      id: 'wager_rebate',
      tag: 'DAILY CASHBACK • AUTO REBATE',
      title: 'Daily Wager Turnover Rebate',
      subtitle: 'Play WinGo daily & claim guaranteed turnover cashback',
      rewardPill: `Up to ₹${maxWagerCashback.toLocaleString('en-IN')}`,
      pillVariant: 'gold',
      gradient: 'from-[#1E3A8A] via-[#1D4ED8] to-[#0284C7]',
      iconBg: 'bg-sky-200/20 border-sky-200/35 text-sky-100',
      icon: <Coins className="w-5 h-5" />,
      progressLabel: "Today's IST Wager Turnover",
      progressCurrent: Math.min(todayWager, nextRebateTarget),
      progressTarget: nextRebateTarget,
      progressText: `₹${todayWager.toLocaleString('en-IN')} / ₹${nextRebateTarget.toLocaleString('en-IN')}`,
      tableHeaders: ['Daily Wager Target', 'Cashback Rebate', 'Wager Rule'],
      tableRows: sortedWagerRebateSlabs.map((s) => [
        `₹${s.wagerTarget.toLocaleString('en-IN')}+`,
        `+ ₹${s.cashback.toLocaleString('en-IN')}`,
        '1x Wager',
      ]),
      terms: [
        'Counts all settled WinGo 30s, 1m, 3m, and 5m wagers placed within a single IST calendar day (00:00–23:59 IST).',
        'Both winning and losing settled tickets contribute 100% toward your daily turnover target.',
        'Cashback rewards are tiered according to the highest turnover slab achieved before midnight IST.',
        'Opposite-side hedging on the same period (e.g., equal Red & Green or Big & Small bets) is excluded from turnover volume.',
        'Tickets created before midnight IST count toward that calendar day once officially settled.',
        'Credited turnover rebate bonuses carry a standard 1x wagering requirement prior to withdrawal.',
        'Live daily wager progress updates automatically in real time as your WinGo rounds settle.',
        'Any automated betting scripts or multi-account collusion will void daily rebate eligibility.',
      ],
      ctaLabel: 'Play WinGo & Build Turnover',
      ctaAction: () => {
        setSelectedBannerId(null);
        onNavigateHome?.();
      },
    },
    {
      id: 'attendance_7d',
      tag: 'DAILY CHECK-IN • 7-DAY STREAK',
      title: '7-Day Consecutive Attendance',
      subtitle: 'Log in 7 days in a row for escalating cash rewards',
      rewardPill: `Day 7 ₹${day7Reward.toLocaleString('en-IN')}`,
      pillVariant: 'gold',
      gradient: 'from-[#92400E] via-[#B45309] to-[#D97706]',
      iconBg: 'bg-amber-200/20 border-amber-200/35 text-amber-100',
      icon: <CalendarCheck className="w-5 h-5" />,
      progressLabel: 'Current Consecutive Check-In Streak',
      progressCurrent: effectiveStreak,
      progressTarget: 7,
      progressText: `${effectiveStreak} / 7 Days Completed`,
      tableHeaders: ['Attendance Day', 'Instant Reward', 'Status'],
      tableRows: checkInRewards.map((amt, idx) => [
        `Day ${idx + 1}`,
        `+ ₹${amt.toLocaleString('en-IN')}`,
        idx < effectiveStreak
          ? 'Claimed ✓'
          : idx === nextDayIndex && !alreadyCheckedIn
          ? 'Ready Today'
          : 'Upcoming',
      ]),
      terms: [
        'Sign in once per IST calendar day (00:00–23:59 IST) and tap "Check In Today" on the Attendance card above.',
        'Consecutive daily check-ins unlock progressively higher rewards from Day 1 through the Day 7 Jackpot.',
        'Missing a calendar day resets the consecutive attendance counter back to Day 1 on your next check-in.',
        'After completing Day 7, the streak smoothly begins a fresh 7-day reward cycle on the following day.',
        'Every check-in reward is atomically credited to your Main Wallet balance and recorded in your Wallet Ledger.',
        'Each registered account and device may claim only one check-in reward per IST day.',
        'Attendance rewards carry a standard 1x gameplay turnover requirement before withdrawal.',
        'Daily reward amounts stay synchronized live with official platform Admin settings.',
      ],
      ctaLabel: alreadyCheckedIn
        ? 'Checked In Today ✓'
        : `Check In Today (+₹${nextReward})`,
      ctaAction: () => {
        setSelectedBannerId(null);
        if (!alreadyCheckedIn) {
          void handleCheckInClick();
        }
      },
    },
    {
      id: 'refer_commission',
      tag: 'AGENT PARTNER • LIFETIME INCOME',
      title: 'Refer & Earn + 3-Level Commission',
      subtitle: `Earn ₹${promo.referralBonusPerUser.toLocaleString('en-IN')} per active invite + ${promo.levelCommissions[0]}% / ${promo.levelCommissions[1]}% / ${promo.levelCommissions[2]}% team commission`,
      rewardPill: `₹${promo.referralBonusPerUser.toLocaleString('en-IN')} + ${totalCommissionRate}%`,
      pillVariant: 'light',
      gradient: 'from-[#4C1D95] via-[#6D28D9] to-[#7C3AED]',
      iconBg: 'bg-purple-200/20 border-purple-200/35 text-purple-100',
      icon: <Users className="w-5 h-5" />,
      progressLabel: 'Total Commission Wallet Earned',
      progressCurrent: Math.min(
        Math.round(activity.totalCommissionEarned ?? 0),
        Math.max(500, promo.referralBonusPerUser * 5)
      ),
      progressTarget: Math.max(500, promo.referralBonusPerUser * 5),
      progressText: `₹${roundCurrency(activity.totalCommissionEarned ?? 0).toLocaleString('en-IN')} Earned`,
      tableHeaders: ['Team Level', 'Commission Rate', 'Reward Type'],
      tableRows: [
        [
          'Direct Invite',
          `₹${promo.referralBonusPerUser.toLocaleString('en-IN')}`,
          'Per Active User',
        ],
        ['Level 1 Team', `${promo.levelCommissions[0]}%`, 'Bet Volume Rebate'],
        ['Level 2 Team', `${promo.levelCommissions[1]}%`, 'Bet Volume Rebate'],
        ['Level 3 Team', `${promo.levelCommissions[2]}%`, 'Bet Volume Rebate'],
      ],
      terms: [
        'Share your unique invitation link, referral code, or Official Website QR from the Promotion tab.',
        `Earn ₹${promo.referralBonusPerUser.toLocaleString('en-IN')} referral reward for every valid new player who registers with your invite code and becomes active.`,
        `Earn ongoing 3-level team betting commissions: Level 1 (${promo.levelCommissions[0]}%), Level 2 (${promo.levelCommissions[1]}%), and Level 3 (${promo.levelCommissions[2]}%).`,
        'Team commissions accrue in real time in your Promotion Commission Wallet and can be transferred to your Main Wallet anytime.',
        'Self-referrals using the same device, IP address, or bank/UPI details are automatically disqualified.',
        'Subordinate registrations must include your invitation code at sign-up; referral links cannot be attached retroactively.',
        'There is no upper cap on total agent team size or monthly referral commission earnings.',
        'Transferred commission funds can be used in WinGo immediately or withdrawn per platform rules.',
      ],
      ctaLabel: 'Open Promotion & Invite Link',
      ctaAction: () => {
        setSelectedBannerId(null);
        onNavigatePromotion?.();
      },
    },
    {
      id: 'win_streak',
      tag: 'HOT STREAK • WINNING JACKPOT',
      title: 'WinGo Consecutive Win Streak',
      subtitle: `Win ${formatStreakList(
        sortedWinStreakSlabs.map((s) => s.streak)
      )} WinGo rounds in a row for extra rewards`,
      rewardPill: `Up to ₹${maxStreakReward.toLocaleString('en-IN')}`,
      pillVariant: 'gold',
      gradient: 'from-[#881337] via-[#BE123C] to-[#E11D48]',
      iconBg: 'bg-rose-200/20 border-rose-200/35 text-amber-200',
      icon: <Flame className="w-5 h-5" />,
      progressLabel: 'Your Best WinGo Winning Streak',
      progressCurrent: Math.min(bestWinStreak, nextStreakTarget),
      progressTarget: nextStreakTarget,
      progressText: `${bestWinStreak} / ${nextStreakTarget} Consecutive Wins`,
      tableHeaders: ['Win Streak', 'Bonus Reward', 'Eligible Modes'],
      tableRows: sortedWinStreakSlabs.map((s) => [
        `${s.streak} Wins in a Row`,
        `+ ₹${s.reward.toLocaleString('en-IN')}`,
        '30s / 1m / 3m / 5m',
      ]),
      terms: [
        'Achieve consecutive winning WinGo rounds on the same game mode without an intervening loss to qualify.',
        'Minimum qualifying stake per winning ticket is ₹100 on single-side color, size, or number selections.',
        'Covering opposite selections in the same period (e.g., Big + Small or Red + Green simultaneously) breaks the streak.',
        'Once you hit a qualifying streak tier, contact Live Support with your Period IDs for quick verification and credit.',
        'Each winning streak tier may be claimed once per calendar day per account.',
        'Streak jackpot bonuses are credited directly to your Main Wallet with a 1x wager requirement.',
        'Official Firestore round settlement records serve as the final verification log for all streak claims.',
        'Unrelated canceled or hedged periods do not advance a consecutive winning streak.',
      ],
      ctaLabel: 'Play WinGo Now',
      ctaAction: () => {
        setSelectedBannerId(null);
        onNavigateHome?.();
      },
    },
    {
      id: 'vip_salary',
      tag: 'ROYAL VIP • TIER REWARDS',
      title: 'VIP Club Level-Up & Monthly Salary',
      subtitle: 'Upgrade VIP 1 to VIP 8 with total wager for monthly salary',
      rewardPill: 'VIP 1–8',
      pillVariant: 'gold',
      gradient: 'from-[#181B24] via-[#2B1F3A] to-[#78350F]',
      iconBg: 'bg-amber-300/20 border-amber-300/40 text-amber-300',
      icon: <Crown className="w-5 h-5" />,
      progressLabel: `Lifetime Wager Progress (${nextVipTier.level})`,
      progressCurrent: Math.min(totalLifetimeWager, nextVipTier.wagerReq),
      progressTarget: nextVipTier.wagerReq,
      progressText: `₹${totalLifetimeWager.toLocaleString(
        'en-IN'
      )} / ₹${nextVipTier.wagerReq.toLocaleString('en-IN')}`,
      tableHeaders: ['VIP Tier (Wager)', 'Level-Up Bonus', 'Monthly Salary'],
      tableRows: VIP_TIERS.map((tier) => [
        `${tier.level} (₹${tier.wagerReq.toLocaleString('en-IN')})`,
        `₹${tier.levelUpBonus.toLocaleString('en-IN')}`,
        `₹${tier.monthlySalary.toLocaleString('en-IN')}`,
      ]),
      terms: [
        'VIP levels (VIP 1 through VIP 8) are unlocked automatically based on your cumulative settled WinGo wager turnover.',
        'Each time you advance to a new VIP tier, you qualify for a one-time Level-Up Bonus credited to your wallet.',
        'Active VIP members receive a recurring Monthly Salary credited on the 1st day of every calendar month.',
        'Maintaining active monthly gameplay keeps your VIP tier status and priority withdrawal queue active.',
        'Higher VIP tiers enjoy dedicated 24/7 Live Support priority and higher daily UPI/Bank withdrawal limits.',
        'All VIP Level-Up and Monthly Salary payouts carry a straightforward 1x wager turnover requirement.',
        'VIP progression is tracked permanently per verified account and never expires due to normal daily resets.',
        'Violation of fair-play rules or multi-accounting results in VIP tier suspension and bonus revocation.',
      ],
      ctaLabel: 'Play WinGo & Level Up VIP',
      ctaAction: () => {
        setSelectedBannerId(null);
        onNavigateHome?.();
      },
    },
    {
      id: 'fast_withdrawal',
      tag: '24/7 PAYOUT • ZERO FEE',
      title: 'Fast Withdrawal & 1x Wager Guide',
      subtitle: 'Instant UPI/Bank withdrawal rules & 1x turnover guide',
      rewardPill: '1x Wager',
      pillVariant: 'light',
      gradient: 'from-[#0F4C5C] via-[#0F766E] to-[#0D9488]',
      iconBg: 'bg-teal-200/20 border-teal-200/35 text-teal-100',
      icon: <ShieldCheck className="w-5 h-5" />,
      progressLabel: 'Wager Turnover Completion',
      progressCurrent:
        userRequiredWager > 0
          ? Math.min(totalLifetimeWager, userRequiredWager)
          : 1,
      progressTarget: userRequiredWager > 0 ? userRequiredWager : 1,
      progressText:
        userRequiredWager > 0
          ? `₹${Math.min(totalLifetimeWager, userRequiredWager).toLocaleString(
              'en-IN'
            )} / ₹${userRequiredWager.toLocaleString('en-IN')} Required`
          : '100% Ready for Withdrawal ✓',
      tableHeaders: ['Payout Method', 'Minimum / Speed', 'Fee & Rule'],
      tableRows: [
        ['UPI Transfer', '₹110+ • Fast Payout', '0% Fee • 1x Wager'],
        ['Bank IMPS / NEFT', '₹110+ • Fast Payout', '0% Fee • 1x Wager'],
        ['VIP Priority Queue', '24/7 Instant Review', 'Verified Account'],
      ],
      terms: [
        'Withdrawals are processed 24/7 via verified UPI ID or Bank Account directly from the Wallet -> Withdraw screen.',
        'All deposits and promotional bonuses carry a standard 1x wager turnover requirement before withdrawal.',
        'Double-check that your UPI ID or Bank Account holder name, account number, and IFSC code are entered accurately.',
        'When a withdrawal request is submitted, the requested amount is securely reserved until Admin confirms the bank transfer.',
        'If a withdrawal is rejected due to incorrect bank or UPI details, 100% of the held amount is instantly refunded to your wallet.',
        'Platform charges 0% hidden withdrawal fees on all standard player payouts.',
        'Every completed withdrawal includes a verifiable payout status inside your Wallet History ledger.',
        'For any payout delayed beyond 30 minutes, message our 24/7 Live Support Team with your Withdrawal ID.',
      ],
      ctaLabel: 'Go to Deposit / Wallet',
      ctaAction: () => {
        setSelectedBannerId(null);
        onOpenDeposit?.();
      },
    },
  ];

  const selectedOffer = selectedBannerId
    ? offerBanners.find((b) => b.id === selectedBannerId) ?? null
    : null;

  return (
    <div className="pb-28">
      {/* Header Banner */}
      <div className="bg-gradient-to-br from-[#B91522] via-[#DF2626] to-[#F95959] px-4 pt-5 pb-10 rounded-b-[28px] text-white">
        <div className="flex items-center gap-2">
          <Gift className="w-5 h-5 text-amber-300" />
          <h1 className="text-lg font-extrabold tracking-tight">Activity &amp; Rewards</h1>
        </div>
        <p className="text-xs text-white/90 mt-1 leading-relaxed">
          Claim 7-Day Attendance rewards, explore official bonus programs with live slabs
          &amp; rules, and complete daily WinGo missions.
        </p>
      </div>

      <div className="px-3.5 -mt-6 space-y-5">
        {/* Interactive 7-Day Attendance Card */}
        <div className="bg-white rounded-2xl p-4 shadow-[0_6px_20px_rgba(24,26,32,0.06)] border border-slate-100">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-red-50 text-red-600 flex items-center justify-center">
                <CalendarCheck className="w-4 h-4" />
              </div>
              <div>
                <div className="text-sm font-extrabold text-slate-900">
                  7-Day Attendance Bonus
                </div>
                <div className="text-[11px] text-slate-500">
                  Consecutive streak:{' '}
                  <span className="font-bold text-red-600 tabular-nums">
                    {effectiveStreak} / 7 days
                  </span>
                </div>
              </div>
            </div>
            <span className="font-mono-num tabular-nums text-[10px] font-bold text-slate-400">
              {todayStr}
            </span>
          </div>

          <div className="grid grid-cols-7 gap-1.5">
            {checkInRewards.map((reward, idx) => {
              const claimed = idx < effectiveStreak;
              const isToday = idx === nextDayIndex && !alreadyCheckedIn;
              return (
                <div
                  key={idx}
                  className={`rounded-xl py-2 px-1 text-center border flex flex-col items-center justify-center ${
                    claimed
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                      : isToday
                      ? 'bg-red-50 border-red-400 text-red-700 ring-1 ring-red-200'
                      : 'bg-[#F5F6FA] border-slate-100 text-slate-500'
                  }`}
                >
                  <span className="text-[9px] font-bold">D{idx + 1}</span>
                  <span className="font-mono-num tabular-nums text-[10px] font-extrabold mt-1">
                    ₹{reward}
                  </span>
                  {claimed && <CheckCircle2 className="w-3 h-3 mt-1 text-emerald-600" />}
                </div>
              );
            })}
          </div>

          <button
            type="button"
            disabled={alreadyCheckedIn || claimingCheckIn}
            onClick={handleCheckInClick}
            className="mt-3.5 w-full h-11 rounded-full bg-gradient-to-r from-[#F95959] to-[#E52B2B] hover:brightness-105 active:scale-[0.98] disabled:from-slate-300 disabled:to-slate-300 text-white font-extrabold text-sm shadow-sm transition cursor-pointer disabled:cursor-not-allowed"
          >
            {claimingCheckIn
              ? 'Crediting Bonus...'
              : alreadyCheckedIn
              ? 'Checked In Today — Come Back Tomorrow'
              : `Check In Today (Day ${nextDayIndex + 1}) • +${formatINR(nextReward)}`}
          </button>
        </div>

        {/* 8 Professionally Styled & Aligned Promotional Offer Banners */}
        <div className="space-y-3">
          <div className="flex items-center justify-between px-1">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#E52B2B]" />
              <h2 className="text-[15px] font-extrabold tracking-tight text-slate-900">
                Promotions &amp; Rewards
              </h2>
            </div>
            <span className="text-[11px] font-semibold text-slate-500">
              Tap for slabs &amp; rules
            </span>
          </div>

          <div className="grid grid-cols-1 gap-3">
            {offerBanners.map((banner) => (
              <button
                key={banner.id}
                type="button"
                onClick={() => setSelectedBannerId(banner.id)}
                className={`group relative overflow-hidden w-full text-left rounded-2xl bg-gradient-to-br ${banner.gradient} p-4 text-white border border-white/15 shadow-[0_6px_18px_rgba(15,23,42,0.12)] hover:brightness-[1.04] active:scale-[0.99] transition-all duration-150 cursor-pointer`}
              >
                {/* Subtle architectural sheen & corner glow */}
                <div
                  className="pointer-events-none absolute -right-8 -top-8 w-28 h-28 rounded-full bg-white/[0.08]"
                  aria-hidden="true"
                />
                <div
                  className="pointer-events-none absolute -right-4 -bottom-10 w-24 h-24 rounded-full bg-black/[0.12]"
                  aria-hidden="true"
                />

                <div className="relative z-10 flex items-center gap-3.5">
                  {/* Left Emblem */}
                  <div
                    className={`w-11 h-11 rounded-xl border flex items-center justify-center shrink-0 shadow-inner ${banner.iconBg}`}
                  >
                    {banner.icon}
                  </div>

                  {/* Center Clean Typography */}
                  <div className="min-w-0 flex-1 pr-1">
                    <div className="text-[10px] font-bold tracking-[0.06em] text-amber-200/95 leading-none">
                      {banner.tag}
                    </div>
                    <h3 className="mt-1 text-[14.5px] font-extrabold tracking-tight leading-snug text-white">
                      {banner.title}
                    </h3>
                    <p className="mt-1 text-[11.5px] leading-snug text-white/85 line-clamp-2">
                      {banner.subtitle}
                    </p>
                  </div>

                  {/* Right-Aligned Gold / White Reward Pill + Chevron */}
                  <div className="flex flex-col items-end justify-center gap-1.5 shrink-0">
                    <span
                      className={`font-mono-num tabular-nums text-[11px] font-extrabold px-2.5 py-1 rounded-full whitespace-nowrap shadow-xs ${
                        banner.pillVariant === 'gold'
                          ? 'bg-gradient-to-b from-[#FFF1B8] via-[#FCD34D] to-[#F59E0B] text-[#3B1602]'
                          : 'bg-white/95 text-slate-900'
                      }`}
                    >
                      {banner.rewardPill}
                    </span>
                    <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-white/80 group-hover:text-white transition-colors">
                      <span>Details</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </span>
                  </div>
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* Daily Missions (Auto-Tracked Live per IST Day) */}
        <div className="bg-white rounded-2xl p-4 shadow-[0_6px_20px_rgba(24,26,32,0.06)] border border-slate-100">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <Trophy className="w-4 h-4 text-amber-500" />
              <h2 className="text-sm font-extrabold text-slate-900">Daily Missions</h2>
            </div>
            <span className="text-[10px] font-bold text-slate-400">
              Resets daily (IST)
            </span>
          </div>

          <div className="grid grid-cols-3 gap-2 mb-3.5">
            <div className="bg-[#F8F9FC] rounded-xl py-2 px-2.5 text-center border border-slate-100">
              <div className="font-mono-num tabular-nums text-sm font-black text-slate-900">
                {todayBets}
              </div>
              <div className="text-[10px] font-semibold text-slate-500">Today Bets</div>
            </div>
            <div className="bg-[#F8F9FC] rounded-xl py-2 px-2.5 text-center border border-slate-100">
              <div className="font-mono-num tabular-nums text-sm font-black text-emerald-600">
                {todayWins}
              </div>
              <div className="text-[10px] font-semibold text-slate-500">Today Wins</div>
            </div>
            <div className="bg-[#F8F9FC] rounded-xl py-2 px-2.5 text-center border border-slate-100">
              <div className="font-mono-num tabular-nums text-sm font-black text-red-600">
                ₹{todayWager.toLocaleString('en-IN')}
              </div>
              <div className="text-[10px] font-semibold text-slate-500">Today Wager</div>
            </div>
          </div>

          <div className="space-y-3">
            {missions.map((m) => {
              const claimed = claimedTodayIds.includes(m.id);
              const completed = m.progress >= m.target;
              const pct = Math.min(100, Math.round((m.progress / m.target) * 100));
              const isClaiming = claimingMissionId === m.id;

              return (
                <div
                  key={m.id}
                  className="p-3 rounded-xl bg-[#F8F9FC] border border-slate-100"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-xs font-extrabold text-slate-800">
                        {m.title}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">{m.desc}</div>
                    </div>
                    <span className="shrink-0 font-mono-num tabular-nums text-xs font-extrabold text-emerald-600">
                      +₹{m.reward}
                    </span>
                  </div>

                  <div className="mt-2.5 flex items-center gap-3">
                    <div className="flex-1">
                      <div className="h-2 rounded-full bg-slate-200 overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-300 ${
                            completed
                              ? 'bg-gradient-to-r from-[#17B15E] to-[#23C96E]'
                              : 'bg-gradient-to-r from-[#F95959] to-[#FA7B3F]'
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <div className="mt-1 font-mono-num tabular-nums text-[10px] text-slate-500 font-semibold">
                        {m.unit === '₹'
                          ? `₹${m.progress.toLocaleString('en-IN')} / ₹${m.target.toLocaleString('en-IN')}`
                          : `${m.progress} / ${m.target}`}
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={!completed || claimed || Boolean(claimingMissionId)}
                      onClick={() =>
                        handleMissionClaimClick(m.id, m.reward, m.title)
                      }
                      className={`h-8 px-3.5 rounded-full text-xs font-bold transition cursor-pointer shrink-0 ${
                        claimed
                          ? 'bg-emerald-100 text-emerald-700 cursor-default'
                          : completed
                          ? 'bg-[#17B15E] hover:bg-[#129A50] text-white shadow-xs active:scale-95'
                          : 'bg-slate-200 text-slate-400 cursor-not-allowed'
                      }`}
                    >
                      {isClaiming
                        ? 'Claiming...'
                        : claimed
                        ? 'Claimed'
                        : completed
                        ? 'Claim'
                        : 'In Progress'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Offer Detail Sheet (Live Progress Bar + Deposit/Wager Slab Table + 8 Numbered Terms) */}
      {selectedOffer && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label={selectedOffer.title}
          onClick={() => setSelectedBannerId(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-[#F5F6FA] rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[88vh]"
          >
            {/* Header */}
            <div
              className={`bg-gradient-to-br ${selectedOffer.gradient} px-4 py-4 text-white flex items-start justify-between gap-3 shrink-0`}
            >
              <div className="flex items-start gap-3 min-w-0">
                <div
                  className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 mt-0.5 ${selectedOffer.iconBg}`}
                >
                  {selectedOffer.icon}
                </div>
                <div className="min-w-0">
                  <div className="text-[10px] font-bold tracking-[0.06em] text-amber-200/95">
                    {selectedOffer.tag}
                  </div>
                  <h3 className="text-[15px] font-extrabold tracking-tight leading-snug mt-0.5">
                    {selectedOffer.title}
                  </h3>
                  <p className="text-[11.5px] text-white/85 leading-snug mt-0.5">
                    {selectedOffer.subtitle}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setSelectedBannerId(null)}
                aria-label="Close offer details"
                className="w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center transition cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Scrollable Body */}
            <div className="p-4 space-y-3.5 overflow-y-auto flex-1 text-xs text-slate-700">
              {/* Live Progress Bar */}
              <div className="bg-white rounded-2xl p-3.5 border border-slate-100 shadow-xs space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-extrabold text-slate-900">
                    {selectedOffer.progressLabel}
                  </span>
                  <span className="font-mono-num tabular-nums text-[11px] font-extrabold text-[#E52B2B]">
                    {selectedOffer.progressText}
                  </span>
                </div>
                <div className="h-2.5 rounded-full bg-slate-200 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[#F95959] to-[#F59E0B] transition-all duration-300"
                    style={{
                      width: `${Math.min(
                        100,
                        selectedOffer.progressTarget > 0
                          ? Math.round(
                              (selectedOffer.progressCurrent /
                                selectedOffer.progressTarget) *
                                100
                            )
                          : 0
                      )}%`,
                    }}
                  />
                </div>
              </div>

              {/* Deposit / Wager / Reward Slab Table */}
              <div className="bg-white rounded-2xl border border-slate-100 shadow-xs overflow-hidden">
                <div className="grid grid-cols-3 bg-slate-900 text-amber-300 text-[10.5px] font-extrabold px-3.5 py-2.5">
                  <span>{selectedOffer.tableHeaders[0]}</span>
                  <span className="text-center">{selectedOffer.tableHeaders[1]}</span>
                  <span className="text-right">{selectedOffer.tableHeaders[2]}</span>
                </div>
                <div className="divide-y divide-slate-100">
                  {selectedOffer.tableRows.map((row, rIdx) => (
                    <div
                      key={rIdx}
                      className="grid grid-cols-3 items-center px-3.5 py-2.5 text-[11.5px]"
                    >
                      <span className="font-mono-num tabular-nums font-bold text-slate-800">
                        {row[0]}
                      </span>
                      <span className="font-mono-num tabular-nums font-black text-emerald-600 text-center">
                        {row[1]}
                      </span>
                      <span className="font-semibold text-slate-600 text-right">
                        {row[2]}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* 8 Clearly Written Numbered Terms & Conditions */}
              <div className="bg-white rounded-2xl p-3.5 border border-slate-100 shadow-xs space-y-2.5">
                <div className="flex items-center gap-1.5 text-xs font-extrabold text-slate-900">
                  <FileText className="w-3.5 h-3.5 text-[#E52B2B]" />
                  <span>Terms &amp; Conditions ({selectedOffer.terms.length} Rules)</span>
                </div>
                <ol className="space-y-2 text-[11.5px] text-slate-600 leading-relaxed">
                  {selectedOffer.terms.map((term, idx) => (
                    <li key={idx} className="flex items-start gap-2.5">
                      <span className="shrink-0 w-4.5 h-4.5 rounded-full bg-red-50 text-[#E52B2B] font-mono-num tabular-nums text-[10px] font-black flex items-center justify-center mt-0.5">
                        {idx + 1}
                      </span>
                      <span>{term}</span>
                    </li>
                  ))}
                </ol>
              </div>
            </div>

            {/* Footer Action CTA */}
            <div className="p-3.5 bg-white border-t border-slate-100 shrink-0">
              <button
                type="button"
                onClick={selectedOffer.ctaAction}
                className="w-full h-11 rounded-full bg-gradient-to-r from-[#F95959] to-[#E52B2B] hover:brightness-105 active:scale-[0.98] text-white font-extrabold text-xs shadow-md flex items-center justify-center gap-1.5 transition cursor-pointer"
              >
                <span>{selectedOffer.ctaLabel}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

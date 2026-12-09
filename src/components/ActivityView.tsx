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
  badge: string;
  title: string;
  subtitle: string;
  highlight: string;
  gradient: string;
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
  { level: 'VIP 3', wagerReq: 200000, levelUpBonus: 688, monthlySalary: 1888 },
  { level: 'VIP 4', wagerReq: 500000, levelUpBonus: 1888, monthlySalary: 5888 },
  { level: 'VIP 5', wagerReq: 1500000, levelUpBonus: 5888, monthlySalary: 15888 },
] as const;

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
  const totalCheckInWeek = useMemo(
    () => checkInRewards.reduce((sum, val) => sum + val, 0),
    [checkInRewards]
  );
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

  // 8 Illustrated Activity Offer Banners with Slab Tables, Live Progress, and 7-8 Numbered Terms each
  const offerBanners: OfferDetailData[] = [
    {
      id: 'first_deposit',
      badge: 'OFFER 1 • ONE-TIME WELCOME',
      title: 'Extra First Deposit Bonus',
      subtitle: `${sortedFirstDepositSlabs.length} reward tiers • Auto-credited upon approval`,
      highlight: `Up to ₹${maxFirstDepositBonus.toLocaleString('en-IN')}`,
      gradient: 'from-[#B91522] via-[#E52B2B] to-[#F97316]',
      icon: <Gift className="w-5 h-5 text-amber-200" />,
      progressLabel: 'First Deposit Qualification Progress',
      progressCurrent: Math.min(userDeposited, nextDepositTarget),
      progressTarget: nextDepositTarget,
      progressText: currentUser.firstDepositBonusClaimed
        ? 'First Deposit Bonus Claimed ✓'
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
        `This Extra First Deposit Bonus is valid exclusively on a player's very first approved deposit on ${brandName}.`,
        'Each registered mobile number, bank account, UPI ID, and device is eligible to claim this one-time reward only once.',
        'The highest qualifying bonus slab is automatically calculated and credited to your wallet immediately upon Admin deposit approval.',
        'A separate transaction entry labeled "Extra First Deposit Bonus" is recorded in your Wallet Ledger for full transparency.',
        'Bonus funds carry the specified wager turnover multiplier (default 1x) before withdrawal eligibility.',
        'Splitting one deposit into multiple smaller transactions does not stack first-deposit slabs.',
        'Any duplicate-account abuse or fraudulent UTR submissions will lead to immediate bonus forfeiture and account review.',
        `${brandName} reserves the right to update slab tiers live via official platform settings.`,
      ],
      ctaLabel: 'Open First Deposit Slabs / Deposit',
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
      badge: 'OFFER 2 • EVERY RELOAD',
      title: 'Daily Reload Deposit Bonus',
      subtitle: `${promo.dailyReloadPercent}% extra bonus on every subsequent recharge`,
      highlight: `Max ₹${promo.dailyReloadMax.toLocaleString('en-IN')}`,
      gradient: 'from-[#047857] via-[#10B981] to-[#22C55E]',
      icon: <Repeat className="w-5 h-5 text-emerald-100" />,
      progressLabel: 'Total Approved Deposits',
      progressCurrent: Math.min(userDeposited, 10000),
      progressTarget: 10000,
      progressText: `₹${userDeposited.toLocaleString('en-IN')} Deposited`,
      tableHeaders: ['Deposit Example', `Reload Rate (${promo.dailyReloadPercent}%)`, 'Bonus Credited'],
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
        'Available automatically on every approved deposit made after your First Deposit Bonus has been claimed.',
        `Each subsequent deposit earns ${promo.dailyReloadPercent}% instant bonus capped at ₹${promo.dailyReloadMax.toLocaleString('en-IN')} per transaction.`,
        'Reload bonus is auto-calculated and credited simultaneously with your deposit principal when Admin approves the UTR.',
        'All reload bonuses require a simple 1x wagering turnover on WinGo rounds before withdrawal.',
        'Deposits must be submitted through the official in-app UPI ID or verified QR code.',
        'Invalid, duplicate, or reversed UTR references are rejected and will not receive reload rewards.',
        'Players can track every Daily Reload Bonus credit inside the Wallet -> History ledger.',
      ],
      ctaLabel: 'Deposit Now & Get Reload Bonus',
      ctaAction: () => {
        setSelectedBannerId(null);
        onOpenDeposit?.();
      },
    },
    {
      id: 'wager_rebate',
      badge: 'OFFER 3 • DAILY CASHBACK',
      title: 'Daily Wager Rebate',
      subtitle: `Play WinGo daily across ${sortedWagerRebateSlabs.length} turnover tiers`,
      highlight: `Up to ₹${maxWagerCashback.toLocaleString('en-IN')}`,
      gradient: 'from-[#1D4ED8] via-[#2563EB] to-[#0EA5E9]',
      icon: <Coins className="w-5 h-5 text-sky-100" />,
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
        'Daily Wager Rebate counts all settled WinGo 30s, 1m, 3m, and 5m bets placed within a single IST calendar day (00:00–23:59 IST).',
        'Both winning and losing settled tickets contribute 100% toward your daily turnover volume.',
        'Cashback rewards are tiered according to the highest daily turnover slab achieved before midnight IST.',
        'Opposite-side hedging on the same period (e.g., equal Red & Green bets to farm volume) is excluded from rebate eligibility.',
        'Pending or unsettled bets at midnight count toward the day in which the ticket was created.',
        'Rebate bonuses carry a standard 1x turnover requirement before withdrawal.',
        'Live daily wager progress updates automatically in real time on this page.',
      ],
      ctaLabel: 'Play WinGo & Build Turnover',
      ctaAction: () => {
        setSelectedBannerId(null);
        onNavigateHome?.();
      },
    },
    {
      id: 'attendance_7d',
      badge: 'OFFER 4 • 7-DAY STREAK',
      title: '7-Day Consecutive Attendance',
      subtitle: `Day 1 ₹${checkInRewards[0] ?? 18} → Day 7 ₹${(
        checkInRewards[6] ?? 588
      ).toLocaleString('en-IN')} jackpot`,
      highlight: `₹${totalCheckInWeek.toLocaleString('en-IN')} / Week`,
      gradient: 'from-[#B45309] via-[#D97706] to-[#F59E0B]',
      icon: <CalendarCheck className="w-5 h-5 text-amber-100" />,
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
        'After completing Day 7, the streak smoothly begins a brand-new 7-day reward cycle on the following day.',
        'Every check-in reward is atomically credited to your Main Wallet balance and recorded in your Wallet Ledger.',
        'Each account and device may claim only one check-in reward per IST day.',
        'Check-in reward amounts are synchronized live from platform Admin settings.',
      ],
      ctaLabel: alreadyCheckedIn
        ? 'Already Checked In Today ✓'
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
      badge: 'OFFER 5 • AGENT INCOME',
      title: 'Refer & Earn + 3-Level Commission',
      subtitle: `₹${promo.referralBonusPerUser} invite bonus + L1 ${promo.levelCommissions[0]}% • L2 ${promo.levelCommissions[1]}% • L3 ${promo.levelCommissions[2]}%`,
      highlight: `₹${promo.referralBonusPerUser} + ${promo.levelCommissions[0]}%`,
      gradient: 'from-[#6D28D9] via-[#7C3AED] to-[#A855F7]',
      icon: <Users className="w-5 h-5 text-purple-100" />,
      progressLabel: 'Commission Wallet Earned',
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
        'Self-referrals using the same device, IP, or bank/UPI details are automatically disqualified.',
        'All subordinate registrations must use your invitation code at the time of sign-up; codes cannot be added retroactively.',
        'There is no upper cap on total agent team size or monthly referral commission earnings.',
        'Transferred commission funds can be played immediately or withdrawn per platform rules.',
      ],
      ctaLabel: 'Open Promotion & Invite Link',
      ctaAction: () => {
        setSelectedBannerId(null);
        onNavigatePromotion?.();
      },
    },
    {
      id: 'win_streak',
      badge: 'OFFER 6 • WINGO STREAK',
      title: 'WinGo Winning Streak Bonus',
      subtitle: `${sortedWinStreakSlabs.map((s) => `${s.streak}W`).join(' • ')} consecutive wins unlock bonus`,
      highlight: `Up to ₹${maxStreakReward.toLocaleString('en-IN')}`,
      gradient: 'from-[#9F1239] via-[#E11D48] to-[#FB7185]',
      icon: <Flame className="w-5 h-5 text-amber-200" />,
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
        'Covering opposite selections in the same period (e.g., Big + Small simultaneously) breaks the streak.',
        'Once you hit a qualifying streak tier, contact Live Support with your Period IDs for quick verification and credit.',
        'Each winning streak series can be claimed once per calendar day per tier.',
        'Streak bonuses are credited directly to your Main Wallet with a 1x wager requirement.',
        'System logs from the official Firestore rounds history serve as the final verification record.',
      ],
      ctaLabel: 'Play WinGo Now',
      ctaAction: () => {
        setSelectedBannerId(null);
        onNavigateHome?.();
      },
    },
    {
      id: 'vip_salary',
      badge: 'OFFER 7 • ROYAL VIP CLUB',
      title: 'VIP Level-Up & Monthly Salary',
      subtitle: 'Unlock VIP 1–VIP 5 level-up rewards & monthly loyalty payouts',
      highlight: 'Up to ₹15,888/mo',
      gradient: 'from-[#181B24] via-[#2D223E] to-[#92400E]',
      icon: <Crown className="w-5 h-5 text-amber-300" />,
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
        'VIP levels are earned automatically based on your cumulative settled WinGo wager turnover.',
        'Every time you advance to a new VIP tier (VIP 1 through VIP 5), you qualify for a one-time Level-Up Bonus.',
        'Active VIP members also receive a recurring Monthly Salary credited on the 1st of each month.',
        'Maintaining active monthly gameplay keeps your VIP tier and priority withdrawal queue active.',
        'Higher VIP levels enjoy dedicated Live Support priority and higher daily withdrawal limits.',
        'All VIP Level-Up and Monthly Salary bonuses carry a simple 1x wager requirement.',
        'Violation of fair-play rules or multi-accounting results in VIP tier suspension.',
      ],
      ctaLabel: 'Play WinGo & Level Up VIP',
      ctaAction: () => {
        setSelectedBannerId(null);
        onNavigateHome?.();
      },
    },
    {
      id: 'fast_withdrawal',
      badge: 'OFFER 8 • FAST & SAFE',
      title: 'Fast Withdrawal & 1x Wager Rules',
      subtitle: '24/7 UPI & Bank payouts • Simple 1x turnover • 0 hidden fees',
      highlight: 'Fast & Stable',
      gradient: 'from-[#0F766E] via-[#0D9488] to-[#0284C7]',
      icon: <ShieldCheck className="w-5 h-5 text-teal-100" />,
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
        'Deposits and promotional bonuses carry a standard 1x wager turnover requirement before withdrawal.',
        'Ensure your UPI ID or Bank Account holder name, account number, and IFSC code are entered accurately.',
        'When a withdrawal request is submitted, the requested amount is securely held until Admin confirms bank transfer.',
        'If a withdrawal is rejected due to incorrect bank details, 100% of the held amount is instantly refunded to your wallet.',
        'Platform charges 0% hidden withdrawal commission on standard player payouts.',
        'For any delayed payout exceeding 30 minutes, message our 24/7 Live Support Team with your withdrawal ID.',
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
    <div className="pb-6">
      {/* Header Banner */}
      <div className="bg-gradient-to-br from-[#B91522] via-[#DF2626] to-[#F95959] px-4 pt-5 pb-10 rounded-b-[28px] text-white">
        <div className="flex items-center gap-2">
          <Gift className="w-5 h-5 text-amber-300" />
          <h1 className="text-lg font-extrabold tracking-tight">Activity &amp; Rewards</h1>
        </div>
        <p className="text-xs text-white/90 mt-1">
          Claim 7-Day Attendance rewards, explore 8 royal offer banners with full slabs &amp;
          rules, and complete daily WinGo missions.
        </p>
      </div>

      <div className="px-3.5 -mt-6 space-y-4">
        {/* Interactive 7-Day Attendance Card */}
        <div className="bg-white rounded-2xl p-4 shadow-[0_6px_20px_rgba(24,26,32,0.06)] border border-slate-100">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-xl bg-red-50 text-red-600 flex items-center justify-center">
                <CalendarCheck className="w-4 h-4" />
              </div>
              <div>
                <div className="text-sm font-extrabold text-slate-900">
                  7-Day Attendance Bonus
                </div>
                <div className="text-[11px] text-slate-500">
                  Consecutive streak:{' '}
                  <span className="font-bold text-red-600">
                    {effectiveStreak} / 7 days
                  </span>
                </div>
              </div>
            </div>
            <span className="font-mono-num text-[10px] font-bold text-slate-400">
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
                  <span className="font-mono-num text-[10px] font-extrabold mt-1">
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

        {/* 8 Illustrated Activity Offer Banners */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between px-1">
            <div className="flex items-center gap-1.5">
              <Sparkles className="w-4 h-4 text-[#E52B2B]" />
              <h2 className="text-sm font-extrabold text-slate-900">
                8 Royal Activity Offer Banners
              </h2>
            </div>
            <span className="text-[10px] font-bold text-slate-400">
              Tap for slabs &amp; terms
            </span>
          </div>

          <div className="grid grid-cols-1 gap-2.5">
            {offerBanners.map((banner) => (
              <button
                key={banner.id}
                type="button"
                onClick={() => setSelectedBannerId(banner.id)}
                className={`relative overflow-hidden w-full text-left rounded-2xl bg-gradient-to-r ${banner.gradient} p-3.5 text-white shadow-sm hover:brightness-105 active:scale-[0.99] transition cursor-pointer flex items-center justify-between gap-3`}
              >
                {/* Decorative royal motif */}
                <div
                  className="pointer-events-none absolute -right-5 -bottom-6 w-24 h-24 rounded-full bg-white/10"
                  aria-hidden="true"
                />
                <div className="relative z-10 flex items-center gap-3 min-w-0">
                  <div className="w-11 h-11 rounded-xl bg-white/15 border border-white/25 flex items-center justify-center shrink-0 shadow-inner">
                    {banner.icon}
                  </div>
                  <div className="min-w-0">
                    <div className="text-[9.5px] font-extrabold uppercase tracking-wider text-amber-100/90">
                      {banner.badge}
                    </div>
                    <div className="text-sm font-black tracking-tight leading-snug truncate">
                      {banner.title}
                    </div>
                    <div className="text-[11px] text-white/90 truncate mt-0.5">
                      {banner.subtitle}
                    </div>
                  </div>
                </div>
                <div className="relative z-10 flex items-center gap-1 shrink-0">
                  <span className="font-mono-num text-[10.5px] font-black bg-black/25 border border-white/20 px-2.5 py-1 rounded-full whitespace-nowrap">
                    {banner.highlight}
                  </span>
                  <ChevronRight className="w-4 h-4 text-white/85" />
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
              <div className="font-mono-num text-sm font-black text-slate-900">
                {todayBets}
              </div>
              <div className="text-[10px] font-semibold text-slate-500">Today Bets</div>
            </div>
            <div className="bg-[#F8F9FC] rounded-xl py-2 px-2.5 text-center border border-slate-100">
              <div className="font-mono-num text-sm font-black text-emerald-600">
                {todayWins}
              </div>
              <div className="text-[10px] font-semibold text-slate-500">Today Wins</div>
            </div>
            <div className="bg-[#F8F9FC] rounded-xl py-2 px-2.5 text-center border border-slate-100">
              <div className="font-mono-num text-sm font-black text-red-600">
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
                    <span className="shrink-0 font-mono-num text-xs font-extrabold text-emerald-600">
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
                      <div className="mt-1 font-mono-num text-[10px] text-slate-500 font-semibold">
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

      {/* Offer Detail Modal (Live Progress Bar + Deposit/Wager Slab Table + 7-8 Numbered Terms) */}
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
              className={`bg-gradient-to-r ${selectedOffer.gradient} px-4 py-4 text-white flex items-start justify-between gap-3 shrink-0`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-white/15 border border-white/25 flex items-center justify-center shrink-0">
                  {selectedOffer.icon}
                </div>
                <div className="min-w-0">
                  <div className="text-[10px] font-extrabold uppercase tracking-wider text-amber-100/90">
                    {selectedOffer.badge}
                  </div>
                  <h3 className="text-sm font-black tracking-tight leading-snug truncate">
                    {selectedOffer.title}
                  </h3>
                  <p className="text-[11px] text-white/90 truncate">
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
                  <span className="font-mono-num text-[11px] font-extrabold text-[#E52B2B]">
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
                <div className="grid grid-cols-3 bg-slate-900 text-amber-300 text-[10.5px] font-extrabold px-3 py-2">
                  <span>{selectedOffer.tableHeaders[0]}</span>
                  <span className="text-center">{selectedOffer.tableHeaders[1]}</span>
                  <span className="text-right">{selectedOffer.tableHeaders[2]}</span>
                </div>
                <div className="divide-y divide-slate-100">
                  {selectedOffer.tableRows.map((row, rIdx) => (
                    <div
                      key={rIdx}
                      className="grid grid-cols-3 items-center px-3 py-2 text-[11px]"
                    >
                      <span className="font-mono-num font-bold text-slate-800">
                        {row[0]}
                      </span>
                      <span className="font-mono-num font-black text-emerald-600 text-center">
                        {row[1]}
                      </span>
                      <span className="font-semibold text-slate-600 text-right">
                        {row[2]}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* 7-8 Numbered Terms & Conditions */}
              <div className="bg-white rounded-2xl p-3.5 border border-slate-100 shadow-xs space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-extrabold text-slate-900">
                  <FileText className="w-3.5 h-3.5 text-[#E52B2B]" />
                  <span>Terms &amp; Conditions ({selectedOffer.terms.length} Rules)</span>
                </div>
                <ol className="space-y-1.5 text-[11px] text-slate-600 leading-relaxed">
                  {selectedOffer.terms.map((term, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <span className="shrink-0 w-4 h-4 rounded-full bg-red-50 text-[#E52B2B] font-mono-num text-[10px] font-black flex items-center justify-center mt-0.5">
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

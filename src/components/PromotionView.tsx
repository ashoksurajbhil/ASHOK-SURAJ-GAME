import React, { useMemo, useState, useRef } from 'react';
import {
  Copy,
  Users,
  Share2,
  Award,
  TrendingUp,
  ArrowRightLeft,
  Coins,
  QrCode,
  Download,
  Globe,
} from 'lucide-react';
import { SiteConfig, UserAccount, UserBet } from '../types/game';
import {
  formatINR,
  REFERRAL_COMMISSION_RATE,
  REFERRAL_SIGNUP_BONUS,
  roundCurrency,
} from '../utils/gameLogic';
import { triggerQrDownload, useWebsiteQrCode } from './WebsiteQrModal';

interface PromotionViewProps {
  currentUser: UserAccount;
  allUsers: UserAccount[];
  allBets: UserBet[];
  siteConfig: SiteConfig;
  onClaimCommission: () => Promise<void> | void;
  onCopy: (text: string, label: string) => void;
}

function maskMobile(mobile: string): string {
  if (mobile.length < 10) return mobile;
  return `${mobile.slice(0, 2)}****${mobile.slice(-4)}`;
}

export const PromotionView: React.FC<PromotionViewProps> = ({
  currentUser,
  allUsers,
  allBets,
  siteConfig,
  onClaimCommission,
  onCopy,
}) => {
  const [claiming, setClaiming] = useState(false);
  const claimLockRef = useRef(false);

  const brandName = siteConfig.siteName?.trim() || 'ASHOK SURAJ GAME';
  const {
    resolvedUrl: websiteUrl,
    qrImageSrc: websiteQrSrc,
    autoQrDataUrl: websiteAutoQr,
    isCustomQr: isCustomWebsiteQr,
    handleCustomImageError: handleWebsiteQrError,
  } = useWebsiteQrCode(siteConfig.websiteUrl, siteConfig.websiteQrUrl);

  const handleDownloadWebsiteQr = () => {
    const ok = triggerQrDownload(websiteQrSrc, websiteAutoQr, brandName);
    if (!ok) {
      onCopy(websiteUrl, 'Website link');
    }
  };

  const handleShareWebsiteQr = async () => {
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: brandName,
          text: `Scan or open ${brandName} with invite code ${currentUser.inviteCode}:`,
          url: websiteUrl,
        });
        return;
      } catch {
        return;
      }
    }
    onCopy(websiteUrl, 'Website link');
  };

  const inviteLink = `${
    typeof window !== 'undefined' ? window.location.origin : 'https://ashoksurajgame.app'
  }/?invite=${currentUser.inviteCode}`;

  const commissionBalance = roundCurrency(
    currentUser.activity.commissionBalance ?? 0
  );
  const totalCommissionEarned = roundCurrency(
    currentUser.activity.totalCommissionEarned ?? 0
  );
  const commissionHistory = currentUser.activity.commissionHistory ?? [];

  // Real-time Firestore subordinate network computation
  const {
    directSubordinates,
    teamSubordinates,
    directVolume,
    teamVolume,
    wagerByUser,
  } = useMemo(() => {
    const myCodeUpper = currentUser.inviteCode.toUpperCase();
    const direct = allUsers.filter(
      (u) =>
        u.mobile !== currentUser.mobile &&
        (u.referredBy === currentUser.mobile ||
          u.referredBy?.toUpperCase() === myCodeUpper ||
          u.referredByCode?.toUpperCase() === myCodeUpper)
    );
    const directMobiles = new Set(direct.map((u) => u.mobile));
    const directCodes = new Set(direct.map((u) => u.inviteCode.toUpperCase()));

    const level2 = allUsers.filter(
      (u) =>
        u.mobile !== currentUser.mobile &&
        !directMobiles.has(u.mobile) &&
        ((u.referredBy && directMobiles.has(u.referredBy)) ||
          (u.referredByCode && directCodes.has(u.referredByCode.toUpperCase())))
    );
    const level2Mobiles = new Set(level2.map((u) => u.mobile));

    const wagerMap = new Map<string, number>();
    let dirVol = 0;
    let l2Vol = 0;
    for (const bet of allBets) {
      const prev = wagerMap.get(bet.userId) ?? 0;
      wagerMap.set(bet.userId, roundCurrency(prev + bet.totalAmount));
      if (directMobiles.has(bet.userId)) {
        dirVol += bet.totalAmount;
      } else if (level2Mobiles.has(bet.userId)) {
        l2Vol += bet.totalAmount;
      }
    }

    return {
      directSubordinates: direct,
      teamSubordinates: [...direct, ...level2],
      directVolume: roundCurrency(dirVol),
      teamVolume: roundCurrency(dirVol + l2Vol),
      wagerByUser: wagerMap,
    };
  }, [allUsers, allBets, currentUser]);

  const handleTransfer = async () => {
    if (claiming || claimLockRef.current || commissionBalance < 1) return;
    claimLockRef.current = true;
    setClaiming(true);
    try {
      await onClaimCommission();
    } finally {
      claimLockRef.current = false;
      setClaiming(false);
    }
  };

  return (
    <div className="pb-6">
      {/* Top Crimson Promotion Wallet Hero */}
      <div className="bg-gradient-to-b from-[#DF2626] via-[#EC3A35] to-[#F95959] px-4 pt-5 pb-14 rounded-b-[28px] text-white text-center">
        <div className="text-sm font-bold text-white/90">Promotion Wallet</div>
        <div className="mt-2 font-mono-num text-3xl font-black tracking-tight">
          {formatINR(commissionBalance)}
        </div>
        <div className="mt-1 inline-block text-[11px] font-semibold bg-white/15 px-3 py-1 rounded-full">
          Lifetime Earned: {formatINR(totalCommissionEarned)}
        </div>

        <div className="mt-3.5 max-w-[260px] mx-auto">
          <button
            type="button"
            disabled={claiming || commissionBalance < 1}
            onClick={handleTransfer}
            className="w-full h-10 rounded-full bg-white text-[#E52B2B] hover:bg-red-50 disabled:bg-white/40 disabled:text-white/80 font-extrabold text-xs shadow-md inline-flex items-center justify-center gap-1.5 transition cursor-pointer active:scale-[0.98] disabled:cursor-not-allowed"
          >
            <ArrowRightLeft className="w-3.5 h-3.5" />
            <span>
              {claiming
                ? 'Transferring...'
                : commissionBalance >= 1
                ? `Transfer ${formatINR(commissionBalance)} to Main Wallet`
                : 'Min ₹1.00 to Transfer'}
            </span>
          </button>
        </div>
      </div>

      <div className="px-3.5 -mt-8 space-y-3.5">
        {/* Direct vs Team Summary Card (100% Live Firestore Counts) */}
        <div className="bg-white rounded-2xl shadow-[0_6px_20px_rgba(24,26,32,0.06)] border border-slate-100 overflow-hidden">
          <div className="grid grid-cols-2 divide-x divide-slate-100">
            <div className="p-3.5 text-center">
              <div className="text-[11px] font-bold text-red-600 mb-2 flex items-center justify-center gap-1">
                <Users className="w-3.5 h-3.5" />
                <span>Direct Subordinates</span>
              </div>
              <div className="space-y-1.5">
                <div>
                  <div className="font-mono-num text-base font-extrabold text-slate-900">
                    {directSubordinates.length}
                  </div>
                  <div className="text-[10px] text-slate-400">Direct invites</div>
                </div>
                <div>
                  <div className="font-mono-num text-sm font-bold text-emerald-600">
                    {formatINR(directVolume)}
                  </div>
                  <div className="text-[10px] text-slate-400">Total bet volume</div>
                </div>
              </div>
            </div>

            <div className="p-3.5 text-center">
              <div className="text-[11px] font-bold text-amber-600 mb-2 flex items-center justify-center gap-1">
                <TrendingUp className="w-3.5 h-3.5" />
                <span>Team Subordinates</span>
              </div>
              <div className="space-y-1.5">
                <div>
                  <div className="font-mono-num text-base font-extrabold text-slate-900">
                    {teamSubordinates.length}
                  </div>
                  <div className="text-[10px] text-slate-400">Total network</div>
                </div>
                <div>
                  <div className="font-mono-num text-sm font-bold text-emerald-600">
                    {formatINR(teamVolume)}
                  </div>
                  <div className="text-[10px] text-slate-400">Network bet volume</div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Invite Link & Code Actions */}
        <div className="bg-white rounded-2xl p-4 shadow-[0_4px_16px_rgba(0,0,0,0.04)] border border-slate-100 space-y-3">
          <button
            type="button"
            onClick={() => onCopy(inviteLink, 'Invitation link')}
            className="w-full h-11 rounded-full bg-gradient-to-r from-[#F95959] to-[#E52B2B] hover:brightness-105 active:scale-[0.98] text-white font-extrabold text-sm shadow-[0_4px_14px_rgba(229,43,43,0.3)] flex items-center justify-center gap-2 transition cursor-pointer"
          >
            <Share2 className="w-4 h-4" />
            <span>Copy Invitation Link</span>
          </button>

          <div className="flex items-center justify-between bg-[#F5F6FA] rounded-xl px-3.5 py-2.5 border border-slate-100">
            <div>
              <div className="text-[10px] font-semibold text-slate-500">
                Your Referral Code
              </div>
              <div className="font-mono-num text-sm font-extrabold text-slate-900 tracking-wider">
                {currentUser.inviteCode}
              </div>
            </div>
            <button
              type="button"
              onClick={() => onCopy(currentUser.inviteCode, 'Referral code')}
              className="h-9 px-3 rounded-lg bg-white border border-slate-200 hover:bg-slate-50 text-xs font-bold text-slate-700 inline-flex items-center gap-1.5 transition cursor-pointer active:scale-95"
            >
              <Copy className="w-3.5 h-3.5 text-red-500" />
              <span>Copy</span>
            </button>
          </div>
        </div>

        {/* Scan Website / App QR Code Card */}
        <div className="bg-white rounded-2xl p-4 shadow-[0_4px_16px_rgba(0,0,0,0.04)] border border-slate-100 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-8 h-8 rounded-xl bg-red-50 text-[#E52B2B] flex items-center justify-center shrink-0">
                <QrCode className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <h2 className="text-xs font-extrabold text-slate-900 truncate">
                  Scan Website / App QR Code
                </h2>
                <div className="text-[10.5px] text-slate-400 truncate">
                  Show on screen for friends to scan &amp; join
                </div>
              </div>
            </div>
          </div>

          <div className="flex flex-col items-center bg-[#F8F9FC] rounded-2xl p-4 border border-slate-100">
            <div className="bg-white p-2.5 rounded-2xl border border-slate-200 shadow-xs">
              {websiteQrSrc ? (
                <img
                  src={websiteQrSrc}
                  alt={`${brandName} Website QR Code`}
                  onError={isCustomWebsiteQr ? handleWebsiteQrError : undefined}
                  className="w-44 h-44 object-contain rounded-lg"
                />
              ) : (
                <div className="w-44 h-44 rounded-lg bg-slate-100 flex items-center justify-center text-xs font-semibold text-slate-400">
                  Generating QR...
                </div>
              )}
            </div>

            <div className="mt-2.5 inline-flex items-center gap-1.5 text-[11px] font-mono-num font-bold text-slate-600 max-w-full">
              <Globe className="w-3.5 h-3.5 text-[#E52B2B] shrink-0" />
              <span className="truncate">{websiteUrl}</span>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => onCopy(websiteUrl, 'Website link')}
              className="h-9 px-2 rounded-xl bg-[#F5F6FA] hover:bg-slate-100 border border-slate-200/80 text-[11px] font-extrabold text-slate-700 inline-flex items-center justify-center gap-1 transition cursor-pointer active:scale-95"
            >
              <Copy className="w-3.5 h-3.5 text-[#E52B2B] shrink-0" />
              <span>Copy Link</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadWebsiteQr}
              className="h-9 px-2 rounded-xl bg-[#F5F6FA] hover:bg-slate-100 border border-slate-200/80 text-[11px] font-extrabold text-slate-700 inline-flex items-center justify-center gap-1 transition cursor-pointer active:scale-95"
            >
              <Download className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              <span>Download</span>
            </button>
            <button
              type="button"
              onClick={() => void handleShareWebsiteQr()}
              className="h-9 px-2 rounded-xl bg-gradient-to-r from-[#F95959] to-[#E52B2B] hover:brightness-105 text-white text-[11px] font-extrabold inline-flex items-center justify-center gap-1 shadow-xs transition cursor-pointer active:scale-95"
            >
              <Share2 className="w-3.5 h-3.5 shrink-0" />
              <span>Share</span>
            </button>
          </div>
        </div>

        {/* Commission Rates Card */}
        <div className="bg-white rounded-2xl p-4 shadow-[0_4px_16px_rgba(0,0,0,0.04)] border border-slate-100">
          <div className="flex items-center gap-2 mb-3">
            <Award className="w-4 h-4 text-red-500" />
            <h2 className="text-sm font-extrabold text-slate-900">
              Instant Referral Rewards
            </h2>
          </div>

          <div className="divide-y divide-slate-100 text-xs">
            <div className="py-2.5 flex items-center justify-between">
              <div>
                <div className="font-bold text-slate-800">Subordinate Signup Bonus</div>
                <div className="text-[11px] text-slate-400">
                  Credited instantly when an invited friend registers
                </div>
              </div>
              <span className="font-mono-num font-extrabold text-emerald-600 bg-emerald-50 px-2.5 py-1 rounded-lg">
                +₹{REFERRAL_SIGNUP_BONUS}
              </span>
            </div>
            <div className="py-2.5 flex items-center justify-between">
              <div>
                <div className="font-bold text-slate-800">Subordinate Deposit Commission</div>
                <div className="text-[11px] text-slate-400">
                  Paid on every Admin-approved subordinate deposit
                </div>
              </div>
              <span className="font-mono-num font-extrabold text-red-600 bg-red-50 px-2.5 py-1 rounded-lg">
                {Math.round(REFERRAL_COMMISSION_RATE * 100)}%
              </span>
            </div>
            <div className="py-2.5 flex items-center justify-between">
              <div>
                <div className="font-bold text-slate-800">Subordinate Bet Rebate</div>
                <div className="text-[11px] text-slate-400">
                  Auto-credited on every WinGo round your referral plays
                </div>
              </div>
              <span className="font-mono-num font-extrabold text-red-600 bg-red-50 px-2.5 py-1 rounded-lg">
                {Math.round(REFERRAL_COMMISSION_RATE * 100)}%
              </span>
            </div>
          </div>
        </div>

        {/* Direct Subordinates List */}
        <div className="bg-white rounded-2xl p-4 shadow-[0_4px_16px_rgba(0,0,0,0.04)] border border-slate-100">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4 text-red-500" />
              <h2 className="text-sm font-extrabold text-slate-900">
                My Subordinates ({directSubordinates.length})
              </h2>
            </div>
          </div>

          {directSubordinates.length === 0 ? (
            <div className="py-6 text-center text-xs text-slate-400">
              Share your invite link or code{' '}
              <span className="font-mono-num font-bold text-slate-600">
                {currentUser.inviteCode}
              </span>{' '}
              to earn instant ₹{REFERRAL_SIGNUP_BONUS} signup + 5% bet & deposit
              commissions!
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {directSubordinates.slice(0, 20).map((sub) => (
                <div
                  key={sub.mobile}
                  className="py-2.5 flex items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-bold text-slate-800 truncate">
                      {sub.nickname}{' '}
                      <span className="font-mono-num text-[10px] text-slate-400">
                        UID {sub.uid}
                      </span>
                    </div>
                    <div className="font-mono-num text-[10px] text-slate-400">
                      +91 {maskMobile(sub.mobile)} · Joined{' '}
                      {new Date(sub.createdAt).toLocaleDateString()}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="font-mono-num font-extrabold text-slate-900">
                      {formatINR(wagerByUser.get(sub.mobile) ?? 0)}
                    </div>
                    <div className="text-[10px] text-slate-400">Wagered</div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Recent Commission Log */}
        {commissionHistory.length > 0 && (
          <div className="bg-white rounded-2xl p-4 shadow-[0_4px_16px_rgba(0,0,0,0.04)] border border-slate-100">
            <div className="flex items-center gap-2 mb-3">
              <Coins className="w-4 h-4 text-amber-500" />
              <h2 className="text-sm font-extrabold text-slate-900">
                Recent Commissions
              </h2>
            </div>

            <div className="divide-y divide-slate-100 text-xs">
              {commissionHistory.slice(0, 15).map((entry) => (
                <div
                  key={entry.id}
                  className="py-2 flex items-center justify-between gap-2"
                >
                  <div>
                    <div className="font-bold text-slate-800 capitalize">
                      {entry.source === 'signup'
                        ? 'Signup Bonus'
                        : entry.source === 'deposit'
                        ? '5% Deposit Commission'
                        : '5% Bet Commission'}
                    </div>
                    <div className="font-mono-num text-[10px] text-slate-400">
                      From UID {entry.fromUid} ·{' '}
                      {new Date(entry.timestamp).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </div>
                  </div>
                  <span className="font-mono-num font-extrabold text-emerald-600">
                    +{formatINR(entry.commission)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

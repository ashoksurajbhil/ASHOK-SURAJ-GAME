import React, { useState, useMemo } from 'react';
import { Gift, CalendarCheck, Trophy, CheckCircle2, Sparkles } from 'lucide-react';
import { ActivityState, Language, UserBet } from '../types/game';
import {
  DAILY_CHECKIN_REWARDS,
  formatINR,
  getIstDateKey,
  getYesterdayIstDateKey,
  isBetWin,
  roundCurrency,
} from '../utils/gameLogic';

interface ActivityViewProps {
  activity: ActivityState;
  userBets: UserBet[];
  language: Language;
  onClaimCheckIn: () => Promise<void> | void;
  onClaimMission: (
    missionId: string,
    reward: number,
    title: string
  ) => Promise<void> | void;
}

export const ActivityView: React.FC<ActivityViewProps> = ({
  activity,
  userBets,
  onClaimCheckIn,
  onClaimMission,
}) => {
  const [claimingCheckIn, setClaimingCheckIn] = useState(false);
  const [claimingMissionId, setClaimingMissionId] = useState<string | null>(null);

  const todayStr = getIstDateKey();
  const yesterdayStr = getYesterdayIstDateKey();

  const alreadyCheckedIn = activity.lastCheckInDate === todayStr;
  const streakIsActive =
    activity.lastCheckInDate === todayStr || activity.lastCheckInDate === yesterdayStr;
  const effectiveStreak = streakIsActive ? Math.min(Math.max(activity.checkInStreak, 0), 7) : 0;

  // Next reward index: if already checked in today, highlight next upcoming day; if 7 completed, cycles back to D1
  const nextDayIndex = alreadyCheckedIn
    ? effectiveStreak >= 7
      ? 0
      : effectiveStreak
    : effectiveStreak >= 7
    ? 0
    : effectiveStreak;
  const nextReward = DAILY_CHECKIN_REWARDS[nextDayIndex];

  // Auto-track TODAY's (IST) real-time bet count, win count, and wager volume
  const { todayBets, todayWins, todayWager } = useMemo(() => {
    let betsCount = 0;
    let winsCount = 0;
    let wager = 0;
    for (const b of userBets) {
      if (getIstDateKey(b.createdAt) === todayStr) {
        betsCount += 1;
        wager += b.totalAmount;
        if (isBetWin(b.status)) {
          winsCount += 1;
        }
      }
    }
    return {
      todayBets: betsCount,
      todayWins: winsCount,
      todayWager: roundCurrency(wager),
    };
  }, [userBets, todayStr]);

  const missions = [
    {
      id: 'first-bet',
      title: 'Daily First Bet',
      desc: 'Place at least 1 bet today in any WinGo timer',
      progress: Math.min(todayBets, 1),
      target: 1,
      reward: 100,
      unit: 'bets',
    },
    {
      id: 'bet-5',
      title: 'Active Predictor',
      desc: 'Place 5 bets today across WinGo rounds',
      progress: Math.min(todayBets, 5),
      target: 5,
      reward: 250,
      unit: 'bets',
    },
    {
      id: 'first-win',
      title: 'Daily Victory Bonus',
      desc: 'Win at least 1 WinGo round today',
      progress: Math.min(todayWins, 1),
      target: 1,
      reward: 300,
      unit: 'wins',
    },
    {
      id: 'wager-1000',
      title: 'High Roller Milestone',
      desc: 'Reach ₹1,000 total wager volume today',
      progress: Math.min(todayWager, 1000),
      target: 1000,
      reward: 500,
      unit: '₹',
    },
  ];

  const handleCheckInClick = async () => {
    if (alreadyCheckedIn || claimingCheckIn) return;
    setClaimingCheckIn(true);
    try {
      await onClaimCheckIn();
    } finally {
      setClaimingCheckIn(false);
    }
  };

  const handleMissionClaimClick = async (
    missionId: string,
    reward: number,
    title: string
  ) => {
    if (claimingMissionId) return;
    setClaimingMissionId(missionId);
    try {
      await onClaimMission(missionId, reward, title);
    } finally {
      setClaimingMissionId(null);
    }
  };

  return (
    <div className="pb-6">
      {/* Header Banner */}
      <div className="bg-gradient-to-br from-[#DF2626] via-[#EC3A35] to-[#F95959] px-4 pt-5 pb-10 rounded-b-[28px] text-white">
        <div className="flex items-center gap-2">
          <Gift className="w-5 h-5 text-amber-300" />
          <h1 className="text-lg font-extrabold tracking-tight">Activity & Rewards</h1>
        </div>
        <p className="text-xs text-white/85 mt-1">
          Claim consecutive 7-day attendance bonuses and complete daily WinGo missions
          to grow your wallet balance.
        </p>
      </div>

      <div className="px-3.5 -mt-6 space-y-4">
        {/* 7-Day Daily Attendance Card */}
        <div className="bg-white rounded-2xl p-4 shadow-[0_6px_20px_rgba(24,26,32,0.06)] border border-slate-100">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-xl bg-red-50 text-red-600 flex items-center justify-center">
                <CalendarCheck className="w-4 h-4" />
              </div>
              <div>
                <div className="text-sm font-extrabold text-slate-900">
                  Daily Attendance Bonus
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
            {DAILY_CHECKIN_REWARDS.map((reward, idx) => {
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
            className="mt-3.5 w-full h-11 rounded-full bg-gradient-to-r from-[#F95959] to-[#E52B2B] hover:brightness-105 active:scale-[0.98] disabled:from-slate-300 disabled:to-slate-300 text-white font-bold text-sm shadow-sm transition cursor-pointer disabled:cursor-not-allowed"
          >
            {claimingCheckIn
              ? 'Crediting Bonus...'
              : alreadyCheckedIn
              ? 'Checked In Today — Come Back Tomorrow'
              : `Check In (Day ${nextDayIndex + 1}) & Claim ${formatINR(nextReward)}`}
          </button>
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

          {/* Live Today's Stats Strip */}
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
              const dailyKey = `${todayStr}:${m.id}`;
              const claimed = activity.claimedMissions.includes(dailyKey);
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

        {/* Promo Tip */}
        <div className="bg-gradient-to-r from-[#1E222D] to-[#2B3140] rounded-2xl p-4 text-white flex items-center justify-between gap-3">
          <div>
            <div className="text-xs font-extrabold flex items-center gap-1.5 text-amber-300">
              <Sparkles className="w-3.5 h-3.5" />
              <span>WinGo Streak Tip</span>
            </div>
            <p className="text-[11px] text-slate-300 mt-1">
              Check in every day without missing a calendar day (IST) to unlock the ₹1,200
              Day 7 jackpot bonus!
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};

import React from 'react';
import { Gift, CalendarCheck, Trophy, CheckCircle2, Sparkles } from 'lucide-react';
import { ActivityState, Language, UserBet } from '../types/game';
import { formatINR } from '../utils/gameLogic';

interface ActivityViewProps {
  activity: ActivityState;
  userBets: UserBet[];
  language: Language;
  onClaimCheckIn: (reward: number) => void;
  onClaimMission: (missionId: string, reward: number, title: string) => void;
}

const DAILY_REWARDS = [50, 100, 150, 250, 400, 600, 1200];

export const ActivityView: React.FC<ActivityViewProps> = ({
  activity,
  userBets,
  onClaimCheckIn,
  onClaimMission,
}) => {
  const todayStr = new Date().toISOString().slice(0, 10);
  const alreadyCheckedIn = activity.lastCheckInDate === todayStr;
  const nextDayIndex = Math.min(activity.checkInStreak, 6);
  const nextReward = DAILY_REWARDS[nextDayIndex];

  const totalBets = userBets.length;
  const totalWins = userBets.filter((b) => b.status === 'win').length;
  const totalWagered = userBets.reduce((s, b) => s + b.totalAmount, 0);

  const missions = [
    {
      id: 'first-bet',
      title: 'Place Your First Bet',
      desc: 'Complete 1 round bet in any WinGo timer',
      progress: Math.min(totalBets, 1),
      target: 1,
      reward: 100,
    },
    {
      id: 'bet-5',
      title: 'Active Predictor',
      desc: 'Place 5 total bets across WinGo rounds',
      progress: Math.min(totalBets, 5),
      target: 5,
      reward: 250,
    },
    {
      id: 'first-win',
      title: 'First Victory Bonus',
      desc: 'Win at least 1 WinGo round',
      progress: Math.min(totalWins, 1),
      target: 1,
      reward: 300,
    },
    {
      id: 'wager-1000',
      title: 'High Roller Milestone',
      desc: 'Reach ₹1,000 cumulative demo wager volume',
      progress: Math.min(totalWagered, 1000),
      target: 1000,
      reward: 500,
    },
  ];

  return (
    <div className="pb-6">
      {/* Header Banner */}
      <div className="bg-gradient-to-br from-[#DF2626] via-[#EC3A35] to-[#F95959] px-4 pt-5 pb-10 rounded-b-[28px] text-white">
        <div className="flex items-center gap-2">
          <Gift className="w-5 h-5 text-amber-300" />
          <h1 className="text-lg font-extrabold tracking-tight">Activity & Rewards</h1>
        </div>
        <p className="text-xs text-white/85 mt-1">
          Claim daily check-in bonuses and complete WinGo milestones to grow your virtual
          wallet.
        </p>
      </div>

      <div className="px-3.5 -mt-6 space-y-4">
        {/* 7-Day Attendance Card */}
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
                  Current streak: <span className="font-bold text-red-600">{activity.checkInStreak} / 7 days</span>
                </div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-7 gap-1.5">
            {DAILY_REWARDS.map((reward, idx) => {
              const claimed = idx < activity.checkInStreak;
              const isToday = idx === nextDayIndex && !alreadyCheckedIn;
              return (
                <div
                  key={idx}
                  className={`rounded-xl py-2 px-1 text-center border flex flex-col items-center justify-center ${
                    claimed
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                      : isToday
                      ? 'bg-red-50 border-red-400 text-red-700'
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
            disabled={alreadyCheckedIn}
            onClick={() => onClaimCheckIn(nextReward)}
            className="mt-3.5 w-full h-11 rounded-full bg-gradient-to-r from-[#F95959] to-[#E52B2B] hover:brightness-105 active:scale-[0.98] disabled:from-slate-300 disabled:to-slate-300 text-white font-bold text-sm shadow-sm transition cursor-pointer disabled:cursor-not-allowed"
          >
            {alreadyCheckedIn
              ? 'Checked In Today — Come Back Tomorrow'
              : `Check In & Claim ${formatINR(nextReward)}`}
          </button>
        </div>

        {/* Wagering Missions */}
        <div className="bg-white rounded-2xl p-4 shadow-[0_6px_20px_rgba(24,26,32,0.06)] border border-slate-100">
          <div className="flex items-center gap-2 mb-3">
            <Trophy className="w-4 h-4 text-amber-500" />
            <h2 className="text-sm font-extrabold text-slate-900">Daily Missions</h2>
          </div>

          <div className="space-y-3">
            {missions.map((m) => {
              const claimed = activity.claimedMissions.includes(m.id);
              const completed = m.progress >= m.target;
              const pct = Math.min(100, Math.round((m.progress / m.target) * 100));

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
                          className="h-full bg-gradient-to-r from-[#F95959] to-[#FA7B3F] rounded-full transition-all duration-300"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <div className="mt-1 font-mono-num text-[10px] text-slate-500 font-semibold">
                        {m.progress} / {m.target}
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={!completed || claimed}
                      onClick={() => onClaimMission(m.id, m.reward, m.title)}
                      className={`h-8 px-3.5 rounded-full text-xs font-bold transition cursor-pointer shrink-0 ${
                        claimed
                          ? 'bg-emerald-100 text-emerald-700 cursor-default'
                          : completed
                          ? 'bg-[#17B15E] hover:bg-[#129A50] text-white shadow-xs active:scale-95'
                          : 'bg-slate-200 text-slate-400 cursor-not-allowed'
                      }`}
                    >
                      {claimed ? 'Claimed' : completed ? 'Claim' : 'In Progress'}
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
              Check the SVG Trend Chart before placing a bet to inspect Missing counts
              and recent Big/Small patterns.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};

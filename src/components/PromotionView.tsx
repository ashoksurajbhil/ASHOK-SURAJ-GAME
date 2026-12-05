import React from 'react';
import { Copy, Users, Share2, Award, TrendingUp } from 'lucide-react';
import { UserSettings } from '../types/game';
import { formatINR } from '../utils/gameLogic';

interface PromotionViewProps {
  settings: UserSettings;
  onCopy: (text: string, label: string) => void;
}

export const PromotionView: React.FC<PromotionViewProps> = ({ settings, onCopy }) => {
  const inviteLink = `${
    typeof window !== 'undefined' ? window.location.origin : 'https://ashoksurajgame.app'
  }/?invite=${settings.inviteCode}`;

  const tiers = [
    { level: 'Level 1 (Direct)', rate: '0.60%', members: 14, volume: 42800 },
    { level: 'Level 2 (Team)', rate: '0.25%', members: 38, volume: 96500 },
    { level: 'Level 3 (Network)', rate: '0.10%', members: 82, volume: 154200 },
  ];

  return (
    <div className="pb-6">
      {/* Top Crimson Hero */}
      <div className="bg-gradient-to-b from-[#DF2626] via-[#EC3A35] to-[#F95959] px-4 pt-5 pb-14 rounded-b-[28px] text-white text-center">
        <div className="text-sm font-bold text-white/90">Agency Promotion</div>
        <div className="mt-2 font-mono-num text-3xl font-black tracking-tight">
          {formatINR(2485.5)}
        </div>
        <div className="mt-1 inline-block text-[11px] font-semibold bg-white/15 px-3 py-1 rounded-full">
          Estimated Demo Team Commission
        </div>
      </div>

      <div className="px-3.5 -mt-9 space-y-3.5">
        {/* Direct vs Team Summary Card */}
        <div className="bg-white rounded-2xl shadow-[0_6px_20px_rgba(24,26,32,0.06)] border border-slate-100 overflow-hidden">
          <div className="grid grid-cols-2 divide-x divide-slate-100">
            <div className="p-3.5 text-center">
              <div className="text-[11px] font-bold text-red-600 mb-2 flex items-center justify-center gap-1">
                <Users className="w-3.5 h-3.5" />
                <span>Direct Subordinates</span>
              </div>
              <div className="space-y-1.5">
                <div>
                  <div className="font-mono-num text-base font-extrabold text-slate-900">14</div>
                  <div className="text-[10px] text-slate-400">Active invites</div>
                </div>
                <div>
                  <div className="font-mono-num text-sm font-bold text-emerald-600">
                    ₹42,800
                  </div>
                  <div className="text-[10px] text-slate-400">Weekly volume</div>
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
                  <div className="font-mono-num text-base font-extrabold text-slate-900">120</div>
                  <div className="text-[10px] text-slate-400">Total network</div>
                </div>
                <div>
                  <div className="font-mono-num text-sm font-bold text-emerald-600">
                    ₹2,50,700
                  </div>
                  <div className="text-[10px] text-slate-400">Weekly volume</div>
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
                {settings.inviteCode}
              </div>
            </div>
            <button
              type="button"
              onClick={() => onCopy(settings.inviteCode, 'Referral code')}
              className="h-9 px-3 rounded-lg bg-white border border-slate-200 hover:bg-slate-50 text-xs font-bold text-slate-700 inline-flex items-center gap-1.5 transition cursor-pointer active:scale-95"
            >
              <Copy className="w-3.5 h-3.5 text-red-500" />
              <span>Copy</span>
            </button>
          </div>
        </div>

        {/* Commission Tier Table */}
        <div className="bg-white rounded-2xl p-4 shadow-[0_4px_16px_rgba(0,0,0,0.04)] border border-slate-100">
          <div className="flex items-center gap-2 mb-3">
            <Award className="w-4 h-4 text-red-500" />
            <h2 className="text-sm font-extrabold text-slate-900">
              Rebate Commission Tiers
            </h2>
          </div>

          <div className="divide-y divide-slate-100 text-xs">
            {tiers.map((tier) => (
              <div
                key={tier.level}
                className="py-2.5 flex items-center justify-between"
              >
                <div>
                  <div className="font-bold text-slate-800">{tier.level}</div>
                  <div className="text-[11px] text-slate-400">
                    {tier.members} members · ₹{tier.volume.toLocaleString('en-IN')} vol
                  </div>
                </div>
                <span className="font-mono-num font-extrabold text-red-600 bg-red-50 px-2.5 py-1 rounded-lg">
                  {tier.rate}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

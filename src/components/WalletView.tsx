import React, { useState } from 'react';
import {
  Wallet as WalletIcon,
  ArrowDownToLine,
  ArrowUpFromLine,
  RotateCcw,
  ArrowUpRight,
  ArrowDownLeft,
  Clock,
} from 'lucide-react';
import {
  Language,
  PaymentRequest,
  UserBet,
  WalletTransaction,
} from '../types/game';
import { formatINR, INITIAL_BALANCE } from '../utils/gameLogic';
import { t } from '../utils/i18n';

interface WalletViewProps {
  balance: number;
  transactions: WalletTransaction[];
  paymentRequests: PaymentRequest[];
  userBets: UserBet[];
  language: Language;
  onOpenDeposit: () => void;
  onOpenWithdraw: () => void;
  onResetDemoBalance: () => void;
}

export const WalletView: React.FC<WalletViewProps> = ({
  balance,
  transactions,
  paymentRequests,
  userBets,
  language,
  onOpenDeposit,
  onOpenWithdraw,
  onResetDemoBalance,
}) => {
  const [section, setSection] = useState<'ledger' | 'requests'>('ledger');
  const [filter, setFilter] = useState<'all' | 'deposit' | 'withdraw' | 'game'>('all');

  const totalWagered = userBets.reduce((s, b) => s + b.totalAmount, 0);
  const totalWon = userBets.reduce((s, b) => s + b.payout, 0);
  const pendingCount = paymentRequests.filter((r) => r.status === 'pending').length;

  const filteredTx = transactions.filter((tx) => {
    if (filter === 'all') return true;
    if (filter === 'deposit')
      return (
        tx.type === 'deposit' ||
        tx.type === 'bonus' ||
        tx.type === 'reset' ||
        tx.type === 'refund' ||
        tx.type === 'admin_adjust'
      );
    if (filter === 'withdraw') return tx.type === 'withdraw';
    return tx.type === 'bet' || tx.type === 'win';
  });

  return (
    <div className="pb-6">
      {/* Wallet Hero */}
      <div className="bg-gradient-to-b from-[#DF2626] via-[#EC3A35] to-[#F95959] px-4 pt-5 pb-14 rounded-b-[28px] text-white text-center">
        <div className="inline-flex items-center gap-1.5 text-xs font-bold text-white/90">
          <WalletIcon className="w-4 h-4" />
          <span>{t(language, 'wallet')}</span>
        </div>
        <div className="mt-2 font-mono-num text-3xl font-black tracking-tight">
          {formatINR(balance)}
        </div>
        <div className="text-[11px] text-white/80 mt-0.5">
          Total Wallet Balance
        </div>

        <div className="grid grid-cols-2 gap-3 mt-4 text-center">
          <div className="bg-white/15 rounded-xl py-2 px-3 backdrop-blur-xs">
            <div className="font-mono-num text-sm font-extrabold">
              {formatINR(totalWagered)}
            </div>
            <div className="text-[10px] text-white/80">Total Wagered</div>
          </div>
          <div className="bg-white/15 rounded-xl py-2 px-3 backdrop-blur-xs">
            <div className="font-mono-num text-sm font-extrabold">
              {formatINR(totalWon)}
            </div>
            <div className="text-[10px] text-white/80">Total Winnings</div>
          </div>
        </div>
      </div>

      <div className="px-3.5 -mt-8 space-y-3.5">
        {/* Quick Actions Card */}
        <div className="bg-white rounded-2xl p-4 shadow-[0_6px_20px_rgba(24,26,32,0.06)] border border-slate-100 space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={onOpenDeposit}
              className="h-11 rounded-xl bg-gradient-to-r from-[#17B15E] to-[#23C96E] hover:brightness-105 active:scale-[0.98] text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-sm transition cursor-pointer"
            >
              <ArrowDownToLine className="w-4 h-4" />
              <span>{t(language, 'deposit')}</span>
            </button>
            <button
              type="button"
              onClick={onOpenWithdraw}
              className="h-11 rounded-xl bg-gradient-to-r from-[#F95959] to-[#FA7B3F] hover:brightness-105 active:scale-[0.98] text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-sm transition cursor-pointer"
            >
              <ArrowUpFromLine className="w-4 h-4" />
              <span>{t(language, 'withdraw')}</span>
            </button>
          </div>

          {/* 1-Tap Reset Demo Balance */}
          <button
            type="button"
            onClick={onResetDemoBalance}
            className="w-full h-10 rounded-xl border border-slate-200 bg-[#F8F9FC] hover:bg-slate-100 active:scale-[0.99] text-slate-700 font-bold text-xs flex items-center justify-center gap-2 transition cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5 text-red-500" />
            <span>
              {t(language, 'resetDemo')} ({formatINR(INITIAL_BALANCE)})
            </span>
          </button>
        </div>

        {/* Toggle between Transactions & Deposit/Withdraw Requests */}
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setSection('ledger')}
            className={`h-10 rounded-xl text-xs font-extrabold transition cursor-pointer ${
              section === 'ledger'
                ? 'bg-[#E52B2B] text-white shadow-xs'
                : 'bg-white text-slate-600 border border-slate-100'
            }`}
          >
            Transaction History
          </button>
          <button
            type="button"
            onClick={() => setSection('requests')}
            className={`h-10 rounded-xl text-xs font-extrabold transition cursor-pointer inline-flex items-center justify-center gap-1.5 ${
              section === 'requests'
                ? 'bg-[#E52B2B] text-white shadow-xs'
                : 'bg-white text-slate-600 border border-slate-100'
            }`}
          >
            <Clock className="w-3.5 h-3.5" />
            <span>
              Requests {pendingCount > 0 ? `(${pendingCount})` : ''}
            </span>
          </button>
        </div>

        {/* TRANSACTION LEDGER */}
        {section === 'ledger' && (
          <div className="bg-white rounded-2xl shadow-[0_4px_16px_rgba(0,0,0,0.04)] border border-slate-100 overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between gap-2">
              <span className="text-xs font-extrabold text-slate-900">
                Ledger
              </span>
              <div className="flex items-center gap-1 p-0.5 bg-slate-100 rounded-lg">
                {(
                  [
                    { id: 'all', label: 'All' },
                    { id: 'deposit', label: 'In' },
                    { id: 'withdraw', label: 'Out' },
                    { id: 'game', label: 'Game' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setFilter(tab.id)}
                    className={`px-2 py-1 text-[10px] font-bold rounded-md transition cursor-pointer ${
                      filter === tab.id
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-500'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            {filteredTx.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-400">
                No transactions recorded in this category yet.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {filteredTx.slice(0, 40).map((tx) => {
                  const isCredit = tx.amount >= 0;
                  return (
                    <div
                      key={tx.id}
                      className="px-4 py-3 flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className={`w-9 h-9 rounded-xl shrink-0 flex items-center justify-center ${
                            isCredit
                              ? 'bg-emerald-50 text-emerald-600'
                              : 'bg-red-50 text-red-600'
                          }`}
                        >
                          {isCredit ? (
                            <ArrowDownLeft className="w-4 h-4" />
                          ) : (
                            <ArrowUpRight className="w-4 h-4" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-slate-800 truncate">
                            {tx.title}
                          </div>
                          <div className="text-[10px] text-slate-400 truncate mt-0.5">
                            {tx.subtitle} ·{' '}
                            {new Date(tx.timestamp).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </div>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div
                          className={`font-mono-num text-xs font-extrabold ${
                            isCredit ? 'text-[#17B15E]' : 'text-[#EE3E3E]'
                          }`}
                        >
                          {isCredit ? '+' : ''}
                          {formatINR(tx.amount)}
                        </div>
                        <div className="font-mono-num text-[10px] text-slate-400 mt-0.5">
                          Bal {formatINR(tx.balanceAfter)}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* DEPOSIT & WITHDRAW REQUESTS STATUS LIST */}
        {section === 'requests' && (
          <div className="bg-white rounded-2xl shadow-[0_4px_16px_rgba(0,0,0,0.04)] border border-slate-100 overflow-hidden">
            {paymentRequests.length === 0 ? (
              <div className="py-10 px-4 text-center text-xs text-slate-400">
                No deposit or withdrawal requests submitted yet.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {paymentRequests.map((req) => (
                  <div
                    key={req.id}
                    className="px-4 py-3 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-extrabold text-slate-900 capitalize">
                          {req.type}
                        </span>
                        <span
                          className={`text-[10px] font-extrabold capitalize ${
                            req.status === 'approved'
                              ? 'text-[#17B15E]'
                              : req.status === 'rejected'
                              ? 'text-[#EE3E3E]'
                              : 'text-amber-600'
                          }`}
                        >
                          · {req.status}
                        </span>
                      </div>
                      <div className="font-mono-num text-[10px] text-slate-400 truncate mt-0.5">
                        {req.type === 'deposit'
                          ? `UTR: ${req.reference}`
                          : req.reference.startsWith('UPI:') ||
                            req.reference.startsWith('Bank:')
                          ? req.reference
                          : `UPI: ${req.reference}`}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="font-mono-num text-xs font-black text-slate-900">
                        {formatINR(req.amount)}
                      </div>
                      <div className="text-[10px] text-slate-400 mt-0.5">
                        {new Date(req.createdAt).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

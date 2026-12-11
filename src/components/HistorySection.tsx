import React, { useState, useMemo, useEffect } from 'react';
import { ChevronLeft, ChevronRight, ChevronDown, Inbox, Loader2 } from 'lucide-react';
import {
  BetColor,
  GameModeId,
  HistoryTab,
  Language,
  RoundResult,
  UserBet,
} from '../types/game';
import {
  computeChartStats,
  formatINR,
  isBetLoss,
  isBetWin,
  MODE_MAP,
} from '../utils/gameLogic';
import { t } from '../utils/i18n';

interface HistorySectionProps {
  activeMode: GameModeId;
  history: RoundResult[];
  waitingPeriod?: string | null;
  userBets: UserBet[];
  language: Language;
  onOpenMyHistory?: () => void;
}

const PAGE_SIZE = 10;

function getDigitGradientClass(num: number): string {
  if (num === 0) {
    return 'bg-gradient-to-b from-[#EE3E3E] 50% to-[#9333EA] 50% bg-clip-text text-transparent';
  }
  if (num === 5) {
    return 'bg-gradient-to-b from-[#17B15E] 50% to-[#9333EA] 50% bg-clip-text text-transparent';
  }
  if (num % 2 === 1) return 'text-[#17B15E]';
  return 'text-[#EE3E3E]';
}

function getColorDotBg(color: BetColor): string {
  if (color === 'green') return 'bg-[#17B15E]';
  if (color === 'violet') return 'bg-[#9333EA]';
  return 'bg-[#EE3E3E]';
}

function getChartBallStyle(num: number): string {
  if (num === 0) {
    return 'bg-gradient-to-br from-[#EE3E3E] 50% to-[#9333EA] 50% text-white border-transparent shadow-sm';
  }
  if (num === 5) {
    return 'bg-gradient-to-br from-[#17B15E] 50% to-[#9333EA] 50% text-white border-transparent shadow-sm';
  }
  if (num % 2 === 1) {
    return 'bg-[#17B15E] text-white border-[#17B15E] shadow-sm';
  }
  return 'bg-[#EE3E3E] text-white border-[#EE3E3E] shadow-sm';
}

function getSelectionBadgeStyle(bet: UserBet): { bg: string; short: string } {
  const { category, value } = bet.selection;
  if (category === 'color') {
    if (value === 'green') return { bg: 'bg-[#17B15E]', short: 'G' };
    if (value === 'violet') return { bg: 'bg-[#9333EA]', short: 'V' };
    return { bg: 'bg-[#EE3E3E]', short: 'R' };
  }
  if (category === 'size') {
    if (value === 'big') return { bg: 'bg-[#F59E0B]', short: 'Big' };
    return { bg: 'bg-[#3B79F6]', short: 'Sml' };
  }
  const n = Number(value);
  if (n === 0) return { bg: 'bg-gradient-to-br from-[#EE3E3E] to-[#9333EA]', short: '0' };
  if (n === 5) return { bg: 'bg-gradient-to-br from-[#17B15E] to-[#9333EA]', short: '5' };
  if (n % 2 === 1) return { bg: 'bg-[#17B15E]', short: String(n) };
  return { bg: 'bg-[#EE3E3E]', short: String(n) };
}

export const HistorySection: React.FC<HistorySectionProps> = ({
  activeMode,
  history,
  waitingPeriod,
  userBets,
  language,
  onOpenMyHistory,
}) => {
  const [activeTab, setActiveTab] = useState<HistoryTab>('game');
  const [gamePage, setGamePage] = useState(1);
  const [chartPage, setChartPage] = useState(1);
  const [myFilterModeOnly, setMyFilterModeOnly] = useState(false);
  const [expandedBetId, setExpandedBetId] = useState<string | null>(null);

  // Reset pagination cleanly when switching game modes (30s, 1Min, 3Min, 5Min)
  useEffect(() => {
    setGamePage(1);
    setChartPage(1);
  }, [activeMode]);

  const totalPages = Math.max(1, Math.ceil(history.length / PAGE_SIZE));
  const safeGamePage = Math.min(gamePage, totalPages);
  const safeChartPage = Math.min(chartPage, totalPages);

  const pagedHistory = useMemo(
    () => history.slice((safeGamePage - 1) * PAGE_SIZE, safeGamePage * PAGE_SIZE),
    [history, safeGamePage]
  );

  const pagedChart = useMemo(
    () => history.slice((safeChartPage - 1) * PAGE_SIZE, safeChartPage * PAGE_SIZE),
    [history, safeChartPage]
  );

  const chartStats = useMemo(() => computeChartStats(history), [history]);

  const filteredMyBets = useMemo(() => {
    return myFilterModeOnly
      ? userBets.filter((b) => b.mode === activeMode)
      : userBets;
  }, [userBets, myFilterModeOnly, activeMode]);

  // SVG trend line coordinates (viewBox width 200 for 10 digits: centers at 10, 30, ..., 190)
  // Row height is 38px -> centers at 19, 57, 95, ...
  const ROW_H = 38;
  const svgPoints = useMemo(() => {
    return pagedChart
      .map((row, idx) => {
        const x = row.number * 20 + 10;
        const y = idx * ROW_H + ROW_H / 2;
        return `${x},${y}`;
      })
      .join(' ');
  }, [pagedChart]);

  return (
    <div className="px-3.5 mt-4 pb-6">
      {/* 3 History Tabs */}
      <div className="grid grid-cols-3 gap-2">
        {(
          [
            { id: 'game', label: t(language, 'gameHistory') },
            { id: 'chart', label: t(language, 'chart') },
            { id: 'my', label: t(language, 'myHistory') },
          ] as { id: HistoryTab; label: string }[]
        ).map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setActiveTab(tab.id);
                if (tab.id === 'my') {
                  onOpenMyHistory?.();
                }
              }}
              className={`h-10 rounded-xl text-xs font-bold transition cursor-pointer whitespace-nowrap ${
                active
                  ? 'bg-gradient-to-r from-[#F95959] to-[#E52B2B] text-white shadow-[0_4px_12px_rgba(229,43,43,0.28)]'
                  : 'bg-white text-slate-600 border border-slate-100 hover:bg-slate-50'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: GAME HISTORY TABLE */}
      {activeTab === 'game' && (
        <div className="mt-3 bg-white rounded-2xl shadow-[0_4px_16px_rgba(0,0,0,0.04)] border border-slate-100 overflow-hidden">
          <div className="grid grid-cols-12 bg-[#E83535] text-white text-xs font-bold py-3 px-3 text-center">
            <div className="col-span-5 text-left pl-1">{t(language, 'period')}</div>
            <div className="col-span-2">{t(language, 'number')}</div>
            <div className="col-span-3">{t(language, 'bigSmall')}</div>
            <div className="col-span-2">{t(language, 'color')}</div>
          </div>

          <div className="divide-y divide-slate-100">
            {safeGamePage === 1 && waitingPeriod && (
              <div className="grid grid-cols-12 items-center py-2.5 px-3 text-center bg-amber-50/80">
                <div className="col-span-5 text-left pl-1 font-mono-num text-[12px] font-bold text-amber-900 truncate">
                  {waitingPeriod}
                </div>
                <div className="col-span-7 flex items-center justify-center gap-1.5 text-[11px] font-extrabold text-amber-700">
                  <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                  <span>{t(language, 'waitingForResult')}</span>
                </div>
              </div>
            )}
            {pagedHistory.map((row) => (
              <div
                key={row.period}
                className="grid grid-cols-12 items-center py-2.5 px-3 text-center hover:bg-slate-50/70 transition-colors"
              >
                <div className="col-span-5 text-left pl-1 font-mono-num text-[12px] font-semibold text-slate-700 truncate">
                  {row.period}
                </div>
                <div className="col-span-2">
                  <span
                    className={`font-mono-num text-xl font-black leading-none ${getDigitGradientClass(
                      row.number
                    )}`}
                  >
                    {row.number}
                  </span>
                </div>
                <div className="col-span-3 text-xs font-bold text-slate-700">
                  {row.size === 'big' ? t(language, 'big') : t(language, 'small')}
                </div>
                <div className="col-span-2 flex items-center justify-center gap-1.5">
                  {row.colors.map((c) => (
                    <span
                      key={c}
                      className={`w-3 h-3 rounded-full shadow-xs ${getColorDotBg(c)}`}
                      title={c}
                    />
                  ))}
                </div>
              </div>
            ))}
          </div>

          {/* Pagination */}
          <div className="flex items-center justify-center gap-6 py-3.5 border-t border-slate-100 bg-[#FAFAFC]">
            <button
              type="button"
              disabled={safeGamePage <= 1}
              onClick={() => setGamePage((p) => Math.max(1, p - 1))}
              className="w-9 h-9 rounded-lg bg-[#E83535] disabled:bg-slate-200 text-white disabled:text-slate-400 flex items-center justify-center transition cursor-pointer disabled:cursor-not-allowed active:scale-95"
              aria-label="Previous page"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="font-mono-num text-xs font-bold text-slate-700">
              {safeGamePage} / {totalPages}
            </span>
            <button
              type="button"
              disabled={safeGamePage >= totalPages}
              onClick={() => setGamePage((p) => Math.min(totalPages, p + 1))}
              className="w-9 h-9 rounded-lg bg-[#E83535] disabled:bg-slate-200 text-white disabled:text-slate-400 flex items-center justify-center transition cursor-pointer disabled:cursor-not-allowed active:scale-95"
              aria-label="Next page"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* TAB 2: TREND CHART (SVG LINE + STATS) */}
      {activeTab === 'chart' && (
        <div className="mt-3 bg-white rounded-2xl shadow-[0_4px_16px_rgba(0,0,0,0.04)] border border-slate-100 overflow-hidden">
          {/* Header */}
          <div className="grid grid-cols-12 bg-[#E83535] text-white text-xs font-bold py-3 px-3">
            <div className="col-span-4">{t(language, 'period')}</div>
            <div className="col-span-8 text-center">{t(language, 'number')}</div>
          </div>

          {/* Statistic Summary (Last 100 Periods) */}
          <div className="px-3 py-3 border-b border-slate-100 bg-[#FAFAFC] space-y-1.5 text-[10px]">
            <div className="text-[11px] font-bold text-slate-700 mb-2">
              Statistic (last {Math.min(history.length, 100)} Periods)
            </div>
            <div className="flex items-center">
              <span className="w-[88px] shrink-0 text-slate-500 font-semibold">
                Winning no.
              </span>
              <div className="flex-1 grid grid-cols-10 text-center">
                {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) => (
                  <span
                    key={d}
                    className="w-4 h-4 mx-auto rounded-full border border-red-300 text-red-600 font-bold font-mono-num flex items-center justify-center text-[9px]"
                  >
                    {d}
                  </span>
                ))}
              </div>
            </div>
            {[
              { label: 'Missing', values: chartStats.missing },
              { label: 'Avg missing', values: chartStats.avgMissing },
              { label: 'Frequency', values: chartStats.frequency },
              { label: 'Max consec.', values: chartStats.maxConsecutive },
            ].map((stat) => (
              <div key={stat.label} className="flex items-center">
                <span className="w-[88px] shrink-0 text-slate-500 font-medium">
                  {stat.label}
                </span>
                <div className="flex-1 grid grid-cols-10 text-center font-mono-num text-slate-700 font-semibold">
                  {stat.values.map((v, i) => (
                    <span key={i}>{v}</span>
                  ))}
                </div>
              </div>
            ))}
          </div>

          {/* Waiting banner on Chart tab while awaiting official Firestore result */}
          {safeChartPage === 1 && waitingPeriod && (
            <div className="px-3 py-2 bg-amber-50 border-b border-amber-200/70 flex items-center justify-between text-[11px] font-bold text-amber-800">
              <span className="font-mono-num">{waitingPeriod}</span>
              <span className="inline-flex items-center gap-1.5">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                {t(language, 'waitingForResult')}
              </span>
            </div>
          )}

          {/* Trend Rows with SVG Line Connecting Winning Numbers */}
          <div className="relative px-2 py-1 overflow-x-hidden">
            <div className="flex items-stretch">
              {/* Left Period Column */}
              <div className="w-[82px] shrink-0 divide-y divide-slate-100">
                {pagedChart.map((row) => (
                  <div
                    key={row.period}
                    style={{ height: ROW_H }}
                    className="flex items-center font-mono-num text-[10px] font-semibold text-slate-600 pr-1 truncate"
                  >
                    {row.period.slice(-9)}
                  </div>
                ))}
              </div>

              {/* Center 0-9 Digits Grid + SVG Overlay */}
              <div className="flex-1 min-w-0 relative">
                {/* SVG Connecting Line */}
                <svg
                  viewBox={`0 0 200 ${pagedChart.length * ROW_H}`}
                  preserveAspectRatio="none"
                  className="absolute inset-0 w-full h-full pointer-events-none z-10"
                >
                  <polyline
                    fill="none"
                    stroke="#F04438"
                    strokeWidth="1.6"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    points={svgPoints}
                  />
                </svg>

                {/* Digit Cells */}
                <div className="divide-y divide-slate-100 relative z-20">
                  {pagedChart.map((row) => (
                    <div
                      key={row.period}
                      style={{ height: ROW_H }}
                      className="grid grid-cols-10 items-center"
                    >
                      {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) => {
                        const hit = row.number === d;
                        return (
                          <div key={d} className="flex items-center justify-center">
                            <span
                              className={`w-[17px] h-[17px] rounded-full text-[9px] font-mono-num flex items-center justify-center border ${
                                hit
                                  ? `${getChartBallStyle(d)} font-extrabold scale-105`
                                  : 'border-slate-200 text-slate-400 bg-white font-medium'
                              }`}
                            >
                              {d}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  ))}
                </div>
              </div>

              {/* Right Big / Small Column */}
              <div className="w-[24px] shrink-0 divide-y divide-slate-100 pl-0.5">
                {pagedChart.map((row) => (
                  <div
                    key={row.period}
                    style={{ height: ROW_H }}
                    className="flex items-center justify-center"
                  >
                    <span
                      className={`w-[18px] h-[18px] rounded-full text-[9px] font-extrabold text-white flex items-center justify-center ${
                        row.size === 'big' ? 'bg-[#FFA82E]' : 'bg-[#4C8BF5]'
                      }`}
                    >
                      {row.size === 'big' ? 'B' : 'S'}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Chart Pagination */}
          <div className="flex items-center justify-center gap-6 py-3.5 border-t border-slate-100 bg-[#FAFAFC]">
            <button
              type="button"
              disabled={safeChartPage <= 1}
              onClick={() => setChartPage((p) => Math.max(1, p - 1))}
              className="w-9 h-9 rounded-lg bg-[#E83535] disabled:bg-slate-200 text-white disabled:text-slate-400 flex items-center justify-center transition cursor-pointer disabled:cursor-not-allowed active:scale-95"
              aria-label="Previous chart page"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="font-mono-num text-xs font-bold text-slate-700">
              {safeChartPage} / {totalPages}
            </span>
            <button
              type="button"
              disabled={safeChartPage >= totalPages}
              onClick={() => setChartPage((p) => Math.min(totalPages, p + 1))}
              className="w-9 h-9 rounded-lg bg-[#E83535] disabled:bg-slate-200 text-white disabled:text-slate-400 flex items-center justify-center transition cursor-pointer disabled:cursor-not-allowed active:scale-95"
              aria-label="Next chart page"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* TAB 3: MY HISTORY ACCORDION */}
      {activeTab === 'my' && (
        <div className="mt-3 bg-white rounded-2xl shadow-[0_4px_16px_rgba(0,0,0,0.04)] border border-slate-100 overflow-hidden">
          {/* Mode Filter Strip */}
          <div className="flex items-center justify-between px-4 py-2.5 border-b border-slate-100 bg-[#FAFAFC]">
            <span className="text-xs font-bold text-slate-700">
              {filteredMyBets.length} {filteredMyBets.length === 1 ? 'Order' : 'Orders'}
            </span>
            <div className="flex items-center gap-1 p-0.5 bg-slate-200/70 rounded-lg">
              <button
                type="button"
                onClick={() => setMyFilterModeOnly(false)}
                className={`px-2.5 py-1 text-[11px] font-bold rounded-md transition cursor-pointer ${
                  !myFilterModeOnly
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-500'
                }`}
              >
                All
              </button>
              <button
                type="button"
                onClick={() => setMyFilterModeOnly(true)}
                className={`px-2.5 py-1 text-[11px] font-bold rounded-md transition cursor-pointer ${
                  myFilterModeOnly
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-500'
                }`}
              >
                {MODE_MAP[activeMode].shortLabel}
              </button>
            </div>
          </div>

          {filteredMyBets.length === 0 ? (
            <div className="py-12 px-6 flex flex-col items-center text-center text-slate-400">
              <Inbox className="w-10 h-10 mb-2 text-slate-300" />
              <p className="text-xs font-medium text-slate-500 max-w-[240px]">
                {t(language, 'noBetsYet')}
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {filteredMyBets.map((bet) => {
                const expanded = expandedBetId === bet.id;
                const badge = getSelectionBadgeStyle(bet);
                const won = isBetWin(bet.status);
                const lost = isBetLoss(bet.status);
                const statusColor = won
                  ? 'text-[#17B15E]'
                  : lost
                  ? 'text-[#EE3E3E]'
                  : 'text-amber-600';
                const statusLabel = won
                  ? t(language, 'succeed')
                  : lost
                  ? t(language, 'failed')
                  : t(language, 'pending');

                return (
                  <div key={bet.id}>
                    <button
                      type="button"
                      onClick={() => setExpandedBetId(expanded ? null : bet.id)}
                      className="w-full px-4 py-3 flex items-center justify-between hover:bg-slate-50 transition text-left cursor-pointer"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className={`w-10 h-10 rounded-xl shrink-0 text-white font-extrabold text-sm flex items-center justify-center shadow-xs ${badge.bg}`}
                        >
                          {badge.short}
                        </div>
                        <div className="min-w-0">
                          <div className="font-mono-num text-xs font-bold text-slate-800 truncate">
                            {bet.period}
                          </div>
                          <div className="text-[11px] text-slate-400 mt-0.5">
                            {MODE_MAP[bet.mode].label} ·{' '}
                            {new Date(bet.createdAt).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                              second: '2-digit',
                            })}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0 pl-2">
                        <div className="text-right">
                          <div
                            className={`text-[11px] font-extrabold ${statusColor}`}
                          >
                            {statusLabel}
                          </div>
                          <div
                            className={`font-mono-num text-xs font-bold mt-0.5 ${
                              won
                                ? 'text-[#17B15E]'
                                : lost
                                ? 'text-[#EE3E3E]'
                                : 'text-slate-700'
                            }`}
                          >
                            {won
                              ? `+${formatINR(bet.payout)}`
                              : lost
                              ? formatINR(-bet.totalAmount)
                              : formatINR(bet.totalAmount)}
                          </div>
                        </div>
                        <ChevronDown
                          className={`w-4 h-4 text-slate-400 transition-transform ${
                            expanded ? 'rotate-180' : ''
                          }`}
                        />
                      </div>
                    </button>

                    {/* Expanded Order Details */}
                    {expanded && (
                      <div className="px-4 pb-3.5 pt-1 bg-[#F9FAFC] border-t border-slate-100 space-y-1.5 text-xs">
                        <div className="text-[11px] font-extrabold text-slate-700 mb-2">
                          Order Details
                        </div>
                        {[
                          { label: 'Order number', value: bet.orderNumber, mono: true },
                          { label: 'Period', value: bet.period, mono: true },
                          {
                            label: 'Purchase amount',
                            value: formatINR(bet.totalAmount),
                            mono: true,
                          },
                          {
                            label: 'Quantity',
                            value: `${bet.quantity} × X${bet.multiplier} (₹${bet.unitAmount})`,
                            mono: true,
                          },
                          {
                            label:
                              language === 'hi'
                                ? 'कॉन्ट्रैक्ट राशि (98%)'
                                : 'Contract amount (98%)',
                            value: formatINR(bet.contractAmount),
                            mono: true,
                            accent: 'text-red-600',
                          },
                          {
                            label:
                              language === 'hi'
                                ? 'सर्विस फीस (2%)'
                                : 'Service fee (2%)',
                            value: formatINR(bet.fee),
                            mono: true,
                          },
                          {
                            label: 'Result',
                            value:
                              bet.resultNumber !== undefined
                                ? `${bet.resultNumber} (${bet.resultColors?.join(' + ')}, ${
                                    bet.resultSize
                                  })`
                                : 'Waiting for draw...',
                          },
                          { label: 'Select', value: bet.selection?.label ?? '—' },
                          {
                            label: 'Status',
                            value: statusLabel,
                            accent: statusColor,
                          },
                          {
                            label: 'Win / Loss',
                            value:
                              bet.status === 'pending'
                                ? 'Pending'
                                : `${bet.netProfit >= 0 ? '+' : ''}${formatINR(
                                    bet.netProfit
                                  )}`,
                            mono: true,
                            accent: won
                              ? 'text-[#17B15E]'
                              : lost
                              ? 'text-[#EE3E3E]'
                              : 'text-amber-600',
                          },
                        ].map((item) => (
                          <div
                            key={item.label}
                            className="flex items-center justify-between gap-2 py-1 px-2.5 bg-white rounded-lg border border-slate-100"
                          >
                            <span className="text-slate-500 shrink-0">{item.label}</span>
                            <span
                              className={`font-bold truncate text-right min-w-0 ${
                                item.mono ? 'font-mono-num' : ''
                              } ${item.accent ?? 'text-slate-800'}`}
                            >
                              {item.value}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

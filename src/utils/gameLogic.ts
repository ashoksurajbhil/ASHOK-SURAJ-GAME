import {
  BetColor,
  BetSelection,
  BetSize,
  GameModeConfig,
  GameModeId,
  RoundResult,
  UserBet,
} from '../types/game';

export const GAME_MODES: GameModeConfig[] = [
  { id: '30s', label: 'WinGo 30s', shortLabel: '30Sec', durationSec: 30, modeCode: '01' },
  { id: '1m', label: 'WinGo 1Min', shortLabel: '1Min', durationSec: 60, modeCode: '02' },
  { id: '3m', label: 'WinGo 3Min', shortLabel: '3Min', durationSec: 180, modeCode: '03' },
  { id: '5m', label: 'WinGo 5Min', shortLabel: '5Min', durationSec: 300, modeCode: '04' },
];

export const MODE_MAP: Record<GameModeId, GameModeConfig> = {
  '30s': GAME_MODES[0],
  '1m': GAME_MODES[1],
  '3m': GAME_MODES[2],
  '5m': GAME_MODES[3],
};

export const PLATFORM_FEE_RATE = 0.02; // Standard 2% WinGo platform fee
export const INITIAL_BALANCE = 10000;
export const IST_OFFSET_SEC = 5 * 3600 + 30 * 60; // Exact UTC+05:30 offset (19800s)
export const IST_OFFSET_MS = 19800000; // Exact UTC+05:30 offset in ms (5.5 hours)

export const MIN_DEPOSIT_AMOUNT = 100;
export const MIN_WITHDRAW_AMOUNT = 110;
export const DAILY_CHECKIN_REWARDS = [50, 100, 150, 250, 400, 600, 1200] as const;
export const REFERRAL_SIGNUP_BONUS = 25;
export const REFERRAL_COMMISSION_RATE = 0.05; // 5% subordinate bet & deposit commission

export interface DailyMissionDef {
  id: 'first_bet' | 'bet_5' | 'first_win' | 'wager_1000';
  title: string;
  desc: string;
  target: number;
  reward: number;
  unit: 'bets' | 'wins' | '₹';
}

export const DAILY_MISSIONS_CATALOG: readonly DailyMissionDef[] = [
  {
    id: 'first_bet',
    title: 'Daily First Bet',
    desc: 'Place at least 1 bet today in any WinGo timer',
    target: 1,
    reward: 100,
    unit: 'bets',
  },
  {
    id: 'bet_5',
    title: 'Active Predictor',
    desc: 'Place 5 bets today across WinGo rounds',
    target: 5,
    reward: 250,
    unit: 'bets',
  },
  {
    id: 'first_win',
    title: 'Daily Victory Bonus',
    desc: 'Win at least 1 WinGo round today',
    target: 1,
    reward: 300,
    unit: 'wins',
  },
  {
    id: 'wager_1000',
    title: 'High Roller Milestone',
    desc: 'Reach ₹1,000 total wager volume today',
    target: 1000,
    reward: 500,
    unit: '₹',
  },
] as const;

export function normalizeMissionId(rawId: string): string {
  const cleaned = rawId.trim().toLowerCase().replace(/-/g, '_');
  return cleaned;
}

/**
 * Normalizes claimed missions from either the new date-keyed object format
 * `{ "2026-12-06": ["first_bet", "bet_5"] }` OR legacy array format
 * `["2026-12-06:first-bet"]` into a clean, deduplicated date-keyed map.
 */
export function normalizeClaimedMissionsMap(
  ...sources: unknown[]
): Record<string, string[]> {
  const map: Record<string, Set<string>> = {};

  const addEntry = (dateKey: string, missionId: string) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return;
    const norm = normalizeMissionId(missionId);
    if (!norm) return;
    if (!map[dateKey]) map[dateKey] = new Set();
    map[dateKey].add(norm);
  };

  for (const src of sources) {
    if (Array.isArray(src)) {
      for (const item of src) {
        if (typeof item !== 'string') continue;
        const sep = item.indexOf(':');
        if (sep > 0) {
          addEntry(item.slice(0, sep), item.slice(sep + 1));
        }
      }
    } else if (src && typeof src === 'object') {
      for (const [dateKey, list] of Object.entries(src as Record<string, unknown>)) {
        if (Array.isArray(list)) {
          for (const m of list) {
            if (typeof m === 'string') addEntry(dateKey, m);
          }
        }
      }
    }
  }

  // Keep most recent 14 IST calendar dates to keep Firestore user doc compact
  const sortedDates = Object.keys(map).sort().slice(-14);
  const out: Record<string, string[]> = {};
  for (const d of sortedDates) {
    out[d] = Array.from(map[d]);
  }
  return out;
}

// ============================================================================
// SERVER-SYNCED UTC CLOCK OFFSET (Prevents Phone Clock Manipulation)
// ============================================================================
let serverTimeOffsetMs = 0;

export function setServerTimeOffsetMs(offsetMs: number): void {
  if (Number.isFinite(offsetMs)) {
    serverTimeOffsetMs = Math.round(offsetMs);
  }
}

export function getServerTimeOffsetMs(): number {
  return serverTimeOffsetMs;
}

/** Returns current UTC timestamp adjusted by verified server clock offset */
export function getServerNowMs(): number {
  return Date.now() + serverTimeOffsetMs;
}

/**
 * Lightweight HTTP Date-header clock calibration against the app's hosting server
 * (zero Firestore quota cost). Corrects client clock skew even before login.
 */
export async function syncServerTimeFromHttpHeader(): Promise<number | null> {
  if (typeof window === 'undefined' || typeof fetch !== 'function') return null;
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 4000);
  try {
    const t0 = Date.now();
    const res = await fetch(`${window.location.origin}/?_t=${t0}`, {
      method: 'HEAD',
      cache: 'no-store',
      signal: controller.signal,
    });
    const t1 = Date.now();
    const dateHeader = res.headers.get('date');
    if (!dateHeader) return null;
    const serverMs = Date.parse(dateHeader);
    if (!Number.isFinite(serverMs)) return null;
    const midpointClientMs = (t0 + t1) / 2;
    const offset = serverMs - midpointClientMs;
    setServerTimeOffsetMs(offset);
    return offset;
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

/**
 * Returns YYYY-MM-DD strictly in IST (UTC+05:30) using UTC offset (`nowMs + 19800000`)
 * rather than device local timezone settings so changing phone timezone/clock
 * cannot bypass 24-hour check-in locks or reset Daily Missions early.
 */
export function getIstDateKey(nowMs: number = getServerNowMs()): string {
  const istDate = new Date(nowMs + IST_OFFSET_MS);
  const y = istDate.getUTCFullYear();
  const m = String(istDate.getUTCMonth() + 1).padStart(2, '0');
  const d = String(istDate.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getYesterdayIstDateKey(nowMs: number = getServerNowMs()): string {
  return getIstDateKey(nowMs - 86400 * 1000);
}

/** Returns exact UTC millisecond timestamp for 00:00:00 IST of the current IST day */
export function getStartOfIstDayMs(nowMs: number = getServerNowMs()): number {
  const istEpochSec = Math.floor((nowMs + IST_OFFSET_MS) / 1000);
  const secondsIntoIstDay = ((istEpochSec % 86400) + 86400) % 86400;
  const startOfIstDayUtcSec = istEpochSec - secondsIntoIstDay - IST_OFFSET_SEC;
  return startOfIstDayUtcSec * 1000;
}

export function getColorsForNumber(num: number): BetColor[] {
  if (num === 0) return ['red', 'violet'];
  if (num === 5) return ['green', 'violet'];
  if (num % 2 === 1) return ['green']; // 1, 3, 7, 9
  return ['red']; // 2, 4, 6, 8
}

export function getSizeForNumber(num: number): BetSize {
  return num >= 5 ? 'big' : 'small';
}

/**
 * Deterministic seeded hash of a Period ID -> digit 0..9.
 * Guarantees every user sees the exact same fallback result for any past period
 * that has not yet been written to Firestore.
 */
export function getDeterministicNumberForPeriod(period: string): number {
  let h = 0x811c9dc5;
  const input = `ASG-WINGO-V2:${period}`;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) % 10;
}

/**
 * Generates an authentic, strictly timezone-independent 14-digit WinGo Period ID
 * and synchronized countdown using pure UTC+05:30 (IST) integer epoch seconds
 * (`Math.floor(nowMs / 1000)` + 19800s).
 * Format: YYYYMMDD (8) + ModeCode (01=30s, 02=1m, 03=3m, 04=5m) + 4-digit daily round index
 * Example: 20261206020418
 */
export function getPeriodInfoForTime(modeId: GameModeId, nowMs: number) {
  const cfg = MODE_MAP[modeId];
  const utcEpochSec = Math.floor(nowMs / 1000);
  const istEpochSec = utcEpochSec + IST_OFFSET_SEC;

  const secondsIntoIstDay = ((istEpochSec % 86400) + 86400) % 86400;
  const startOfIstDayEpochSec = istEpochSec - secondsIntoIstDay;

  const istDate = new Date(startOfIstDayEpochSec * 1000);
  const year = istDate.getUTCFullYear();
  const month = String(istDate.getUTCMonth() + 1).padStart(2, '0');
  const day = String(istDate.getUTCDate()).padStart(2, '0');

  const roundIndex = Math.floor(secondsIntoIstDay / cfg.durationSec) + 1;
  const secondsIntoRound = secondsIntoIstDay % cfg.durationSec;
  const timeLeft = cfg.durationSec - secondsIntoRound;

  const periodStartSec =
    startOfIstDayEpochSec + (roundIndex - 1) * cfg.durationSec - IST_OFFSET_SEC;
  const periodStartMs = periodStartSec * 1000;
  const periodEndMs = (periodStartSec + cfg.durationSec) * 1000;

  const period = `${year}${month}${day}${cfg.modeCode}${String(roundIndex).padStart(4, '0')}`;
  return {
    period,
    roundIndex,
    timeLeft,
    periodStartMs,
    periodEndMs,
  };
}

/** Returns deterministic Period Info for the upcoming period immediately following the active one */
export function getNextPeriodInfo(modeId: GameModeId, nowMs: number) {
  const current = getPeriodInfoForTime(modeId, nowMs);
  return getPeriodInfoForTime(modeId, current.periodEndMs + 1000);
}

export function generateRoundResult(
  modeId: GameModeId,
  period: string,
  timestamp: number,
  forcedNumber?: number | null
): RoundResult {
  const number =
    typeof forcedNumber === 'number' && forcedNumber >= 0 && forcedNumber <= 9
      ? forcedNumber
      : getDeterministicNumberForPeriod(period);
  return {
    period,
    mode: modeId,
    number,
    colors: getColorsForNumber(number),
    size: getSizeForNumber(number),
    timestamp,
  };
}

/**
 * Builds a strict, unbroken descending sequence of completed periods for a mode
 * with ZERO skipped or duplicate periods. Uses canonical Firestore results when
 * present and deterministic seeded-hash fallbacks for any unwritten past periods.
 * Pass `excludePeriods` to withhold a just-finished period while waiting for
 * official Firestore confirmation (prevents any temporary/seeded number from flashing).
 */
export function buildContinuousHistory(
  modeId: GameModeId,
  nowMs: number,
  storedHistory: RoundResult[] = [],
  count = 60,
  excludePeriods?: ReadonlySet<string>
): RoundResult[] {
  const cfg = MODE_MAP[modeId];
  const durationMs = cfg.durationSec * 1000;
  const byPeriod = new Map<string, RoundResult>();

  for (const row of storedHistory) {
    if (
      row &&
      typeof row.period === 'string' &&
      typeof row.number === 'number' &&
      row.number >= 0 &&
      row.number <= 9 &&
      !byPeriod.has(row.period)
    ) {
      byPeriod.set(row.period, {
        period: row.period,
        mode: modeId,
        number: row.number,
        colors: getColorsForNumber(row.number),
        size: getSizeForNumber(row.number),
        timestamp: typeof row.timestamp === 'number' ? row.timestamp : nowMs,
      });
    }
  }

  const currentInfo = getPeriodInfoForTime(modeId, nowMs);
  const continuous: RoundResult[] = [];

  for (let i = 1; i <= count; i++) {
    const pastStartMs = currentInfo.periodStartMs - i * durationMs;
    const pastInfo = getPeriodInfoForTime(modeId, pastStartMs);
    if (excludePeriods && excludePeriods.has(pastInfo.period)) {
      continue;
    }
    const canonical = byPeriod.get(pastInfo.period);
    if (canonical) {
      continuous.push(canonical);
    } else {
      continuous.push(
        generateRoundResult(modeId, pastInfo.period, pastInfo.periodEndMs)
      );
    }
  }

  return continuous;
}

/**
 * Evaluates a user bet against a round result using exact official WinGo payout rules
 * applied to the post-2%-fee contractAmount:
 * - Number (0-9): exact match -> 9x
 * - Big (5-9) / Small (0-4): match -> 2x
 * - Violet: result 0 or 5 -> 4.5x
 * - Green: result 1, 3, 7, 9 -> 2x; result 5 (Green + Violet split) -> 1.5x
 * - Red: result 2, 4, 6, 8 -> 2x; result 0 (Red + Violet split) -> 1.5x
 */
export function evaluateBet(bet: UserBet, result: RoundResult): UserBet {
  let multiplier = 0;
  const num = result.number;
  const resultSize: BetSize = getSizeForNumber(num);
  const resultColors: BetColor[] = getColorsForNumber(num);

  if (bet.selection.category === 'number') {
    const pickedNum = Number(bet.selection.value);
    if (Number.isInteger(pickedNum) && pickedNum === num) {
      multiplier = 9;
    }
  } else if (bet.selection.category === 'size') {
    if (bet.selection.value === resultSize) {
      multiplier = 2;
    }
  } else if (bet.selection.category === 'color') {
    const picked = bet.selection.value as BetColor;
    if (picked === 'violet') {
      if (num === 0 || num === 5) {
        multiplier = 4.5;
      }
    } else if (picked === 'green') {
      if (num === 5) {
        multiplier = 1.5; // Exact Green + Violet split rule on 5
      } else if (num === 1 || num === 3 || num === 7 || num === 9) {
        multiplier = 2;
      }
    } else if (picked === 'red') {
      if (num === 0) {
        multiplier = 1.5; // Exact Red + Violet split rule on 0
      } else if (num === 2 || num === 4 || num === 6 || num === 8) {
        multiplier = 2;
      }
    }
  }

  const isWin = multiplier > 0;
  const safeTotal = Number.isFinite(bet.totalAmount)
    ? Math.max(0, bet.totalAmount)
    : 0;
  const safeContract =
    Number.isFinite(bet.contractAmount) && bet.contractAmount > 0
      ? bet.contractAmount
      : roundCurrency(safeTotal * (1 - PLATFORM_FEE_RATE));
  const payout = isWin ? roundCurrency(safeContract * multiplier) : 0;
  const netProfit = isWin
    ? roundCurrency(payout - safeTotal)
    : roundCurrency(-safeTotal);

  return {
    ...bet,
    status: isWin ? 'won' : 'lost',
    payout,
    netProfit,
    resultNumber: num,
    resultColors,
    resultSize,
  };
}

export function isBetWin(status: UserBet['status']): boolean {
  return status === 'won' || status === 'win';
}

export function isBetLoss(status: UserBet['status']): boolean {
  return status === 'lost' || status === 'loss';
}

export function getEstimatedMultiplier(selection: BetSelection): number {
  if (selection.category === 'number') return 9;
  if (selection.category === 'size') return 2;
  if (selection.value === 'violet') return 4.5;
  return 2;
}

export function seedInitialHistory(nowMs: number): Record<GameModeId, RoundResult[]> {
  const result = {} as Record<GameModeId, RoundResult[]>;
  for (const cfg of GAME_MODES) {
    result[cfg.id] = buildContinuousHistory(cfg.id, nowMs, [], 60);
  }
  return result;
}

export interface ChartNumberStats {
  missing: number[];
  avgMissing: number[];
  frequency: number[];
  maxConsecutive: number[];
}

export function computeChartStats(history: RoundResult[]): ChartNumberStats {
  const sample = history.slice(0, 100);
  const missing: number[] = [];
  const avgMissing: number[] = [];
  const frequency: number[] = [];
  const maxConsecutive: number[] = [];

  for (let digit = 0; digit <= 9; digit++) {
    let freq = 0;
    let firstSeenIndex = -1;
    let maxRun = 0;
    let currentRun = 0;
    const gaps: number[] = [];
    let currentGap = 0;

    for (let i = 0; i < sample.length; i++) {
      if (sample[i].number === digit) {
        freq++;
        if (firstSeenIndex === -1) firstSeenIndex = i;
        currentRun++;
        if (currentRun > maxRun) maxRun = currentRun;
        if (currentGap > 0) {
          gaps.push(currentGap);
          currentGap = 0;
        }
      } else {
        currentRun = 0;
        currentGap++;
      }
    }
    if (currentGap > 0) gaps.push(currentGap);

    missing.push(firstSeenIndex === -1 ? sample.length : firstSeenIndex);
    frequency.push(freq);
    maxConsecutive.push(maxRun);
    const avg =
      gaps.length > 0
        ? Math.round(gaps.reduce((sum, g) => sum + g, 0) / gaps.length)
        : sample.length;
    avgMissing.push(avg);
  }

  return { missing, avgMissing, frequency, maxConsecutive };
}

export function roundCurrency(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function formatINR(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const abs = Math.abs(safe);
  const formatted = abs.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return safe < 0 ? `-₹${formatted}` : `₹${formatted}`;
}

export function formatTimeMMSS(totalSeconds: number): {
  m1: string;
  m2: string;
  s1: string;
  s2: string;
} {
  const clamped = Math.max(0, totalSeconds);
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  const mStr = String(mins).padStart(2, '0');
  const sStr = String(secs).padStart(2, '0');
  return { m1: mStr[0], m2: mStr[1], s1: sStr[0], s2: sStr[1] };
}

export const INITIAL_MARQUEE_WINNERS = [
  'User 98***42 won ₹4,500.00 in WinGo 1Min',
  'User 73***19 won ₹12,600.00 in WinGo 30s',
  'User 89***05 won ₹8,820.00 in WinGo 3Min',
  'User 91***77 won ₹2,940.00 in WinGo 1Min',
  'User 62***84 won ₹17,640.00 in WinGo 5Min',
  'User 84***31 won ₹5,880.00 in WinGo 30s',
];

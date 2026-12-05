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
  { id: '30s', label: 'WinGo 30s', shortLabel: '30Sec', durationSec: 30, modeCode: '10005' },
  { id: '1m', label: 'WinGo 1Min', shortLabel: '1Min', durationSec: 60, modeCode: '10001' },
  { id: '3m', label: 'WinGo 3Min', shortLabel: '3Min', durationSec: 180, modeCode: '10002' },
  { id: '5m', label: 'WinGo 5Min', shortLabel: '5Min', durationSec: 300, modeCode: '10003' },
];

export const MODE_MAP: Record<GameModeId, GameModeConfig> = {
  '30s': GAME_MODES[0],
  '1m': GAME_MODES[1],
  '3m': GAME_MODES[2],
  '5m': GAME_MODES[3],
};

export const PLATFORM_FEE_RATE = 0.02; // Standard 2% WinGo platform fee
export const INITIAL_BALANCE = 10000;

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
 * Generates an authentic WinGo period ID synced to the current UTC/local day and round index.
 * Format: YYYYMMDD + modeCode(5) + 4-digit round index, e.g., 20261205100010421
 */
export function getPeriodInfoForTime(modeId: GameModeId, nowMs: number) {
  const cfg = MODE_MAP[modeId];
  const date = new Date(nowMs);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');

  const startOfDay = new Date(year, date.getMonth(), date.getDate()).getTime();
  const elapsedSec = Math.max(0, Math.floor((nowMs - startOfDay) / 1000));
  const roundIndex = Math.floor(elapsedSec / cfg.durationSec) + 1;
  const secondsIntoRound = elapsedSec % cfg.durationSec;
  const timeLeft = cfg.durationSec - secondsIntoRound;

  const period = `${year}${month}${day}${cfg.modeCode}${String(roundIndex).padStart(4, '0')}`;
  return {
    period,
    roundIndex,
    timeLeft,
  };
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
      : Math.floor(Math.random() * 10);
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
 * Evaluates a user bet against a round result using authentic WinGo payout multipliers
 * applied to the post-2%-fee contract amount.
 */
export function evaluateBet(bet: UserBet, result: RoundResult): UserBet {
  let multiplier = 0;

  if (bet.selection.category === 'number') {
    if (bet.selection.value === result.number) {
      multiplier = 9;
    }
  } else if (bet.selection.category === 'size') {
    if (bet.selection.value === result.size) {
      multiplier = 2;
    }
  } else if (bet.selection.category === 'color') {
    const picked = bet.selection.value as BetColor;
    if (picked === 'violet') {
      if (result.colors.includes('violet')) {
        multiplier = 4.5;
      }
    } else if (picked === 'green') {
      if (result.number === 5) {
        multiplier = 1.5; // Authentic half-violet rule on 5
      } else if (result.colors.includes('green')) {
        multiplier = 2;
      }
    } else if (picked === 'red') {
      if (result.number === 0) {
        multiplier = 1.5; // Authentic half-violet rule on 0
      } else if (result.colors.includes('red')) {
        multiplier = 2;
      }
    }
  }

  const isWin = multiplier > 0;
  const safeContract = Number.isFinite(bet.contractAmount)
    ? Math.max(0, bet.contractAmount)
    : 0;
  const safeTotal = Number.isFinite(bet.totalAmount)
    ? Math.max(0, bet.totalAmount)
    : 0;
  const payout = isWin ? roundCurrency(safeContract * multiplier) : 0;
  const netProfit = isWin
    ? roundCurrency(payout - safeTotal)
    : roundCurrency(-safeTotal);

  return {
    ...bet,
    status: isWin ? 'win' : 'loss',
    payout,
    netProfit,
    resultNumber: result.number,
    resultColors: result.colors,
    resultSize: result.size,
  };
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
    const list: RoundResult[] = [];
    // Seed 50 recent historical rounds stepping backwards
    for (let i = 1; i <= 50; i++) {
      const pastMs = nowMs - i * cfg.durationSec * 1000;
      const info = getPeriodInfoForTime(cfg.id, pastMs);
      list.push(generateRoundResult(cfg.id, info.period, pastMs));
    }
    result[cfg.id] = list;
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

import {
  DragonTigerRoundResult,
  DragonTigerSide,
  PlayingCard,
  PlayingCardSuit,
} from '../types/game';
import { getServerNowMs, roundCurrency } from './gameLogic';

export const DT_ROUND_DURATION_SEC = 30;
export const DT_BETTING_DURATION_SEC = 25;
export const DT_REVEAL_DURATION_SEC = 5;

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

const SUITS: Array<{
  suit: PlayingCardSuit;
  symbol: '♠' | '♥' | '♦' | '♣';
  color: 'red' | 'black';
}> = [
  { suit: 'spades', symbol: '♠', color: 'black' },
  { suit: 'hearts', symbol: '♥', color: 'red' },
  { suit: 'diamonds', symbol: '♦', color: 'red' },
  { suit: 'clubs', symbol: '♣', color: 'black' },
];

export function getCardRankLabel(rank: number): string {
  if (rank === 1) return 'A';
  if (rank === 11) return 'J';
  if (rank === 12) return 'Q';
  if (rank === 13) return 'K';
  return String(Math.min(13, Math.max(1, Math.floor(rank))));
}

export function buildPlayingCard(rank: number, suitIndex: number): PlayingCard {
  const safeRank = Math.min(13, Math.max(1, Math.floor(rank)));
  const suitInfo = SUITS[((suitIndex % 4) + 4) % 4];
  return {
    rank: safeRank,
    label: getCardRankLabel(safeRank),
    suit: suitInfo.suit,
    symbol: suitInfo.symbol,
    color: suitInfo.color,
  };
}

export interface DragonTigerPeriodInfo {
  period: string;
  roundNumber: number;
  timeLeft: number; // 30 down to 1
  bettingTimeLeft: number; // 25 down to 0
  phase: 'betting' | 'dealing';
  periodStartMs: number;
  periodEndMs: number;
}

/**
 * Synchronized 30-second Dragon Tiger clock anchored to IST calendar days.
 * 25 seconds Betting Open + 5 seconds Card Reveal ("Dealing Cards").
 * Period format: YYYYMMDD + "DT" + 4-digit round number (e.g. 20261209DT0412).
 */
export function getDragonTigerPeriodInfo(
  nowMs: number = getServerNowMs()
): DragonTigerPeriodInfo {
  const istMs = nowMs + IST_OFFSET_MS;
  const istDate = new Date(istMs);
  const year = istDate.getUTCFullYear();
  const month = String(istDate.getUTCMonth() + 1).padStart(2, '0');
  const day = String(istDate.getUTCDate()).padStart(2, '0');
  const datePrefix = `${year}${month}${day}`;

  const msIntoDay =
    istDate.getUTCHours() * 3600000 +
    istDate.getUTCMinutes() * 60000 +
    istDate.getUTCSeconds() * 1000 +
    istDate.getUTCMilliseconds();

  const durationMs = DT_ROUND_DURATION_SEC * 1000;
  const roundIndex = Math.floor(msIntoDay / durationMs); // 0 .. 2879
  const roundNumber = roundIndex + 1;
  const elapsedInRoundMs = msIntoDay % durationMs;
  const periodStartMs = nowMs - elapsedInRoundMs;
  const periodEndMs = periodStartMs + durationMs;

  const remainingMs = Math.max(0, durationMs - elapsedInRoundMs);
  const timeLeft = Math.min(
    DT_ROUND_DURATION_SEC,
    Math.max(1, Math.ceil(remainingMs / 1000))
  );
  const phase: 'betting' | 'dealing' =
    timeLeft <= DT_REVEAL_DURATION_SEC ? 'dealing' : 'betting';
  const bettingTimeLeft =
    phase === 'betting' ? Math.max(0, timeLeft - DT_REVEAL_DURATION_SEC) : 0;

  const period = `${datePrefix}DT${String(roundNumber).padStart(4, '0')}`;
  return {
    period,
    roundNumber,
    timeLeft,
    bettingTimeLeft,
    phase,
    periodStartMs,
    periodEndMs,
  };
}

export function getNextDragonTigerPeriodInfo(
  nowMs: number = getServerNowMs()
): DragonTigerPeriodInfo {
  const current = getDragonTigerPeriodInfo(nowMs);
  return getDragonTigerPeriodInfo(current.periodEndMs + 1000);
}

/**
 * Deterministic 32-bit hash for reproducible fair draws per period ID.
 */
function hashPeriodString(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function nextPrng(state: number): number {
  let x = state || 123456789;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  return x >>> 0;
}

/**
 * Generates a valid 52-card Dragon vs Tiger deal.
 * If forcedWinner is specified ('dragon' | 'tiger' | 'tie'), guarantees the cards match it.
 */
export function generateDragonTigerRound(
  period: string,
  timestamp: number,
  forcedWinner?: DragonTigerSide | null
): DragonTigerRoundResult {
  let r = hashPeriodString(`ashok_suraj_dt_${period}`);
  const roll = (max: number) => {
    r = nextPrng(r);
    return r % max;
  };

  let dRank: number;
  let tRank: number;
  const dSuit = roll(4);
  let tSuit = roll(4);

  if (forcedWinner === 'tie') {
    dRank = roll(13) + 1;
    tRank = dRank;
    if (tSuit === dSuit) {
      tSuit = (dSuit + 1 + roll(3)) % 4;
    }
  } else if (forcedWinner === 'dragon') {
    // Dragon strictly higher: dRank in 2..13, tRank in 1..(dRank-1)
    dRank = roll(12) + 2;
    tRank = roll(dRank - 1) + 1;
  } else if (forcedWinner === 'tiger') {
    // Tiger strictly higher: tRank in 2..13, dRank in 1..(tRank-1)
    tRank = roll(12) + 2;
    dRank = roll(tRank - 1) + 1;
  } else {
    // Fair 52-card deck draw without replacement
    const dIdx = roll(52);
    let tIdx = roll(51);
    if (tIdx >= dIdx) tIdx += 1;
    const dragonCard = buildPlayingCard((dIdx % 13) + 1, Math.floor(dIdx / 13));
    const tigerCard = buildPlayingCard((tIdx % 13) + 1, Math.floor(tIdx / 13));
    const winner: DragonTigerSide =
      dragonCard.rank > tigerCard.rank
        ? 'dragon'
        : tigerCard.rank > dragonCard.rank
        ? 'tiger'
        : 'tie';
    return {
      period,
      dragonCard,
      tigerCard,
      winner,
      timestamp,
    };
  }

  const dragonCard = buildPlayingCard(dRank, dSuit);
  const tigerCard = buildPlayingCard(tRank, tSuit);
  const winner: DragonTigerSide =
    dragonCard.rank > tigerCard.rank
      ? 'dragon'
      : tigerCard.rank > dragonCard.rank
      ? 'tiger'
      : 'tie';

  return {
    period,
    dragonCard,
    tigerCard,
    winner,
    timestamp,
  };
}

/**
 * Evaluates a Dragon Tiger bet against the settled round winner.
 * - Dragon / Tiger: 2x payout on win; 50% stake refund if result is Tie; 0 on loss.
 * - Tie: 9x payout on Tie; 0 otherwise.
 */
export function evaluateDragonTigerBet(
  side: DragonTigerSide,
  amount: number,
  winner: DragonTigerSide
): {
  status: 'won' | 'lost' | 'refund';
  payout: number;
  netProfit: number;
} {
  const stake = roundCurrency(amount);
  if (side === 'tie') {
    if (winner === 'tie') {
      const payout = roundCurrency(stake * 9);
      return {
        status: 'won',
        payout,
        netProfit: roundCurrency(payout - stake),
      };
    }
    return {
      status: 'lost',
      payout: 0,
      netProfit: -stake,
    };
  }

  // Dragon or Tiger
  if (winner === side) {
    const payout = roundCurrency(stake * 2);
    return {
      status: 'won',
      payout,
      netProfit: roundCurrency(payout - stake),
    };
  }
  if (winner === 'tie') {
    const refund = roundCurrency(stake * 0.5);
    return {
      status: 'refund',
      payout: refund,
      netProfit: roundCurrency(refund - stake),
    };
  }
  return {
    status: 'lost',
    payout: 0,
    netProfit: -stake,
  };
}

export function seedDragonTigerHistory(
  count: number = 18,
  nowMs: number = getServerNowMs()
): DragonTigerRoundResult[] {
  const current = getDragonTigerPeriodInfo(nowMs);
  const results: DragonTigerRoundResult[] = [];
  for (let i = 1; i <= count; i++) {
    const pastTime = current.periodStartMs - i * DT_ROUND_DURATION_SEC * 1000 + 1000;
    const pastInfo = getDragonTigerPeriodInfo(pastTime);
    results.push(generateDragonTigerRound(pastInfo.period, pastInfo.periodEndMs, null));
  }
  return results;
}

export type GameModeId = '30s' | '1m' | '3m' | '5m';

export interface GameModeConfig {
  id: GameModeId;
  label: string;
  shortLabel: string;
  durationSec: number;
  modeCode: string;
}

export type BetCategory = 'color' | 'number' | 'size';
export type BetColor = 'green' | 'violet' | 'red';
export type BetSize = 'big' | 'small';

export interface BetSelection {
  category: BetCategory;
  value: BetColor | BetSize | number;
  label: string;
}

export interface RoundResult {
  period: string;
  mode: GameModeId;
  number: number; // 0-9
  colors: BetColor[]; // e.g., ['red', 'violet'] for 0, ['green', 'violet'] for 5
  size: BetSize; // 5-9 = 'big', 0-4 = 'small'
  timestamp: number;
}

export type BetStatus = 'pending' | 'win' | 'loss';

export interface UserBet {
  id: string;
  orderNumber: string;
  period: string;
  mode: GameModeId;
  selection: BetSelection;
  unitAmount: number; // 1, 10, 100, 1000
  quantity: number;
  multiplier: number;
  totalAmount: number;
  fee: number; // 2% platform fee
  contractAmount: number; // 98% of totalAmount
  status: BetStatus;
  payout: number; // Gross payout credited on win (0 on loss)
  netProfit: number; // payout - totalAmount on win, -totalAmount on loss
  resultNumber?: number;
  resultColors?: BetColor[];
  resultSize?: BetSize;
  createdAt: number;
}

export type TransactionType = 'deposit' | 'withdraw' | 'bet' | 'win' | 'bonus' | 'reset';

export interface WalletTransaction {
  id: string;
  type: TransactionType;
  amount: number; // positive for credit, negative for debit
  balanceAfter: number;
  title: string;
  subtitle: string;
  timestamp: number;
}

export interface ActivityState {
  checkInStreak: number; // 0 to 7
  lastCheckInDate: string | null; // YYYY-MM-DD
  claimedMissions: string[];
}

export type Language = 'en' | 'hi';

export interface UserSettings {
  soundEnabled: boolean;
  language: Language;
  autoCloseResult: boolean;
  nickname: string;
  uid: string;
  inviteCode: string;
}

export type NavTab = 'home' | 'activity' | 'promotion' | 'wallet' | 'account';
export type HistoryTab = 'game' | 'chart' | 'my';

export interface ResultPopupData {
  period: string;
  mode: GameModeId;
  result: RoundResult;
  totalBet: number;
  totalPayout: number;
  netProfit: number;
  isWin: boolean;
  betsCount: number;
}

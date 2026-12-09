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

export type BetStatus = 'pending' | 'won' | 'lost' | 'win' | 'loss';

export interface UserBet {
  id: string;
  userId: string;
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

export type TransactionType =
  | 'deposit'
  | 'withdraw'
  | 'bet'
  | 'win'
  | 'bonus'
  | 'reset'
  | 'admin_adjust'
  | 'refund';

export interface WalletTransaction {
  id: string;
  userId: string;
  type: TransactionType;
  amount: number; // positive for credit, negative for debit
  balanceAfter: number;
  title: string;
  subtitle: string;
  status?: PaymentRequestStatus;
  timestamp: number;
}

export interface BankAccountDetails {
  holderName: string;
  accountNumber: string;
  ifsc: string;
}

export interface CommissionEntry {
  id: string;
  fromUid: string;
  source: 'signup' | 'deposit' | 'bet';
  baseAmount: number;
  commission: number;
  timestamp: number;
}

export interface ActivityState {
  checkInStreak: number; // 0 to 7
  lastCheckInDate: string | null; // YYYY-MM-DD (IST)
  claimedMissions: Record<string, string[]>; // e.g., { "2026-12-06": ["first_bet", "bet_5"] }
  commissionBalance?: number; // Claimable referral commission wallet
  totalCommissionEarned?: number; // Lifetime referral commission earned
  commissionHistory?: CommissionEntry[]; // Recent referral commission entries
  bankAccount?: BankAccountDetails;
  upiId?: string;
}

export type Language = 'en' | 'hi';

export type UserRole = 'user' | 'admin';
export type UserStatus = 'active' | 'blocked';

export interface UserAccount {
  id: string;
  uid: string; // 6-digit unique UID
  mobile: string; // 10-digit mobile
  password: string;
  nickname: string;
  inviteCode: string;
  referredBy?: string; // Referrer's mobile (or legacy invite code)
  referredByCode?: string; // Referrer's invite code
  deviceId?: string; // Persistent device fingerprint ID for anti-fraud
  referralCommissionDisabled?: boolean; // Disabled when >2 accounts already exist on same device
  role: UserRole;
  status: UserStatus;
  balance: number;
  firstDepositBonusClaimed?: boolean;
  totalDeposited?: number;
  totalBonusReceived?: number;
  requiredWager?: number;
  completedWager?: number;
  totalWagered?: number;
  createdAt: number;
  claimedMissions?: Record<string, string[]>;
  activity: ActivityState;
}

export type PaymentRequestType = 'deposit' | 'withdraw';
export type PaymentRequestStatus = 'pending' | 'approved' | 'rejected';

export interface PaymentRequest {
  id: string;
  userId: string;
  userUid: string;
  userMobile: string;
  type: PaymentRequestType;
  amount: number;
  reference: string; // 12-digit UTR (deposit) or UPI / Bank Account details (withdraw)
  method?: 'upi' | 'bank';
  status: PaymentRequestStatus;
  bonusCredited?: number;
  totalCredited?: number;
  bonusType?: 'first_deposit' | 'daily_reload' | null;
  bonusTitle?: string;
  createdAt: number;
  approvedAt?: number;
  processedAt?: number;
}

export interface FirstDepositSlab {
  target: number;
  bonus: number;
  wagerMultiplier: number;
}

export interface WagerRebateSlab {
  wagerTarget: number;
  cashback: number;
}

export interface WinStreakSlab {
  streak: number;
  reward: number;
}

export interface PromoConfig {
  firstDepositSlabs: FirstDepositSlab[];
  dailyReloadPercent: number;
  dailyReloadMax: number;
  wagerRebateSlabs: WagerRebateSlab[];
  checkInRewards: number[];
  referralBonusPerUser: number;
  levelCommissions: [number, number, number];
  winStreakSlabs: WinStreakSlab[];
}

export type PromoBannerTarget =
  | 'activity'
  | 'deposit'
  | 'promotion'
  | 'first_deposit';

export interface PromoBannerItem {
  id: string;
  title: string;
  subtitle: string;
  imageUrl?: string;
  badge?: string;
  targetTab: PromoBannerTarget;
}

export interface SiteConfig {
  siteName: string;
  announcement: string;
  welcomeBonus: number;
  upiId: string;
  upiName: string;
  upiQrUrl?: string;
  qrUrl?: string;
  supportWhatsapp?: string;
  supportTelegram?: string;
  websiteUrl?: string;
  websiteQrUrl?: string;
  heroBannerGifUrl?: string;
  dragonImageUrl?: string;
  tigerImageUrl?: string;
  dragonWinGifUrl?: string;
  tigerWinGifUrl?: string;
  promoBanners?: PromoBannerItem[];
  promoConfig?: PromoConfig;
}

export type SupportSender = 'user' | 'admin';

export interface SupportMessage {
  id: string;
  userMobile: string;
  userUid: string;
  userNickname: string;
  sender: SupportSender;
  text: string;
  createdAt: number;
  readByAdmin: boolean;
}

export type ForcedResultsMap = Record<GameModeId, number | null>;
export type PeriodPresetsMap = Record<GameModeId, Record<string, number>>;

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

export type HomeGameId = 'lobby' | 'wingo' | 'dragontiger';

export type DragonTigerSide = 'dragon' | 'tiger' | 'tie';
export type PlayingCardSuit = 'spades' | 'hearts' | 'diamonds' | 'clubs';

export interface PlayingCard {
  rank: number; // 1 (Ace, lowest) to 13 (King, highest)
  label: string; // 'A', '2'..'10', 'J', 'Q', 'K'
  suit: PlayingCardSuit;
  symbol: '♠' | '♥' | '♦' | '♣';
  color: 'red' | 'black';
}

export interface DragonTigerRoundResult {
  period: string;
  dragonCard: PlayingCard;
  tigerCard: PlayingCard;
  winner: DragonTigerSide;
  timestamp: number;
}

export type DragonTigerBetStatus = 'pending' | 'won' | 'lost' | 'refund';

export interface DragonTigerBet {
  id: string;
  userId: string;
  mode: 'dragon_tiger';
  gameType: 'dragon_tiger';
  orderNumber: string;
  period: string;
  side: DragonTigerSide;
  amount: number;
  status: DragonTigerBetStatus;
  payout: number;
  netProfit: number;
  dragonCard?: PlayingCard;
  tigerCard?: PlayingCard;
  winner?: DragonTigerSide;
  createdAt: number;
}

export interface DragonTigerControlState {
  forcedResult: DragonTigerSide | null;
  periodPresets: Record<string, DragonTigerSide>;
  history: DragonTigerRoundResult[];
}


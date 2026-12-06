export type Suit = "s" | "h" | "d" | "c";
export type Rank = "A" | "2" | "3" | "4" | "5" | "6" | "7" | "8" | "9" | "10" | "J" | "Q" | "K";
export type Card = { rank: Rank; suit: Suit };

export type HandStatus = "active" | "stand" | "bust" | "blackjack";
export type HandResult = "win" | "lose" | "push";

export type Hand = {
  cards: Card[];
  stake: number;
  status: HandStatus;
  doubled: boolean;
  fromSplit: boolean;
  result?: HandResult;
  payout?: number;
};

export type PublicPlayer = {
  id: string;
  name: string;
  color: string;
  chips: number;
  bet: number;
  hands: Hand[];
  activeHand: number | null;
  insurance: number | null;
  insurancePayout: number;
  connected: boolean;
};

export type Player = PublicPlayer & {
  tokenHash: string;
  socketId: string | null;
  disconnectedAt: number | null;
};

export type GameSettings = {
  startingChips: number;
  minBet: number;
  maxBet: number;
  dealerHitsSoft17: boolean;
};

export type Phase = "lobby" | "betting" | "insurance" | "playing" | "settled" | "over";

export type LogEntry = { text: string; pid?: string; chat?: boolean };

export type Table = {
  code: string;
  phase: Phase;
  players: Player[];
  settings: GameSettings;
  dealer: { cards: Card[]; revealed: boolean };
  shoe: Card[];
  round: number;
  log: LogEntry[];
  deadline: number | null;
  winner?: string;
};

export type ClientTable = Omit<Table, "shoe" | "players"> & { players: PublicPlayer[] };

export type TableSummary = {
  code: string;
  phase: Phase;
  players: number;
  online: number;
  capacity: number;
  minBet: number;
  maxBet: number;
};

export type Session = { playerId: string; token: string; code: string };

export type ClientToServerEvents = {
  createTable: (name: string) => void;
  joinTable: (code: string, name: string) => void;
  resume: (code: string, token: string) => void;
  leaveTable: () => void;
  start: () => void;
  updateSettings: (patch: Partial<GameSettings>) => void;
  kick: (targetId: string) => void;
  setBet: (amount: number) => void;
  deal: () => void;
  insurance: (amount: number) => void;
  split: () => void;
  hit: () => void;
  stand: () => void;
  double: () => void;
  nextRound: () => void;
  rebuy: () => void;
  chat: (text: string) => void;
  restart: () => void;
  toLobby: () => void;
  endGame: () => void;
};

export type ServerToClientEvents = {
  tables: (tables: TableSummary[]) => void;
  session: (session: Session) => void;
  state: (table: ClientTable) => void;
  error: (message: string) => void;
  resumeFailed: (message: string) => void;
  kicked: () => void;
  sessionReplaced: () => void;
};

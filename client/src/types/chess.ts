export type GameMode = 'ai' | 'local';
export type DifficultyLevel = 1 | 2 | 3 | 4;
export type PlayerColor = 'w' | 'b';
export type SidePreference = 'w' | 'b' | 'random';
export type PieceType = 'p' | 'n' | 'b' | 'r' | 'q' | 'k';
export type PromotionPiece = 'q' | 'r' | 'b' | 'n';
export type RatingCategory = 'bullet' | 'blitz' | 'rapid';

export interface TimeControl {
  id: string;
  label: string;
  category: 'Bullet' | 'Blitz' | 'Rapid' | 'Serbest';
  ratingCategory: RatingCategory;
  initialSeconds: number; // 0 ise süresiz
  incrementSeconds: number;
}

export interface DifficultyConfig {
  level: DifficultyLevel;
  name: string;
  shortName: string;
  elo: number;
  depth: number;
  description: string;
}

export interface MoveRecord {
  ply: number;
  moveNumber: number;
  color: PlayerColor;
  san: string;
  from: string;
  to: string;
  fen: string;
  captured?: PieceType;
  promotion?: PromotionPiece;
  flags: string;
  isCheck: boolean;
  isCheckmate: boolean;
}

export type GameStatus =
  | 'playing'
  | 'checkmate'
  | 'stalemate'
  | 'draw_repetition'
  | 'draw_insufficient'
  | 'draw_fifty'
  | 'resigned'
  | 'timeout';

export interface GameResult {
  status: GameStatus;
  winner: PlayerColor | 'draw' | null;
  reason: string;
  detail: string;
}

export interface PendingPromotion {
  from: string;
  to: string;
  color: PlayerColor;
}

export interface PlayRouteConfig {
  mode: GameMode;
  difficulty: DifficultyLevel;
  playerSide: SidePreference;
  timeControl: TimeControl;
  whiteName?: string;
  blackName?: string;
  autoFlipLocal?: boolean;
}

export interface MaterialSummary {
  capturedByWhite: PieceType[];
  capturedByBlack: PieceType[];
  whiteAdvantage: number;
  blackAdvantage: number;
}

export interface UserRatings {
  bullet: number;
  blitz: number;
  rapid: number;
  puzzle?: number;
}

export interface MatchHistoryEntry {
  id: string;
  playedAt: string;
  mode: GameMode;
  timeControlLabel: string;
  category: 'Bullet' | 'Blitz' | 'Rapid' | 'Serbest';
  ratingCategory: RatingCategory;
  playerColor: PlayerColor;
  opponentName: string;
  opponentElo: number;
  outcome: 'win' | 'loss' | 'draw';
  reason: string;
  eloDelta: number;
  moveCount: number;
  pgn: string;
}

export interface UserAccount {
  id: string;
  username: string;
  email: string;
  role?: 'admin' | 'user';
  isVerified?: boolean;
  createdAt: string;
  ratings: UserRatings;
  matches: MatchHistoryEntry[];
}

export interface LeaderboardPlayer {
  id: string;
  username: string;
  title?: 'GM' | 'IM' | 'FM' | 'NM';
  rating: number;
  gamesPlayed: number;
  isCurrentUser?: boolean;
}

export const DIFFICULTY_CONFIGS: Record<DifficultyLevel, DifficultyConfig> = {
  1: {
    level: 1,
    name: 'Seviye 1 — Acemi',
    shortName: 'Acemi',
    elo: 1100,
    depth: 1,
    description: 'Başlangıç seviyesi, rahat tempo',
  },
  2: {
    level: 2,
    name: 'Seviye 2 — Kulüp',
    shortName: 'Kulüp',
    elo: 1400,
    depth: 2,
    description: 'Dengeli gelişim ve temel taktikler',
  },
  3: {
    level: 3,
    name: 'Seviye 3 — Usta',
    shortName: 'Usta',
    elo: 1700,
    depth: 3,
    description: 'Alpha-Beta + durgunluk aramalı taktik oyun',
  },
  4: {
    level: 4,
    name: 'Seviye 4 — Büyükusta',
    shortName: 'Büyükusta',
    elo: 2000,
    depth: 4,
    description: 'Derin arama ve yüksek pozisyonel disiplin',
  },
};

/** Lobi 3x3 Hızlı Eşleşme Izgarası için 7 standart Lichess temposu */
export const LOBBY_TIME_CONTROLS: TimeControl[] = [
  { id: '1+0', label: '1+0', category: 'Bullet', ratingCategory: 'bullet', initialSeconds: 60, incrementSeconds: 0 },
  { id: '2+1', label: '2+1', category: 'Bullet', ratingCategory: 'bullet', initialSeconds: 120, incrementSeconds: 1 },
  { id: '3+0', label: '3+0', category: 'Blitz', ratingCategory: 'blitz', initialSeconds: 180, incrementSeconds: 0 },
  { id: '3+2', label: '3+2', category: 'Blitz', ratingCategory: 'blitz', initialSeconds: 180, incrementSeconds: 2 },
  { id: '5+0', label: '5+0', category: 'Blitz', ratingCategory: 'blitz', initialSeconds: 300, incrementSeconds: 0 },
  { id: '10+0', label: '10+0', category: 'Rapid', ratingCategory: 'rapid', initialSeconds: 600, incrementSeconds: 0 },
  { id: '15+10', label: '15+10', category: 'Rapid', ratingCategory: 'rapid', initialSeconds: 900, incrementSeconds: 10 },
];

export const UNLIMITED_TIME_CONTROL: TimeControl = {
  id: 'unlimited',
  label: 'Süresiz',
  category: 'Serbest',
  ratingCategory: 'rapid',
  initialSeconds: 0,
  incrementSeconds: 0,
};

export const ALL_TIME_CONTROLS: TimeControl[] = [...LOBBY_TIME_CONTROLS, UNLIMITED_TIME_CONTROL];

export const DEFAULT_TIME_CONTROL: TimeControl = LOBBY_TIME_CONTROLS[4]; // 5+0 Blitz

export const PIECE_VALUES: Record<Exclude<PieceType, 'k'>, number> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
};

export const PIECE_NAMES_TR: Record<PromotionPiece, string> = {
  q: 'Vezir',
  r: 'Kale',
  b: 'Fil',
  n: 'At',
};

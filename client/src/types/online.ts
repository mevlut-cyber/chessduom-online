import type { MoveRecord, PlayerColor, RatingCategory, UserRatings } from './chess';

/** Sunucudan gelen canlı oda, eşleşme, arama, DM ve meydan okuma veri modelleri */

export type OnlineRoomStatus = 'waiting' | 'playing' | 'finished';

export interface OnlinePlayerView {
  name: string;
  username?: string | null;
  elo: number;
  connected: boolean;
  disconnectRemainingMs: number | null;
}

export interface OnlineTimeControl {
  initialSeconds: number;
  incrementSeconds: number;
  label: string;
  category: 'Bullet' | 'Blitz' | 'Rapid' | 'Klasik';
  ratingCategory: RatingCategory;
}

export interface EloChangeDetail {
  before: number;
  after: number;
  delta: number;
}

export interface OnlineGameResult {
  winner: PlayerColor | 'draw';
  code: string;
  reason: string;
  detail: string;
  eloChanges?: {
    w: EloChangeDetail;
    b: EloChangeDetail;
  };
  tournamentPoints?: {
    w: { pointsEarned: number; onFire: boolean };
    b: { pointsEarned: number; onFire: boolean };
  };
}

export interface OnlineRoomState {
  roomId: string;
  status: OnlineRoomStatus;
  rated?: boolean;
  source?: 'friend' | 'matchmaking' | 'challenge' | 'tournament';
  tournamentId?: string | null;
  tournamentName?: string | null;
  closed: boolean;
  gameNumber: number;
  timeControl: OnlineTimeControl;
  fen: string;
  pgn: string;
  turn: PlayerColor;
  moves: MoveRecord[];
  players: { w: OnlinePlayerView | null; b: OnlinePlayerView | null };
  clocks: { w: number; b: number };
  clockRunning: boolean;
  result: OnlineGameResult | null;
  drawOffer: PlayerColor | null;
  rematchOffer: PlayerColor | null;
  spectatorCount: number;
  serverTime: number;
  yourColor: PlayerColor | null;
}

export interface OnlineClockSync {
  roomId: string;
  clocks: { w: number; b: number };
  turn: PlayerColor;
  clockRunning: boolean;
  serverTime: number;
  players: {
    w: { connected: boolean; disconnectRemainingMs: number | null } | null;
    b: { connected: boolean; disconnectRemainingMs: number | null } | null;
  };
}

export interface OnlineChatMessage {
  id: string;
  roomId: string;
  senderId: string;
  senderName: string;
  senderRole: PlayerColor | 'spectator' | 'system';
  text: string;
  filtered: boolean;
  createdAt: number;
}

export interface ServerStats {
  onlinePlayers: number;
  activeGames: number;
  waitingRooms: number;
  totalRooms: number;
  queueWaiting?: number;
}

export interface PlayerSearchItem {
  username: string;
  title: 'GM' | 'IM' | 'FM' | 'NM' | null;
  roleLabel: string;
  online: boolean;
  ratings: UserRatings;
  stats: { wins: number; losses: number; draws: number };
}

export interface PublicPlayerProfile extends PlayerSearchItem {
  id: string;
  createdAt: string;
  matches: Array<{
    id: string;
    playedAt: string;
    mode: string;
    timeControlLabel: string;
    category: string;
    ratingCategory: RatingCategory;
    playerColor: PlayerColor;
    opponentName: string;
    opponentElo: number;
    outcome: 'win' | 'loss' | 'draw';
    reason: string;
    eloDelta: number;
    moveCount: number;
    pgn: string;
  }>;
}

export interface LiveLeaderboardPlayer {
  id: string;
  username: string;
  title: 'GM' | 'IM' | 'FM' | 'NM' | null;
  roleLabel: string;
  rating: number;
  gamesPlayed: number;
  stats: { wins: number; losses: number; draws: number };
  online: boolean;
}

export interface MatchFoundPayload {
  roomId: string;
  color: PlayerColor;
  rated: boolean;
  timeControl: OnlineTimeControl;
  opponent: { name: string; elo: number };
}

export interface IncomingChallenge {
  challengeId: string;
  from: {
    username: string;
    elo: number;
    title: string | null;
  };
  timeControl: OnlineTimeControl;
  rated: boolean;
  expiresAt: number;
}

export interface ServerDmContact {
  username: string;
  title: string | null;
  roleLabel: string;
  elo: number;
  online: boolean;
}

export interface ServerDmMessage {
  id: string;
  from: string;
  to: string;
  text: string;
  timestamp: string;
  read: boolean;
}

export interface ServerDmThread {
  peerUsername: string;
  updatedAt: string;
  messages: ServerDmMessage[];
}

export interface AckResponse {
  ok: boolean;
  error?: string;
}

export interface CreateRoomAck extends AckResponse {
  roomId?: string;
  role?: PlayerColor;
}

export interface JoinRoomAck extends AckResponse {
  role?: PlayerColor | 'spectator';
  chat?: OnlineChatMessage[];
  state?: OnlineRoomState;
}

export interface ArenaStanding {
  playerId: string;
  username: string | null;
  name: string;
  elo: number;
  score: number;
  streak: number;
  onFire: boolean;
  wins: number;
  draws: number;
  losses: number;
  pointLog: number[];
  connected: boolean;
  ready: boolean;
  inGame: boolean;
  currentRoomId: string | null;
}

export interface ArenaTournamentSummary {
  id: string;
  name: string;
  status: 'upcoming' | 'active' | 'finished';
  isHourly?: boolean;
  teamId?: string | null;
  teamName?: string | null;
  timeControl: OnlineTimeControl;
  durationMinutes: number;
  createdBy: string;
  startsAt: number;
  endsAt: number;
  remainingMs: number;
  startsInMs?: number;
  playerCount: number;
  readyCount: number;
  activeGameCount: number;
  leader: { name: string; score: number; onFire: boolean } | null;
}

export interface ArenaTournamentDetail extends ArenaTournamentSummary {
  standings: ArenaStanding[];
  recentGames: Array<{
    roomId: string;
    whiteName: string;
    blackName: string;
    whiteElo: number;
    blackElo: number;
    result: string;
    finishedAt: number;
  }>;
  serverTime: number;
}

export interface TeamMember {
  username: string;
  title: string | null;
  elo: number;
  role: 'founder' | 'admin' | 'member';
  online: boolean;
}

export interface TeamPendingRequest {
  username: string;
  title: string | null;
  elo: number;
  requestedAt: string;
}

export interface TeamAnnouncement {
  id: string;
  title: string;
  body: string;
  author: string;
  pinned: boolean;
  createdAt: string;
}

export interface TeamChatMessage {
  id: string;
  senderUsername: string;
  senderTitle: string | null;
  text: string;
  createdAt: string;
}

export interface TeamSummary {
  id: string;
  name: string;
  description: string;
  official: boolean;
  joinPolicy: 'open' | 'approval';
  founder: string;
  memberCount: number;
  announcementCount: number;
  activeTournamentCount: number;
  isMember: boolean;
  isAdmin: boolean;
  hasPendingRequest: boolean;
  createdAt: string;
}

export interface TeamDetail extends TeamSummary {
  members: TeamMember[];
  pendingRequests: TeamPendingRequest[];
  announcements: TeamAnnouncement[];
  chat: TeamChatMessage[];
  tournaments: ArenaTournamentSummary[];
}

export interface TvGameItem {
  roomId: string;
  avgElo: number;
  rated: boolean;
  source: string;
  tournamentId: string | null;
  tournamentName: string | null;
  timeControl: OnlineTimeControl;
  fen: string;
  movesCount: number;
  clocks: { w: number; b: number };
  turn: PlayerColor;
  players: {
    w: { name: string; username: string | null; elo: number };
    b: { name: string; username: string | null; elo: number };
  };
  spectatorCount: number;
}

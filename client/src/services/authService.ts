import type {
  LeaderboardPlayer,
  MatchHistoryEntry,
  RatingCategory,
  UserAccount,
} from '../types/chess';

/**
 * ChessDuoM — Modüler Üyelik ve Oturum Servisi (Faz 1: localStorage)
 * Faz 2'de sadece bu modülün içindeki saklama çağrıları backend REST API'ye
 * yönlendirilerek arayüzde değişiklik yapmadan veritabanına geçilebilir.
 */

interface StoredUserRecord extends UserAccount {
  passwordHash: string;
}

const USERS_KEY = 'chessduom_users_v1';
const SESSION_KEY = 'chessduom_session_user_id_v1';
const GUEST_MATCHES_KEY = 'chessduom_guest_matches_v1';

/** Faz 1 tarayıcı içi basit parola karıştırma (Faz 2'de sunucuda bcrypt/argon2 kullanılacak) */
function encodeLocalPassword(raw: string): string {
  let hash = 2166136261;
  for (let i = 0; i < raw.length; i++) {
    hash ^= raw.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `cdm_${(hash >>> 0).toString(16)}`;
}

function readStoredUsers(): StoredUserRecord[] {
  try {
    const raw = localStorage.getItem(USERS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as StoredUserRecord[]) : [];
  } catch {
    return [];
  }
}

function writeStoredUsers(users: StoredUserRecord[]): void {
  localStorage.setItem(USERS_KEY, JSON.stringify(users));
}

function toPublicAccount(record: StoredUserRecord): UserAccount {
  return {
    id: record.id,
    username: record.username,
    email: record.email,
    createdAt: record.createdAt,
    ratings: { ...record.ratings },
    matches: [...record.matches],
  };
}

export interface RegisterPayload {
  username: string;
  email: string;
  password: string;
}

export interface LoginPayload {
  identifier: string; // Kullanıcı adı veya e-posta
  password: string;
}

export interface AuthResult {
  ok: boolean;
  user?: UserAccount;
  error?: string;
  code?: string;
  requiresVerification?: boolean;
  message?: string;
  email?: string;
  username?: string;
  role?: 'admin' | 'user';
  devMode?: boolean;
  devVerificationUrl?: string;
}

export function getCurrentSessionUser(): UserAccount | null {
  try {
    const sessionId = localStorage.getItem(SESSION_KEY);
    if (!sessionId) return null;
    const users = readStoredUsers();
    const found = users.find((u) => u.id === sessionId);
    return found ? toPublicAccount(found) : null;
  } catch {
    return null;
  }
}

export function registerAccount(payload: RegisterPayload): AuthResult {
  const username = payload.username.trim();
  const email = payload.email.trim().toLowerCase();
  const password = payload.password;

  if (username.length < 3 || username.length > 20) {
    return { ok: false, error: 'Kullanıcı adı 3 ile 20 karakter arasında olmalıdır.' };
  }
  if (!/^[a-zA-Z0-9_.-]+$/.test(username)) {
    return {
      ok: false,
      error: 'Kullanıcı adı yalnızca harf, rakam ve (_ . -) karakterlerini içerebilir.',
    };
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { ok: false, error: 'Geçerli bir e-posta adresi giriniz.' };
  }
  if (password.length < 6) {
    return { ok: false, error: 'Şifre en az 6 karakter olmalıdır.' };
  }

  const users = readStoredUsers();
  if (users.some((u) => u.username.toLowerCase() === username.toLowerCase())) {
    return { ok: false, error: 'Bu kullanıcı adı zaten alınmış.' };
  }
  if (users.some((u) => u.email.toLowerCase() === email)) {
    return { ok: false, error: 'Bu e-posta adresi ile zaten bir hesap bulunuyor.' };
  }

  const newRecord: StoredUserRecord = {
    id: `usr_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    username,
    email,
    createdAt: new Date().toISOString(),
    ratings: {
      bullet: 1500,
      blitz: 1500,
      rapid: 1500,
    },
    matches: [],
    passwordHash: encodeLocalPassword(password),
  };

  users.push(newRecord);
  writeStoredUsers(users);
  localStorage.setItem(SESSION_KEY, newRecord.id);

  return { ok: true, user: toPublicAccount(newRecord) };
}

export function loginAccount(payload: LoginPayload): AuthResult {
  const identifier = payload.identifier.trim().toLowerCase();
  const password = payload.password;

  if (!identifier || !password) {
    return { ok: false, error: 'Kullanıcı adı/e-posta ve şifre gereklidir.' };
  }

  const users = readStoredUsers();
  const found = users.find(
    (u) => u.username.toLowerCase() === identifier || u.email.toLowerCase() === identifier
  );

  if (!found || found.passwordHash !== encodeLocalPassword(password)) {
    return { ok: false, error: 'Kullanıcı bilgileri veya şifre hatalı.' };
  }

  localStorage.setItem(SESSION_KEY, found.id);
  return { ok: true, user: toPublicAccount(found) };
}

export function logoutAccount(): void {
  localStorage.removeItem(SESSION_KEY);
}

/** Standart Elo değişimi hesaplama (K=24) */
function computeEloDelta(
  playerElo: number,
  opponentElo: number,
  outcome: 'win' | 'loss' | 'draw'
): number {
  const expected = 1 / (1 + Math.pow(10, (opponentElo - playerElo) / 400));
  const actual = outcome === 'win' ? 1 : outcome === 'draw' ? 0.5 : 0;
  return Math.round(24 * (actual - expected));
}

export interface RecordMatchInput {
  mode: MatchHistoryEntry['mode'];
  timeControlLabel: string;
  category: MatchHistoryEntry['category'];
  ratingCategory: RatingCategory;
  playerColor: MatchHistoryEntry['playerColor'];
  opponentName: string;
  opponentElo: number;
  outcome: 'win' | 'loss' | 'draw';
  reason: string;
  moveCount: number;
  pgn: string;
}

export function readGuestMatches(): MatchHistoryEntry[] {
  try {
    const raw = localStorage.getItem(GUEST_MATCHES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as MatchHistoryEntry[]) : [];
  } catch {
    return [];
  }
}

/**
 * Biten maçı oturum açmış kullanıcının profiline (veya misafir geçmişine) kaydeder
 * ve ilgili tempo kategorisindeki Elo puanını günceller.
 */
export function recordCompletedMatch(input: RecordMatchInput): {
  updatedUser: UserAccount | null;
  entry: MatchHistoryEntry;
} {
  const sessionId = localStorage.getItem(SESSION_KEY);
  const users = readStoredUsers();
  const userIdx = sessionId ? users.findIndex((u) => u.id === sessionId) : -1;

  if (userIdx !== -1) {
    const record = users[userIdx];
    const currentRating = record.ratings[input.ratingCategory];
    // Aynı ekranda 2 kişilik yerel maçlar derecesizdir; AI maçlarında Elo güncellenir
    const eloDelta =
      input.mode === 'ai'
        ? computeEloDelta(currentRating, input.opponentElo, input.outcome)
        : 0;

    const entry: MatchHistoryEntry = {
      id: `gm_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      playedAt: new Date().toISOString(),
      ...input,
      eloDelta,
    };

    record.ratings[input.ratingCategory] = Math.max(600, currentRating + eloDelta);
    record.matches = [entry, ...record.matches].slice(0, 100);
    users[userIdx] = record;
    writeStoredUsers(users);

    return { updatedUser: toPublicAccount(record), entry };
  }

  // Misafir geçmişi
  const entry: MatchHistoryEntry = {
    id: `gm_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    playedAt: new Date().toISOString(),
    ...input,
    eloDelta: 0,
  };
  const guestList = [entry, ...readGuestMatches()].slice(0, 30);
  localStorage.setItem(GUEST_MATCHES_KEY, JSON.stringify(guestList));

  return { updatedUser: null, entry };
}

export function getAllRegisteredUsers(): Array<{
  id: string;
  username: string;
  elo: number;
}> {
  return readStoredUsers().map((u) => ({
    id: u.id,
    username: u.username,
    elo: u.ratings.blitz,
  }));
}

export function getLeaderboardByCategory(
  category: RatingCategory,
  currentUserId?: string
): LeaderboardPlayer[] {
  const localUsers = readStoredUsers();

  const combined: LeaderboardPlayer[] = localUsers.map((u) => ({
    id: u.id,
    username: u.username,
    rating: u.ratings[category],
    gamesPlayed: u.matches.length,
    isCurrentUser: u.id === currentUserId,
  }));

  return combined.sort((a, b) => b.rating - a.rating);
}

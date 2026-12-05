import fs from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';

/**
 * ChessDuoM — Kalıcı JSON Dosya Depolama Katmanı
 * (`server/data/users.json`, `teams.json`, `games.json`, `dms.json`)
 * - Sahte / seed oyuncu içermez: yalnızca gerçekten kayıt olup e-postasını doğrulamış kullanıcılar
 *   liderlik tablosunda, oyuncu aramasında ve DM listesinde görünür.
 * - Yönetici yetkisi yalnızca merkezi `ADMIN_USERNAMES` dizisi üzerinden belirlenir.
 */

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_DIR = path.resolve(__dirname, '..', 'data');
const USERS_FILE = path.join(DATA_DIR, 'users.json');
const DMS_FILE = path.join(DATA_DIR, 'dms.json');
const GAMES_FILE = path.join(DATA_DIR, 'games.json');
const TEAMS_FILE = path.join(DATA_DIR, 'teams.json');

const OFFICIAL_TEAM_ID = 'chessduom-resmi';

/**
 * Merkezi Yönetici Kullanıcı Adları (büyük/küçük harf duyarsız)
 * İleride yeni admin eklemek veya çıkarmak için yalnızca bu diziyi güncellemek yeterlidir.
 */
export const ADMIN_USERNAMES = ['mevlut', 'mevlüt', 'özge', 'ozge'];

export const normalizeUsername = (name) => String(name ?? '').trim().toLocaleLowerCase('tr-TR');

export function isAdminUsername(username) {
  const key = normalizeUsername(username);
  if (!key) return false;
  return ADMIN_USERNAMES.some((adminName) => normalizeUsername(adminName) === key);
}

export function resolveRoleForUsername(username) {
  return isAdminUsername(username) ? 'admin' : 'user';
}

export function dmThreadKey(nameA, nameB) {
  return [normalizeUsername(nameA), normalizeUsername(nameB)].sort().join('::');
}

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function readJsonSafe(filePath, fallback) {
  try {
    ensureDataDir();
    if (!fs.existsSync(filePath)) return fallback;
    const raw = fs.readFileSync(filePath, 'utf8');
    if (!raw.trim()) return fallback;
    return JSON.parse(raw);
  } catch (err) {
    console.warn(`[dataStore] ${path.basename(filePath)} okunamadı, varsayılan kullanılıyor:`, err.message);
    return fallback;
  }
}

function writeJsonAtomic(filePath, data) {
  try {
    ensureDataDir();
    const tmpPath = `${filePath}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf8');
    fs.renameSync(tmpPath, filePath);
  } catch (err) {
    console.error(`[dataStore] ${path.basename(filePath)} yazılamadı:`, err.message);
  }
}

export function hashPassword(raw) {
  let hash = 2166136261;
  for (let i = 0; i < raw.length; i++) {
    hash ^= raw.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `cdm_${(hash >>> 0).toString(16)}`;
}

function generateVerificationToken() {
  return randomBytes(32).toString('hex');
}

function createOfficialTeamSeed() {
  const now = new Date().toISOString();
  return {
    id: OFFICIAL_TEAM_ID,
    name: 'ChessDuoM Resmi Kulübü',
    description:
      'ChessDuoM Arena’nın resmi ana topluluğu. Saatlik 3+0 Blitz Arenaları, kulübe özel turnuvalar, açılış tartışmaları ve dostluk maçları için tüm oyunculara açıktır.',
    official: true,
    joinPolicy: 'open',
    founder: 'Mevlut',
    admins: ['Mevlut', 'Özge'],
    members: [],
    pendingRequests: [],
    announcements: [
      {
        id: 'ann_official_welcome',
        title: 'ChessDuoM Resmi Kulübü’ne Hoş Geldiniz!',
        body: 'Her saat başı otomatik başlayan 45 dakikalık Saatlik 3+0 Blitz Arenalarına ve kulübümüze özel turnuvalara buradan katılabilirsiniz. Fair-play ve iyi oyunlar dileriz!',
        author: 'ChessDuoM',
        pinned: true,
        createdAt: now,
      },
    ],
    chat: [],
    createdAt: '2026-01-15T10:00:00.000Z',
  };
}

function slugifyTeamName(raw) {
  const map = {
    ç: 'c',
    ğ: 'g',
    ı: 'i',
    i: 'i',
    ö: 'o',
    ş: 's',
    ü: 'u',
    Ç: 'c',
    Ğ: 'g',
    İ: 'i',
    I: 'i',
    Ö: 'o',
    Ş: 's',
    Ü: 'u',
  };
  const base = String(raw ?? '')
    .trim()
    .replace(/[çğıiöşüÇĞİIÖŞÜ]/g, (ch) => map[ch] || ch)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
  return base || 'kulup';
}

export class DataStore {
  constructor() {
    ensureDataDir();
    this.users = this.#loadUsers();
    this.dms = this.#loadDms();
    this.games = this.#loadGames();
    this.teams = this.#loadTeams();
  }

  #loadUsers() {
    const raw = readJsonSafe(USERS_FILE, null);
    if (!Array.isArray(raw)) {
      writeJsonAtomic(USERS_FILE, []);
      return [];
    }

    // Mevcut kayıtlarda sahte seed kayıtlarını at ve Mevlut/Özge rollerini otomatik admin yap
    let changed = false;
    const cleaned = [];
    for (const u of raw) {
      if (!u || typeof u !== 'object' || u.isSeed) {
        changed = true;
        continue;
      }
      const nextRole = resolveRoleForUsername(u.username);
      if (u.role !== nextRole) {
        u.role = nextRole;
        u.roleLabel = nextRole === 'admin' ? 'Yönetici' : u.roleLabel && u.roleLabel !== 'Yönetici' ? u.roleLabel : 'Üye';
        changed = true;
      }
      if (typeof u.isVerified !== 'boolean') {
        u.isVerified = false;
        if (!u.verificationToken) u.verificationToken = generateVerificationToken();
        changed = true;
      }
      cleaned.push(u);
    }

    if (changed) {
      writeJsonAtomic(USERS_FILE, cleaned);
    }
    return cleaned;
  }

  #loadDms() {
    const raw = readJsonSafe(DMS_FILE, null);
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      const empty = {};
      writeJsonAtomic(DMS_FILE, empty);
      return empty;
    }
    return raw;
  }

  #loadGames() {
    const raw = readJsonSafe(GAMES_FILE, null);
    if (!Array.isArray(raw)) {
      writeJsonAtomic(GAMES_FILE, []);
      return [];
    }
    return raw;
  }

  #loadTeams() {
    const raw = readJsonSafe(TEAMS_FILE, null);
    if (!Array.isArray(raw) || raw.length === 0) {
      const seeded = [createOfficialTeamSeed()];
      writeJsonAtomic(TEAMS_FILE, seeded);
      return seeded;
    }
    if (!raw.some((t) => t.id === OFFICIAL_TEAM_ID)) {
      raw.unshift(createOfficialTeamSeed());
      writeJsonAtomic(TEAMS_FILE, raw);
    }
    return raw;
  }

  saveUsers() {
    writeJsonAtomic(USERS_FILE, this.users);
  }

  saveDms() {
    writeJsonAtomic(DMS_FILE, this.dms);
  }

  saveGames() {
    writeJsonAtomic(GAMES_FILE, this.games);
  }

  saveTeams() {
    writeJsonAtomic(TEAMS_FILE, this.teams);
  }

  toPublicUser(u) {
    if (!u) return null;
    const role = resolveRoleForUsername(u.username);
    return {
      id: u.id,
      username: u.username,
      role,
      isVerified: Boolean(u.isVerified),
      title: u.title ?? null,
      roleLabel: role === 'admin' ? 'Yönetici' : u.roleLabel ?? 'Üye',
      createdAt: u.createdAt,
      ratings: {
        bullet: u.ratings?.bullet ?? 1500,
        blitz: u.ratings?.blitz ?? 1500,
        rapid: u.ratings?.rapid ?? 1500,
        puzzle: u.ratings?.puzzle ?? 1500,
      },
      stats: {
        wins: u.stats?.wins ?? 0,
        losses: u.stats?.losses ?? 0,
        draws: u.stats?.draws ?? 0,
      },
      matches: [...(u.matches ?? [])],
    };
  }

  toPrivateUser(u) {
    if (!u) return null;
    return {
      ...this.toPublicUser(u),
      email: u.email,
    };
  }

  findByUsername(username) {
    const key = normalizeUsername(username);
    if (!key) return null;
    return this.users.find((u) => normalizeUsername(u.username) === key) ?? null;
  }

  findVerifiedByUsername(username) {
    const user = this.findByUsername(username);
    return user && user.isVerified === true ? user : null;
  }

  findByEmail(email) {
    const key = String(email ?? '').trim().toLowerCase();
    if (!key) return null;
    return this.users.find((u) => String(u.email ?? '').toLowerCase() === key) ?? null;
  }

  findByVerificationToken(token) {
    const clean = String(token ?? '').trim();
    if (!clean) return null;
    return this.users.find((u) => u.verificationToken === clean) ?? null;
  }

  /**
   * Yeni kullanıcı kaydı oluşturur (isVerified: false + benzersiz verificationToken).
   * Kullanıcı adı Mevlut veya Özge/Ozge ise otomatik role: 'admin' atanır.
   */
  register({ username, email, password }) {
    const cleanName = String(username ?? '').trim();
    const cleanEmail = String(email ?? '').trim().toLowerCase();
    const rawPass = String(password ?? '');

    if (cleanName.length < 3 || cleanName.length > 20) {
      return { ok: false, error: 'Kullanıcı adı 3 ile 20 karakter arasında olmalıdır.' };
    }
    if (!/^[\p{L}0-9_.-]+$/u.test(cleanName)) {
      return {
        ok: false,
        error: 'Kullanıcı adı yalnızca harf, rakam ve (_ . -) karakterlerini içerebilir.',
      };
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return { ok: false, error: 'Geçerli bir e-posta adresi giriniz.' };
    }
    if (rawPass.length < 6) {
      return { ok: false, error: 'Şifre en az 6 karakter olmalıdır.' };
    }
    if (this.findByUsername(cleanName)) {
      return { ok: false, error: 'Bu kullanıcı adı zaten kayıtlı.' };
    }
    if (this.findByEmail(cleanEmail)) {
      return { ok: false, error: 'Bu e-posta adresi ile zaten bir hesap bulunuyor.' };
    }

    const role = resolveRoleForUsername(cleanName);
    const verificationToken = generateVerificationToken();

    const user = {
      id: `usr_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      username: cleanName,
      email: cleanEmail,
      passwordHash: hashPassword(rawPass),
      role,
      isVerified: false,
      verificationToken,
      title: null,
      roleLabel: role === 'admin' ? 'Yönetici' : 'Üye',
      createdAt: new Date().toISOString(),
      ratings: { bullet: 1500, blitz: 1500, rapid: 1500, puzzle: 1500 },
      stats: { wins: 0, losses: 0, draws: 0 },
      matches: [],
    };

    this.users.push(user);
    this.saveUsers();
    return { ok: true, user: this.toPrivateUser(user), verificationToken };
  }

  /**
   * Doğrulama token'ı ile hesabı aktifleştirir (isVerified: true).
   */
  verifyEmailByToken(token) {
    const clean = String(token ?? '').trim();
    if (!clean) {
      return { ok: false, error: 'Doğrulama anahtarı eksik.' };
    }

    const user = this.findByVerificationToken(clean);
    if (!user) {
      return {
        ok: false,
        error: 'Doğrulama bağlantısı geçersiz veya daha önce kullanılmış.',
      };
    }

    user.isVerified = true;
    user.verifiedAt = new Date().toISOString();
    user.verificationToken = null;
    user.role = resolveRoleForUsername(user.username);
    user.roleLabel = user.role === 'admin' ? 'Yönetici' : user.roleLabel || 'Üye';
    this.saveUsers();

    // Admin kullanıcı aktifleştirildiğinde resmi kulübe otomatik üye + yönetici olarak ekle
    if (user.role === 'admin') {
      const officialTeam = this.findTeamById(OFFICIAL_TEAM_ID);
      if (officialTeam) {
        const uKey = normalizeUsername(user.username);
        if (!(officialTeam.members ?? []).some((m) => normalizeUsername(m) === uKey)) {
          officialTeam.members.push(user.username);
        }
        if (!(officialTeam.admins ?? []).some((a) => normalizeUsername(a) === uKey)) {
          officialTeam.admins.push(user.username);
        }
        this.saveTeams();
      }
    }

    return {
      ok: true,
      message: 'Hesabınız aktifleştirildi!',
      user: this.toPrivateUser(user),
    };
  }

  /**
   * Giriş kontrolü: yalnızca e-postasını doğrulamış (`isVerified: true`) hesaplar giriş yapabilir.
   */
  login({ identifier, password }) {
    const key = normalizeUsername(identifier);
    const emailKey = String(identifier ?? '').trim().toLowerCase();
    const rawPass = String(password ?? '');
    if (!key || !rawPass) {
      return { ok: false, error: 'Kullanıcı adı/e-posta ve şifre gereklidir.' };
    }

    const found = this.users.find(
      (u) => normalizeUsername(u.username) === key || String(u.email ?? '').toLowerCase() === emailKey
    );
    if (!found || found.passwordHash !== hashPassword(rawPass)) {
      return { ok: false, error: 'Kullanıcı bilgileri veya şifre hatalı.' };
    }

    if (found.isVerified !== true) {
      if (!found.verificationToken) {
        found.verificationToken = generateVerificationToken();
        this.saveUsers();
      }
      return {
        ok: false,
        code: 'EMAIL_NOT_VERIFIED',
        error: 'Lütfen e-posta adresinize gönderilen aktivasyon bağlantısına tıklayın',
        email: found.email,
        username: found.username,
        verificationToken: found.verificationToken,
      };
    }

    const expectedRole = resolveRoleForUsername(found.username);
    if (found.role !== expectedRole) {
      found.role = expectedRole;
      found.roleLabel = expectedRole === 'admin' ? 'Yönetici' : 'Üye';
      this.saveUsers();
    }

    return { ok: true, user: this.toPrivateUser(found) };
  }

  /**
   * Doğrulanmamış bir kullanıcı için yeni/mevcut doğrulama token'ı döndürür.
   */
  prepareResendVerification(identifier) {
    const key = normalizeUsername(identifier);
    const emailKey = String(identifier ?? '').trim().toLowerCase();
    if (!key) return { ok: false, error: 'Kullanıcı adı veya e-posta giriniz.' };

    const found = this.users.find(
      (u) => normalizeUsername(u.username) === key || String(u.email ?? '').toLowerCase() === emailKey
    );
    if (!found) {
      return { ok: false, error: 'Bu bilgiyle eşleşen bir hesap bulunamadı.' };
    }
    if (found.isVerified === true) {
      return { ok: false, error: 'Bu hesap zaten aktifleştirilmiş. Giriş yapabilirsiniz.' };
    }
    if (!found.verificationToken) {
      found.verificationToken = generateVerificationToken();
      this.saveUsers();
    }
    return {
      ok: true,
      username: found.username,
      email: found.email,
      verificationToken: found.verificationToken,
    };
  }

  /**
   * Sadece sunucuda zaten kayıtlı ve doğrulanmış bir hesabı döndürür; sahte hesap yaratmaz.
   */
  syncLocalUser({ username }) {
    const existing = this.findVerifiedByUsername(username);
    if (!existing) return null;
    return this.toPrivateUser(existing);
  }

  /** Taktik bulmaca sonucuna göre doğrulanmış oyuncunun Bulmaca Elo puanını günceller */
  recordPuzzleResult(username, { puzzleRating, solved }) {
    const user = this.findVerifiedByUsername(username);
    if (!user) return null;
    const current = Number(user.ratings?.puzzle) || 1500;
    const target = Number(puzzleRating) || 1500;
    const expected = 1 / (1 + Math.pow(10, (target - current) / 400));
    const score = solved ? 1 : 0;
    const delta = Math.round(28 * (score - expected));
    const next = Math.max(600, current + delta);
    if (!user.ratings) user.ratings = { bullet: 1500, blitz: 1500, rapid: 1500, puzzle: 1500 };
    user.ratings.puzzle = next;
    this.saveUsers();
    return { user: this.toPrivateUser(user), before: current, after: next, delta: next - current };
  }

  /** Dereceli online maç sonucunu ve yeni Elo puanlarını kalıcı olarak işler */
  recordRatedMatchForUser(username, { ratingCategory, newElo, eloDelta, matchEntry }) {
    const user = this.findVerifiedByUsername(username);
    if (!user) return null;

    if (ratingCategory === 'bullet' || ratingCategory === 'blitz' || ratingCategory === 'rapid') {
      user.ratings[ratingCategory] = newElo;
    }
    if (!user.stats) user.stats = { wins: 0, losses: 0, draws: 0 };
    if (matchEntry.outcome === 'win') user.stats.wins += 1;
    else if (matchEntry.outcome === 'loss') user.stats.losses += 1;
    else user.stats.draws += 1;

    user.matches = [{ ...matchEntry, eloDelta }, ...(user.matches ?? [])].slice(0, 100);
    this.saveUsers();
    return this.toPrivateUser(user);
  }

  /** Oyuncu araması: yalnızca doğrulanmış gerçek kullanıcılar */
  searchPlayers(query, onlineUsernamesSet) {
    const q = normalizeUsername(query);
    const verifiedUsers = this.users.filter((u) => u.isVerified === true);

    const list = verifiedUsers
      .filter((u) => {
        if (!q) return true;
        return (
          normalizeUsername(u.username).includes(q) ||
          normalizeUsername(u.roleLabel ?? '').includes(q)
        );
      })
      .map((u) => {
        const isOnline = onlineUsernamesSet.has(normalizeUsername(u.username));
        const role = resolveRoleForUsername(u.username);
        return {
          username: u.username,
          role,
          title: u.title ?? null,
          roleLabel: role === 'admin' ? 'Yönetici' : u.roleLabel ?? 'Üye',
          online: isOnline,
          ratings: { ...u.ratings },
          stats: { ...u.stats },
        };
      });

    list.sort((a, b) => {
      if (q) {
        const aStarts = normalizeUsername(a.username).startsWith(q) ? 1 : 0;
        const bStarts = normalizeUsername(b.username).startsWith(q) ? 1 : 0;
        if (aStarts !== bStarts) return bStarts - aStarts;
      }
      if (a.online !== b.online) return a.online ? -1 : 1;
      return b.ratings.blitz - a.ratings.blitz;
    });

    return list.slice(0, 20);
  }

  /** Liderlik Tablosu: yalnızca doğrulanmış gerçek kullanıcılar */
  getLeaderboard(category, onlineUsernamesSet) {
    const cat = category === 'bullet' || category === 'rapid' ? category : 'blitz';
    const verifiedUsers = this.users.filter((u) => u.isVerified === true);

    return verifiedUsers
      .map((u) => {
        const stats = u.stats ?? { wins: 0, losses: 0, draws: 0 };
        const gamesPlayed = stats.wins + stats.losses + stats.draws;
        const role = resolveRoleForUsername(u.username);
        return {
          id: u.id,
          username: u.username,
          role,
          title: u.title ?? null,
          roleLabel: role === 'admin' ? 'Yönetici' : u.roleLabel ?? 'Üye',
          rating: u.ratings?.[cat] ?? 1500,
          gamesPlayed,
          stats,
          online: onlineUsernamesSet.has(normalizeUsername(u.username)),
        };
      })
      .sort((a, b) => b.rating - a.rating);
  }

  // -------------------------------------------------------------------------
  // Kalıcı Özel Mesajlaşma (DM — yalnızca gerçek doğrulanmış kullanıcılar)
  // -------------------------------------------------------------------------
  appendDm({ fromUsername, toUsername, text }) {
    const key = dmThreadKey(fromUsername, toUsername);
    const ts = new Date().toISOString();
    const message = {
      id: `dm_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      from: fromUsername,
      to: toUsername,
      text,
      timestamp: ts,
      readBy: [normalizeUsername(fromUsername)],
    };

    if (!this.dms[key]) {
      this.dms[key] = {
        participants: [fromUsername, toUsername],
        updatedAt: ts,
        messages: [],
      };
    }

    this.dms[key].messages.push(message);
    if (this.dms[key].messages.length > 200) {
      this.dms[key].messages.splice(0, this.dms[key].messages.length - 200);
    }
    this.dms[key].updatedAt = ts;
    this.saveDms();
    return message;
  }

  markDmThreadRead(readerUsername, withUsername) {
    const readerKey = normalizeUsername(readerUsername);
    const key = dmThreadKey(readerUsername, withUsername);
    const thread = this.dms[key];
    if (!thread) return false;

    let changed = false;
    for (const msg of thread.messages) {
      if (!Array.isArray(msg.readBy)) msg.readBy = [];
      if (!msg.readBy.includes(readerKey)) {
        msg.readBy.push(readerKey);
        changed = true;
      }
    }
    if (changed) this.saveDms();
    return changed;
  }

  getDmPayloadForUser(username, onlineUsernamesSet) {
    const meKey = normalizeUsername(username);
    const verifiedUsers = this.users.filter((u) => u.isVerified === true);
    const verifiedKeys = new Set(verifiedUsers.map((u) => normalizeUsername(u.username)));

    const threadsByPeer = {};
    for (const thread of Object.values(this.dms)) {
      const participants = thread.participants ?? [];
      const includesMe = participants.some((p) => normalizeUsername(p) === meKey);
      if (!includesMe) continue;

      const peerName =
        participants.find((p) => normalizeUsername(p) !== meKey) ?? participants[0];
      if (!peerName) continue;

      const peerKey = normalizeUsername(peerName);
      // Yalnızca doğrulanmış gerçek kullanıcılarla olan konuşmaları göster
      if (!verifiedKeys.has(peerKey)) continue;

      threadsByPeer[peerKey] = {
        peerUsername: peerName,
        updatedAt: thread.updatedAt,
        messages: thread.messages.map((m) => ({
          id: m.id,
          from: m.from,
          to: m.to,
          text: m.text,
          timestamp: m.timestamp,
          read: Array.isArray(m.readBy) ? m.readBy.includes(meKey) : true,
        })),
      };
    }

    // Yalnızca doğrulanmış gerçek üyeler kişi listesinde yer alır
    const contacts = verifiedUsers
      .filter((u) => normalizeUsername(u.username) !== meKey)
      .map((u) => {
        const role = resolveRoleForUsername(u.username);
        return {
          username: u.username,
          title: u.title ?? null,
          roleLabel: role === 'admin' ? 'Yönetici' : u.roleLabel ?? 'Üye',
          elo: u.ratings?.blitz ?? 1500,
          online: onlineUsernamesSet.has(normalizeUsername(u.username)),
        };
      });

    return { contacts, threads: threadsByPeer };
  }

  // -------------------------------------------------------------------------
  // Kalıcı Maç Arşivi (server/data/games.json)
  // -------------------------------------------------------------------------
  recordGame(entry) {
    const record = {
      id: entry.id ?? `gm_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      roomId: entry.roomId ?? null,
      playedAt: entry.playedAt ?? new Date().toISOString(),
      rated: Boolean(entry.rated),
      source: entry.source ?? 'room',
      tournamentId: entry.tournamentId ?? null,
      tournamentName: entry.tournamentName ?? null,
      timeControl: entry.timeControl ?? null,
      white: entry.white ?? null,
      black: entry.black ?? null,
      winner: entry.winner ?? 'draw',
      reason: entry.reason ?? '',
      moveCount: Number(entry.moveCount) || 0,
      pgn: String(entry.pgn ?? ''),
    };
    this.games.unshift(record);
    if (this.games.length > 500) {
      this.games.length = 500;
    }
    this.saveGames();
    return record;
  }

  getRecentGames(limit = 50) {
    return this.games.slice(0, Math.max(1, Math.min(200, Number(limit) || 50)));
  }

  // -------------------------------------------------------------------------
  // Kalıcı Topluluk / Kulüp Sistemi (server/data/teams.json)
  // -------------------------------------------------------------------------
  findTeamById(teamId) {
    const key = String(teamId ?? '').trim().toLowerCase();
    if (!key) return null;
    return this.teams.find((t) => String(t.id).toLowerCase() === key) ?? null;
  }

  isTeamMember(teamId, username) {
    const team = this.findTeamById(teamId);
    const uKey = normalizeUsername(username);
    if (!team || !uKey) return false;
    return (team.members ?? []).some((m) => normalizeUsername(m) === uKey);
  }

  isTeamAdmin(teamId, username) {
    const team = this.findTeamById(teamId);
    const uKey = normalizeUsername(username);
    if (!team || !uKey) return false;
    // Platform yöneticileri (Mevlut / Özge) resmi kulüp ve moderasyonda tam yetkilidir
    if (team.official && isAdminUsername(username) && this.findVerifiedByUsername(username)) {
      return true;
    }
    if (normalizeUsername(team.founder) === uKey) return true;
    return (team.admins ?? []).some((a) => normalizeUsername(a) === uKey);
  }

  getUserTeamIds(username) {
    const uKey = normalizeUsername(username);
    if (!uKey) return [];
    return this.teams
      .filter((t) => (t.members ?? []).some((m) => normalizeUsername(m) === uKey))
      .map((t) => t.id);
  }

  listTeams({ username = null, allTournaments = [] } = {}) {
    const uKey = normalizeUsername(username);
    return this.teams
      .map((t) => {
        const members = t.members ?? [];
        const pending = t.pendingRequests ?? [];
        const isMember = Boolean(uKey && members.some((m) => normalizeUsername(m) === uKey));
        const isAdmin = Boolean(uKey && this.isTeamAdmin(t.id, username));
        const hasPendingRequest = Boolean(
          uKey && pending.some((r) => normalizeUsername(r.username) === uKey)
        );
        const activeTournamentCount = allTournaments.filter(
          (tr) => tr.teamId === t.id && (tr.status === 'active' || tr.status === 'upcoming')
        ).length;

        return {
          id: t.id,
          name: t.name,
          description: t.description,
          official: Boolean(t.official),
          joinPolicy: t.joinPolicy === 'approval' ? 'approval' : 'open',
          founder: t.founder,
          memberCount: members.length,
          announcementCount: (t.announcements ?? []).length,
          activeTournamentCount,
          isMember,
          isAdmin,
          hasPendingRequest,
          createdAt: t.createdAt,
        };
      })
      .sort((a, b) => {
        if (a.official !== b.official) return a.official ? -1 : 1;
        return b.memberCount - a.memberCount || a.name.localeCompare(b.name, 'tr-TR');
      });
  }

  getTeamDetail(teamId, { username = null, onlineUsernamesSet = new Set(), allTournaments = [] } = {}) {
    const team = this.findTeamById(teamId);
    if (!team) return null;

    const uKey = normalizeUsername(username);
    const adminsSet = new Set((team.admins ?? []).map((a) => normalizeUsername(a)));
    const founderKey = normalizeUsername(team.founder);

    const members = (team.members ?? [])
      .map((memberName) => {
        const userRec = this.findVerifiedByUsername(memberName);
        if (!userRec) return null;
        const mKey = normalizeUsername(userRec.username);
        const role =
          mKey === founderKey
            ? 'founder'
            : adminsSet.has(mKey) || (team.official && isAdminUsername(userRec.username))
              ? 'admin'
              : 'member';
        return {
          username: userRec.username,
          title: userRec.title ?? null,
          elo: userRec.ratings?.blitz ?? 1500,
          role,
          online: onlineUsernamesSet.has(mKey),
        };
      })
      .filter(Boolean)
      .sort((a, b) => b.elo - a.elo || a.username.localeCompare(b.username, 'tr-TR'));

    const pendingRequests = (team.pendingRequests ?? [])
      .map((req) => {
        const userRec = this.findVerifiedByUsername(req.username);
        if (!userRec) return null;
        return {
          username: userRec.username,
          title: userRec.title ?? null,
          elo: userRec.ratings?.blitz ?? 1500,
          requestedAt: req.requestedAt,
        };
      })
      .filter(Boolean);

    const announcements = [...(team.announcements ?? [])].sort((a, b) => {
      if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });

    const tournaments = allTournaments.filter((tr) => tr.teamId === team.id);
    const isMember = Boolean(uKey && (team.members ?? []).some((m) => normalizeUsername(m) === uKey));
    const isAdmin = Boolean(uKey && this.isTeamAdmin(team.id, username));
    const hasPendingRequest = Boolean(
      uKey && (team.pendingRequests ?? []).some((r) => normalizeUsername(r.username) === uKey)
    );

    return {
      id: team.id,
      name: team.name,
      description: team.description,
      official: Boolean(team.official),
      joinPolicy: team.joinPolicy === 'approval' ? 'approval' : 'open',
      founder: team.founder,
      memberCount: members.length,
      isMember,
      isAdmin,
      hasPendingRequest,
      createdAt: team.createdAt,
      members,
      pendingRequests: isAdmin ? pendingRequests : [],
      announcements,
      chat: [...(team.chat ?? [])].slice(-100),
      tournaments,
    };
  }

  createTeam({ name, description, joinPolicy, creatorUsername }) {
    const creator = this.findVerifiedByUsername(creatorUsername);
    if (!creator) {
      return { ok: false, error: 'Kulüp kurmak için doğrulanmış hesabınızla giriş yapmalısınız.' };
    }
    const cleanName = String(name ?? '').trim().slice(0, 48);
    const cleanDesc = String(description ?? '').trim().slice(0, 320);
    if (cleanName.length < 3) {
      return { ok: false, error: 'Kulüp adı en az 3 karakter olmalıdır.' };
    }
    if (this.teams.some((t) => normalizeUsername(t.name) === normalizeUsername(cleanName))) {
      return { ok: false, error: 'Bu isimde bir kulüp zaten mevcut.' };
    }

    const baseSlug = slugifyTeamName(cleanName);
    let id = baseSlug;
    let suffix = 2;
    while (this.findTeamById(id)) {
      id = `${baseSlug}-${suffix++}`;
    }

    const now = new Date().toISOString();
    const team = {
      id,
      name: cleanName,
      description:
        cleanDesc || `${creator.username} tarafından kurulan ChessDuoM satranç topluluğu.`,
      official: false,
      joinPolicy: joinPolicy === 'approval' ? 'approval' : 'open',
      founder: creator.username,
      admins: [creator.username],
      members: [creator.username],
      pendingRequests: [],
      announcements: [
        {
          id: `ann_${Date.now()}`,
          title: `${cleanName} kuruldu!`,
          body: 'Topluluğumuza hoş geldiniz. Duyuruları takip edebilir ve kulüp içi Arena turnuvalarına katılabilirsiniz.',
          author: creator.username,
          pinned: true,
          createdAt: now,
        },
      ],
      chat: [],
      createdAt: now,
    };

    this.teams.push(team);
    this.saveTeams();
    return { ok: true, team };
  }

  joinTeam(teamId, username) {
    const team = this.findTeamById(teamId);
    const user = this.findVerifiedByUsername(username);
    if (!team) return { ok: false, error: 'Kulüp bulunamadı.' };
    if (!user) return { ok: false, error: 'Kulübe katılmak için giriş yapmalısınız.' };

    const uKey = normalizeUsername(user.username);
    if ((team.members ?? []).some((m) => normalizeUsername(m) === uKey)) {
      return { ok: true, status: 'already_member' };
    }

    if (team.joinPolicy === 'approval') {
      if (!Array.isArray(team.pendingRequests)) team.pendingRequests = [];
      if (!team.pendingRequests.some((r) => normalizeUsername(r.username) === uKey)) {
        team.pendingRequests.push({
          username: user.username,
          requestedAt: new Date().toISOString(),
        });
        this.saveTeams();
      }
      return { ok: true, status: 'pending' };
    }

    team.members.push(user.username);
    if (Array.isArray(team.pendingRequests)) {
      team.pendingRequests = team.pendingRequests.filter(
        (r) => normalizeUsername(r.username) !== uKey
      );
    }
    this.saveTeams();
    return { ok: true, status: 'joined' };
  }

  leaveTeam(teamId, username) {
    const team = this.findTeamById(teamId);
    const uKey = normalizeUsername(username);
    if (!team || !uKey) return { ok: false, error: 'Kulüp veya kullanıcı bulunamadı.' };
    if (normalizeUsername(team.founder) === uKey) {
      return { ok: false, error: 'Kulüp kurucusu kendi kulübünden ayrılamaz.' };
    }
    team.members = (team.members ?? []).filter((m) => normalizeUsername(m) !== uKey);
    team.admins = (team.admins ?? []).filter((a) => normalizeUsername(a) !== uKey);
    team.pendingRequests = (team.pendingRequests ?? []).filter(
      (r) => normalizeUsername(r.username) !== uKey
    );
    this.saveTeams();
    return { ok: true };
  }

  handleMembershipRequest(teamId, adminUsername, targetUsername, action) {
    const team = this.findTeamById(teamId);
    if (!team) return { ok: false, error: 'Kulüp bulunamadı.' };
    if (!this.isTeamAdmin(teamId, adminUsername)) {
      return { ok: false, error: 'Bu işlem için kulüp yöneticisi yetkisi gerekir.' };
    }
    const tKey = normalizeUsername(targetUsername);
    const req = (team.pendingRequests ?? []).find((r) => normalizeUsername(r.username) === tKey);
    if (!req) return { ok: false, error: 'Üyelik başvurusu bulunamadı.' };

    team.pendingRequests = team.pendingRequests.filter(
      (r) => normalizeUsername(r.username) !== tKey
    );
    if (action === 'approve') {
      if (!(team.members ?? []).some((m) => normalizeUsername(m) === tKey)) {
        team.members.push(req.username);
      }
    }
    this.saveTeams();
    return { ok: true };
  }

  addAnnouncement(teamId, adminUsername, { title, body, pinned = false }) {
    const team = this.findTeamById(teamId);
    if (!team) return { ok: false, error: 'Kulüp bulunamadı.' };
    if (!this.isTeamAdmin(teamId, adminUsername)) {
      return { ok: false, error: 'Sadece kulüp kurucusu ve yöneticileri duyuru yayınlayabilir.' };
    }
    const cleanTitle = String(title ?? '').trim().slice(0, 90);
    const cleanBody = String(body ?? '').trim().slice(0, 600);
    if (cleanTitle.length < 2 || cleanBody.length < 3) {
      return { ok: false, error: 'Duyuru başlığı ve içeriği doldurulmalıdır.' };
    }
    const authorRec = this.findVerifiedByUsername(adminUsername);
    const ann = {
      id: `ann_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      title: cleanTitle,
      body: cleanBody,
      author: authorRec?.username ?? adminUsername,
      pinned: Boolean(pinned),
      createdAt: new Date().toISOString(),
    };
    if (!Array.isArray(team.announcements)) team.announcements = [];
    team.announcements.unshift(ann);
    if (team.announcements.length > 50) team.announcements.length = 50;
    this.saveTeams();
    return { ok: true, announcement: ann };
  }

  togglePinAnnouncement(teamId, adminUsername, annId) {
    const team = this.findTeamById(teamId);
    if (!team) return { ok: false, error: 'Kulüp bulunamadı.' };
    if (!this.isTeamAdmin(teamId, adminUsername)) {
      return { ok: false, error: 'Yönetici yetkisi gerekiyor.' };
    }
    const target = (team.announcements ?? []).find((a) => a.id === annId);
    if (!target) return { ok: false, error: 'Duyuru bulunamadı.' };
    target.pinned = !target.pinned;
    this.saveTeams();
    return { ok: true, announcement: target };
  }

  deleteAnnouncement(teamId, adminUsername, annId) {
    const team = this.findTeamById(teamId);
    if (!team) return { ok: false, error: 'Kulüp bulunamadı.' };
    if (!this.isTeamAdmin(teamId, adminUsername)) {
      return { ok: false, error: 'Yönetici yetkisi gerekiyor.' };
    }
    const before = (team.announcements ?? []).length;
    team.announcements = (team.announcements ?? []).filter((a) => a.id !== annId);
    if (team.announcements.length === before) return { ok: false, error: 'Duyuru bulunamadı.' };
    this.saveTeams();
    return { ok: true };
  }

  appendTeamChat(teamId, { senderUsername, text }) {
    const team = this.findTeamById(teamId);
    if (!team) return { ok: false, error: 'Kulüp bulunamadı.' };
    if (!this.isTeamMember(teamId, senderUsername)) {
      return { ok: false, error: 'Kulüp sohbetine yazmak için önce kulübe katılmalısınız.' };
    }
    const userRec = this.findVerifiedByUsername(senderUsername);
    const msg = {
      id: `tchat_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      senderUsername: userRec?.username ?? senderUsername,
      senderTitle: userRec?.title ?? null,
      text,
      createdAt: new Date().toISOString(),
    };
    if (!Array.isArray(team.chat)) team.chat = [];
    team.chat.push(msg);
    if (team.chat.length > 150) {
      team.chat.splice(0, team.chat.length - 150);
    }
    this.saveTeams();
    return { ok: true, message: msg };
  }

  // -------------------------------------------------------------------------
  // Yönetici Paneli (Admin) İşlemleri
  // -------------------------------------------------------------------------
  isVerifiedAdmin(username) {
    if (!isAdminUsername(username)) return false;
    const u = this.findVerifiedByUsername(username);
    return Boolean(u && resolveRoleForUsername(u.username) === 'admin');
  }

  adminListUsers(onlineUsernamesSet = new Set()) {
    return this.users
      .map((u) => {
        const role = resolveRoleForUsername(u.username);
        return {
          id: u.id,
          username: u.username,
          email: u.email,
          role,
          isVerified: Boolean(u.isVerified),
          title: u.title ?? null,
          roleLabel: role === 'admin' ? 'Yönetici' : u.roleLabel ?? 'Üye',
          createdAt: u.createdAt,
          verifiedAt: u.verifiedAt ?? null,
          ratings: {
            bullet: u.ratings?.bullet ?? 1500,
            blitz: u.ratings?.blitz ?? 1500,
            rapid: u.ratings?.rapid ?? 1500,
            puzzle: u.ratings?.puzzle ?? 1500,
          },
          stats: {
            wins: u.stats?.wins ?? 0,
            losses: u.stats?.losses ?? 0,
            draws: u.stats?.draws ?? 0,
          },
          online: onlineUsernamesSet.has(normalizeUsername(u.username)),
        };
      })
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  adminVerifyUser(targetUsername) {
    const user = this.findByUsername(targetUsername);
    if (!user) return { ok: false, error: 'Kullanıcı bulunamadı.' };
    user.isVerified = true;
    user.verifiedAt = new Date().toISOString();
    user.verificationToken = null;
    user.role = resolveRoleForUsername(user.username);
    user.roleLabel = user.role === 'admin' ? 'Yönetici' : 'Üye';
    this.saveUsers();
    return { ok: true, user: this.toPublicUser(user) };
  }

  adminSetUserTitle(targetUsername, title) {
    const user = this.findByUsername(targetUsername);
    if (!user) return { ok: false, error: 'Kullanıcı bulunamadı.' };
    const allowed = new Set(['GM', 'IM', 'FM', 'NM']);
    const clean = typeof title === 'string' ? title.trim().toUpperCase() : '';
    user.title = allowed.has(clean) ? clean : null;
    this.saveUsers();
    return { ok: true, user: this.toPublicUser(user) };
  }

  adminDeleteUser(targetUsername, actingAdminUsername) {
    const tKey = normalizeUsername(targetUsername);
    if (!tKey) return { ok: false, error: 'Kullanıcı adı geçersiz.' };
    if (normalizeUsername(actingAdminUsername) === tKey) {
      return { ok: false, error: 'Kendi yönetici hesabınızı silemezsiniz.' };
    }
    const before = this.users.length;
    this.users = this.users.filter((u) => normalizeUsername(u.username) !== tKey);
    if (this.users.length === before) return { ok: false, error: 'Kullanıcı bulunamadı.' };

    // Kulüp üyeliklerinden de temizle
    for (const team of this.teams) {
      team.members = (team.members ?? []).filter((m) => normalizeUsername(m) !== tKey);
      team.admins = (team.admins ?? []).filter((a) => normalizeUsername(a) !== tKey);
      team.pendingRequests = (team.pendingRequests ?? []).filter(
        (r) => normalizeUsername(r.username) !== tKey
      );
    }
    this.saveUsers();
    this.saveTeams();
    return { ok: true };
  }

  adminDeleteTeam(teamId) {
    const key = String(teamId ?? '').trim().toLowerCase();
    if (!key) return { ok: false, error: 'Kulüp ID geçersiz.' };
    if (key === OFFICIAL_TEAM_ID) {
      return { ok: false, error: 'ChessDuoM Resmi Kulübü silinemez.' };
    }
    const before = this.teams.length;
    this.teams = this.teams.filter((t) => String(t.id).toLowerCase() !== key);
    if (this.teams.length === before) return { ok: false, error: 'Kulüp bulunamadı.' };
    this.saveTeams();
    return { ok: true };
  }
}

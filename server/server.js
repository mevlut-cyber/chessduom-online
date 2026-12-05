import 'dotenv/config';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import { Server } from 'socket.io';
import {
  CLOSED_ROOM_TTL_MS,
  FINISHED_ROOM_TTL_MS,
  RoomManager,
  WAITING_ROOM_TTL_MS,
  sanitizePlayerIdentity,
  sanitizeTimeControl,
} from './src/roomManager.js';
import { filterProfanity } from './src/profanityFilter.js';
import { DataStore, normalizeUsername } from './src/dataStore.js';
import { buildVerificationUrl, isSmtpConfigured, sendVerificationEmail } from './src/mailer.js';
import { calculateEloChanges } from './src/elo.js';
import { MatchmakingQueue } from './src/matchmaking.js';
import { TournamentManager } from './src/tournamentManager.js';

/**
 * ChessDuoM Arena — Faz 5 Production-Ready Gerçek Zamanlı Sunucu (Express + Socket.io)
 * - Kalıcı JSON depolama (server/data/users.json & dms.json)
 * - Standart Elo hesaplama (K = 32), Bulmaca Elo ve canlı Liderlik Tablosu
 * - Gerçek zamanlı Hızlı Eşleşme Kuyruğu (±200 Elo öncelikli)
 * - Lichess tarzı Canlı Arena Turnuvaları (2/1/0 + Ateş Serisi 4 puan, otomatik eşleşme)
 * - ChessDuoM TV canlı maç izleme akışı (en yüksek ortalama Elo öncelikli)
 * - Canlı DM (private_message) ve 15 saniyelik Meydan Okuma bildirimleri
 * - Tek sunucu / ayrı sunucu (Vercel + Render) uyumlu CORS + client/dist statik servis
 */

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const CLIENT_DIST_DIR = path.resolve(__dirname, '..', 'client', 'dist');

const PORT = Number(process.env.PORT) || 3001;
const DISCONNECT_GRACE_MS = Number(process.env.DISCONNECT_GRACE_MS) || 30_000;
const CHALLENGE_TTL_MS = 15_000;
const CLOCK_TICK_MS = 200;
const CLOCK_SYNC_MS = 1000;
const CHAT_MIN_INTERVAL_MS = 600;
const CHAT_MAX_LENGTH = 240;

// server/data/ klasörü yoksa sunucu başlangıcında otomatik oluştur (Render kalıcı disk / fresh deploy koruması)
const DATA_DIR = path.join(__dirname, 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });

// Esnek Production CORS yapılandırması (CLIENT_URL veya CLIENT_ORIGIN, varsayılan '*')
const rawCorsSetting = (process.env.CLIENT_URL || process.env.CLIENT_ORIGIN || '*').trim();
const allowedOrigins =
  rawCorsSetting === '*' || rawCorsSetting === ''
    ? []
    : rawCorsSetting
        .split(',')
        .map((o) => o.trim().replace(/\/+$/, ''))
        .filter(Boolean);
const corsOrigin = allowedOrigins.length > 0 ? allowedOrigins : true;

const app = express();
app.use(cors({ origin: corsOrigin, credentials: true }));
app.use(express.json());

const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: corsOrigin, methods: ['GET', 'POST'], credentials: true },
  pingInterval: 10_000,
  pingTimeout: 8_000,
});

const manager = new RoomManager();
const dataStore = new DataStore();
const matchmaking = new MatchmakingQueue();
const tournamentManager = new TournamentManager();

/** @type {Map<string, Set<string>>} normalizedUsername -> Set<socketId> */
const onlineSocketsByUser = new Map();
/** @type {Map<string, { playerId: string, username: string | null, name: string }>} */
const socketProfiles = new Map();
/** @type {Map<string, any>} */
const pendingChallenges = new Map();

const specChannel = (roomId) => `${roomId}:izleyici`;
const trnChannel = (tournamentId) => `trn_room:${tournamentId}`;
const teamChannel = (teamId) => `team_room:${String(teamId).toLowerCase()}`;
const log = (...args) => console.log(`[${new Date().toLocaleTimeString('tr-TR')}]`, ...args);

function getOnlineUsernamesSet() {
  const set = new Set();
  for (const [userKey, sockets] of onlineSocketsByUser.entries()) {
    if (sockets.size > 0) set.add(userKey);
  }
  return set;
}

function registerPresence(socketId, profile) {
  unregisterPresence(socketId);
  socketProfiles.set(socketId, profile);
  if (profile.username) {
    const key = normalizeUsername(profile.username);
    let set = onlineSocketsByUser.get(key);
    if (!set) {
      set = new Set();
      onlineSocketsByUser.set(key, set);
    }
    set.add(socketId);
  }
}

function unregisterPresence(socketId) {
  const prev = socketProfiles.get(socketId);
  if (prev?.username) {
    const key = normalizeUsername(prev.username);
    const set = onlineSocketsByUser.get(key);
    if (set) {
      set.delete(socketId);
      if (set.size === 0) onlineSocketsByUser.delete(key);
    }
  }
  socketProfiles.delete(socketId);
}

function emitToUsername(username, event, payload) {
  const set = onlineSocketsByUser.get(normalizeUsername(username));
  if (!set) return;
  for (const sid of set) io.to(sid).emit(event, payload);
}

function resolveAuthoritativeElo(username, ratingCategory, fallback = 1500) {
  if (!username) return fallback;
  const user = dataStore.findByUsername(username);
  if (!user) return fallback;
  return user.ratings?.[ratingCategory] ?? fallback;
}

// ---------------------------------------------------------------------------
// REST API Uç Noktaları
// ---------------------------------------------------------------------------
// Render / Cloud sağlık kontrolü (Health Check)
app.get('/health', (_req, res) => {
  res.status(200).json({ status: 'ok' });
});

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    uptime: Math.round(process.uptime()),
    queueWaiting: matchmaking.totalWaiting(),
    tournaments: tournamentManager.tournaments.size,
    ...manager.stats(),
  });
});

app.get('/api/stats', (_req, res) => {
  res.json({
    onlinePlayers: io.engine.clientsCount,
    queueWaiting: matchmaking.totalWaiting(),
    ...manager.stats(),
  });
});

app.get('/api/rooms/:roomId', (req, res) => {
  const room = manager.get(req.params.roomId);
  if (!room) return res.status(404).json({ exists: false });
  res.json({
    exists: true,
    status: room.status,
    closed: room.closed,
    timeControl: room.timeControl.label,
    playerCount: Number(Boolean(room.players.w)) + Number(Boolean(room.players.b)),
  });
});

// ChessDuoM TV — Aktif Canlı Maçlar (Ortalama Elo'ya göre sıralı)
app.get('/api/tv', (_req, res) => {
  const games = manager.getActiveTvGames();
  res.json({ ok: true, featured: games[0] ?? null, games });
});

// Arena Turnuvaları REST
app.get('/api/tournaments', (_req, res) => {
  res.json({ ok: true, tournaments: tournamentManager.listSummaries() });
});

app.get('/api/tournaments/:id', (req, res) => {
  const t = tournamentManager.get(req.params.id);
  if (!t) return res.status(404).json({ ok: false, error: 'Turnuva bulunamadı.' });
  res.json({ ok: true, tournament: t.detail() });
});

app.post('/api/tournaments', (req, res) => {
  const { name, timeControl, durationMinutes, createdBy } = req.body ?? {};
  const result = tournamentManager.create({
    name,
    timeControlRaw: timeControl,
    durationMinutes,
    createdBy,
  });
  if (!result.ok) return res.status(400).json(result);
  broadcastTournamentsList();
  res.status(201).json({ ok: true, tournament: result.tournament.detail() });
});

// ---------------------------------------------------------------------------
// Üyelik, Giriş ve E-posta Doğrulama Uç Noktaları
// ---------------------------------------------------------------------------
async function handleRegister(req, res) {
  const result = dataStore.register(req.body ?? {});
  if (!result.ok) return res.status(400).json(result);

  const mailInfo = await sendVerificationEmail({
    to: result.user.email,
    username: result.user.username,
    token: result.verificationToken,
  });

  res.status(201).json({
    ok: true,
    requiresVerification: true,
    username: result.user.username,
    email: result.user.email,
    role: result.user.role,
    message: mailInfo.sent
      ? 'Doğrulama bağlantısı e-posta adresinize gönderildi. Lütfen gelen kutunuzu kontrol edin.'
      : 'Hesabınız oluşturuldu! Aktivasyon bağlantısına tıklayarak hesabınızı aktifleştirin.',
    devMode: mailInfo.devMode,
    devVerificationUrl: mailInfo.devMode ? mailInfo.verificationUrl : undefined,
  });
}

function handleLogin(req, res) {
  const result = dataStore.login(req.body ?? {});
  if (!result.ok) {
    if (result.code === 'EMAIL_NOT_VERIFIED') {
      const devVerificationUrl = result.verificationToken
        ? buildVerificationUrl(result.verificationToken)
        : undefined;
      if (devVerificationUrl) {
        log(`Doğrulanmamış giriş denemesi (${result.username}) → ${devVerificationUrl}`);
      }
      return res.status(403).json({
        ok: false,
        code: result.code,
        error: result.error,
        email: result.email,
        devMode: !isSmtpConfigured(),
        devVerificationUrl: !isSmtpConfigured() ? devVerificationUrl : undefined,
      });
    }
    return res.status(401).json(result);
  }
  res.json(result);
}

function handleVerifyEmail(req, res) {
  const token = String(req.query.token ?? req.body?.token ?? '');
  const result = dataStore.verifyEmailByToken(token);
  if (!result.ok) return res.status(400).json(result);

  log(`Hesap e-posta doğrulamasıyla aktifleştirildi: ${result.user.username} (rol: ${result.user.role})`);
  io.emit('presence_changed');
  io.emit('teams_list_updated');
  res.json(result);
}

async function handleResendVerification(req, res) {
  const prep = dataStore.prepareResendVerification(req.body?.identifier);
  if (!prep.ok) return res.status(400).json(prep);

  const mailInfo = await sendVerificationEmail({
    to: prep.email,
    username: prep.username,
    token: prep.verificationToken,
  });

  res.json({
    ok: true,
    message: mailInfo.sent
      ? 'Doğrulama e-postası tekrar gönderildi.'
      : 'Geliştirici doğrulama bağlantısı hazırlandı.',
    devMode: mailInfo.devMode,
    devVerificationUrl: mailInfo.devMode ? mailInfo.verificationUrl : undefined,
  });
}

app.post('/api/register', handleRegister);
app.post('/api/auth/register', handleRegister);
app.post('/api/login', handleLogin);
app.post('/api/auth/login', handleLogin);
app.get('/api/verify-email', handleVerifyEmail);
app.get('/api/auth/verify-email', handleVerifyEmail);
app.post('/api/resend-verification', handleResendVerification);
app.post('/api/auth/resend-verification', handleResendVerification);

app.post('/api/auth/sync', (req, res) => {
  const user = dataStore.syncLocalUser(req.body ?? {});
  if (!user) return res.status(404).json({ ok: false, error: 'Doğrulanmış hesap bulunamadı.' });
  res.json({ ok: true, user });
});

// Oyuncu Arama & Herkese Açık Profil (yalnızca doğrulanmış gerçek kullanıcılar)
app.get('/api/players/search', (req, res) => {
  const q = String(req.query.q ?? '');
  const players = dataStore.searchPlayers(q, getOnlineUsernamesSet());
  res.json({ ok: true, players });
});

app.get('/api/players/:username', (req, res) => {
  const user = dataStore.findVerifiedByUsername(req.params.username);
  if (!user) return res.status(404).json({ ok: false, error: 'Oyuncu bulunamadı.' });
  const pub = dataStore.toPublicUser(user);
  const online = getOnlineUsernamesSet().has(normalizeUsername(user.username));
  res.json({ ok: true, player: { ...pub, online } });
});

// Bulmaca Elo Güncelleme
app.post('/api/puzzles/result', (req, res) => {
  const { username, puzzleRating, solved } = req.body ?? {};
  if (!username) return res.status(400).json({ ok: false, error: 'Kullanıcı adı gerekli.' });
  const updated = dataStore.recordPuzzleResult(username, { puzzleRating, solved: Boolean(solved) });
  if (!updated) return res.status(404).json({ ok: false, error: 'Kullanıcı bulunamadı.' });
  emitToUsername(updated.user.username, 'user_updated', updated.user);
  res.json({ ok: true, ...updated });
});

// Canlı Liderlik Tablosu
app.get('/api/leaderboard', (req, res) => {
  const category = String(req.query.category ?? 'blitz');
  const players = dataStore.getLeaderboard(category, getOnlineUsernamesSet());
  res.json({ ok: true, category, players });
});

// Kalıcı Maç Arşivi (games.json)
app.get('/api/games', (req, res) => {
  const limit = Number(req.query.limit ?? 50);
  res.json({ ok: true, games: dataStore.getRecentGames(limit) });
});

// ---------------------------------------------------------------------------
// Topluluk ve Kulüp Sistemi REST API (teams.json)
// ---------------------------------------------------------------------------
app.get('/api/teams', (req, res) => {
  const username = typeof req.query.username === 'string' ? req.query.username : null;
  const teams = dataStore.listTeams({
    username,
    allTournaments: tournamentManager.listSummaries(),
  });
  res.json({ ok: true, teams });
});

app.get('/api/teams/:id', (req, res) => {
  const username = typeof req.query.username === 'string' ? req.query.username : null;
  const team = dataStore.getTeamDetail(req.params.id, {
    username,
    onlineUsernamesSet: getOnlineUsernamesSet(),
    allTournaments: tournamentManager.listSummaries(),
  });
  if (!team) return res.status(404).json({ ok: false, error: 'Kulüp bulunamadı.' });
  res.json({ ok: true, team });
});

app.post('/api/teams', (req, res) => {
  const { name, description, joinPolicy, creatorUsername } = req.body ?? {};
  const result = dataStore.createTeam({ name, description, joinPolicy, creatorUsername });
  if (!result.ok) return res.status(400).json(result);
  log(`Yeni kulüp kuruldu: ${result.team.name} (Kurucu: ${result.team.founder})`);
  io.emit('teams_list_updated');
  const detail = dataStore.getTeamDetail(result.team.id, {
    username: creatorUsername,
    onlineUsernamesSet: getOnlineUsernamesSet(),
    allTournaments: tournamentManager.listSummaries(),
  });
  res.status(201).json({ ok: true, team: detail });
});

app.post('/api/teams/:id/join', (req, res) => {
  const { username } = req.body ?? {};
  const result = dataStore.joinTeam(req.params.id, username);
  if (!result.ok) return res.status(400).json(result);
  broadcastTeamUpdated(req.params.id);
  io.emit('teams_list_updated');
  const team = dataStore.getTeamDetail(req.params.id, {
    username,
    onlineUsernamesSet: getOnlineUsernamesSet(),
    allTournaments: tournamentManager.listSummaries(),
  });
  res.json({ ok: true, status: result.status, team });
});

app.post('/api/teams/:id/leave', (req, res) => {
  const { username } = req.body ?? {};
  const result = dataStore.leaveTeam(req.params.id, username);
  if (!result.ok) return res.status(400).json(result);
  broadcastTeamUpdated(req.params.id);
  io.emit('teams_list_updated');
  const team = dataStore.getTeamDetail(req.params.id, {
    username,
    onlineUsernamesSet: getOnlineUsernamesSet(),
    allTournaments: tournamentManager.listSummaries(),
  });
  res.json({ ok: true, team });
});

app.post('/api/teams/:id/requests', (req, res) => {
  const { adminUsername, targetUsername, action } = req.body ?? {};
  const result = dataStore.handleMembershipRequest(
    req.params.id,
    adminUsername,
    targetUsername,
    action === 'approve' ? 'approve' : 'reject'
  );
  if (!result.ok) return res.status(400).json(result);
  broadcastTeamUpdated(req.params.id);
  io.emit('teams_list_updated');
  const team = dataStore.getTeamDetail(req.params.id, {
    username: adminUsername,
    onlineUsernamesSet: getOnlineUsernamesSet(),
    allTournaments: tournamentManager.listSummaries(),
  });
  res.json({ ok: true, team });
});

app.post('/api/teams/:id/announcements', (req, res) => {
  const { adminUsername, title, body, pinned } = req.body ?? {};
  const result = dataStore.addAnnouncement(req.params.id, adminUsername, {
    title,
    body,
    pinned: Boolean(pinned),
  });
  if (!result.ok) return res.status(400).json(result);
  broadcastTeamUpdated(req.params.id);
  const team = dataStore.getTeamDetail(req.params.id, {
    username: adminUsername,
    onlineUsernamesSet: getOnlineUsernamesSet(),
    allTournaments: tournamentManager.listSummaries(),
  });
  res.status(201).json({ ok: true, announcement: result.announcement, team });
});

app.patch('/api/teams/:id/announcements/:annId/pin', (req, res) => {
  const { adminUsername } = req.body ?? {};
  const result = dataStore.togglePinAnnouncement(req.params.id, adminUsername, req.params.annId);
  if (!result.ok) return res.status(400).json(result);
  broadcastTeamUpdated(req.params.id);
  const team = dataStore.getTeamDetail(req.params.id, {
    username: adminUsername,
    onlineUsernamesSet: getOnlineUsernamesSet(),
    allTournaments: tournamentManager.listSummaries(),
  });
  res.json({ ok: true, team });
});

app.delete('/api/teams/:id/announcements/:annId', (req, res) => {
  const adminUsername = String(req.body?.adminUsername ?? req.query.adminUsername ?? '');
  const result = dataStore.deleteAnnouncement(req.params.id, adminUsername, req.params.annId);
  if (!result.ok) return res.status(400).json(result);
  broadcastTeamUpdated(req.params.id);
  const team = dataStore.getTeamDetail(req.params.id, {
    username: adminUsername,
    onlineUsernamesSet: getOnlineUsernamesSet(),
    allTournaments: tournamentManager.listSummaries(),
  });
  res.json({ ok: true, team });
});

app.post('/api/teams/:id/tournaments', (req, res) => {
  const team = dataStore.findTeamById(req.params.id);
  if (!team) return res.status(404).json({ ok: false, error: 'Kulüp bulunamadı.' });
  const { adminUsername, name, timeControl, durationMinutes } = req.body ?? {};
  if (!dataStore.isTeamAdmin(team.id, adminUsername)) {
    return res
      .status(403)
      .json({ ok: false, error: 'Kulübe özel turnuva başlatmak için yönetici yetkisi gerekir.' });
  }

  const tcPayload = timeControl ?? {
    initialSeconds: 180,
    incrementSeconds: 0,
    label: '3+0',
    category: 'Blitz',
    ratingCategory: 'blitz',
  };
  const cleanName = String(name ?? '').trim() || `${team.name} Arenası`;
  const created = tournamentManager.create({
    name: cleanName,
    timeControlRaw: tcPayload,
    durationMinutes: durationMinutes ?? 45,
    createdBy: adminUsername,
    teamId: team.id,
    teamName: team.name,
  });
  if (!created.ok) return res.status(400).json(created);

  log(`Kulüp Arena Turnuvası başlatıldı: ${created.tournament.name} (Kulüp: ${team.name})`);
  broadcastTournamentsList();
  broadcastTeamUpdated(team.id);
  res.status(201).json({ ok: true, tournament: created.tournament.detail() });
});

// ---------------------------------------------------------------------------
// Yönetici Paneli (Admin) API Uç Noktaları (Yalnızca Mevlut & Özge)
// ---------------------------------------------------------------------------
function getAdminFromRequest(req) {
  const name =
    req.headers['x-admin-username'] ??
    req.query.adminUsername ??
    req.body?.adminUsername ??
    '';
  return String(name).trim();
}

function requireAdmin(req, res, next) {
  const adminName = getAdminFromRequest(req);
  if (!adminName || !dataStore.isVerifiedAdmin(adminName)) {
    return res
      .status(403)
      .json({ ok: false, error: 'Bu işlem yalnızca yetkili yöneticilere (Mevlut / Özge) açıktır.' });
  }
  req.adminUsername = adminName;
  next();
}

app.get('/api/admin/overview', requireAdmin, (_req, res) => {
  const onlineSet = getOnlineUsernamesSet();
  const users = dataStore.adminListUsers(onlineSet);
  const tournaments = tournamentManager.listSummaries();
  const teams = dataStore.listTeams({ username: _req.adminUsername, allTournaments: tournaments });
  const recentGames = dataStore.getRecentGames(30);
  const roomStats = manager.stats();

  res.json({
    ok: true,
    stats: {
      totalUsers: users.length,
      verifiedUsers: users.filter((u) => u.isVerified).length,
      pendingUsers: users.filter((u) => !u.isVerified).length,
      onlineSockets: io.engine.clientsCount,
      activeGames: roomStats.activeGames,
      waitingRooms: roomStats.waitingRooms,
      activeTournaments: tournaments.filter((t) => t.status === 'active').length,
      upcomingTournaments: tournaments.filter((t) => t.status === 'upcoming').length,
      totalTeams: teams.length,
      totalArchivedGames: dataStore.games.length,
      smtpConfigured: isSmtpConfigured(),
    },
    users,
    tournaments,
    teams,
    recentGames,
  });
});

app.post('/api/admin/users/:username/verify', requireAdmin, (req, res) => {
  const result = dataStore.adminVerifyUser(req.params.username);
  if (!result.ok) return res.status(400).json(result);
  log(`[Admin:${req.adminUsername}] Hesap manuel doğrulandı → ${req.params.username}`);
  io.emit('presence_changed');
  res.json(result);
});

app.patch('/api/admin/users/:username/title', requireAdmin, (req, res) => {
  const result = dataStore.adminSetUserTitle(req.params.username, req.body?.title ?? null);
  if (!result.ok) return res.status(400).json(result);
  log(`[Admin:${req.adminUsername}] Unvan güncellendi → ${req.params.username}: ${result.user.title ?? 'yok'}`);
  io.emit('presence_changed');
  res.json(result);
});

app.delete('/api/admin/users/:username', requireAdmin, (req, res) => {
  const result = dataStore.adminDeleteUser(req.params.username, req.adminUsername);
  if (!result.ok) return res.status(400).json(result);
  log(`[Admin:${req.adminUsername}] Kullanıcı silindi → ${req.params.username}`);
  io.emit('presence_changed');
  io.emit('teams_list_updated');
  res.json(result);
});

app.delete('/api/admin/tournaments/:id', requireAdmin, (req, res) => {
  const deleted = tournamentManager.delete(req.params.id);
  if (!deleted) return res.status(404).json({ ok: false, error: 'Turnuva bulunamadı.' });
  log(`[Admin:${req.adminUsername}] Turnuva kaldırıldı → ${req.params.id}`);
  broadcastTournamentsList();
  res.json({ ok: true });
});

app.delete('/api/admin/teams/:id', requireAdmin, (req, res) => {
  const result = dataStore.adminDeleteTeam(req.params.id);
  if (!result.ok) return res.status(400).json(result);
  log(`[Admin:${req.adminUsername}] Kulüp silindi → ${req.params.id}`);
  io.emit('teams_list_updated');
  res.json(result);
});

// ---------------------------------------------------------------------------
// Yayın Yardımcıları & Eşleşme Başlatıcı
// ---------------------------------------------------------------------------
function broadcastState(room) {
  const base = room.snapshot(DISCONNECT_GRACE_MS);
  for (const color of ['w', 'b']) {
    const socketId = room.players[color]?.socketId;
    if (socketId) io.to(socketId).emit('game_state', { ...base, yourColor: color });
  }
  io.to(specChannel(room.id)).emit('game_state', { ...base, yourColor: null });
}

function emitStateToSocket(room, socketId) {
  const base = room.snapshot(DISCONNECT_GRACE_MS);
  io.to(socketId).emit('game_state', { ...base, yourColor: room.colorOfSocket(socketId) });
}

function pushSystemMessage(room, text) {
  const msg = {
    id: `sys_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    roomId: room.id,
    senderId: 'system',
    senderName: 'Sistem',
    senderRole: 'system',
    text,
    filtered: false,
    createdAt: Date.now(),
  };
  room.addChatMessage(msg);
  io.to(room.id).emit('receive_message', msg);
}

let statsTimer = null;
function broadcastServerStats() {
  if (statsTimer) return;
  statsTimer = setTimeout(() => {
    statsTimer = null;
    io.emit('server_stats', {
      onlinePlayers: io.engine.clientsCount,
      queueWaiting: matchmaking.totalWaiting(),
      ...manager.stats(),
    });
  }, 250);
}

function broadcastTvGames() {
  const games = manager.getActiveTvGames();
  io.emit('tv_updated', { featured: games[0] ?? null, games });
}

function broadcastTournamentsList() {
  io.emit('tournaments_list_updated', { tournaments: tournamentManager.listSummaries() });
}

function broadcastTournamentDetail(tournament) {
  io.to(trnChannel(tournament.id)).emit('tournament_updated', tournament.detail());
  broadcastTournamentsList();
}

function broadcastTeamUpdated(teamId) {
  io.to(teamChannel(teamId)).emit('team_updated', { teamId });
}

function scheduleCleanup(room, delayMs) {
  if (room.cleanupTimer) clearTimeout(room.cleanupTimer);
  room.cleanupTimer = setTimeout(() => {
    const current = manager.get(room.id);
    if (!current) return;
    const idleFor = Date.now() - current.lastActivityAt;
    const bothOffline = !current.players.w?.connected && !current.players.b?.connected;
    if (current.closed || idleFor >= delayMs - 1000 || bothOffline) {
      io.to(room.id).emit('room_closed', { roomId: room.id });
      manager.delete(room.id);
      log(`Oda kapatıldı: ${room.id}`);
      broadcastServerStats();
      broadcastTvGames();
    } else {
      scheduleCleanup(current, delayMs);
    }
  }, delayMs);
}

function launchMatchedPair(playerA, playerB, timeControl, options = {}) {
  const cat = timeControl.ratingCategory;
  const enrichedA = {
    ...playerA,
    elo: resolveAuthoritativeElo(playerA.username, cat, playerA.elo),
  };
  const enrichedB = {
    ...playerB,
    elo: resolveAuthoritativeElo(playerB.username, cat, playerB.elo),
  };

  const room = manager.createMatched(timeControl, enrichedA, enrichedB, {
    rated: options.rated !== false,
    source: options.source ?? 'matchmaking',
    tournamentId: options.tournamentId ?? null,
    tournamentName: options.tournamentName ?? null,
  });

  for (const color of ['w', 'b']) {
    const sid = room.players[color]?.socketId;
    const sock = sid ? io.sockets.sockets.get(sid) : null;
    if (sock) sock.join(room.id);
  }

  const labelPrefix = room.tournamentName ? `[${room.tournamentName}] ` : '';
  pushSystemMessage(
    room,
    `${labelPrefix}Maç başladı • ${room.timeControl.label} ${room.timeControl.category}${room.rated ? ' (Dereceli)' : ''} • Beyaz: ${room.players.w?.name}, Siyah: ${room.players.b?.name}`
  );

  for (const color of ['w', 'b']) {
    const slot = room.players[color];
    const opp = room.players[color === 'w' ? 'b' : 'w'];
    if (slot?.socketId) {
      io.to(slot.socketId).emit('match_found', {
        roomId: room.id,
        color,
        rated: room.rated,
        tournamentId: room.tournamentId,
        timeControl: room.timeControl,
        opponent: { name: opp?.name ?? 'Rakip', elo: opp?.elo ?? 1500 },
      });
    }
  }

  log(
    `Eşleşme kuruldu [${room.id}] (${timeControl.label}${room.tournamentId ? ` • Turnuva:${room.tournamentId}` : ''}): ${room.players.w?.name} vs ${room.players.b?.name}`
  );
  broadcastState(room);
  broadcastServerStats();
  broadcastTvGames();
  return room;
}

/** Bir turnuvada "Maça Hazır" bekleyen oyuncuları eşleştirir */
function runTournamentPairings(tournament) {
  if (!tournament || tournament.status !== 'active') return;
  const pairs = tournament.popReadyPairs();
  if (pairs.length === 0) return;

  for (const [a, b] of pairs) {
    // Oyuncuların ikisi de hala canlı sokete sahipse eşleştir
    if (!io.sockets.sockets.has(a.socketId) || !io.sockets.sockets.has(b.socketId)) {
      if (!io.sockets.sockets.has(a.socketId)) a.connected = false;
      if (!io.sockets.sockets.has(b.socketId)) b.connected = false;
      continue;
    }
    const room = launchMatchedPair(
      {
        socketId: a.socketId,
        playerId: a.playerId,
        name: a.name,
        username: a.username,
        elo: a.elo,
      },
      {
        socketId: b.socketId,
        playerId: b.playerId,
        name: b.name,
        username: b.username,
        elo: b.elo,
      },
      tournament.timeControl,
      {
        rated: true,
        source: 'tournament',
        tournamentId: tournament.id,
        tournamentName: tournament.name,
      }
    );
    tournament.markPaired(a.playerId, b.playerId, room.id);
  }

  broadcastTournamentDetail(tournament);
}

/** Maç bittiğinde Elo (K=32) + Arena Turnuva puanlarını işler */
function onGameFinished(room) {
  const r = room.result;
  if (!r) return;

  if (room.rated && !r.eloChanges && room.players.w && room.players.b) {
    const cat = room.timeControl.ratingCategory;
    const wElo = resolveAuthoritativeElo(room.players.w.username, cat, room.players.w.elo);
    const bElo = resolveAuthoritativeElo(room.players.b.username, cat, room.players.b.elo);
    const eloChanges = calculateEloChanges(wElo, bElo, r.winner, 32);

    r.eloChanges = eloChanges;
    room.players.w.elo = eloChanges.w.after;
    room.players.b.elo = eloChanges.b.after;

    const pgn = room.chess.pgn();
    const moveCount = Math.ceil(room.moves.length / 2);
    const playedAt = new Date().toISOString();

    for (const color of ['w', 'b']) {
      const selfSlot = room.players[color];
      const oppSlot = room.players[color === 'w' ? 'b' : 'w'];
      if (!selfSlot?.username) continue;

      const outcome = r.winner === 'draw' ? 'draw' : r.winner === color ? 'win' : 'loss';
      const change = eloChanges[color];
      const updatedUser = dataStore.recordRatedMatchForUser(selfSlot.username, {
        ratingCategory: cat,
        newElo: change.after,
        eloDelta: change.delta,
        matchEntry: {
          id: `srv_${room.id}_${room.gameNumber}_${color}`,
          playedAt,
          mode: 'online',
          rated: true,
          timeControlLabel: room.timeControl.label,
          category: room.timeControl.category === 'Klasik' ? 'Rapid' : room.timeControl.category,
          ratingCategory: cat,
          playerColor: color,
          opponentName: oppSlot?.name ?? 'Rakip',
          opponentElo: color === 'w' ? bElo : wElo,
          outcome,
          reason: r.reason,
          moveCount,
          pgn,
        },
      });

      if (updatedUser) {
        emitToUsername(selfSlot.username, 'user_updated', updatedUser);
      }
    }
  }

  // Eğer bu bir Arena Turnuvası maçıysa turnuva puan tablosunu ve ateş serisini güncelle
  if (room.tournamentId && !r.tournamentPoints && room.players.w && room.players.b) {
    const tournament = tournamentManager.get(room.tournamentId);
    if (tournament) {
      const pts = tournament.recordMatchOutcome({
        roomId: room.id,
        whitePlayerId: room.players.w.playerId,
        blackPlayerId: room.players.b.playerId,
        winner: r.winner,
        whiteName: room.players.w.name,
        blackName: room.players.b.name,
        whiteElo: room.players.w.elo,
        blackElo: room.players.b.elo,
      });
      r.tournamentPoints = pts;
      broadcastTournamentDetail(tournament);
    }
  }

  // Oynanan her çevrimiçi maçı server/data/games.json arşivine kalıcı kaydet
  if (!r.archived && room.players.w && room.players.b) {
    r.archived = true;
    dataStore.recordGame({
      id: `gm_${room.id}_${room.gameNumber}`,
      roomId: room.id,
      playedAt: new Date().toISOString(),
      rated: room.rated,
      source: room.source,
      tournamentId: room.tournamentId,
      tournamentName: room.tournamentName,
      timeControl: {
        label: room.timeControl.label,
        category: room.timeControl.category,
        initialSeconds: room.timeControl.initialSeconds,
        incrementSeconds: room.timeControl.incrementSeconds,
      },
      white: {
        name: room.players.w.name,
        username: room.players.w.username ?? null,
        elo: room.players.w.elo,
      },
      black: {
        name: room.players.b.name,
        username: room.players.b.username ?? null,
        elo: room.players.b.elo,
      },
      winner: r.winner,
      reason: r.reason,
      moveCount: Math.ceil(room.moves.length / 2),
      pgn: room.chess.pgn(),
    });
  }

  broadcastState(room);

  const eloSummary = r.eloChanges
    ? ` (Beyaz ${r.eloChanges.w.delta >= 0 ? '+' : ''}${r.eloChanges.w.delta}, Siyah ${r.eloChanges.b.delta >= 0 ? '+' : ''}${r.eloChanges.b.delta})`
    : '';
  pushSystemMessage(room, `${r.reason} — ${r.detail}${eloSummary}`);
  log(`Maç bitti [${room.id}] ${r.reason}: ${r.detail}${eloSummary}`);

  scheduleCleanup(room, room.closed ? CLOSED_ROOM_TTL_MS : FINISHED_ROOM_TTL_MS);
  broadcastServerStats();
  broadcastTvGames();
}

function handlePlayerLeft(room, color, reasonText) {
  room.markDisconnected(color);

  if (room.status === 'playing') {
    const name = room.players[color]?.name ?? 'Oyuncu';
    pushSystemMessage(
      room,
      `${name} ${reasonText}. ${Math.round(DISCONNECT_GRACE_MS / 1000)} saniye içinde dönmezse hükmen mağlup sayılacak.`
    );
    room.setDisconnectTimer(
      color,
      setTimeout(() => {
        const current = manager.get(room.id);
        if (!current || current.players[color]?.connected) return;
        if (current.forfeitByDisconnect(color)) {
          broadcastState(current);
          onGameFinished(current);
        }
      }, DISCONNECT_GRACE_MS)
    );
  } else if (room.status === 'waiting') {
    scheduleCleanup(room, WAITING_ROOM_TTL_MS);
  } else if (room.status === 'finished') {
    room.rematchOffer = null;
    const bothOffline = !room.players.w?.connected && !room.players.b?.connected;
    if (bothOffline) scheduleCleanup(room, 60_000);
  }
  broadcastState(room);
}

// ---------------------------------------------------------------------------
// Socket.io Olayları
// ---------------------------------------------------------------------------
io.on('connection', (socket) => {
  socket.data.lastChatAt = 0;
  socket.emit('server_stats', {
    onlinePlayers: io.engine.clientsCount,
    queueWaiting: matchmaking.totalWaiting(),
    ...manager.stats(),
  });
  broadcastServerStats();

  const reply = (ack, payload) => {
    if (typeof ack === 'function') ack(payload);
  };

  socket.on('identify', (payload, ack) => {
    const playerId = typeof payload?.playerId === 'string' ? payload.playerId.slice(0, 64) : socket.id;
    const username =
      typeof payload?.username === 'string' && payload.username.trim()
        ? payload.username.trim().slice(0, 24)
        : null;
    const name =
      username ??
      (typeof payload?.name === 'string' && payload.name.trim()
        ? payload.name.trim().slice(0, 24)
        : 'Misafir Oyuncu');

    let syncedUser = null;
    let verifiedUsername = null;
    let sessionInvalid = false;
    if (username) {
      syncedUser = dataStore.syncLocalUser({ username });
      if (syncedUser) {
        verifiedUsername = syncedUser.username;
      } else {
        sessionInvalid = true;
      }
    }

    registerPresence(socket.id, {
      playerId,
      username: verifiedUsername,
      name: verifiedUsername ?? name,
    });
    io.emit('presence_changed');
    reply(ack, { ok: true, user: syncedUser, sessionInvalid });
  });

  socket.on('search_players', (payload, ack) => {
    const query = typeof payload?.query === 'string' ? payload.query : '';
    const players = dataStore.searchPlayers(query, getOnlineUsernamesSet());
    reply(ack, { ok: true, players });
  });

  // -------------------------------------------------------------------------
  // Canlı Arena Turnuvaları Olayları
  // -------------------------------------------------------------------------
  socket.on('create_tournament', (payload, ack) => {
    const profile = socketProfiles.get(socket.id);
    const created = tournamentManager.create({
      name: payload?.name,
      timeControlRaw: payload?.timeControl,
      durationMinutes: payload?.durationMinutes,
      createdBy: profile?.username ?? profile?.name ?? payload?.createdBy ?? 'Oyuncu',
    });
    if (!created.ok) return reply(ack, created);
    log(`Arena Turnuvası oluşturuldu: ${created.tournament.name} (${created.tournament.timeControl.label})`);
    broadcastTournamentsList();
    reply(ack, { ok: true, tournament: created.tournament.detail() });
  });

  socket.on('tournament_watch', (payload, ack) => {
    const t = tournamentManager.get(payload?.tournamentId);
    if (!t) return reply(ack, { ok: false, error: 'Turnuva bulunamadı.' });
    socket.join(trnChannel(t.id));
    const profile = socketProfiles.get(socket.id);
    if (profile?.playerId) {
      t.markSocketConnected(profile.playerId, socket.id);
    }
    reply(ack, { ok: true, tournament: t.detail() });
  });

  socket.on('tournament_unwatch', (payload) => {
    if (typeof payload?.tournamentId === 'string') {
      socket.leave(trnChannel(payload.tournamentId));
    }
  });

  socket.on('tournament_join', (payload, ack) => {
    const t = tournamentManager.get(payload?.tournamentId);
    const identity = sanitizePlayerIdentity(payload);
    if (!t) return reply(ack, { ok: false, error: 'Turnuva bulunamadı.' });
    if (!identity) return reply(ack, { ok: false, error: 'Oyuncu kimliği geçersiz.' });

    // Kulübe özel turnuva üyelik kontrolü
    if (t.teamId) {
      const memberUsername = identity.username ?? socketProfiles.get(socket.id)?.username ?? null;
      if (!memberUsername || !dataStore.isTeamMember(t.teamId, memberUsername)) {
        return reply(ack, {
          ok: false,
          error: `Bu turnuva yalnızca "${t.teamName ?? 'Kulüp'}" üyelerine açıktır. Katılmak için önce kulübe üye olun.`,
        });
      }
    }

    const elo = resolveAuthoritativeElo(identity.username, t.timeControl.ratingCategory, identity.elo);
    const joined = t.joinParticipant({ ...identity, elo, socketId: socket.id });
    if (!joined.ok) return reply(ack, joined);

    socket.join(trnChannel(t.id));
    reply(ack, { ok: true, tournament: t.detail() });
    broadcastTournamentDetail(t);
    if (t.status === 'active') {
      runTournamentPairings(t);
    }
  });

  socket.on('tournament_leave', (payload, ack) => {
    const t = tournamentManager.get(payload?.tournamentId);
    const playerId = payload?.playerId ?? socketProfiles.get(socket.id)?.playerId;
    if (!t || !playerId) return reply(ack, { ok: false });
    t.leaveParticipant(playerId);
    broadcastTournamentDetail(t);
    reply(ack, { ok: true, tournament: t.detail() });
  });

  socket.on('tournament_set_ready', (payload, ack) => {
    const t = tournamentManager.get(payload?.tournamentId);
    const playerId = payload?.playerId ?? socketProfiles.get(socket.id)?.playerId;
    if (!t || !playerId) return reply(ack, { ok: false });
    t.setReady(playerId, Boolean(payload?.ready), socket.id);
    broadcastTournamentDetail(t);
    if (payload?.ready && t.status === 'active') runTournamentPairings(t);
    reply(ack, { ok: true, tournament: t.detail() });
  });

  // -------------------------------------------------------------------------
  // Topluluk / Kulüp Canlı Sohbet & İzleme Olayları
  // -------------------------------------------------------------------------
  socket.on('team_watch', (payload, ack) => {
    const teamId = typeof payload?.teamId === 'string' ? payload.teamId.trim() : '';
    const team = dataStore.findTeamById(teamId);
    if (!team) return reply(ack, { ok: false, error: 'Kulüp bulunamadı.' });
    socket.join(teamChannel(team.id));
    reply(ack, { ok: true, teamId: team.id });
  });

  socket.on('team_unwatch', (payload) => {
    if (typeof payload?.teamId === 'string') {
      socket.leave(teamChannel(payload.teamId));
    }
  });

  socket.on('team_chat_send', (payload, ack) => {
    const teamId = typeof payload?.teamId === 'string' ? payload.teamId.trim() : '';
    const profile = socketProfiles.get(socket.id);
    const senderUsername = profile?.username ?? (typeof payload?.username === 'string' ? payload.username.trim() : '');
    const rawText = typeof payload?.text === 'string' ? payload.text.trim() : '';

    if (!senderUsername) {
      return reply(ack, { ok: false, error: 'Kulüp sohbetine yazmak için giriş yapmalısınız.' });
    }
    if (!rawText) {
      return reply(ack, { ok: false, error: 'Boş mesaj gönderilemez.' });
    }

    const now = Date.now();
    if (now - socket.data.lastChatAt < CHAT_MIN_INTERVAL_MS) {
      return reply(ack, { ok: false, error: 'Çok hızlı mesaj gönderiyorsunuz.' });
    }
    socket.data.lastChatAt = now;

    const { text, filtered } = filterProfanity(rawText.slice(0, CHAT_MAX_LENGTH));
    const saved = dataStore.appendTeamChat(teamId, { senderUsername, text });
    if (!saved.ok) return reply(ack, saved);

    io.to(teamChannel(teamId)).emit('team_chat_message', {
      teamId: dataStore.findTeamById(teamId)?.id ?? teamId,
      message: saved.message,
    });
    reply(ack, { ok: true, message: saved.message, filtered });
  });

  // -------------------------------------------------------------------------
  // Canlı Hızlı Eşleşme Kuyruğu (Matchmaking)
  // -------------------------------------------------------------------------
  socket.on('join_queue', (payload, ack) => {
    const identity = sanitizePlayerIdentity(payload);
    const timeControl = sanitizeTimeControl(payload?.timeControl);
    if (!identity) return reply(ack, { ok: false, error: 'Oyuncu kimliği geçersiz.' });
    if (!timeControl) return reply(ack, { ok: false, error: 'Geçersiz tempo seçimi.' });

    const elo = resolveAuthoritativeElo(identity.username, timeControl.ratingCategory, identity.elo);
    const match = matchmaking.enqueue({
      socketId: socket.id,
      playerId: identity.playerId,
      name: identity.name,
      username: identity.username,
      elo,
      timeControl,
    });

    reply(ack, { ok: true, matched: Boolean(match), label: timeControl.label });
    broadcastServerStats();

    if (match) {
      launchMatchedPair(match.a, match.b, match.timeControl, {
        rated: true,
        source: 'matchmaking',
      });
    }
  });

  socket.on('leave_queue', (_payload, ack) => {
    const removed = matchmaking.removeSocket(socket.id);
    reply(ack, { ok: true, removed });
    if (removed) broadcastServerStats();
  });

  // -------------------------------------------------------------------------
  // Canlı Özel Mesajlaşma (DM)
  // -------------------------------------------------------------------------
  socket.on('dm_load', (_payload, ack) => {
    const profile = socketProfiles.get(socket.id);
    const ownerUsername = profile?.username ?? profile?.name;
    if (!ownerUsername) return reply(ack, { ok: true, contacts: [], threads: {} });
    const data = dataStore.getDmPayloadForUser(ownerUsername, getOnlineUsernamesSet());
    reply(ack, { ok: true, ...data });
  });

  socket.on('private_message', (payload, ack) => {
    const profile = socketProfiles.get(socket.id);
    const fromUsername = profile?.username ?? profile?.name;
    const toUsernameRaw = typeof payload?.toUsername === 'string' ? payload.toUsername.trim() : '';
    const rawText = typeof payload?.text === 'string' ? payload.text.trim() : '';

    if (!fromUsername) return reply(ack, { ok: false, error: 'Kimlik doğrulanamadı.' });
    if (!toUsernameRaw) return reply(ack, { ok: false, error: 'Alıcı belirtilmedi.' });
    if (!rawText) return reply(ack, { ok: false, error: 'Boş mesaj gönderilemez.' });

    const targetRecord = dataStore.findByUsername(toUsernameRaw);
    const toUsername = targetRecord?.username ?? toUsernameRaw;

    const { text, filtered } = filterProfanity(rawText.slice(0, 400));
    const saved = dataStore.appendDm({ fromUsername, toUsername, text });

    const eventPayload = { ...saved, filtered };
    emitToUsername(toUsername, 'private_message', eventPayload);
    if (profile?.username) emitToUsername(profile.username, 'private_message', eventPayload);
    else socket.emit('private_message', eventPayload);

    reply(ack, { ok: true, message: saved, filtered });
  });

  socket.on('dm_mark_read', (payload, ack) => {
    const profile = socketProfiles.get(socket.id);
    const ownerUsername = profile?.username ?? profile?.name;
    const withUsername = typeof payload?.withUsername === 'string' ? payload.withUsername : '';
    if (ownerUsername && withUsername) dataStore.markDmThreadRead(ownerUsername, withUsername);
    reply(ack, { ok: true });
  });

  // -------------------------------------------------------------------------
  // Doğrudan Meydan Okuma (15 sn)
  // -------------------------------------------------------------------------
  socket.on('send_challenge', (payload, ack) => {
    const profile = socketProfiles.get(socket.id);
    const timeControl = sanitizeTimeControl(payload?.timeControl);
    const targetRaw = typeof payload?.targetUsername === 'string' ? payload.targetUsername.trim() : '';

    if (!profile) return reply(ack, { ok: false, error: 'Oturum kimliği bulunamadı.' });
    if (!targetRaw) return reply(ack, { ok: false, error: 'Hedef oyuncu belirtilmedi.' });
    if (!timeControl) return reply(ack, { ok: false, error: 'Geçersiz tempo.' });

    const targetKey = normalizeUsername(targetRaw);
    if (profile.username && normalizeUsername(profile.username) === targetKey) {
      return reply(ack, { ok: false, error: 'Kendinize meydan okuyamazsınız.' });
    }

    const targetSockets = onlineSocketsByUser.get(targetKey);
    if (!targetSockets || targetSockets.size === 0) {
      return reply(ack, { ok: false, error: `${targetRaw} şu anda çevrimdışı.` });
    }

    const targetUser = dataStore.findByUsername(targetRaw);
    const fromUser = profile.username ? dataStore.findByUsername(profile.username) : null;
    const fromElo = fromUser?.ratings?.[timeControl.ratingCategory] ?? 1500;
    const challengeId = `chl_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const expiresAt = Date.now() + CHALLENGE_TTL_MS;

    const timer = setTimeout(() => {
      const ch = pendingChallenges.get(challengeId);
      if (!ch) return;
      pendingChallenges.delete(challengeId);
      io.to(ch.fromSocketId).emit('challenge_expired', {
        challengeId,
        targetUsername: ch.targetUsername,
      });
      emitToUsername(ch.targetUsername, 'challenge_expired', { challengeId });
    }, CHALLENGE_TTL_MS);

    const challenge = {
      id: challengeId,
      fromSocketId: socket.id,
      fromPlayerId: profile.playerId,
      fromUsername: profile.username ?? profile.name,
      fromRegisteredUsername: profile.username,
      fromElo,
      fromTitle: fromUser?.title ?? null,
      targetUsername: targetUser?.username ?? targetRaw,
      timeControl,
      rated: payload?.rated !== false,
      expiresAt,
      timer,
    };
    pendingChallenges.set(challengeId, challenge);

    emitToUsername(challenge.targetUsername, 'challenge_received', {
      challengeId,
      from: { username: challenge.fromUsername, elo: challenge.fromElo, title: challenge.fromTitle },
      timeControl: {
        initialSeconds: timeControl.initialSeconds,
        incrementSeconds: timeControl.incrementSeconds,
        label: timeControl.label,
        category: timeControl.category,
        ratingCategory: timeControl.ratingCategory,
      },
      rated: challenge.rated,
      expiresAt,
    });

    reply(ack, { ok: true, challengeId, expiresAt, targetUsername: challenge.targetUsername });
  });

  socket.on('accept_challenge', (payload, ack) => {
    const challengeId = String(payload?.challengeId ?? '');
    const ch = pendingChallenges.get(challengeId);
    if (!ch) return reply(ack, { ok: false, error: 'Meydan okuma süresi doldu veya iptal edildi.' });

    const acceptorProfile = socketProfiles.get(socket.id);
    if (
      !acceptorProfile?.username ||
      normalizeUsername(acceptorProfile.username) !== normalizeUsername(ch.targetUsername)
    ) {
      return reply(ack, { ok: false, error: 'Bu meydan okumayı kabul etme yetkiniz yok.' });
    }

    clearTimeout(ch.timer);
    pendingChallenges.delete(challengeId);
    matchmaking.removeSocket(ch.fromSocketId);
    matchmaking.removeSocket(socket.id);

    if (!io.sockets.sockets.has(ch.fromSocketId)) {
      return reply(ack, { ok: false, error: 'Meydan okuyan oyuncu bağlantısını kaybetti.' });
    }

    const cat = ch.timeControl.ratingCategory;
    const room = launchMatchedPair(
      {
        socketId: ch.fromSocketId,
        playerId: ch.fromPlayerId,
        name: ch.fromUsername,
        username: ch.fromRegisteredUsername,
        elo: ch.fromElo,
      },
      {
        socketId: socket.id,
        playerId: acceptorProfile.playerId,
        name: acceptorProfile.username,
        username: acceptorProfile.username,
        elo: resolveAuthoritativeElo(acceptorProfile.username, cat, 1500),
      },
      ch.timeControl,
      { rated: ch.rated, source: 'challenge' }
    );

    reply(ack, { ok: true, roomId: room.id });
  });

  socket.on('decline_challenge', (payload, ack) => {
    const challengeId = String(payload?.challengeId ?? '');
    const ch = pendingChallenges.get(challengeId);
    if (!ch) return reply(ack, { ok: true });
    clearTimeout(ch.timer);
    pendingChallenges.delete(challengeId);
    io.to(ch.fromSocketId).emit('challenge_declined', {
      challengeId,
      targetUsername: ch.targetUsername,
    });
    emitToUsername(ch.targetUsername, 'challenge_expired', { challengeId });
    reply(ack, { ok: true });
  });

  // -------------------------------------------------------------------------
  // Oda Sistemi (Arkadaşınla Oyna + Canlı Oyun + TV İzleyici)
  // -------------------------------------------------------------------------
  socket.on('create_room', (payload, ack) => {
    const identity = sanitizePlayerIdentity(payload);
    const timeControl = sanitizeTimeControl(payload?.timeControl);
    if (!identity) return reply(ack, { ok: false, error: 'Oyuncu kimliği geçersiz.' });
    if (!timeControl) return reply(ack, { ok: false, error: 'Geçersiz tempo seçimi.' });

    const elo = resolveAuthoritativeElo(identity.username, timeControl.ratingCategory, identity.elo);
    const room = manager.create(
      timeControl,
      { ...identity, elo, socketId: socket.id },
      payload?.color,
      { rated: payload?.rated !== false, source: 'friend' }
    );
    socket.join(room.id);
    scheduleCleanup(room, WAITING_ROOM_TTL_MS);
    log(`Oda oluşturuldu: ${room.id} (${timeControl.label}) — ${identity.name}`);

    reply(ack, { ok: true, roomId: room.id, role: room.creatorColor });
    broadcastState(room);
    broadcastServerStats();
  });

  socket.on('join_room', (payload, ack) => {
    const identity = sanitizePlayerIdentity(payload);
    const room = manager.get(payload?.roomId);
    if (!identity) return reply(ack, { ok: false, error: 'Oyuncu kimliği geçersiz.' });
    if (!room) return reply(ack, { ok: false, error: 'Oda bulunamadı veya süresi doldu.' });

    const elo = resolveAuthoritativeElo(identity.username, room.timeControl.ratingCategory, identity.elo);
    const { role, reconnected, started } = room.join({ ...identity, elo }, socket.id);
    socket.join(room.id);
    if (role === 'spectator') socket.join(specChannel(room.id));

    reply(ack, {
      ok: true,
      role,
      chat: room.chat,
      state: { ...room.snapshot(DISCONNECT_GRACE_MS), yourColor: role === 'spectator' ? null : role },
    });

    if (started) {
      log(`Maç başladı: ${room.id} — ${room.players.w?.name} vs ${room.players.b?.name}`);
      pushSystemMessage(
        room,
        `Maç başladı • ${room.timeControl.label} ${room.timeControl.category} • Beyaz: ${room.players.w?.name}, Siyah: ${room.players.b?.name}`
      );
      broadcastServerStats();
      broadcastTvGames();
    } else if (reconnected && room.status === 'playing') {
      pushSystemMessage(room, `${room.players[role]?.name ?? 'Oyuncu'} maça geri döndü.`);
    } else if (role === 'spectator' && !payload?.silentSpectator) {
      pushSystemMessage(room, `${identity.name} maçı izlemeye katıldı.`);
    }
    broadcastState(room);
  });

  socket.on('make_move', (payload, ack) => {
    const room = manager.get(payload?.roomId);
    if (!room) return reply(ack, { ok: false, error: 'Oda bulunamadı.' });
    const color = room.colorOfSocket(socket.id);
    if (!color) return reply(ack, { ok: false, error: 'İzleyiciler hamle yapamaz.' });

    const result = room.applyMove(color, payload);
    if (!result.ok) {
      reply(ack, { ok: false, error: result.error });
      socket.emit('move_rejected', { roomId: room.id, error: result.error });
      if (result.finished) {
        onGameFinished(room);
      } else {
        emitStateToSocket(room, socket.id);
      }
      return;
    }

    reply(ack, { ok: true, ply: result.move.ply });
    room.lastClockSyncAt = Date.now();
    if (room.status === 'finished') {
      onGameFinished(room);
    } else {
      broadcastState(room);
    }
  });

  const withPlayer = (payload, handler) => {
    const room = manager.get(payload?.roomId);
    if (!room) return;
    const color = room.colorOfSocket(socket.id);
    if (!color) return;
    handler(room, color);
  };

  socket.on('draw_offer', (payload) =>
    withPlayer(payload, (room, color) => {
      const wasOffered = room.drawOffer;
      if (!room.offerDraw(color)) return;
      if (room.status === 'finished') {
        onGameFinished(room);
        return;
      }
      if (!wasOffered) pushSystemMessage(room, `${room.players[color]?.name} beraberlik teklif etti.`);
      broadcastState(room);
    })
  );

  socket.on('draw_accept', (payload) =>
    withPlayer(payload, (room, color) => {
      if (!room.acceptDraw(color)) return;
      onGameFinished(room);
    })
  );

  socket.on('draw_decline', (payload) =>
    withPlayer(payload, (room, color) => {
      if (!room.declineDraw(color)) return;
      pushSystemMessage(room, `${room.players[color]?.name} beraberlik teklifini reddetti.`);
      broadcastState(room);
    })
  );

  socket.on('resign', (payload) =>
    withPlayer(payload, (room, color) => {
      if (!room.resign(color)) return;
      onGameFinished(room);
    })
  );

  socket.on('rematch_offer', (payload) =>
    withPlayer(payload, (room, color) => {
      if (room.tournamentId) return; // Turnuva maçlarında yeni rakip otomatik eşleşir
      const name = room.players[color]?.name;
      const res = room.offerRematch(color);
      if (!res.ok) return;
      if (res.started) {
        pushSystemMessage(room, `Rövanş başladı! Renkler değişti • Beyaz: ${room.players.w?.name}`);
        if (room.cleanupTimer) clearTimeout(room.cleanupTimer);
        broadcastServerStats();
        broadcastTvGames();
      } else {
        pushSystemMessage(room, `${name} rövanş teklif etti.`);
      }
      broadcastState(room);
    })
  );

  socket.on('rematch_accept', (payload) =>
    withPlayer(payload, (room, color) => {
      if (room.tournamentId) return;
      if (!room.acceptRematch(color)) return;
      pushSystemMessage(room, `Rövanş başladı! Renkler değişti • Beyaz: ${room.players.w?.name}`);
      if (room.cleanupTimer) clearTimeout(room.cleanupTimer);
      broadcastState(room);
      broadcastServerStats();
      broadcastTvGames();
    })
  );

  socket.on('cancel_room', (payload) =>
    withPlayer(payload, (room) => {
      if (room.status !== 'waiting') return;
      io.to(room.id).emit('room_closed', { roomId: room.id });
      manager.delete(room.id);
      log(`Oda iptal edildi: ${room.id}`);
      broadcastServerStats();
    })
  );

  socket.on('leave_room', (payload) => {
    const room = manager.get(payload?.roomId);
    if (!room) return;
    socket.leave(room.id);
    socket.leave(specChannel(room.id));

    if (room.spectators.delete(socket.id)) {
      broadcastState(room);
      return;
    }

    const color = room.colorOfSocket(socket.id);
    if (!color) return;
    if (room.status === 'waiting') {
      room.markDisconnected(color);
      scheduleCleanup(room, 60_000);
      broadcastState(room);
      return;
    }
    handlePlayerLeft(room, color, 'maç sayfasından ayrıldı');
  });

  socket.on('send_message', (payload, ack) => {
    const room = manager.get(payload?.roomId);
    if (!room) return reply(ack, { ok: false, error: 'Oda bulunamadı.' });

    const color = room.colorOfSocket(socket.id);
    const spectator = room.spectators.get(socket.id);
    if (!color && !spectator) return reply(ack, { ok: false, error: 'Bu odada değilsiniz.' });

    const raw = typeof payload?.text === 'string' ? payload.text.trim() : '';
    if (!raw) return reply(ack, { ok: false, error: 'Boş mesaj gönderilemez.' });

    const now = Date.now();
    if (now - socket.data.lastChatAt < CHAT_MIN_INTERVAL_MS) {
      return reply(ack, { ok: false, error: 'Çok hızlı mesaj gönderiyorsunuz.' });
    }
    socket.data.lastChatAt = now;

    const { text, filtered } = filterProfanity(raw.slice(0, CHAT_MAX_LENGTH));
    const msg = {
      id: `msg_${now}_${Math.random().toString(36).slice(2, 7)}`,
      roomId: room.id,
      senderId: color ? room.players[color].playerId : `spec_${socket.id}`,
      senderName: color ? room.players[color].name : spectator.name,
      senderRole: color ?? 'spectator',
      text,
      filtered,
      createdAt: now,
    };
    room.addChatMessage(msg);
    io.to(room.id).emit('receive_message', msg);
    reply(ack, { ok: true, filtered });
  });

  socket.on('disconnect', () => {
    matchmaking.removeSocket(socket.id);
    unregisterPresence(socket.id);
    io.emit('presence_changed');

    for (const touchedTournament of tournamentManager.handleDisconnect(socket.id)) {
      broadcastTournamentDetail(touchedTournament);
    }

    for (const [cid, ch] of pendingChallenges.entries()) {
      if (ch.fromSocketId === socket.id) {
        clearTimeout(ch.timer);
        pendingChallenges.delete(cid);
        emitToUsername(ch.targetUsername, 'challenge_expired', { challengeId: cid });
      }
    }

    for (const { room, color } of manager.roomsForSocket(socket.id)) {
      if (color) {
        log(`Bağlantı koptu [${room.id}] ${room.players[color]?.name} (${color})`);
        handlePlayerLeft(room, color, 'bağlantısını kaybetti');
      } else if (room.spectators.delete(socket.id)) {
        broadcastState(room);
      }
    }
    broadcastServerStats();
  });
});

// ---------------------------------------------------------------------------
// Periyodik Kuyruk, Saatlik Otomatik Arena & Turnuva Eşleştirme Döngüsü (2 sn)
// ---------------------------------------------------------------------------
setInterval(() => {
  const matches = matchmaking.sweepAll();
  for (const m of matches) {
    launchMatchedPair(m.a, m.b, m.timeControl, { rated: true, source: 'matchmaking' });
  }

  const now = Date.now();
  const newlyScheduled = tournamentManager.ensureHourlyArenas(now);
  if (newlyScheduled.length > 0) {
    for (const nt of newlyScheduled) {
      log(`Otomatik Saatlik Arena oluşturuldu: ${nt.name} (${nt.status})`);
    }
    broadcastTournamentsList();
  }

  for (const t of tournamentManager.tournaments.values()) {
    const transition = t.checkTransition(now);
    if (transition.justStarted) {
      log(`Arena Turnuvası başladı: ${t.name}`);
      broadcastTournamentDetail(t);
      runTournamentPairings(t);
    } else if (transition.justFinished) {
      log(`Arena Turnuvası sona erdi: ${t.name}`);
      broadcastTournamentDetail(t);
      if (t.teamId) broadcastTeamUpdated(t.teamId);
    } else if (t.status === 'active') {
      runTournamentPairings(t);
    }
  }
}, 2000);

// ---------------------------------------------------------------------------
// Sunucu Taraflı Satranç Saati Döngüsü
// ---------------------------------------------------------------------------
setInterval(() => {
  const now = Date.now();
  for (const room of manager.rooms.values()) {
    if (room.status !== 'playing') continue;

    const turn = room.chess.turn();
    const clocks = room.liveClocks(now);
    if (clocks[turn] <= 0) {
      room.finishByTimeout(turn);
      broadcastState(room);
      onGameFinished(room);
      continue;
    }

    if (now - room.lastClockSyncAt >= CLOCK_SYNC_MS) {
      room.lastClockSyncAt = now;
      io.to(room.id).emit('clock_sync', {
        roomId: room.id,
        clocks,
        turn,
        clockRunning: true,
        serverTime: now,
        players: {
          w: room.players.w
            ? {
                connected: room.players.w.connected,
                disconnectRemainingMs:
                  !room.players.w.connected && room.players.w.disconnectedAt
                    ? Math.max(0, DISCONNECT_GRACE_MS - (now - room.players.w.disconnectedAt))
                    : null,
              }
            : null,
          b: room.players.b
            ? {
                connected: room.players.b.connected,
                disconnectRemainingMs:
                  !room.players.b.connected && room.players.b.disconnectedAt
                    ? Math.max(0, DISCONNECT_GRACE_MS - (now - room.players.b.disconnectedAt))
                    : null,
              }
            : null,
        },
      });
    }
  }
}, CLOCK_TICK_MS);

// ---------------------------------------------------------------------------
// Production: Tek Sunucu Dağıtımı İçin Statik İstemci (client/dist) Servisi
// ---------------------------------------------------------------------------
if (fs.existsSync(path.join(CLIENT_DIST_DIR, 'index.html'))) {
  app.use(express.static(CLIENT_DIST_DIR));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/') || req.path.startsWith('/socket.io')) {
      return next();
    }
    res.sendFile(path.join(CLIENT_DIST_DIR, 'index.html'));
  });
  log(`Statik istemci servisi aktif → ${CLIENT_DIST_DIR}`);
}

server.listen(PORT, () => {
  log(
    `♞ ChessDuoM Faz 6 sunucusu hazır → http://localhost:${PORT}  (Saatlik 3+0 Arena, Topluluklar/Kulüpler, TV, Kalıcı JSON & Production CORS aktif)`
  );
});

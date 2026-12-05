import { randomBytes } from 'node:crypto';
import { Chess } from 'chess.js';

/**
 * ChessDuoM — Oda ve Canlı Oyun Durum Yöneticisi (bellek içi)
 * Tüm satranç kuralları ve satranç saati SUNUCU tarafında yetkili olarak işletilir.
 */

const ROOM_ID_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';
const SQUARE_RE = /^[a-h][1-8]$/;
const PROMOTIONS = new Set(['q', 'r', 'b', 'n']);
const CATEGORIES = new Set(['Bullet', 'Blitz', 'Rapid', 'Klasik']);
const RATING_CATEGORIES = new Set(['bullet', 'blitz', 'rapid']);

export const WAITING_ROOM_TTL_MS = 10 * 60_000;
export const FINISHED_ROOM_TTL_MS = 30 * 60_000;
export const CLOSED_ROOM_TTL_MS = 2 * 60_000;
export const MAX_CHAT_HISTORY = 120;

function generateRoomId(existing) {
  for (;;) {
    const bytes = randomBytes(8);
    let id = '';
    for (const b of bytes) id += ROOM_ID_ALPHABET[b % ROOM_ID_ALPHABET.length];
    if (!existing.has(id)) return id;
  }
}

const otherColor = (c) => (c === 'w' ? 'b' : 'w');
const colorTr = (c) => (c === 'w' ? 'Beyaz' : 'Siyah');

/** İstemciden gelen tempo bilgisini doğrular ve güvenli hale getirir */
export function sanitizeTimeControl(raw) {
  const initialSeconds = Math.round(Number(raw?.initialSeconds));
  const incrementSeconds = Math.round(Number(raw?.incrementSeconds ?? 0));
  if (!Number.isFinite(initialSeconds) || initialSeconds < 15 || initialSeconds > 3 * 3600) {
    return null;
  }
  if (!Number.isFinite(incrementSeconds) || incrementSeconds < 0 || incrementSeconds > 60) {
    return null;
  }

  const minutes = initialSeconds / 60;
  const estimate = initialSeconds + incrementSeconds * 40;
  const derivedCategory =
    estimate < 180 ? 'Bullet' : estimate < 480 ? 'Blitz' : estimate < 1500 ? 'Rapid' : 'Klasik';
  const category = CATEGORIES.has(raw?.category) ? raw.category : derivedCategory;
  const ratingCategory = RATING_CATEGORIES.has(raw?.ratingCategory)
    ? raw.ratingCategory
    : category === 'Bullet'
      ? 'bullet'
      : category === 'Blitz'
        ? 'blitz'
        : 'rapid';

  const label =
    typeof raw?.label === 'string' && raw.label.length <= 12
      ? raw.label
      : `${Number.isInteger(minutes) ? minutes : minutes.toFixed(1)}+${incrementSeconds}`;

  return {
    initialMs: initialSeconds * 1000,
    incrementMs: incrementSeconds * 1000,
    initialSeconds,
    incrementSeconds,
    label,
    category,
    ratingCategory,
  };
}

export function sanitizePlayerIdentity(raw) {
  const playerId = typeof raw?.playerId === 'string' ? raw.playerId.slice(0, 64) : '';
  if (playerId.length < 6) return null;
  const name =
    typeof raw?.name === 'string' && raw.name.trim()
      ? raw.name.trim().slice(0, 24)
      : 'Misafir Oyuncu';
  const username =
    typeof raw?.username === 'string' && raw.username.trim()
      ? raw.username.trim().slice(0, 24)
      : null;
  const eloNum = Math.round(Number(raw?.elo));
  const elo = Number.isFinite(eloNum) && eloNum >= 100 && eloNum <= 4000 ? eloNum : 1500;
  return { playerId, name, username, elo };
}

export class Room {
  constructor(id, timeControl, creator, preferredColor, options = {}) {
    this.id = id;
    this.createdAt = Date.now();
    this.timeControl = timeControl;
    this.rated = options.rated !== false;
    this.source = options.source ?? 'friend'; // friend | matchmaking | challenge | tournament
    this.tournamentId = options.tournamentId ?? null;
    this.tournamentName = options.tournamentName ?? null;
    this.chess = new Chess();
    this.players = { w: null, b: null };
    this.spectators = new Map(); // socketId -> { name }
    this.status = 'waiting'; // waiting | playing | finished
    this.closed = false;
    this.gameNumber = 1;
    this.moves = [];
    this.result = null;
    this.drawOffer = null;
    this.rematchOffer = null;
    this.chat = [];
    this.clocks = { w: timeControl.initialMs, b: timeControl.initialMs };
    this.turnStartedAt = null;
    this.lastClockSyncAt = 0;
    this.lastActivityAt = Date.now();
    this.disconnectTimers = { w: null, b: null };
    this.cleanupTimer = null;

    if (creator) {
      const color =
        preferredColor === 'w' || preferredColor === 'b'
          ? preferredColor
          : Math.random() < 0.5
            ? 'w'
            : 'b';
      this.players[color] = this.#createSlot(creator);
      this.creatorColor = color;
    } else {
      this.creatorColor = null;
    }
  }

  #createSlot(identity, socketId = null) {
    return {
      playerId: identity.playerId,
      name: identity.name,
      username: identity.username ?? null,
      elo: identity.elo,
      socketId: socketId ?? identity.socketId ?? null,
      connected: Boolean(socketId ?? identity.socketId),
      disconnectedAt: null,
    };
  }

  /** Hızlı eşleşme veya meydan okuma kabulüyle iki oyuncuyu doğrudan oturtup maçı başlatır */
  seatBothAndStart(playerA, playerB) {
    const aIsWhite = Math.random() < 0.5;
    const white = aIsWhite ? playerA : playerB;
    const black = aIsWhite ? playerB : playerA;
    this.players.w = this.#createSlot(white);
    this.players.b = this.#createSlot(black);
    this.#startGame();
    return { whiteColor: 'w', blackColor: 'b' };
  }

  touch() {
    this.lastActivityAt = Date.now();
  }

  colorOfPlayerId(playerId) {
    if (this.players.w?.playerId === playerId) return 'w';
    if (this.players.b?.playerId === playerId) return 'b';
    return null;
  }

  colorOfSocket(socketId) {
    if (this.players.w?.socketId === socketId) return 'w';
    if (this.players.b?.socketId === socketId) return 'b';
    return null;
  }

  isFull() {
    return Boolean(this.players.w && this.players.b);
  }

  /** Odaya oyuncu (veya izleyici) olarak katılım. Yeniden bağlanmayı da yönetir. */
  join(identity, socketId) {
    this.touch();
    const existingColor = this.colorOfPlayerId(identity.playerId);
    if (existingColor) {
      const slot = this.players[existingColor];
      const wasDisconnected = !slot.connected;
      slot.socketId = socketId;
      slot.connected = true;
      slot.disconnectedAt = null;
      slot.name = identity.name || slot.name;
      if (identity.username) slot.username = identity.username;
      if (Number.isFinite(identity.elo)) slot.elo = identity.elo;
      this.#clearDisconnectTimer(existingColor);
      return { role: existingColor, reconnected: wasDisconnected, started: false };
    }

    if (!this.closed && this.status === 'waiting') {
      const freeColor = this.players.w ? 'b' : 'w';
      this.players[freeColor] = this.#createSlot(identity, socketId);
      if (this.isFull()) {
        this.#startGame();
        return { role: freeColor, reconnected: false, started: true };
      }
      return { role: freeColor, reconnected: false, started: false };
    }

    this.spectators.set(socketId, { name: identity.name });
    return { role: 'spectator', reconnected: false, started: false };
  }

  #startGame() {
    this.chess = new Chess();
    this.moves = [];
    this.result = null;
    this.drawOffer = null;
    this.rematchOffer = null;
    this.clocks = { w: this.timeControl.initialMs, b: this.timeControl.initialMs };
    this.status = 'playing';
    // Sunucu saati oyun başladığı anda Beyaz için işlemeye başlar
    this.turnStartedAt = Date.now();
    this.lastClockSyncAt = 0;
  }

  /** Sıradaki tarafın canlı kalan süresi dahil güncel saatler */
  liveClocks(now = Date.now()) {
    const clocks = { ...this.clocks };
    if (this.status === 'playing' && this.turnStartedAt !== null) {
      const turn = this.chess.turn();
      clocks[turn] = Math.max(0, clocks[turn] - (now - this.turnStartedAt));
    }
    return clocks;
  }

  /** Sunucu yetkili hamle doğrulaması + saat hesaplaması */
  applyMove(color, payload) {
    if (this.status !== 'playing') return { ok: false, error: 'Oyun aktif değil.' };
    if (this.chess.turn() !== color) return { ok: false, error: 'Hamle sırası sizde değil.' };

    const from = String(payload?.from ?? '');
    const to = String(payload?.to ?? '');
    const promotion = payload?.promotion ? String(payload.promotion) : undefined;
    if (!SQUARE_RE.test(from) || !SQUARE_RE.test(to)) {
      return { ok: false, error: 'Geçersiz kare bilgisi.' };
    }
    if (promotion && !PROMOTIONS.has(promotion)) {
      return { ok: false, error: 'Geçersiz terfi taşı.' };
    }

    const now = Date.now();
    const elapsed = now - (this.turnStartedAt ?? now);
    const remaining = this.clocks[color] - elapsed;
    if (remaining <= 0) {
      this.clocks[color] = 0;
      this.finishByTimeout(color);
      return { ok: false, error: 'Süreniz doldu.', finished: true };
    }

    let move;
    try {
      move = this.chess.move({ from, to, promotion });
    } catch {
      move = null;
    }
    if (!move) return { ok: false, error: 'Kurallara aykırı hamle reddedildi.' };

    this.touch();
    this.clocks[color] = remaining + this.timeControl.incrementMs;
    this.turnStartedAt = now;

    // Rakip hamle yaptığında bekleyen beraberlik teklifini düşür (örtük ret)
    if (this.drawOffer && this.drawOffer !== color) this.drawOffer = null;

    const record = {
      ply: this.moves.length + 1,
      moveNumber: Math.floor(this.moves.length / 2) + 1,
      color,
      san: move.san,
      from: move.from,
      to: move.to,
      fen: this.chess.fen(),
      captured: move.captured,
      promotion: move.promotion,
      flags: move.flags,
      isCheck: this.chess.isCheck(),
      isCheckmate: this.chess.isCheckmate(),
      spentMs: elapsed,
    };
    this.moves.push(record);

    this.#checkGameOver();
    return { ok: true, move: record };
  }

  #checkGameOver() {
    const c = this.chess;
    if (c.isCheckmate()) {
      const winner = otherColor(c.turn());
      this.#finish(winner, 'checkmate', 'Şah Mat', `${colorTr(winner)} şah mat ile kazandı`);
    } else if (c.isStalemate()) {
      this.#finish('draw', 'stalemate', 'Pat', 'Yasal hamle kalmadı — berabere');
    } else if (c.isThreefoldRepetition()) {
      this.#finish('draw', 'repetition', 'Üç Kez Tekrar', 'Aynı konum üç kez tekrarlandı — berabere');
    } else if (c.isInsufficientMaterial()) {
      this.#finish('draw', 'insufficient', 'Yetersiz Materyal', 'Mat için yeterli taş yok — berabere');
    } else if (c.isDraw()) {
      this.#finish('draw', 'fifty', '50 Hamle Kuralı', '50 hamle boyunca taş alınmadı — berabere');
    }
  }

  #hasMatingMaterial(color) {
    let minors = 0;
    for (const row of this.chess.board()) {
      for (const sq of row) {
        if (!sq || sq.color !== color || sq.type === 'k') continue;
        if (sq.type === 'p' || sq.type === 'r' || sq.type === 'q') return true;
        minors++;
      }
    }
    return minors >= 2;
  }

  finishByTimeout(loser) {
    if (this.status !== 'playing') return;
    this.clocks[loser] = 0;
    const winner = otherColor(loser);
    if (!this.#hasMatingMaterial(winner)) {
      this.#finish(
        'draw',
        'timeout_draw',
        'Zaman Bitti',
        `${colorTr(loser)} oyuncunun süresi bitti, ancak rakipte mat materyali yok — berabere`
      );
      return;
    }
    this.#finish(winner, 'timeout', 'Zaman Bitti', `${colorTr(loser)} oyuncunun süresi doldu — ${colorTr(winner)} kazandı`);
  }

  resign(color) {
    if (this.status !== 'playing') return false;
    const winner = otherColor(color);
    this.#finish(winner, 'resign', 'Terk Edildi', `${colorTr(color)} terk etti — ${colorTr(winner)} kazandı`);
    return true;
  }

  forfeitByDisconnect(color) {
    if (this.status !== 'playing') return false;
    const winner = otherColor(color);
    this.#finish(
      winner,
      'abandon',
      'Hükmen Mağlubiyet',
      `${colorTr(color)} oyuncu 30 saniye içinde geri dönmedi — ${colorTr(winner)} hükmen kazandı`
    );
    this.closed = true;
    return true;
  }

  offerDraw(color) {
    if (this.status !== 'playing' || this.drawOffer === color) return false;
    if (this.drawOffer === otherColor(color)) {
      return this.acceptDraw(color);
    }
    this.drawOffer = color;
    return true;
  }

  acceptDraw(color) {
    if (this.status !== 'playing' || this.drawOffer !== otherColor(color)) return false;
    this.#finish('draw', 'agreement', 'Karşılıklı Beraberlik', 'Oyuncular beraberlikte anlaştı');
    return true;
  }

  declineDraw(color) {
    if (this.drawOffer !== otherColor(color)) return false;
    this.drawOffer = null;
    return true;
  }

  offerRematch(color) {
    if (this.status !== 'finished' || this.closed) return { ok: false };
    if (!this.players.w?.connected || !this.players.b?.connected) return { ok: false };
    if (this.rematchOffer === otherColor(color)) {
      this.#startRematch();
      return { ok: true, started: true };
    }
    this.rematchOffer = color;
    return { ok: true, started: false };
  }

  acceptRematch(color) {
    if (this.status !== 'finished' || this.closed) return false;
    if (this.rematchOffer !== otherColor(color)) return false;
    this.#startRematch();
    return true;
  }

  #startRematch() {
    // Rövanşta renkler yer değiştirir
    const prevW = this.players.w;
    this.players.w = this.players.b;
    this.players.b = prevW;
    this.gameNumber += 1;
    this.#startGame();
  }

  #finish(winner, code, reason, detail) {
    if (this.status === 'finished') return;
    // Bitiş anındaki saatleri dondur (süre aşımında kaybedenin saati zaten 0'a çekilmiştir)
    this.clocks = this.liveClocks();
    this.status = 'finished';
    this.turnStartedAt = null;
    this.drawOffer = null;
    this.rematchOffer = null;
    this.result = { winner, code, reason, detail };
    this.touch();

    const resultTag = winner === 'w' ? '1-0' : winner === 'b' ? '0-1' : '1/2-1/2';
    const d = new Date();
    const dateTag = `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`;
    try {
      this.chess.setHeader('Event', `ChessDuoM Online ${this.timeControl.category}`);
      this.chess.setHeader('Site', 'ChessDuoM Arena');
      this.chess.setHeader('Date', dateTag);
      this.chess.setHeader('White', this.players.w?.name ?? '?');
      this.chess.setHeader('Black', this.players.b?.name ?? '?');
      this.chess.setHeader('Result', resultTag);
      this.chess.setHeader('TimeControl', `${this.timeControl.initialSeconds}+${this.timeControl.incrementSeconds}`);
      this.chess.setHeader('Termination', reason);
    } catch {
      // PGN başlıkları kritik değildir
    }
  }

  markDisconnected(color) {
    const slot = this.players[color];
    if (!slot) return;
    slot.connected = false;
    slot.socketId = null;
    slot.disconnectedAt = Date.now();
  }

  setDisconnectTimer(color, timer) {
    this.#clearDisconnectTimer(color);
    this.disconnectTimers[color] = timer;
  }

  #clearDisconnectTimer(color) {
    if (this.disconnectTimers[color]) {
      clearTimeout(this.disconnectTimers[color]);
      this.disconnectTimers[color] = null;
    }
  }

  dispose() {
    this.#clearDisconnectTimer('w');
    this.#clearDisconnectTimer('b');
    if (this.cleanupTimer) clearTimeout(this.cleanupTimer);
  }

  addChatMessage(message) {
    this.chat.push(message);
    if (this.chat.length > MAX_CHAT_HISTORY) {
      this.chat.splice(0, this.chat.length - MAX_CHAT_HISTORY);
    }
    this.touch();
  }

  /** İstemcilere gönderilen güvenli anlık görüntü (playerId gibi yeniden bağlanma anahtarları sızdırılmaz) */
  snapshot(graceMs, now = Date.now()) {
    const playerView = (slot) =>
      slot
        ? {
            name: slot.name,
            username: slot.username ?? null,
            elo: slot.elo,
            connected: slot.connected,
            disconnectRemainingMs:
              !slot.connected && slot.disconnectedAt && this.status === 'playing'
                ? Math.max(0, graceMs - (now - slot.disconnectedAt))
                : null,
          }
        : null;

    return {
      roomId: this.id,
      status: this.status,
      rated: this.rated,
      source: this.source,
      tournamentId: this.tournamentId,
      tournamentName: this.tournamentName,
      closed: this.closed,
      gameNumber: this.gameNumber,
      timeControl: {
        initialSeconds: this.timeControl.initialSeconds,
        incrementSeconds: this.timeControl.incrementSeconds,
        label: this.timeControl.label,
        category: this.timeControl.category,
        ratingCategory: this.timeControl.ratingCategory,
      },
      fen: this.chess.fen(),
      pgn: this.chess.pgn(),
      turn: this.chess.turn(),
      moves: this.moves,
      players: { w: playerView(this.players.w), b: playerView(this.players.b) },
      clocks: this.liveClocks(now),
      clockRunning: this.status === 'playing' && this.turnStartedAt !== null,
      result: this.result,
      drawOffer: this.drawOffer,
      rematchOffer: this.rematchOffer,
      spectatorCount: this.spectators.size,
      serverTime: now,
    };
  }
}

export class RoomManager {
  constructor() {
    this.rooms = new Map();
  }

  create(timeControl, creator, preferredColor, options = {}) {
    const id = generateRoomId(this.rooms);
    const room = new Room(id, timeControl, creator, preferredColor, options);
    this.rooms.set(id, room);
    return room;
  }

  createMatched(timeControl, playerA, playerB, options = {}) {
    const id = generateRoomId(this.rooms);
    const room = new Room(id, timeControl, null, null, { rated: true, ...options });
    room.seatBothAndStart(playerA, playerB);
    this.rooms.set(id, room);
    return room;
  }

  get(roomId) {
    if (typeof roomId !== 'string') return null;
    return this.rooms.get(roomId.trim().toLowerCase()) ?? null;
  }

  delete(roomId) {
    const room = this.rooms.get(roomId);
    if (room) {
      room.dispose();
      this.rooms.delete(roomId);
    }
  }

  /** Belirli bir sokete ait oyuncu veya izleyici kayıtlarını bulur */
  roomsForSocket(socketId) {
    const list = [];
    for (const room of this.rooms.values()) {
      const color = room.colorOfSocket(socketId);
      if (color || room.spectators.has(socketId)) list.push({ room, color });
    }
    return list;
  }

  stats() {
    let activeGames = 0;
    let waitingRooms = 0;
    for (const room of this.rooms.values()) {
      if (room.status === 'playing') activeGames++;
      else if (room.status === 'waiting') waitingRooms++;
    }
    return { activeGames, waitingRooms, totalRooms: this.rooms.size };
  }

  /** ChessDuoM TV için aktif maçları ortalama Elo'ya göre büyükten küçüğe sıralar */
  getActiveTvGames(now = Date.now()) {
    const active = [];
    for (const room of this.rooms.values()) {
      if (room.status !== 'playing' || !room.players.w || !room.players.b) continue;
      const wElo = room.players.w.elo ?? 1500;
      const bElo = room.players.b.elo ?? 1500;
      const avgElo = Math.round((wElo + bElo) / 2);
      active.push({
        roomId: room.id,
        avgElo,
        rated: room.rated,
        source: room.source,
        tournamentId: room.tournamentId,
        tournamentName: room.tournamentName,
        timeControl: {
          initialSeconds: room.timeControl.initialSeconds,
          incrementSeconds: room.timeControl.incrementSeconds,
          label: room.timeControl.label,
          category: room.timeControl.category,
          ratingCategory: room.timeControl.ratingCategory,
        },
        fen: room.chess.fen(),
        movesCount: room.moves.length,
        clocks: room.liveClocks(now),
        turn: room.chess.turn(),
        players: {
          w: { name: room.players.w.name, username: room.players.w.username ?? null, elo: wElo },
          b: { name: room.players.b.name, username: room.players.b.username ?? null, elo: bElo },
        },
        spectatorCount: room.spectators.size,
      });
    }
    return active.sort((a, b) => b.avgElo - a.avgElo || b.movesCount - a.movesCount);
  }
}

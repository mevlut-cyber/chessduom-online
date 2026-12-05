import { randomBytes } from 'node:crypto';
import { sanitizeTimeControl } from './roomManager.js';

/**
 * ChessDuoM — Lichess Tarzı Canlı & Saatlik Otomatik Arena Turnuva Yöneticisi (Faz 6)
 * - Her saat başı (ör. 14:00, 15:00, 16:00...) otomatik "Saatlik 3+0 Blitz Arena" (45 dk) oluşturur.
 * - Her zaman bir adet "Yaklaşan" ve varsa o an "Devam Eden" saatlik Arena sistemde aktiftir.
 * - Kulübe özel (teamId) Arena turnuvalarını destekler (yalnızca kulüp üyeleri katılabilir).
 * - Arena Puanlama Kuralı:
 *   * Galibiyet: +2 puan
 *   * Üst üste 2 galibiyetten sonra Galibiyet Serisi (Ateş İkonu 🔥) aktif olur -> sonraki galibiyetler +4 puan!
 *   * Beraberlik: +1 puan (seri sıfırlanır)
 *   * Mağlubiyet: 0 puan (seri sıfırlanır)
 */

const ID_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';
const HOURLY_DURATION_MINUTES = 45;

function makeId(existing) {
  for (;;) {
    const bytes = randomBytes(6);
    let id = 'trn_';
    for (const b of bytes) id += ID_ALPHABET[b % ID_ALPHABET.length];
    if (!existing.has(id)) return id;
  }
}

function formatHourLabel(ts) {
  const d = new Date(ts);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

function floorToHour(nowMs) {
  const d = new Date(nowMs);
  d.setMinutes(0, 0, 0);
  return d.getTime();
}

export class ArenaTournament {
  constructor({
    id,
    name,
    timeControl,
    durationMinutes,
    createdBy,
    startsAt = Date.now(),
    isHourly = false,
    slotTimestamp = null,
    teamId = null,
    teamName = null,
  }) {
    const now = Date.now();
    this.id = id;
    this.name = name;
    this.timeControl = timeControl;
    this.durationMinutes = durationMinutes;
    this.createdBy = createdBy;
    this.createdAt = now;
    this.startsAt = startsAt;
    this.endsAt = startsAt + durationMinutes * 60_000;
    this.isHourly = Boolean(isHourly);
    this.slotTimestamp = slotTimestamp;
    this.teamId = teamId ?? null;
    this.teamName = teamName ?? null;
    this.status = now < this.startsAt ? 'upcoming' : now >= this.endsAt ? 'finished' : 'active';
    /** @type {Map<string, any>} playerId -> participant */
    this.participants = new Map();
    /** @type {Array<{ roomId: string, whiteName: string, blackName: string, whiteElo: number, blackElo: number, result?: string, finishedAt: number }>} */
    this.recentGames = [];
  }

  remainingMs(now = Date.now()) {
    if (this.status === 'upcoming') return Math.max(0, this.startsAt - now);
    if (this.status === 'active') return Math.max(0, this.endsAt - now);
    return 0;
  }

  startsInMs(now = Date.now()) {
    return this.status === 'upcoming' ? Math.max(0, this.startsAt - now) : 0;
  }

  /**
   * upcoming -> active ve active -> finished geçişlerini kontrol eder.
   */
  checkTransition(now = Date.now()) {
    if (this.status === 'upcoming' && now >= this.startsAt) {
      this.status = now >= this.endsAt ? 'finished' : 'active';
      if (this.status === 'active') {
        for (const p of this.participants.values()) {
          if (p.connected && !p.currentRoomId) {
            p.ready = true;
            p.readyAfter = 0;
          }
        }
        return { changed: true, justStarted: true, justFinished: false };
      }
      return { changed: true, justStarted: false, justFinished: true };
    }

    if (this.status === 'active' && now >= this.endsAt) {
      this.status = 'finished';
      for (const p of this.participants.values()) {
        p.ready = false;
      }
      return { changed: true, justStarted: false, justFinished: true };
    }

    return { changed: false, justStarted: false, justFinished: false };
  }

  checkExpiry(now = Date.now()) {
    return this.checkTransition(now).justFinished;
  }

  joinParticipant({ playerId, username, name, elo, socketId }) {
    if (this.status === 'finished') {
      return { ok: false, error: 'Bu turnuva sona erdi.' };
    }
    const existing = this.participants.get(playerId);
    if (existing) {
      existing.socketId = socketId;
      existing.connected = true;
      existing.name = name || existing.name;
      existing.username = username ?? existing.username;
      existing.elo = elo ?? existing.elo;
      if (!existing.currentRoomId) {
        existing.ready = true;
        existing.readyAfter = 0;
      }
      return { ok: true, participant: existing, rejoined: true };
    }

    const participant = {
      playerId,
      username: username ?? null,
      name,
      elo: Number.isFinite(elo) ? elo : 1500,
      socketId,
      connected: true,
      ready: true, // Katıldığında otomatik "Maça Hazır" (yaklaşan turnuvada başlar başlamaz eşleşir)
      readyAfter: 0,
      currentRoomId: null,
      lastOpponentId: null,
      score: 0,
      streak: 0,
      wins: 0,
      draws: 0,
      losses: 0,
      pointLog: [],
      joinedAt: Date.now(),
    };
    this.participants.set(playerId, participant);
    return { ok: true, participant, rejoined: false };
  }

  leaveParticipant(playerId) {
    const p = this.participants.get(playerId);
    if (!p) return false;
    p.ready = false;
    if (p.wins + p.draws + p.losses === 0 && !p.currentRoomId) {
      this.participants.delete(playerId);
    }
    return true;
  }

  setReady(playerId, ready, socketId) {
    const p = this.participants.get(playerId);
    if (!p || this.status === 'finished') return false;
    if (socketId) {
      p.socketId = socketId;
      p.connected = true;
    }
    if (!p.currentRoomId) {
      p.ready = Boolean(ready);
      if (ready) p.readyAfter = 0;
    }
    return true;
  }

  markSocketDisconnected(socketId) {
    let changed = false;
    for (const p of this.participants.values()) {
      if (p.socketId === socketId) {
        p.connected = false;
        p.ready = false;
        changed = true;
      }
    }
    return changed;
  }

  markSocketConnected(playerId, socketId) {
    const p = this.participants.get(playerId);
    if (!p) return false;
    p.socketId = socketId;
    p.connected = true;
    return true;
  }

  /** "Maça Hazır" bekleyen oyuncuları eşleştirir (sadece turnuva aktifken) */
  popReadyPairs(now = Date.now()) {
    if (this.status !== 'active') return [];
    const pool = Array.from(this.participants.values())
      .filter(
        (p) =>
          p.connected &&
          p.ready &&
          !p.currentRoomId &&
          p.socketId &&
          (!p.readyAfter || now >= p.readyAfter)
      )
      .sort((a, b) => b.score - a.score || b.elo - a.elo);

    const pairs = [];
    const used = new Set();

    for (let i = 0; i < pool.length; i++) {
      const a = pool[i];
      if (used.has(a.playerId)) continue;

      let pickIdx = -1;
      for (let j = i + 1; j < pool.length; j++) {
        const b = pool[j];
        if (used.has(b.playerId)) continue;
        if (a.lastOpponentId !== b.playerId || pool.length <= 2) {
          pickIdx = j;
          break;
        }
        if (pickIdx === -1) pickIdx = j;
      }

      if (pickIdx !== -1) {
        const b = pool[pickIdx];
        used.add(a.playerId);
        used.add(b.playerId);
        pairs.push([a, b]);
      }
    }

    return pairs;
  }

  markPaired(playerAId, playerBId, roomId) {
    const a = this.participants.get(playerAId);
    const b = this.participants.get(playerBId);
    if (a) {
      a.currentRoomId = roomId;
      a.ready = false;
      a.lastOpponentId = playerBId;
    }
    if (b) {
      b.currentRoomId = roomId;
      b.ready = false;
      b.lastOpponentId = playerAId;
    }
  }

  recordMatchOutcome({
    roomId,
    whitePlayerId,
    blackPlayerId,
    winner,
    whiteName,
    blackName,
    whiteElo,
    blackElo,
  }) {
    const pW = this.participants.get(whitePlayerId);
    const pB = this.participants.get(blackPlayerId);

    const applyFor = (participant, outcome) => {
      if (!participant) return { pointsEarned: 0, onFire: false };
      let earned = 0;
      if (outcome === 'win') {
        const hadFireStreak = participant.streak >= 2;
        earned = hadFireStreak ? 4 : 2;
        participant.streak += 1;
        participant.wins += 1;
      } else if (outcome === 'draw') {
        earned = 1;
        participant.streak = 0;
        participant.draws += 1;
      } else {
        earned = 0;
        participant.streak = 0;
        participant.losses += 1;
      }

      participant.score += earned;
      participant.pointLog = [...participant.pointLog, earned].slice(-12);
      participant.currentRoomId = null;
      // Oyuncunun maç sonu ve güncel turnuva tablosunu görmesi için 4.5 sn nefes payı bırak
      participant.ready = this.status === 'active' && participant.connected;
      participant.readyAfter = Date.now() + 4500;
      return { pointsEarned: earned, onFire: participant.streak >= 2 };
    };

    const wOutcome = winner === 'w' ? 'win' : winner === 'draw' ? 'draw' : 'loss';
    const bOutcome = winner === 'b' ? 'win' : winner === 'draw' ? 'draw' : 'loss';
    const wScore = applyFor(pW, wOutcome);
    const bScore = applyFor(pB, bOutcome);

    const resultTag = winner === 'w' ? '1-0' : winner === 'b' ? '0-1' : '½-½';
    this.recentGames.unshift({
      roomId,
      whiteName,
      blackName,
      whiteElo,
      blackElo,
      result: resultTag,
      finishedAt: Date.now(),
    });
    if (this.recentGames.length > 20) this.recentGames.length = 20;

    return { w: wScore, b: bScore };
  }

  getStandings() {
    return Array.from(this.participants.values())
      .map((p) => ({
        playerId: p.playerId,
        username: p.username,
        name: p.name,
        elo: p.elo,
        score: p.score,
        streak: p.streak,
        onFire: p.streak >= 2,
        wins: p.wins,
        draws: p.draws,
        losses: p.losses,
        pointLog: p.pointLog,
        connected: p.connected,
        ready: p.ready,
        inGame: Boolean(p.currentRoomId),
        currentRoomId: p.currentRoomId,
      }))
      .sort(
        (a, b) =>
          b.score - a.score ||
          b.wins - a.wins ||
          b.elo - a.elo ||
          a.name.localeCompare(b.name, 'tr-TR')
      );
  }

  summary(now = Date.now()) {
    const standings = this.getStandings();
    const leader = standings[0] ?? null;
    return {
      id: this.id,
      name: this.name,
      status: this.status,
      isHourly: this.isHourly,
      teamId: this.teamId,
      teamName: this.teamName,
      timeControl: {
        initialSeconds: this.timeControl.initialSeconds,
        incrementSeconds: this.timeControl.incrementSeconds,
        label: this.timeControl.label,
        category: this.timeControl.category,
        ratingCategory: this.timeControl.ratingCategory,
      },
      durationMinutes: this.durationMinutes,
      createdBy: this.createdBy,
      startsAt: this.startsAt,
      endsAt: this.endsAt,
      remainingMs: this.remainingMs(now),
      startsInMs: this.startsInMs(now),
      playerCount: this.participants.size,
      readyCount: standings.filter((p) => p.ready && p.connected && !p.inGame).length,
      activeGameCount: Math.floor(standings.filter((p) => p.inGame).length / 2),
      leader: leader ? { name: leader.name, score: leader.score, onFire: leader.onFire } : null,
    };
  }

  detail(now = Date.now()) {
    return {
      ...this.summary(now),
      standings: this.getStandings(),
      recentGames: this.recentGames,
      serverTime: now,
    };
  }
}

export class TournamentManager {
  constructor() {
    /** @type {Map<string, ArenaTournament>} */
    this.tournaments = new Map();
    this.hourlyTimeControl = sanitizeTimeControl({
      initialSeconds: 180,
      incrementSeconds: 0,
      label: '3+0',
      category: 'Blitz',
      ratingCategory: 'blitz',
    });
    this.#seedDefaultTournaments();
    this.ensureHourlyArenas(Date.now());
  }

  #seedDefaultTournaments() {
    const tc32 = sanitizeTimeControl({
      initialSeconds: 180,
      incrementSeconds: 2,
      label: '3+2',
      category: 'Blitz',
      ratingCategory: 'blitz',
    });

    const t1 = new ArenaTournament({
      id: 'chessduom-blitz-arena',
      name: 'ChessDuoM Yıldırım Arenası',
      timeControl: tc32,
      durationMinutes: 60,
      createdBy: 'ChessDuoM',
    });
    this.tournaments.set(t1.id, t1);
  }

  /**
   * Her saat başı (ör. 14:00, 15:00, 16:00...) otomatik olarak 45 dakikalık
   * "Saatlik 3+0 Blitz Arena" oluşturur.
   * Sistemde daima 1 adet "Yaklaşan" ve (saatin ilk 45 dk içindeysek) 1 adet "Devam Eden" saatlik Arena bulunur.
   */
  ensureHourlyArenas(now = Date.now()) {
    const created = [];
    const currentHourStart = floorToHour(now);
    const currentHourEnd = currentHourStart + HOURLY_DURATION_MINUTES * 60_000;
    const nextHourStart = currentHourStart + 60 * 60_000;

    // 1) Şu anki saat dilimi hala 45 dk içindeyse aktif saatlik Arena mevcut olsun
    if (now < currentHourEnd) {
      const currentId = `hourly_${currentHourStart}`;
      if (!this.tournaments.has(currentId)) {
        const trn = new ArenaTournament({
          id: currentId,
          name: `Saatlik 3+0 Blitz Arena (${formatHourLabel(currentHourStart)})`,
          timeControl: this.hourlyTimeControl,
          durationMinutes: HOURLY_DURATION_MINUTES,
          createdBy: 'ChessDuoM Otomatik',
          startsAt: currentHourStart,
          isHourly: true,
          slotTimestamp: currentHourStart,
        });
        this.tournaments.set(trn.id, trn);
        created.push(trn);
      }
    }

    // 2) Bir sonraki saat başı için "Yaklaşan" saatlik Arena her zaman hazır bulunsun
    const nextId = `hourly_${nextHourStart}`;
    if (!this.tournaments.has(nextId)) {
      const trn = new ArenaTournament({
        id: nextId,
        name: `Saatlik 3+0 Blitz Arena (${formatHourLabel(nextHourStart)})`,
        timeControl: this.hourlyTimeControl,
        durationMinutes: HOURLY_DURATION_MINUTES,
        createdBy: 'ChessDuoM Otomatik',
        startsAt: nextHourStart,
        isHourly: true,
        slotTimestamp: nextHourStart,
      });
      this.tournaments.set(trn.id, trn);
      created.push(trn);
    }

    // 3) 2 saatten daha eski, bitmiş ve boş saatlik turnuvaları temizle
    const pruneBefore = now - 2 * 60 * 60_000;
    for (const [id, trn] of this.tournaments.entries()) {
      if (trn.isHourly && trn.status === 'finished' && trn.endsAt < pruneBefore && trn.participants.size === 0) {
        this.tournaments.delete(id);
      }
    }

    return created;
  }

  create({
    name,
    timeControlRaw,
    durationMinutes,
    createdBy,
    startsAt = Date.now(),
    teamId = null,
    teamName = null,
  }) {
    const cleanName = String(name ?? '').trim().slice(0, 56);
    if (cleanName.length < 3) {
      return { ok: false, error: 'Turnuva adı en az 3 karakter olmalıdır.' };
    }
    const timeControl = sanitizeTimeControl(timeControlRaw);
    if (!timeControl) {
      return { ok: false, error: 'Geçersiz tempo seçimi.' };
    }
    const rawDur = Number(durationMinutes);
    const dur = rawDur === 60 ? 60 : rawDur === 45 ? 45 : 30;
    const id = makeId(this.tournaments);
    const tournament = new ArenaTournament({
      id,
      name: cleanName,
      timeControl,
      durationMinutes: dur,
      createdBy: String(createdBy ?? 'Oyuncu').trim().slice(0, 24) || 'Oyuncu',
      startsAt: Number.isFinite(startsAt) ? startsAt : Date.now(),
      teamId,
      teamName,
    });
    this.tournaments.set(id, tournament);
    return { ok: true, tournament };
  }

  get(id) {
    if (typeof id !== 'string') return null;
    return this.tournaments.get(id.trim()) ?? null;
  }

  delete(id) {
    if (typeof id !== 'string') return false;
    return this.tournaments.delete(id.trim());
  }

  listSummaries(now = Date.now()) {
    const statusWeight = { active: 0, upcoming: 1, finished: 2 };
    return Array.from(this.tournaments.values())
      .map((t) => t.summary(now))
      .sort((a, b) => {
        const sw = (statusWeight[a.status] ?? 3) - (statusWeight[b.status] ?? 3);
        if (sw !== 0) return sw;
        if (a.isHourly !== b.isHourly) return a.isHourly ? -1 : 1;
        if (a.status === 'upcoming') return a.startsAt - b.startsAt;
        return b.playerCount - a.playerCount || b.remainingMs - a.remainingMs;
      });
  }

  handleDisconnect(socketId) {
    const touched = [];
    for (const t of this.tournaments.values()) {
      if (t.markSocketDisconnected(socketId)) {
        touched.push(t);
      }
    }
    return touched;
  }
}

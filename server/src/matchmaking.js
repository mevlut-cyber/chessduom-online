/**
 * ChessDuoM — Gerçek Zamanlı Hızlı Eşleşme (Matchmaking) Kuyruğu
 * Aynı tempoda bekleyen iki oyuncuyu Elo farkı ±200 öncelikli olarak eşleştirir;
 * bekleme süresi uzadıkça toleransı kademeli genişletir.
 */

const INITIAL_ELO_WINDOW = 200;
const WIDEN_AFTER_MS = 6_000;
const WIDEN_STEP_MS = 4_000;
const WIDEN_STEP_ELO = 150;

export class MatchmakingQueue {
  constructor() {
    /** @type {Map<string, Array<{ socketId: string, playerId: string, name: string, username: string | null, elo: number, timeControl: any, joinedAt: number }>>} */
    this.queues = new Map();
    /** @type {Map<string, string>} socketId -> tcKey */
    this.socketToQueue = new Map();
  }

  enqueue(entry) {
    // Oyuncu zaten başka bir kuyruktaysa önce çıkar
    this.removeSocket(entry.socketId);

    const tcKey = `${entry.timeControl.initialSeconds}+${entry.timeControl.incrementSeconds}`;
    let bucket = this.queues.get(tcKey);
    if (!bucket) {
      bucket = [];
      this.queues.set(tcKey, bucket);
    }

    // Aynı playerId ile çakışan eski giriş varsa temizle
    for (let i = bucket.length - 1; i >= 0; i--) {
      if (bucket[i].playerId === entry.playerId) {
        this.socketToQueue.delete(bucket[i].socketId);
        bucket.splice(i, 1);
      }
    }

    bucket.push({ ...entry, tcKey, joinedAt: Date.now() });
    this.socketToQueue.set(entry.socketId, tcKey);
    return this.findMatchInBucket(tcKey);
  }

  removeSocket(socketId) {
    const tcKey = this.socketToQueue.get(socketId);
    if (!tcKey) return false;
    this.socketToQueue.delete(socketId);
    const bucket = this.queues.get(tcKey);
    if (!bucket) return false;
    const idx = bucket.findIndex((e) => e.socketId === socketId);
    if (idx !== -1) bucket.splice(idx, 1);
    if (bucket.length === 0) this.queues.delete(tcKey);
    return idx !== -1;
  }

  /** Verilen oyuncu için anlık izinli Elo farkı penceresini hesaplar */
  #allowedDelta(entry, now) {
    const waited = now - entry.joinedAt;
    if (waited < WIDEN_AFTER_MS) return INITIAL_ELO_WINDOW;
    const steps = 1 + Math.floor((waited - WIDEN_AFTER_MS) / WIDEN_STEP_MS);
    return INITIAL_ELO_WINDOW + steps * WIDEN_STEP_ELO;
  }

  /** Tek bir tempo kovasında en iyi Elo eşleşmesini arar */
  findMatchInBucket(tcKey, now = Date.now()) {
    const bucket = this.queues.get(tcKey);
    if (!bucket || bucket.length < 2) return null;

    let bestPair = null;
    let bestDiff = Infinity;

    for (let i = 0; i < bucket.length; i++) {
      for (let j = i + 1; j < bucket.length; j++) {
        const a = bucket[i];
        const b = bucket[j];
        if (a.socketId === b.socketId || a.playerId === b.playerId) continue;

        const diff = Math.abs(a.elo - b.elo);
        const maxAllowed = Math.max(this.#allowedDelta(a, now), this.#allowedDelta(b, now));
        if (diff <= maxAllowed && diff < bestDiff) {
          bestDiff = diff;
          bestPair = [i, j];
        }
      }
    }

    if (!bestPair) return null;
    const [i, j] = bestPair;
    const [playerB] = bucket.splice(j, 1);
    const [playerA] = bucket.splice(i, 1);
    this.socketToQueue.delete(playerA.socketId);
    this.socketToQueue.delete(playerB.socketId);
    if (bucket.length === 0) this.queues.delete(tcKey);

    return { a: playerA, b: playerB, timeControl: playerA.timeControl };
  }

  /** Tüm kuyruklarda süresi genişleyen eşleşmeleri periyodik olarak tarar */
  sweepAll(now = Date.now()) {
    const matches = [];
    for (const tcKey of Array.from(this.queues.keys())) {
      let pair = this.findMatchInBucket(tcKey, now);
      while (pair) {
        matches.push(pair);
        pair = this.findMatchInBucket(tcKey, now);
      }
    }
    return matches;
  }

  totalWaiting() {
    return this.socketToQueue.size;
  }
}

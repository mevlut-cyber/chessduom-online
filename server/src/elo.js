/**
 * ChessDuoM — Standart Elo Puanlama Algoritması (K = 32)
 * Dereceli (rated) online maçlar bittiğinde iki oyuncunun da yeni Elo puanını hesaplar.
 */

export const ELO_K_FACTOR = 32;
export const ELO_FLOOR = 400;

/**
 * @param {number} whiteElo
 * @param {number} blackElo
 * @param {'w' | 'b' | 'draw'} winner
 * @param {number} [kFactor=32]
 */
export function calculateEloChanges(whiteElo, blackElo, winner, kFactor = ELO_K_FACTOR) {
  const rW = Number.isFinite(whiteElo) ? whiteElo : 1500;
  const rB = Number.isFinite(blackElo) ? blackElo : 1500;

  const expectedW = 1 / (1 + Math.pow(10, (rB - rW) / 400));
  const expectedB = 1 - expectedW;

  const scoreW = winner === 'w' ? 1 : winner === 'draw' ? 0.5 : 0;
  const scoreB = 1 - scoreW;

  const rawDeltaW = Math.round(kFactor * (scoreW - expectedW));
  const rawDeltaB = Math.round(kFactor * (scoreB - expectedB));

  const nextW = Math.max(ELO_FLOOR, rW + rawDeltaW);
  const nextB = Math.max(ELO_FLOOR, rB + rawDeltaB);

  return {
    w: { before: rW, after: nextW, delta: nextW - rW },
    b: { before: rB, after: nextB, delta: nextB - rB },
  };
}

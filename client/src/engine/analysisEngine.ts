import { Chess, type Move } from 'chess.js';
import type { PieceType, PromotionPiece } from '../types/chess';

/**
 * ChessDuoM — Hızlı Analiz Motoru (Minimax + Alpha-Beta + Piece-Square Tables + Durgunluk Araması)
 * Her konum için Beyaz bakış açısından santipiyon skoru (+1.4, -0.8), zorunlu mat (#3),
 * en iyi hamle (yeşil ok için) ve hamle kalite sınıflandırması (??, ?, !) üretir.
 */

export type MoveAnnotation = '!' | '?' | '??' | null;

export interface EngineMoveHint {
  from: string;
  to: string;
  promotion?: PromotionPiece;
  san: string;
}

export interface PositionEvaluation {
  /** Beyaz bakış açısından santipiyon puanı (+140 = +1.4 Beyaz üstün, -80 = -0.8 Siyah üstün) */
  scoreCpWhite: number;
  /** Pozitif: Beyaz X hamlede mat eder (#3). Negatif: Siyah |X| hamlede mat eder (-#2). */
  mateIn: number | null;
  /** Sıradaki taraf için önerilen en iyi hamle */
  bestMove: EngineMoveHint | null;
  /** En iyi hamle ile ikinci en iyi hamle arasındaki puan farkı (kritik hamle / '!' tespiti için) */
  secondBestGapCp: number;
  depth: number;
  nodes: number;
}

const MATE_SCORE = 100_000;
const INF = 1_000_000;

const MATERIAL: Record<PieceType, number> = {
  p: 100,
  n: 320,
  b: 335,
  r: 500,
  q: 920,
  k: 20_000,
};

const PAWN_PST: number[][] = [
  [0, 0, 0, 0, 0, 0, 0, 0],
  [52, 52, 52, 52, 52, 52, 52, 52],
  [12, 12, 22, 34, 34, 22, 12, 12],
  [6, 6, 12, 28, 28, 12, 6, 6],
  [0, 0, 6, 25, 25, 6, 0, 0],
  [5, -4, -8, 2, 2, -8, -4, 5],
  [5, 10, 10, -22, -22, 10, 10, 5],
  [0, 0, 0, 0, 0, 0, 0, 0],
];

const KNIGHT_PST: number[][] = [
  [-50, -40, -30, -30, -30, -30, -40, -50],
  [-40, -20, 0, 2, 2, 0, -20, -40],
  [-30, 4, 14, 18, 18, 14, 4, -30],
  [-30, 6, 18, 24, 24, 18, 6, -30],
  [-30, 4, 18, 24, 24, 18, 4, -30],
  [-30, 6, 12, 18, 18, 12, 6, -30],
  [-40, -20, 0, 6, 6, 0, -20, -40],
  [-50, -40, -30, -30, -30, -30, -40, -50],
];

const BISHOP_PST: number[][] = [
  [-20, -10, -10, -10, -10, -10, -10, -20],
  [-10, 0, 0, 0, 0, 0, 0, -10],
  [-10, 2, 8, 12, 12, 8, 2, -10],
  [-10, 6, 8, 14, 14, 8, 6, -10],
  [-10, 2, 12, 14, 14, 12, 2, -10],
  [-10, 10, 10, 12, 12, 10, 10, -10],
  [-10, 6, 0, 0, 0, 0, 6, -10],
  [-20, -10, -10, -10, -10, -10, -10, -20],
];

const ROOK_PST: number[][] = [
  [0, 0, 2, 4, 4, 2, 0, 0],
  [8, 12, 12, 12, 12, 12, 12, 8],
  [-4, 0, 0, 0, 0, 0, 0, -4],
  [-4, 0, 0, 0, 0, 0, 0, -4],
  [-4, 0, 0, 0, 0, 0, 0, -4],
  [-4, 0, 0, 0, 0, 0, 0, -4],
  [-4, 0, 0, 0, 0, 0, 0, -4],
  [0, 0, 2, 8, 8, 2, 0, 0],
];

const QUEEN_PST: number[][] = [
  [-20, -10, -10, -5, -5, -10, -10, -20],
  [-10, 0, 0, 0, 0, 0, 0, -10],
  [-10, 0, 6, 6, 6, 6, 0, -10],
  [-5, 0, 6, 8, 8, 6, 0, -5],
  [0, 0, 6, 8, 8, 6, 0, -5],
  [-10, 5, 6, 6, 6, 6, 0, -10],
  [-10, 0, 5, 0, 0, 0, 0, -10],
  [-20, -10, -10, -5, -5, -10, -10, -20],
];

const KING_MG_PST: number[][] = [
  [-30, -40, -40, -50, -50, -40, -40, -30],
  [-30, -40, -40, -50, -50, -40, -40, -30],
  [-30, -40, -40, -50, -50, -40, -40, -30],
  [-30, -40, -40, -50, -50, -40, -40, -30],
  [-20, -30, -30, -40, -40, -30, -30, -20],
  [-10, -20, -20, -20, -20, -20, -20, -10],
  [20, 20, 0, 0, 0, 0, 20, 20],
  [20, 32, 12, 0, 0, 12, 32, 20],
];

const KING_EG_PST: number[][] = [
  [-50, -40, -30, -20, -20, -30, -40, -50],
  [-30, -20, -10, 0, 0, -10, -20, -30],
  [-30, -10, 20, 30, 30, 20, -10, -30],
  [-30, -10, 30, 42, 42, 30, -10, -30],
  [-30, -10, 30, 42, 42, 30, -10, -30],
  [-30, -10, 20, 30, 30, 20, -10, -30],
  [-30, -30, 0, 0, 0, 0, -30, -30],
  [-50, -30, -30, -30, -30, -30, -30, -50],
];

function pstValue(type: PieceType, rank: number, file: number, isWhite: boolean, isEndgame: boolean): number {
  const r = isWhite ? rank : 7 - rank;
  switch (type) {
    case 'p': return PAWN_PST[r][file];
    case 'n': return KNIGHT_PST[r][file];
    case 'b': return BISHOP_PST[r][file];
    case 'r': return ROOK_PST[r][file];
    case 'q': return QUEEN_PST[r][file];
    case 'k': return isEndgame ? KING_EG_PST[r][file] : KING_MG_PST[r][file];
  }
}

function staticEval(chess: Chess): number {
  const board = chess.board();
  let wMat = 0;
  let bMat = 0;
  let wBishops = 0;
  let bBishops = 0;

  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const sq = board[r][c];
      if (!sq || sq.type === 'k') continue;
      const v = MATERIAL[sq.type];
      if (sq.color === 'w') {
        wMat += v;
        if (sq.type === 'b') wBishops++;
      } else {
        bMat += v;
        if (sq.type === 'b') bBishops++;
      }
    }
  }

  const isEndgame = wMat + bMat <= 2600;
  let wScore = wMat + (wBishops >= 2 ? 30 : 0);
  let bScore = bMat + (bBishops >= 2 ? 30 : 0);

  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const sq = board[r][c];
      if (!sq) continue;
      const bonus = pstValue(sq.type, r, c, sq.color === 'w', isEndgame);
      if (sq.color === 'w') wScore += bonus;
      else bScore += bonus;
    }
  }

  const perspective = chess.turn() === 'w' ? 1 : -1;
  return (wScore - bScore) * perspective;
}

function movePriority(m: Move): number {
  let s = 0;
  if (m.captured) {
    s += 10_000 + (MATERIAL[m.captured as PieceType] ?? 100) * 10 - (MATERIAL[m.piece as PieceType] ?? 100);
  }
  if (m.promotion) s += 9_000 + (MATERIAL[m.promotion as PieceType] ?? 900);
  if (m.san.includes('+')) s += 450;
  if (m.san === 'O-O' || m.san === 'O-O-O') s += 160;
  return s;
}

function sortMoves(moves: Move[]): Move[] {
  return moves.sort((a, b) => movePriority(b) - movePriority(a));
}

interface SearchCtx {
  nodes: number;
  deadline: number;
  aborted: boolean;
}

function quiescence(chess: Chess, alpha: number, beta: number, qDepth: number, ctx: SearchCtx): number {
  ctx.nodes++;
  if ((ctx.nodes & 1023) === 0 && Date.now() >= ctx.deadline) {
    ctx.aborted = true;
    return 0;
  }

  const standPat = staticEval(chess);
  if (standPat >= beta) return beta;
  if (standPat > alpha) alpha = standPat;
  if (qDepth <= 0) return alpha;

  const caps = (chess.moves({ verbose: true }) as Move[]).filter((m) => Boolean(m.captured || m.promotion));
  if (caps.length === 0) return alpha;
  sortMoves(caps);

  for (const m of caps) {
    chess.move(m);
    const sc = -quiescence(chess, -beta, -alpha, qDepth - 1, ctx);
    chess.undo();
    if (ctx.aborted) return 0;
    if (sc >= beta) return beta;
    if (sc > alpha) alpha = sc;
  }
  return alpha;
}

function negamax(
  chess: Chess,
  depth: number,
  alpha: number,
  beta: number,
  ply: number,
  ctx: SearchCtx
): number {
  ctx.nodes++;
  if ((ctx.nodes & 255) === 0 && Date.now() >= ctx.deadline) {
    ctx.aborted = true;
    return 0;
  }

  if (chess.isDraw()) return 0;
  const moves = chess.moves({ verbose: true }) as Move[];
  if (moves.length === 0) {
    return chess.isCheck() ? -(MATE_SCORE - ply) : 0;
  }

  if (depth <= 0) {
    return quiescence(chess, alpha, beta, 1, ctx);
  }

  sortMoves(moves);
  let best = -INF;
  for (const m of moves) {
    chess.move(m);
    const sc = -negamax(chess, depth - 1, -beta, -alpha, ply + 1, ctx);
    chess.undo();
    if (ctx.aborted) return 0;
    if (sc > best) best = sc;
    if (sc > alpha) alpha = sc;
    if (alpha >= beta) break;
  }
  return best;
}

/** Skorun zorunlu mat olup olmadığını ve kaç hamlede mat edildiğini çözer */
function decodeMateFromScore(scoreForTurn: number, turn: 'w' | 'b'): { scoreCpWhite: number; mateIn: number | null } {
  const sign = turn === 'w' ? 1 : -1;
  const whiteRaw = scoreForTurn * sign;
  if (Math.abs(scoreForTurn) >= MATE_SCORE - 500) {
    const pliesToMate = Math.max(1, MATE_SCORE - Math.abs(scoreForTurn));
    const fullMoves = Math.max(1, Math.ceil(pliesToMate / 2));
    const whiteWinning = whiteRaw > 0;
    return {
      scoreCpWhite: whiteWinning ? 10_000 : -10_000,
      mateIn: whiteWinning ? fullMoves : -fullMoves,
    };
  }
  return {
    scoreCpWhite: Math.max(-9900, Math.min(9900, whiteRaw)),
    mateIn: null,
  };
}

/** Verilen FEN pozisyonunu hızlıca değerlendirir */
export function evaluateFen(fen: string, maxDepth = 3, timeLimitMs = 450): PositionEvaluation {
  const chess = new Chess(fen);
  const turn = chess.turn();

  if (chess.isCheckmate()) {
    const whiteWon = turn === 'b';
    return {
      scoreCpWhite: whiteWon ? 10_000 : -10_000,
      mateIn: whiteWon ? 0 : -0,
      bestMove: null,
      secondBestGapCp: 0,
      depth: 0,
      nodes: 1,
    };
  }
  if (chess.isDraw()) {
    return { scoreCpWhite: 0, mateIn: null, bestMove: null, secondBestGapCp: 0, depth: 0, nodes: 1 };
  }

  const legalMoves = sortMoves(chess.moves({ verbose: true }) as Move[]);
  if (legalMoves.length === 0) {
    return { scoreCpWhite: 0, mateIn: null, bestMove: null, secondBestGapCp: 0, depth: 0, nodes: 1 };
  }

  const ctx: SearchCtx = { nodes: 0, deadline: Date.now() + timeLimitMs, aborted: false };
  let ordered = [...legalMoves];
  let bestMove: Move = ordered[0];
  let bestScore = staticEval(chess);
  let secondGap = 0;
  let completedDepth = 0;

  for (let d = 1; d <= maxDepth; d++) {
    const scored: Array<{ move: Move; score: number }> = [];
    let top1 = -INF;
    let top2 = -INF;

    for (const m of ordered) {
      chess.move(m);
      let sc: number;
      if (chess.isCheckmate()) {
        sc = MATE_SCORE - 1;
      } else if (chess.isDraw()) {
        sc = 0;
      } else {
        // İlk iki en iyi hamle dışındakilerde Alpha-Beta budamasını sıkılaştır (hız x8)
        const searchAlpha = scored.length >= 2 ? top2 - 1 : -INF;
        sc = -negamax(chess, d - 1, -INF, -searchAlpha, 1, ctx);
      }
      chess.undo();
      if (ctx.aborted) break;
      scored.push({ move: m, score: sc });
      if (sc > top1) {
        top2 = top1;
        top1 = sc;
      } else if (sc > top2) {
        top2 = sc;
      }
    }

    if (ctx.aborted) {
      if (completedDepth === 0 && scored.length > 0) {
        scored.sort((a, b) => b.score - a.score);
        bestMove = scored[0].move;
        bestScore = scored[0].score;
        secondGap = scored.length > 1 ? scored[0].score - scored[1].score : 0;
        completedDepth = 1;
      }
      break;
    }

    scored.sort((a, b) => b.score - a.score);
    ordered = scored.map((s) => s.move);
    bestMove = scored[0].move;
    bestScore = scored[0].score;
    secondGap = scored.length > 1 ? scored[0].score - scored[1].score : 0;
    completedDepth = d;

    if (bestScore >= MATE_SCORE - 10) break;
  }

  const { scoreCpWhite, mateIn } = decodeMateFromScore(bestScore, turn);
  return {
    scoreCpWhite,
    mateIn,
    bestMove: {
      from: bestMove.from,
      to: bestMove.to,
      promotion: bestMove.promotion as PromotionPiece | undefined,
      san: bestMove.san,
    },
    secondBestGapCp: secondGap,
    depth: completedDepth,
    nodes: ctx.nodes,
  };
}

/** Oynanan hamleyi önceki ve sonraki değerlendirmeye göre ??, ?, ! olarak sınıflandırır */
export function classifyMove(params: {
  moverColor: 'w' | 'b';
  playedUci: string;
  evalBefore: PositionEvaluation;
  evalAfter: PositionEvaluation;
}): MoveAnnotation {
  const { moverColor, playedUci, evalBefore, evalAfter } = params;
  const sign = moverColor === 'w' ? 1 : -1;

  // Skorları gerçekçi aralıkta kıstır (mat puanı farkını yakalamak için ±2000 aralığı)
  const cap = (v: number) => Math.max(-2000, Math.min(2000, v));
  const beforeForMover = cap(evalBefore.scoreCpWhite * sign);
  const afterForMover = cap(evalAfter.scoreCpWhite * sign);
  const cpLoss = beforeForMover - afterForMover;

  // Zorunlu mat kaçırma veya mata düşme → kesin büyük hata (??)
  const hadMate = evalBefore.mateIn !== null && evalBefore.mateIn * sign > 0;
  const stillHasMate = evalAfter.mateIn !== null && evalAfter.mateIn * sign > 0;
  const fellIntoMate = evalAfter.mateIn !== null && evalAfter.mateIn * sign < 0;
  const wasAlreadyMated = evalBefore.mateIn !== null && evalBefore.mateIn * sign < 0;

  if ((hadMate && !stillHasMate && afterForMover < 400) || (fellIntoMate && !wasAlreadyMated)) {
    return '??';
  }
  if (cpLoss >= 220) return '??';
  if (cpLoss >= 95) return '?';

  const bestUci = evalBefore.bestMove
    ? `${evalBefore.bestMove.from}${evalBefore.bestMove.to}${evalBefore.bestMove.promotion ?? ''}`
    : '';
  if (
    bestUci &&
    playedUci === bestUci &&
    cpLoss <= 25 &&
    evalBefore.secondBestGapCp >= 90
  ) {
    return '!';
  }

  return null;
}

/** Puanı Lichess biçiminde metne çevirir (+1.4, -0.8, #3, -#2, 0.0) */
export function formatEvalScore(evalData: Pick<PositionEvaluation, 'scoreCpWhite' | 'mateIn'>): string {
  if (evalData.mateIn !== null) {
    if (evalData.mateIn === 0) return evalData.scoreCpWhite >= 0 ? '1-0' : '0-1';
    return evalData.mateIn > 0 ? `#${evalData.mateIn}` : `-#${Math.abs(evalData.mateIn)}`;
  }
  const pawns = evalData.scoreCpWhite / 100;
  if (Math.abs(pawns) < 0.05) return '0.0';
  return `${pawns > 0 ? '+' : ''}${pawns.toFixed(1)}`;
}

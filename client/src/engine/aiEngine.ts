import { Chess, type Move } from 'chess.js';
import type { DifficultyLevel, PieceType, PromotionPiece } from '../types/chess';

export interface AiMoveResult {
  from: string;
  to: string;
  promotion?: PromotionPiece;
  san: string;
  score: number;
  depth: number;
  nodes: number;
}

const MATE_SCORE = 100_000;
const INFINITY_SCORE = 1_000_000;

const MATERIAL: Record<PieceType, number> = {
  p: 100,
  n: 320,
  b: 335,
  r: 500,
  q: 920,
  k: 20_000,
};

// Beyaz bakış açısıyla (satır 0 = 8. yatay, satır 7 = 1. yatay) konumsal değer tabloları
const PAWN_PST: number[][] = [
  [0, 0, 0, 0, 0, 0, 0, 0],
  [50, 50, 50, 50, 50, 50, 50, 50],
  [12, 12, 22, 32, 32, 22, 12, 12],
  [6, 6, 12, 27, 27, 12, 6, 6],
  [0, 0, 4, 24, 24, 4, 0, 0],
  [5, -4, -8, 2, 2, -8, -4, 5],
  [5, 10, 10, -22, -22, 10, 10, 5],
  [0, 0, 0, 0, 0, 0, 0, 0],
];

const KNIGHT_PST: number[][] = [
  [-50, -40, -30, -30, -30, -30, -40, -50],
  [-40, -20, 0, 2, 2, 0, -20, -40],
  [-30, 4, 12, 18, 18, 12, 4, -30],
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

function getPstBonus(type: PieceType, rank: number, file: number, isWhite: boolean, isEndgame: boolean): number {
  const r = isWhite ? rank : 7 - rank;
  switch (type) {
    case 'p':
      return PAWN_PST[r][file];
    case 'n':
      return KNIGHT_PST[r][file];
    case 'b':
      return BISHOP_PST[r][file];
    case 'r':
      return ROOK_PST[r][file];
    case 'q':
      return QUEEN_PST[r][file];
    case 'k':
      return isEndgame ? KING_EG_PST[r][file] : KING_MG_PST[r][file];
  }
}

/** Statik konum değerlendirmesi (sıradaki tarafın bakış açısından centipawn) */
function evaluatePosition(chess: Chess): number {
  const board = chess.board();
  let whiteMaterial = 0;
  let blackMaterial = 0;
  let whiteBishops = 0;
  let blackBishops = 0;

  // Önce oyun sonu tespiti için şah hariç materyal hesapla
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const sq = board[r][c];
      if (!sq || sq.type === 'k') continue;
      const val = MATERIAL[sq.type];
      if (sq.color === 'w') {
        whiteMaterial += val;
        if (sq.type === 'b') whiteBishops++;
      } else {
        blackMaterial += val;
        if (sq.type === 'b') blackBishops++;
      }
    }
  }

  const isEndgame = whiteMaterial + blackMaterial <= 2600;
  let whiteScore = whiteMaterial + (whiteBishops >= 2 ? 30 : 0);
  let blackScore = blackMaterial + (blackBishops >= 2 ? 30 : 0);

  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const sq = board[r][c];
      if (!sq) continue;
      const bonus = getPstBonus(sq.type, r, c, sq.color === 'w', isEndgame);
      if (sq.color === 'w') {
        whiteScore += bonus;
      } else {
        blackScore += bonus;
      }
    }
  }

  const perspective = chess.turn() === 'w' ? 1 : -1;
  return (whiteScore - blackScore) * perspective;
}

/** MVV-LVA + terfi + şah önceliklendirmeli hamle sıralaması */
function scoreMoveForOrdering(move: Move): number {
  let score = 0;
  if (move.captured) {
    const victim = MATERIAL[move.captured as PieceType] ?? 100;
    const attacker = MATERIAL[move.piece as PieceType] ?? 100;
    score += 10_000 + victim * 10 - attacker;
  }
  if (move.promotion) {
    score += 9_000 + (MATERIAL[move.promotion as PieceType] ?? 900);
  }
  if (move.san.includes('+')) {
    score += 450;
  }
  if (move.san === 'O-O' || move.san === 'O-O-O') {
    score += 180;
  }
  return score;
}

function orderMoves(moves: Move[]): Move[] {
  return moves.sort((a, b) => scoreMoveForOrdering(b) - scoreMoveForOrdering(a));
}

interface SearchContext {
  nodes: number;
  deadline: number;
  aborted: boolean;
  useQuiescence: boolean;
}

/** Durgunluk araması: taktik taş alma serilerinde ufuk etkisini engeller */
function quiescence(
  chess: Chess,
  alpha: number,
  beta: number,
  qDepth: number,
  ctx: SearchContext
): number {
  ctx.nodes++;
  if ((ctx.nodes & 1023) === 0 && Date.now() >= ctx.deadline) {
    ctx.aborted = true;
    return 0;
  }

  const standPat = evaluatePosition(chess);
  if (standPat >= beta) return beta;
  if (standPat > alpha) alpha = standPat;
  if (qDepth <= 0) return alpha;

  const tacticalMoves = (chess.moves({ verbose: true }) as Move[]).filter(
    (m) => Boolean(m.captured) || Boolean(m.promotion)
  );
  if (tacticalMoves.length === 0) return alpha;

  orderMoves(tacticalMoves);

  for (const move of tacticalMoves) {
    chess.move(move);
    const score = -quiescence(chess, -beta, -alpha, qDepth - 1, ctx);
    chess.undo();

    if (ctx.aborted) return 0;
    if (score >= beta) return beta;
    if (score > alpha) alpha = score;
  }

  return alpha;
}

/** Negamax (Minimax + Alpha-Beta budama) */
function negamax(
  chess: Chess,
  depth: number,
  alpha: number,
  beta: number,
  ply: number,
  ctx: SearchContext
): number {
  ctx.nodes++;
  if ((ctx.nodes & 1023) === 0 && Date.now() >= ctx.deadline) {
    ctx.aborted = true;
    return 0;
  }

  if (chess.isDraw()) {
    return 0;
  }

  const moves = chess.moves({ verbose: true }) as Move[];
  if (moves.length === 0) {
    if (chess.isCheck()) {
      return -(MATE_SCORE - ply);
    }
    return 0; // Pat
  }

  if (depth <= 0) {
    if (ctx.useQuiescence) {
      return quiescence(chess, alpha, beta, 3, ctx);
    }
    return evaluatePosition(chess);
  }

  orderMoves(moves);

  let bestScore = -INFINITY_SCORE;
  for (const move of moves) {
    chess.move(move);
    const score = -negamax(chess, depth - 1, -beta, -alpha, ply + 1, ctx);
    chess.undo();

    if (ctx.aborted) return 0;
    if (score > bestScore) bestScore = score;
    if (score > alpha) alpha = score;
    if (alpha >= beta) break; // Alpha-Beta budaması
  }

  return bestScore;
}

/**
 * Verilen FEN ve zorluk seviyesine (1..4) göre en uygun bot hamlesini hesaplar.
 */
export function computeBestAiMove(fen: string, difficulty: DifficultyLevel): AiMoveResult | null {
  const chess = new Chess(fen);
  const legalMoves = chess.moves({ verbose: true }) as Move[];
  if (legalMoves.length === 0) return null;

  // Tek yasal hamle varsa hemen dön
  if (legalMoves.length === 1) {
    const only = legalMoves[0];
    return {
      from: only.from,
      to: only.to,
      promotion: only.promotion as PromotionPiece | undefined,
      san: only.san,
      score: 0,
      depth: 1,
      nodes: 1,
    };
  }

  const settings: Record<
    DifficultyLevel,
    { maxDepth: number; timeLimitMs: number; useQuiescence: boolean; noiseCp: number }
  > = {
    1: { maxDepth: 1, timeLimitMs: 300, useQuiescence: false, noiseCp: 135 },
    2: { maxDepth: 2, timeLimitMs: 600, useQuiescence: false, noiseCp: 45 },
    3: { maxDepth: 3, timeLimitMs: 1100, useQuiescence: true, noiseCp: 12 },
    4: { maxDepth: 4, timeLimitMs: 1800, useQuiescence: true, noiseCp: 0 },
  };

  const cfg = settings[difficulty];
  const ctx: SearchContext = {
    nodes: 0,
    deadline: Date.now() + cfg.timeLimitMs,
    aborted: false,
    useQuiescence: cfg.useQuiescence,
  };

  let orderedRootMoves = orderMoves([...legalMoves]);
  let bestMove: Move = orderedRootMoves[0];
  let bestScore = -INFINITY_SCORE;
  let completedDepth = 0;

  // Iteratif derinleştirme: süre dolsa bile önceki derinliğin en iyi hamlesini korur
  for (let depth = 1; depth <= cfg.maxDepth; depth++) {
    let alpha = -INFINITY_SCORE;
    const beta = INFINITY_SCORE;
    const scoredMoves: Array<{ move: Move; score: number }> = [];

    for (const move of orderedRootMoves) {
      chess.move(move);
      let score: number;
      if (chess.isCheckmate()) {
        score = MATE_SCORE - 1;
      } else if (chess.isDraw()) {
        score = 0;
      } else {
        score = -negamax(chess, depth - 1, -beta, -alpha, 1, ctx);
      }
      chess.undo();

      if (ctx.aborted) break;

      scoredMoves.push({ move, score });
      if (score > alpha) {
        alpha = score;
      }
    }

    if (ctx.aborted) {
      // İlk derinlikte yarım kaldıysa şimdiye kadar değerlendirilen en iyiyi al
      if (completedDepth === 0 && scoredMoves.length > 0) {
        scoredMoves.sort((a, b) => b.score - a.score);
        bestMove = scoredMoves[0].move;
        bestScore = scoredMoves[0].score;
        completedDepth = 1;
      }
      break;
    }

    scoredMoves.sort((a, b) => b.score - a.score);
    orderedRootMoves = scoredMoves.map((item) => item.move);
    completedDepth = depth;

    // Düşük zorluklarda kontrollü çeşitlilik / insanileştirme uygula
    if (cfg.noiseCp > 0 && depth === cfg.maxDepth) {
      const topScore = scoredMoves[0].score;
      // Mat fırsatı varsa asla kaçırma (Seviye 2+)
      const candidates =
        topScore >= MATE_SCORE - 100 && difficulty >= 2
          ? [scoredMoves[0]]
          : scoredMoves.filter((item) => topScore - item.score <= cfg.noiseCp);

      const pick = candidates[Math.floor(Math.random() * candidates.length)] ?? scoredMoves[0];
      bestMove = pick.move;
      bestScore = pick.score;
    } else {
      bestMove = scoredMoves[0].move;
      bestScore = scoredMoves[0].score;
    }

    if (bestScore >= MATE_SCORE - 10) {
      break;
    }
  }

  return {
    from: bestMove.from,
    to: bestMove.to,
    promotion: bestMove.promotion as PromotionPiece | undefined,
    san: bestMove.san,
    score: bestScore,
    depth: completedDepth,
    nodes: ctx.nodes,
  };
}

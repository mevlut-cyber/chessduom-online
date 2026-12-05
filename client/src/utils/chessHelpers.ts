import { Chess, type Move, type Square } from 'chess.js';
import type { Key } from 'chessground/types';
import {
  PIECE_VALUES,
  type GameResult,
  type MaterialSummary,
  type PieceType,
  type PlayerColor,
} from '../types/chess';

/** Chessground için geçerli tüm yasal hedef kare haritasını üretir */
export function computeLegalDests(chess: Chess): Map<Key, Key[]> {
  const dests = new Map<Key, Key[]>();
  const moves = chess.moves({ verbose: true }) as Move[];
  for (const move of moves) {
    const from = move.from as Key;
    const to = move.to as Key;
    const list = dests.get(from);
    if (list) {
      if (!list.includes(to)) {
        list.push(to);
      }
    } else {
      dests.set(from, [to]);
    }
  }
  return dests;
}

/** Verilen hamlenin piyon terfisi gerektirip gerektirmediğini denetler */
export function isPromotionMove(chess: Chess, from: string, to: string): boolean {
  const piece = chess.get(from as Square);
  if (!piece || piece.type !== 'p') return false;
  const targetRank = to[1];
  return (piece.color === 'w' && targetRank === '8') || (piece.color === 'b' && targetRank === '1');
}

const INITIAL_COUNTS: Record<Exclude<PieceType, 'k'>, number> = {
  q: 1,
  r: 2,
  b: 2,
  n: 2,
  p: 8,
};

const DISPLAY_ORDER: Array<Exclude<PieceType, 'k'>> = ['q', 'r', 'b', 'n', 'p'];

/**
 * Verilen FEN konumuna göre alınan taşları ve materyal farkını (+1, +3 vb.) hesaplar.
 * Hem standart taş almalarını hem de piyon terfilerini doğru yansıtır.
 */
export function calculateMaterialFromFen(fen: string): MaterialSummary {
  const boardPart = fen.split(' ')[0] ?? '';

  const whiteOnBoard: Record<Exclude<PieceType, 'k'>, number> = {
    q: 0,
    r: 0,
    b: 0,
    n: 0,
    p: 0,
  };
  const blackOnBoard: Record<Exclude<PieceType, 'k'>, number> = {
    q: 0,
    r: 0,
    b: 0,
    n: 0,
    p: 0,
  };

  for (const ch of boardPart) {
    if (ch === '/' || (ch >= '1' && ch <= '8')) continue;
    const lower = ch.toLowerCase();
    if (lower === 'k') continue;
    if (lower === 'q' || lower === 'r' || lower === 'b' || lower === 'n' || lower === 'p') {
      if (ch === ch.toUpperCase()) {
        whiteOnBoard[lower] += 1;
      } else {
        blackOnBoard[lower] += 1;
      }
    }
  }

  // Beyazın rakipten aldığı taşlar = Siyahın başlangıç taşlarından eksik olanlar
  const capturedByWhite: PieceType[] = [];
  const capturedByBlack: PieceType[] = [];

  for (const type of DISPLAY_ORDER) {
    const missingBlack = Math.max(0, INITIAL_COUNTS[type] - blackOnBoard[type]);
    for (let i = 0; i < missingBlack; i++) {
      capturedByWhite.push(type);
    }

    const missingWhite = Math.max(0, INITIAL_COUNTS[type] - whiteOnBoard[type]);
    for (let i = 0; i < missingWhite; i++) {
      capturedByBlack.push(type);
    }
  }

  let whitePoints = 0;
  let blackPoints = 0;
  for (const type of DISPLAY_ORDER) {
    whitePoints += whiteOnBoard[type] * PIECE_VALUES[type];
    blackPoints += blackOnBoard[type] * PIECE_VALUES[type];
  }

  const diff = whitePoints - blackPoints;
  return {
    capturedByWhite,
    capturedByBlack,
    whiteAdvantage: diff > 0 ? diff : 0,
    blackAdvantage: diff < 0 ? -diff : 0,
  };
}

/** Chess.js oyun durumunu Türkçe maç sonucuna çevirir */
export function evaluateGameResult(chess: Chess): GameResult | null {
  if (chess.isCheckmate()) {
    const winner: PlayerColor = chess.turn() === 'w' ? 'b' : 'w';
    return {
      status: 'checkmate',
      winner,
      reason: 'Şah Mat',
      detail: winner === 'w' ? 'Beyaz şah mat ile kazandı' : 'Siyah şah mat ile kazandı',
    };
  }

  if (chess.isStalemate()) {
    return {
      status: 'stalemate',
      winner: 'draw',
      reason: 'Pat (Beraberlik)',
      detail: 'Yasal hamle kalmadığı için oyun berabere sonuçlandı',
    };
  }

  if (chess.isThreefoldRepetition()) {
    return {
      status: 'draw_repetition',
      winner: 'draw',
      reason: 'Üç Kez Konum Tekrarı',
      detail: 'Aynı konum üç kez tekrarlandığı için oyun berabere bitti',
    };
  }

  if (chess.isInsufficientMaterial()) {
    return {
      status: 'draw_insufficient',
      winner: 'draw',
      reason: 'Yetersiz Materyal',
      detail: 'Mat yapmak için yeterli taş kalmadığından berabere',
    };
  }

  if (chess.isDraw()) {
    return {
      status: 'draw_fifty',
      winner: 'draw',
      reason: '50 Hamle Kuralı',
      detail: 'Taş alınmadan veya piyon sürülmeden 50 hamle tamamlandı',
    };
  }

  return null;
}

/** Satranç saatini milisaniyeden okunabilir formata çevirir */
export function formatClockMs(ms: number, isUnlimited: boolean): string {
  if (isUnlimited) return '∞';
  const clamped = Math.max(0, ms);
  const totalSeconds = Math.floor(clamped / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;

  if (clamped < 20_000) {
    const tenths = Math.floor((clamped % 1000) / 100);
    return `${minutes}:${String(seconds).padStart(2, '0')}.${tenths}`;
  }

  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

/** Renk kodunu Türkçe etikete çevirir */
export function colorNameTr(color: PlayerColor): string {
  return color === 'w' ? 'Beyaz' : 'Siyah';
}

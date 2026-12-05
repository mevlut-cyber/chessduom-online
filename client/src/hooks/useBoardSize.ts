import { useCallback, useEffect, useState } from 'react';

/**
 * Lichess tarzı ekrana sığan ve sürüklenerek boyutlandırılabilen tahta boyutu yönetimi.
 * Tercih localStorage'da saklanır; pencere boyutu değiştiğinde taşma engellenir.
 */

const BOARD_SIZE_STORAGE_KEY = 'chessduom_board_size_v1';
export const MIN_BOARD_SIZE = 320;

function computeMaxBoardSize(): number {
  if (typeof window === 'undefined') return 640;
  const maxHeight = Math.max(MIN_BOARD_SIZE, window.innerHeight - 84);
  const sideBudget = window.innerWidth >= 1024 ? 620 : 32;
  const maxWidth = Math.max(MIN_BOARD_SIZE, window.innerWidth - sideBudget);
  return Math.floor(Math.min(maxHeight, maxWidth));
}

function computeDefaultBoardSize(maxAllowed: number): number {
  if (typeof window === 'undefined') return 600;
  const autoSize = Math.round(Math.min(window.innerHeight - 110, window.innerWidth * 0.55));
  return Math.max(MIN_BOARD_SIZE, Math.min(maxAllowed, autoSize));
}

function readInitialBoardSize(maxAllowed: number): number {
  try {
    const raw = localStorage.getItem(BOARD_SIZE_STORAGE_KEY);
    if (raw) {
      const parsed = Number(raw);
      if (Number.isFinite(parsed) && parsed >= MIN_BOARD_SIZE) {
        return Math.max(MIN_BOARD_SIZE, Math.min(maxAllowed, Math.round(parsed)));
      }
    }
  } catch {
    // localStorage erişilemezse otomatik boyuta dön
  }
  return computeDefaultBoardSize(maxAllowed);
}

export function useBoardSize() {
  const [maxBoardSize, setMaxBoardSize] = useState<number>(() => computeMaxBoardSize());
  const [boardSize, setBoardSize] = useState<number>(() =>
    readInitialBoardSize(computeMaxBoardSize())
  );

  useEffect(() => {
    const onWindowResize = () => {
      const nextMax = computeMaxBoardSize();
      setMaxBoardSize(nextMax);
      setBoardSize((prev) => Math.max(MIN_BOARD_SIZE, Math.min(nextMax, prev)));
    };
    window.addEventListener('resize', onWindowResize);
    return () => window.removeEventListener('resize', onWindowResize);
  }, []);

  const handleResizeBoard = useCallback(
    (nextSize: number) => {
      setBoardSize(Math.max(MIN_BOARD_SIZE, Math.min(maxBoardSize, nextSize)));
    },
    [maxBoardSize]
  );

  const handleResizeEnd = useCallback(
    (finalSize: number) => {
      const clamped = Math.max(MIN_BOARD_SIZE, Math.min(maxBoardSize, finalSize));
      setBoardSize(clamped);
      try {
        localStorage.setItem(BOARD_SIZE_STORAGE_KEY, String(clamped));
      } catch {
        // yoksay
      }
    },
    [maxBoardSize]
  );

  return {
    boardSize,
    maxBoardSize,
    minBoardSize: MIN_BOARD_SIZE,
    handleResizeBoard,
    handleResizeEnd,
  };
}

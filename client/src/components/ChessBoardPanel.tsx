import React, { useEffect, useRef, useState } from 'react';
import { Chessground } from 'chessground';
import type { Api as ChessgroundApi } from 'chessground/api';
import type { DrawShape } from 'chessground/draw';
import type { Key } from 'chessground/types';
import { Eye, X } from 'lucide-react';
import { usePreferences } from '../context/PreferencesContext';
import {
  PIECE_NAMES_TR,
  type PendingPromotion,
  type PlayerColor,
  type PromotionPiece,
} from '../types/chess';
import { ChessPieceSvg } from './ChessPieceSvg';

interface ChessBoardPanelProps {
  fen: string;
  orientation: PlayerColor;
  turnColor: PlayerColor;
  legalDests: Map<Key, Key[]>;
  lastMove?: [Key, Key];
  isInCheck: boolean;
  canInteract: boolean;
  isViewingHistory: boolean;
  viewingPly: number;
  totalPlies: number;
  syncVersion: number;
  boardSize: number;
  minBoardSize: number;
  maxBoardSize: number;
  autoShapes?: DrawShape[];
  boardFlash?: 'error' | 'success' | null;
  pendingPromotion: PendingPromotion | null;
  onResizeBoard: (nextSize: number) => void;
  onResizeEnd: (finalSize: number) => void;
  onUserMove: (from: Key, to: Key) => void;
  onSelectPromotion: (piece: PromotionPiece) => void;
  onCancelPromotion: () => void;
  onJumpToLive: () => void;
}

const PROMOTION_OPTIONS: PromotionPiece[] = ['q', 'r', 'b', 'n'];

export const ChessBoardPanel: React.FC<ChessBoardPanelProps> = ({
  fen,
  orientation,
  turnColor,
  legalDests,
  lastMove,
  isInCheck,
  canInteract,
  isViewingHistory,
  viewingPly,
  totalPlies,
  syncVersion,
  boardSize,
  minBoardSize,
  maxBoardSize,
  autoShapes,
  boardFlash = null,
  pendingPromotion,
  onResizeBoard,
  onResizeEnd,
  onUserMove,
  onSelectPromotion,
  onCancelPromotion,
  onJumpToLive,
}) => {
  const boardContainerRef = useRef<HTMLDivElement | null>(null);
  const cgRef = useRef<ChessgroundApi | null>(null);
  const onUserMoveRef = useRef(onUserMove);
  const [isResizing, setIsResizing] = useState(false);
  const { boardTheme, showCoordinates } = usePreferences();

  useEffect(() => {
    onUserMoveRef.current = onUserMove;
  }, [onUserMove]);

  // Chessground kurulumu
  useEffect(() => {
    const el = boardContainerRef.current;
    if (!el) return;

    const api = Chessground(el, {
      fen,
      orientation: orientation === 'w' ? 'white' : 'black',
      turnColor: turnColor === 'w' ? 'white' : 'black',
      coordinates: showCoordinates,
      autoCastle: true,
      animation: {
        enabled: true,
        duration: 180,
      },
      highlight: {
        lastMove: true,
        check: true,
      },
      movable: {
        free: false,
        color: canInteract ? (turnColor === 'w' ? 'white' : 'black') : undefined,
        dests: canInteract ? legalDests : new Map(),
        showDests: true,
        rookCastle: true,
        events: {
          after: (orig, dest) => {
            onUserMoveRef.current(orig, dest);
          },
        },
      },
      draggable: {
        enabled: canInteract,
        showGhost: true,
      },
      selectable: {
        enabled: canInteract,
      },
      drawable: {
        enabled: true,
        visible: true,
        defaultSnapToValidMove: true,
        eraseOnClick: true,
        autoShapes: autoShapes ?? [],
        brushes: {
          green: { key: 'g', color: '#2ea043', opacity: 0.9, lineWidth: 11 },
          red: { key: 'r', color: '#e04848', opacity: 0.88, lineWidth: 10 },
          blue: { key: 'b', color: '#3b82f6', opacity: 0.85, lineWidth: 10 },
          yellow: { key: 'y', color: '#d4af37', opacity: 0.92, lineWidth: 10 },
        },
      },
    });

    cgRef.current = api;

    let rafId: number | null = null;
    const resizeObserver = new ResizeObserver(() => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      rafId = window.requestAnimationFrame(() => {
        rafId = null;
        api.redrawAll();
      });
    });
    resizeObserver.observe(el);

    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      api.destroy();
      cgRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Tahta durumunu Chessground'a akıcı senkronize et
  useEffect(() => {
    const api = cgRef.current;
    if (!api) return;

    const cgTurn = turnColor === 'w' ? 'white' : 'black';
    const cgOrientation = orientation === 'w' ? 'white' : 'black';

    api.set({
      fen,
      orientation: cgOrientation,
      turnColor: cgTurn,
      coordinates: showCoordinates,
      lastMove,
      check: isInCheck ? cgTurn : false,
      viewOnly: false,
      draggable: {
        enabled: canInteract && !pendingPromotion,
      },
      selectable: {
        enabled: canInteract && !pendingPromotion,
      },
      movable: {
        free: false,
        color: canInteract && !pendingPromotion ? cgTurn : undefined,
        dests: canInteract && !pendingPromotion ? legalDests : new Map(),
        showDests: true,
      },
      drawable: {
        autoShapes: autoShapes ?? [],
      },
    });
  }, [
    fen,
    orientation,
    turnColor,
    legalDests,
    lastMove,
    isInCheck,
    canInteract,
    pendingPromotion,
    syncVersion,
    autoShapes,
    showCoordinates,
  ]);

  useEffect(() => {
    if (!pendingPromotion) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancelPromotion();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [pendingPromotion, onCancelPromotion]);

  // Lichess tarzı sağ alt köşeden sürükleyerek boyutlandırma
  const handleResizePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();

    const startX = e.clientX;
    const startY = e.clientY;
    const startSize = boardSize;
    let latestSize = startSize;

    setIsResizing(true);
    document.body.style.cursor = 'nwse-resize';
    document.body.style.userSelect = 'none';

    const handlePointerMove = (moveEvent: PointerEvent) => {
      const dx = moveEvent.clientX - startX;
      const dy = moveEvent.clientY - startY;
      // Ortalanmış kare tahtada köşe hareketini imleçle birebir takip et
      const rawNext = Math.round(startSize + (dx + dy));
      latestSize = Math.max(minBoardSize, Math.min(maxBoardSize, rawNext));
      onResizeBoard(latestSize);
    };

    const handlePointerUp = () => {
      setIsResizing(false);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      onResizeEnd(latestSize);
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
  };

  return (
    <div className="relative flex flex-col items-center justify-center">
      {/* Geçmiş Hamle İnceleme Uyarısı (Tahta üstüne zarif overlay — yüksekliği taşırmaz) */}
      {isViewingHistory && (
        <div className="absolute top-3 left-1/2 z-20 flex -translate-x-1/2 items-center gap-2.5 rounded-full border border-[#d4af37]/60 bg-[#1a1813]/95 px-3.5 py-1 text-xs text-[#f3df98] shadow-lg backdrop-blur-xs">
          <span className="flex items-center gap-1.5 whitespace-nowrap">
            <Eye className="h-3.5 w-3.5 text-[#d4af37]" />
            Hamle {viewingPly}/{totalPlies}
          </span>
          <button
            type="button"
            onClick={onJumpToLive}
            className="rounded-full bg-[#d4af37] px-2.5 py-0.5 text-[11px] font-bold text-[#161512] hover:bg-[#e5c455]"
          >
            Canlıya Dön
          </button>
        </div>
      )}

      {/* Dinamik Boyutlu Özelleştirilebilir Satranç Tahtası */}
      <div
        style={{ width: `${boardSize}px`, height: `${boardSize}px` }}
        className={`chessduom-board-shell board-theme-${boardTheme} relative shrink-0 rounded-xl border bg-[#1e1d1a] p-1.5 shadow-[0_20px_54px_rgba(0,0,0,0.62)] transition-all duration-150 ${
          boardFlash === 'error'
            ? 'border-[#e05252] ring-2 ring-[#e05252]/55'
            : boardFlash === 'success'
              ? 'border-[#4caf78] ring-2 ring-[#4caf78]/45'
              : isResizing
                ? 'border-[#d4af37]'
                : 'border-[#342f26]'
        }`}
        onContextMenu={(e) => e.preventDefault()}
      >
        <div
          ref={boardContainerRef}
          className="cg-wrap h-full w-full overflow-hidden rounded-lg"
          aria-label="ChessDuoM Satranç Tahtası"
        />

        {/* Sürüklerken Anlık Piksel Boyutu Göstergesi */}
        {isResizing && (
          <div className="pointer-events-none absolute right-6 bottom-6 z-30 rounded-md border border-[#d4af37]/60 bg-[#161512]/92 px-2 py-0.5 font-mono text-[11px] font-bold text-[#f4df96] shadow-md">
            {boardSize}×{boardSize}px
          </div>
        )}

        {/* Lichess Tarzı Sağ Alt Köşe Altın Vurgulu Boyutlandırma Tutamacı */}
        <button
          type="button"
          onPointerDown={handleResizePointerDown}
          aria-label="Satranç tahtasını yeniden boyutlandır"
          title="Tahtayı büyütmek veya küçültmek için sürükleyin"
          className="group absolute -right-1.5 -bottom-1.5 z-20 flex h-6 w-6 cursor-nwse-resize items-end justify-end rounded-br-lg p-1 focus-visible:outline-2 focus-visible:outline-[#d4af37]"
        >
          <svg
            viewBox="0 0 14 14"
            className="h-3.5 w-3.5 text-[#d4af37]/70 transition-all group-hover:scale-110 group-hover:text-[#f0cf65]"
            aria-hidden="true"
          >
            <line
              x1="4"
              y1="13"
              x2="13"
              y2="4"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
            />
            <line
              x1="8.5"
              y1="13"
              x2="13"
              y2="8.5"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
            />
          </svg>
        </button>

        {/* Piyon Terfi Seçim Penceresi */}
        {pendingPromotion && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Terfi taşı seçimi"
            className="absolute inset-0 z-20 flex items-center justify-center rounded-xl bg-black/68 backdrop-blur-[2px]"
          >
            <div className="w-[min(90%,320px)] rounded-xl border border-[#d4af37]/60 bg-[#1e1d1a] p-4 shadow-[0_20px_56px_rgba(0,0,0,0.85)]">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-sm font-bold text-[#f3eee3]">Terfi Taşı Seçin</h3>
                <button
                  type="button"
                  onClick={onCancelPromotion}
                  aria-label="Terfiyi iptal et"
                  className="rounded-md p-1 text-[#9b9589] hover:bg-[#2b2924] hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="grid grid-cols-4 gap-2">
                {PROMOTION_OPTIONS.map((piece) => (
                  <button
                    key={piece}
                    type="button"
                    onClick={() => onSelectPromotion(piece)}
                    className="group flex flex-col items-center gap-1 rounded-lg border border-[#332f28] bg-[#161512] py-2.5 transition-all hover:border-[#d4af37] hover:bg-[#d4af37]/15 active:scale-95"
                  >
                    <ChessPieceSvg
                      type={piece}
                      color={pendingPromotion.color}
                      className="h-10 w-10 transition-transform group-hover:scale-110"
                    />
                    <span className="text-[11px] font-semibold text-[#e6dfd1] group-hover:text-[#f5df96]">
                      {PIECE_NAMES_TR[piece]}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

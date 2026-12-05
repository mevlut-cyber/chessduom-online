import React, { useEffect, useRef } from 'react';
import { Chessground } from 'chessground';
import type { Api as ChessgroundApi } from 'chessground/api';
import { usePreferences } from '../context/PreferencesContext';
import type { PlayerColor } from '../types/chess';

interface MiniBoardPreviewProps {
  fen: string;
  orientation?: PlayerColor;
  size?: number;
}

/**
 * Günün Bulmacası gibi küçük önizleme kartları için salt-okunur,
 * kullanıcının seçtiği tahta temasıyla anlık senkronize Chessground önizlemesi.
 */
export const MiniBoardPreview: React.FC<MiniBoardPreviewProps> = ({
  fen,
  orientation = 'w',
  size = 220,
}) => {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const apiRef = useRef<ChessgroundApi | null>(null);
  const { boardTheme } = usePreferences();

  useEffect(() => {
    const el = hostRef.current;
    if (!el) return;

    const api = Chessground(el, {
      fen,
      orientation: orientation === 'w' ? 'white' : 'black',
      viewOnly: true,
      coordinates: false,
      animation: { enabled: false },
      drawable: { enabled: false },
    });
    apiRef.current = api;

    return () => {
      api.destroy();
      apiRef.current = null;
    };
  }, [fen, orientation]);

  return (
    <div
      className={`chessduom-board-shell board-theme-${boardTheme} pointer-events-none relative overflow-hidden rounded-lg border border-[#d4af37]/30 shadow-inner select-none`}
      style={{ width: size, height: size }}
    >
      <div ref={hostRef} className="h-full w-full" />
    </div>
  );
};

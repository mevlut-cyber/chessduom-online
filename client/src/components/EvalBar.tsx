import React from 'react';
import { formatEvalScore, type PositionEvaluation } from '../engine/analysisEngine';
import type { PlayerColor } from '../types/chess';

interface EvalBarProps {
  evaluation: Pick<PositionEvaluation, 'scoreCpWhite' | 'mateIn'> | null;
  orientation: PlayerColor;
  height: number;
}

/**
 * Lichess Tarzı Dikey Değerlendirme Çubuğu (Evaluation Bar)
 * Beyaz üstün oldukça açık renk yukarı (veya tahta çevrildiyse aşağı) dolar;
 * Siyah üstünse koyu obsidyen alan büyür.
 */
export const EvalBar: React.FC<EvalBarProps> = ({ evaluation, orientation, height }) => {
  const scoreCp = evaluation?.scoreCpWhite ?? 0;
  const mateIn = evaluation?.mateIn ?? null;

  // Sigmoid benzeri akıcı yüzde hesabı (Lichess kazanma olasılığı eğrisine yakın)
  let whitePct = 50;
  if (mateIn !== null) {
    whitePct = scoreCp >= 0 ? 100 : 0;
  } else {
    const clamped = Math.max(-1200, Math.min(1200, scoreCp));
    whitePct = Math.round(50 + 50 * (2 / (1 + Math.exp(-0.0038 * clamped)) - 1));
    whitePct = Math.max(4, Math.min(96, whitePct));
  }

  const label = evaluation ? formatEvalScore(evaluation) : '0.0';
  const whiteAdvantage = scoreCp >= 0;

  // Beyaz altta ise (orientation === 'w'): beyaz çubuk alttan yukarı doğru uzar.
  // Siyah altta ise (orientation === 'b'): beyaz çubuk üstten aşağı doğru uzar.
  const isWhiteBottom = orientation === 'w';

  return (
    <div
      style={{ height: `${height}px` }}
      aria-label={`Pozisyon değerlendirmesi: ${label}`}
      title={`Değerlendirme: ${label}`}
      className="relative flex w-7 shrink-0 flex-col overflow-hidden rounded-lg border border-[#322e27] bg-[#262421] shadow-inner select-none"
    >
      {/* Beyaz Bölgesi */}
      <div
        className={`absolute right-0 left-0 bg-[#ebe4d5] transition-all duration-300 ease-out ${
          isWhiteBottom ? 'bottom-0' : 'top-0'
        }`}
        style={{ height: `${whitePct}%` }}
      />

      {/* Orta denge çizgisi (0.0) */}
      <div className="pointer-events-none absolute top-1/2 right-0 left-0 z-10 h-px bg-[#d4af37]/50" />

      {/* Skor Etiketi */}
      <span
        className={`pointer-events-none absolute right-0 left-0 z-20 px-0.5 text-center font-mono text-[9px] font-extrabold tracking-tighter ${
          whiteAdvantage
            ? isWhiteBottom
              ? 'bottom-1.5 text-[#191815]'
              : 'top-1.5 text-[#191815]'
            : isWhiteBottom
              ? 'top-1.5 text-[#f1ece0]'
              : 'bottom-1.5 text-[#f1ece0]'
        }`}
      >
        {label}
      </span>
    </div>
  );
};

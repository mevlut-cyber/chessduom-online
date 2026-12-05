import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import type { DrawShape } from 'chessground/draw';
import type { Key } from 'chessground/types';
import {
  AlertCircle,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Lightbulb,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import { ChessBoardPanel } from '../components/ChessBoardPanel';
import { soundEngine } from '../audio/soundEngine';
import { useBoardSize } from '../hooks/useBoardSize';
import { OPENING_LINES, type OpeningLine } from '../data/openings';
import type { PlayerColor, PromotionPiece } from '../types/chess';
import { computeLegalDests } from '../utils/chessHelpers';

const MASTERED_OPENINGS_KEY = 'chessduom_mastered_openings_v1';

function readMasteredIds(): string[] {
  try {
    const raw = localStorage.getItem(MASTERED_OPENINGS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? (parsed as string[]) : [];
  } catch {
    return [];
  }
}

export const OpeningsPage: React.FC = () => {
  const { boardSize, maxBoardSize, minBoardSize, handleResizeBoard, handleResizeEnd } =
    useBoardSize();

  const [selectedId, setSelectedId] = useState<string>(OPENING_LINES[0].id);
  const [masteredIds, setMasteredIds] = useState<string[]>(() => readMasteredIds());

  const opening: OpeningLine = useMemo(
    () => OPENING_LINES.find((o) => o.id === selectedId) ?? OPENING_LINES[0],
    [selectedId]
  );

  const chessRef = useRef<Chess>(new Chess());
  const autoTimerRef = useRef<number | null>(null);
  const flashTimerRef = useRef<number | null>(null);

  const [fen, setFen] = useState<string>(() => new Chess().fen());
  const [stepIndex, setStepIndex] = useState<number>(0);
  const [lastMove, setLastMove] = useState<[Key, Key] | undefined>(undefined);
  const [wrongMessage, setWrongMessage] = useState<string | null>(null);
  const [showCorrectArrow, setShowCorrectArrow] = useState<boolean>(false);
  const [boardFlash, setBoardFlash] = useState<'error' | 'success' | null>(null);
  const [syncVersion, setSyncVersion] = useState<number>(0);

  const triggerFlash = useCallback((kind: 'error' | 'success') => {
    if (flashTimerRef.current !== null) window.clearTimeout(flashTimerRef.current);
    setBoardFlash(kind);
    flashTimerRef.current = window.setTimeout(() => setBoardFlash(null), 550);
  }, []);

  const resetOpening = useCallback((line: OpeningLine) => {
    if (autoTimerRef.current !== null) {
      window.clearTimeout(autoTimerRef.current);
      autoTimerRef.current = null;
    }
    chessRef.current = new Chess();
    setSelectedId(line.id);
    setFen(chessRef.current.fen());
    setStepIndex(0);
    setLastMove(undefined);
    setWrongMessage(null);
    setShowCorrectArrow(false);
    setBoardFlash(null);
    setSyncVersion((v) => v + 1);
  }, []);

  useEffect(() => {
    return () => {
      if (autoTimerRef.current !== null) window.clearTimeout(autoTimerRef.current);
      if (flashTimerRef.current !== null) window.clearTimeout(flashTimerRef.current);
    };
  }, []);

  const isCompleted = stepIndex >= opening.steps.length;
  const currentTurn = chessRef.current.turn() as PlayerColor;
  const isUserTurn = !isCompleted && currentTurn === opening.playerColor;

  // Rakibin sırası geldiğinde teorik yanıtı otomatik olarak oyna
  useEffect(() => {
    if (isCompleted || isUserTurn) return;
    const step = opening.steps[stepIndex];
    if (!step) return;

    autoTimerRef.current = window.setTimeout(() => {
      const mv = chessRef.current.move({
        from: step.uci.slice(0, 2),
        to: step.uci.slice(2, 4),
        promotion: step.uci[4] as PromotionPiece | undefined,
      });
      if (!mv) return;
      setFen(chessRef.current.fen());
      setLastMove([mv.from as Key, mv.to as Key]);
      setStepIndex((idx) => idx + 1);
      setWrongMessage(null);
      setShowCorrectArrow(false);
      setSyncVersion((v) => v + 1);

      if (chessRef.current.isCheck()) soundEngine.playCheck();
      else if (mv.captured) soundEngine.playCapture();
      else soundEngine.playMove();
    }, stepIndex === 0 ? 320 : 420);

    return () => {
      if (autoTimerRef.current !== null) {
        window.clearTimeout(autoTimerRef.current);
        autoTimerRef.current = null;
      }
    };
  }, [isCompleted, isUserTurn, opening, stepIndex]);

  const markMastered = useCallback((id: string) => {
    setMasteredIds((prev) => {
      if (prev.includes(id)) return prev;
      const next = [...prev, id];
      try {
        localStorage.setItem(MASTERED_OPENINGS_KEY, JSON.stringify(next));
      } catch {
        // yoksay
      }
      return next;
    });
  }, []);

  const legalDests = useMemo(() => {
    void fen;
    void syncVersion;
    if (!isUserTurn) return new Map<Key, Key[]>();
    return computeLegalDests(chessRef.current);
  }, [fen, syncVersion, isUserTurn]);

  const handleUserMove = useCallback(
    (from: Key, to: Key) => {
      if (!isUserTurn) {
        setSyncVersion((v) => v + 1);
        return;
      }
      const expected = opening.steps[stepIndex];
      if (!expected) return;

      const playedUci = `${from}${to}`;
      if (playedUci !== expected.uci.slice(0, 4)) {
        // Yanlış hamle: tahta hafifçe kırmızı uyarır ve doğru hamleyi yeşil okla gösterir
        triggerFlash('error');
        setShowCorrectArrow(true);
        setWrongMessage(`Teorik hamle değil! Doğru devam yolu: ${expected.san}`);
        soundEngine.playMove();
        setSyncVersion((v) => v + 1);
        return;
      }

      const mv = chessRef.current.move({
        from,
        to,
        promotion: expected.uci[4] as PromotionPiece | undefined,
      });
      if (!mv) {
        setSyncVersion((v) => v + 1);
        return;
      }

      const nextIndex = stepIndex + 1;
      setFen(chessRef.current.fen());
      setLastMove([mv.from as Key, mv.to as Key]);
      setStepIndex(nextIndex);
      setWrongMessage(null);
      setShowCorrectArrow(false);
      setSyncVersion((v) => v + 1);

      if (nextIndex >= opening.steps.length) {
        triggerFlash('success');
        soundEngine.playGameEnd('win');
        markMastered(opening.id);
      } else {
        if (chessRef.current.isCheck()) soundEngine.playCheck();
        else if (mv.captured) soundEngine.playCapture();
        else soundEngine.playMove();
      }
    },
    [isUserTurn, opening, stepIndex, triggerFlash, markMastered]
  );

  const autoShapes = useMemo<DrawShape[]>(() => {
    if (!showCorrectArrow || isCompleted) return [];
    const expected = opening.steps[stepIndex];
    if (!expected) return [];
    return [
      {
        orig: expected.uci.slice(0, 2) as Key,
        dest: expected.uci.slice(2, 4) as Key,
        brush: 'green',
      },
    ];
  }, [showCorrectArrow, isCompleted, opening.steps, stepIndex]);

  const activeExplanationStep =
    stepIndex > 0 ? opening.steps[stepIndex - 1] : null;
  const userTotalMoves = opening.steps.filter((_, i) =>
    opening.playerColor === 'w' ? i % 2 === 0 : i % 2 === 1
  ).length;
  const userCompletedMoves = opening.steps
    .slice(0, stepIndex)
    .filter((_, i) => (opening.playerColor === 'w' ? i % 2 === 0 : i % 2 === 1)).length;
  const progressPct = Math.round((userCompletedMoves / Math.max(1, userTotalMoves)) * 100);

  const handleNextOpening = () => {
    const idx = OPENING_LINES.findIndex((o) => o.id === opening.id);
    const next = OPENING_LINES[(idx + 1) % OPENING_LINES.length];
    if (next) resetOpening(next);
  };

  const groups: Array<'1.d4 Sistemleri' | '1.e4 Savunmaları'> = [
    '1.d4 Sistemleri',
    '1.e4 Savunmaları',
  ];

  const sidePanelHeight = Math.max(440, Math.min(boardSize, maxBoardSize));

  return (
    <main className="flex h-[calc(100vh-56px)] w-full items-center justify-center overflow-hidden px-3 py-3 sm:px-5">
      <div className="flex h-full max-h-full w-full max-w-[1380px] items-center justify-center gap-4">
        {/* Sol Sütun: ChessDuoM Repertuvar Listesi */}
        <aside
          style={{ height: `${sidePanelHeight}px` }}
          className="hidden max-h-full w-[275px] shrink-0 flex-col overflow-hidden rounded-xl border border-[#2b2924] bg-[#1e1d1a] shadow-[0_14px_40px_rgba(0,0,0,0.45)] lg:flex xl:w-[290px]"
        >
          <div className="border-b border-[#282621] bg-[#191815] px-3.5 py-3">
            <div className="flex items-center gap-2">
              <BookOpen className="h-4 w-4 text-[#d4af37]" />
              <h1 className="text-xs font-bold tracking-wide text-[#f2ede2] uppercase">
                Açılış Repertuvarı
              </h1>
            </div>
            <p className="mt-1 text-[11px] text-[#847e72]">
              Tamamlanan: <strong className="text-[#d4af37]">{masteredIds.length}</strong> /{' '}
              {OPENING_LINES.length} ana hat
            </p>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto py-2 custom-scrollbar">
            {groups.map((grp) => (
              <div key={grp} className="mb-3">
                <div className="px-3 py-1 text-[10px] font-bold tracking-wider text-[#8c867a] uppercase">
                  {grp}
                </div>
                {OPENING_LINES.filter((o) => o.group === grp).map((line) => {
                  const active = line.id === opening.id;
                  const mastered = masteredIds.includes(line.id);
                  return (
                    <button
                      key={line.id}
                      type="button"
                      onClick={() => resetOpening(line)}
                      className={`flex w-full items-start justify-between gap-2 px-3 py-2.5 text-left transition-colors ${
                        active
                          ? 'border-l-2 border-[#d4af37] bg-[#26231c]'
                          : 'border-l-2 border-transparent hover:bg-[#22201c]'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs leading-none">
                            {line.playerColor === 'w' ? '♔' : '♚'}
                          </span>
                          <span className="truncate text-xs font-semibold text-[#f1ece0]">
                            {line.name}
                          </span>
                        </div>
                        <div className="mt-0.5 font-mono text-[10px] text-[#d4af37]/90">
                          {line.badge}
                        </div>
                      </div>
                      {mastered && (
                        <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#5cc489]" />
                      )}
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
        </aside>

        {/* Orta Sütun: Etkileşimli Açılış Tahtası */}
        <div className="flex shrink-0 items-center justify-center">
          <ChessBoardPanel
            fen={fen}
            orientation={opening.playerColor}
            turnColor={currentTurn}
            legalDests={legalDests}
            lastMove={lastMove}
            isInCheck={chessRef.current.isCheck()}
            canInteract={isUserTurn}
            isViewingHistory={false}
            viewingPly={stepIndex}
            totalPlies={opening.steps.length}
            syncVersion={syncVersion}
            boardSize={boardSize}
            minBoardSize={minBoardSize}
            maxBoardSize={maxBoardSize}
            autoShapes={autoShapes}
            boardFlash={boardFlash}
            pendingPromotion={null}
            onResizeBoard={handleResizeBoard}
            onResizeEnd={handleResizeEnd}
            onUserMove={handleUserMove}
            onSelectPromotion={() => {}}
            onCancelPromotion={() => {}}
            onJumpToLive={() => {}}
          />
        </div>

        {/* Sağ Sütun: Teorik Açıklama, İlerleme ve Kontroller */}
        <aside
          style={{ height: `${sidePanelHeight}px` }}
          className="hidden max-h-full w-[295px] shrink-0 flex-col justify-between overflow-hidden rounded-xl border border-[#2b2924] bg-[#1e1d1a] p-4 shadow-[0_14px_40px_rgba(0,0,0,0.45)] md:flex xl:w-[315px]"
        >
          <div className="flex min-h-0 flex-1 flex-col gap-3">
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="rounded border border-[#d4af37]/40 bg-[#d4af37]/12 px-2 py-0.5 font-mono text-[10px] font-bold text-[#e5c458]">
                  ECO {opening.eco} • {opening.playerColor === 'w' ? 'Beyaz' : 'Siyah'}
                </span>
                <span className="font-mono text-[11px] font-bold text-[#cfc8ba]">
                  {userCompletedMoves}/{userTotalMoves}
                </span>
              </div>
              <h2 className="mt-2 text-base font-bold text-[#f4efe4]">{opening.name}</h2>
              <p className="mt-1 text-xs leading-relaxed text-[#9c968a]">{opening.summary}</p>
            </div>

            {/* İlerleme Çubuğu */}
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#151411]">
              <div
                className="h-full bg-[#d4af37] transition-all duration-300"
                style={{ width: `${progressPct}%` }}
              />
            </div>

            {/* Yanlış Hamle Uyarısı veya Tamamlanma Kutusu */}
            {isCompleted ? (
              <div className="rounded-xl border border-[#386b4d] bg-[#192e22] p-3.5 text-center">
                <Sparkles className="mx-auto h-5 w-5 text-[#d4af37]" />
                <div className="mt-1 text-sm font-bold text-[#7be0a7]">Ana Hat Tamamlandı!</div>
                <p className="mt-0.5 text-xs text-[#b8d8c5]">
                  Bu repertuvar hattını başarıyla ezberledin.
                </p>
              </div>
            ) : wrongMessage ? (
              <div className="rounded-xl border border-[#7a3333] bg-[#2e1919] p-3 text-xs text-[#ffabab]">
                <div className="flex items-center gap-1.5 font-bold">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{wrongMessage}</span>
                </div>
                <p className="mt-1 text-[11px] text-[#d9a6a6]">
                  Tahtadaki yeşil oku takip ederek doğru hamleyi oyna.
                </p>
              </div>
            ) : activeExplanationStep ? (
              <div className="rounded-xl border border-[#2d2b25] bg-[#161512] p-3">
                <div className="font-mono text-xs font-bold text-[#d4af37]">
                  Son hamle: {activeExplanationStep.san}
                </div>
                <p className="mt-1 text-xs leading-relaxed text-[#ded7c9]">
                  {activeExplanationStep.explanation}
                </p>
              </div>
            ) : (
              <div className="rounded-xl border border-[#2d2b25] bg-[#161512] p-3 text-xs text-[#b6b0a3]">
                {opening.playerColor === 'w'
                  ? 'Başlamak için ilk açılış hamleni tahtada oyna.'
                  : 'Beyazın ilk hamlesi bekleniyor, ardından savunmanı oyna.'}
              </div>
            )}

            {/* Oynanan Hat İzlemesi */}
            <div className="min-h-0 flex-1 overflow-y-auto rounded-lg border border-[#262420] bg-[#151411] p-2.5 custom-scrollbar">
              <div className="mb-1.5 text-[10px] font-bold tracking-wider text-[#7c766b] uppercase">
                Oynanan Hamleler
              </div>
              {stepIndex === 0 ? (
                <div className="text-[11px] text-[#635e55]">Henüz hamle oynanmadı</div>
              ) : (
                <div className="flex flex-wrap gap-1 font-mono text-xs">
                  {opening.steps.slice(0, stepIndex).map((s, idx) => (
                    <span
                      key={`${s.uci}-${idx}`}
                      className={`rounded px-1.5 py-0.5 ${
                        idx % 2 === 0
                          ? 'bg-[#24221d] text-[#f1ece0]'
                          : 'bg-[#1c1b18] text-[#cfc8ba]'
                      }`}
                    >
                      {idx % 2 === 0 ? `${Math.floor(idx / 2) + 1}.` : ''}
                      {s.san}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Alt Aksiyonlar */}
          <div className="mt-3 space-y-2 border-t border-[#282621] pt-3">
            {isCompleted ? (
              <button
                type="button"
                onClick={handleNextOpening}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#d4af37] py-2.5 text-xs font-bold text-[#161512] hover:bg-[#e5c455]"
              >
                <span>Sıradaki Açılışa Geç</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setShowCorrectArrow(true)}
                className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-[#d4af37]/45 bg-[#d4af37]/10 py-2 text-xs font-semibold text-[#e6c65d] hover:bg-[#d4af37]/20"
              >
                <Lightbulb className="h-3.5 w-3.5" />
                <span>Doğru Hamleyi Göster</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => resetOpening(opening)}
              className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-[#2f2d27] bg-[#161512] py-2 text-xs font-semibold text-[#b8b2a5] hover:text-[#f2ede2]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Hattı Baştan Tekrarla</span>
            </button>
          </div>
        </aside>
      </div>
    </main>
  );
};

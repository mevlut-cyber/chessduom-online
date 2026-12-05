import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Chess, type Move } from 'chess.js';
import type { DrawShape } from 'chessground/draw';
import type { Key } from 'chessground/types';
import {
  ChevronFirst,
  ChevronLast,
  ChevronLeft,
  ChevronRight,
  Cpu,
  Eye,
  EyeOff,
  FileText,
  FlipVertical2,
  Loader2,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import { ChessBoardPanel } from '../components/ChessBoardPanel';
import { EvalBar } from '../components/EvalBar';
import { soundEngine } from '../audio/soundEngine';
import { useBoardSize } from '../hooks/useBoardSize';
import {
  evaluateFen,
  formatEvalScore,
  type MoveAnnotation,
  type PositionEvaluation,
} from '../engine/analysisEngine';
import type {
  AnalysisWorkerRequest,
  AnalysisWorkerResponse,
} from '../engine/analysisWorker';
import type {
  MoveRecord,
  PendingPromotion,
  PieceType,
  PlayerColor,
  PromotionPiece,
} from '../types/chess';
import { computeLegalDests, isPromotionMove } from '../utils/chessHelpers';

export interface AnalysisRouteState {
  pgn?: string;
  whiteName?: string;
  blackName?: string;
  orientation?: PlayerColor;
  resultText?: string;
}

const INITIAL_FEN = new Chess().fen();

// Doğrudan /analysis açıldığında tek tıkla denenebilecek klasik taktik örnek parti (Opera Partisi - Morphy)
const SAMPLE_PGN =
  '1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7 8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7 14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8#';

function parsePgnToTimeline(pgn: string): {
  fens: string[];
  moves: MoveRecord[];
  ucis: string[];
  whiteName: string;
  blackName: string;
} | null {
  try {
    const loader = new Chess();
    loader.loadPgn(pgn);
    const headers = loader.getHeaders();
    const verbose = loader.history({ verbose: true }) as Move[];
    const replay = new Chess();
    const fens: string[] = [replay.fen()];
    const moves: MoveRecord[] = [];
    const ucis: string[] = [];

    verbose.forEach((mv, idx) => {
      const done = replay.move({
        from: mv.from,
        to: mv.to,
        promotion: mv.promotion,
      });
      if (!done) return;
      fens.push(replay.fen());
      ucis.push(`${done.from}${done.to}${done.promotion ?? ''}`);
      moves.push({
        ply: idx + 1,
        moveNumber: Math.floor(idx / 2) + 1,
        color: done.color as PlayerColor,
        san: done.san,
        from: done.from,
        to: done.to,
        fen: replay.fen(),
        captured: done.captured as PieceType | undefined,
        promotion: done.promotion as PromotionPiece | undefined,
        flags: done.flags,
        isCheck: replay.isCheck(),
        isCheckmate: replay.isCheckmate(),
      });
    });

    return {
      fens,
      moves,
      ucis,
      whiteName: headers.White && headers.White !== '?' ? headers.White : 'Beyaz',
      blackName: headers.Black && headers.Black !== '?' ? headers.Black : 'Siyah',
    };
  } catch {
    return null;
  }
}

export const AnalysisPage: React.FC = () => {
  const location = useLocation();
  const routeState = (location.state as AnalysisRouteState | null) ?? null;
  const { boardSize, maxBoardSize, minBoardSize, handleResizeBoard, handleResizeEnd } =
    useBoardSize();

  const workerRef = useRef<Worker | null>(null);
  const batchReqIdRef = useRef<number>(0);
  const posReqIdRef = useRef<number>(0);
  const moveListRef = useRef<HTMLDivElement | null>(null);

  const [fens, setFens] = useState<string[]>([INITIAL_FEN]);
  const [moves, setMoves] = useState<MoveRecord[]>([]);
  const [ucis, setUcis] = useState<string[]>([]);
  const [whiteName, setWhiteName] = useState<string>(routeState?.whiteName ?? 'Beyaz');
  const [blackName, setBlackName] = useState<string>(routeState?.blackName ?? 'Siyah');
  const [orientation, setOrientation] = useState<PlayerColor>(routeState?.orientation ?? 'w');
  const [viewPly, setViewPly] = useState<number>(0);
  const [syncVersion, setSyncVersion] = useState<number>(0);
  const [pendingPromotion, setPendingPromotion] = useState<PendingPromotion | null>(null);

  // Motor değerlendirmeleri ve hamle sınıflandırmaları (?, ??, !)
  const [evalsByPly, setEvalsByPly] = useState<Record<number, PositionEvaluation>>({});
  const [annotationsByPly, setAnnotationsByPly] = useState<Record<number, MoveAnnotation>>({});
  const [batchAnalyzing, setBatchAnalyzing] = useState<boolean>(false);
  const [batchProgress, setBatchProgress] = useState<{ done: number; total: number }>({
    done: 0,
    total: 0,
  });
  const [showBestArrow, setShowBestArrow] = useState<boolean>(true);

  // PGN yükleme alanı
  const [pgnOpen, setPgnOpen] = useState<boolean>(false);
  const [pgnInput, setPgnInput] = useState<string>('');
  const [pgnError, setPgnError] = useState<string | null>(null);

  // Web Worker kurulumu
  useEffect(() => {
    let worker: Worker | null = null;
    try {
      worker = new Worker(new URL('../engine/analysisWorker.ts', import.meta.url), {
        type: 'module',
      });
    } catch {
      worker = null;
    }
    workerRef.current = worker;

    if (!worker) return;

    const handleMessage = (event: MessageEvent<AnalysisWorkerResponse>) => {
      const msg = event.data;
      if (msg.type === 'game_ply_result') {
        if (msg.requestId !== batchReqIdRef.current) return;
        setEvalsByPly((prev) => ({ ...prev, [msg.ply]: msg.evaluation }));
        if (msg.ply > 0 && msg.annotation !== undefined) {
          setAnnotationsByPly((prev) => ({ ...prev, [msg.ply]: msg.annotation ?? null }));
        }
        setBatchProgress({ done: msg.ply, total: msg.totalPlies });
      } else if (msg.type === 'game_complete') {
        if (msg.requestId !== batchReqIdRef.current) return;
        setBatchAnalyzing(false);
      } else if (msg.type === 'position_result') {
        if (msg.requestId !== posReqIdRef.current) return;
        setEvalsByPly((prev) => {
          // Aktif konumun derin değerlendirmesini önbelleğe yaz
          const idx = fensRef.current.indexOf(msg.fen);
          if (idx === -1) return prev;
          return { ...prev, [idx]: msg.evaluation };
        });
      }
    };

    worker.addEventListener('message', handleMessage);
    return () => {
      worker?.removeEventListener('message', handleMessage);
      worker?.terminate();
      workerRef.current = null;
    };
  }, []);

  const fensRef = useRef<string[]>(fens);
  useEffect(() => {
    fensRef.current = fens;
  }, [fens]);

  const startBatchAnalysis = useCallback((targetFens: string[], targetUcis: string[]) => {
    const reqId = ++batchReqIdRef.current;
    setEvalsByPly({});
    setAnnotationsByPly({});

    if (targetUcis.length === 0) {
      // Sadece başlangıç konumunu hızlıca değerlendir
      setBatchAnalyzing(false);
      const worker = workerRef.current;
      if (worker) {
        const pId = ++posReqIdRef.current;
        const req: AnalysisWorkerRequest = {
          type: 'evaluate_position',
          requestId: pId,
          fen: targetFens[0],
          depth: 3,
          timeLimitMs: 380,
        };
        worker.postMessage(req);
      } else {
        setEvalsByPly({ 0: evaluateFen(targetFens[0], 2, 200) });
      }
      return;
    }

    setBatchAnalyzing(true);
    setBatchProgress({ done: 0, total: targetUcis.length });

    const worker = workerRef.current;
    if (worker) {
      const req: AnalysisWorkerRequest = {
        type: 'analyze_game',
        requestId: reqId,
        fens: targetFens,
        playedUcis: targetUcis,
      };
      worker.postMessage(req);
    } else {
      // Worker yoksa ana iş parçacığı geri dönüşü
      const evalMap: Record<number, PositionEvaluation> = {};
      targetFens.forEach((f, idx) => {
        evalMap[idx] = evaluateFen(f, 2, 120);
      });
      setEvalsByPly(evalMap);
      setBatchAnalyzing(false);
    }
  }, []);

  const loadPgnString = useCallback(
    (pgn: string, overrideNames?: { white?: string; black?: string }) => {
      const parsed = parsePgnToTimeline(pgn);
      if (!parsed) {
        setPgnError('Geçersiz PGN biçimi. Lütfen hamle metnini kontrol edin.');
        return false;
      }
      setPgnError(null);
      setFens(parsed.fens);
      setMoves(parsed.moves);
      setUcis(parsed.ucis);
      setWhiteName(overrideNames?.white || parsed.whiteName);
      setBlackName(overrideNames?.black || parsed.blackName);
      setViewPly(parsed.moves.length);
      setSyncVersion((v) => v + 1);
      setPgnOpen(false);
      startBatchAnalysis(parsed.fens, parsed.ucis);
      return true;
    },
    [startBatchAnalysis]
  );

  // İlk açılışta maç sonundan gelen PGN varsa hemen yükle ve analiz et
  const initializedRef = useRef(false);
  useEffect(() => {
    if (initializedRef.current) return;
    initializedRef.current = true;

    if (routeState?.pgn && routeState.pgn.trim()) {
      loadPgnString(routeState.pgn, {
        white: routeState.whiteName,
        black: routeState.blackName,
      });
    } else {
      // Temiz serbest analiz tahtası
      startBatchAnalysis([INITIAL_FEN], []);
    }
  }, [routeState, loadPgnString, startBatchAnalysis]);

  const currentFen = fens[viewPly] ?? INITIAL_FEN;
  const currentChess = useMemo(() => new Chess(currentFen), [currentFen]);
  const currentTurn = currentChess.turn() as PlayerColor;
  const currentIsCheck = currentChess.isCheck();
  const currentLastMove = useMemo<[Key, Key] | undefined>(() => {
    if (viewPly === 0 || !moves[viewPly - 1]) return undefined;
    const m = moves[viewPly - 1];
    return [m.from as Key, m.to as Key];
  }, [moves, viewPly]);

  const legalDests = useMemo(() => {
    void syncVersion;
    return computeLegalDests(currentChess);
  }, [currentChess, syncVersion]);

  // Seçili hamlede henüz motor değerlendirmesi yoksa anlık olarak hesapla
  useEffect(() => {
    if (evalsByPly[viewPly] || batchAnalyzing) return;
    const worker = workerRef.current;
    const reqId = ++posReqIdRef.current;
    if (worker) {
      const req: AnalysisWorkerRequest = {
        type: 'evaluate_position',
        requestId: reqId,
        fen: currentFen,
        depth: 3,
        timeLimitMs: 420,
      };
      worker.postMessage(req);
    } else {
      setEvalsByPly((prev) => ({ ...prev, [viewPly]: evaluateFen(currentFen, 2, 180) }));
    }
  }, [viewPly, currentFen, evalsByPly, batchAnalyzing]);

  const currentEval = evalsByPly[viewPly] ?? null;

  // En iyi hamleyi tahta üzerinde yeşil ok ile göster
  const autoShapes = useMemo<DrawShape[]>(() => {
    if (!showBestArrow || !currentEval?.bestMove) return [];
    return [
      {
        orig: currentEval.bestMove.from as Key,
        dest: currentEval.bestMove.to as Key,
        brush: 'green',
      },
    ];
  }, [showBestArrow, currentEval]);

  // Analiz tahtasında serbest hamle yapma (varyasyon / keşif)
  const applyExplorationMove = useCallback(
    (from: string, to: string, promotion?: PromotionPiece) => {
      const clone = new Chess(currentFen);
      let executed: Move | null = null;
      try {
        executed = clone.move({ from, to, promotion });
      } catch {
        setSyncVersion((v) => v + 1);
        return;
      }
      if (!executed) {
        setSyncVersion((v) => v + 1);
        return;
      }

      const newFen = clone.fen();
      const nextFens = [...fens.slice(0, viewPly + 1), newFen];
      const nextUcis = [...ucis.slice(0, viewPly), `${executed.from}${executed.to}${executed.promotion ?? ''}`];
      const nextMove: MoveRecord = {
        ply: viewPly + 1,
        moveNumber: Math.floor(viewPly / 2) + 1,
        color: executed.color as PlayerColor,
        san: executed.san,
        from: executed.from,
        to: executed.to,
        fen: newFen,
        captured: executed.captured as PieceType | undefined,
        promotion: executed.promotion as PromotionPiece | undefined,
        flags: executed.flags,
        isCheck: clone.isCheck(),
        isCheckmate: clone.isCheckmate(),
      };
      const nextMoves = [...moves.slice(0, viewPly), nextMove];

      setFens(nextFens);
      setMoves(nextMoves);
      setUcis(nextUcis);
      setViewPly(nextMoves.length);
      setPendingPromotion(null);
      setSyncVersion((v) => v + 1);

      if (clone.isCheck()) soundEngine.playCheck();
      else if (executed.captured) soundEngine.playCapture();
      else soundEngine.playMove();

      // Yeni konum için anlık değerlendirme iste
      const reqId = ++posReqIdRef.current;
      const worker = workerRef.current;
      if (worker) {
        worker.postMessage({
          type: 'evaluate_position',
          requestId: reqId,
          fen: newFen,
          depth: 3,
          timeLimitMs: 420,
        } satisfies AnalysisWorkerRequest);
      } else {
        setEvalsByPly((prev) => ({ ...prev, [nextMoves.length]: evaluateFen(newFen, 2, 180) }));
      }
    },
    [currentFen, fens, moves, ucis, viewPly]
  );

  const handleUserMove = useCallback(
    (from: Key, to: Key) => {
      if (isPromotionMove(currentChess, from, to)) {
        const legalPromos = (currentChess.moves({ verbose: true }) as Move[]).filter(
          (m) => m.from === from && m.to === to && Boolean(m.promotion)
        );
        if (legalPromos.length > 0) {
          setPendingPromotion({ from, to, color: currentTurn });
          return;
        }
      }
      applyExplorationMove(from, to);
    },
    [currentChess, currentTurn, applyExplorationMove]
  );

  // Klavye kısayolları
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (pendingPromotion || pgnOpen) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;

      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setViewPly((p) => Math.max(0, p - 1));
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        setViewPly((p) => Math.min(moves.length, p + 1));
      } else if (e.key === 'Home' || e.key === 'ArrowUp') {
        e.preventDefault();
        setViewPly(0);
      } else if (e.key === 'End' || e.key === 'ArrowDown') {
        e.preventDefault();
        setViewPly(moves.length);
      } else if (e.key === 'f' || e.key === 'F') {
        e.preventDefault();
        setOrientation((prev) => (prev === 'w' ? 'b' : 'w'));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [pendingPromotion, pgnOpen, moves.length]);

  // Hata / iyi hamle özet sayıları
  const summary = useMemo(() => {
    const counts = {
      w: { great: 0, mistake: 0, blunder: 0 },
      b: { great: 0, mistake: 0, blunder: 0 },
    };
    moves.forEach((m) => {
      const ann = annotationsByPly[m.ply];
      if (ann === '!') counts[m.color].great++;
      else if (ann === '?') counts[m.color].mistake++;
      else if (ann === '??') counts[m.color].blunder++;
    });
    return counts;
  }, [moves, annotationsByPly]);

  const moveRows: Array<{ moveNumber: number; white?: MoveRecord; black?: MoveRecord }> = [];
  for (let i = 0; i < moves.length; i += 2) {
    moveRows.push({
      moveNumber: Math.floor(i / 2) + 1,
      white: moves[i],
      black: moves[i + 1],
    });
  }

  const renderAnnotationBadge = (ply: number) => {
    const ann = annotationsByPly[ply];
    if (!ann) return null;
    if (ann === '??') {
      return (
        <span
          title="Büyük Hata (??)"
          className="ml-1 rounded bg-[#4a1c1c] px-1 text-[10px] font-extrabold text-[#ff7b7b]"
        >
          ??
        </span>
      );
    }
    if (ann === '?') {
      return (
        <span
          title="Kuşkulu Hamle (?)"
          className="ml-1 rounded bg-[#423215] px-1 text-[10px] font-extrabold text-[#f2be5c]"
        >
          ?
        </span>
      );
    }
    return (
      <span
        title="İyi Hamle (!)"
        className="ml-1 rounded bg-[#18382c] px-1 text-[10px] font-extrabold text-[#5cd69a]"
      >
        !
      </span>
    );
  };

  const sidePanelHeight = Math.max(440, Math.min(boardSize, maxBoardSize));

  return (
    <main className="flex h-[calc(100vh-56px)] w-full items-center justify-center overflow-hidden px-3 py-3 sm:px-5">
      <div className="flex h-full max-h-full w-full max-w-[1320px] items-center justify-center gap-3.5">
        {/* Dikey Lichess Değerlendirme Çubuğu (Evaluation Bar) */}
        <EvalBar evaluation={currentEval} orientation={orientation} height={boardSize} />

        {/* Orta: Ayarlanabilir Analiz Tahtası (Yeşil motor oku destekli) */}
        <div className="flex shrink-0 items-center justify-center">
          <ChessBoardPanel
            fen={currentFen}
            orientation={orientation}
            turnColor={currentTurn}
            legalDests={legalDests}
            lastMove={currentLastMove}
            isInCheck={currentIsCheck}
            canInteract={true}
            isViewingHistory={false}
            viewingPly={viewPly}
            totalPlies={moves.length}
            syncVersion={syncVersion}
            boardSize={boardSize}
            minBoardSize={minBoardSize}
            maxBoardSize={maxBoardSize}
            autoShapes={autoShapes}
            pendingPromotion={pendingPromotion}
            onResizeBoard={handleResizeBoard}
            onResizeEnd={handleResizeEnd}
            onUserMove={handleUserMove}
            onSelectPromotion={(p) => {
              if (!pendingPromotion) return;
              applyExplorationMove(pendingPromotion.from, pendingPromotion.to, p);
            }}
            onCancelPromotion={() => {
              setPendingPromotion(null);
              setSyncVersion((v) => v + 1);
            }}
            onJumpToLive={() => setViewPly(moves.length)}
          />
        </div>

        {/* Sağ Panel: Motor Bilgisi, Hata Özeti, SAN Listesi & PGN Yükleyici */}
        <aside
          style={{ height: `${sidePanelHeight}px` }}
          className="hidden max-h-full w-[330px] shrink-0 flex-col overflow-hidden rounded-xl border border-[#2b2924] bg-[#1e1d1a] shadow-[0_14px_40px_rgba(0,0,0,0.45)] md:flex xl:w-[355px]"
        >
          {/* Üst: Motor Skoru ve En İyi Hamle Önerisi */}
          <div className="border-b border-[#282621] bg-[#191815] px-3.5 py-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Cpu className="h-4 w-4 text-[#d4af37]" />
                <span className="text-xs font-bold tracking-wide text-[#f2ede2] uppercase">
                  Analiz Motoru
                </span>
              </div>
              <span className="rounded-md border border-[#d4af37]/45 bg-[#262217] px-2 py-0.5 font-mono text-sm font-extrabold text-[#f4df96] tabular-nums">
                {currentEval ? formatEvalScore(currentEval) : '0.0'}
              </span>
            </div>

            <div className="mt-2 flex items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-1.5 text-[#b6b0a3]">
                <span>En iyi hamle:</span>
                {currentEval?.bestMove ? (
                  <button
                    type="button"
                    onClick={() =>
                      applyExplorationMove(
                        currentEval.bestMove!.from,
                        currentEval.bestMove!.to,
                        currentEval.bestMove!.promotion
                      )
                    }
                    title="Motorun önerdiği hamleyi tahtada oyna"
                    className="rounded border border-[#2ea043]/60 bg-[#1a2e20] px-2 py-0.5 font-mono font-bold text-[#6cd69a] hover:bg-[#23402c]"
                  >
                    {currentEval.bestMove.san}
                  </button>
                ) : (
                  <span className="font-mono text-[#7c766b]">—</span>
                )}
              </div>

              <button
                type="button"
                onClick={() => setShowBestArrow((s) => !s)}
                title={showBestArrow ? 'Yeşil motor okunu gizle' : 'Yeşil motor okunu göster'}
                className="inline-flex items-center gap-1 rounded border border-[#2f2d27] bg-[#161512] px-2 py-0.5 text-[10px] font-semibold text-[#b8b2a5] hover:border-[#d4af37]/50 hover:text-[#f2ede2]"
              >
                {showBestArrow ? (
                  <>
                    <Eye className="h-3 w-3 text-[#4caf78]" />
                    <span>Ok Açık</span>
                  </>
                ) : (
                  <>
                    <EyeOff className="h-3 w-3 text-[#847e72]" />
                    <span>Ok Kapalı</span>
                  </>
                )}
              </button>
            </div>

            {batchAnalyzing && (
              <div className="mt-2 flex items-center gap-2 text-[11px] text-[#d4af37]">
                <Loader2 className="h-3 w-3 animate-spin" />
                <span>
                  Maç analiz ediliyor... ({batchProgress.done}/{batchProgress.total})
                </span>
              </div>
            )}
          </div>

          {/* Hata & İyi Hamle Özeti (!, ?, ??) */}
          {moves.length > 0 && (
            <div className="grid grid-cols-2 gap-2 border-b border-[#282621] bg-[#171613] px-3 py-2 text-[11px]">
              <div className="rounded-md border border-[#262420] bg-[#141311] px-2 py-1.5">
                <div className="truncate font-semibold text-[#f1ece0]">♔ {whiteName}</div>
                <div className="mt-1 flex items-center gap-2 font-mono text-[10px]">
                  <span className="text-[#5cd69a]">! {summary.w.great}</span>
                  <span className="text-[#f2be5c]">? {summary.w.mistake}</span>
                  <span className="text-[#ff7b7b]">?? {summary.w.blunder}</span>
                </div>
              </div>
              <div className="rounded-md border border-[#262420] bg-[#141311] px-2 py-1.5">
                <div className="truncate font-semibold text-[#dcd5c7]">♚ {blackName}</div>
                <div className="mt-1 flex items-center gap-2 font-mono text-[10px]">
                  <span className="text-[#5cd69a]">! {summary.b.great}</span>
                  <span className="text-[#f2be5c]">? {summary.b.mistake}</span>
                  <span className="text-[#ff7b7b]">?? {summary.b.blunder}</span>
                </div>
              </div>
            </div>
          )}

          {/* Gezinme Çubuğu */}
          <div className="flex items-center justify-between border-b border-[#282621] bg-[#191815] px-2 py-1.5">
            <div className="flex items-center gap-0.5">
              <button
                type="button"
                onClick={() => setViewPly(0)}
                disabled={viewPly === 0}
                aria-label="Başlangıca git"
                className="flex h-7 w-8 items-center justify-center rounded text-[#bfb9ac] hover:bg-[#272521] hover:text-[#d4af37] disabled:opacity-30"
              >
                <ChevronFirst className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setViewPly((p) => Math.max(0, p - 1))}
                disabled={viewPly === 0}
                aria-label="Önceki hamle"
                className="flex h-7 w-8 items-center justify-center rounded text-[#bfb9ac] hover:bg-[#272521] hover:text-[#d4af37] disabled:opacity-30"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setViewPly((p) => Math.min(moves.length, p + 1))}
                disabled={viewPly >= moves.length}
                aria-label="Sonraki hamle"
                className="flex h-7 w-8 items-center justify-center rounded text-[#bfb9ac] hover:bg-[#272521] hover:text-[#d4af37] disabled:opacity-30"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setViewPly(moves.length)}
                disabled={viewPly >= moves.length}
                aria-label="Son hamleye git"
                className="flex h-7 w-8 items-center justify-center rounded text-[#bfb9ac] hover:bg-[#272521] hover:text-[#d4af37] disabled:opacity-30"
              >
                <ChevronLast className="h-4 w-4" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => setOrientation((prev) => (prev === 'w' ? 'b' : 'w'))}
              title="Tahtayı Çevir (F)"
              aria-label="Tahtayı Çevir"
              className="flex h-7 w-8 items-center justify-center rounded text-[#d4af37] hover:bg-[#272521]"
            >
              <FlipVertical2 className="h-4 w-4" />
            </button>
          </div>

          {/* Hamle Listesi (SAN + ??, ?, ! etiketleri) veya PGN Yapıştırma Kutusu */}
          {pgnOpen ? (
            <div className="flex min-h-0 flex-1 flex-col gap-2 p-3">
              <label className="text-[11px] font-semibold text-[#bfb9ac]">
                Analiz edilecek PGN metnini yapıştırın
              </label>
              <textarea
                value={pgnInput}
                onChange={(e) => setPgnInput(e.target.value)}
                placeholder="1. e4 e5 2. Nf3 Nc6 ..."
                className="min-h-0 flex-1 resize-none rounded-lg border border-[#322f28] bg-[#131210] p-2.5 font-mono text-xs text-[#f1ece0] placeholder-[#655f55] outline-none focus:border-[#d4af37]"
              />
              {pgnError && <p className="text-[11px] text-[#ef8d8d]">{pgnError}</p>}
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setPgnOpen(false);
                    setPgnError(null);
                  }}
                  className="rounded-md px-3 py-1.5 text-xs text-[#a8a296] hover:bg-[#272520]"
                >
                  Vazgeç
                </button>
                <button
                  type="button"
                  onClick={() => loadPgnString(pgnInput)}
                  className="rounded-md bg-[#d4af37] px-3.5 py-1.5 text-xs font-bold text-[#161512] hover:bg-[#e5c455]"
                >
                  Analiz Et
                </button>
              </div>
            </div>
          ) : (
            <div
              ref={moveListRef}
              className="min-h-0 flex-1 overflow-y-auto px-2 py-2 custom-scrollbar"
              aria-label="Analiz hamle listesi"
            >
              {moveRows.length === 0 ? (
                <div className="flex h-full flex-col items-center justify-center gap-2 px-4 text-center">
                  <span className="text-xs font-medium text-[#969084]">
                    Tahtada serbestçe hamle yap veya bir PGN yükle
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      loadPgnString(SAMPLE_PGN, {
                        white: 'Paul Morphy',
                        black: 'Brunswick Dükü',
                      })
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#d4af37]/45 bg-[#d4af37]/10 px-3 py-1.5 text-xs font-semibold text-[#e6c65d] hover:bg-[#d4af37]/20"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>Örnek Maç Yükle (Opera Partisi)</span>
                  </button>
                </div>
              ) : (
                <div className="space-y-0.5 font-mono text-xs">
                  {moveRows.map((row) => (
                    <div
                      key={row.moveNumber}
                      className="grid grid-cols-[30px_1fr_1fr] items-center gap-1 rounded px-1 py-0.5 odd:bg-[#23211d]/60"
                    >
                      <span className="select-none pr-1 text-right text-[11px] text-[#6d685e]">
                        {row.moveNumber}.
                      </span>
                      {row.white ? (
                        <button
                          type="button"
                          onClick={() => setViewPly(row.white!.ply)}
                          className={`flex items-center justify-between rounded px-2 py-1 text-left font-semibold transition-colors ${
                            viewPly === row.white.ply
                              ? 'bg-[#d4af37] text-[#161512]'
                              : 'text-[#ede7da] hover:bg-[#2e2b25]'
                          }`}
                        >
                          <span>{row.white.san}</span>
                          {renderAnnotationBadge(row.white.ply)}
                        </button>
                      ) : (
                        <span />
                      )}
                      {row.black ? (
                        <button
                          type="button"
                          onClick={() => setViewPly(row.black!.ply)}
                          className={`flex items-center justify-between rounded px-2 py-1 text-left font-semibold transition-colors ${
                            viewPly === row.black.ply
                              ? 'bg-[#d4af37] text-[#161512]'
                              : 'text-[#d2ccbe] hover:bg-[#2e2b25]'
                          }`}
                        >
                          <span>{row.black.san}</span>
                          {renderAnnotationBadge(row.black.ply)}
                        </button>
                      ) : (
                        <span />
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Alt Aksiyonlar */}
          <div className="flex items-center gap-2 border-t border-[#282621] bg-[#171613] px-2.5 py-2">
            <button
              type="button"
              onClick={() => setPgnOpen((o) => !o)}
              className="flex h-8 flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#322f28] bg-[#1e1d1a] text-xs font-semibold text-[#e6dfd2] hover:border-[#d4af37]/60 hover:text-[#f4df96]"
            >
              <FileText className="h-3.5 w-3.5 text-[#d4af37]" />
              <span>PGN Yükle</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setFens([INITIAL_FEN]);
                setMoves([]);
                setUcis([]);
                setViewPly(0);
                setWhiteName('Beyaz');
                setBlackName('Siyah');
                setPgnOpen(false);
                setSyncVersion((v) => v + 1);
                startBatchAnalysis([INITIAL_FEN], []);
              }}
              className="flex h-8 items-center justify-center gap-1.5 rounded-lg border border-[#322f28] bg-[#1e1d1a] px-3 text-xs font-semibold text-[#cfc8ba] hover:border-[#4c473d]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Sıfırla</span>
            </button>
          </div>
        </aside>
      </div>
    </main>
  );
};

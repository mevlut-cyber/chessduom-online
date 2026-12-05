import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Chess, type Move } from 'chess.js';
import type { DrawShape } from 'chessground/draw';
import type { Key } from 'chessground/types';
import {
  ArrowRight,
  CheckCircle2,
  Eye,
  Lightbulb,
  Puzzle,
  RotateCcw,
  Trophy,
  XCircle,
} from 'lucide-react';
import { ChessBoardPanel } from '../components/ChessBoardPanel';
import { useAuth } from '../context/AuthContext';
import { soundEngine } from '../audio/soundEngine';
import { useBoardSize } from '../hooks/useBoardSize';
import { SERVER_URL } from '../services/socket';
import {
  PUZZLE_CATEGORIES,
  TACTICAL_PUZZLES,
  type PuzzleCategory,
  type TacticalPuzzle,
} from '../data/puzzles';
import type { PendingPromotion, PlayerColor, PromotionPiece, UserAccount } from '../types/chess';
import { computeLegalDests, isPromotionMove } from '../utils/chessHelpers';

const PUZZLE_SOLVED_KEY = 'chessduom_solved_puzzles_v1';
const PUZZLE_GUEST_ELO_KEY = 'chessduom_guest_puzzle_elo_v1';

function readSolvedIds(): string[] {
  try {
    const raw = localStorage.getItem(PUZZLE_SOLVED_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? (parsed as string[]) : [];
  } catch {
    return [];
  }
}

function readGuestPuzzleElo(): number {
  try {
    const raw = localStorage.getItem(PUZZLE_GUEST_ELO_KEY);
    const n = Number(raw);
    return Number.isFinite(n) && n >= 600 ? Math.round(n) : 1500;
  } catch {
    return 1500;
  }
}

export const PuzzlesPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const requestedPuzzleId = searchParams.get('puzzle');
  const { user, applyServerUser } = useAuth();
  const { boardSize, maxBoardSize, minBoardSize, handleResizeBoard, handleResizeEnd } =
    useBoardSize();

  const [selectedCategory, setSelectedCategory] = useState<PuzzleCategory | 'Tümü'>('Tümü');
  const [solvedIds, setSolvedIds] = useState<string[]>(() => readSolvedIds());
  const [guestElo, setGuestElo] = useState<number>(() => readGuestPuzzleElo());
  const [lastDelta, setLastDelta] = useState<number | null>(null);

  const filteredPuzzles = useMemo(
    () =>
      selectedCategory === 'Tümü'
        ? TACTICAL_PUZZLES
        : TACTICAL_PUZZLES.filter((p) => p.category === selectedCategory),
    [selectedCategory]
  );

  const [currentPuzzleId, setCurrentPuzzleId] = useState<string>(() => {
    if (requestedPuzzleId && TACTICAL_PUZZLES.some((p) => p.id === requestedPuzzleId)) {
      return requestedPuzzleId;
    }
    return TACTICAL_PUZZLES[0].id;
  });
  const puzzle: TacticalPuzzle = useMemo(
    () =>
      filteredPuzzles.find((p) => p.id === currentPuzzleId) ??
      filteredPuzzles[0] ??
      TACTICAL_PUZZLES[0],
    [filteredPuzzles, currentPuzzleId]
  );

  const chessRef = useRef<Chess>(new Chess(puzzle.fen));
  const replyTimerRef = useRef<number | null>(null);
  const flashTimerRef = useRef<number | null>(null);

  const [fen, setFen] = useState<string>(puzzle.fen);
  const [stepIndex, setStepIndex] = useState<number>(0);
  const [lastMove, setLastMove] = useState<[Key, Key] | undefined>(undefined);
  const [status, setStatus] = useState<'playing' | 'wrong' | 'solved' | 'revealed'>('playing');
  const [missedCurrent, setMissedCurrent] = useState<boolean>(false);
  const [hintShown, setHintShown] = useState<boolean>(false);
  const [boardFlash, setBoardFlash] = useState<'error' | 'success' | null>(null);
  const [pendingPromotion, setPendingPromotion] = useState<PendingPromotion | null>(null);
  const [syncVersion, setSyncVersion] = useState<number>(0);

  const puzzleElo = user?.ratings.puzzle ?? guestElo;

  const triggerFlash = useCallback((kind: 'error' | 'success') => {
    if (flashTimerRef.current !== null) window.clearTimeout(flashTimerRef.current);
    setBoardFlash(kind);
    flashTimerRef.current = window.setTimeout(() => setBoardFlash(null), 500);
  }, []);

  const loadPuzzle = useCallback((target: TacticalPuzzle) => {
    if (replyTimerRef.current !== null) {
      window.clearTimeout(replyTimerRef.current);
      replyTimerRef.current = null;
    }
    chessRef.current = new Chess(target.fen);
    setCurrentPuzzleId(target.id);
    setFen(target.fen);
    setStepIndex(0);
    setLastMove(undefined);
    setStatus('playing');
    setMissedCurrent(false);
    setHintShown(false);
    setPendingPromotion(null);
    setBoardFlash(null);
    setSyncVersion((v) => v + 1);
  }, []);

  // URL'deki ?puzzle=<id> parametresi değiştiğinde o bulmacayı doğrudan aç
  useEffect(() => {
    if (!requestedPuzzleId) return;
    const found = TACTICAL_PUZZLES.find((p) => p.id === requestedPuzzleId);
    if (found && found.id !== currentPuzzleId) {
      setSelectedCategory('Tümü');
      loadPuzzle(found);
    }
  }, [requestedPuzzleId, currentPuzzleId, loadPuzzle]);

  // Kategori değiştiğinde aktif bulmaca o kategoride değilse ilkine geç
  useEffect(() => {
    if (!filteredPuzzles.some((p) => p.id === currentPuzzleId) && filteredPuzzles[0]) {
      loadPuzzle(filteredPuzzles[0]);
    }
  }, [filteredPuzzles, currentPuzzleId, loadPuzzle]);

  useEffect(() => {
    return () => {
      if (replyTimerRef.current !== null) window.clearTimeout(replyTimerRef.current);
      if (flashTimerRef.current !== null) window.clearTimeout(flashTimerRef.current);
    };
  }, []);

  const updatePuzzleElo = useCallback(
    async (solved: boolean, targetRating: number) => {
      if (user) {
        try {
          const resp = await fetch(`${SERVER_URL}/api/puzzles/result`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              username: user.username,
              puzzleRating: targetRating,
              solved,
            }),
          });
          const data = (await resp.json()) as {
            ok?: boolean;
            user?: UserAccount;
            delta?: number;
          };
          if (data.ok && data.user) {
            applyServerUser(data.user);
            setLastDelta(data.delta ?? 0);
            return;
          }
        } catch {
          // Sunucu çevrimdışıysa yerel hesapla
        }
      }

      const expected = 1 / (1 + Math.pow(10, (targetRating - puzzleElo) / 400));
      const delta = Math.round(28 * ((solved ? 1 : 0) - expected));
      const next = Math.max(600, puzzleElo + delta);
      setGuestElo(next);
      setLastDelta(next - puzzleElo);
      try {
        localStorage.setItem(PUZZLE_GUEST_ELO_KEY, String(next));
      } catch {
        // yoksay
      }
    },
    [user, applyServerUser, puzzleElo]
  );

  const markSolved = useCallback(
    (id: string) => {
      setSolvedIds((prev) => {
        if (prev.includes(id)) return prev;
        const next = [...prev, id];
        try {
          localStorage.setItem(PUZZLE_SOLVED_KEY, JSON.stringify(next));
        } catch {
          // yoksay
        }
        return next;
      });
    },
    []
  );

  const playerColor: PlayerColor = useMemo(() => {
    const start = new Chess(puzzle.fen);
    return start.turn() as PlayerColor;
  }, [puzzle.fen]);

  const currentChess = chessRef.current;
  const currentTurn = currentChess.turn() as PlayerColor;
  const isPlayerTurn =
    (status === 'playing' || status === 'wrong') &&
    stepIndex < puzzle.solution.length &&
    stepIndex % 2 === 0;

  const legalDests = useMemo(() => {
    void fen;
    void syncVersion;
    if (!isPlayerTurn) return new Map<Key, Key[]>();
    return computeLegalDests(chessRef.current);
  }, [fen, syncVersion, isPlayerTurn]);

  const attemptMove = useCallback(
    (from: string, to: string, promotion?: PromotionPiece) => {
      if (!isPlayerTurn) {
        setSyncVersion((v) => v + 1);
        return;
      }

      const expectedUci = puzzle.solution[stepIndex];
      const playedUci = `${from}${to}${promotion ?? ''}`;

      // Doğru hamle mi (veya pozisyonda doğrudan mat eden başka bir hamle mi)?
      let isCorrect = playedUci === expectedUci;
      if (!isCorrect && stepIndex === puzzle.solution.length - 1) {
        const test = new Chess(chessRef.current.fen());
        try {
          const mv = test.move({ from, to, promotion });
          if (mv && test.isCheckmate()) isCorrect = true;
        } catch {
          // yoksay
        }
      }

      if (!isCorrect) {
        setStatus('wrong');
        triggerFlash('error');
        soundEngine.playMove();
        if (!missedCurrent) {
          setMissedCurrent(true);
          void updatePuzzleElo(false, puzzle.rating);
        }
        setSyncVersion((v) => v + 1);
        return;
      }

      // Doğru hamleyi uygula
      const chess = chessRef.current;
      const done = chess.move({ from, to, promotion });
      if (!done) {
        setSyncVersion((v) => v + 1);
        return;
      }

      const nextStep = stepIndex + 1;
      setFen(chess.fen());
      setLastMove([done.from as Key, done.to as Key]);
      setStepIndex(nextStep);
      setHintShown(false);
      setPendingPromotion(null);
      setSyncVersion((v) => v + 1);

      if (nextStep >= puzzle.solution.length || chess.isCheckmate()) {
        setStatus('solved');
        triggerFlash('success');
        soundEngine.playGameEnd('win');
        markSolved(puzzle.id);
        if (!missedCurrent) {
          void updatePuzzleElo(true, puzzle.rating);
        }
        return;
      }

      // Ses ve rakibin otomatik yanıtı
      if (chess.isCheck()) soundEngine.playCheck();
      else if (done.captured) soundEngine.playCapture();
      else soundEngine.playMove();
      setStatus('playing');

      const replyUci = puzzle.solution[nextStep];
      replyTimerRef.current = window.setTimeout(() => {
        const reply = chess.move({
          from: replyUci.slice(0, 2),
          to: replyUci.slice(2, 4),
          promotion: replyUci[4] as PromotionPiece | undefined,
        });
        if (!reply) return;
        setFen(chess.fen());
        setLastMove([reply.from as Key, reply.to as Key]);
        setStepIndex(nextStep + 1);
        setSyncVersion((v) => v + 1);
        if (chess.isCheck()) soundEngine.playCheck();
        else if (reply.captured) soundEngine.playCapture();
        else soundEngine.playMove();
      }, 340);
    },
    [
      isPlayerTurn,
      puzzle,
      stepIndex,
      missedCurrent,
      triggerFlash,
      updatePuzzleElo,
      markSolved,
    ]
  );

  const handleUserMove = useCallback(
    (from: Key, to: Key) => {
      if (!isPlayerTurn) {
        setSyncVersion((v) => v + 1);
        return;
      }
      if (isPromotionMove(chessRef.current, from, to)) {
        const legalPromos = (chessRef.current.moves({ verbose: true }) as Move[]).filter(
          (m) => m.from === from && m.to === to && Boolean(m.promotion)
        );
        if (legalPromos.length > 0) {
          setPendingPromotion({ from, to, color: chessRef.current.turn() as PlayerColor });
          return;
        }
      }
      attemptMove(from, to);
    },
    [isPlayerTurn, attemptMove]
  );

  const handleRevealSolution = () => {
    if (status === 'solved') return;
    if (!missedCurrent) {
      setMissedCurrent(true);
      void updatePuzzleElo(false, puzzle.rating);
    }
    setHintShown(true);
    setStatus('revealed');
  };

  const handleNextPuzzle = () => {
    const idx = filteredPuzzles.findIndex((p) => p.id === puzzle.id);
    const next = filteredPuzzles[(idx + 1) % filteredPuzzles.length];
    if (next) loadPuzzle(next);
  };

  // İpucu yeşil oku
  const autoShapes = useMemo<DrawShape[]>(() => {
    if (!hintShown || stepIndex >= puzzle.solution.length) return [];
    const uci = puzzle.solution[stepIndex];
    if (!uci) return [];
    return [
      {
        orig: uci.slice(0, 2) as Key,
        dest: uci.slice(2, 4) as Key,
        brush: 'green',
      },
    ];
  }, [hintShown, stepIndex, puzzle.solution]);

  const sidePanelHeight = Math.max(440, Math.min(boardSize, maxBoardSize));

  return (
    <main className="flex h-[calc(100vh-56px)] w-full items-center justify-center overflow-hidden px-3 py-3 sm:px-5">
      <div className="flex h-full max-h-full w-full max-w-[1380px] items-center justify-center gap-4">
        {/* Sol Sütun: Bulmaca Elo + Kategoriler + Bulmaca Listesi */}
        <aside
          style={{ height: `${sidePanelHeight}px` }}
          className="hidden max-h-full w-[265px] shrink-0 flex-col overflow-hidden rounded-xl border border-[#2b2924] bg-[#1e1d1a] shadow-[0_14px_40px_rgba(0,0,0,0.45)] lg:flex xl:w-[280px]"
        >
          {/* Bulmaca Elo Kartı */}
          <div className="border-b border-[#282621] bg-[#191815] px-3.5 py-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <Puzzle className="h-4 w-4 text-[#d4af37]" />
                <span className="text-xs font-bold tracking-wide text-[#f2ede2] uppercase">
                  Bulmaca Elo
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="font-mono text-lg font-extrabold text-[#d4af37] tabular-nums">
                  {puzzleElo}
                </span>
                {lastDelta !== null && lastDelta !== 0 && (
                  <span
                    className={`font-mono text-[11px] font-bold ${
                      lastDelta > 0 ? 'text-[#5cc489]' : 'text-[#ef8d8d]'
                    }`}
                  >
                    {lastDelta > 0 ? `+${lastDelta}` : lastDelta}
                  </span>
                )}
              </div>
            </div>
            <div className="mt-1 text-[11px] text-[#847e72]">
              Çözülen: <strong className="text-[#dcd5c7]">{solvedIds.length}</strong> /{' '}
              {TACTICAL_PUZZLES.length} bulmaca
            </div>
          </div>

          {/* Kategori Filtreleri */}
          <div className="flex flex-wrap gap-1 border-b border-[#282621] bg-[#171613] p-2">
            {(['Tümü', ...PUZZLE_CATEGORIES] as const).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`rounded-md px-2 py-1 text-[10px] font-semibold transition-colors ${
                  selectedCategory === cat
                    ? 'bg-[#d4af37] text-[#161512]'
                    : 'border border-[#2b2924] bg-[#1e1d1a] text-[#a8a296] hover:text-[#f2ede2]'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          {/* Bulmaca Listesi */}
          <div className="min-h-0 flex-1 overflow-y-auto py-1 custom-scrollbar">
            {filteredPuzzles.map((item, idx) => {
              const active = item.id === puzzle.id;
              const done = solvedIds.includes(item.id);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => loadPuzzle(item)}
                  className={`flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs transition-colors ${
                    active
                      ? 'border-l-2 border-[#d4af37] bg-[#26231c] text-[#f6f1e4]'
                      : 'border-l-2 border-transparent text-[#cfc8ba] hover:bg-[#22201c]'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2">
                    {done ? (
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#5cc489]" />
                    ) : (
                      <span className="w-4 shrink-0 font-mono text-[10px] text-[#7c766b]">
                        {idx + 1}.
                      </span>
                    )}
                    <div className="min-w-0">
                      <div className="truncate font-semibold">{item.title}</div>
                      <div className="text-[10px] text-[#847e72]">{item.category}</div>
                    </div>
                  </div>
                  <span className="shrink-0 font-mono text-[10px] font-bold text-[#d4af37]">
                    {item.rating}
                  </span>
                </button>
              );
            })}
          </div>
        </aside>

        {/* Orta Sütun: Etkileşimli Bulmaca Tahtası */}
        <div className="flex shrink-0 items-center justify-center">
          <ChessBoardPanel
            fen={fen}
            orientation={playerColor}
            turnColor={currentTurn}
            legalDests={legalDests}
            lastMove={lastMove}
            isInCheck={currentChess.isCheck()}
            canInteract={isPlayerTurn}
            isViewingHistory={false}
            viewingPly={stepIndex}
            totalPlies={puzzle.solution.length}
            syncVersion={syncVersion}
            boardSize={boardSize}
            minBoardSize={minBoardSize}
            maxBoardSize={maxBoardSize}
            autoShapes={autoShapes}
            boardFlash={boardFlash}
            pendingPromotion={pendingPromotion}
            onResizeBoard={handleResizeBoard}
            onResizeEnd={handleResizeEnd}
            onUserMove={handleUserMove}
            onSelectPromotion={(piece) => {
              if (!pendingPromotion) return;
              attemptMove(pendingPromotion.from, pendingPromotion.to, piece);
            }}
            onCancelPromotion={() => {
              setPendingPromotion(null);
              setSyncVersion((v) => v + 1);
            }}
            onJumpToLive={() => {}}
          />
        </div>

        {/* Sağ Sütun: Aktif Bulmaca Durumu, İpucu ve Kontroller */}
        <aside
          style={{ height: `${sidePanelHeight}px` }}
          className="hidden max-h-full w-[290px] shrink-0 flex-col justify-between overflow-hidden rounded-xl border border-[#2b2924] bg-[#1e1d1a] p-4 shadow-[0_14px_40px_rgba(0,0,0,0.45)] md:flex xl:w-[308px]"
        >
          <div className="space-y-4">
            <div>
              <span className="inline-block rounded border border-[#d4af37]/40 bg-[#d4af37]/12 px-2 py-0.5 text-[10px] font-bold text-[#e5c458]">
                {puzzle.category} • {puzzle.rating} Elo
              </span>
              <h1 className="mt-2 text-base font-bold text-[#f4efe4]">{puzzle.title}</h1>
              <p className="mt-1 text-xs text-[#9c968a]">
                Hamle sırası:{' '}
                <strong className="text-[#f1ece0]">
                  {playerColor === 'w' ? 'Beyaz oynar ve kazanır' : 'Siyah oynar ve kazanır'}
                </strong>
              </p>
            </div>

            {/* Durum Kartı */}
            {status === 'solved' ? (
              <div className="rounded-xl border border-[#386b4d] bg-[#192e22] p-3.5 text-center">
                <Trophy className="mx-auto h-6 w-6 text-[#d4af37]" />
                <div className="mt-1.5 text-sm font-bold text-[#7be0a7]">Bulmaca Çözüldü!</div>
                <p className="mt-0.5 text-xs text-[#b8d8c5]">
                  Harika taktik görüş! Sıradaki bulmacaya geçebilirsin.
                </p>
              </div>
            ) : status === 'wrong' ? (
              <div className="rounded-xl border border-[#7a3333] bg-[#2e1919] p-3">
                <div className="flex items-center gap-2 text-xs font-bold text-[#ff9b9b]">
                  <XCircle className="h-4 w-4 shrink-0" />
                  <span>Yanlış hamle, tekrar dene!</span>
                </div>
                <p className="mt-1 text-[11px] text-[#d6a3a3]">
                  Zorlanıyorsan aşağıdan ipucu oku alabilirsin.
                </p>
              </div>
            ) : status === 'revealed' ? (
              <div className="rounded-xl border border-[#d4af37]/45 bg-[#252116] p-3 text-xs text-[#f2df9a]">
                Doğru hamle tahtada <strong>yeşil ok</strong> ile gösterildi — hamleyi oynayarak
                devam et.
              </div>
            ) : (
              <div className="rounded-xl border border-[#2b2924] bg-[#161512] p-3 text-xs text-[#b6b0a3]">
                En keskin zorlayıcı hamleyi bul. (Adım:{' '}
                <strong className="font-mono text-[#d4af37]">
                  {Math.floor(stepIndex / 2) + 1}/{Math.ceil(puzzle.solution.length / 2)}
                </strong>
                )
              </div>
            )}

            {/* İpucu Metni */}
            {hintShown && (
              <div className="rounded-lg border border-[#2ea043]/45 bg-[#16271c] p-3 text-xs leading-relaxed text-[#b7e4c7]">
                <span className="font-bold text-[#6cd69a]">İpucu: </span>
                {puzzle.hintText}
              </div>
            )}
          </div>

          {/* Alt Butonlar */}
          <div className="space-y-2 border-t border-[#282621] pt-3">
            {status === 'solved' ? (
              <button
                type="button"
                onClick={handleNextPuzzle}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#d4af37] py-2.5 text-xs font-bold text-[#161512] transition-colors hover:bg-[#e5c455]"
              >
                <span>Sıradaki Bulmaca</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setHintShown(true)}
                  className="flex items-center justify-center gap-1.5 rounded-lg border border-[#d4af37]/45 bg-[#d4af37]/10 py-2 text-xs font-semibold text-[#e6c65d] hover:bg-[#d4af37]/20"
                >
                  <Lightbulb className="h-3.5 w-3.5" />
                  <span>İpucu</span>
                </button>
                <button
                  type="button"
                  onClick={handleRevealSolution}
                  className="flex items-center justify-center gap-1.5 rounded-lg border border-[#322f28] bg-[#161512] py-2 text-xs font-semibold text-[#cfc8ba] hover:border-[#4b473e]"
                >
                  <Eye className="h-3.5 w-3.5" />
                  <span>Çözümü Göster</span>
                </button>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => loadPuzzle(puzzle)}
                className="flex items-center justify-center gap-1.5 rounded-lg border border-[#2f2d27] bg-[#161512] py-2 text-xs font-semibold text-[#b8b2a5] hover:text-[#f2ede2]"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Tekrarla</span>
              </button>
              <button
                type="button"
                onClick={handleNextPuzzle}
                className="flex items-center justify-center gap-1.5 rounded-lg border border-[#2f2d27] bg-[#161512] py-2 text-xs font-semibold text-[#b8b2a5] hover:border-[#d4af37]/50 hover:text-[#f2ede2]"
              >
                <span>Sonraki</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </aside>
      </div>
    </main>
  );
};

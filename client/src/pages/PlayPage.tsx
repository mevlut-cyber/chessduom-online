import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Chess, type Move } from 'chess.js';
import type { Key } from 'chessground/types';
import {
  Bot,
  ChevronFirst,
  ChevronLast,
  ChevronLeft,
  ChevronRight,
  Flag,
  FlipVertical2,
  Home,
  Loader2,
  Microscope,
  RotateCcw,
} from 'lucide-react';
import { soundEngine } from '../audio/soundEngine';
import { computeBestAiMove, type AiMoveResult } from '../engine/aiEngine';
import type { AiWorkerRequest, AiWorkerResponse } from '../engine/aiWorker';
import { ChessBoardPanel } from '../components/ChessBoardPanel';
import { MatchChatPanel } from '../components/MatchChatPanel';
import { MIN_BOARD_SIZE, useBoardSize } from '../hooks/useBoardSize';
import { useAuth } from '../context/AuthContext';
import {
  createChatMessage,
  getBotGameEndMessage,
  getBotMoveReaction,
  getBotOpeningMessage,
  getBotReplyToUserChat,
  type MatchChatMessage,
} from '../services/matchChatService';
import {
  DEFAULT_TIME_CONTROL,
  DIFFICULTY_CONFIGS,
  type GameResult,
  type MoveRecord,
  type PendingPromotion,
  type PieceType,
  type PlayerColor,
  type PlayRouteConfig,
  type PromotionPiece,
} from '../types/chess';
import {
  calculateMaterialFromFen,
  colorNameTr,
  computeLegalDests,
  evaluateGameResult,
  formatClockMs,
  isPromotionMove,
} from '../utils/chessHelpers';

const INITIAL_FEN = new Chess().fen();

const FALLBACK_CONFIG: PlayRouteConfig = {
  mode: 'ai',
  difficulty: 2,
  playerSide: 'w',
  timeControl: DEFAULT_TIME_CONTROL,
  whiteName: 'Oyuncu 1',
  blackName: 'Oyuncu 2',
  autoFlipLocal: false,
};

function resolveHumanColor(side: PlayRouteConfig['playerSide']): PlayerColor {
  if (side === 'w' || side === 'b') return side;
  return Math.random() < 0.5 ? 'w' : 'b';
}

function createInitialChat(cfg: PlayRouteConfig): MatchChatMessage[] {
  const sysText =
    cfg.mode === 'ai'
      ? `Maç başladı • ${cfg.timeControl.label} ${cfg.timeControl.category} (Seviye ${cfg.difficulty})`
      : `2 Kişilik maç başladı • ${cfg.timeControl.label} ${cfg.timeControl.category}`;

  const msgs: MatchChatMessage[] = [createChatMessage('Sistem', 'system', sysText)];
  if (cfg.mode === 'ai') {
    msgs.push(
      createChatMessage(
        `ChessDuoM Bot (Sv.${cfg.difficulty})`,
        'opponent',
        getBotOpeningMessage(cfg.difficulty)
      )
    );
  }
  return msgs;
}

export const PlayPage: React.FC = () => {
  const location = useLocation();
  const { user, recordMatch } = useAuth();

  const initialRouteConfig = useMemo<PlayRouteConfig>(() => {
    const st = location.state as Partial<PlayRouteConfig> | null;
    if (!st || !st.timeControl) return FALLBACK_CONFIG;
    return {
      mode: st.mode ?? 'ai',
      difficulty: st.difficulty ?? 2,
      playerSide: st.playerSide ?? 'w',
      timeControl: st.timeControl,
      whiteName: st.whiteName ?? 'Oyuncu 1',
      blackName: st.blackName ?? 'Oyuncu 2',
      autoFlipLocal: st.autoFlipLocal ?? false,
    };
  }, [location.state]);

  const chessRef = useRef<Chess>(new Chess());
  const workerRef = useRef<Worker | null>(null);
  const aiRequestIdRef = useRef<number>(0);
  const aiDelayTimerRef = useRef<number | null>(null);
  const chatTimersRef = useRef<number[]>([]);
  const lowTimeWarnedRef = useRef<{ w: boolean; b: boolean }>({ w: false, b: false });
  const savedMatchRef = useRef<boolean>(false);
  const moveListRef = useRef<HTMLDivElement | null>(null);

  // Dinamik ve ekran yüksekliğine duyarlı tahta boyutu (ortak hook)
  const { boardSize, maxBoardSize, handleResizeBoard, handleResizeEnd } = useBoardSize();

  const [config, setConfig] = useState<PlayRouteConfig>(initialRouteConfig);
  const [humanColor, setHumanColor] = useState<PlayerColor>(() =>
    initialRouteConfig.mode === 'ai' ? resolveHumanColor(initialRouteConfig.playerSide) : 'w'
  );
  const [orientation, setOrientation] = useState<PlayerColor>(() => humanColor);

  const [moves, setMoves] = useState<MoveRecord[]>([]);
  const [viewPly, setViewPly] = useState<number>(0);
  const [syncVersion, setSyncVersion] = useState<number>(0);

  const [chatMessages, setChatMessages] = useState<MatchChatMessage[]>(() =>
    createInitialChat(initialRouteConfig)
  );

  const [gameResult, setGameResult] = useState<GameResult | null>(null);
  const [savedEloDelta, setSavedEloDelta] = useState<number | null>(null);
  const [pendingPromotion, setPendingPromotion] = useState<PendingPromotion | null>(null);
  const [isAiThinking, setIsAiThinking] = useState<boolean>(false);
  const [confirmResign, setConfirmResign] = useState<boolean>(false);

  const initialMs = initialRouteConfig.timeControl.initialSeconds * 1000;
  const [whiteTimeMs, setWhiteTimeMs] = useState<number>(initialMs);
  const [blackTimeMs, setBlackTimeMs] = useState<number>(initialMs);
  const whiteTimeRef = useRef<number>(initialMs);
  const blackTimeRef = useRef<number>(initialMs);
  const [clockRunning, setClockRunning] = useState<boolean>(false);

  const clearChatTimers = useCallback(() => {
    chatTimersRef.current.forEach((id) => window.clearTimeout(id));
    chatTimersRef.current = [];
  }, []);

  useEffect(() => clearChatTimers, [clearChatTimers]);

  const scheduleBotChat = useCallback((botName: string, text: string, delayMs: number) => {
    const id = window.setTimeout(() => {
      setChatMessages((prev) => [...prev, createChatMessage(botName, 'opponent', text)]);
    }, delayMs);
    chatTimersRef.current.push(id);
  }, []);

  const isUnlimited = config.timeControl.initialSeconds === 0;
  const isViewingHistory = viewPly < moves.length;

  const liveFen = moves.length === 0 ? INITIAL_FEN : moves[moves.length - 1].fen;
  const displayedFen = viewPly === 0 ? INITIAL_FEN : moves[viewPly - 1].fen;
  const displayedLastMove = useMemo<[Key, Key] | undefined>(() => {
    if (viewPly === 0) return undefined;
    const rec = moves[viewPly - 1];
    return [rec.from as Key, rec.to as Key];
  }, [moves, viewPly]);

  const liveTurn: PlayerColor = chessRef.current.turn();
  const displayedTurn: PlayerColor = useMemo(() => {
    if (viewPly === moves.length) return liveTurn;
    return viewPly % 2 === 0 ? 'w' : 'b';
  }, [viewPly, moves.length, liveTurn]);

  const displayedIsInCheck = useMemo(() => {
    if (viewPly === 0) return false;
    return moves[viewPly - 1].isCheck;
  }, [moves, viewPly]);

  const legalDests = useMemo(() => {
    if (isViewingHistory || gameResult) return new Map<Key, Key[]>();
    void liveFen;
    void syncVersion;
    return computeLegalDests(chessRef.current);
  }, [isViewingHistory, gameResult, liveFen, syncVersion]);

  const material = useMemo(() => calculateMaterialFromFen(displayedFen), [displayedFen]);

  const canInteract = useMemo(() => {
    if (gameResult || isViewingHistory || isAiThinking || pendingPromotion) {
      return false;
    }
    if (config.mode === 'ai' && liveTurn !== humanColor) {
      return false;
    }
    return true;
  }, [gameResult, isViewingHistory, isAiThinking, pendingPromotion, config.mode, liveTurn, humanColor]);

  const cancelPendingAi = useCallback(() => {
    aiRequestIdRef.current += 1;
    if (aiDelayTimerRef.current !== null) {
      window.clearTimeout(aiDelayTimerRef.current);
      aiDelayTimerRef.current = null;
    }
    setIsAiThinking(false);
  }, []);

  const resetMatch = useCallback(
    (nextCfg: PlayRouteConfig) => {
      cancelPendingAi();
      clearChatTimers();
      chessRef.current = new Chess();
      savedMatchRef.current = false;

      const resolvedHuman = nextCfg.mode === 'ai' ? resolveHumanColor(nextCfg.playerSide) : 'w';
      const ms = nextCfg.timeControl.initialSeconds * 1000;

      setConfig(nextCfg);
      setHumanColor(resolvedHuman);
      setOrientation(resolvedHuman);
      setMoves([]);
      setViewPly(0);
      setChatMessages(createInitialChat(nextCfg));
      setGameResult(null);
      setSavedEloDelta(null);
      setPendingPromotion(null);
      setConfirmResign(false);
      setClockRunning(false);
      whiteTimeRef.current = ms;
      blackTimeRef.current = ms;
      setWhiteTimeMs(ms);
      setBlackTimeMs(ms);
      lowTimeWarnedRef.current = { w: false, b: false };
      setSyncVersion((v) => v + 1);
      soundEngine.playGameStart();
    },
    [cancelPendingAi, clearChatTimers]
  );

  const routeKeyRef = useRef<string>(location.key);
  useEffect(() => {
    if (routeKeyRef.current !== location.key) {
      routeKeyRef.current = location.key;
      resetMatch(initialRouteConfig);
    }
  }, [location.key, initialRouteConfig, resetMatch]);

  const persistFinishedMatch = useCallback(
    (result: GameResult, totalPlies: number) => {
      if (savedMatchRef.current) return;
      savedMatchRef.current = true;

      const botCfg = DIFFICULTY_CONFIGS[config.difficulty];
      const playerSide: PlayerColor = config.mode === 'ai' ? humanColor : 'w';
      const botColor: PlayerColor = playerSide === 'w' ? 'b' : 'w';
      const outcome: 'win' | 'loss' | 'draw' =
        result.winner === 'draw' || result.winner === null
          ? 'draw'
          : result.winner === playerSide
            ? 'win'
            : 'loss';

      const opponentName =
        config.mode === 'ai'
          ? `ChessDuoM Bot (Sv.${config.difficulty})`
          : config.blackName || 'Oyuncu 2';
      const opponentElo = config.mode === 'ai' ? botCfg.elo : 1500;
      const playerName = user?.username ?? config.whiteName ?? 'Misafir Oyuncu';
      const whiteHeader = playerSide === 'w' ? playerName : opponentName;
      const blackHeader = playerSide === 'b' ? playerName : opponentName;
      const pgnResult =
        result.winner === 'w' ? '1-0' : result.winner === 'b' ? '0-1' : '1/2-1/2';
      const now = new Date();
      const dateStr = `${now.getFullYear()}.${String(now.getMonth() + 1).padStart(2, '0')}.${String(now.getDate()).padStart(2, '0')}`;

      chessRef.current.setHeader('Event', `ChessDuoM ${config.timeControl.category}`);
      chessRef.current.setHeader('Site', 'ChessDuoM Arena');
      chessRef.current.setHeader('Date', dateStr);
      chessRef.current.setHeader('White', whiteHeader);
      chessRef.current.setHeader('Black', blackHeader);
      chessRef.current.setHeader('Result', pgnResult);
      chessRef.current.setHeader('TimeControl', config.timeControl.label);

      const entry = recordMatch({
        mode: config.mode,
        timeControlLabel: config.timeControl.label,
        category: config.timeControl.category,
        ratingCategory: config.timeControl.ratingCategory,
        playerColor: playerSide,
        opponentName,
        opponentElo,
        outcome,
        reason: result.reason,
        moveCount: Math.ceil(totalPlies / 2),
        pgn: chessRef.current.pgn(),
      });

      setSavedEloDelta(entry.eloDelta);

      // Maç sonu sistem ve bot sohbet mesajları
      setChatMessages((prev) => [
        ...prev,
        createChatMessage('Sistem', 'system', `${result.reason} — ${result.detail}`),
      ]);
      if (config.mode === 'ai') {
        scheduleBotChat(opponentName, getBotGameEndMessage(result, botColor), 450);
      }
    },
    [config, humanColor, recordMatch, user?.username, scheduleBotChat]
  );

  const commitMove = useCallback(
    (from: string, to: string, promotion?: PromotionPiece): boolean => {
      const chess = chessRef.current;
      let executed: Move | null = null;
      try {
        executed = chess.move({ from, to, promotion });
      } catch {
        return false;
      }
      if (!executed) return false;

      const movedColor = executed.color as PlayerColor;
      const nextFen = chess.fen();
      const inCheck = chess.isCheck();
      const isCheckmate = chess.isCheckmate();
      const nextPly = moves.length + 1;

      const record: MoveRecord = {
        ply: nextPly,
        moveNumber: Math.floor(moves.length / 2) + 1,
        color: movedColor,
        san: executed.san,
        from: executed.from,
        to: executed.to,
        fen: nextFen,
        captured: executed.captured as PieceType | undefined,
        promotion: executed.promotion as PromotionPiece | undefined,
        flags: executed.flags,
        isCheck: inCheck,
        isCheckmate,
      };

      const nextResult = evaluateGameResult(chess);

      setMoves((prev) => {
        const updated = [...prev, record];
        setViewPly(updated.length);
        return updated;
      });
      setPendingPromotion(null);
      setConfirmResign(false);
      setSyncVersion((v) => v + 1);

      if (!isUnlimited) {
        const incMs = config.timeControl.incrementSeconds * 1000;
        if (clockRunning && incMs > 0) {
          if (movedColor === 'w') {
            whiteTimeRef.current += incMs;
            setWhiteTimeMs(whiteTimeRef.current);
          } else {
            blackTimeRef.current += incMs;
            setBlackTimeMs(blackTimeRef.current);
          }
        }
        setClockRunning(!nextResult);
      }

      if (config.mode === 'local' && config.autoFlipLocal && !nextResult) {
        setOrientation(chess.turn() as PlayerColor);
      }

      if (nextResult) {
        setGameResult(nextResult);
        persistFinishedMatch(nextResult, nextPly);
        if (nextResult.winner === 'draw') {
          soundEngine.playGameEnd('draw');
        } else if (config.mode === 'ai') {
          soundEngine.playGameEnd(nextResult.winner === humanColor ? 'win' : 'loss');
        } else {
          soundEngine.playGameEnd('win');
        }
      } else {
        if (inCheck) {
          soundEngine.playCheck();
        } else if (executed.promotion) {
          soundEngine.playPromote();
        } else if (executed.flags.includes('k') || executed.flags.includes('q')) {
          soundEngine.playCastle();
        } else if (executed.captured) {
          soundEngine.playCapture();
        } else {
          soundEngine.playMove();
        }

        // Yapay zeka modunda anlamlı hamle anlarında (taş alma, şah, rok, terfi) sohbet tepkisi
        if (config.mode === 'ai') {
          const botColor: PlayerColor = humanColor === 'w' ? 'b' : 'w';
          const reaction = getBotMoveReaction(record, botColor);
          if (reaction) {
            scheduleBotChat(`ChessDuoM Bot (Sv.${config.difficulty})`, reaction, 320);
          }
        }
      }

      return true;
    },
    [
      moves.length,
      isUnlimited,
      config.timeControl.incrementSeconds,
      config.mode,
      config.difficulty,
      config.autoFlipLocal,
      clockRunning,
      humanColor,
      persistFinishedMatch,
      scheduleBotChat,
    ]
  );

  const commitMoveRef = useRef(commitMove);
  useEffect(() => {
    commitMoveRef.current = commitMove;
  }, [commitMove]);

  const persistRef = useRef(persistFinishedMatch);
  useEffect(() => {
    persistRef.current = persistFinishedMatch;
  }, [persistFinishedMatch]);

  // Yapay Zeka Web Worker
  useEffect(() => {
    let worker: Worker | null = null;
    try {
      worker = new Worker(new URL('../engine/aiWorker.ts', import.meta.url), {
        type: 'module',
      });
    } catch {
      worker = null;
    }
    workerRef.current = worker;

    return () => {
      if (aiDelayTimerRef.current !== null) {
        window.clearTimeout(aiDelayTimerRef.current);
      }
      worker?.terminate();
      workerRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (config.mode !== 'ai' || gameResult || pendingPromotion) return;
    if (liveTurn === humanColor) return;

    const requestId = ++aiRequestIdRef.current;
    const targetFen = chessRef.current.fen();
    const startedAt = performance.now();
    const minThinkMs = config.difficulty <= 2 ? 260 : 180;

    setIsAiThinking(true);

    const applyAiResult = (result: AiMoveResult | null) => {
      if (aiRequestIdRef.current !== requestId) return;
      const elapsed = performance.now() - startedAt;
      const waitMs = Math.max(0, minThinkMs - elapsed);

      aiDelayTimerRef.current = window.setTimeout(() => {
        if (aiRequestIdRef.current !== requestId) return;
        setIsAiThinking(false);
        if (result) {
          commitMoveRef.current(result.from, result.to, result.promotion);
        }
      }, waitMs);
    };

    const worker = workerRef.current;
    if (worker) {
      const handleMessage = (event: MessageEvent<AiWorkerResponse>) => {
        if (event.data.requestId !== requestId) return;
        worker.removeEventListener('message', handleMessage);
        applyAiResult(event.data.result);
      };
      worker.addEventListener('message', handleMessage);

      const payload: AiWorkerRequest = {
        requestId,
        fen: targetFen,
        difficulty: config.difficulty,
      };
      worker.postMessage(payload);

      return () => {
        worker.removeEventListener('message', handleMessage);
      };
    }

    const fallbackTimer = window.setTimeout(() => {
      if (aiRequestIdRef.current !== requestId) return;
      const result = computeBestAiMove(targetFen, config.difficulty);
      applyAiResult(result);
    }, 50);

    return () => window.clearTimeout(fallbackTimer);
  }, [config.mode, config.difficulty, gameResult, pendingPromotion, liveTurn, humanColor, liveFen]);

  // Milisaniye hassasiyetli satranç saati
  const movesLenRef = useRef(moves.length);
  useEffect(() => {
    movesLenRef.current = moves.length;
  }, [moves.length]);

  useEffect(() => {
    if (isUnlimited || !clockRunning || gameResult) return;

    let lastTick = performance.now();
    const timer = window.setInterval(() => {
      const now = performance.now();
      const delta = now - lastTick;
      lastTick = now;

      const activeTurn = chessRef.current.turn() as PlayerColor;
      if (activeTurn === 'w') {
        const prev = whiteTimeRef.current;
        const next = Math.max(0, prev - delta);
        whiteTimeRef.current = next;
        setWhiteTimeMs(next);

        if (next <= 10_000 && next > 0 && !lowTimeWarnedRef.current.w) {
          lowTimeWarnedRef.current.w = true;
          soundEngine.playLowTime();
        }
        if (next === 0 && prev > 0) {
          cancelPendingAi();
          setClockRunning(false);
          const timeoutRes: GameResult = {
            status: 'timeout',
            winner: 'b',
            reason: 'Süre Doldu',
            detail: 'Beyazın süresi tükendi — Siyah kazandı',
          };
          setGameResult(timeoutRes);
          persistRef.current(timeoutRes, movesLenRef.current);
          soundEngine.playGameEnd(
            config.mode === 'ai' ? (humanColor === 'b' ? 'win' : 'loss') : 'win'
          );
        }
      } else {
        const prev = blackTimeRef.current;
        const next = Math.max(0, prev - delta);
        blackTimeRef.current = next;
        setBlackTimeMs(next);

        if (next <= 10_000 && next > 0 && !lowTimeWarnedRef.current.b) {
          lowTimeWarnedRef.current.b = true;
          soundEngine.playLowTime();
        }
        if (next === 0 && prev > 0) {
          cancelPendingAi();
          setClockRunning(false);
          const timeoutRes: GameResult = {
            status: 'timeout',
            winner: 'w',
            reason: 'Süre Doldu',
            detail: 'Siyahın süresi tükendi — Beyaz kazandı',
          };
          setGameResult(timeoutRes);
          persistRef.current(timeoutRes, movesLenRef.current);
          soundEngine.playGameEnd(
            config.mode === 'ai' ? (humanColor === 'w' ? 'win' : 'loss') : 'win'
          );
        }
      }
    }, 100);

    return () => window.clearInterval(timer);
  }, [isUnlimited, clockRunning, gameResult, cancelPendingAi, config.mode, humanColor]);

  useEffect(() => {
    const el = moveListRef.current;
    if (!el) return;
    if (viewPly === moves.length) {
      el.scrollTop = el.scrollHeight;
    }
  }, [moves.length, viewPly]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (pendingPromotion) return;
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
  }, [pendingPromotion, moves.length]);

  const handleUserMove = useCallback(
    (from: Key, to: Key) => {
      if (!canInteract) {
        setSyncVersion((v) => v + 1);
        return;
      }

      const chess = chessRef.current;
      if (isPromotionMove(chess, from, to)) {
        const legalPromos = (chess.moves({ verbose: true }) as Move[]).filter(
          (m) => m.from === from && m.to === to && Boolean(m.promotion)
        );
        if (legalPromos.length > 0) {
          setPendingPromotion({ from, to, color: chess.turn() as PlayerColor });
          return;
        }
      }

      const ok = commitMove(from, to);
      if (!ok) {
        setSyncVersion((v) => v + 1);
      }
    },
    [canInteract, commitMove]
  );

  const handleSelectPromotion = useCallback(
    (piece: PromotionPiece) => {
      if (!pendingPromotion) return;
      commitMove(pendingPromotion.from, pendingPromotion.to, piece);
    },
    [pendingPromotion, commitMove]
  );

  const handleCancelPromotion = useCallback(() => {
    setPendingPromotion(null);
    setSyncVersion((v) => v + 1);
  }, []);

  const handleResign = useCallback(() => {
    if (gameResult) return;
    if (!confirmResign) {
      setConfirmResign(true);
      return;
    }

    cancelPendingAi();
    setClockRunning(false);
    setPendingPromotion(null);
    setConfirmResign(false);

    const loser: PlayerColor =
      config.mode === 'ai' ? humanColor : (chessRef.current.turn() as PlayerColor);
    const winner: PlayerColor = loser === 'w' ? 'b' : 'w';
    const resignResult: GameResult = {
      status: 'resigned',
      winner,
      reason: 'Terk Edildi',
      detail: `${colorNameTr(loser)} terk etti — ${colorNameTr(winner)} kazandı`,
    };

    setGameResult(resignResult);
    persistFinishedMatch(resignResult, moves.length);
    soundEngine.playGameEnd(config.mode === 'ai' ? 'loss' : 'win');
  }, [
    gameResult,
    confirmResign,
    cancelPendingAi,
    config.mode,
    humanColor,
    persistFinishedMatch,
    moves.length,
  ]);

  const handleSendMatchChat = useCallback(
    (text: string) => {
      const senderName = user?.username ?? 'Misafir Oyuncu';
      setChatMessages((prev) => [...prev, createChatMessage(senderName, 'self', text)]);

      if (config.mode === 'ai') {
        scheduleBotChat(
          `ChessDuoM Bot (Sv.${config.difficulty})`,
          getBotReplyToUserChat(text),
          650
        );
      }
    },
    [user?.username, config.mode, config.difficulty, scheduleBotChat]
  );

  const botCfg = DIFFICULTY_CONFIGS[config.difficulty];
  const currentUserElo = user ? user.ratings[config.timeControl.ratingCategory] : 1500;
  const opponentDisplayName =
    config.mode === 'ai'
      ? `ChessDuoM Bot`
      : config.blackName ?? 'Oyuncu 2';

  const getPlayerRow = (color: PlayerColor) => {
    const isBot = config.mode === 'ai' && color !== humanColor;
    const name =
      config.mode === 'ai'
        ? isBot
          ? `ChessDuoM Bot (Sv.${config.difficulty})`
          : user?.username ?? 'Misafir Oyuncu'
        : color === 'w'
          ? user?.username ?? config.whiteName ?? 'Oyuncu 1'
          : config.blackName ?? 'Oyuncu 2';
    const elo = isBot ? botCfg.elo : color === 'w' ? currentUserElo : 1500;
    const timeMs = color === 'w' ? whiteTimeMs : blackTimeMs;
    const advantage = color === 'w' ? material.whiteAdvantage : material.blackAdvantage;
    const isActiveTurn = !gameResult && liveTurn === color;
    const isClockActive = isActiveTurn && clockRunning;
    const isLowTime = !isUnlimited && timeMs <= 20_000 && timeMs > 0;

    return {
      color,
      name,
      elo,
      isBot,
      timeMs,
      advantage,
      isActiveTurn,
      isClockActive,
      isLowTime,
    };
  };

  const topPlayer = getPlayerRow(orientation === 'w' ? 'b' : 'w');
  const bottomPlayer = getPlayerRow(orientation);

  const moveRows: Array<{ moveNumber: number; white?: MoveRecord; black?: MoveRecord }> = [];
  for (let i = 0; i < moves.length; i += 2) {
    moveRows.push({
      moveNumber: Math.floor(i / 2) + 1,
      white: moves[i],
      black: moves[i + 1],
    });
  }

  const renderPlayerBar = (p: ReturnType<typeof getPlayerRow>) => (
    <div className="flex items-center justify-between gap-2 bg-[#1a1916] px-3.5 py-2.5">
      <div className="flex items-center gap-2 min-w-0">
        <span
          className={`h-2.5 w-2.5 shrink-0 rounded-full border ${
            p.color === 'w'
              ? 'border-[#d8d1c2] bg-[#f2ede0]'
              : 'border-[#615c53] bg-[#141311]'
          } ${p.isActiveTurn ? 'ring-2 ring-[#d4af37]/70' : ''}`}
        />
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            {p.isBot && <Bot className="h-3.5 w-3.5 shrink-0 text-[#d4af37]" />}
            <span className="truncate text-xs font-semibold text-[#f1ece0]">{p.name}</span>
            {p.advantage > 0 && (
              <span className="font-mono text-[10px] font-bold text-[#d4af37]">
                +{p.advantage}
              </span>
            )}
          </div>
          <div className="flex items-center gap-1.5 text-[10px] text-[#847e72]">
            <span className="font-mono">{p.elo}</span>
            {p.isBot && isAiThinking && (
              <span className="inline-flex items-center gap-1 text-[#d4af37]">
                <Loader2 className="h-2.5 w-2.5 animate-spin" />
                düşünüyor
              </span>
            )}
          </div>
        </div>
      </div>

      <div
        className={`rounded-md border px-2.5 py-1 font-mono text-lg font-bold tabular-nums transition-colors ${
          !isUnlimited && p.timeMs <= 0
            ? 'border-[#c94545] bg-[#3b1818] text-[#ff9b9b]'
            : p.isClockActive && p.isLowTime
              ? 'border-[#dc4c4c] bg-[#331a1a] text-[#ffadad] animate-pulse'
              : p.isClockActive
                ? 'border-[#d4af37]/80 bg-[#272318] text-[#f8e7a8]'
                : 'border-[#292722] bg-[#151411] text-[#8e887c]'
        }`}
      >
        {formatClockMs(p.timeMs, isUnlimited)}
      </div>
    </div>
  );

  // Yan panellerin yüksekliği tahta boyutuyla uyumlu kalır ve asla kapsayıcıyı taşırmaz
  const sidePanelHeight = Math.max(420, Math.min(boardSize, maxBoardSize));

  return (
    <main className="flex h-[calc(100vh-56px)] w-full items-center justify-center overflow-hidden px-3 py-3 sm:px-5">
      <div className="flex h-full max-h-full w-full max-w-[1400px] items-center justify-center gap-4">
        {/* Sol Sütun: Lichess Tarzı Minimalist Maç Sohbet Odası */}
        <div
          style={{ height: `${sidePanelHeight}px` }}
          className="hidden max-h-full w-[250px] shrink-0 lg:block xl:w-[272px]"
        >
          <MatchChatPanel
            timeControl={config.timeControl}
            subtitle={
              config.mode === 'ai'
                ? `${opponentDisplayName} • Sv.${config.difficulty}`
                : 'Aynı Ekranda 2 Kişilik'
            }
            subtitleIcon={config.mode === 'ai' ? 'bot' : 'users'}
            messages={chatMessages}
            onSendMessage={handleSendMatchChat}
          />
        </div>

        {/* Orta Sütun: Ekrana Tam Sığan ve Sürükleyerek Boyutlandırılabilen Tahta */}
        <div className="flex shrink-0 items-center justify-center">
          <ChessBoardPanel
            fen={displayedFen}
            orientation={orientation}
            turnColor={displayedTurn}
            legalDests={legalDests}
            lastMove={displayedLastMove}
            isInCheck={displayedIsInCheck}
            canInteract={canInteract}
            isViewingHistory={isViewingHistory}
            viewingPly={viewPly}
            totalPlies={moves.length}
            syncVersion={syncVersion}
            boardSize={boardSize}
            minBoardSize={MIN_BOARD_SIZE}
            maxBoardSize={maxBoardSize}
            pendingPromotion={pendingPromotion}
            onResizeBoard={handleResizeBoard}
            onResizeEnd={handleResizeEnd}
            onUserMove={handleUserMove}
            onSelectPromotion={handleSelectPromotion}
            onCancelPromotion={handleCancelPromotion}
            onJumpToLive={() => setViewPly(moves.length)}
          />
        </div>

        {/* Sağ Sütun: Kompakt Lichess Saat & Hamle Kutusu */}
        <aside
          style={{ height: `${sidePanelHeight}px` }}
          className="hidden max-h-full w-[290px] shrink-0 flex-col overflow-hidden rounded-xl border border-[#2b2924] bg-[#1e1d1a] shadow-[0_14px_40px_rgba(0,0,0,0.45)] md:flex xl:w-[308px]"
        >
          {/* Üst: Rakip Adı + Saati */}
          <div className="border-b border-[#282621]">{renderPlayerBar(topPlayer)}</div>

          {/* Gezinme Butonları (|< < > >|) */}
          <div className="flex items-center justify-between border-b border-[#282621] bg-[#191815] px-2 py-1.5">
            <div className="flex items-center gap-0.5">
              <button
                type="button"
                onClick={() => setViewPly(0)}
                disabled={viewPly === 0}
                title="Başlangıca git (|<)"
                aria-label="Başlangıca git"
                className="flex h-7 w-8 items-center justify-center rounded text-[#bfb9ac] transition-colors hover:bg-[#272521] hover:text-[#d4af37] disabled:cursor-not-allowed disabled:opacity-30"
              >
                <ChevronFirst className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setViewPly((p) => Math.max(0, p - 1))}
                disabled={viewPly === 0}
                title="Önceki hamle (<)"
                aria-label="Önceki hamle"
                className="flex h-7 w-8 items-center justify-center rounded text-[#bfb9ac] transition-colors hover:bg-[#272521] hover:text-[#d4af37] disabled:cursor-not-allowed disabled:opacity-30"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setViewPly((p) => Math.min(moves.length, p + 1))}
                disabled={viewPly >= moves.length}
                title="Sonraki hamle (>)"
                aria-label="Sonraki hamle"
                className="flex h-7 w-8 items-center justify-center rounded text-[#bfb9ac] transition-colors hover:bg-[#272521] hover:text-[#d4af37] disabled:cursor-not-allowed disabled:opacity-30"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setViewPly(moves.length)}
                disabled={viewPly >= moves.length}
                title="Son hamleye git (>|)"
                aria-label="Son hamleye git"
                className="flex h-7 w-8 items-center justify-center rounded text-[#bfb9ac] transition-colors hover:bg-[#272521] hover:text-[#d4af37] disabled:cursor-not-allowed disabled:opacity-30"
              >
                <ChevronLast className="h-4 w-4" />
              </button>
            </div>

            <span className="pr-1.5 font-mono text-[11px] text-[#847e72]">
              {config.timeControl.label} {config.timeControl.category}
            </span>
          </div>

          {/* Orta: Kaydırılabilir Cebirsel Hamle Listesi (SAN) */}
          <div
            ref={moveListRef}
            className="min-h-0 flex-1 overflow-y-auto px-2 py-2 custom-scrollbar"
            aria-label="Hamle listesi"
          >
            {moveRows.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center text-center">
                <span className="text-xs text-[#7c766b]">İlk hamle bekleniyor</span>
              </div>
            ) : (
              <div className="space-y-0.5 font-mono text-xs">
                {moveRows.map((row) => (
                  <div
                    key={row.moveNumber}
                    className="grid grid-cols-[32px_1fr_1fr] items-center gap-1 rounded px-1 py-0.5 odd:bg-[#23211d]/60"
                  >
                    <span className="select-none pr-1.5 text-right text-[11px] text-[#6d685e]">
                      {row.moveNumber}.
                    </span>
                    {row.white ? (
                      <button
                        type="button"
                        onClick={() => setViewPly(row.white!.ply)}
                        className={`rounded px-2 py-1 text-left font-semibold transition-colors ${
                          viewPly === row.white.ply
                            ? 'bg-[#d4af37] text-[#161512]'
                            : 'text-[#ede7da] hover:bg-[#2e2b25]'
                        }`}
                      >
                        {row.white.san}
                      </button>
                    ) : (
                      <span />
                    )}
                    {row.black ? (
                      <button
                        type="button"
                        onClick={() => setViewPly(row.black!.ply)}
                        className={`rounded px-2 py-1 text-left font-semibold transition-colors ${
                          viewPly === row.black.ply
                            ? 'bg-[#d4af37] text-[#161512]'
                            : 'text-[#d2ccbe] hover:bg-[#2e2b25]'
                        }`}
                      >
                        {row.black.san}
                      </button>
                    ) : (
                      <span />
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Maç Bitiş Şeridi */}
          {gameResult && (
            <div className="border-t border-[#d4af37]/35 bg-[#231f16] px-3 py-2.5 text-center">
              <div className="text-xs font-bold text-[#f4df96]">{gameResult.reason}</div>
              <div className="mt-0.5 text-[11px] text-[#cfc8ba]">
                {gameResult.detail}
                {savedEloDelta !== null && savedEloDelta !== 0 && (
                  <span
                    className={`ml-1.5 font-mono font-bold ${
                      savedEloDelta > 0 ? 'text-[#6cd69a]' : 'text-[#ef8d8d]'
                    }`}
                  >
                    ({savedEloDelta > 0 ? `+${savedEloDelta}` : savedEloDelta} Elo)
                  </span>
                )}
              </div>
              <div className="mt-2 flex flex-wrap items-center justify-center gap-1.5">
                <Link
                  to="/analysis"
                  state={{
                    pgn: chessRef.current.pgn(),
                    whiteName: getPlayerRow('w').name,
                    blackName: getPlayerRow('b').name,
                    orientation,
                  }}
                  className="inline-flex items-center gap-1 rounded-md border border-[#d4af37]/55 bg-[#d4af37]/15 px-2.5 py-1.5 text-[11px] font-bold text-[#f4df96] hover:bg-[#d4af37]/25"
                >
                  <Microscope className="h-3 w-3 text-[#d4af37]" />
                  <span>Maçı Analiz Et</span>
                </Link>
                <button
                  type="button"
                  onClick={() => resetMatch(config)}
                  className="inline-flex items-center gap-1 rounded-md bg-[#d4af37] px-2.5 py-1.5 text-[11px] font-bold text-[#161512] hover:bg-[#e5c455]"
                >
                  <RotateCcw className="h-3 w-3" />
                  <span>Rövanş</span>
                </button>
                <Link
                  to="/"
                  className="inline-flex items-center gap-1 rounded-md border border-[#3a362e] bg-[#1a1916] px-2.5 py-1.5 text-[11px] font-semibold text-[#dfd8cb] hover:border-[#d4af37]/50"
                >
                  <Home className="h-3 w-3 text-[#d4af37]" />
                  <span>Lobi</span>
                </Link>
              </div>
            </div>
          )}

          {/* Alt: Kendi Adın + Saatin */}
          <div className="border-t border-[#282621]">{renderPlayerBar(bottomPlayer)}</div>

          {/* En Alt: Terk Et ve Tahtayı Çevir İkon Butonları */}
          <div className="flex items-center justify-center gap-2 border-t border-[#282621] bg-[#171613] px-3 py-2">
            <button
              type="button"
              onClick={handleResign}
              onBlur={() => setConfirmResign(false)}
              disabled={Boolean(gameResult) || (moves.length === 0 && !clockRunning)}
              title={confirmResign ? 'Terk etmeyi onayla' : 'Terk Et'}
              aria-label={confirmResign ? 'Terk etmeyi onayla' : 'Terk Et'}
              className={`flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg border text-xs font-semibold transition-all disabled:cursor-not-allowed disabled:opacity-30 ${
                confirmResign
                  ? 'border-[#e05252] bg-[#c93838] text-white'
                  : 'border-[#332626] bg-[#211919] text-[#de8b8b] hover:border-[#b94444] hover:bg-[#2d1e1e]'
              }`}
            >
              <Flag className="h-4 w-4" />
              <span>{confirmResign ? 'Onayla' : 'Terk Et'}</span>
            </button>

            <button
              type="button"
              onClick={() => setOrientation((prev) => (prev === 'w' ? 'b' : 'w'))}
              title="Tahtayı Çevir (F)"
              aria-label="Tahtayı Çevir"
              className="flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#2f2d27] bg-[#1f1e1a] text-xs font-semibold text-[#d9d2c4] transition-colors hover:border-[#d4af37]/60 hover:text-[#f5e3a3]"
            >
              <FlipVertical2 className="h-4 w-4 text-[#d4af37]" />
              <span>Tahtayı Çevir</span>
            </button>
          </div>
        </aside>
      </div>
    </main>
  );
};

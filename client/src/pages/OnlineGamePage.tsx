import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Chess, type Move } from 'chess.js';
import type { Key } from 'chessground/types';
import {
  AlertTriangle,
  Check,
  ChevronFirst,
  ChevronLast,
  ChevronLeft,
  ChevronRight,
  Copy,
  Eye,
  Flag,
  FlipVertical2,
  Handshake,
  Home,
  Link2,
  Loader2,
  Microscope,
  RotateCcw,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { soundEngine } from '../audio/soundEngine';
import { ChessBoardPanel } from '../components/ChessBoardPanel';
import { MatchChatPanel } from '../components/MatchChatPanel';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import { useBoardSize } from '../hooks/useBoardSize';
import { emitWithAck } from '../services/socket';
import type { MatchChatMessage } from '../services/matchChatService';
import type {
  MoveRecord,
  PendingPromotion,
  PlayerColor,
  PromotionPiece,
} from '../types/chess';
import type {
  AckResponse,
  JoinRoomAck,
  OnlineChatMessage,
  OnlineClockSync,
  OnlineRoomState,
} from '../types/online';
import {
  calculateMaterialFromFen,
  computeLegalDests,
  formatClockMs,
  isPromotionMove,
} from '../utils/chessHelpers';

const INITIAL_FEN = new Chess().fen();
const pendingLeaveTimers = new Map<string, number>();

function mapServerChatToLocal(
  msg: OnlineChatMessage,
  selfPlayerId: string
): MatchChatMessage {
  const role: MatchChatMessage['role'] =
    msg.senderRole === 'system'
      ? 'system'
      : msg.senderId === selfPlayerId
        ? 'self'
        : 'opponent';
  const label =
    msg.senderRole === 'spectator'
      ? `${msg.senderName} (İzleyici)`
      : msg.senderName;
  return {
    id: msg.id,
    sender: label,
    role,
    text: msg.text,
    timestamp: new Date(msg.createdAt).toLocaleTimeString('tr-TR', {
      hour: '2-digit',
      minute: '2-digit',
    }),
  };
}

interface ClockAnchor {
  clocks: { w: number; b: number };
  turn: PlayerColor;
  running: boolean;
  receivedAt: number;
  disconnectRemaining: { w: number | null; b: number | null };
}

export const OnlineGamePage: React.FC = () => {
  const { roomId } = useParams<{ roomId: string }>();
  const navigate = useNavigate();
  const { recordMatch } = useAuth();
  const { socket, connected, playerId, getIdentity } = useSocket();
  const { boardSize, maxBoardSize, minBoardSize, handleResizeBoard, handleResizeEnd } =
    useBoardSize();

  const [roomState, setRoomState] = useState<OnlineRoomState | null>(null);
  const [joinError, setJoinError] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [orientation, setOrientation] = useState<PlayerColor>('w');

  const [viewPly, setViewPly] = useState<number>(0);
  const [syncVersion, setSyncVersion] = useState<number>(0);
  const [pendingPromotion, setPendingPromotion] = useState<PendingPromotion | null>(null);
  const [confirmResign, setConfirmResign] = useState<boolean>(false);
  const [copiedLink, setCopiedLink] = useState<boolean>(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [chatNotice, setChatNotice] = useState<string | null>(null);
  const [chatMessages, setChatMessages] = useState<MatchChatMessage[]>([]);
  const [tournamentReturnSec, setTournamentReturnSec] = useState<number | null>(null);

  // Sunucu saatine kilitli yumuşak yerel enterpolasyon
  const clockAnchorRef = useRef<ClockAnchor | null>(null);
  const [displayClocks, setDisplayClocks] = useState<{ w: number; b: number }>({ w: 0, b: 0 });
  const [disconnectCountdown, setDisconnectCountdown] = useState<{
    w: number | null;
    b: number | null;
  }>({ w: null, b: null });

  const prevPlyRef = useRef<number>(0);
  const prevStatusRef = useRef<OnlineRoomState['status'] | null>(null);
  const prevGameNumberRef = useRef<number>(0);
  const savedGameNumbersRef = useRef<Set<number>>(new Set());
  const lowTimeWarnedRef = useRef<{ w: boolean; b: boolean }>({ w: false, b: false });
  const moveListRef = useRef<HTMLDivElement | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    window.setTimeout(() => {
      setToastMessage((prev) => (prev === msg ? null : prev));
    }, 2600);
  }, []);

  const updateClockAnchorFromState = useCallback((state: OnlineRoomState) => {
    const now = Date.now();
    clockAnchorRef.current = {
      clocks: { ...state.clocks },
      turn: state.turn,
      running: state.clockRunning && state.status === 'playing',
      receivedAt: now,
      disconnectRemaining: {
        w: state.players.w?.disconnectRemainingMs ?? null,
        b: state.players.b?.disconnectRemainingMs ?? null,
      },
    };
    setDisplayClocks({ ...state.clocks });
    setDisconnectCountdown({
      w: state.players.w?.disconnectRemainingMs ?? null,
      b: state.players.b?.disconnectRemainingMs ?? null,
    });
  }, []);

  // Sunucu durum güncellemesini işle (sesler, otomatik yön, profil kaydı)
  const applyIncomingState = useCallback(
    (next: OnlineRoomState) => {
      const prevStatus = prevStatusRef.current;
      const prevPly = prevPlyRef.current;
      const prevGameNumber = prevGameNumberRef.current;

      setRoomState(next);
      updateClockAnchorFromState(next);

      // Yeni maç veya rövanş başladıysa oyuncunun rengine göre tahtayı otomatik çevir
      if (
        next.gameNumber !== prevGameNumber ||
        (prevStatus !== 'playing' && next.status === 'playing')
      ) {
        if (next.yourColor) {
          setOrientation(next.yourColor);
        } else {
          setOrientation('w');
        }
        setPendingPromotion(null);
        setConfirmResign(false);
        lowTimeWarnedRef.current = { w: false, b: false };
        if (prevStatus !== null && next.status === 'playing') {
          soundEngine.playGameStart();
        }
      }

      // Kullanıcı canlı konumdaysa yeni hamlede otomatik son hamleye ilerle
      setViewPly((curr) => {
        if (next.gameNumber !== prevGameNumber) return next.moves.length;
        if (curr >= prevPly) return next.moves.length;
        return Math.min(curr, next.moves.length);
      });

      // Yeni gelen hamle için Web Audio API sesi çal
      if (next.moves.length > prevPly && next.gameNumber === prevGameNumber) {
        const latest = next.moves[next.moves.length - 1];
        if (next.status !== 'finished') {
          if (latest.isCheck) {
            soundEngine.playCheck();
          } else if (latest.promotion) {
            soundEngine.playPromote();
          } else if (latest.flags.includes('k') || latest.flags.includes('q')) {
            soundEngine.playCastle();
          } else if (latest.captured) {
            soundEngine.playCapture();
          } else {
            soundEngine.playMove();
          }
        }
      }

      // Maç yeni bittiyse sonuç sesi çal ve profil PGN geçmişine kaydet
      if (
        next.status === 'finished' &&
        next.result &&
        prevStatus !== 'finished'
      ) {
        setPendingPromotion(null);
        setConfirmResign(false);

        if (next.result.winner === 'draw') {
          soundEngine.playGameEnd('draw');
        } else if (next.yourColor) {
          soundEngine.playGameEnd(next.result.winner === next.yourColor ? 'win' : 'loss');
        } else {
          soundEngine.playGameEnd('win');
        }

        // Misafir veya derecesiz maçsa yerel geçmişe kaydet (kayıtlı dereceli maçlar sunucu tarafından user_updated ile işlenir)
        const handledByServer =
          Boolean(next.rated) &&
          Boolean(next.yourColor && next.players[next.yourColor]?.username);
        if (next.yourColor && !handledByServer && !savedGameNumbersRef.current.has(next.gameNumber)) {
          savedGameNumbersRef.current.add(next.gameNumber);
          const oppColor: PlayerColor = next.yourColor === 'w' ? 'b' : 'w';
          const opp = next.players[oppColor];
          const outcome: 'win' | 'loss' | 'draw' =
            next.result.winner === 'draw'
              ? 'draw'
              : next.result.winner === next.yourColor
                ? 'win'
                : 'loss';

          recordMatch({
            mode: 'local',
            timeControlLabel: next.timeControl.label,
            category: next.timeControl.category === 'Klasik' ? 'Rapid' : next.timeControl.category,
            ratingCategory: next.timeControl.ratingCategory,
            playerColor: next.yourColor,
            opponentName: opp?.name ?? 'Arkadaş',
            opponentElo: opp?.elo ?? 1500,
            outcome,
            reason: next.result.reason,
            moveCount: Math.ceil(next.moves.length / 2),
            pgn: next.pgn,
          });
        }
      }

      prevPlyRef.current = next.moves.length;
      prevStatusRef.current = next.status;
      prevGameNumberRef.current = next.gameNumber;
      setSyncVersion((v) => v + 1);
    },
    [updateClockAnchorFromState, recordMatch]
  );

  // Odaya bağlan ve yeniden bağlantıda otomatik odaya geri gir
  const joinCurrentRoom = useCallback(async () => {
    if (!roomId) return;
    setLoading(true);
    setJoinError(null);
    try {
      const identity = getIdentity('blitz');
      const res = await emitWithAck<JoinRoomAck>('join_room', {
        roomId,
        ...identity,
      });

      if (!res?.ok || !res.state) {
        setJoinError(res?.error ?? 'Oda bulunamadı veya kapatıldı.');
        setRoomState(null);
        return;
      }

      if (Array.isArray(res.chat)) {
        setChatMessages(res.chat.map((m) => mapServerChatToLocal(m, playerId)));
      }
      applyIncomingState(res.state);
      setViewPly(res.state.moves.length);
    } catch (err) {
      setJoinError(
        err instanceof Error ? err.message : 'Sunucuya bağlanılamadı.'
      );
    } finally {
      setLoading(false);
    }
  }, [roomId, getIdentity, playerId, applyIncomingState]);

  // Socket olay dinleyicileri + odaya ilk katılım
  useEffect(() => {
    if (!roomId) {
      setJoinError('Geçersiz oda adresi.');
      setLoading(false);
      return;
    }

    const normalizedRoomId = roomId.toLowerCase();
    const pendingLeave = pendingLeaveTimers.get(normalizedRoomId);
    if (pendingLeave !== undefined) {
      window.clearTimeout(pendingLeave);
      pendingLeaveTimers.delete(normalizedRoomId);
    }

    void joinCurrentRoom();

    const onConnect = () => {
      void joinCurrentRoom();
    };

    const onGameState = (state: OnlineRoomState) => {
      if (state.roomId !== roomId.toLowerCase()) return;
      applyIncomingState(state);
    };

    const onClockSync = (sync: OnlineClockSync) => {
      if (sync.roomId !== roomId.toLowerCase()) return;
      const now = Date.now();
      clockAnchorRef.current = {
        clocks: { ...sync.clocks },
        turn: sync.turn,
        running: sync.clockRunning,
        receivedAt: now,
        disconnectRemaining: {
          w: sync.players.w?.disconnectRemainingMs ?? null,
          b: sync.players.b?.disconnectRemainingMs ?? null,
        },
      };
      setDisplayClocks({ ...sync.clocks });
      setDisconnectCountdown({
        w: sync.players.w?.disconnectRemainingMs ?? null,
        b: sync.players.b?.disconnectRemainingMs ?? null,
      });
    };

    const onReceiveMessage = (msg: OnlineChatMessage) => {
      if (msg.roomId !== roomId.toLowerCase()) return;
      setChatMessages((prev) => {
        if (prev.some((m) => m.id === msg.id)) return prev;
        return [...prev, mapServerChatToLocal(msg, playerId)];
      });
    };

    const onMoveRejected = (payload: { roomId: string; error?: string }) => {
      if (payload.roomId !== roomId.toLowerCase()) return;
      showToast(payload.error ?? 'Hamle sunucu tarafından reddedildi.');
      setSyncVersion((v) => v + 1);
    };

    const onRoomClosed = (payload: { roomId: string }) => {
      if (payload.roomId !== roomId.toLowerCase()) return;
      setJoinError('Bu oyun odası kapatıldı.');
    };

    socket.on('connect', onConnect);
    socket.on('game_state', onGameState);
    socket.on('clock_sync', onClockSync);
    socket.on('receive_message', onReceiveMessage);
    socket.on('move_rejected', onMoveRejected);
    socket.on('room_closed', onRoomClosed);

    return () => {
      socket.off('connect', onConnect);
      socket.off('game_state', onGameState);
      socket.off('clock_sync', onClockSync);
      socket.off('receive_message', onReceiveMessage);
      socket.off('move_rejected', onMoveRejected);
      socket.off('room_closed', onRoomClosed);

      // React StrictMode çift mount sırasında gereksiz leave_room göndermemek için kısa gecikme
      const leaveTimer = window.setTimeout(() => {
        pendingLeaveTimers.delete(normalizedRoomId);
        socket.emit('leave_room', { roomId: normalizedRoomId });
      }, 150);
      pendingLeaveTimers.set(normalizedRoomId, leaveTimer);
    };
  }, [roomId, socket, playerId, joinCurrentRoom, applyIncomingState, showToast]);

  // 100ms pürüzsüz saat ve 30 sn bağlantı geri sayımı enterpolasyonu (sunucu yetkili)
  useEffect(() => {
    const timer = window.setInterval(() => {
      const anchor = clockAnchorRef.current;
      if (!anchor) return;
      const elapsed = Date.now() - anchor.receivedAt;

      if (anchor.running) {
        const nextClocks = { ...anchor.clocks };
        nextClocks[anchor.turn] = Math.max(0, anchor.clocks[anchor.turn] - elapsed);
        setDisplayClocks(nextClocks);

        if (
          nextClocks[anchor.turn] <= 10_000 &&
          nextClocks[anchor.turn] > 0 &&
          !lowTimeWarnedRef.current[anchor.turn]
        ) {
          lowTimeWarnedRef.current[anchor.turn] = true;
          soundEngine.playLowTime();
        }
      }

      if (anchor.disconnectRemaining.w !== null || anchor.disconnectRemaining.b !== null) {
        setDisconnectCountdown({
          w:
            anchor.disconnectRemaining.w !== null
              ? Math.max(0, anchor.disconnectRemaining.w - elapsed)
              : null,
          b:
            anchor.disconnectRemaining.b !== null
              ? Math.max(0, anchor.disconnectRemaining.b - elapsed)
              : null,
        });
      }
    }, 100);

    return () => window.clearInterval(timer);
  }, []);

  const roomStatus = roomState?.status;
  const roomTournamentId = roomState?.tournamentId;
  const roomYourColor = roomState?.yourColor;

  // Turnuva maçı bittiğinde oyuncuyu otomatik turnuva lobisine geri döndür (3 sn)
  useEffect(() => {
    if (
      roomStatus !== 'finished' ||
      !roomTournamentId ||
      !roomYourColor
    ) {
      setTournamentReturnSec(null);
      return;
    }

    const trnId = roomTournamentId;
    let remaining = 3;
    setTournamentReturnSec(remaining);
    const interval = window.setInterval(() => {
      remaining -= 1;
      if (remaining <= 0) {
        window.clearInterval(interval);
        setTournamentReturnSec(0);
        navigate(`/tournament/${trnId}`);
      } else {
        setTournamentReturnSec(remaining);
      }
    }, 1000);

    return () => window.clearInterval(interval);
  }, [roomStatus, roomTournamentId, roomYourColor, navigate]);

  // Hamle listesini otomatik alta kaydır
  useEffect(() => {
    const el = moveListRef.current;
    if (!el || !roomState) return;
    if (viewPly === roomState.moves.length) {
      el.scrollTop = el.scrollHeight;
    }
  }, [roomState?.moves.length, viewPly, roomState]);

  // Klavye kısayolları
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (pendingPromotion || !roomState) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;

      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setViewPly((p) => Math.max(0, p - 1));
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        setViewPly((p) => Math.min(roomState.moves.length, p + 1));
      } else if (e.key === 'Home' || e.key === 'ArrowUp') {
        e.preventDefault();
        setViewPly(0);
      } else if (e.key === 'End' || e.key === 'ArrowDown') {
        e.preventDefault();
        setViewPly(roomState.moves.length);
      } else if (e.key === 'f' || e.key === 'F') {
        e.preventDefault();
        setOrientation((prev) => (prev === 'w' ? 'b' : 'w'));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [pendingPromotion, roomState]);

  const moves = roomState?.moves ?? [];
  const isViewingHistory = viewPly < moves.length;
  const displayedFen = viewPly === 0 ? INITIAL_FEN : moves[viewPly - 1]?.fen ?? INITIAL_FEN;
  const displayedLastMove = useMemo<[Key, Key] | undefined>(() => {
    if (viewPly === 0 || !moves[viewPly - 1]) return undefined;
    const rec = moves[viewPly - 1];
    return [rec.from as Key, rec.to as Key];
  }, [moves, viewPly]);

  const displayedTurn: PlayerColor = useMemo(() => {
    if (!roomState) return 'w';
    if (viewPly === moves.length) return roomState.turn;
    return viewPly % 2 === 0 ? 'w' : 'b';
  }, [roomState, viewPly, moves.length]);

  const displayedIsInCheck = useMemo(() => {
    if (viewPly === 0) return false;
    return Boolean(moves[viewPly - 1]?.isCheck);
  }, [moves, viewPly]);

  const liveChess = useMemo(() => new Chess(roomState?.fen ?? INITIAL_FEN), [roomState?.fen]);
  const material = useMemo(() => calculateMaterialFromFen(displayedFen), [displayedFen]);

  const canInteract = useMemo(() => {
    if (!roomState || !connected) return false;
    if (roomState.status !== 'playing' || !roomState.yourColor) return false;
    if (isViewingHistory || pendingPromotion) return false;
    return roomState.turn === roomState.yourColor;
  }, [roomState, connected, isViewingHistory, pendingPromotion]);

  const legalDests = useMemo(() => {
    if (!canInteract) return new Map<Key, Key[]>();
    return computeLegalDests(liveChess);
  }, [canInteract, liveChess]);

  const sendMoveToServer = useCallback(
    (from: string, to: string, promotion?: PromotionPiece) => {
      if (!roomId) return;
      socket.emit(
        'make_move',
        { roomId, from, to, promotion },
        (res?: AckResponse) => {
          if (res && !res.ok) {
            showToast(res.error ?? 'Hamle geçersiz.');
            setSyncVersion((v) => v + 1);
          }
        }
      );
    },
    [roomId, socket, showToast]
  );

  const handleUserMove = useCallback(
    (from: Key, to: Key) => {
      if (!canInteract) {
        setSyncVersion((v) => v + 1);
        return;
      }

      if (isPromotionMove(liveChess, from, to)) {
        const legalPromos = (liveChess.moves({ verbose: true }) as Move[]).filter(
          (m) => m.from === from && m.to === to && Boolean(m.promotion)
        );
        if (legalPromos.length > 0) {
          setPendingPromotion({ from, to, color: liveChess.turn() as PlayerColor });
          return;
        }
      }

      sendMoveToServer(from, to);
    },
    [canInteract, liveChess, sendMoveToServer]
  );

  const handleSelectPromotion = useCallback(
    (piece: PromotionPiece) => {
      if (!pendingPromotion) return;
      const { from, to } = pendingPromotion;
      setPendingPromotion(null);
      sendMoveToServer(from, to, piece);
    },
    [pendingPromotion, sendMoveToServer]
  );

  const handleCancelPromotion = useCallback(() => {
    setPendingPromotion(null);
    setSyncVersion((v) => v + 1);
  }, []);

  const handleSendChat = useCallback(
    (text: string) => {
      if (!roomId) return;
      socket.emit(
        'send_message',
        { roomId, text },
        (res?: AckResponse & { filtered?: boolean }) => {
          if (res && !res.ok) {
            setChatNotice(res.error ?? 'Mesaj gönderilemedi.');
            window.setTimeout(() => setChatNotice(null), 2400);
          } else if (res?.filtered) {
            setChatNotice('Mesajınızdaki uygunsuz kelimeler filtrelendi.');
            window.setTimeout(() => setChatNotice(null), 3000);
          }
        }
      );
    },
    [roomId, socket]
  );

  const handleCopyInviteLink = () => {
    void navigator.clipboard?.writeText(window.location.href).catch(() => {});
    setCopiedLink(true);
    window.setTimeout(() => setCopiedLink(false), 2000);
  };

  const handleCancelRoom = () => {
    if (roomId) socket.emit('cancel_room', { roomId });
    navigate('/');
  };

  const handleResign = () => {
    if (!roomId || !roomState || roomState.status !== 'playing') return;
    if (!confirmResign) {
      setConfirmResign(true);
      return;
    }
    setConfirmResign(false);
    socket.emit('resign', { roomId });
  };

  const handleDrawOffer = () => {
    if (!roomId || !roomState || roomState.status !== 'playing') return;
    socket.emit('draw_offer', { roomId });
  };

  const handleDrawAccept = () => {
    if (!roomId) return;
    socket.emit('draw_accept', { roomId });
  };

  const handleDrawDecline = () => {
    if (!roomId) return;
    socket.emit('draw_decline', { roomId });
  };

  const handleRematchOffer = () => {
    if (!roomId) return;
    socket.emit('rematch_offer', { roomId });
  };

  const handleRematchAccept = () => {
    if (!roomId) return;
    socket.emit('rematch_accept', { roomId });
  };

  // Yükleniyor ekranı
  if (loading && !roomState) {
    return (
      <main className="flex h-[calc(100vh-56px)] items-center justify-center px-4">
        <div className="flex flex-col items-center gap-3 rounded-xl border border-[#2b2924] bg-[#1e1d1a] px-8 py-7 text-center">
          <Loader2 className="h-7 w-7 animate-spin text-[#d4af37]" />
          <p className="text-sm font-semibold text-[#f1ece0]">Odaya bağlanılıyor...</p>
          <p className="font-mono text-xs text-[#8f897d]">Oda #{roomId}</p>
        </div>
      </main>
    );
  }

  // Oda bulunamadı / hata ekranı
  if (joinError && !roomState) {
    return (
      <main className="flex h-[calc(100vh-56px)] items-center justify-center px-4">
        <section className="w-full max-w-[440px] rounded-xl border border-[#4a2b2b] bg-[#1e1d1a] p-6 text-center shadow-xl">
          <AlertTriangle className="mx-auto mb-3 h-9 w-9 text-[#e07272]" />
          <h1 className="text-base font-bold text-[#f3eee3]">Odaya Katılınamadı</h1>
          <p className="mt-1.5 text-xs text-[#a59f93]">{joinError}</p>
          <Link
            to="/"
            className="mt-5 inline-flex items-center gap-1.5 rounded-lg bg-[#d4af37] px-4 py-2 text-xs font-bold text-[#161512] hover:bg-[#e5c455]"
          >
            <Home className="h-3.5 w-3.5" />
            <span>Lobiye Dön</span>
          </Link>
        </section>
      </main>
    );
  }

  if (!roomState) return null;

  // "Arkadaşını Bekliyor" paylaşılabilir davet paneli
  if (roomState.status === 'waiting') {
    const shareUrl = window.location.href;
    const assignedRoleTr =
      roomState.yourColor === 'w'
        ? 'Beyaz'
        : roomState.yourColor === 'b'
          ? 'Siyah'
          : 'Oyuncu';

    return (
      <main className="flex h-[calc(100vh-56px)] items-center justify-center overflow-hidden px-4">
        <section className="w-full max-w-[500px] rounded-2xl border border-[#d4af37]/40 bg-[#1e1d1a] p-6 shadow-[0_24px_64px_rgba(0,0,0,0.72)]">
          <div className="flex items-center justify-between gap-2 border-b border-[#2b2924] pb-4">
            <div className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#d4af37]/45 bg-[#d4af37]/12 text-[#d4af37]">
                <Link2 className="h-4 w-4" />
              </span>
              <div>
                <h1 className="text-base font-bold text-[#f4efe4]">Arkadaşını Bekliyor</h1>
                <p className="text-xs text-[#948e82]">
                  {roomState.timeControl.label} {roomState.timeControl.category} • Senin rengin:{' '}
                  <strong className="text-[#d4af37]">{assignedRoleTr}</strong>
                </p>
              </div>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#d4af37]/35 bg-[#d4af37]/10 px-2.5 py-1 text-[11px] font-semibold text-[#e6c65d]">
              <Loader2 className="h-3 w-3 animate-spin" />
              Hazır
            </span>
          </div>

          <div className="mt-5 space-y-3">
            <p className="text-xs leading-relaxed text-[#bfb9ac]">
              Aşağıdaki davet linkini arkadaşına gönder. Linke tıkladığı anda canlı satranç maçı
              otomatik olarak başlayacak.
            </p>

            <div className="flex items-center gap-2">
              <input
                type="text"
                readOnly
                value={shareUrl}
                onFocus={(e) => e.currentTarget.select()}
                aria-label="Paylaşılabilir oda davet linki"
                className="min-w-0 flex-1 rounded-lg border border-[#322f28] bg-[#141311] px-3 py-2.5 font-mono text-xs text-[#efe8d8] outline-none focus:border-[#d4af37]"
              />
              <button
                type="button"
                onClick={handleCopyInviteLink}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-[#d4af37] px-4 py-2.5 text-xs font-bold text-[#161512] transition-colors hover:bg-[#e5c455]"
              >
                {copiedLink ? (
                  <>
                    <Check className="h-3.5 w-3.5" />
                    <span>Kopyalandı</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    <span>Kopyala</span>
                  </>
                )}
              </button>
            </div>
          </div>

          <div className="mt-6 flex items-center justify-between border-t border-[#2b2924] pt-4 text-xs">
            <span className="font-mono text-[#7c766b]">Oda Kodu: {roomState.roomId}</span>
            <button
              type="button"
              onClick={handleCancelRoom}
              className="rounded-lg border border-[#3a2828] bg-[#241919] px-3.5 py-1.5 font-semibold text-[#e08c8c] transition-colors hover:border-[#b94444] hover:bg-[#311f1f]"
            >
              Odayı İptal Et
            </button>
          </div>
        </section>
      </main>
    );
  }

  // Aktif / Biten Canlı Maç Ekranı
  const yourColor = roomState.yourColor;
  const isSpectator = yourColor === null;
  const sidePanelHeight = Math.max(420, Math.min(boardSize, maxBoardSize));

  const getPlayerRow = (color: PlayerColor) => {
    const slot = roomState.players[color];
    const timeMs = displayClocks[color];
    const advantage = color === 'w' ? material.whiteAdvantage : material.blackAdvantage;
    const isActiveTurn = roomState.status === 'playing' && roomState.turn === color;
    const isClockActive = isActiveTurn && roomState.clockRunning;
    const isLowTime = timeMs <= 20_000 && timeMs > 0;
    const graceMs = disconnectCountdown[color];

    return {
      color,
      name: slot?.name ?? (color === 'w' ? 'Beyaz' : 'Siyah'),
      elo: slot?.elo ?? 1500,
      connected: slot?.connected ?? false,
      graceSeconds: graceMs !== null ? Math.ceil(graceMs / 1000) : null,
      isYou: yourColor === color,
      timeMs,
      advantage,
      isActiveTurn,
      isClockActive,
      isLowTime,
    };
  };

  const topPlayer = getPlayerRow(orientation === 'w' ? 'b' : 'w');
  const bottomPlayer = getPlayerRow(orientation);
  const whiteInfo = getPlayerRow('w');
  const blackInfo = getPlayerRow('b');

  const moveRows: Array<{ moveNumber: number; white?: MoveRecord; black?: MoveRecord }> = [];
  for (let i = 0; i < moves.length; i += 2) {
    moveRows.push({
      moveNumber: Math.floor(i / 2) + 1,
      white: moves[i],
      black: moves[i + 1],
    });
  }

  const incomingDrawOffer =
    yourColor !== null && roomState.drawOffer !== null && roomState.drawOffer !== yourColor;
  const outgoingDrawOffer = yourColor !== null && roomState.drawOffer === yourColor;

  const incomingRematchOffer =
    yourColor !== null && roomState.rematchOffer !== null && roomState.rematchOffer !== yourColor;
  const outgoingRematchOffer = yourColor !== null && roomState.rematchOffer === yourColor;
  const bothConnected = Boolean(roomState.players.w?.connected && roomState.players.b?.connected);

  const renderPlayerBar = (p: ReturnType<typeof getPlayerRow>) => (
    <div className="flex items-center justify-between gap-2 bg-[#1a1916] px-3.5 py-2.5">
      <div className="flex min-w-0 items-center gap-2">
        <span
          className={`h-2.5 w-2.5 shrink-0 rounded-full border ${
            p.color === 'w'
              ? 'border-[#d8d1c2] bg-[#f2ede0]'
              : 'border-[#615c53] bg-[#141311]'
          } ${p.isActiveTurn ? 'ring-2 ring-[#d4af37]/70' : ''}`}
        />
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <span className="truncate text-xs font-semibold text-[#f1ece0]">{p.name}</span>
            {p.isYou && (
              <span className="rounded bg-[#d4af37]/15 px-1 text-[9px] font-bold text-[#d4af37]">
                Sen
              </span>
            )}
            {p.advantage > 0 && (
              <span className="font-mono text-[10px] font-bold text-[#d4af37]">
                +{p.advantage}
              </span>
            )}
          </div>
          <div className="flex items-center gap-1.5 text-[10px] text-[#847e72]">
            <span className="font-mono">{p.elo}</span>
            <span>•</span>
            {p.connected ? (
              <span className="inline-flex items-center gap-1 text-[#5cc489]">
                <span className="h-1.5 w-1.5 rounded-full bg-[#4caf78]" />
                Çevrimiçi
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-[#e08672]">
                <span className="h-1.5 w-1.5 rounded-full bg-[#d9534f]" />
                {p.graceSeconds !== null ? `Koptu (${p.graceSeconds}s)` : 'Çevrimdışı'}
              </span>
            )}
          </div>
        </div>
      </div>

      <div
        className={`rounded-md border px-2.5 py-1 font-mono text-lg font-bold tabular-nums transition-colors ${
          p.timeMs <= 0
            ? 'border-[#c94545] bg-[#3b1818] text-[#ff9b9b]'
            : p.isClockActive && p.isLowTime
              ? 'animate-pulse border-[#dc4c4c] bg-[#331a1a] text-[#ffadad]'
              : p.isClockActive
                ? 'border-[#d4af37]/80 bg-[#272318] text-[#f8e7a8]'
                : 'border-[#292722] bg-[#151411] text-[#8e887c]'
        }`}
      >
        {formatClockMs(p.timeMs, false)}
      </div>
    </div>
  );

  // Sol panel üstü: Oyuncuların rolleri, isimleri ve canlı bağlantı durumları
  const leftRosterBlock = (
    <div className="space-y-1.5">
      {[whiteInfo, blackInfo].map((p) => (
        <div
          key={p.color}
          className="flex items-center justify-between gap-2 rounded-md border border-[#262420] bg-[#141311] px-2.5 py-1.5 text-[11px]"
        >
          <div className="flex min-w-0 items-center gap-1.5">
            <span
              className={`h-2.5 w-2.5 shrink-0 rounded-xs border ${
                p.color === 'w'
                  ? 'border-[#d6cfc0] bg-[#f2ede0]'
                  : 'border-[#5c574e] bg-[#1a1916]'
              }`}
              title={p.color === 'w' ? 'Beyaz' : 'Siyah'}
            />
            <span className="text-[10px] font-semibold text-[#8c867a]">
              {p.color === 'w' ? 'Beyaz:' : 'Siyah:'}
            </span>
            <span className="truncate font-semibold text-[#ece6d9]">{p.name}</span>
          </div>
          {p.connected ? (
            <span className="inline-flex shrink-0 items-center gap-1 text-[10px] text-[#5cc489]">
              <Wifi className="h-3 w-3" />
              <span>Online</span>
            </span>
          ) : (
            <span className="inline-flex shrink-0 items-center gap-1 text-[10px] text-[#e08672]">
              <WifiOff className="h-3 w-3" />
              <span>{p.graceSeconds !== null ? `${p.graceSeconds}s` : 'Offline'}</span>
            </span>
          )}
        </div>
      ))}

      <div className="flex items-center justify-between pt-0.5 text-[10px] text-[#7c766b]">
        <span className="font-mono">Oda #{roomState.roomId}</span>
        {isSpectator ? (
          <span className="inline-flex items-center gap-1 text-[#d4af37]">
            <Eye className="h-3 w-3" /> İzleyici ({roomState.spectatorCount})
          </span>
        ) : roomState.spectatorCount > 0 ? (
          <span className="inline-flex items-center gap-1">
            <Eye className="h-3 w-3" /> {roomState.spectatorCount} izleyici
          </span>
        ) : (
          <span>Canlı Bağlantı</span>
        )}
      </div>
    </div>
  );

  return (
    <main className="relative flex h-[calc(100vh-56px)] w-full items-center justify-center overflow-hidden px-3 py-3 sm:px-5">
      {/* Geçici bildirim (hatalı hamle / bağlantı uyarısı) */}
      {(toastMessage || !connected) && (
        <div className="pointer-events-none absolute top-3 left-1/2 z-30 -translate-x-1/2 rounded-full border border-[#d4af37]/50 bg-[#1a1813]/95 px-4 py-1.5 text-xs font-semibold text-[#f3df98] shadow-lg">
          {!connected ? 'Bağlantı koptu, yeniden bağlanılıyor...' : toastMessage}
        </div>
      )}

      <div className="flex h-full max-h-full w-full max-w-[1400px] items-center justify-center gap-4">
        {/* Sol Sütun: Oyuncu Rolleri/Bağlantı Durumu + Canlı Sohbet Odası */}
        <div
          style={{ height: `${sidePanelHeight}px` }}
          className="hidden max-h-full w-[256px] shrink-0 lg:block xl:w-[276px]"
        >
          <MatchChatPanel
            timeControl={roomState.timeControl}
            subtitle={isSpectator ? 'Canlı Maç (İzleyici)' : 'Canlı Online Maç'}
            subtitleIcon="globe"
            headerExtra={leftRosterBlock}
            messages={chatMessages}
            disabled={!connected}
            placeholder="Rakibe mesaj yaz..."
            noticeText={chatNotice}
            onSendMessage={handleSendChat}
          />
        </div>

        {/* Orta Sütun: Ayarlanabilir Lichess Satranç Tahtası */}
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
            minBoardSize={minBoardSize}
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

        {/* Sağ Sütun: Canlı Saatler, SAN Listesi, Beraberlik/Terk/Rövanş */}
        <aside
          style={{ height: `${sidePanelHeight}px` }}
          className="hidden max-h-full w-[294px] shrink-0 flex-col overflow-hidden rounded-xl border border-[#2b2924] bg-[#1e1d1a] shadow-[0_14px_40px_rgba(0,0,0,0.45)] md:flex xl:w-[312px]"
        >
          {/* Üst Oyuncu + Saat */}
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
              {roomState.timeControl.label} {roomState.timeControl.category}
            </span>
          </div>

          {/* Kaydırılabilir Cebirsel Hamle Listesi (SAN) */}
          <div
            ref={moveListRef}
            className="min-h-0 flex-1 overflow-y-auto px-2 py-2 custom-scrollbar"
            aria-label="Hamle listesi"
          >
            {moveRows.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center text-center">
                <span className="text-xs text-[#7c766b]">
                  {roomState.turn === yourColor
                    ? 'İlk hamle sırası sende'
                    : 'İlk hamle bekleniyor'}
                </span>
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

          {/* Gelen Beraberlik Teklifi Şeridi */}
          {incomingDrawOffer && roomState.status === 'playing' && (
            <div className="border-t border-[#d4af37]/40 bg-[#252116] px-3 py-2 text-center">
              <div className="text-[11px] font-semibold text-[#f3df96]">
                Rakip beraberlik teklif etti
              </div>
              <div className="mt-1.5 flex items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={handleDrawAccept}
                  className="inline-flex items-center gap-1 rounded-md bg-[#d4af37] px-3 py-1 text-[11px] font-bold text-[#161512] hover:bg-[#e5c455]"
                >
                  <Check className="h-3 w-3" />
                  <span>Kabul Et</span>
                </button>
                <button
                  type="button"
                  onClick={handleDrawDecline}
                  className="inline-flex items-center gap-1 rounded-md border border-[#3a362e] bg-[#1a1916] px-3 py-1 text-[11px] font-semibold text-[#cfc9bc] hover:bg-[#262420]"
                >
                  <X className="h-3 w-3" />
                  <span>Reddet</span>
                </button>
              </div>
            </div>
          )}

          {/* Maç Sonucu, Elo Değişimi & Rövanş Şeridi */}
          {roomState.status === 'finished' && roomState.result && (
            <div className="border-t border-[#d4af37]/35 bg-[#231f16] px-3 py-2.5 text-center">
              <div className="text-xs font-bold text-[#f4df96]">{roomState.result.reason}</div>
              <div className="mt-0.5 text-[11px] text-[#cfc8ba]">{roomState.result.detail}</div>

              {roomState.result.eloChanges && (
                <div className="mt-1.5 flex items-center justify-center gap-3 font-mono text-[11px]">
                  {yourColor ? (
                    (() => {
                      const ch = roomState.result!.eloChanges![yourColor];
                      return (
                        <span
                          className={`rounded-md border px-2 py-0.5 font-bold ${
                            ch.delta > 0
                              ? 'border-[#386b4d] bg-[#1c3325] text-[#6cd69a]'
                              : ch.delta < 0
                                ? 'border-[#6d3434] bg-[#361c1c] text-[#ef8d8d]'
                                : 'border-[#4b473e] bg-[#292722] text-[#d4cebf]'
                          }`}
                        >
                          Elo: {ch.after} ({ch.delta >= 0 ? `+${ch.delta}` : ch.delta})
                        </span>
                      );
                    })()
                  ) : (
                    <span className="text-[#cfc8ba]">
                      Beyaz {roomState.result.eloChanges.w.delta >= 0 ? '+' : ''}
                      {roomState.result.eloChanges.w.delta} • Siyah{' '}
                      {roomState.result.eloChanges.b.delta >= 0 ? '+' : ''}
                      {roomState.result.eloChanges.b.delta}
                    </span>
                  )}
                </div>
              )}

              {roomState.result.tournamentPoints && yourColor && (
                <div className="mt-1.5 text-[11px] font-bold text-[#f4df96]">
                  Arena Puanı: +{roomState.result.tournamentPoints[yourColor].pointsEarned}
                  {roomState.result.tournamentPoints[yourColor].onFire ? ' 🔥 Seri Aktif!' : ''}
                  {tournamentReturnSec !== null && tournamentReturnSec > 0 && (
                    <span className="ml-1.5 font-normal text-[#cfc8ba]">
                      ({tournamentReturnSec}s içinde turnuva lobisine dönülüyor)
                    </span>
                  )}
                </div>
              )}

              <div className="mt-2 flex flex-wrap items-center justify-center gap-1.5">
                {roomState.tournamentId && (
                  <Link
                    to={`/tournament/${roomState.tournamentId}`}
                    className="inline-flex items-center gap-1 rounded-md bg-[#d4af37] px-2.5 py-1.5 text-[11px] font-bold text-[#161512] hover:bg-[#e5c455]"
                  >
                    <span>Turnuvaya Dön</span>
                  </Link>
                )}
                <Link
                  to="/analysis"
                  state={{
                    pgn: roomState.pgn,
                    whiteName: roomState.players.w?.name ?? 'Beyaz',
                    blackName: roomState.players.b?.name ?? 'Siyah',
                    orientation,
                  }}
                  className="inline-flex items-center gap-1 rounded-md border border-[#d4af37]/55 bg-[#d4af37]/15 px-2.5 py-1.5 text-[11px] font-bold text-[#f4df96] hover:bg-[#d4af37]/25"
                >
                  <Microscope className="h-3 w-3 text-[#d4af37]" />
                  <span>Maçı Analiz Et</span>
                </Link>
                {!isSpectator && !roomState.closed && bothConnected && (
                  incomingRematchOffer ? (
                    <button
                      type="button"
                      onClick={handleRematchAccept}
                      className="inline-flex items-center gap-1 rounded-md bg-[#4caf78] px-3 py-1.5 text-[11px] font-bold text-[#101c15] hover:bg-[#5ec28b]"
                    >
                      <RotateCcw className="h-3 w-3" />
                      <span>Rövanşı Kabul Et</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={handleRematchOffer}
                      disabled={outgoingRematchOffer}
                      className="inline-flex items-center gap-1 rounded-md bg-[#d4af37] px-3 py-1.5 text-[11px] font-bold text-[#161512] hover:bg-[#e5c455] disabled:opacity-55"
                    >
                      <RotateCcw className="h-3 w-3" />
                      <span>{outgoingRematchOffer ? 'Rövanş Bekleniyor' : 'Rövanş Teklif Et'}</span>
                    </button>
                  )
                )}
                <Link
                  to="/"
                  className="inline-flex items-center gap-1 rounded-md border border-[#3a362e] bg-[#1a1916] px-3 py-1.5 text-[11px] font-semibold text-[#dfd8cb] hover:border-[#d4af37]/50"
                >
                  <Home className="h-3 w-3 text-[#d4af37]" />
                  <span>Lobi</span>
                </Link>
              </div>
            </div>
          )}

          {/* Alt Oyuncu + Saat */}
          <div className="border-t border-[#282621]">{renderPlayerBar(bottomPlayer)}</div>

          {/* Aksiyon Butonları: Beraberlik, Terk Et, Tahtayı Çevir */}
          <div className="flex items-center justify-center gap-1.5 border-t border-[#282621] bg-[#171613] px-2.5 py-2">
            {!isSpectator && (
              <>
                <button
                  type="button"
                  onClick={handleDrawOffer}
                  disabled={roomState.status !== 'playing' || outgoingDrawOffer}
                  title={outgoingDrawOffer ? 'Beraberlik teklifi gönderildi' : 'Beraberlik Teklif Et'}
                  aria-label="Beraberlik Teklif Et"
                  className="flex h-9 flex-1 items-center justify-center gap-1 rounded-lg border border-[#2f2d27] bg-[#1f1e1a] text-[11px] font-semibold text-[#d9d2c4] transition-colors hover:border-[#d4af37]/60 hover:text-[#f5e3a3] disabled:cursor-not-allowed disabled:opacity-30"
                >
                  <Handshake className="h-3.5 w-3.5 text-[#d4af37]" />
                  <span>{outgoingDrawOffer ? 'Teklif' : 'Berabere'}</span>
                </button>

                <button
                  type="button"
                  onClick={handleResign}
                  onBlur={() => setConfirmResign(false)}
                  disabled={roomState.status !== 'playing'}
                  title={confirmResign ? 'Terk etmeyi onayla' : 'Terk Et'}
                  aria-label={confirmResign ? 'Terk etmeyi onayla' : 'Terk Et'}
                  className={`flex h-9 flex-1 items-center justify-center gap-1 rounded-lg border text-[11px] font-semibold transition-all disabled:cursor-not-allowed disabled:opacity-30 ${
                    confirmResign
                      ? 'border-[#e05252] bg-[#c93838] text-white'
                      : 'border-[#332626] bg-[#211919] text-[#de8b8b] hover:border-[#b94444] hover:bg-[#2d1e1e]'
                  }`}
                >
                  <Flag className="h-3.5 w-3.5" />
                  <span>{confirmResign ? 'Onayla' : 'Terk Et'}</span>
                </button>
              </>
            )}

            <button
              type="button"
              onClick={() => setOrientation((prev) => (prev === 'w' ? 'b' : 'w'))}
              title="Tahtayı Çevir (F)"
              aria-label="Tahtayı Çevir"
              className={`flex h-9 items-center justify-center gap-1 rounded-lg border border-[#2f2d27] bg-[#1f1e1a] text-[11px] font-semibold text-[#d9d2c4] transition-colors hover:border-[#d4af37]/60 hover:text-[#f5e3a3] ${
                isSpectator ? 'flex-1' : 'w-10 shrink-0'
              }`}
            >
              <FlipVertical2 className="h-4 w-4 text-[#d4af37]" />
              {isSpectator && <span>Tahtayı Çevir</span>}
            </button>
          </div>
        </aside>
      </div>
    </main>
  );
};

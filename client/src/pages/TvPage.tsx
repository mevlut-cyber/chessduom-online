import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Chess } from 'chess.js';
import type { Key } from 'chessground/types';
import {
  ExternalLink,
  Eye,
  FlipVertical2,
  Radio,
  Swords,
  Trophy,
  Tv,
} from 'lucide-react';
import { API_URL } from '../config';
import { ChessBoardPanel } from '../components/ChessBoardPanel';
import { soundEngine } from '../audio/soundEngine';
import { useSocket } from '../context/SocketContext';
import { useBoardSize } from '../hooks/useBoardSize';
import { emitWithAck } from '../services/socket';
import type { MoveRecord, PlayerColor } from '../types/chess';
import type {
  JoinRoomAck,
  OnlineClockSync,
  OnlineRoomState,
  TvGameItem,
} from '../types/online';
import { calculateMaterialFromFen, formatClockMs } from '../utils/chessHelpers';

const INITIAL_FEN = new Chess().fen();

export const TvPage: React.FC = () => {
  const { socket, getIdentity } = useSocket();
  const { boardSize, maxBoardSize, minBoardSize, handleResizeBoard, handleResizeEnd } =
    useBoardSize();

  const [tvGames, setTvGames] = useState<TvGameItem[]>([]);
  const [selectedRoomId, setSelectedRoomId] = useState<string | null>(null);
  const [roomState, setRoomState] = useState<OnlineRoomState | null>(null);
  const [orientation, setOrientation] = useState<PlayerColor>('w');
  const [displayClocks, setDisplayClocks] = useState<{ w: number; b: number }>({ w: 0, b: 0 });
  const [syncVersion, setSyncVersion] = useState<number>(0);

  const clockAnchorRef = useRef<{
    clocks: { w: number; b: number };
    turn: PlayerColor;
    running: boolean;
    receivedAt: number;
  } | null>(null);
  const prevPlyRef = useRef<number>(0);
  const moveListRef = useRef<HTMLDivElement | null>(null);

  const fetchTvList = useCallback(async () => {
    try {
      const resp = await fetch(`${API_URL}/api/tv`);
      const data = (await resp.json()) as {
        ok?: boolean;
        featured?: TvGameItem | null;
        games?: TvGameItem[];
      };
      if (data.ok && Array.isArray(data.games)) {
        setTvGames(data.games);
        setSelectedRoomId((curr) => {
          if (curr && data.games!.some((g) => g.roomId === curr)) return curr;
          return data.games![0]?.roomId ?? null;
        });
      }
    } catch {
      // yoksay
    }
  }, []);

  useEffect(() => {
    void fetchTvList();
    const onTvUpdated = (payload: { games?: TvGameItem[] }) => {
      if (!Array.isArray(payload?.games)) return;
      setTvGames(payload.games);
      setSelectedRoomId((curr) => {
        if (curr && payload.games!.some((g) => g.roomId === curr)) return curr;
        return payload.games![0]?.roomId ?? null;
      });
    };
    socket.on('tv_updated', onTvUpdated);
    return () => {
      socket.off('tv_updated', onTvUpdated);
    };
  }, [fetchTvList, socket]);

  // Seçili canlı maça izleyici (spectator) olarak abone ol
  useEffect(() => {
    if (!selectedRoomId) {
      setRoomState(null);
      clockAnchorRef.current = null;
      return;
    }

    let cancelled = false;
    prevPlyRef.current = 0;

    const joinAsSpectator = async () => {
      try {
        const identity = getIdentity('blitz');
        const res = await emitWithAck<JoinRoomAck>('join_room', {
          roomId: selectedRoomId,
          ...identity,
          silentSpectator: true,
        });
        if (!cancelled && res?.ok && res.state) {
          setRoomState(res.state);
          prevPlyRef.current = res.state.moves.length;
          clockAnchorRef.current = {
            clocks: { ...res.state.clocks },
            turn: res.state.turn,
            running: res.state.clockRunning && res.state.status === 'playing',
            receivedAt: Date.now(),
          };
          setDisplayClocks({ ...res.state.clocks });
          setSyncVersion((v) => v + 1);
        }
      } catch {
        // yoksay
      }
    };

    void joinAsSpectator();

    const onGameState = (state: OnlineRoomState) => {
      if (state.roomId !== selectedRoomId) return;
      setRoomState(state);
      clockAnchorRef.current = {
        clocks: { ...state.clocks },
        turn: state.turn,
        running: state.clockRunning && state.status === 'playing',
        receivedAt: Date.now(),
      };
      setDisplayClocks({ ...state.clocks });

      if (state.moves.length > prevPlyRef.current) {
        const latest = state.moves[state.moves.length - 1];
        if (latest.isCheck) soundEngine.playCheck();
        else if (latest.captured) soundEngine.playCapture();
        else soundEngine.playMove();
      }
      prevPlyRef.current = state.moves.length;
      setSyncVersion((v) => v + 1);
    };

    const onClockSync = (sync: OnlineClockSync) => {
      if (sync.roomId !== selectedRoomId) return;
      clockAnchorRef.current = {
        clocks: { ...sync.clocks },
        turn: sync.turn,
        running: sync.clockRunning,
        receivedAt: Date.now(),
      };
      setDisplayClocks({ ...sync.clocks });
    };

    socket.on('game_state', onGameState);
    socket.on('clock_sync', onClockSync);

    return () => {
      cancelled = true;
      socket.off('game_state', onGameState);
      socket.off('clock_sync', onClockSync);
      socket.emit('leave_room', { roomId: selectedRoomId });
    };
  }, [selectedRoomId, socket, getIdentity]);

  // Canlı saat enterpolasyonu
  useEffect(() => {
    const timer = window.setInterval(() => {
      const anchor = clockAnchorRef.current;
      if (!anchor || !anchor.running) return;
      const elapsed = Date.now() - anchor.receivedAt;
      const next = { ...anchor.clocks };
      next[anchor.turn] = Math.max(0, anchor.clocks[anchor.turn] - elapsed);
      setDisplayClocks(next);
    }, 100);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const el = moveListRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [roomState?.moves.length]);

  const moves = roomState?.moves ?? [];
  const latestMove = moves.length > 0 ? moves[moves.length - 1] : null;
  const lastMovePair = useMemo<[Key, Key] | undefined>(
    () => (latestMove ? [latestMove.from as Key, latestMove.to as Key] : undefined),
    [latestMove]
  );
  const material = useMemo(
    () => calculateMaterialFromFen(roomState?.fen ?? INITIAL_FEN),
    [roomState?.fen]
  );

  const sidePanelHeight = Math.max(440, Math.min(boardSize, maxBoardSize));

  // Aktif canlı maç yoksa zarif boş TV ekranı
  if (tvGames.length === 0 || !roomState) {
    return (
      <main className="mx-auto flex h-[calc(100vh-56px)] max-w-[620px] flex-col items-center justify-center px-4">
        <section className="w-full rounded-2xl border border-[#2b2924] bg-[#1e1d1a] p-8 text-center shadow-xl">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-[#d4af37]/45 bg-[#d4af37]/12 text-[#d4af37]">
            <Tv className="h-7 w-7" />
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#d4af37]/40 bg-[#d4af37]/10 px-3 py-0.5 text-[10px] font-bold tracking-wider text-[#d4af37] uppercase">
            <Radio className="h-3 w-3 animate-pulse" />
            ChessDuoM TV
          </span>
          <h1 className="mt-3 text-xl font-bold text-[#f4efe4]">
            Şu Anda Canlı Yayınlanan Maç Yok
          </h1>
          <p className="mt-2 text-xs leading-relaxed text-[#948e82]">
            Sunucuda bir online maç başladığında en yüksek ortalama Elo’ya sahip karşılaşma otomatik
            olarak burada canlı yayına alınır.
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#d4af37] px-4 py-2 text-xs font-bold text-[#161512] hover:bg-[#e5c455]"
            >
              <Swords className="h-3.5 w-3.5" />
              <span>Hızlı Maç Başlat</span>
            </Link>
            <Link
              to="/tournaments"
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#3a362e] bg-[#161512] px-4 py-2 text-xs font-semibold text-[#e6dfd2] hover:border-[#d4af37]/60"
            >
              <Trophy className="h-3.5 w-3.5 text-[#d4af37]" />
              <span>Arena Turnuvaları</span>
            </Link>
          </div>
        </section>
      </main>
    );
  }

  const topColor: PlayerColor = orientation === 'w' ? 'b' : 'w';
  const bottomColor: PlayerColor = orientation;

  const renderTvPlayer = (color: PlayerColor) => {
    const slot = roomState.players[color];
    const adv = color === 'w' ? material.whiteAdvantage : material.blackAdvantage;
    const isTurn = roomState.status === 'playing' && roomState.turn === color;
    return (
      <div className="flex items-center justify-between gap-2 bg-[#1a1916] px-3.5 py-2.5">
        <div className="flex min-w-0 items-center gap-2">
          <span
            className={`h-2.5 w-2.5 shrink-0 rounded-full border ${
              color === 'w'
                ? 'border-[#d8d1c2] bg-[#f2ede0]'
                : 'border-[#615c53] bg-[#141311]'
            } ${isTurn ? 'ring-2 ring-[#d4af37]/70' : ''}`}
          />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="truncate text-xs font-semibold text-[#f1ece0]">
                {slot?.name ?? (color === 'w' ? 'Beyaz' : 'Siyah')}
              </span>
              {adv > 0 && (
                <span className="font-mono text-[10px] font-bold text-[#d4af37]">+{adv}</span>
              )}
            </div>
            <div className="font-mono text-[10px] text-[#847e72]">{slot?.elo ?? 1500} Elo</div>
          </div>
        </div>
        <div
          className={`rounded-md border px-2.5 py-1 font-mono text-base font-bold tabular-nums ${
            isTurn
              ? 'border-[#d4af37]/80 bg-[#272318] text-[#f8e7a8]'
              : 'border-[#292722] bg-[#151411] text-[#8e887c]'
          }`}
        >
          {formatClockMs(displayClocks[color], false)}
        </div>
      </div>
    );
  };

  const moveRows: Array<{ num: number; white?: MoveRecord; black?: MoveRecord }> = [];
  for (let i = 0; i < moves.length; i += 2) {
    moveRows.push({ num: Math.floor(i / 2) + 1, white: moves[i], black: moves[i + 1] });
  }

  return (
    <main className="flex h-[calc(100vh-56px)] w-full items-center justify-center overflow-hidden px-3 py-3 sm:px-5">
      <div className="flex h-full max-h-full w-full max-w-[1360px] items-center justify-center gap-4">
        {/* Orta/Sol: Canlı Yayın Tahtası */}
        <div className="flex shrink-0 items-center justify-center">
          <ChessBoardPanel
            fen={roomState.fen}
            orientation={orientation}
            turnColor={roomState.turn}
            legalDests={new Map()}
            lastMove={lastMovePair}
            isInCheck={Boolean(latestMove?.isCheck)}
            canInteract={false}
            isViewingHistory={false}
            viewingPly={moves.length}
            totalPlies={moves.length}
            syncVersion={syncVersion}
            boardSize={boardSize}
            minBoardSize={minBoardSize}
            maxBoardSize={maxBoardSize}
            pendingPromotion={null}
            onResizeBoard={handleResizeBoard}
            onResizeEnd={handleResizeEnd}
            onUserMove={() => {}}
            onSelectPromotion={() => {}}
            onCancelPromotion={() => {}}
            onJumpToLive={() => {}}
          />
        </div>

        {/* Sağ Panel: Canlı Yayın Detayları + Diğer Aktif Maçlar Listesi */}
        <aside
          style={{ height: `${sidePanelHeight}px` }}
          className="hidden max-h-full w-[330px] shrink-0 flex-col overflow-hidden rounded-xl border border-[#2b2924] bg-[#1e1d1a] shadow-[0_14px_40px_rgba(0,0,0,0.45)] md:flex xl:w-[350px]"
        >
          {/* TV Canlı Başlık */}
          <div className="flex items-center justify-between border-b border-[#282621] bg-[#191815] px-3.5 py-2.5">
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded bg-[#4a1c1c] px-1.5 py-0.5 text-[10px] font-extrabold text-[#ff7b7b] uppercase">
                <Radio className="h-3 w-3 animate-pulse" />
                CANLI TV
              </span>
              <span className="font-mono text-[11px] font-semibold text-[#d4af37]">
                {roomState.timeControl.label} {roomState.timeControl.category}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setOrientation((o) => (o === 'w' ? 'b' : 'w'))}
                title="Tahtayı Çevir"
                className="flex h-7 w-7 items-center justify-center rounded border border-[#2e2c26] bg-[#161512] text-[#d4af37] hover:border-[#d4af37]/60"
              >
                <FlipVertical2 className="h-3.5 w-3.5" />
              </button>
              <Link
                to={`/game/${roomState.roomId}`}
                title="Maç odasına izleyici olarak gir"
                className="inline-flex h-7 items-center gap-1 rounded border border-[#d4af37]/45 bg-[#d4af37]/12 px-2 text-[10px] font-bold text-[#f3df96] hover:bg-[#d4af37]/25"
              >
                <Eye className="h-3 w-3" />
                <span>Odaya Gir</span>
              </Link>
            </div>
          </div>

          <div className="border-b border-[#282621]">{renderTvPlayer(topColor)}</div>

          {/* Canlı Hamle Akışı */}
          <div
            ref={moveListRef}
            className="min-h-[110px] flex-1 overflow-y-auto px-2.5 py-2 custom-scrollbar"
          >
            {moveRows.length === 0 ? (
              <div className="flex h-full items-center justify-center text-[11px] text-[#7c766b]">
                Açılış hamleleri bekleniyor...
              </div>
            ) : (
              <div className="space-y-0.5 font-mono text-xs">
                {moveRows.map((row) => (
                  <div
                    key={row.num}
                    className="grid grid-cols-[28px_1fr_1fr] items-center gap-1 rounded px-1 py-0.5 odd:bg-[#23211d]/55"
                  >
                    <span className="text-right text-[10px] text-[#6d685e]">{row.num}.</span>
                    <span className="px-1.5 text-[#ede7da]">{row.white?.san ?? ''}</span>
                    <span className="px-1.5 text-[#cfc8ba]">{row.black?.san ?? ''}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="border-t border-[#282621]">{renderTvPlayer(bottomColor)}</div>

          {/* Diğer Canlı Maçlar Listesi (Tıklayınca İzle) */}
          <div className="flex max-h-[42%] flex-col border-t border-[#2b2924] bg-[#161512]">
            <div className="flex items-center justify-between border-b border-[#25231e] px-3.5 py-2">
              <span className="text-[10px] font-bold tracking-wider text-[#9c968a] uppercase">
                Aktif Canlı Maçlar ({tvGames.length})
              </span>
              <span className="text-[10px] text-[#7c766b]">Elo Sıralı</span>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto py-1 custom-scrollbar">
              {tvGames.map((g) => {
                const isSelected = g.roomId === selectedRoomId;
                return (
                  <div
                    key={g.roomId}
                    className={`flex items-center justify-between gap-2 px-3 py-2 text-xs transition-colors ${
                      isSelected
                        ? 'border-l-2 border-[#d4af37] bg-[#242119]'
                        : 'border-l-2 border-transparent hover:bg-[#1e1d1a]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedRoomId(g.roomId)}
                      className="min-w-0 flex-1 text-left"
                    >
                      <div className="flex items-center gap-1.5">
                        <span className="truncate font-semibold text-[#f1ece0]">
                          {g.players.w.name} – {g.players.b.name}
                        </span>
                      </div>
                      <div className="mt-0.5 flex items-center gap-2 font-mono text-[10px] text-[#847e72]">
                        <span className="text-[#d4af37]">Ø {g.avgElo} Elo</span>
                        <span>•</span>
                        <span>{g.timeControl.label}</span>
                        <span>•</span>
                        <span>{Math.ceil(g.movesCount / 2)} hamle</span>
                      </div>
                    </button>

                    <Link
                      to={`/game/${g.roomId}`}
                      title="İzleyici olarak tam ekranda aç"
                      className="flex h-7 w-7 shrink-0 items-center justify-center rounded border border-[#2d2b25] bg-[#1a1916] text-[#bfb9ac] hover:border-[#d4af37]/60 hover:text-[#d4af37]"
                    >
                      <ExternalLink className="h-3 w-3" />
                    </Link>
                  </div>
                );
              })}
            </div>
          </div>
        </aside>
      </div>
    </main>
  );
};

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Bot,
  Clock,
  Flame,
  Link2,
  Loader2,
  Monitor,
  Puzzle,
  Shield,
  Shuffle,
  Trophy,
  Users,
  WifiOff,
  X,
} from 'lucide-react';
import { API_URL } from '../config';
import { MiniBoardPreview } from '../components/MiniBoardPreview';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import { getDailyPuzzle } from '../data/puzzles';
import { emitWithAck } from '../services/socket';
import type {
  AckResponse,
  ArenaTournamentSummary,
  CreateRoomAck,
  TeamSummary,
} from '../types/online';
import {
  ALL_TIME_CONTROLS,
  DEFAULT_TIME_CONTROL,
  DIFFICULTY_CONFIGS,
  LOBBY_TIME_CONTROLS,
  type DifficultyLevel,
  type PlayRouteConfig,
  type SidePreference,
  type TimeControl,
} from '../types/chess';

type ModalType = 'ai' | 'friend' | null;
type FriendPlayMode = 'online' | 'local';

const ONLINE_TIME_CONTROLS: TimeControl[] = [
  ...LOBBY_TIME_CONTROLS.slice(0, 5),
  {
    id: '5+3',
    label: '5+3',
    category: 'Blitz',
    ratingCategory: 'blitz',
    initialSeconds: 300,
    incrementSeconds: 3,
  },
  ...LOBBY_TIME_CONTROLS.slice(5),
];

function formatSidebarCountdown(t: ArenaTournamentSummary, nowMs: number): string {
  if (t.status === 'upcoming') {
    const diffSec = Math.max(0, Math.floor((t.startsAt - nowMs) / 1000));
    const hrs = Math.floor(diffSec / 3600);
    const mins = Math.floor((diffSec % 3600) / 60);
    const secs = diffSec % 60;
    if (hrs > 0) return `Başlamasına ${hrs} sa ${mins} dk`;
    if (mins > 0) return `Başlamasına ${mins} dk ${String(secs).padStart(2, '0')} sn`;
    return `Başlamasına ${secs} sn`;
  }
  if (t.status === 'active') {
    const diffSec = Math.max(0, Math.floor((t.endsAt - nowMs) / 1000));
    const mins = Math.floor(diffSec / 60);
    const secs = diffSec % 60;
    if (mins > 0) return `Canlı • ${mins} dk kaldı`;
    return `Canlı • ${secs} sn kaldı`;
  }
  return 'Tamamlandı';
}

export const LobbyPage: React.FC = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { socket, connected, serverStats, getIdentity } = useSocket();
  const dialogRef = useRef<HTMLDialogElement | null>(null);

  const [tournaments, setTournaments] = useState<ArenaTournamentSummary[]>([]);
  const [myTeamIds, setMyTeamIds] = useState<string[]>([]);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const dailyPuzzle = useMemo(() => getDailyPuzzle(), []);
  const dailyTurnColor = useMemo(() => (dailyPuzzle.fen.split(' ')[1] === 'b' ? 'b' : 'w'), [dailyPuzzle]);

  useEffect(() => {
    let cancelled = false;
    const loadSidebarData = async () => {
      try {
        const [trnRes, teamRes] = await Promise.all([
          fetch(`${API_URL}/api/tournaments`),
          user?.username
            ? fetch(`${API_URL}/api/teams?username=${encodeURIComponent(user.username)}`)
            : Promise.resolve(null),
        ]);
        const trnJson = (await trnRes.json()) as {
          ok?: boolean;
          tournaments?: ArenaTournamentSummary[];
        };
        if (!cancelled && trnJson.ok && Array.isArray(trnJson.tournaments)) {
          setTournaments(trnJson.tournaments);
        }
        if (teamRes) {
          const teamJson = (await teamRes.json()) as { ok?: boolean; teams?: TeamSummary[] };
          if (!cancelled && teamJson.ok && Array.isArray(teamJson.teams)) {
            setMyTeamIds(teamJson.teams.filter((tm) => tm.isMember).map((tm) => tm.id));
          }
        } else if (!cancelled) {
          setMyTeamIds([]);
        }
      } catch {
        // yoksay
      }
    };

    void loadSidebarData();

    const onTournamentsUpdated = (payload: { tournaments?: ArenaTournamentSummary[] }) => {
      if (Array.isArray(payload?.tournaments)) {
        setTournaments(payload.tournaments);
      }
    };
    const onTeamsUpdated = () => {
      void loadSidebarData();
    };

    socket.on('tournaments_list_updated', onTournamentsUpdated);
    socket.on('teams_list_updated', onTeamsUpdated);
    return () => {
      cancelled = true;
      socket.off('tournaments_list_updated', onTournamentsUpdated);
      socket.off('teams_list_updated', onTeamsUpdated);
    };
  }, [socket, user?.username]);

  useEffect(() => {
    const tick = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(tick);
  }, []);

  const sidebarTournaments = useMemo(() => {
    const teamSet = new Set(myTeamIds);
    const liveOrUpcoming = tournaments.filter((t) => {
      if (t.status === 'finished') return false;
      if (t.teamId) {
        // Kulübe özel turnuvalar üyelere (veya resmi kulüp turnuvasıysa herkese) görünür
        return teamSet.has(t.teamId) || t.teamId === 'chessduom-resmi';
      }
      return true;
    });
    // Öncelik: Saatlik 3+0 Blitz Arena + Kulüp Turnuvaları + diğer aktif turnuvalar
    return liveOrUpcoming
      .sort((a, b) => {
        const aPrio = a.isHourly ? 0 : a.teamId ? 1 : 2;
        const bPrio = b.isHourly ? 0 : b.teamId ? 1 : 2;
        if (aPrio !== bPrio) return aPrio - bPrio;
        if (a.status !== b.status) return a.status === 'active' ? -1 : 1;
        return a.startsAt - b.startsAt;
      })
      .slice(0, 4);
  }, [tournaments, myTeamIds]);

  const [activeModal, setActiveModal] = useState<ModalType>(null);
  const [friendMode, setFriendMode] = useState<FriendPlayMode>('online');
  const [aiDifficulty, setAiDifficulty] = useState<DifficultyLevel>(2);
  const [preferredSide, setPreferredSide] = useState<SidePreference>('random');
  const [selectedTimeControl, setSelectedTimeControl] = useState<TimeControl>(DEFAULT_TIME_CONTROL);
  const [autoFlipLocal, setAutoFlipLocal] = useState<boolean>(false);
  const [creatingRoom, setCreatingRoom] = useState<boolean>(false);
  const [roomError, setRoomError] = useState<string | null>(null);

  // Canlı hızlı eşleşme kuyruğu (matchmaking) durumu
  const [queuedTcId, setQueuedTcId] = useState<string | null>(null);
  const [queueError, setQueueError] = useState<string | null>(null);
  const queuedTcRef = useRef<string | null>(null);

  useEffect(() => {
    queuedTcRef.current = queuedTcId;
  }, [queuedTcId]);

  // Sayfadan ayrılırken veya bağlantı koparsa kuyruktan temizce çık
  useEffect(() => {
    if (!connected && queuedTcRef.current) {
      setQueuedTcId(null);
    }
  }, [connected]);

  useEffect(() => {
    return () => {
      if (queuedTcRef.current) {
        socket.emit('leave_queue');
      }
    };
  }, [socket]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (activeModal) {
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [activeModal]);

  const leaveQueueIfActive = () => {
    if (queuedTcRef.current) {
      setQueuedTcId(null);
      socket.emit('leave_queue');
    }
  };

  const launchLocalMatch = (routeConfig: PlayRouteConfig) => {
    leaveQueueIfActive();
    setActiveModal(null);
    navigate('/play', { state: routeConfig });
  };

  const handleQuickPairingClick = async (tc: TimeControl) => {
    setQueueError(null);

    // Zaten bu tempoda rakip aranıyorsa iptal et
    if (queuedTcId === tc.id) {
      setQueuedTcId(null);
      socket.emit('leave_queue');
      return;
    }

    if (!connected) {
      setQueueError('Sunucuya bağlanılamadı. Lütfen biraz bekleyin.');
      return;
    }

    setQueuedTcId(tc.id);
    try {
      const identity = getIdentity(tc.ratingCategory);
      const res = await emitWithAck<AckResponse & { matched?: boolean }>('join_queue', {
        ...identity,
        timeControl: {
          initialSeconds: tc.initialSeconds,
          incrementSeconds: tc.incrementSeconds,
          label: tc.label,
          category: tc.category,
          ratingCategory: tc.ratingCategory,
        },
      });
      if (!res?.ok) {
        setQueuedTcId(null);
        setQueueError(res?.error ?? 'Eşleşme kuyruğuna girilemedi.');
      }
    } catch (err) {
      setQueuedTcId(null);
      setQueueError(err instanceof Error ? err.message : 'Sunucu yanıt vermedi.');
    }
  };

  const handleCreateOnlineRoom = async () => {
    if (creatingRoom) return;
    leaveQueueIfActive();
    setRoomError(null);
    setCreatingRoom(true);

    try {
      const identity = getIdentity(selectedTimeControl.ratingCategory);
      const tc =
        selectedTimeControl.initialSeconds > 0 ? selectedTimeControl : DEFAULT_TIME_CONTROL;
      const res = await emitWithAck<CreateRoomAck>('create_room', {
        ...identity,
        color: preferredSide,
        rated: true,
        timeControl: {
          initialSeconds: tc.initialSeconds,
          incrementSeconds: tc.incrementSeconds,
          label: tc.label,
          category: tc.category,
          ratingCategory: tc.ratingCategory,
        },
      });

      if (!res?.ok || !res.roomId) {
        setRoomError(res?.error ?? 'Oda oluşturulamadı. Lütfen tekrar deneyin.');
        return;
      }

      setActiveModal(null);
      navigate(`/game/${res.roomId}`);
    } catch (err) {
      setRoomError(
        err instanceof Error
          ? err.message
          : 'Oyun sunucusuna bağlanılamadı. Sunucunun çalıştığından emin olun.'
      );
    } finally {
      setCreatingRoom(false);
    }
  };

  const handleStartModalMatch = (e: React.FormEvent) => {
    e.preventDefault();
    if (activeModal === 'ai') {
      launchLocalMatch({
        mode: 'ai',
        difficulty: aiDifficulty,
        playerSide: preferredSide,
        timeControl: selectedTimeControl,
      });
    } else if (activeModal === 'friend') {
      if (friendMode === 'online') {
        void handleCreateOnlineRoom();
      } else {
        launchLocalMatch({
          mode: 'local',
          difficulty: 2,
          playerSide: 'w',
          timeControl: selectedTimeControl,
          whiteName: 'Oyuncu 1',
          blackName: 'Oyuncu 2',
          autoFlipLocal,
        });
      }
    }
  };

  const onlinePlayers = serverStats?.onlinePlayers ?? 1;
  const activeGames = serverStats?.activeGames ?? 0;

  return (
    <main className="mx-auto flex min-h-[calc(100vh-3.5rem)] w-full max-w-[1040px] flex-col-reverse items-center justify-center gap-6 px-4 py-8 lg:flex-row lg:items-center lg:justify-center lg:gap-8">
      {/* Sol Sütun: Lichess Tarzı Dar Bilgi Paneli (Yaklaşan Turnuvalar + Günün Bulmacası) */}
      <aside
        aria-label="Turnuvalar ve Günün Bulmacası"
        className="flex w-full max-w-[590px] shrink-0 flex-col gap-3.5 lg:w-72"
      >
        {/* Yaklaşan & Canlı Turnuvalar Kutusu */}
        <section className="overflow-hidden rounded-xl border border-[#2a2824] bg-[#1e1d1a]">
          <div className="flex items-center justify-between border-b border-[#292722] px-3.5 py-2.5">
            <div className="flex items-center gap-2">
              <Trophy className="h-3.5 w-3.5 text-[#d4af37]" />
              <h2 className="text-[11px] font-bold tracking-wider text-[#dcd5c7] uppercase">
                Yaklaşan Turnuvalar
              </h2>
            </div>
            <Link
              to="/tournaments"
              className="text-[10px] font-semibold text-[#d4af37] hover:underline"
            >
              Tümü →
            </Link>
          </div>

          <div className="divide-y divide-[#26241f]">
            {sidebarTournaments.length === 0 ? (
              <div className="px-3.5 py-4 text-center text-[11px] text-[#7c766b]">
                Saatlik turnuvalar hazırlanıyor...
              </div>
            ) : (
              sidebarTournaments.map((t) => {
                const isLive = t.status === 'active';
                return (
                  <Link
                    key={t.id}
                    to={`/tournament/${t.id}`}
                    className="group block px-3.5 py-2.5 transition-colors hover:bg-[#25231e]"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                              isLive
                                ? 'bg-[#4caf78] shadow-[0_0_6px_rgba(76,175,120,0.85)]'
                                : 'bg-[#d4af37]'
                            }`}
                          />
                          <span className="truncate text-xs font-semibold text-[#eee8db] transition-colors group-hover:text-[#f6e4a3]">
                            {t.name}
                          </span>
                        </div>

                        <div className="mt-1 flex items-center gap-1.5 text-[10px]">
                          <Clock className="h-3 w-3 shrink-0 text-[#d4af37]/80" />
                          <span
                            className={`font-mono tabular-nums ${
                              isLive ? 'font-semibold text-[#7ee0a8]' : 'text-[#b5afa2]'
                            }`}
                          >
                            {formatSidebarCountdown(t, nowMs)}
                          </span>
                        </div>
                      </div>

                      <div className="flex shrink-0 flex-col items-end gap-1">
                        <span className="rounded border border-[#d4af37]/35 bg-[#d4af37]/10 px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#e6c65d]">
                          {t.timeControl.label}
                        </span>
                        <span className="inline-flex items-center gap-0.5 font-mono text-[10px] text-[#8d877b]">
                          <Users className="h-2.5 w-2.5" />
                          {t.playerCount}
                        </span>
                      </div>
                    </div>

                    {(t.teamName || t.isHourly) && (
                      <div className="mt-1.5 flex items-center gap-1.5 text-[10px]">
                        {t.teamName ? (
                          <span className="inline-flex items-center gap-1 rounded bg-[#d4af37]/12 px-1.5 py-0.5 text-[#d4af37]">
                            <Shield className="h-2.5 w-2.5" />
                            <span className="max-w-[160px] truncate">{t.teamName}</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[#8c867a]">
                            <Flame className="h-2.5 w-2.5 text-[#f97316]" />
                            <span>Otomatik Saatlik Arena • {t.durationMinutes} dk</span>
                          </span>
                        )}
                      </div>
                    )}
                  </Link>
                );
              })
            )}
          </div>
        </section>

        {/* Günün Bulmacası Mini Kartı */}
        <Link
          to={`/puzzles?puzzle=${encodeURIComponent(dailyPuzzle.id)}`}
          className="group overflow-hidden rounded-xl border border-[#2a2824] bg-[#1e1d1a] p-3.5 transition-all hover:border-[#d4af37]/75 hover:bg-[#24221d] hover:shadow-[0_0_24px_rgba(212,175,55,0.12)]"
        >
          <div className="mb-2.5 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <Puzzle className="h-3.5 w-3.5 text-[#d4af37]" />
              <span className="text-[11px] font-bold tracking-wider text-[#dcd5c7] uppercase">
                Günün Bulmacası
              </span>
            </div>
            <span className="rounded bg-[#d4af37]/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#e6c65d]">
              {dailyPuzzle.rating}
            </span>
          </div>

          <div className="flex justify-center">
            <MiniBoardPreview fen={dailyPuzzle.fen} orientation={dailyTurnColor} size={216} />
          </div>

          <div className="mt-2.5 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold text-[#f1ece0] transition-colors group-hover:text-[#f6e4a3]">
                {dailyPuzzle.title}
              </p>
              <p className="text-[10px] text-[#8d877b]">
                {dailyTurnColor === 'w' ? 'Beyaz Oynar' : 'Siyah Oynar'} • {dailyPuzzle.category}
              </p>
            </div>
            <span className="shrink-0 text-[11px] font-bold text-[#d4af37] group-hover:underline">
              Çöz →
            </span>
          </div>
        </Link>
      </aside>

      {/* Orta Alan: Lichess İkonik Minimalist 3x3 Hızlı Eşleşme Izgarası */}
      <div className="flex w-full max-w-[590px] flex-1 flex-col items-center">
      <section
        aria-label="Hızlı Eşleşme"
        className="grid w-full max-w-[590px] grid-cols-3 gap-2.5 sm:gap-3.5"
      >
        {LOBBY_TIME_CONTROLS.map((tc) => {
          const isSearchingThis = queuedTcId === tc.id;
          return (
            <button
              key={tc.id}
              type="button"
              onClick={() => void handleQuickPairingClick(tc)}
              aria-pressed={isSearchingThis}
              className={`group relative flex aspect-[1.22/1] flex-col items-center justify-center rounded-xl border p-3 text-center transition-all duration-150 active:scale-[0.98] ${
                isSearchingThis
                  ? 'border-[#d4af37] bg-[#262217] shadow-[0_0_28px_rgba(212,175,55,0.22)]'
                  : 'border-[#2a2824] bg-[#1e1d1a] hover:border-[#d4af37]/80 hover:bg-[#25231e] hover:shadow-[0_0_24px_rgba(212,175,55,0.12)]'
              }`}
            >
              {isSearchingThis ? (
                <div className="flex flex-col items-center justify-center gap-1.5">
                  <Loader2 className="h-6 w-6 animate-spin text-[#d4af37]" />
                  <span className="font-mono text-xs font-bold text-[#f6e4a3]">
                    {tc.label} {tc.category}
                  </span>
                  <span className="text-[11px] font-medium text-[#d4af37]">
                    Rakip aranıyor... (İptal)
                  </span>
                </div>
              ) : (
                <>
                  <span className="font-mono text-2xl font-light tracking-tight text-[#ebe5d8] transition-colors group-hover:text-[#f8e7a8] sm:text-3xl">
                    {tc.label}
                  </span>
                  <span className="mt-1 text-xs font-medium tracking-wide text-[#8f897d] transition-colors group-hover:text-[#d4af37]">
                    {tc.category}
                  </span>
                </>
              )}
            </button>
          );
        })}

        {/* 8. Kare: Arkadaşınla Oyna */}
        <button
          type="button"
          onClick={() => {
            setFriendMode('online');
            setPreferredSide('random');
            setSelectedTimeControl(ONLINE_TIME_CONTROLS[3]);
            setRoomError(null);
            setActiveModal('friend');
          }}
          className="group flex aspect-[1.22/1] flex-col items-center justify-center gap-1.5 rounded-xl border border-[#d4af37]/30 bg-[#1e1d1a] p-3 text-center transition-all duration-150 hover:border-[#d4af37] hover:bg-[#26231c] hover:shadow-[0_0_24px_rgba(212,175,55,0.16)] active:scale-[0.98]"
        >
          <Users className="h-6 w-6 text-[#d4af37]/90 transition-colors group-hover:text-[#d4af37]" />
          <span className="text-xs font-semibold leading-tight text-[#ece6d9] sm:text-sm">
            Arkadaşınla Oyna
          </span>
          <span className="text-[10px] text-[#a79c7e]">Canlı Davet Linki</span>
        </button>

        {/* 9. Kare: Bilgisayara Karşı */}
        <button
          type="button"
          onClick={() => {
            setPreferredSide('w');
            setSelectedTimeControl(DEFAULT_TIME_CONTROL);
            setRoomError(null);
            setActiveModal('ai');
          }}
          className="group flex aspect-[1.22/1] flex-col items-center justify-center gap-1.5 rounded-xl border border-[#2a2824] bg-[#1e1d1a] p-3 text-center transition-all duration-150 hover:border-[#d4af37]/80 hover:bg-[#25231e] hover:shadow-[0_0_26px_rgba(212,175,55,0.14)] active:scale-[0.98]"
        >
          <Bot className="h-6 w-6 text-[#b7b0a2] transition-colors group-hover:text-[#d4af37]" />
          <span className="text-xs font-semibold leading-tight text-[#f0e9da] sm:text-sm">
            Bilgisayara Karşı
          </span>
          <span className="text-[10px] text-[#847e72]">Seviye 1–4</span>
        </button>
      </section>

      {queueError && (
        <div
          role="alert"
          className="mt-4 rounded-lg border border-[#7a3333] bg-[#2c1919] px-3.5 py-2 text-xs text-[#f2a6a6]"
        >
          {queueError}
        </div>
      )}

      {/* Alt Bilgi: Sunucudan Canlı Çevrimiçi Oyuncu ve Aktif Maç Sayacı */}
      <footer className="mt-8 flex flex-col items-center gap-1.5 text-center">
        <div className="flex items-center gap-2 text-xs text-[#9c968a]">
          <span
            className={`inline-block h-2 w-2 rounded-full ${
              connected
                ? 'bg-[#4caf78] shadow-[0_0_8px_rgba(76,175,120,0.75)]'
                : 'bg-[#c95b5b]'
            }`}
          />
          {connected ? (
            <>
              <span>
                <strong className="font-semibold text-[#dcd5c7] tabular-nums">
                  {onlinePlayers.toLocaleString('tr-TR')}
                </strong>{' '}
                Çevrimiçi Oyuncu
              </span>
              <span className="text-[#4c4840]">•</span>
              <span>
                <strong className="font-semibold text-[#dcd5c7] tabular-nums">
                  {activeGames.toLocaleString('tr-TR')}
                </strong>{' '}
                Aktif Maç
              </span>
            </>
          ) : (
            <span className="inline-flex items-center gap-1.5 text-[#c78686]">
              <WifiOff className="h-3.5 w-3.5" />
              Oyun sunucusuna bağlanılıyor...
            </span>
          )}
        </div>
        <p className="text-[11px] tracking-wide text-[#6d685e]">
          {queuedTcId
            ? 'Elo puanına yakın bir rakip aranıyor — iptal etmek için kutucuğa tekrar tıkla'
            : 'Hızlı Başla — Bir tempoya tıkla ve dereceli canlı maça eşleş'}
        </p>
      </footer>
      </div>

      {/* Sade Maç Kurulum Diyaloğu (Arkadaşınla Oyna / Bilgisayara Karşı) */}
      <dialog
        ref={dialogRef}
        onCancel={(e) => {
          e.preventDefault();
          if (!creatingRoom) setActiveModal(null);
        }}
        onClick={(e) => {
          if (e.target === dialogRef.current && !creatingRoom) setActiveModal(null);
        }}
        className="m-auto w-[min(92vw,460px)] rounded-xl border border-[#d4af37]/35 bg-[#1e1d1a] p-0 text-[#e6e1d6] shadow-[0_24px_64px_rgba(0,0,0,0.78)] backdrop:bg-black/75 backdrop:backdrop-blur-xs"
      >
        {activeModal && (
          <form onSubmit={handleStartModalMatch} className="flex flex-col">
            <div className="flex items-center justify-between border-b border-[#2b2924] px-5 py-3.5">
              <div className="flex items-center gap-2">
                {activeModal === 'ai' ? (
                  <Bot className="h-4 w-4 text-[#d4af37]" />
                ) : (
                  <Users className="h-4 w-4 text-[#d4af37]" />
                )}
                <h2 className="text-sm font-bold text-[#f3eee3]">
                  {activeModal === 'ai' ? 'Bilgisayara Karşı Oyna' : 'Arkadaşınla Oyna'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => !creatingRoom && setActiveModal(null)}
                aria-label="Kapat"
                className="rounded-md p-1 text-[#8f897d] hover:bg-[#2a2824] hover:text-[#f2ede2]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-4 px-5 py-4">
              {activeModal === 'friend' && (
                <div className="grid grid-cols-2 gap-1.5 rounded-lg border border-[#2b2924] bg-[#161512] p-1">
                  <button
                    type="button"
                    onClick={() => {
                      setFriendMode('online');
                      setRoomError(null);
                      if (selectedTimeControl.initialSeconds === 0) {
                        setSelectedTimeControl(DEFAULT_TIME_CONTROL);
                      }
                    }}
                    className={`flex items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-semibold transition-colors ${
                      friendMode === 'online'
                        ? 'bg-[#d4af37] text-[#161512]'
                        : 'text-[#a7a195] hover:text-[#f2ede2]'
                    }`}
                  >
                    <Link2 className="h-3.5 w-3.5" />
                    <span>Canlı Davet Linki</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setFriendMode('local');
                      setRoomError(null);
                    }}
                    className={`flex items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-semibold transition-colors ${
                      friendMode === 'local'
                        ? 'bg-[#d4af37] text-[#161512]'
                        : 'text-[#a7a195] hover:text-[#f2ede2]'
                    }`}
                  >
                    <Monitor className="h-3.5 w-3.5" />
                    <span>Aynı Ekranda</span>
                  </button>
                </div>
              )}

              {activeModal === 'ai' && (
                <div className="space-y-1.5">
                  <span className="text-[11px] font-semibold tracking-wider text-[#9c968a] uppercase">
                    Zorluk Seviyesi
                  </span>
                  <div className="grid grid-cols-4 gap-2">
                    {([1, 2, 3, 4] as DifficultyLevel[]).map((lvl) => {
                      const cfg = DIFFICULTY_CONFIGS[lvl];
                      const active = aiDifficulty === lvl;
                      return (
                        <button
                          key={lvl}
                          type="button"
                          onClick={() => setAiDifficulty(lvl)}
                          className={`flex flex-col items-center rounded-lg border py-2 transition-all ${
                            active
                              ? 'border-[#d4af37] bg-[#d4af37]/15 text-[#f6f1e4]'
                              : 'border-[#2e2c26] bg-[#161512] text-[#a7a195] hover:border-[#444038]'
                          }`}
                        >
                          <span className="text-xs font-bold text-[#d4af37]">Sv.{lvl}</span>
                          <span className="text-[11px]">{cfg.shortName}</span>
                          <span className="font-mono text-[10px] text-[#7c766c]">{cfg.elo}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="space-y-1.5">
                <span className="text-[11px] font-semibold tracking-wider text-[#9c968a] uppercase">
                  Süre ve Artış (Tempo)
                </span>
                <div className="grid grid-cols-4 gap-1.5">
                  {(activeModal === 'friend' && friendMode === 'online'
                    ? ONLINE_TIME_CONTROLS
                    : ALL_TIME_CONTROLS
                  ).map((tc) => {
                    const active = selectedTimeControl.id === tc.id;
                    return (
                      <button
                        key={tc.id}
                        type="button"
                        onClick={() => setSelectedTimeControl(tc)}
                        className={`rounded-lg border py-1.5 text-center transition-all ${
                          active
                            ? 'border-[#d4af37] bg-[#d4af37]/15 text-[#f5f0e5]'
                            : 'border-[#2e2c26] bg-[#161512] text-[#a7a195] hover:border-[#444038]'
                        }`}
                      >
                        <div className="font-mono text-xs font-semibold">{tc.label}</div>
                        <div className="text-[9px] text-[#7c766c]">{tc.category}</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {(activeModal === 'ai' || friendMode === 'online') && (
                <div className="space-y-1.5">
                  <span className="text-[11px] font-semibold tracking-wider text-[#9c968a] uppercase">
                    Taş Rengin
                  </span>
                  <div className="grid grid-cols-3 gap-2">
                    {(
                      [
                        { id: 'w', label: 'Beyaz', sym: '♔' },
                        { id: 'random', label: 'Rastgele', sym: null },
                        { id: 'b', label: 'Siyah', sym: '♚' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setPreferredSide(opt.id)}
                        className={`flex items-center justify-center gap-1.5 rounded-lg border py-2 text-xs font-medium transition-all ${
                          preferredSide === opt.id
                            ? 'border-[#d4af37] bg-[#d4af37]/15 text-[#f5f0e5]'
                            : 'border-[#2e2c26] bg-[#161512] text-[#a7a195] hover:border-[#444038]'
                        }`}
                      >
                        {opt.sym ? (
                          <span className="text-base leading-none">{opt.sym}</span>
                        ) : (
                          <Shuffle className="h-3.5 w-3.5 text-[#d4af37]" />
                        )}
                        <span>{opt.label}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {activeModal === 'friend' && friendMode === 'local' && (
                <label className="flex cursor-pointer items-center justify-between rounded-lg border border-[#2c2a24] bg-[#161512] px-3 py-2 text-xs text-[#ccc6b8]">
                  <span>Her hamlede tahtayı otomatik çevir</span>
                  <input
                    type="checkbox"
                    checked={autoFlipLocal}
                    onChange={(e) => setAutoFlipLocal(e.target.checked)}
                    className="h-4 w-4 accent-[#d4af37]"
                  />
                </label>
              )}

              {roomError && (
                <div
                  role="alert"
                  className="rounded-lg border border-[#b94444]/60 bg-[#361b1b] px-3 py-2 text-xs text-[#f2a6a6]"
                >
                  {roomError}
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-[#2b2924] bg-[#171613] px-5 py-3">
              <button
                type="button"
                disabled={creatingRoom}
                onClick={() => setActiveModal(null)}
                className="rounded-lg px-3.5 py-2 text-xs font-medium text-[#aaa498] hover:bg-[#25231f] disabled:opacity-40"
              >
                Vazgeç
              </button>
              <button
                type="submit"
                disabled={
                  creatingRoom || (activeModal === 'friend' && friendMode === 'online' && !connected)
                }
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#d4af37] px-5 py-2 text-xs font-bold text-[#161512] transition-colors hover:bg-[#e5c455] disabled:cursor-not-allowed disabled:opacity-45"
              >
                {creatingRoom && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                {activeModal === 'friend' && friendMode === 'online' ? (
                  <>
                    {!creatingRoom && <Link2 className="h-3.5 w-3.5" />}
                    <span>{creatingRoom ? 'Oluşturuluyor...' : 'Davet Linki Oluştur'}</span>
                  </>
                ) : (
                  <span>Maçı Başlat</span>
                )}
              </button>
            </div>
          </form>
        )}
      </dialog>
    </main>
  );
};

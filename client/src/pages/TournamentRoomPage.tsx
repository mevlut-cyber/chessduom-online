import React, { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Clock,
  Crown,
  Eye,
  Flame,
  Loader2,
  LogOut,
  Pause,
  Play,
  Shield,
  Swords,
  Trophy,
  Users,
} from 'lucide-react';
import { API_URL } from '../config';
import { useSocket } from '../context/SocketContext';
import { emitWithAck } from '../services/socket';
import type { ArenaTournamentDetail } from '../types/online';

function formatCountdown(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export const TournamentRoomPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const { socket, connected, playerId, getIdentity } = useSocket();

  const [tournament, setTournament] = useState<ArenaTournamentDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [busy, setBusy] = useState(false);

  const watchTournament = useCallback(async () => {
    if (!id) return;
    try {
      const res = await emitWithAck<{
        ok: boolean;
        tournament?: ArenaTournamentDetail;
        error?: string;
      }>('tournament_watch', { tournamentId: id }, 5000);
      if (res?.ok && res.tournament) {
        setTournament(res.tournament);
        setError(null);
        setLoading(false);
        return;
      }
    } catch {
      // REST fallback
    }

    try {
      const resp = await fetch(`${API_URL}/api/tournaments/${encodeURIComponent(id)}`);
      const data = (await resp.json()) as {
        ok?: boolean;
        tournament?: ArenaTournamentDetail;
        error?: string;
      };
      if (data.ok && data.tournament) {
        setTournament(data.tournament);
        setError(null);
      } else {
        setError(data.error ?? 'Turnuva bulunamadı.');
      }
    } catch {
      setError('Turnuva bilgisi alınamadı.');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    if (!id) return;
    setLoading(true);
    void watchTournament();

    const onUpdated = (detail: ArenaTournamentDetail) => {
      if (detail.id === id) {
        setTournament(detail);
      }
    };
    const onConnect = () => void watchTournament();

    socket.on('tournament_updated', onUpdated);
    socket.on('connect', onConnect);

    return () => {
      socket.off('tournament_updated', onUpdated);
      socket.off('connect', onConnect);
      socket.emit('tournament_unwatch', { tournamentId: id });
    };
  }, [id, socket, watchTournament]);

  useEffect(() => {
    const t = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, []);

  const myEntry = tournament?.standings.find((p) => p.playerId === playerId) ?? null;

  const handleJoin = async () => {
    if (!tournament || busy) return;
    setBusy(true);
    try {
      const identity = getIdentity(tournament.timeControl.ratingCategory);
      const res = await emitWithAck<{
        ok: boolean;
        tournament?: ArenaTournamentDetail;
        error?: string;
      }>('tournament_join', {
        tournamentId: tournament.id,
        ...identity,
      });
      if (res?.ok && res.tournament) {
        setTournament(res.tournament);
      } else if (res?.error) {
        setError(res.error);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleToggleReady = async () => {
    if (!tournament || !myEntry || busy) return;
    setBusy(true);
    try {
      const res = await emitWithAck<{
        ok: boolean;
        tournament?: ArenaTournamentDetail;
      }>('tournament_set_ready', {
        tournamentId: tournament.id,
        playerId,
        ready: !myEntry.ready,
      });
      if (res?.ok && res.tournament) {
        setTournament(res.tournament);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleLeave = async () => {
    if (!tournament || busy) return;
    setBusy(true);
    try {
      const res = await emitWithAck<{
        ok: boolean;
        tournament?: ArenaTournamentDetail;
      }>('tournament_leave', {
        tournamentId: tournament.id,
        playerId,
      });
      if (res?.ok && res.tournament) {
        setTournament(res.tournament);
      }
    } finally {
      setBusy(false);
    }
  };

  if (loading && !tournament) {
    return (
      <main className="mx-auto flex min-h-[calc(100vh-3.5rem)] max-w-[1040px] items-center justify-center px-4">
        <div className="flex items-center gap-2 text-xs text-[#9c968a]">
          <Loader2 className="h-4 w-4 animate-spin text-[#d4af37]" />
          <span>Turnuva lobisi yükleniyor...</span>
        </div>
      </main>
    );
  }

  if (error && !tournament) {
    return (
      <main className="mx-auto flex min-h-[calc(100vh-3.5rem)] max-w-[540px] flex-col items-center justify-center px-4">
        <section className="w-full rounded-xl border border-[#2b2924] bg-[#1e1d1a] p-7 text-center">
          <h1 className="text-base font-bold text-[#f3eee3]">Turnuva Bulunamadı</h1>
          <p className="mt-1.5 text-xs text-[#948e82]">{error}</p>
          <Link
            to="/tournaments"
            className="mt-5 inline-flex items-center gap-1.5 rounded-lg bg-[#d4af37] px-4 py-2 text-xs font-bold text-[#161512] hover:bg-[#e5c455]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Turnuvalara Dön</span>
          </Link>
        </section>
      </main>
    );
  }

  if (!tournament) return null;

  const isUpcoming = tournament.status === 'upcoming';
  const isActive = tournament.status === 'active';
  const remainingMs = isUpcoming
    ? Math.max(0, tournament.startsAt - nowMs)
    : isActive
      ? Math.max(0, tournament.endsAt - nowMs)
      : 0;

  return (
    <main className="mx-auto w-full max-w-[1080px] px-4 py-6 sm:px-6">
      {/* Üst Başlık + Geri Sayım + Katıl / Maça Hazır Kontrolleri */}
      <section className="rounded-xl border border-[#2b2924] bg-[#1e1d1a] p-5 shadow-lg">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-[#d4af37]/50 bg-[#d4af37]/12 text-[#d4af37]">
              <Trophy className="h-6 w-6" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-lg font-bold text-[#f5f0e5]">{tournament.name}</h1>
                <span className="rounded border border-[#d4af37]/40 bg-[#d4af37]/12 px-2 py-0.5 font-mono text-[11px] font-bold text-[#e6c65d]">
                  {tournament.timeControl.label} {tournament.timeControl.category}
                </span>
                {tournament.teamId && tournament.teamName && (
                  <Link
                    to={`/team/${tournament.teamId}`}
                    className="inline-flex items-center gap-1 rounded border border-[#d4af37]/40 bg-[#25221a] px-2 py-0.5 text-[11px] font-semibold text-[#e6c65d] hover:border-[#d4af37]"
                  >
                    <Shield className="h-3 w-3" />
                    <span>{tournament.teamName}</span>
                  </Link>
                )}
              </div>
              <p className="mt-0.5 text-xs text-[#918b7f]">
                Arena Puanlama: Galibiyet <strong>+2</strong> • Beraberlik <strong>+1</strong> •
                Üst üste 2 galibiyetten sonra <strong className="text-[#f97316]">+4 🔥</strong>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {/* Canlı Geri Sayım Sayacı */}
            <div className="rounded-lg border border-[#322e26] bg-[#141311] px-3.5 py-2 text-center">
              <div className="flex items-center justify-center gap-1 text-[10px] tracking-wider text-[#8c867a] uppercase">
                <Clock className="h-3 w-3 text-[#d4af37]" />
                <span>
                  {isUpcoming ? 'Başlamasına' : isActive ? 'Kalan Süre' : 'Durum'}
                </span>
              </div>
              <div
                className={`font-mono text-xl font-extrabold tabular-nums ${
                  isUpcoming ? 'text-[#e8c65e]' : isActive ? 'text-[#f4df96]' : 'text-[#8c867a]'
                }`}
              >
                {isUpcoming || isActive ? formatCountdown(remainingMs) : 'Bitti'}
              </div>
            </div>

            {(isActive || isUpcoming) && (
              !myEntry ? (
                <button
                  type="button"
                  disabled={busy || !connected}
                  onClick={() => void handleJoin()}
                  className="inline-flex items-center gap-2 rounded-lg bg-[#d4af37] px-5 py-3 text-xs font-bold text-[#161512] shadow-[0_0_20px_rgba(212,175,55,0.22)] transition-colors hover:bg-[#e5c455] disabled:opacity-45"
                >
                  <Swords className="h-4 w-4" />
                  <span>{isUpcoming ? 'Erken Katıl' : 'Turnuvaya Katıl'}</span>
                </button>
              ) : (
                <div className="flex items-center gap-2">
                  {myEntry.inGame && myEntry.currentRoomId ? (
                    <Link
                      to={`/game/${myEntry.currentRoomId}`}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#4caf78] px-4 py-2.5 text-xs font-bold text-[#0e1a13] hover:bg-[#5ec28b]"
                    >
                      <Swords className="h-4 w-4" />
                      <span>Maçına Dön</span>
                    </Link>
                  ) : (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleToggleReady()}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2.5 text-xs font-bold transition-colors ${
                        myEntry.ready
                          ? 'border border-[#d4af37]/60 bg-[#d4af37]/15 text-[#f4df96] hover:bg-[#d4af37]/25'
                          : 'bg-[#d4af37] text-[#161512] hover:bg-[#e5c455]'
                      }`}
                    >
                      {myEntry.ready ? (
                        <>
                          <Pause className="h-3.5 w-3.5" />
                          <span>Mola Ver (Hazır)</span>
                        </>
                      ) : (
                        <>
                          <Play className="h-3.5 w-3.5" />
                          <span>Maça Hazır Ol</span>
                        </>
                      )}
                    </button>
                  )}

                  <button
                    type="button"
                    disabled={busy || myEntry.inGame}
                    onClick={() => void handleLeave()}
                    title="Turnuvadan ayrıl"
                    className="inline-flex items-center gap-1 rounded-lg border border-[#3a2828] bg-[#241919] px-3 py-2.5 text-xs font-semibold text-[#e08c8c] hover:border-[#b94444] disabled:opacity-40"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    <span>Ayrıl</span>
                  </button>
                </div>
              )
            )}
          </div>
        </div>

        {/* Hata / Kulüp Üyeliği Uyarı Çubuğu */}
        {error && (
          <div
            role="alert"
            className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#7a3333] bg-[#2a1818] px-3.5 py-2 text-xs text-[#f2a6a6]"
          >
            <span>{error}</span>
            {tournament.teamId && (
              <Link
                to={`/team/${tournament.teamId}`}
                className="font-bold text-[#f4df96] underline hover:text-white"
              >
                Kulüp Sayfasına Git →
              </Link>
            )}
          </div>
        )}

        {/* Yaklaşan Turnuva Erken Kayıt Bilgilendirmesi */}
        {myEntry && isUpcoming && (
          <div className="mt-4 flex items-center justify-between gap-2 rounded-lg border border-[#d4af37]/40 bg-[#252116] px-3.5 py-2 text-xs text-[#f3df98]">
            <div className="flex items-center gap-2">
              <Clock className="h-3.5 w-3.5 text-[#d4af37]" />
              <span>
                <strong>Erken kaydın alındı!</strong> Geri sayım bittiğinde sunucu seni otomatik
                olarak ilk tur rakibinle eşleştirecek.
              </span>
            </div>
            <span className="font-mono text-[11px] text-[#d4af37]">
              Kayıtlı: {tournament.playerCount}
            </span>
          </div>
        )}

        {/* Otomatik Eşleşme Bekleme Çubuğu */}
        {myEntry?.ready && !myEntry.inGame && isActive && (
          <div className="mt-4 flex items-center justify-between gap-2 rounded-lg border border-[#d4af37]/40 bg-[#252116] px-3.5 py-2 text-xs text-[#f3df98]">
            <div className="flex items-center gap-2">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-[#d4af37]" />
              <span>
                <strong>Maça Hazırsın!</strong> Uygun rakip bulunduğunda sunucu seni otomatik olarak
                masaya yönlendirecek...
              </span>
            </div>
            <span className="font-mono text-[11px] text-[#d4af37]">
              Hazır: {tournament.readyCount}
            </span>
          </div>
        )}
      </section>

      {/* Alt Grid: Canlı Puan Tablosu + Son Maçlar */}
      <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_310px]">
        {/* Canlı Puan Tablosu */}
        <section className="overflow-hidden rounded-xl border border-[#2b2924] bg-[#1e1d1a]">
          <div className="flex items-center justify-between border-b border-[#292722] bg-[#191815] px-4 py-3">
            <div className="flex items-center gap-2">
              <Users className="h-4 w-4 text-[#d4af37]" />
              <h2 className="text-xs font-bold tracking-wider text-[#f2ede2] uppercase">
                Canlı Puan Tablosu ({tournament.standings.length})
              </h2>
            </div>
            <span className="text-[11px] text-[#847e72]">
              Aktif Maç: <strong className="text-[#dcd5c7]">{tournament.activeGameCount}</strong>
            </span>
          </div>

          {tournament.standings.length === 0 ? (
            <div className="py-12 text-center text-xs text-[#847e72]">
              Henüz katılımcı yok. İlk katılan sen ol ve arenayı başlat!
            </div>
          ) : (
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#292722] bg-[#161512] text-[10px] tracking-wider text-[#847e72] uppercase">
                <tr>
                  <th className="w-12 px-3 py-2.5 text-center">#</th>
                  <th className="px-3 py-2.5">Oyuncu</th>
                  <th className="hidden px-3 py-2.5 sm:table-cell">Durum</th>
                  <th className="hidden px-3 py-2.5 text-right md:table-cell">Seri</th>
                  <th className="px-4 py-2.5 text-right">Puan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#262420]">
                {tournament.standings.map((p, idx) => {
                  const rank = idx + 1;
                  const isMe = p.playerId === playerId;
                  return (
                    <tr
                      key={p.playerId}
                      className={
                        isMe ? 'bg-[#d4af37]/12 text-[#f6efdf]' : 'hover:bg-[#24221e]'
                      }
                    >
                      <td className="px-3 py-2.5 text-center font-mono font-bold">
                        {rank === 1 ? (
                          <Crown className="mx-auto h-4 w-4 text-[#d4af37]" />
                        ) : (
                          <span className={rank <= 3 ? 'text-[#d4af37]' : 'text-[#847e72]'}>
                            {rank}
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="flex items-center gap-2">
                          <span
                            className={`h-2 w-2 shrink-0 rounded-full ${
                              p.connected ? 'bg-[#4caf78]' : 'bg-[#635e55]'
                            }`}
                          />
                          {p.username ? (
                            <Link
                              to={`/player/${encodeURIComponent(p.username)}`}
                              className="font-semibold text-[#f1ece0] hover:text-[#d4af37]"
                            >
                              {p.name}
                            </Link>
                          ) : (
                            <span className="font-semibold text-[#f1ece0]">{p.name}</span>
                          )}
                          <span className="font-mono text-[10px] text-[#847e72]">{p.elo}</span>
                          {p.onFire && (
                            <span
                              title={`Galibiyet Serisi (${p.streak}) — Sonraki galibiyet +4 puan!`}
                              className="inline-flex items-center gap-0.5 rounded bg-[#f97316]/18 px-1.5 py-0.5 text-[10px] font-bold text-[#fb923c]"
                            >
                              <Flame className="h-3 w-3 fill-current" />
                              <span>{p.streak}</span>
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="hidden px-3 py-2.5 sm:table-cell">
                        {p.inGame && p.currentRoomId ? (
                          <Link
                            to={`/game/${p.currentRoomId}`}
                            className="inline-flex items-center gap-1 rounded border border-[#d4af37]/40 bg-[#d4af37]/10 px-2 py-0.5 text-[10px] font-semibold text-[#e6c65d] hover:bg-[#d4af37]/20"
                          >
                            <Eye className="h-3 w-3" />
                            <span>Maçta (İzle)</span>
                          </Link>
                        ) : p.ready ? (
                          <span className="text-[11px] font-medium text-[#6cd69a]">Maça Hazır</span>
                        ) : (
                          <span className="text-[11px] text-[#7c766b]">Mola</span>
                        )}
                      </td>
                      <td className="hidden px-3 py-2.5 text-right font-mono text-[11px] text-[#9c968a] md:table-cell">
                        {p.pointLog.length > 0 ? (
                          <span className="space-x-1">
                            {p.pointLog.slice(-6).map((pts, i) => (
                              <span
                                key={i}
                                className={
                                  pts === 4
                                    ? 'font-bold text-[#fb923c]'
                                    : pts === 2
                                      ? 'font-semibold text-[#d4af37]'
                                      : pts === 1
                                        ? 'text-[#cfc8ba]'
                                        : 'text-[#6c665c]'
                                }
                              >
                                {pts}
                              </span>
                            ))}
                          </span>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono text-base font-extrabold text-[#d4af37]">
                        {p.score}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </section>

        {/* Sağ Panel: Son Tamamlanan Turnuva Maçları */}
        <aside className="rounded-xl border border-[#2b2924] bg-[#1e1d1a] p-4">
          <div className="mb-3 flex items-center justify-between border-b border-[#292722] pb-2">
            <h2 className="text-xs font-bold tracking-wider text-[#f2ede2] uppercase">
              Son Arena Maçları
            </h2>
            <Link
              to="/tournaments"
              className="text-[11px] font-semibold text-[#d4af37] hover:underline"
            >
              Tüm Turnuvalar
            </Link>
          </div>

          {tournament.recentGames.length === 0 ? (
            <p className="py-6 text-center text-xs text-[#7c766b]">
              Henüz tamamlanan turnuva maçı yok.
            </p>
          ) : (
            <div className="space-y-2">
              {tournament.recentGames.map((g, idx) => (
                <div
                  key={`${g.roomId}-${idx}`}
                  className="flex items-center justify-between gap-2 rounded-lg border border-[#282621] bg-[#161512] px-3 py-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="truncate text-[#efe9dc]">
                      ♔ {g.whiteName} <span className="text-[#7c766b]">({g.whiteElo})</span>
                    </div>
                    <div className="truncate text-[#cfc8ba]">
                      ♚ {g.blackName} <span className="text-[#7c766b]">({g.blackElo})</span>
                    </div>
                  </div>
                  <span className="shrink-0 rounded bg-[#25221b] px-2 py-0.5 font-mono font-bold text-[#d4af37]">
                    {g.result}
                  </span>
                </div>
              ))}
            </div>
          )}
        </aside>
      </div>
    </main>
  );
};

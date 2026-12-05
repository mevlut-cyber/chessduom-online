import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Clock, Crown, Flame, Loader2, Plus, Shield, Trophy, Users, X } from 'lucide-react';
import { API_URL } from '../config';
import { useSocket } from '../context/SocketContext';
import { emitWithAck } from '../services/socket';
import type { ArenaTournamentDetail, ArenaTournamentSummary, OnlineTimeControl } from '../types/online';

const TOURNAMENT_TEMPOS: OnlineTimeControl[] = [
  { initialSeconds: 180, incrementSeconds: 0, label: '3+0', category: 'Blitz', ratingCategory: 'blitz' },
  { initialSeconds: 180, incrementSeconds: 2, label: '3+2', category: 'Blitz', ratingCategory: 'blitz' },
  { initialSeconds: 300, incrementSeconds: 0, label: '5+0', category: 'Blitz', ratingCategory: 'blitz' },
];

function formatCountdown(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export const TournamentsPage: React.FC = () => {
  const navigate = useNavigate();
  const { socket } = useSocket();
  const dialogRef = useRef<HTMLDialogElement | null>(null);

  const [tournaments, setTournaments] = useState<ArenaTournamentSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const [createOpen, setCreateOpen] = useState(false);
  const [name, setName] = useState('');
  const [selectedTempo, setSelectedTempo] = useState<OnlineTimeControl>(TOURNAMENT_TEMPOS[1]); // 3+2
  const [durationMinutes, setDurationMinutes] = useState<30 | 60>(30);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchList = useCallback(async () => {
    try {
      const resp = await fetch(`${API_URL}/api/tournaments`);
      const data = (await resp.json()) as {
        ok?: boolean;
        tournaments?: ArenaTournamentSummary[];
      };
      if (data.ok && Array.isArray(data.tournaments)) {
        setTournaments(data.tournaments);
      }
    } catch {
      // yoksay
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchList();
    const onUpdated = (payload: { tournaments?: ArenaTournamentSummary[] }) => {
      if (Array.isArray(payload?.tournaments)) {
        setTournaments(payload.tournaments);
      }
    };
    socket.on('tournaments_list_updated', onUpdated);
    return () => {
      socket.off('tournaments_list_updated', onUpdated);
    };
  }, [fetchList, socket]);

  useEffect(() => {
    const tick = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(tick);
  }, []);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (createOpen) {
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [createOpen]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (creating) return;
    setError(null);
    setCreating(true);
    try {
      const res = await emitWithAck<{
        ok: boolean;
        tournament?: ArenaTournamentDetail;
        error?: string;
      }>('create_tournament', {
        name: name.trim(),
        timeControl: selectedTempo,
        durationMinutes,
      });

      if (!res?.ok || !res.tournament) {
        setError(res?.error ?? 'Turnuva oluşturulamadı.');
        return;
      }

      setCreateOpen(false);
      setName('');
      navigate(`/tournament/${res.tournament.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sunucu yanıt vermedi.');
    } finally {
      setCreating(false);
    }
  };

  return (
    <main className="mx-auto w-full max-w-[960px] px-4 py-8 sm:px-6">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#d4af37]/45 bg-[#d4af37]/12 text-[#d4af37]">
            <Trophy className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-[#f4efe4]">Arena Turnuvaları</h1>
            <p className="text-xs text-[#8f897d]">
              Galibiyet +2 • Beraberlik +1 • 2+ Galibiyet Serisi <strong className="text-[#f5a623]">+4 🔥</strong>
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            setError(null);
            setCreateOpen(true);
          }}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#d4af37] px-4 py-2 text-xs font-bold text-[#161512] transition-colors hover:bg-[#e5c455]"
        >
          <Plus className="h-4 w-4" />
          <span>Yeni Turnuva Oluştur</span>
        </button>
      </div>

      {loading && tournaments.length === 0 ? (
        <div className="flex items-center justify-center gap-2 py-16 text-xs text-[#8f897d]">
          <Loader2 className="h-4 w-4 animate-spin text-[#d4af37]" />
          <span>Turnuvalar yükleniyor...</span>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
          {tournaments.map((t) => {
            const isUpcoming = t.status === 'upcoming';
            const isActive = t.status === 'active';
            const remMs = isUpcoming
              ? Math.max(0, t.startsAt - nowMs)
              : isActive
                ? Math.max(0, t.endsAt - nowMs)
                : 0;
            return (
              <Link
                key={t.id}
                to={`/tournament/${t.id}`}
                className="group flex flex-col justify-between rounded-xl border border-[#2b2924] bg-[#1e1d1a] p-4 transition-all hover:border-[#d4af37]/75 hover:bg-[#23211c] hover:shadow-[0_0_24px_rgba(212,175,55,0.1)]"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`inline-block h-2 w-2 rounded-full ${
                            isActive
                              ? 'bg-[#4caf78] shadow-[0_0_6px_rgba(76,175,120,0.85)]'
                              : isUpcoming
                                ? 'bg-[#d4af37] shadow-[0_0_6px_rgba(212,175,55,0.7)]'
                                : 'bg-[#635e55]'
                          }`}
                        />
                        <h2 className="text-sm font-bold text-[#f3eee3] transition-colors group-hover:text-[#f6e4a3]">
                          {t.name}
                        </h2>
                        {t.isHourly && (
                          <span className="rounded bg-[#d4af37]/15 px-1.5 py-0.5 text-[10px] font-bold text-[#e6c65d]">
                            Saatlik
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-[#847e72]">
                        <span>
                          Kurucu: {t.createdBy} • {t.durationMinutes} dk Arena
                        </span>
                        {t.teamName && (
                          <span className="inline-flex items-center gap-1 rounded bg-[#d4af37]/12 px-1.5 py-0.5 text-[10px] font-semibold text-[#d4af37]">
                            <Shield className="h-2.5 w-2.5" />
                            {t.teamName}
                          </span>
                        )}
                      </p>
                    </div>
                    <span className="shrink-0 rounded-md border border-[#d4af37]/40 bg-[#d4af37]/12 px-2 py-0.5 font-mono text-xs font-bold text-[#e6c65d]">
                      {t.timeControl.label} {t.timeControl.category}
                    </span>
                  </div>

                  <div className="mt-4 flex flex-wrap items-center gap-4 text-xs text-[#b8b2a5]">
                    <span className="inline-flex items-center gap-1.5">
                      <Users className="h-3.5 w-3.5 text-[#d4af37]" />
                      <strong className="text-[#f1ece0]">{t.playerCount}</strong> oyuncu
                    </span>
                    <span className="inline-flex items-center gap-1.5 font-mono">
                      <Clock className="h-3.5 w-3.5 text-[#d4af37]" />
                      {isActive ? (
                        <strong className="text-[#7ee0a8] tabular-nums">
                          Canlı • {formatCountdown(remMs)}
                        </strong>
                      ) : isUpcoming ? (
                        <strong className="text-[#f4df96] tabular-nums">
                          Başlamasına {formatCountdown(remMs)}
                        </strong>
                      ) : (
                        <span className="text-[#847e72]">Tamamlandı</span>
                      )}
                    </span>
                    {t.leader && (
                      <span className="inline-flex items-center gap-1 text-[11px]">
                        <Crown className="h-3.5 w-3.5 text-[#d4af37]" />
                        <span className="text-[#ebe5d8]">{t.leader.name}</span>
                        <span className="font-mono font-bold text-[#d4af37]">
                          ({t.leader.score}p)
                        </span>
                        {t.leader.onFire && <Flame className="h-3.5 w-3.5 text-[#f97316]" />}
                      </span>
                    )}
                  </div>
                </div>

                <div className="mt-4 flex items-center justify-between border-t border-[#292722] pt-3 text-[11px]">
                  <span className="text-[#7c766b]">
                    {isUpcoming
                      ? 'Şimdiden katıl — saat başında otomatik eşleş'
                      : t.activeGameCount > 0
                        ? `${t.activeGameCount} aktif maç devam ediyor`
                        : t.readyCount > 0
                          ? `${t.readyCount} oyuncu eşleşme bekliyor`
                          : 'Katıl ve otomatik eşleşmeye başla'}
                  </span>
                  <span className="font-bold text-[#d4af37] group-hover:underline">
                    {isUpcoming
                      ? 'Erken Kayıt →'
                      : isActive
                        ? 'Arenaya Gir →'
                        : 'Sonuçları Gör →'}
                  </span>
                </div>
              </Link>
            );
          })}
        </div>
      )}

      {/* Yeni Turnuva Oluştur Diyaloğu */}
      <dialog
        ref={dialogRef}
        onCancel={(e) => {
          e.preventDefault();
          if (!creating) setCreateOpen(false);
        }}
        onClick={(e) => {
          if (e.target === dialogRef.current && !creating) setCreateOpen(false);
        }}
        className="m-auto w-[min(92vw,440px)] rounded-xl border border-[#d4af37]/35 bg-[#1e1d1a] p-0 text-[#e6e1d6] shadow-[0_24px_64px_rgba(0,0,0,0.8)] backdrop:bg-black/75 backdrop:backdrop-blur-xs"
      >
        <form onSubmit={(e) => void handleCreate(e)} className="flex flex-col">
          <div className="flex items-center justify-between border-b border-[#2b2924] px-5 py-3.5">
            <div className="flex items-center gap-2">
              <Trophy className="h-4 w-4 text-[#d4af37]" />
              <h2 className="text-sm font-bold text-[#f3eee3]">Yeni Arena Turnuvası</h2>
            </div>
            <button
              type="button"
              onClick={() => !creating && setCreateOpen(false)}
              aria-label="Kapat"
              className="rounded-md p-1 text-[#8f897d] hover:bg-[#2a2824] hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="space-y-4 px-5 py-4">
            <label className="block space-y-1.5">
              <span className="text-[11px] font-semibold tracking-wider text-[#9c968a] uppercase">
                Turnuva Adı
              </span>
              <input
                type="text"
                required
                minLength={3}
                maxLength={48}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Örn: Cuma Gece Yıldırım Arenası"
                className="w-full rounded-lg border border-[#312e28] bg-[#161512] px-3 py-2 text-sm text-[#f3eee3] placeholder-[#655f55] outline-none focus:border-[#d4af37]"
              />
            </label>

            <div className="space-y-1.5">
              <span className="text-[11px] font-semibold tracking-wider text-[#9c968a] uppercase">
                Tempo
              </span>
              <div className="grid grid-cols-3 gap-2">
                {TOURNAMENT_TEMPOS.map((tc) => {
                  const active = tc.label === selectedTempo.label;
                  return (
                    <button
                      key={tc.label}
                      type="button"
                      onClick={() => setSelectedTempo(tc)}
                      className={`rounded-lg border py-2 text-center transition-all ${
                        active
                          ? 'border-[#d4af37] bg-[#d4af37]/15 text-[#f6f1e4]'
                          : 'border-[#2e2c26] bg-[#161512] text-[#a7a195] hover:border-[#444038]'
                      }`}
                    >
                      <div className="font-mono text-sm font-bold">{tc.label}</div>
                      <div className="text-[10px] text-[#847e72]">{tc.category}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1.5">
              <span className="text-[11px] font-semibold tracking-wider text-[#9c968a] uppercase">
                Turnuva Süresi
              </span>
              <div className="grid grid-cols-2 gap-2">
                {([30, 60] as const).map((dur) => (
                  <button
                    key={dur}
                    type="button"
                    onClick={() => setDurationMinutes(dur)}
                    className={`rounded-lg border py-2 text-xs font-bold transition-all ${
                      durationMinutes === dur
                        ? 'border-[#d4af37] bg-[#d4af37]/15 text-[#f6f1e4]'
                        : 'border-[#2e2c26] bg-[#161512] text-[#a7a195] hover:border-[#444038]'
                    }`}
                  >
                    {dur} Dakika
                  </button>
                ))}
              </div>
            </div>

            {error && (
              <div
                role="alert"
                className="rounded-lg border border-[#b94444]/60 bg-[#361b1b] px-3 py-2 text-xs text-[#f2a6a6]"
              >
                {error}
              </div>
            )}
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-[#2b2924] bg-[#171613] px-5 py-3">
            <button
              type="button"
              disabled={creating}
              onClick={() => setCreateOpen(false)}
              className="rounded-lg px-3.5 py-2 text-xs font-medium text-[#aaa498] hover:bg-[#25231f]"
            >
              Vazgeç
            </button>
            <button
              type="submit"
              disabled={creating}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#d4af37] px-5 py-2 text-xs font-bold text-[#161512] hover:bg-[#e5c455] disabled:opacity-50"
            >
              {creating && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              <span>Turnuvayı Başlat</span>
            </button>
          </div>
        </form>
      </dialog>
    </main>
  );
};

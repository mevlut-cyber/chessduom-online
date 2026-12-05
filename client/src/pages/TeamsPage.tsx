import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  BadgeCheck,
  Lock,
  Loader2,
  Megaphone,
  Plus,
  Search,
  Shield,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import { API_URL } from '../config';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import type { TeamDetail, TeamSummary } from '../types/online';

export const TeamsPage: React.FC = () => {
  const navigate = useNavigate();
  const { user, isAuthenticated } = useAuth();
  const { socket } = useSocket();
  const dialogRef = useRef<HTMLDialogElement | null>(null);

  const [teams, setTeams] = useState<TeamSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');

  const [createOpen, setCreateOpen] = useState(false);
  const [teamName, setTeamName] = useState('');
  const [description, setDescription] = useState('');
  const [joinPolicy, setJoinPolicy] = useState<'open' | 'approval'>('open');
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchTeams = useCallback(async () => {
    try {
      const qs = user?.username ? `?username=${encodeURIComponent(user.username)}` : '';
      const resp = await fetch(`${API_URL}/api/teams${qs}`);
      const data = (await resp.json()) as { ok?: boolean; teams?: TeamSummary[] };
      if (data.ok && Array.isArray(data.teams)) {
        setTeams(data.teams);
      }
    } catch {
      // yoksay
    } finally {
      setLoading(false);
    }
  }, [user?.username]);

  useEffect(() => {
    void fetchTeams();
    const onUpdated = () => void fetchTeams();
    socket.on('teams_list_updated', onUpdated);
    socket.on('tournaments_list_updated', onUpdated);
    return () => {
      socket.off('teams_list_updated', onUpdated);
      socket.off('tournaments_list_updated', onUpdated);
    };
  }, [fetchTeams, socket]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (createOpen) {
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [createOpen]);

  const filteredTeams = useMemo(() => {
    const q = query.trim().toLocaleLowerCase('tr-TR');
    if (!q) return teams;
    return teams.filter(
      (t) =>
        t.name.toLocaleLowerCase('tr-TR').includes(q) ||
        t.description.toLocaleLowerCase('tr-TR').includes(q) ||
        t.founder.toLocaleLowerCase('tr-TR').includes(q)
    );
  }, [teams, query]);

  const handleOpenCreate = () => {
    if (!isAuthenticated || !user) {
      navigate('/login');
      return;
    }
    setError(null);
    setCreateOpen(true);
  };

  const handleCreateTeam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || creating) return;
    setError(null);
    setCreating(true);
    try {
      const resp = await fetch(`${API_URL}/api/teams`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: teamName.trim(),
          description: description.trim(),
          joinPolicy,
          creatorUsername: user.username,
        }),
      });
      const data = (await resp.json()) as { ok?: boolean; team?: TeamDetail; error?: string };
      if (!data.ok || !data.team) {
        setError(data.error ?? 'Kulüp oluşturulamadı.');
        return;
      }
      setCreateOpen(false);
      setTeamName('');
      setDescription('');
      setJoinPolicy('open');
      navigate(`/team/${data.team.id}`);
    } catch {
      setError('Sunucuya bağlanılamadı.');
    } finally {
      setCreating(false);
    }
  };

  return (
    <main className="mx-auto w-full max-w-[1040px] px-4 py-8 sm:px-6">
      {/* Üst Başlık ve Yeni Kulüp Kur Butonu */}
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#d4af37]/45 bg-[#d4af37]/12 text-[#d4af37]">
            <Shield className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-[#f4efe4]">Topluluklar ve Kulüpler</h1>
            <p className="text-xs text-[#8f897d]">
              Satranç kulüplerine katıl, duyuruları takip et ve kulübe özel Arena turnuvalarında
              yarış.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleOpenCreate}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#d4af37] px-4 py-2 text-xs font-bold text-[#161512] transition-colors hover:bg-[#e5c455]"
        >
          <Plus className="h-4 w-4" />
          <span>{isAuthenticated ? 'Yeni Kulüp Kur' : 'Kulüp Kur (Giriş Yap)'}</span>
        </button>
      </div>

      {/* Arama Çubuğu */}
      <div className="mb-5 flex items-center gap-2 rounded-xl border border-[#2b2924] bg-[#1e1d1a] px-3.5 py-2.5">
        <Search className="h-4 w-4 text-[#d4af37]" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Kulüp adı, açıklama veya kurucu ara..."
          aria-label="Kulüp ara"
          className="min-w-0 flex-1 bg-transparent text-xs text-[#f3eee3] placeholder-[#756f64] outline-none"
        />
        {query && (
          <button
            type="button"
            onClick={() => setQuery('')}
            aria-label="Aramayı temizle"
            className="text-[#847e72] hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {loading && teams.length === 0 ? (
        <div className="flex items-center justify-center gap-2 py-16 text-xs text-[#8f897d]">
          <Loader2 className="h-4 w-4 animate-spin text-[#d4af37]" />
          <span>Topluluklar yükleniyor...</span>
        </div>
      ) : filteredTeams.length === 0 ? (
        <div className="rounded-xl border border-[#2b2924] bg-[#1e1d1a] p-10 text-center text-xs text-[#8f897d]">
          Aramanıza uygun topluluk bulunamadı.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {filteredTeams.map((team) => (
            <Link
              key={team.id}
              to={`/team/${team.id}`}
              className={`group flex flex-col justify-between rounded-xl border p-5 transition-all ${
                team.official
                  ? 'border-[#d4af37]/50 bg-gradient-to-br from-[#232018] via-[#1e1d1a] to-[#1b1a17] shadow-[0_0_28px_rgba(212,175,55,0.1)] hover:border-[#d4af37]'
                  : 'border-[#2b2924] bg-[#1e1d1a] hover:border-[#d4af37]/75 hover:bg-[#23211c]'
              }`}
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <h2 className="truncate text-base font-bold text-[#f4efe4] transition-colors group-hover:text-[#f6e4a3]">
                        {team.name}
                      </h2>
                      {team.official && (
                        <span
                          title="ChessDuoM Resmi Onaylı Kulüp"
                          className="inline-flex items-center gap-1 rounded-full border border-[#d4af37]/60 bg-[#d4af37]/15 px-2 py-0.5 text-[10px] font-bold text-[#f4df96]"
                        >
                          <BadgeCheck className="h-3.5 w-3.5 text-[#d4af37]" />
                          <span>Resmi Kulüp</span>
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-[11px] text-[#8d877b]">
                      Kurucu: <span className="text-[#cfc9bc]">{team.founder}</span>
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    {team.joinPolicy === 'approval' && (
                      <span
                        title="Onaylı Üyelik"
                        className="inline-flex items-center gap-1 rounded border border-[#3a362e] bg-[#161512] px-1.5 py-0.5 text-[10px] text-[#a7a194]"
                      >
                        <Lock className="h-2.5 w-2.5 text-[#d4af37]" />
                        <span>Onaylı</span>
                      </span>
                    )}
                    {team.isMember && (
                      <span className="rounded bg-[#4caf78]/15 px-2 py-0.5 text-[10px] font-bold text-[#7ee0a8]">
                        Üyesin
                      </span>
                    )}
                    {team.hasPendingRequest && !team.isMember && (
                      <span className="rounded bg-[#d4af37]/15 px-2 py-0.5 text-[10px] font-bold text-[#e6c65d]">
                        Başvuru Bekliyor
                      </span>
                    )}
                  </div>
                </div>

                <p className="mt-3 line-clamp-2 text-xs leading-relaxed text-[#b6b0a3]">
                  {team.description}
                </p>
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#292722] pt-3 text-[11px] text-[#9b9589]">
                <div className="flex items-center gap-3.5">
                  <span className="inline-flex items-center gap-1">
                    <Users className="h-3.5 w-3.5 text-[#d4af37]" />
                    <strong className="text-[#eee8db]">{team.memberCount}</strong> üye
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Megaphone className="h-3.5 w-3.5 text-[#d4af37]" />
                    <span>{team.announcementCount} duyuru</span>
                  </span>
                  {team.activeTournamentCount > 0 && (
                    <span className="inline-flex items-center gap-1 font-semibold text-[#7ee0a8]">
                      <Trophy className="h-3.5 w-3.5" />
                      <span>{team.activeTournamentCount} turnuva</span>
                    </span>
                  )}
                </div>
                <span className="font-bold text-[#d4af37] group-hover:underline">
                  Kulübe Gir →
                </span>
              </div>
            </Link>
          ))}
        </div>
      )}

      {/* Yeni Kulüp Kur Modalı */}
      <dialog
        ref={dialogRef}
        onCancel={(e) => {
          e.preventDefault();
          if (!creating) setCreateOpen(false);
        }}
        onClick={(e) => {
          if (e.target === dialogRef.current && !creating) setCreateOpen(false);
        }}
        className="m-auto w-[min(92vw,460px)] rounded-xl border border-[#d4af37]/35 bg-[#1e1d1a] p-0 text-[#e6e1d6] shadow-[0_24px_64px_rgba(0,0,0,0.82)] backdrop:bg-black/75 backdrop:backdrop-blur-xs"
      >
        <form onSubmit={(e) => void handleCreateTeam(e)} className="flex flex-col">
          <div className="flex items-center justify-between border-b border-[#2b2924] px-5 py-3.5">
            <div className="flex items-center gap-2">
              <Shield className="h-4 w-4 text-[#d4af37]" />
              <h2 className="text-sm font-bold text-[#f3eee3]">Yeni Topluluk / Kulüp Kur</h2>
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
                Kulüp Adı
              </span>
              <input
                type="text"
                required
                minLength={3}
                maxLength={48}
                value={teamName}
                onChange={(e) => setTeamName(e.target.value)}
                placeholder="Örn: Boğaziçi Yıldırım Kulübü"
                className="w-full rounded-lg border border-[#312e28] bg-[#161512] px-3 py-2 text-sm text-[#f3eee3] placeholder-[#655f55] outline-none focus:border-[#d4af37]"
              />
            </label>

            <label className="block space-y-1.5">
              <span className="text-[11px] font-semibold tracking-wider text-[#9c968a] uppercase">
                Açıklama
              </span>
              <textarea
                rows={3}
                maxLength={320}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Kulübünüzün amacını, haftalık turnuvalarını veya kurallarını yazın..."
                className="w-full resize-none rounded-lg border border-[#312e28] bg-[#161512] px-3 py-2 text-xs text-[#f3eee3] placeholder-[#655f55] outline-none focus:border-[#d4af37]"
              />
            </label>

            <div className="space-y-1.5">
              <span className="text-[11px] font-semibold tracking-wider text-[#9c968a] uppercase">
                Üyelik Politikası
              </span>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setJoinPolicy('open')}
                  className={`rounded-lg border px-3 py-2.5 text-left transition-colors ${
                    joinPolicy === 'open'
                      ? 'border-[#d4af37] bg-[#2a2518] text-[#f6e4a3]'
                      : 'border-[#2f2d28] bg-[#161512] text-[#a7a194] hover:border-[#49453c]'
                  }`}
                >
                  <div className="text-xs font-bold">Herkese Açık</div>
                  <div className="mt-0.5 text-[10px] text-[#8d877b]">
                    İsteyen oyuncular anında katılır
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => setJoinPolicy('approval')}
                  className={`rounded-lg border px-3 py-2.5 text-left transition-colors ${
                    joinPolicy === 'approval'
                      ? 'border-[#d4af37] bg-[#2a2518] text-[#f6e4a3]'
                      : 'border-[#2f2d28] bg-[#161512] text-[#a7a194] hover:border-[#49453c]'
                  }`}
                >
                  <div className="flex items-center gap-1 text-xs font-bold">
                    <Lock className="h-3 w-3 text-[#d4af37]" />
                    <span>Onaylı Üyelik</span>
                  </div>
                  <div className="mt-0.5 text-[10px] text-[#8d877b]">
                    Yönetici onayıyla katılım
                  </div>
                </button>
              </div>
            </div>

            {error && (
              <div
                role="alert"
                className="rounded-lg border border-[#7a3333] bg-[#2c1919] px-3 py-2 text-xs text-[#f2a6a6]"
              >
                {error}
              </div>
            )}
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-[#2b2924] bg-[#181714] px-5 py-3">
            <button
              type="button"
              onClick={() => !creating && setCreateOpen(false)}
              className="rounded-lg px-3.5 py-2 text-xs font-medium text-[#a8a296] hover:bg-[#26241f] hover:text-white"
            >
              İptal
            </button>
            <button
              type="submit"
              disabled={creating || teamName.trim().length < 3}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#d4af37] px-4 py-2 text-xs font-bold text-[#161512] hover:bg-[#e5c455] disabled:opacity-45"
            >
              {creating && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              <span>Kulübü Oluştur</span>
            </button>
          </div>
        </form>
      </dialog>
    </main>
  );
};

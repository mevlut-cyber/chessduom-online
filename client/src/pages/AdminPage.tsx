import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Activity,
  BadgeCheck,
  CheckCircle2,
  Clock,
  ExternalLink,
  Loader2,
  MailCheck,
  Megaphone,
  RefreshCw,
  Shield,
  Swords,
  Trash2,
  Trophy,
  Users,
} from 'lucide-react';
import { API_URL } from '../config';
import { useAuth } from '../context/AuthContext';
import type { ArenaTournamentSummary, TeamSummary } from '../types/online';

interface AdminUserRow {
  id: string;
  username: string;
  email: string;
  role: 'admin' | 'user';
  isVerified: boolean;
  title: 'GM' | 'IM' | 'FM' | 'NM' | null;
  roleLabel: string;
  createdAt: string;
  verifiedAt: string | null;
  ratings: { bullet: number; blitz: number; rapid: number; puzzle: number };
  stats: { wins: number; losses: number; draws: number };
  online: boolean;
}

interface ArchivedGameRow {
  id: string;
  roomId: string | null;
  playedAt: string;
  rated: boolean;
  source: string;
  tournamentName: string | null;
  timeControl: { label: string; category: string } | null;
  white: { name: string; elo: number } | null;
  black: { name: string; elo: number } | null;
  winner: 'w' | 'b' | 'draw';
  reason: string;
  moveCount: number;
  pgn: string;
}

interface AdminOverviewData {
  stats: {
    totalUsers: number;
    verifiedUsers: number;
    pendingUsers: number;
    onlineSockets: number;
    activeGames: number;
    waitingRooms: number;
    activeTournaments: number;
    upcomingTournaments: number;
    totalTeams: number;
    totalArchivedGames: number;
    smtpConfigured: boolean;
  };
  users: AdminUserRow[];
  tournaments: ArenaTournamentSummary[];
  teams: TeamSummary[];
  recentGames: ArchivedGameRow[];
}

type AdminTab = 'users' | 'tournaments' | 'teams' | 'games';

function formatShortDate(iso: string): string {
  try {
    return new Date(iso).toLocaleString('tr-TR', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

export const AdminPage: React.FC = () => {
  const { user, isAdmin } = useAuth();
  const navigate = useNavigate();

  const [tab, setTab] = useState<AdminTab>('users');
  const [data, setData] = useState<AdminOverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  // Hızlı Resmi Kulüp Duyuru Formu
  const [annTitle, setAnnTitle] = useState('');
  const [annBody, setAnnBody] = useState('');
  const [annPinned, setAnnPinned] = useState(true);

  const loadOverview = useCallback(async () => {
    if (!user?.username || !isAdmin) {
      setLoading(false);
      return;
    }
    try {
      const resp = await fetch(`${API_URL}/api/admin/overview`, {
        headers: { 'x-admin-username': user.username },
      });
      const json = (await resp.json()) as { ok?: boolean; error?: string } & Partial<AdminOverviewData>;
      if (!json.ok || !json.stats) {
        setError(json.error ?? 'Yönetici verileri alınamadı.');
        return;
      }
      setData({
        stats: json.stats,
        users: json.users ?? [],
        tournaments: json.tournaments ?? [],
        teams: json.teams ?? [],
        recentGames: json.recentGames ?? [],
      });
      setError(null);
    } catch {
      setError('Sunucuya bağlanılamadı.');
    } finally {
      setLoading(false);
    }
  }, [user?.username, isAdmin]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const showTempNotice = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => {
      setNotice((prev) => (prev === msg ? null : prev));
    }, 4000);
  };

  if (!user || !isAdmin) {
    return (
      <main className="mx-auto flex min-h-[calc(100vh-3.5rem)] max-w-[480px] flex-col items-center justify-center px-4">
        <section className="w-full rounded-xl border border-[#7a3333]/60 bg-[#1e1d1a] p-7 text-center shadow-lg">
          <Shield className="mx-auto mb-3 h-10 w-10 text-[#d4af37]/60" />
          <h1 className="text-base font-bold text-[#f3eee3]">Yönetici Yetkisi Gerekli</h1>
          <p className="mt-2 text-xs leading-relaxed text-[#9c968a]">
            Bu alan yalnızca yetkili platform yöneticilerine (<strong>Mevlut</strong> ve{' '}
            <strong>Özge</strong>) açıktır.
          </p>
          <Link
            to="/"
            className="mt-5 inline-flex items-center justify-center rounded-lg bg-[#d4af37] px-4 py-2 text-xs font-bold text-[#161512] hover:bg-[#e5c455]"
          >
            Ana Sayfaya Dön
          </Link>
        </section>
      </main>
    );
  }

  const adminHeaders = {
    'Content-Type': 'application/json',
    'x-admin-username': user.username,
  };

  const handleManualVerify = async (username: string) => {
    setBusyKey(`verify:${username}`);
    try {
      const resp = await fetch(`${API_URL}/api/admin/users/${encodeURIComponent(username)}/verify`, {
        method: 'POST',
        headers: adminHeaders,
      });
      const json = (await resp.json()) as { ok?: boolean; error?: string };
      if (json.ok) {
        showTempNotice(`${username} hesabı manuel olarak aktifleştirildi.`);
        await loadOverview();
      } else {
        setError(json.error ?? 'İşlem başarısız.');
      }
    } finally {
      setBusyKey(null);
    }
  };

  const handleSetTitle = async (username: string, title: string) => {
    setBusyKey(`title:${username}`);
    try {
      const resp = await fetch(`${API_URL}/api/admin/users/${encodeURIComponent(username)}/title`, {
        method: 'PATCH',
        headers: adminHeaders,
        body: JSON.stringify({ title: title || null }),
      });
      const json = (await resp.json()) as { ok?: boolean; error?: string };
      if (json.ok) {
        showTempNotice(`${username} unvanı güncellendi.`);
        await loadOverview();
      } else {
        setError(json.error ?? 'Unvan güncellenemedi.');
      }
    } finally {
      setBusyKey(null);
    }
  };

  const handleDeleteUser = async (username: string) => {
    if (!window.confirm(`${username} hesabını kalıcı olarak silmek istiyor musunuz?`)) return;
    setBusyKey(`deluser:${username}`);
    try {
      const resp = await fetch(`${API_URL}/api/admin/users/${encodeURIComponent(username)}`, {
        method: 'DELETE',
        headers: adminHeaders,
      });
      const json = (await resp.json()) as { ok?: boolean; error?: string };
      if (json.ok) {
        showTempNotice(`${username} hesabı silindi.`);
        await loadOverview();
      } else {
        setError(json.error ?? 'Kullanıcı silinemedi.');
      }
    } finally {
      setBusyKey(null);
    }
  };

  const handleDeleteTournament = async (id: string, name: string) => {
    if (!window.confirm(`"${name}" turnuvasını listeden kaldırmak istiyor musunuz?`)) return;
    setBusyKey(`deltrn:${id}`);
    try {
      const resp = await fetch(`${API_URL}/api/admin/tournaments/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: adminHeaders,
      });
      const json = (await resp.json()) as { ok?: boolean; error?: string };
      if (json.ok) {
        showTempNotice(`"${name}" turnuvası kaldırıldı.`);
        await loadOverview();
      } else {
        setError(json.error ?? 'Turnuva kaldırılamadı.');
      }
    } finally {
      setBusyKey(null);
    }
  };

  const handleDeleteTeam = async (id: string, name: string) => {
    if (!window.confirm(`"${name}" kulübünü silmek istiyor musunuz?`)) return;
    setBusyKey(`delteam:${id}`);
    try {
      const resp = await fetch(`${API_URL}/api/admin/teams/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: adminHeaders,
      });
      const json = (await resp.json()) as { ok?: boolean; error?: string };
      if (json.ok) {
        showTempNotice(`"${name}" kulübü silindi.`);
        await loadOverview();
      } else {
        setError(json.error ?? 'Kulüp silinemedi.');
      }
    } finally {
      setBusyKey(null);
    }
  };

  const handlePublishOfficialAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!annTitle.trim() || !annBody.trim()) return;
    setBusyKey('official-ann');
    try {
      const resp = await fetch(`${API_URL}/api/teams/chessduom-resmi/announcements`, {
        method: 'POST',
        headers: adminHeaders,
        body: JSON.stringify({
          adminUsername: user.username,
          title: annTitle.trim(),
          body: annBody.trim(),
          pinned: annPinned,
        }),
      });
      const json = (await resp.json()) as { ok?: boolean; error?: string };
      if (json.ok) {
        setAnnTitle('');
        setAnnBody('');
        showTempNotice('ChessDuoM Resmi Kulübü duyurusu yayınlandı!');
        await loadOverview();
      } else {
        setError(json.error ?? 'Duyuru yayınlanamadı.');
      }
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <main className="mx-auto w-full max-w-[1160px] px-4 py-7 sm:px-6">
      {/* Üst Başlık */}
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-[#d4af37]/50 bg-[#d4af37]/15 text-[#d4af37]">
            <Shield className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-lg font-bold text-[#f4efe4]">Yönetici Paneli</h1>
              <span className="rounded-full border border-[#d4af37]/50 bg-[#d4af37]/15 px-2 py-0.5 text-[10px] font-bold text-[#f4df96]">
                {user.username} • Admin
              </span>
            </div>
            <p className="text-xs text-[#8f897d]">
              Üyeler, e-posta doğrulamaları, saatlik/özel turnuvalar, kulüpler ve canlı sistem
              durumu
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void loadOverview()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[#322f28] bg-[#1e1d1a] px-3.5 py-2 text-xs font-semibold text-[#e6e1d6] transition-colors hover:border-[#d4af37]/70 hover:text-[#f4df96]"
        >
          <RefreshCw className={`h-3.5 w-3.5 text-[#d4af37] ${loading ? 'animate-spin' : ''}`} />
          <span>Yenile</span>
        </button>
      </div>

      {notice && (
        <div className="mb-4 flex items-center gap-2 rounded-lg border border-[#4caf78]/45 bg-[#19281f] px-4 py-2.5 text-xs text-[#8fe8b5]">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="mb-4 rounded-lg border border-[#7a3333] bg-[#2c1919] px-4 py-2.5 text-xs text-[#f2a6a6]"
        >
          {error}
        </div>
      )}

      {/* Canlı Özet Kartları */}
      {data && (
        <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <div className="rounded-xl border border-[#2b2924] bg-[#1e1d1a] p-3.5">
            <div className="flex items-center gap-1.5 text-[11px] text-[#8f897d]">
              <Users className="h-3.5 w-3.5 text-[#d4af37]" />
              <span>Kayıtlı Üye</span>
            </div>
            <div className="mt-1.5 font-mono text-xl font-bold text-[#f4efe4]">
              {data.stats.totalUsers}
            </div>
            <div className="mt-0.5 text-[10px] text-[#7ee0a8]">
              {data.stats.verifiedUsers} aktif • {data.stats.pendingUsers} bekleyen
            </div>
          </div>

          <div className="rounded-xl border border-[#2b2924] bg-[#1e1d1a] p-3.5">
            <div className="flex items-center gap-1.5 text-[11px] text-[#8f897d]">
              <Activity className="h-3.5 w-3.5 text-[#4caf78]" />
              <span>Çevrimiçi</span>
            </div>
            <div className="mt-1.5 font-mono text-xl font-bold text-[#f4efe4]">
              {data.stats.onlineSockets}
            </div>
            <div className="mt-0.5 text-[10px] text-[#8f897d]">Aktif soket bağlantısı</div>
          </div>

          <div className="rounded-xl border border-[#2b2924] bg-[#1e1d1a] p-3.5">
            <div className="flex items-center gap-1.5 text-[11px] text-[#8f897d]">
              <Swords className="h-3.5 w-3.5 text-[#d4af37]" />
              <span>Canlı Maç</span>
            </div>
            <div className="mt-1.5 font-mono text-xl font-bold text-[#f4efe4]">
              {data.stats.activeGames}
            </div>
            <div className="mt-0.5 text-[10px] text-[#8f897d]">
              {data.stats.totalArchivedGames} arşivlenmiş maç
            </div>
          </div>

          <div className="rounded-xl border border-[#2b2924] bg-[#1e1d1a] p-3.5">
            <div className="flex items-center gap-1.5 text-[11px] text-[#8f897d]">
              <Trophy className="h-3.5 w-3.5 text-[#d4af37]" />
              <span>Turnuvalar</span>
            </div>
            <div className="mt-1.5 font-mono text-xl font-bold text-[#f4efe4]">
              {data.stats.activeTournaments + data.stats.upcomingTournaments}
            </div>
            <div className="mt-0.5 text-[10px] text-[#8f897d]">
              {data.stats.activeTournaments} canlı • {data.stats.upcomingTournaments} yaklaşan
            </div>
          </div>

          <div className="rounded-xl border border-[#2b2924] bg-[#1e1d1a] p-3.5">
            <div className="flex items-center gap-1.5 text-[11px] text-[#8f897d]">
              <Shield className="h-3.5 w-3.5 text-[#d4af37]" />
              <span>Topluluklar</span>
            </div>
            <div className="mt-1.5 font-mono text-xl font-bold text-[#f4efe4]">
              {data.stats.totalTeams}
            </div>
            <div className="mt-0.5 text-[10px] text-[#8f897d]">Aktif satranç kulübü</div>
          </div>

          <div className="rounded-xl border border-[#2b2924] bg-[#1e1d1a] p-3.5">
            <div className="flex items-center gap-1.5 text-[11px] text-[#8f897d]">
              <MailCheck className="h-3.5 w-3.5 text-[#d4af37]" />
              <span>E-posta (SMTP)</span>
            </div>
            <div className="mt-1.5 text-sm font-bold">
              {data.stats.smtpConfigured ? (
                <span className="text-[#7ee0a8]">Gmail Aktif ✓</span>
              ) : (
                <span className="text-[#e8c65e]">Geliştirici Modu</span>
              )}
            </div>
            <div className="mt-0.5 text-[10px] text-[#8f897d]">Aktivasyon servisi</div>
          </div>
        </div>
      )}

      {/* Sekme Çubuğu */}
      <div className="mb-5 flex flex-wrap items-center gap-1.5 rounded-xl border border-[#2b2924] bg-[#1e1d1a] p-1.5">
        {[
          { id: 'users' as const, label: `Kullanıcılar (${data?.users.length ?? 0})`, icon: Users },
          {
            id: 'tournaments' as const,
            label: `Turnuvalar (${data?.tournaments.length ?? 0})`,
            icon: Trophy,
          },
          {
            id: 'teams' as const,
            label: `Kulüpler & Duyurular (${data?.teams.length ?? 0})`,
            icon: Megaphone,
          },
          {
            id: 'games' as const,
            label: `Maç Arşivi (${data?.recentGames.length ?? 0})`,
            icon: Swords,
          },
        ].map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
              tab === id
                ? 'bg-[#d4af37] text-[#161512]'
                : 'text-[#a8a296] hover:bg-[#26241f] hover:text-[#f3eee3]'
            }`}
          >
            <Icon className="h-3.5 w-3.5" />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {loading && !data ? (
        <div className="flex items-center justify-center gap-2 py-20 text-xs text-[#8f897d]">
          <Loader2 className="h-4 w-4 animate-spin text-[#d4af37]" />
          <span>Yönetici verileri yükleniyor...</span>
        </div>
      ) : data && tab === 'users' ? (
        <section className="overflow-x-auto rounded-xl border border-[#2b2924] bg-[#1e1d1a]">
          {data.users.length === 0 ? (
            <div className="py-12 text-center text-xs text-[#8f897d]">
              Henüz kayıtlı kullanıcı yok.
            </div>
          ) : (
            <table className="w-full min-w-[740px] text-left text-xs">
              <thead className="border-b border-[#292722] bg-[#181714] text-[10px] tracking-wider text-[#8c867a] uppercase">
                <tr>
                  <th className="px-4 py-3">Kullanıcı</th>
                  <th className="px-4 py-3">E-posta</th>
                  <th className="px-4 py-3">Durum</th>
                  <th className="px-4 py-3">Unvan</th>
                  <th className="px-4 py-3 text-right">Blitz Elo</th>
                  <th className="px-4 py-3 text-right">İşlem</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#26241f]">
                {data.users.map((u) => {
                  const isSelf =
                    u.username.toLocaleLowerCase('tr-TR') ===
                    user.username.toLocaleLowerCase('tr-TR');
                  return (
                    <tr key={u.id} className="hover:bg-[#24221d]">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <span
                            className={`h-2 w-2 rounded-full ${
                              u.online ? 'bg-[#4caf78]' : 'bg-[#5c574e]'
                            }`}
                          />
                          <Link
                            to={`/player/${encodeURIComponent(u.username)}`}
                            className="font-semibold text-[#f1ece0] hover:text-[#d4af37]"
                          >
                            {u.username}
                          </Link>
                          {u.role === 'admin' && (
                            <span className="rounded bg-[#d4af37]/20 px-1.5 py-0.5 text-[9px] font-bold text-[#e8c65e]">
                              ADMİN
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 text-[10px] text-[#7c766b]">
                          Kayıt: {formatShortDate(u.createdAt)}
                        </div>
                      </td>
                      <td className="px-4 py-3 font-mono text-[11px] text-[#bfb9ac]">{u.email}</td>
                      <td className="px-4 py-3">
                        {u.isVerified ? (
                          <span className="inline-flex items-center gap-1 rounded bg-[#4caf78]/15 px-2 py-0.5 text-[10px] font-bold text-[#7ee0a8]">
                            <CheckCircle2 className="h-3 w-3" />
                            Aktif
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded bg-[#d4af37]/15 px-2 py-0.5 text-[10px] font-bold text-[#e8c65e]">
                            <Clock className="h-3 w-3" />
                            Onay Bekliyor
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <select
                          aria-label={`${u.username} unvanı`}
                          value={u.title ?? ''}
                          disabled={busyKey === `title:${u.username}`}
                          onChange={(e) => void handleSetTitle(u.username, e.target.value)}
                          className="rounded border border-[#322f28] bg-[#141311] px-2 py-1 text-[11px] font-semibold text-[#e6e1d6] outline-none focus:border-[#d4af37]"
                        >
                          <option value="">Unvan Yok</option>
                          <option value="NM">NM</option>
                          <option value="FM">FM</option>
                          <option value="IM">IM</option>
                          <option value="GM">GM</option>
                        </select>
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-bold text-[#d4af37]">
                        {u.ratings.blitz}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {!u.isVerified && (
                            <button
                              type="button"
                              disabled={busyKey === `verify:${u.username}`}
                              onClick={() => void handleManualVerify(u.username)}
                              className="rounded bg-[#4caf78]/20 px-2.5 py-1 text-[11px] font-bold text-[#7ee0a8] hover:bg-[#4caf78]/30 disabled:opacity-45"
                            >
                              Aktifleştir
                            </button>
                          )}
                          {!isSelf && (
                            <button
                              type="button"
                              disabled={busyKey === `deluser:${u.username}`}
                              onClick={() => void handleDeleteUser(u.username)}
                              title="Hesabı Sil"
                              className="rounded border border-[#4a2626] bg-[#2a1717] p-1.5 text-[#e88e8e] hover:border-[#b94444] disabled:opacity-45"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </section>
      ) : data && tab === 'tournaments' ? (
        <section className="overflow-hidden rounded-xl border border-[#2b2924] bg-[#1e1d1a]">
          <div className="flex items-center justify-between border-b border-[#292722] bg-[#181714] px-4 py-3">
            <span className="text-xs font-bold text-[#f2ede2]">
              Aktif, Saatlik ve Özel Arena Turnuvaları
            </span>
            <Link
              to="/tournaments"
              className="inline-flex items-center gap-1 rounded-md bg-[#d4af37] px-3 py-1.5 text-[11px] font-bold text-[#161512] hover:bg-[#e5c455]"
            >
              <span>+ Turnuva Sayfası</span>
              <ExternalLink className="h-3 w-3" />
            </Link>
          </div>
          <div className="divide-y divide-[#26241f]">
            {data.tournaments.map((t) => (
              <div
                key={t.id}
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      to={`/tournament/${t.id}`}
                      className="font-bold text-[#f3eee3] hover:text-[#d4af37]"
                    >
                      {t.name}
                    </Link>
                    <span className="rounded bg-[#d4af37]/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#e8c65e]">
                      {t.timeControl.label}
                    </span>
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                        t.status === 'active'
                          ? 'bg-[#4caf78]/15 text-[#7ee0a8]'
                          : t.status === 'upcoming'
                            ? 'bg-[#d4af37]/15 text-[#f4df96]'
                            : 'bg-[#2e2c27] text-[#8f897d]'
                      }`}
                    >
                      {t.status === 'active'
                        ? 'Canlı'
                        : t.status === 'upcoming'
                          ? 'Yaklaşan'
                          : 'Bitti'}
                    </span>
                    {t.isHourly && (
                      <span className="text-[10px] text-[#8f897d]">• Otomatik Saatlik</span>
                    )}
                  </div>
                  <div className="mt-0.5 text-[11px] text-[#8f897d]">
                    Kurucu: {t.createdBy} • {t.playerCount} oyuncu • {t.durationMinutes} dk
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <Link
                    to={`/tournament/${t.id}`}
                    className="rounded border border-[#322f28] bg-[#161512] px-2.5 py-1 text-[11px] font-semibold text-[#dcd5c7] hover:border-[#d4af37]"
                  >
                    Aç
                  </Link>
                  {!t.isHourly && (
                    <button
                      type="button"
                      disabled={busyKey === `deltrn:${t.id}`}
                      onClick={() => void handleDeleteTournament(t.id, t.name)}
                      className="rounded border border-[#4a2626] bg-[#2a1717] p-1.5 text-[#e88e8e] hover:border-[#b94444]"
                      title="Turnuvayı Kaldır"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      ) : data && tab === 'teams' ? (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
          <section className="overflow-hidden rounded-xl border border-[#2b2924] bg-[#1e1d1a]">
            <div className="border-b border-[#292722] bg-[#181714] px-4 py-3 text-xs font-bold text-[#f2ede2]">
              Kayıtlı Kulüpler ve Topluluklar
            </div>
            <div className="divide-y divide-[#26241f]">
              {data.teams.map((tm) => (
                <div
                  key={tm.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <Link
                        to={`/team/${tm.id}`}
                        className="font-bold text-[#f3eee3] hover:text-[#d4af37]"
                      >
                        {tm.name}
                      </Link>
                      {tm.official && <BadgeCheck className="h-3.5 w-3.5 text-[#d4af37]" />}
                    </div>
                    <p className="mt-0.5 text-[11px] text-[#8f897d]">
                      Kurucu: {tm.founder} • {tm.memberCount} üye • {tm.announcementCount} duyuru
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Link
                      to={`/team/${tm.id}`}
                      className="rounded border border-[#322f28] bg-[#161512] px-2.5 py-1 text-[11px] font-semibold text-[#dcd5c7] hover:border-[#d4af37]"
                    >
                      Yönet →
                    </Link>
                    {!tm.official && (
                      <button
                        type="button"
                        disabled={busyKey === `delteam:${tm.id}`}
                        onClick={() => void handleDeleteTeam(tm.id, tm.name)}
                        title="Kulübü Sil"
                        className="rounded border border-[#4a2626] bg-[#2a1717] p-1.5 text-[#e88e8e] hover:border-[#b94444]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Hızlı Resmi Kulüp Duyurusu Yayınlama */}
          <section className="rounded-xl border border-[#d4af37]/35 bg-[#1e1d1a] p-4">
            <div className="mb-3 flex items-center gap-2">
              <Megaphone className="h-4 w-4 text-[#d4af37]" />
              <h2 className="text-xs font-bold tracking-wider text-[#f3eee3] uppercase">
                Resmi Kulübe Hızlı Duyuru
              </h2>
            </div>
            <form onSubmit={(e) => void handlePublishOfficialAnnouncement(e)} className="space-y-3">
              <input
                type="text"
                required
                minLength={2}
                maxLength={90}
                value={annTitle}
                onChange={(e) => setAnnTitle(e.target.value)}
                placeholder="Duyuru başlığı..."
                className="w-full rounded-lg border border-[#312e28] bg-[#141311] px-3 py-2 text-xs text-[#f3eee3] placeholder-[#686258] outline-none focus:border-[#d4af37]"
              />
              <textarea
                rows={4}
                required
                minLength={3}
                maxLength={600}
                value={annBody}
                onChange={(e) => setAnnBody(e.target.value)}
                placeholder="Tüm ChessDuoM Resmi Kulübü üyelerine duyuru yazın..."
                className="w-full resize-none rounded-lg border border-[#312e28] bg-[#141311] px-3 py-2 text-xs text-[#f3eee3] placeholder-[#686258] outline-none focus:border-[#d4af37]"
              />
              <label className="flex cursor-pointer items-center gap-2 text-[11px] text-[#c6c0b3]">
                <input
                  type="checkbox"
                  checked={annPinned}
                  onChange={(e) => setAnnPinned(e.target.checked)}
                  className="accent-[#d4af37]"
                />
                <span>Panonun üstüne sabitle</span>
              </label>
              <button
                type="submit"
                disabled={busyKey === 'official-ann'}
                className="w-full rounded-lg bg-[#d4af37] py-2 text-xs font-bold text-[#161512] hover:bg-[#e5c455] disabled:opacity-45"
              >
                {busyKey === 'official-ann' ? 'Yayınlanıyor...' : 'Duyuruyu Yayınla'}
              </button>
            </form>
          </section>
        </div>
      ) : data && tab === 'games' ? (
        <section className="overflow-hidden rounded-xl border border-[#2b2924] bg-[#1e1d1a]">
          <div className="border-b border-[#292722] bg-[#181714] px-4 py-3 text-xs font-bold text-[#f2ede2]">
            Arşivlenen Son Çevrimiçi Maçlar (games.json)
          </div>
          {data.recentGames.length === 0 ? (
            <div className="py-12 text-center text-xs text-[#8f897d]">
              Henüz arşivlenmiş maç yok.
            </div>
          ) : (
            <div className="divide-y divide-[#26241f]">
              {data.recentGames.map((g) => (
                <div
                  key={g.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs"
                >
                  <div>
                    <div className="font-semibold text-[#f1ece0]">
                      ♔ {g.white?.name ?? '?'} ({g.white?.elo ?? 1500}) vs ♚ {g.black?.name ?? '?'}{' '}
                      ({g.black?.elo ?? 1500})
                    </div>
                    <div className="mt-0.5 text-[11px] text-[#8f897d]">
                      {g.timeControl?.label ?? '—'} • {g.moveCount} hamle • {g.reason} •{' '}
                      {formatShortDate(g.playedAt)}
                    </div>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <span className="rounded bg-[#26241f] px-2 py-0.5 font-mono font-bold text-[#e8c65e]">
                      {g.winner === 'w' ? '1-0' : g.winner === 'b' ? '0-1' : '½-½'}
                    </span>
                    {g.pgn && (
                      <button
                        type="button"
                        onClick={() => navigate('/analysis', { state: { pgn: g.pgn } })}
                        className="rounded border border-[#d4af37]/45 bg-[#d4af37]/12 px-2.5 py-1 text-[11px] font-bold text-[#e8c65e] hover:bg-[#d4af37]/20"
                      >
                        Analiz Et
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      ) : null}
    </main>
  );
};

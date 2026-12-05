import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  BadgeCheck,
  Check,
  Clock,
  Crown,
  Loader2,
  Lock,
  LogOut,
  Megaphone,
  MessageSquare,
  Pin,
  PinOff,
  Send,
  Shield,
  Trash2,
  Trophy,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { API_URL } from '../config';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import { emitWithAck } from '../services/socket';
import type {
  ArenaTournamentDetail,
  OnlineTimeControl,
  TeamChatMessage,
  TeamDetail,
} from '../types/online';

const CLUB_TOURNAMENT_TEMPOS: OnlineTimeControl[] = [
  { initialSeconds: 180, incrementSeconds: 0, label: '3+0', category: 'Blitz', ratingCategory: 'blitz' },
  { initialSeconds: 180, incrementSeconds: 2, label: '3+2', category: 'Blitz', ratingCategory: 'blitz' },
  { initialSeconds: 300, incrementSeconds: 0, label: '5+0', category: 'Blitz', ratingCategory: 'blitz' },
];

function formatDateShort(iso: string): string {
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

export const TeamDetailPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user, isAuthenticated } = useAuth();
  const { socket } = useSocket();

  const [team, setTeam] = useState<TeamDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Duyuru formu
  const [annOpen, setAnnOpen] = useState(false);
  const [annTitle, setAnnTitle] = useState('');
  const [annBody, setAnnBody] = useState('');
  const [annPinned, setAnnPinned] = useState(true);

  // Kulübe özel turnuva diyaloğu
  const trnDialogRef = useRef<HTMLDialogElement | null>(null);
  const [trnModalOpen, setTrnModalOpen] = useState(false);
  const [trnName, setTrnName] = useState('');
  const [trnTempo, setTrnTempo] = useState<OnlineTimeControl>(CLUB_TOURNAMENT_TEMPOS[0]);
  const [trnDuration, setTrnDuration] = useState<30 | 45 | 60>(45);
  const [creatingTrn, setCreatingTrn] = useState(false);

  // Canlı Kulüp Sohbeti
  const [chatInput, setChatInput] = useState('');
  const [chatError, setChatError] = useState<string | null>(null);
  const chatScrollRef = useRef<HTMLDivElement | null>(null);

  const fetchTeam = useCallback(async () => {
    if (!id) return;
    try {
      const qs = user?.username ? `?username=${encodeURIComponent(user.username)}` : '';
      const resp = await fetch(`${API_URL}/api/teams/${encodeURIComponent(id)}${qs}`);
      const data = (await resp.json()) as { ok?: boolean; team?: TeamDetail; error?: string };
      if (data.ok && data.team) {
        setTeam(data.team);
        setError(null);
      } else {
        setError(data.error ?? 'Kulüp bulunamadı.');
      }
    } catch {
      setError('Kulüp bilgisi alınamadı.');
    } finally {
      setLoading(false);
    }
  }, [id, user?.username]);

  useEffect(() => {
    if (!id) return;
    setLoading(true);
    void fetchTeam();
    socket.emit('team_watch', { teamId: id });

    const onTeamUpdated = (payload: { teamId?: string }) => {
      if (!payload?.teamId || payload.teamId.toLowerCase() === id.toLowerCase()) {
        void fetchTeam();
      }
    };
    const onPresence = () => void fetchTeam();
    const onTournaments = () => void fetchTeam();
    const onChatMessage = (payload: { teamId?: string; message?: TeamChatMessage }) => {
      if (!payload?.message || !payload.teamId) return;
      if (payload.teamId.toLowerCase() !== id.toLowerCase()) return;
      setTeam((prev) => {
        if (!prev) return prev;
        if (prev.chat.some((m) => m.id === payload.message!.id)) return prev;
        return { ...prev, chat: [...prev.chat, payload.message!].slice(-120) };
      });
    };

    const onConnect = () => socket.emit('team_watch', { teamId: id });

    socket.on('team_updated', onTeamUpdated);
    socket.on('presence_changed', onPresence);
    socket.on('tournaments_list_updated', onTournaments);
    socket.on('team_chat_message', onChatMessage);
    socket.on('connect', onConnect);

    return () => {
      socket.off('team_updated', onTeamUpdated);
      socket.off('presence_changed', onPresence);
      socket.off('tournaments_list_updated', onTournaments);
      socket.off('team_chat_message', onChatMessage);
      socket.off('connect', onConnect);
      socket.emit('team_unwatch', { teamId: id });
    };
  }, [id, socket, fetchTeam]);

  useEffect(() => {
    const el = chatScrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [team?.chat.length]);

  useEffect(() => {
    const dialog = trnDialogRef.current;
    if (!dialog) return;
    if (trnModalOpen) {
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [trnModalOpen]);

  const handleJoinOrLeave = async () => {
    if (!team || busy) return;
    if (!isAuthenticated || !user) {
      navigate('/login');
      return;
    }
    setBusy(true);
    setActionMsg(null);
    try {
      const endpoint = team.isMember ? 'leave' : 'join';
      const resp = await fetch(`${API_URL}/api/teams/${encodeURIComponent(team.id)}/${endpoint}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: user.username }),
      });
      const data = (await resp.json()) as {
        ok?: boolean;
        status?: string;
        team?: TeamDetail;
        error?: string;
      };
      if (!data.ok) {
        setActionMsg(data.error ?? 'İşlem başarısız.');
      } else {
        if (data.team) setTeam(data.team);
        if (data.status === 'pending') {
          setActionMsg('Üyelik başvurunuz yöneticilere iletildi.');
        } else if (data.status === 'joined') {
          setActionMsg(`${team.name} topluluğuna katıldınız!`);
        }
      }
    } finally {
      setBusy(false);
    }
  };

  const handleRequestAction = async (targetUsername: string, action: 'approve' | 'reject') => {
    if (!team || !user) return;
    const resp = await fetch(`${API_URL}/api/teams/${encodeURIComponent(team.id)}/requests`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ adminUsername: user.username, targetUsername, action }),
    });
    const data = (await resp.json()) as { ok?: boolean; team?: TeamDetail };
    if (data.ok && data.team) setTeam(data.team);
  };

  const handlePublishAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!team || !user || busy) return;
    setBusy(true);
    try {
      const resp = await fetch(`${API_URL}/api/teams/${encodeURIComponent(team.id)}/announcements`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          adminUsername: user.username,
          title: annTitle.trim(),
          body: annBody.trim(),
          pinned: annPinned,
        }),
      });
      const data = (await resp.json()) as { ok?: boolean; team?: TeamDetail; error?: string };
      if (data.ok && data.team) {
        setTeam(data.team);
        setAnnTitle('');
        setAnnBody('');
        setAnnOpen(false);
      } else if (data.error) {
        setActionMsg(data.error);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleTogglePin = async (annId: string) => {
    if (!team || !user) return;
    const resp = await fetch(
      `${API_URL}/api/teams/${encodeURIComponent(team.id)}/announcements/${encodeURIComponent(annId)}/pin`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ adminUsername: user.username }),
      }
    );
    const data = (await resp.json()) as { ok?: boolean; team?: TeamDetail };
    if (data.ok && data.team) setTeam(data.team);
  };

  const handleDeleteAnnouncement = async (annId: string) => {
    if (!team || !user) return;
    const resp = await fetch(
      `${API_URL}/api/teams/${encodeURIComponent(team.id)}/announcements/${encodeURIComponent(annId)}`,
      {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ adminUsername: user.username }),
      }
    );
    const data = (await resp.json()) as { ok?: boolean; team?: TeamDetail };
    if (data.ok && data.team) setTeam(data.team);
  };

  const handleCreateClubTournament = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!team || !user || creatingTrn) return;
    setCreatingTrn(true);
    try {
      const resp = await fetch(`${API_URL}/api/teams/${encodeURIComponent(team.id)}/tournaments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          adminUsername: user.username,
          name: trnName.trim() || `${team.name} Arenası`,
          timeControl: trnTempo,
          durationMinutes: trnDuration,
        }),
      });
      const data = (await resp.json()) as {
        ok?: boolean;
        tournament?: ArenaTournamentDetail;
        error?: string;
      };
      if (data.ok && data.tournament) {
        setTrnModalOpen(false);
        setTrnName('');
        navigate(`/tournament/${data.tournament.id}`);
      } else if (data.error) {
        setActionMsg(data.error);
      }
    } finally {
      setCreatingTrn(false);
    }
  };

  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!team || !chatInput.trim()) return;
    setChatError(null);
    if (!user) {
      setChatError('Sohbete yazmak için giriş yapmalısınız.');
      return;
    }
    const text = chatInput.trim();
    setChatInput('');
    try {
      const res = await emitWithAck<{ ok: boolean; error?: string }>('team_chat_send', {
        teamId: team.id,
        username: user.username,
        text,
      });
      if (!res?.ok) {
        setChatError(res?.error ?? 'Mesaj gönderilemedi.');
        setChatInput(text);
      }
    } catch {
      setChatError('Bağlantı hatası.');
      setChatInput(text);
    }
  };

  if (loading && !team) {
    return (
      <main className="mx-auto flex min-h-[calc(100vh-3.5rem)] max-w-[1140px] items-center justify-center px-4">
        <div className="flex items-center gap-2 text-xs text-[#9c968a]">
          <Loader2 className="h-4 w-4 animate-spin text-[#d4af37]" />
          <span>Kulüp sayfası yükleniyor...</span>
        </div>
      </main>
    );
  }

  if (error && !team) {
    return (
      <main className="mx-auto flex min-h-[calc(100vh-3.5rem)] max-w-[540px] flex-col items-center justify-center px-4">
        <section className="w-full rounded-xl border border-[#2b2924] bg-[#1e1d1a] p-7 text-center">
          <h1 className="text-base font-bold text-[#f3eee3]">Kulüp Bulunamadı</h1>
          <p className="mt-1.5 text-xs text-[#948e82]">{error}</p>
          <Link
            to="/teams"
            className="mt-5 inline-flex items-center gap-1.5 rounded-lg bg-[#d4af37] px-4 py-2 text-xs font-bold text-[#161512] hover:bg-[#e5c455]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Topluluklara Dön</span>
          </Link>
        </section>
      </main>
    );
  }

  if (!team) return null;

  return (
    <main className="mx-auto w-full max-w-[1180px] px-4 py-6 sm:px-6">
      <div className="mb-4">
        <Link
          to="/teams"
          className="inline-flex items-center gap-1.5 text-xs text-[#9c968a] transition-colors hover:text-[#d4af37]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Tüm Topluluklar</span>
        </Link>
      </div>

      {/* Kulüp Üst Kartı */}
      <section
        className={`rounded-xl border p-5 shadow-lg ${
          team.official
            ? 'border-[#d4af37]/50 bg-gradient-to-r from-[#232018] via-[#1e1d1a] to-[#1b1a17]'
            : 'border-[#2b2924] bg-[#1e1d1a]'
        }`}
      >
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-[#d4af37]/50 bg-[#d4af37]/12 text-[#d4af37]">
              <Shield className="h-6 w-6" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl font-bold text-[#f5f0e5]">{team.name}</h1>
                {team.official && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-[#d4af37]/60 bg-[#d4af37]/15 px-2.5 py-0.5 text-[11px] font-bold text-[#f4df96]">
                    <BadgeCheck className="h-3.5 w-3.5 text-[#d4af37]" />
                    <span>Resmi Kulüp</span>
                  </span>
                )}
                {team.joinPolicy === 'approval' && (
                  <span className="inline-flex items-center gap-1 rounded border border-[#3a362e] bg-[#161512] px-2 py-0.5 text-[10px] text-[#b4aea1]">
                    <Lock className="h-3 w-3 text-[#d4af37]" />
                    <span>Onaylı Üyelik</span>
                  </span>
                )}
              </div>
              <p className="mt-1.5 max-w-2xl text-xs leading-relaxed text-[#b8b2a5]">
                {team.description}
              </p>
              <div className="mt-2.5 flex flex-wrap items-center gap-3 text-[11px] text-[#8d877b]">
                <span>
                  Kurucu: <strong className="text-[#dcd5c7]">{team.founder}</strong>
                </span>
                <span>•</span>
                <span>
                  <strong className="text-[#dcd5c7]">{team.memberCount}</strong> üye
                </span>
                <span>•</span>
                <span>
                  <strong className="text-[#7ee0a8]">
                    {team.members.filter((m) => m.online).length}
                  </strong>{' '}
                  çevrimiçi
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {team.isAdmin && (
              <button
                type="button"
                onClick={() => {
                  setTrnName(`${team.name} Arenası`);
                  setTrnModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#d4af37] px-4 py-2.5 text-xs font-bold text-[#161512] shadow-[0_0_18px_rgba(212,175,55,0.2)] transition-colors hover:bg-[#e5c455]"
              >
                <Trophy className="h-4 w-4" />
                <span>Kulüp Turnuvası Başlat</span>
              </button>
            )}

            {team.isMember ? (
              team.founder.toLocaleLowerCase('tr-TR') !== user?.username.toLocaleLowerCase('tr-TR') && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleJoinOrLeave()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#3a2828] bg-[#241919] px-3.5 py-2.5 text-xs font-semibold text-[#e08c8c] hover:border-[#b94444]"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>Kulüpten Ayrıl</span>
                </button>
              )
            ) : team.hasPendingRequest ? (
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-[#d4af37]/40 bg-[#252116] px-4 py-2.5 text-xs font-semibold text-[#f3df98]">
                <Clock className="h-3.5 w-3.5 text-[#d4af37]" />
                <span>Başvuru Onay Bekliyor</span>
              </span>
            ) : (
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleJoinOrLeave()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#d4af37] px-4 py-2.5 text-xs font-bold text-[#161512] hover:bg-[#e5c455]"
              >
                <UserPlus className="h-4 w-4" />
                <span>
                  {!isAuthenticated
                    ? 'Katılmak İçin Giriş Yap'
                    : team.joinPolicy === 'approval'
                      ? 'Üyelik Başvurusu Yap'
                      : 'Kulübe Katıl'}
                </span>
              </button>
            )}
          </div>
        </div>

        {actionMsg && (
          <div className="mt-3 rounded-lg border border-[#d4af37]/35 bg-[#252116] px-3.5 py-2 text-xs text-[#f4df96]">
            {actionMsg}
          </div>
        )}
      </section>

      {/* Ana 2 Sütunlu Yerleşim: Sol (Duyurular + Turnuvalar + Başvurular) | Sağ (Canlı Sohbet + Üye Listesi) */}
      <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_350px]">
        {/* SOL SÜTUN */}
        <div className="flex flex-col gap-5">
          {/* Yönetici Onay Bekleyen Başvurular */}
          {team.isAdmin && team.pendingRequests.length > 0 && (
            <section className="overflow-hidden rounded-xl border border-[#d4af37]/40 bg-[#1e1d1a]">
              <div className="flex items-center justify-between border-b border-[#292722] bg-[#191815] px-4 py-3">
                <div className="flex items-center gap-2">
                  <UserPlus className="h-4 w-4 text-[#d4af37]" />
                  <h2 className="text-xs font-bold tracking-wider text-[#f2ede2] uppercase">
                    Onay Bekleyen Başvurular ({team.pendingRequests.length})
                  </h2>
                </div>
              </div>
              <div className="divide-y divide-[#26241f]">
                {team.pendingRequests.map((req) => (
                  <div
                    key={req.username}
                    className="flex items-center justify-between gap-2 px-4 py-2.5 text-xs"
                  >
                    <div className="flex items-center gap-2">
                      <Link
                        to={`/player/${encodeURIComponent(req.username)}`}
                        className="font-semibold text-[#f1ece0] hover:text-[#d4af37]"
                      >
                        {req.username}
                      </Link>
                      <span className="font-mono text-[11px] text-[#d4af37]">{req.elo}</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => void handleRequestAction(req.username, 'approve')}
                        className="inline-flex items-center gap-1 rounded bg-[#4caf78]/20 px-2.5 py-1 text-[11px] font-bold text-[#7ee0a8] hover:bg-[#4caf78]/30"
                      >
                        <Check className="h-3 w-3" />
                        Onayla
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleRequestAction(req.username, 'reject')}
                        className="inline-flex items-center gap-1 rounded bg-[#7a3333]/30 px-2.5 py-1 text-[11px] font-semibold text-[#f2a6a6] hover:bg-[#7a3333]/50"
                      >
                        <X className="h-3 w-3" />
                        Reddet
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Duyurular Panosu */}
          <section className="overflow-hidden rounded-xl border border-[#2b2924] bg-[#1e1d1a]">
            <div className="flex items-center justify-between border-b border-[#292722] bg-[#191815] px-4 py-3">
              <div className="flex items-center gap-2">
                <Megaphone className="h-4 w-4 text-[#d4af37]" />
                <h2 className="text-xs font-bold tracking-wider text-[#f2ede2] uppercase">
                  Duyurular Panosu ({team.announcements.length})
                </h2>
              </div>
              {team.isAdmin && (
                <button
                  type="button"
                  onClick={() => setAnnOpen((o) => !o)}
                  className="rounded-md border border-[#d4af37]/50 bg-[#d4af37]/12 px-2.5 py-1 text-[11px] font-bold text-[#e8c65e] hover:bg-[#d4af37]/20"
                >
                  {annOpen ? 'Kapat' : '+ Duyuru Yayınla'}
                </button>
              )}
            </div>

            {team.isAdmin && annOpen && (
              <form
                onSubmit={(e) => void handlePublishAnnouncement(e)}
                className="space-y-2.5 border-b border-[#2b2924] bg-[#181714] p-4"
              >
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
                  rows={3}
                  required
                  minLength={3}
                  maxLength={600}
                  value={annBody}
                  onChange={(e) => setAnnBody(e.target.value)}
                  placeholder="Kulüp üyelerine iletmek istediğiniz mesaj..."
                  className="w-full resize-none rounded-lg border border-[#312e28] bg-[#141311] px-3 py-2 text-xs text-[#f3eee3] placeholder-[#686258] outline-none focus:border-[#d4af37]"
                />
                <div className="flex items-center justify-between gap-2">
                  <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] text-[#c4beb1]">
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
                    disabled={busy}
                    className="rounded-lg bg-[#d4af37] px-3.5 py-1.5 text-xs font-bold text-[#161512] hover:bg-[#e5c455] disabled:opacity-45"
                  >
                    Yayınla
                  </button>
                </div>
              </form>
            )}

            <div className="divide-y divide-[#26241f]">
              {team.announcements.length === 0 ? (
                <div className="px-4 py-8 text-center text-xs text-[#7c766b]">
                  Henüz kulüp duyurusu yayınlanmadı.
                </div>
              ) : (
                team.announcements.map((ann) => (
                  <article
                    key={ann.id}
                    className={`p-4 ${ann.pinned ? 'bg-[#232017]/65' : ''}`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        {ann.pinned && (
                          <span className="inline-flex items-center gap-1 rounded bg-[#d4af37]/18 px-1.5 py-0.5 text-[10px] font-bold text-[#e8c65e]">
                            <Pin className="h-2.5 w-2.5" />
                            Sabit
                          </span>
                        )}
                        <h3 className="text-sm font-bold text-[#f3eee3]">{ann.title}</h3>
                      </div>

                      {team.isAdmin && (
                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            onClick={() => void handleTogglePin(ann.id)}
                            title={ann.pinned ? 'Sabitlemeyi kaldır' : 'Üste sabitle'}
                            className="rounded p-1 text-[#8d877b] hover:bg-[#2a2824] hover:text-[#d4af37]"
                          >
                            {ann.pinned ? (
                              <PinOff className="h-3.5 w-3.5" />
                            ) : (
                              <Pin className="h-3.5 w-3.5" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteAnnouncement(ann.id)}
                            title="Duyuruyu sil"
                            className="rounded p-1 text-[#8d877b] hover:bg-[#2c1919] hover:text-[#f2a6a6]"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                    <p className="mt-1.5 whitespace-pre-wrap text-xs leading-relaxed text-[#c6c0b3]">
                      {ann.body}
                    </p>
                    <div className="mt-2 text-[10px] text-[#7c766b]">
                      {ann.author} • {formatDateShort(ann.createdAt)}
                    </div>
                  </article>
                ))
              )}
            </div>
          </section>

          {/* Kulübe Özel Turnuvalar */}
          <section className="overflow-hidden rounded-xl border border-[#2b2924] bg-[#1e1d1a]">
            <div className="flex items-center justify-between border-b border-[#292722] bg-[#191815] px-4 py-3">
              <div className="flex items-center gap-2">
                <Trophy className="h-4 w-4 text-[#d4af37]" />
                <h2 className="text-xs font-bold tracking-wider text-[#f2ede2] uppercase">
                  Kulüp Arena Turnuvaları ({team.tournaments.length})
                </h2>
              </div>
              {team.isAdmin && (
                <button
                  type="button"
                  onClick={() => {
                    setTrnName(`${team.name} Arenası`);
                    setTrnModalOpen(true);
                  }}
                  className="text-[11px] font-bold text-[#d4af37] hover:underline"
                >
                  + Turnuva Başlat
                </button>
              )}
            </div>

            {team.tournaments.length === 0 ? (
              <div className="px-4 py-7 text-center text-xs text-[#7c766b]">
                Şu an aktif kulüp turnuvası yok.
                {team.isAdmin && ' Yönetici olarak tek tıkla kulübe özel Arena başlatabilirsiniz.'}
              </div>
            ) : (
              <div className="divide-y divide-[#26241f]">
                {team.tournaments.map((tr) => (
                  <Link
                    key={tr.id}
                    to={`/tournament/${tr.id}`}
                    className="flex items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-[#25231e]"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span
                          className={`h-2 w-2 rounded-full ${
                            tr.status === 'active'
                              ? 'bg-[#4caf78]'
                              : tr.status === 'upcoming'
                                ? 'bg-[#d4af37]'
                                : 'bg-[#635e55]'
                          }`}
                        />
                        <span className="truncate text-xs font-bold text-[#f1ece0]">
                          {tr.name}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-[#8d877b]">
                        {tr.timeControl.label} {tr.timeControl.category} • {tr.durationMinutes} dk •{' '}
                        {tr.playerCount} oyuncu
                      </p>
                    </div>
                    <span className="shrink-0 text-xs font-bold text-[#d4af37]">
                      {tr.status === 'finished' ? 'Sonuçlar →' : 'Katıl →'}
                    </span>
                  </Link>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* SAĞ SÜTUN: Canlı Kulüp Sohbeti + Elo Sıralamalı Üye Listesi */}
        <div className="flex flex-col gap-5">
          {/* Canlı Topluluk Sohbeti */}
          <section className="flex h-[340px] flex-col overflow-hidden rounded-xl border border-[#2b2924] bg-[#1e1d1a]">
            <div className="flex items-center justify-between border-b border-[#292722] bg-[#191815] px-4 py-2.5">
              <div className="flex items-center gap-2">
                <MessageSquare className="h-4 w-4 text-[#d4af37]" />
                <h2 className="text-xs font-bold tracking-wider text-[#f2ede2] uppercase">
                  Topluluk Sohbeti
                </h2>
              </div>
              <span className="text-[10px] text-[#7ee0a8]">Canlı</span>
            </div>

            <div
              ref={chatScrollRef}
              className="flex-1 space-y-2 overflow-y-auto px-3.5 py-3 custom-scrollbar"
            >
              {team.chat.length === 0 ? (
                <div className="py-10 text-center text-[11px] text-[#756f64]">
                  Sohbeti ilk sen başlat!
                </div>
              ) : (
                team.chat.map((msg) => (
                  <div key={msg.id} className="text-xs leading-relaxed">
                    <div className="flex items-baseline gap-1.5">
                      {msg.senderTitle && (
                        <span className="rounded bg-[#d4af37]/18 px-1 text-[9px] font-extrabold text-[#d4af37]">
                          {msg.senderTitle}
                        </span>
                      )}
                      <Link
                        to={`/player/${encodeURIComponent(msg.senderUsername)}`}
                        className="font-semibold text-[#e8c65e] hover:underline"
                      >
                        {msg.senderUsername}
                      </Link>
                      <span className="text-[10px] text-[#6d685e]">
                        {formatDateShort(msg.createdAt)}
                      </span>
                    </div>
                    <p className="mt-0.5 break-words text-[#ddd7ca]">{msg.text}</p>
                  </div>
                ))
              )}
            </div>

            {chatError && (
              <div className="border-t border-[#4b2323] bg-[#2a1717] px-3 py-1.5 text-[11px] text-[#f2a6a6]">
                {chatError}
              </div>
            )}

            <form
              onSubmit={(e) => void handleSendChat(e)}
              className="flex items-center gap-2 border-t border-[#292722] bg-[#171613] p-2.5"
            >
              <input
                type="text"
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                disabled={!team.isMember}
                maxLength={240}
                placeholder={
                  team.isMember
                    ? 'Kulüp sohbetine yaz...'
                    : 'Sohbet için önce kulübe katılın'
                }
                className="min-w-0 flex-1 rounded-lg border border-[#2f2d28] bg-[#12110f] px-3 py-1.5 text-xs text-[#f3eee3] placeholder-[#686258] outline-none focus:border-[#d4af37] disabled:opacity-50"
              />
              <button
                type="submit"
                disabled={!team.isMember || !chatInput.trim()}
                aria-label="Mesaj gönder"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#d4af37] text-[#161512] hover:bg-[#e5c455] disabled:opacity-40"
              >
                <Send className="h-3.5 w-3.5" />
              </button>
            </form>
          </section>

          {/* Elo Sıralamalı Üye Listesi */}
          <section className="overflow-hidden rounded-xl border border-[#2b2924] bg-[#1e1d1a]">
            <div className="flex items-center justify-between border-b border-[#292722] bg-[#191815] px-4 py-2.5">
              <div className="flex items-center gap-2">
                <Users className="h-4 w-4 text-[#d4af37]" />
                <h2 className="text-xs font-bold tracking-wider text-[#f2ede2] uppercase">
                  Üyeler — Elo Sıralaması ({team.members.length})
                </h2>
              </div>
            </div>

            <div className="max-h-[340px] divide-y divide-[#26241f] overflow-y-auto custom-scrollbar">
              {team.members.map((m, idx) => (
                <Link
                  key={m.username}
                  to={`/player/${encodeURIComponent(m.username)}`}
                  className="flex items-center justify-between gap-2 px-4 py-2.5 text-xs transition-colors hover:bg-[#25231e]"
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="w-5 text-right font-mono text-[11px] text-[#7c766b]">
                      {idx + 1}.
                    </span>
                    <span
                      className={`h-2 w-2 shrink-0 rounded-full ${
                        m.online
                          ? 'bg-[#4caf78] shadow-[0_0_6px_rgba(76,175,120,0.8)]'
                          : 'bg-[#5a554c]'
                      }`}
                    />
                    {m.title && (
                      <span className="rounded bg-[#d4af37]/18 px-1 py-0.5 text-[9px] font-extrabold text-[#d4af37]">
                        {m.title}
                      </span>
                    )}
                    <span className="truncate font-semibold text-[#f1ece0]">{m.username}</span>
                    {m.role === 'founder' && (
                      <span title="Kurucu">
                        <Crown className="h-3.5 w-3.5 shrink-0 text-[#d4af37]" />
                      </span>
                    )}
                    {m.role === 'admin' && (
                      <span className="rounded bg-[#2b271e] px-1 py-0.5 text-[9px] text-[#d4af37]">
                        Yönetici
                      </span>
                    )}
                  </div>
                  <span className="shrink-0 font-mono text-xs font-bold text-[#d4af37]">
                    {m.elo}
                  </span>
                </Link>
              ))}
            </div>
          </section>
        </div>
      </div>

      {/* Kulübe Özel Turnuva Başlatma Modalı */}
      <dialog
        ref={trnDialogRef}
        onCancel={(e) => {
          e.preventDefault();
          if (!creatingTrn) setTrnModalOpen(false);
        }}
        onClick={(e) => {
          if (e.target === trnDialogRef.current && !creatingTrn) setTrnModalOpen(false);
        }}
        className="m-auto w-[min(92vw,440px)] rounded-xl border border-[#d4af37]/35 bg-[#1e1d1a] p-0 text-[#e6e1d6] shadow-[0_24px_64px_rgba(0,0,0,0.82)] backdrop:bg-black/75 backdrop:backdrop-blur-xs"
      >
        <form onSubmit={(e) => void handleCreateClubTournament(e)} className="flex flex-col">
          <div className="flex items-center justify-between border-b border-[#2b2924] px-5 py-3.5">
            <div className="flex items-center gap-2">
              <Trophy className="h-4 w-4 text-[#d4af37]" />
              <h2 className="text-sm font-bold text-[#f3eee3]">Kulübe Özel Arena Turnuvası</h2>
            </div>
            <button
              type="button"
              onClick={() => !creatingTrn && setTrnModalOpen(false)}
              aria-label="Kapat"
              className="rounded-md p-1 text-[#8f897d] hover:bg-[#2a2824] hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="space-y-4 px-5 py-4">
            <p className="rounded-lg border border-[#d4af37]/30 bg-[#252116] px-3 py-2 text-[11px] text-[#e8c65e]">
              Bu turnuvaya yalnızca <strong>{team.name}</strong> üyeleri katılabilir ve turnuva
              üyelerin ana sayfasındaki sol panelde otomatik listelenir.
            </p>

            <label className="block space-y-1.5">
              <span className="text-[11px] font-semibold tracking-wider text-[#9c968a] uppercase">
                Turnuva Adı
              </span>
              <input
                type="text"
                required
                minLength={3}
                maxLength={56}
                value={trnName}
                onChange={(e) => setTrnName(e.target.value)}
                className="w-full rounded-lg border border-[#312e28] bg-[#161512] px-3 py-2 text-sm text-[#f3eee3] outline-none focus:border-[#d4af37]"
              />
            </label>

            <div className="space-y-1.5">
              <span className="text-[11px] font-semibold tracking-wider text-[#9c968a] uppercase">
                Tempo
              </span>
              <div className="grid grid-cols-3 gap-2">
                {CLUB_TOURNAMENT_TEMPOS.map((tc) => {
                  const active = tc.label === trnTempo.label;
                  return (
                    <button
                      key={tc.label}
                      type="button"
                      onClick={() => setTrnTempo(tc)}
                      className={`rounded-lg border py-2 font-mono text-xs font-bold transition-colors ${
                        active
                          ? 'border-[#d4af37] bg-[#2a2518] text-[#f6e4a3]'
                          : 'border-[#2f2d28] bg-[#161512] text-[#a7a194] hover:border-[#49453c]'
                      }`}
                    >
                      {tc.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1.5">
              <span className="text-[11px] font-semibold tracking-wider text-[#9c968a] uppercase">
                Turnuva Süresi
              </span>
              <div className="grid grid-cols-3 gap-2">
                {([30, 45, 60] as const).map((dur) => (
                  <button
                    key={dur}
                    type="button"
                    onClick={() => setTrnDuration(dur)}
                    className={`rounded-lg border py-2 text-xs font-bold transition-colors ${
                      trnDuration === dur
                        ? 'border-[#d4af37] bg-[#2a2518] text-[#f6e4a3]'
                        : 'border-[#2f2d28] bg-[#161512] text-[#a7a194] hover:border-[#49453c]'
                    }`}
                  >
                    {dur} Dakika
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-[#2b2924] bg-[#181714] px-5 py-3">
            <button
              type="button"
              onClick={() => !creatingTrn && setTrnModalOpen(false)}
              className="rounded-lg px-3.5 py-2 text-xs font-medium text-[#a8a296] hover:bg-[#26241f] hover:text-white"
            >
              İptal
            </button>
            <button
              type="submit"
              disabled={creatingTrn}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#d4af37] px-4 py-2 text-xs font-bold text-[#161512] hover:bg-[#e5c455] disabled:opacity-45"
            >
              {creatingTrn && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              <span>Arenayı Başlat</span>
            </button>
          </div>
        </form>
      </dialog>
    </main>
  );
};

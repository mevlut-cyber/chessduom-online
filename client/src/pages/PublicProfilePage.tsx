import React, { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Check,
  Clock,
  Copy,
  Flame,
  Loader2,
  MessageSquare,
  Swords,
  Zap,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useDm } from '../context/DmContext';
import { useSocket } from '../context/SocketContext';
import { SERVER_URL } from '../services/socket';
import type { OnlineTimeControl, PublicPlayerProfile } from '../types/online';

const CHALLENGE_TEMPOS: OnlineTimeControl[] = [
  { initialSeconds: 60, incrementSeconds: 0, label: '1+0', category: 'Bullet', ratingCategory: 'bullet' },
  { initialSeconds: 180, incrementSeconds: 0, label: '3+0', category: 'Blitz', ratingCategory: 'blitz' },
  { initialSeconds: 180, incrementSeconds: 2, label: '3+2', category: 'Blitz', ratingCategory: 'blitz' },
  { initialSeconds: 300, incrementSeconds: 0, label: '5+0', category: 'Blitz', ratingCategory: 'blitz' },
  { initialSeconds: 300, incrementSeconds: 3, label: '5+3', category: 'Blitz', ratingCategory: 'blitz' },
  { initialSeconds: 600, incrementSeconds: 0, label: '10+0', category: 'Rapid', ratingCategory: 'rapid' },
];

function formatDateTr(iso: string): string {
  try {
    return new Intl.DateTimeFormat('tr-TR', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export const PublicProfilePage: React.FC = () => {
  const { username } = useParams<{ username: string }>();
  const { user } = useAuth();
  const { openDrawerWithUser } = useDm();
  const { socket, sendChallenge } = useSocket();

  const [player, setPlayer] = useState<PublicPlayerProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [challengePickerOpen, setChallengePickerOpen] = useState(false);
  const [selectedTempo, setSelectedTempo] = useState<OnlineTimeControl>(CHALLENGE_TEMPOS[2]); // 3+2 Blitz
  const [sendingChallenge, setSendingChallenge] = useState(false);

  const fetchProfile = useCallback(async () => {
    if (!username) return;
    try {
      const resp = await fetch(`${SERVER_URL}/api/players/${encodeURIComponent(username)}`);
      const data = (await resp.json()) as {
        ok?: boolean;
        player?: PublicPlayerProfile;
        error?: string;
      };
      if (!resp.ok || !data.ok || !data.player) {
        setError(data.error ?? 'Oyuncu bulunamadı.');
        setPlayer(null);
      } else {
        setPlayer(data.player);
        setError(null);
      }
    } catch {
      setError('Sunucuya ulaşılamadı.');
    } finally {
      setLoading(false);
    }
  }, [username]);

  useEffect(() => {
    setLoading(true);
    setChallengePickerOpen(false);
    void fetchProfile();
  }, [fetchProfile]);

  // Çevrimiçi durumu anlık güncelle
  useEffect(() => {
    const onPresence = () => void fetchProfile();
    socket.on('presence_changed', onPresence);
    return () => {
      socket.off('presence_changed', onPresence);
    };
  }, [socket, fetchProfile]);

  const handleCopyPgn = (id: string, pgn: string) => {
    if (!pgn) return;
    void navigator.clipboard?.writeText(pgn).catch(() => {});
    setCopiedId(id);
    window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
  };

  const handleSendChallenge = async () => {
    if (!player || sendingChallenge) return;
    setSendingChallenge(true);
    try {
      await sendChallenge(player.username, selectedTempo, true);
      setChallengePickerOpen(false);
    } finally {
      setSendingChallenge(false);
    }
  };

  if (loading) {
    return (
      <main className="mx-auto flex min-h-[calc(100vh-3.5rem)] max-w-[920px] items-center justify-center px-4">
        <div className="flex items-center gap-2 text-xs text-[#9c968a]">
          <Loader2 className="h-4 w-4 animate-spin text-[#d4af37]" />
          <span>Oyuncu profili yükleniyor...</span>
        </div>
      </main>
    );
  }

  if (error || !player) {
    return (
      <main className="mx-auto flex min-h-[calc(100vh-3.5rem)] max-w-[560px] flex-col items-center justify-center px-4">
        <section className="w-full rounded-xl border border-[#2b2924] bg-[#1e1d1a] p-7 text-center">
          <h1 className="text-base font-bold text-[#f3eee3]">Oyuncu Bulunamadı</h1>
          <p className="mt-1.5 text-xs text-[#948e82]">{error ?? 'Bu kullanıcı mevcut değil.'}</p>
          <Link
            to="/"
            className="mt-5 inline-flex items-center gap-1.5 rounded-lg bg-[#d4af37] px-4 py-2 text-xs font-bold text-[#161512] hover:bg-[#e5c455]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Lobiye Dön</span>
          </Link>
        </section>
      </main>
    );
  }

  const isOwnProfile =
    Boolean(user) &&
    user!.username.toLocaleLowerCase('tr-TR') === player.username.toLocaleLowerCase('tr-TR');
  const totalGames = player.stats.wins + player.stats.draws + player.stats.losses;

  const ratingCards = [
    { key: 'bullet', label: 'Bullet', sub: '1+0, 2+1', rating: player.ratings.bullet, icon: Zap },
    { key: 'blitz', label: 'Blitz', sub: '3+0, 3+2, 5+0', rating: player.ratings.blitz, icon: Flame },
    { key: 'rapid', label: 'Rapid', sub: '10+0, 15+10', rating: player.ratings.rapid, icon: Clock },
  ] as const;

  return (
    <main className="mx-auto w-full max-w-[920px] px-4 py-8 sm:px-6">
      {/* Üst Profil Kartı + Meydan Oku & Mesaj Gönder */}
      <section className="rounded-xl border border-[#2a2824] bg-[#1e1d1a] p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="relative flex h-14 w-14 items-center justify-center rounded-xl border border-[#d4af37]/50 bg-[#d4af37]/12 text-2xl font-extrabold text-[#d4af37] uppercase">
              {player.username.charAt(0)}
              <span
                className={`absolute -right-1 -bottom-1 h-3.5 w-3.5 rounded-full border-2 border-[#1e1d1a] ${
                  player.online ? 'bg-[#4caf78]' : 'bg-[#635e55]'
                }`}
              />
            </div>

            <div>
              <div className="flex flex-wrap items-center gap-2">
                {player.title && (
                  <span className="rounded bg-[#d4af37]/20 px-1.5 py-0.5 text-[11px] font-extrabold text-[#d4af37]">
                    {player.title}
                  </span>
                )}
                <h1 className="text-xl font-bold text-[#f5f0e5]">{player.username}</h1>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                    player.online
                      ? 'bg-[#1c3325] text-[#6cd69a]'
                      : 'bg-[#262420] text-[#8c867a]'
                  }`}
                >
                  {player.online ? 'Çevrimiçi' : 'Çevrimdışı'}
                </span>
              </div>
              <p className="mt-0.5 text-xs text-[#918b7f]">
                {player.roleLabel} • Üyelik: {formatDateTr(player.createdAt)}
              </p>
            </div>
          </div>

          {!isOwnProfile && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setChallengePickerOpen((o) => !o)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#d4af37] px-4 py-2 text-xs font-bold text-[#161512] transition-colors hover:bg-[#e5c455]"
              >
                <Swords className="h-3.5 w-3.5" />
                <span>Meydan Oku</span>
              </button>
              <button
                type="button"
                onClick={() => openDrawerWithUser(player.username)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#3a362e] bg-[#161512] px-4 py-2 text-xs font-semibold text-[#ede7da] transition-colors hover:border-[#d4af37]/60 hover:text-[#f5e3a3]"
              >
                <MessageSquare className="h-3.5 w-3.5 text-[#d4af37]" />
                <span>Mesaj Gönder</span>
              </button>
            </div>
          )}
        </div>

        {/* Açılır Meydan Okuma Tempo Seçici */}
        {challengePickerOpen && !isOwnProfile && (
          <div className="mt-4 rounded-lg border border-[#d4af37]/35 bg-[#161512] p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-xs font-bold text-[#f3df96]">
                  {player.username} oyuncusuna canlı meydan okuma gönder
                </div>
                <div className="mt-0.5 text-[11px] text-[#8c867a]">
                  {player.online
                    ? 'Tempo seç ve 15 saniyelik anlık davet gönder'
                    : 'Uyarı: Oyuncu şu anda çevrimdışı görünüyor'}
                </div>
              </div>
              <button
                type="button"
                disabled={sendingChallenge}
                onClick={() => void handleSendChallenge()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#d4af37] px-4 py-2 text-xs font-bold text-[#161512] hover:bg-[#e5c455] disabled:opacity-45"
              >
                {sendingChallenge && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>
                  {selectedTempo.label} {selectedTempo.category} Gönder
                </span>
              </button>
            </div>

            <div className="mt-3 grid grid-cols-3 gap-1.5 sm:grid-cols-6">
              {CHALLENGE_TEMPOS.map((tc) => {
                const active = tc.label === selectedTempo.label;
                return (
                  <button
                    key={tc.label}
                    type="button"
                    onClick={() => setSelectedTempo(tc)}
                    className={`rounded-md border py-1.5 text-center transition-colors ${
                      active
                        ? 'border-[#d4af37] bg-[#d4af37]/15 text-[#f5f0e5]'
                        : 'border-[#2d2b26] bg-[#1e1d1a] text-[#a8a296] hover:border-[#47433a]'
                    }`}
                  >
                    <div className="font-mono text-xs font-bold">{tc.label}</div>
                    <div className="text-[9px] text-[#7c766b]">{tc.category}</div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* İstatistik Satırı */}
        <div className="mt-4 flex flex-wrap items-center gap-6 border-t border-[#292722] pt-4 text-xs">
          <div>
            <span className="font-mono text-base font-bold text-[#f1ece0]">{totalGames}</span>
            <span className="ml-1.5 text-[#8f897d]">Toplam Maç</span>
          </div>
          <div>
            <span className="font-mono text-base font-bold text-[#5cc489]">
              {player.stats.wins}
            </span>
            <span className="ml-1.5 text-[#8f897d]">Galibiyet</span>
          </div>
          <div>
            <span className="font-mono text-base font-bold text-[#cfc8ba]">
              {player.stats.draws}
            </span>
            <span className="ml-1.5 text-[#8f897d]">Beraberlik</span>
          </div>
          <div>
            <span className="font-mono text-base font-bold text-[#e07272]">
              {player.stats.losses}
            </span>
            <span className="ml-1.5 text-[#8f897d]">Mağlubiyet</span>
          </div>
        </div>
      </section>

      {/* Bullet / Blitz / Rapid Elo Kartları */}
      <section aria-label="Elo Puanları" className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        {ratingCards.map(({ key, label, sub, rating, icon: Icon }) => (
          <div
            key={key}
            className="flex items-center justify-between rounded-xl border border-[#2a2824] bg-[#1e1d1a] px-4 py-4"
          >
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-[#d4af37]/30 bg-[#161512] text-[#d4af37]">
                <Icon className="h-5 w-5" />
              </div>
              <div>
                <div className="text-sm font-bold text-[#f1ece0]">{label}</div>
                <div className="text-[11px] text-[#847e72]">{sub}</div>
              </div>
            </div>
            <div className="text-right">
              <div className="font-mono text-2xl font-extrabold text-[#d4af37] tabular-nums">
                {rating}
              </div>
              <div className="text-[10px] tracking-wider text-[#7f796d] uppercase">Elo</div>
            </div>
          </div>
        ))}
      </section>

      {/* Son Maçlar (Tıklayınca PGN Kopyala) */}
      <section className="mt-6 rounded-xl border border-[#2a2824] bg-[#1e1d1a] p-5">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-bold text-[#f3eee3]">Son Dereceli Maçlar</h2>
          <span className="text-[11px] text-[#847e72]">PGN kopyalamak için maça tıkla</span>
        </div>

        {player.matches.length === 0 ? (
          <div className="rounded-lg border border-dashed border-[#302d27] bg-[#161512]/60 py-8 text-center text-xs text-[#847e72]">
            Bu oyuncunun henüz kaydedilmiş canlı dereceli maçı yok.
          </div>
        ) : (
          <div className="space-y-2">
            {player.matches.map((m) => {
              const badge =
                m.outcome === 'win'
                  ? { text: 'Kazandı', cls: 'border-[#386b4d] bg-[#1c3325] text-[#6cd69a]' }
                  : m.outcome === 'loss'
                    ? { text: 'Kaybetti', cls: 'border-[#6d3434] bg-[#361c1c] text-[#ef8d8d]' }
                    : { text: 'Berabere', cls: 'border-[#4b473e] bg-[#292722] text-[#d4cebf]' };

              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => handleCopyPgn(m.id, m.pgn)}
                  className="flex w-full flex-wrap items-center justify-between gap-3 rounded-lg border border-[#2b2924] bg-[#161512] px-3.5 py-3 text-left transition-colors hover:border-[#d4af37]/50"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span className={`rounded-md border px-2 py-0.5 text-[11px] font-bold ${badge.cls}`}>
                      {badge.text}
                    </span>
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[#f1ece0]">
                        {m.playerColor === 'w' ? '♔' : '♚'} vs {m.opponentName}{' '}
                        <span className="font-mono text-[11px] text-[#8f897d]">
                          ({m.opponentElo})
                        </span>
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-[#847e72]">
                        <span className="text-[#d4af37]">
                          {m.timeControlLabel} {m.category}
                        </span>
                        <span>•</span>
                        <span>{m.reason}</span>
                        <span>•</span>
                        <span>{m.moveCount} hamle</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-3">
                    {m.eloDelta !== 0 && (
                      <span
                        className={`font-mono text-xs font-bold ${
                          m.eloDelta > 0 ? 'text-[#6cd69a]' : 'text-[#ef8d8d]'
                        }`}
                      >
                        {m.eloDelta > 0 ? `+${m.eloDelta}` : m.eloDelta}
                      </span>
                    )}
                    <span className="inline-flex items-center gap-1 rounded-md border border-[#2f2c26] bg-[#1e1d1a] px-2.5 py-1 text-[11px] font-semibold text-[#cfc8ba]">
                      {copiedId === m.id ? (
                        <>
                          <Check className="h-3 w-3 text-[#6cd69a]" />
                          <span className="text-[#6cd69a]">Kopyalandı</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3 w-3 text-[#d4af37]" />
                          <span>PGN</span>
                        </>
                      )}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>
    </main>
  );
};

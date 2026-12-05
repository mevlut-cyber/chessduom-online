import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Clock, Crown, Flame, Loader2, Trophy, Zap } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import { SERVER_URL } from '../services/socket';
import type { RatingCategory } from '../types/chess';
import type { LiveLeaderboardPlayer } from '../types/online';

const TABS: Array<{
  id: RatingCategory;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'bullet', label: 'Bullet', icon: Zap },
  { id: 'blitz', label: 'Blitz', icon: Flame },
  { id: 'rapid', label: 'Rapid', icon: Clock },
];

export const LeaderboardPage: React.FC = () => {
  const { user } = useAuth();
  const { socket } = useSocket();
  const [category, setCategory] = useState<RatingCategory>('blitz');
  const [players, setPlayers] = useState<LiveLeaderboardPlayer[]>([]);
  const [loading, setLoading] = useState<boolean>(true);

  const loadLeaderboard = useCallback(async (cat: RatingCategory) => {
    try {
      const resp = await fetch(`${SERVER_URL}/api/leaderboard?category=${cat}`);
      const data = (await resp.json()) as {
        ok?: boolean;
        players?: LiveLeaderboardPlayer[];
      };
      if (data.ok && Array.isArray(data.players)) {
        setPlayers(data.players);
      }
    } catch {
      // yoksay
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    setLoading(true);
    void loadLeaderboard(category);
  }, [category, loadLeaderboard]);

  // Çevrimiçi durumu veya Elo değiştiğinde tabloyu canlı tazele
  useEffect(() => {
    const refresh = () => void loadLeaderboard(category);
    socket.on('presence_changed', refresh);
    socket.on('user_updated', refresh);
    return () => {
      socket.off('presence_changed', refresh);
      socket.off('user_updated', refresh);
    };
  }, [socket, category, loadLeaderboard]);

  const myNameKey = user?.username.toLocaleLowerCase('tr-TR') ?? '';

  return (
    <main className="mx-auto w-full max-w-[820px] px-4 py-8 sm:px-6">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <Trophy className="h-5 w-5 text-[#d4af37]" />
          <div>
            <h1 className="text-lg font-bold text-[#f3eee3]">Canlı Liderlik Tablosu</h1>
            <p className="text-xs text-[#8f897d]">
              Sunucudaki gerçek Elo puanları (K = 32) • Profile gitmek için oyuncuya tıkla
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 rounded-lg border border-[#2a2824] bg-[#1e1d1a] p-1">
          {TABS.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setCategory(id)}
              className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                category === id
                  ? 'bg-[#d4af37] text-[#161512]'
                  : 'text-[#a8a296] hover:text-[#f2ede2]'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{label}</span>
            </button>
          ))}
        </div>
      </div>

      <section className="overflow-hidden rounded-xl border border-[#2a2824] bg-[#1e1d1a]">
        {loading && players.length === 0 ? (
          <div className="flex items-center justify-center gap-2 py-14 text-xs text-[#8f897d]">
            <Loader2 className="h-4 w-4 animate-spin text-[#d4af37]" />
            <span>Sıralama yükleniyor...</span>
          </div>
        ) : players.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2.5 px-6 py-16 text-center">
            <Trophy className="h-8 w-8 text-[#d4af37]/45" />
            <p className="text-sm font-semibold text-[#e6e1d6]">
              Henüz sıralamaya giren oyuncu yok
            </p>
            <p className="max-w-sm text-xs text-[#8f897d]">
              Hesabını oluşturup e-posta doğrulamasını tamamladığında canlı Elo sıralamasında yerini
              alabilirsin.
            </p>
            {!user && (
              <Link
                to="/register"
                className="mt-2 rounded-lg bg-[#d4af37] px-4 py-2 text-xs font-bold text-[#161512] hover:bg-[#e5c455]"
              >
                İlk Üye Ol
              </Link>
            )}
          </div>
        ) : (
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#292722] bg-[#191815] text-[11px] tracking-wider text-[#8c867a] uppercase">
              <tr>
                <th className="w-14 px-4 py-3 text-center">#</th>
                <th className="px-4 py-3">Oyuncu</th>
                <th className="hidden px-4 py-3 text-right sm:table-cell">G / B / M</th>
                <th className="px-4 py-3 text-right">Maç</th>
                <th className="px-4 py-3 text-right">Elo</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#262420]">
              {players.map((p, idx) => {
                const rank = idx + 1;
                const isSelf =
                  myNameKey !== '' && p.username.toLocaleLowerCase('tr-TR') === myNameKey;

                return (
                  <tr
                    key={p.id}
                    className={
                      isSelf
                        ? 'bg-[#d4af37]/12 text-[#f6efdf]'
                        : 'transition-colors hover:bg-[#24221e]'
                    }
                  >
                    <td className="px-4 py-3 text-center font-mono font-bold">
                      {rank === 1 ? (
                        <Crown className="mx-auto h-4 w-4 text-[#d4af37]" />
                      ) : (
                        <span className={rank <= 3 ? 'text-[#d4af37]' : 'text-[#847e72]'}>
                          {rank}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <Link
                        to={`/player/${encodeURIComponent(p.username)}`}
                        className="group inline-flex items-center gap-2"
                      >
                        <span
                          className={`h-2 w-2 shrink-0 rounded-full ${
                            p.online
                              ? 'bg-[#4caf78] shadow-[0_0_6px_rgba(76,175,120,0.8)]'
                              : 'bg-[#5c574e]'
                          }`}
                          title={p.online ? 'Çevrimiçi' : 'Çevrimdışı'}
                        />
                        {p.title && (
                          <span className="rounded bg-[#d4af37]/18 px-1.5 py-0.5 text-[10px] font-extrabold text-[#d4af37]">
                            {p.title}
                          </span>
                        )}
                        <span className="font-semibold text-[#f1ece0] transition-colors group-hover:text-[#d4af37]">
                          {p.username}
                        </span>
                        {isSelf && (
                          <span className="rounded border border-[#d4af37]/45 px-1.5 py-0.5 text-[10px] font-semibold text-[#e5c458]">
                            Sen
                          </span>
                        )}
                      </Link>
                    </td>
                    <td className="hidden px-4 py-3 text-right font-mono text-[11px] text-[#969084] sm:table-cell">
                      <span className="text-[#5cc489]">{p.stats.wins}</span>
                      {' / '}
                      <span>{p.stats.draws}</span>
                      {' / '}
                      <span className="text-[#e07272]">{p.stats.losses}</span>
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-[#969084]">
                      {p.gamesPlayed}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-sm font-bold text-[#d4af37]">
                      {p.rating}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>
    </main>
  );
};

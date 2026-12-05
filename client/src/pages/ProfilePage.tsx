import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  Flame,
  LogIn,
  Swords,
  UserPlus,
  Zap,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import type { MatchHistoryEntry } from '../types/chess';

function formatDateTr(iso: string): string {
  try {
    return new Intl.DateTimeFormat('tr-TR', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export const ProfilePage: React.FC = () => {
  const { user, isAuthenticated, guestMatches } = useAuth();
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const handleCopyPgn = (entry: MatchHistoryEntry) => {
    void navigator.clipboard?.writeText(entry.pgn).catch(() => {});
    setCopiedId(entry.id);
    window.setTimeout(() => setCopiedId((prev) => (prev === entry.id ? null : prev)), 1600);
  };

  if (!isAuthenticated || !user) {
    return (
      <main className="mx-auto flex min-h-[calc(100vh-3.5rem)] w-full max-w-[720px] flex-col items-center justify-center px-4 py-10">
        <section className="w-full rounded-xl border border-[#2a2824] bg-[#1e1d1a] p-7 text-center shadow-lg">
          <h1 className="text-xl font-bold text-[#f3eee3]">Oyuncu Profili</h1>
          <p className="mx-auto mt-2 max-w-md text-xs leading-relaxed text-[#9a9488]">
            Bullet, Blitz ve Rapid Elo puanlarını takip etmek ve biten maçlarının PGN arşivini
            kalıcı olarak profilinde saklamak için giriş yap veya ücretsiz hesap oluştur.
          </p>
          <div className="mt-5 flex items-center justify-center gap-3">
            <Link
              to="/login"
              className="flex items-center gap-1.5 rounded-lg border border-[#34312a] bg-[#161512] px-4 py-2 text-xs font-semibold text-[#e6dfd2] hover:border-[#d4af37]/50"
            >
              <LogIn className="h-3.5 w-3.5 text-[#d4af37]" />
              <span>Giriş Yap</span>
            </Link>
            <Link
              to="/register"
              className="flex items-center gap-1.5 rounded-lg bg-[#d4af37] px-4 py-2 text-xs font-bold text-[#161512] hover:bg-[#e5c455]"
            >
              <UserPlus className="h-3.5 w-3.5" />
              <span>Üye Ol</span>
            </Link>
          </div>
        </section>

        {guestMatches.length > 0 && (
          <section className="mt-6 w-full rounded-xl border border-[#2a2824] bg-[#1e1d1a] p-5">
            <h2 className="mb-3 text-xs font-bold tracking-wider text-[#b6b0a3] uppercase">
              Misafir Olarak Oynanan Son Maçlar ({guestMatches.length})
            </h2>
            <div className="space-y-2">
              {guestMatches.slice(0, 5).map((m) => (
                <div
                  key={m.id}
                  className="flex items-center justify-between rounded-lg border border-[#292722] bg-[#161512] px-3 py-2 text-xs"
                >
                  <span className="text-[#dcd5c7]">
                    {m.opponentName} • <span className="text-[#918b7f]">{m.timeControlLabel}</span>
                  </span>
                  <span className="font-semibold text-[#d4af37]">{m.reason}</span>
                </div>
              ))}
            </div>
          </section>
        )}
      </main>
    );
  }

  const wins = user.matches.filter((m) => m.outcome === 'win').length;
  const draws = user.matches.filter((m) => m.outcome === 'draw').length;
  const losses = user.matches.filter((m) => m.outcome === 'loss').length;

  const ratingCards = [
    {
      key: 'bullet',
      label: 'Bullet',
      sub: '1+0, 2+1',
      rating: user.ratings.bullet,
      icon: Zap,
    },
    {
      key: 'blitz',
      label: 'Blitz',
      sub: '3+0, 3+2, 5+0',
      rating: user.ratings.blitz,
      icon: Flame,
    },
    {
      key: 'rapid',
      label: 'Rapid',
      sub: '10+0, 15+10',
      rating: user.ratings.rapid,
      icon: Clock,
    },
  ] as const;

  return (
    <main className="mx-auto w-full max-w-[920px] px-4 py-8 sm:px-6">
      {/* Üst Oyuncu Özeti */}
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#2a2824] bg-[#1e1d1a] p-5">
        <div className="flex items-center gap-4">
          <div className="flex h-14 w-14 items-center justify-center rounded-xl border border-[#d4af37]/50 bg-[#d4af37]/12 text-2xl font-extrabold text-[#d4af37] uppercase">
            {user.username.charAt(0)}
          </div>
          <div>
            <h1 className="text-xl font-bold text-[#f5f0e5]">{user.username}</h1>
            <p className="text-xs text-[#918b7f]">
              {user.email} • Katılım: {formatDateTr(user.createdAt)}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-4 text-center">
          <div>
            <div className="font-mono text-lg font-bold text-[#f1ece0]">{user.matches.length}</div>
            <div className="text-[11px] text-[#8f897d]">Maç</div>
          </div>
          <div className="h-7 w-px bg-[#2c2a24]" />
          <div>
            <div className="font-mono text-lg font-bold text-[#5cc489]">{wins}</div>
            <div className="text-[11px] text-[#8f897d]">Galibiyet</div>
          </div>
          <div>
            <div className="font-mono text-lg font-bold text-[#cfc8ba]">{draws}</div>
            <div className="text-[11px] text-[#8f897d]">Berabere</div>
          </div>
          <div>
            <div className="font-mono text-lg font-bold text-[#e07272]">{losses}</div>
            <div className="text-[11px] text-[#8f897d]">Mağlubiyet</div>
          </div>
        </div>
      </section>

      {/* Bullet / Blitz / Rapid Elo Kartları */}
      <section
        aria-label="Elo Puanları"
        className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3"
      >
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

      {/* Son Maçlar ve PGN Geçmişi */}
      <section className="mt-6 rounded-xl border border-[#2a2824] bg-[#1e1d1a] p-5">
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Swords className="h-4 w-4 text-[#d4af37]" />
            <h2 className="text-sm font-bold text-[#f3eee3]">Son Maçlar ve PGN Geçmişi</h2>
          </div>
          <Link
            to="/"
            className="rounded-md border border-[#d4af37]/50 px-3 py-1 text-xs font-semibold text-[#e6c65d] transition-colors hover:bg-[#d4af37] hover:text-[#161512]"
          >
            Yeni Maç Oyna
          </Link>
        </div>

        {user.matches.length === 0 ? (
          <div className="rounded-lg border border-dashed border-[#302d27] bg-[#161512]/60 py-10 text-center">
            <p className="text-sm font-medium text-[#b5afa2]">Henüz tamamlanmış bir maçın yok</p>
            <p className="mt-1 text-xs text-[#7c766b]">
              Lobiden bir tempo veya yapay zeka seçerek ilk maçını oynadığında PGN kaydı burada
              görünecek.
            </p>
          </div>
        ) : (
          <div className="space-y-2">
            {user.matches.map((match) => {
              const isExpanded = expandedId === match.id;
              const outcomeBadge =
                match.outcome === 'win'
                  ? { text: 'Kazandı', cls: 'border-[#386b4d] bg-[#1c3325] text-[#6cd69a]' }
                  : match.outcome === 'loss'
                    ? { text: 'Kaybetti', cls: 'border-[#6d3434] bg-[#361c1c] text-[#ef8d8d]' }
                    : { text: 'Berabere', cls: 'border-[#4b473e] bg-[#292722] text-[#d4cebf]' };

              return (
                <div
                  key={match.id}
                  className="overflow-hidden rounded-lg border border-[#2b2924] bg-[#161512]"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className={`rounded-md border px-2 py-0.5 text-[11px] font-bold ${outcomeBadge.cls}`}
                      >
                        {outcomeBadge.text}
                      </span>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 text-xs font-semibold text-[#f0eae0]">
                          <span className="truncate">
                            {match.playerColor === 'w' ? '♔' : '♚'} {match.opponentName}
                          </span>
                          <span className="font-mono text-[11px] text-[#8f897d]">
                            ({match.opponentElo})
                          </span>
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-[#847e72]">
                          <span className="text-[#d4af37]">
                            {match.timeControlLabel} {match.category}
                          </span>
                          <span>•</span>
                          <span>{match.reason}</span>
                          <span>•</span>
                          <span>{match.moveCount} hamle</span>
                          <span>•</span>
                          <span>{formatDateTr(match.playedAt)}</span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      {match.eloDelta !== 0 && (
                        <span
                          className={`font-mono text-xs font-bold ${
                            match.eloDelta > 0 ? 'text-[#6cd69a]' : 'text-[#ef8d8d]'
                          }`}
                        >
                          {match.eloDelta > 0 ? `+${match.eloDelta}` : match.eloDelta}
                        </span>
                      )}

                      <button
                        type="button"
                        onClick={() => handleCopyPgn(match)}
                        className="flex items-center gap-1 rounded-md border border-[#2f2c26] bg-[#1e1d1a] px-2.5 py-1 text-[11px] font-medium text-[#cbc4b6] hover:border-[#d4af37]/50 hover:text-[#f5f0e5]"
                      >
                        {copiedId === match.id ? (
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
                      </button>

                      <button
                        type="button"
                        onClick={() => setExpandedId(isExpanded ? null : match.id)}
                        aria-label="PGN göster"
                        className="flex h-7 w-7 items-center justify-center rounded-md border border-[#2f2c26] bg-[#1e1d1a] text-[#a59f93] hover:text-[#f2ede2]"
                      >
                        {isExpanded ? (
                          <ChevronUp className="h-3.5 w-3.5" />
                        ) : (
                          <ChevronDown className="h-3.5 w-3.5" />
                        )}
                      </button>
                    </div>
                  </div>

                  {isExpanded && (
                    <div className="border-t border-[#25231e] bg-[#12110f] px-3.5 py-3">
                      <pre className="whitespace-pre-wrap break-words font-mono text-[11px] leading-relaxed text-[#cfc9bc]">
                        {match.pgn || '(Hamle kaydı bulunmuyor)'}
                      </pre>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </main>
  );
};

import React, { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import {
  Check,
  ChevronDown,
  Grid2x2,
  LogOut,
  Menu,
  MessageSquare,
  Search,
  Settings,
  Shield,
  User as UserIcon,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useDm } from '../context/DmContext';
import { useSocket } from '../context/SocketContext';
import { BOARD_THEME_OPTIONS, usePreferences } from '../context/PreferencesContext';
import type { PlayerSearchItem } from '../types/online';

export const Navbar: React.FC = () => {
  const { user, isAuthenticated, isAdmin, logout } = useAuth();
  const { isOpen: isDmOpen, toggleDrawer: toggleDm, totalUnread } = useDm();
  const { searchPlayers } = useSocket();
  const {
    boardTheme,
    setBoardTheme,
    soundEnabled,
    toggleSound,
    showCoordinates,
    toggleCoordinates,
  } = usePreferences();
  const navigate = useNavigate();

  const [menuOpen, setMenuOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<PlayerSearchItem[]>([]);
  const [isSearching, setIsSearching] = useState(false);

  const dropdownRef = useRef<HTMLDivElement | null>(null);
  const searchRef = useRef<HTMLDivElement | null>(null);
  const settingsRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  // Açılır menülerin dış tıklama ve Escape yönetimi
  useEffect(() => {
    if (!menuOpen && !searchOpen && !settingsOpen) return;
    if (searchOpen) searchInputRef.current?.focus();

    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (menuOpen && dropdownRef.current && !dropdownRef.current.contains(target)) {
        setMenuOpen(false);
      }
      if (searchOpen && searchRef.current && !searchRef.current.contains(target)) {
        setSearchOpen(false);
      }
      if (settingsOpen && settingsRef.current && !settingsRef.current.contains(target)) {
        setSettingsOpen(false);
      }
    };

    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMenuOpen(false);
        setSearchOpen(false);
        setSettingsOpen(false);
      }
    };

    window.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleKey);
    return () => {
      window.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleKey);
    };
  }, [menuOpen, searchOpen, settingsOpen]);

  useEffect(() => {
    if (!searchOpen) return;
    let cancelled = false;
    setIsSearching(true);
    const timer = window.setTimeout(() => {
      void searchPlayers(searchQuery).then((items) => {
        if (!cancelled) {
          setSearchResults(items);
          setIsSearching(false);
        }
      });
    }, 120);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [searchOpen, searchQuery, searchPlayers]);

  const handleLogout = () => {
    setMenuOpen(false);
    logout();
    navigate('/');
  };

  const handlePickPlayer = (username: string) => {
    setSearchOpen(false);
    setSearchQuery('');
    navigate(`/player/${encodeURIComponent(username)}`);
  };

  const navLinkClass = ({ isActive }: { isActive: boolean }) =>
    `text-[13px] font-medium transition-colors px-2 py-1 rounded-md whitespace-nowrap ${
      isActive ? 'text-[#d4af37]' : 'text-[#b6b0a3] hover:text-[#f2ede2]'
    }`;

  return (
    <header className="sticky top-0 z-40 h-14 border-b border-[#25231f] bg-[#161512]/95 backdrop-blur-md">
      <div className="mx-auto flex h-full max-w-[1380px] items-center justify-between gap-3 px-4 sm:px-6">
        {/* Sol: Altın At & Kale Amblemi + Sade Lichess Menüsü */}
        <div className="flex items-center gap-4 lg:gap-5">
          <Link
            to="/"
            className="group flex shrink-0 items-center gap-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#d4af37]"
          >
            <img
              src="/logo-icon.jpg"
              alt="ChessDuoM Amblemi"
              className="h-9 w-9 object-contain mix-blend-lighten select-none transition-transform duration-200 group-hover:scale-105"
              draggable={false}
            />
            <span className="text-[17px] font-semibold tracking-tight">
              <span className="text-[#f3eee3]">chessduom</span>
              <span className="font-normal text-[#d4af37]">.org</span>
            </span>
          </Link>

          <nav aria-label="Ana Menü" className="hidden items-center gap-0.5 lg:flex xl:gap-1">
            <NavLink to="/" end className={navLinkClass}>
              Oyna
            </NavLink>
            <NavLink to="/tournaments" className={navLinkClass}>
              Turnuvalar
            </NavLink>
            <NavLink to="/tv" className={navLinkClass}>
              TV
            </NavLink>
            <NavLink to="/teams" className={navLinkClass}>
              Topluluklar
            </NavLink>
            <NavLink to="/puzzles" className={navLinkClass}>
              Bulmacalar
            </NavLink>
            <NavLink to="/openings" className={navLinkClass}>
              Açılışlar
            </NavLink>
            <NavLink to="/analysis" className={navLinkClass}>
              Analiz
            </NavLink>
            <NavLink to="/leaderboard" className={navLinkClass}>
              Liderlik Tablosu
            </NavLink>
          </nav>
        </div>

        {/* Sağ: Mobil Menü + Oyuncu Ara + Ayarlar + Mesajlar (DM) + Profil / Giriş */}
        <div className="flex items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={() => setMobileNavOpen((o) => !o)}
            aria-label="Menüyü Aç"
            aria-expanded={mobileNavOpen}
            className="flex h-8 w-8 items-center justify-center rounded-md border border-transparent text-[#a8a296] hover:border-[#2e2c26] hover:bg-[#1f1e1a] hover:text-[#d4af37] lg:hidden"
          >
            {mobileNavOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>
          {/* Sadece Admin (Mevlut / Özge) için Yönetici Paneli Kısayolu */}
          {isAdmin && (
            <NavLink
              to="/admin"
              title="Yönetici Paneli"
              className={({ isActive }) =>
                `inline-flex h-8 items-center gap-1 rounded-md border px-2 text-xs font-bold transition-colors ${
                  isActive
                    ? 'border-[#d4af37] bg-[#d4af37] text-[#161512]'
                    : 'border-[#d4af37]/50 bg-[#d4af37]/12 text-[#e8c65e] hover:border-[#d4af37] hover:bg-[#d4af37]/20'
                }`
              }
            >
              <Shield className="h-3.5 w-3.5" />
              <span className="hidden xl:inline">Yönetici</span>
            </NavLink>
          )}

          {/* Oyuncu Ara */}
          <div className="relative" ref={searchRef}>
            <button
              type="button"
              onClick={() => {
                setSettingsOpen(false);
                setMenuOpen(false);
                setSearchOpen((o) => !o);
              }}
              aria-label="Oyuncu Ara"
              aria-expanded={searchOpen}
              title="Oyuncu Ara"
              className={`flex h-8 w-8 items-center justify-center rounded-md border transition-colors ${
                searchOpen
                  ? 'border-[#d4af37]/70 bg-[#d4af37]/15 text-[#d4af37]'
                  : 'border-transparent text-[#a8a296] hover:border-[#2e2c26] hover:bg-[#1f1e1a] hover:text-[#d4af37]'
              }`}
            >
              <Search className="h-4 w-4" />
            </button>

            {searchOpen && (
              <div className="absolute right-0 mt-2 w-[min(88vw,300px)] overflow-hidden rounded-xl border border-[#2f2d27] bg-[#1e1d1a] shadow-[0_18px_46px_rgba(0,0,0,0.78)]">
                <div className="flex items-center gap-2 border-b border-[#292722] bg-[#171613] px-3 py-2">
                  <Search className="h-3.5 w-3.5 shrink-0 text-[#d4af37]" />
                  <input
                    ref={searchInputRef}
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Oyuncu ara..."
                    aria-label="Oyuncu kullanıcı adı ara"
                    className="min-w-0 flex-1 bg-transparent text-xs text-[#f3eee3] placeholder-[#7c766b] outline-none"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      aria-label="Aramayı temizle"
                      className="text-[#847e72] hover:text-[#f2ede2]"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                <div className="max-h-[290px] overflow-y-auto py-1 custom-scrollbar">
                  {isSearching && searchResults.length === 0 ? (
                    <div className="px-3 py-5 text-center text-[11px] text-[#7c766b]">
                      Aranıyor...
                    </div>
                  ) : searchResults.length === 0 ? (
                    <div className="px-3 py-5 text-center text-[11px] text-[#7c766b]">
                      Oyuncu bulunamadı
                    </div>
                  ) : (
                    searchResults.map((p) => (
                      <button
                        key={p.username}
                        type="button"
                        onClick={() => handlePickPlayer(p.username)}
                        className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left transition-colors hover:bg-[#272520]"
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <span
                            className={`h-2 w-2 shrink-0 rounded-full ${
                              p.online
                                ? 'bg-[#4caf78] shadow-[0_0_6px_rgba(76,175,120,0.8)]'
                                : 'bg-[#635e55]'
                            }`}
                          />
                          {p.title && (
                            <span className="rounded bg-[#d4af37]/18 px-1 py-0.5 text-[9px] font-extrabold text-[#d4af37]">
                              {p.title}
                            </span>
                          )}
                          <span className="truncate text-xs font-semibold text-[#f1ece0]">
                            {p.username}
                          </span>
                        </div>
                        <span className="shrink-0 font-mono text-[11px] font-bold text-[#d4af37]">
                          {p.ratings.blitz}
                        </span>
                      </button>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Minimalist Tahta & Ses Özelleştirme Ayarları (Lichess Dişlisi) */}
          <div className="relative" ref={settingsRef}>
            <button
              type="button"
              onClick={() => {
                setSearchOpen(false);
                setMenuOpen(false);
                setSettingsOpen((o) => !o);
              }}
              aria-label="Tahta ve Ses Ayarları"
              aria-expanded={settingsOpen}
              title="Tahta ve Ses Ayarları"
              className={`flex h-8 w-8 items-center justify-center rounded-md border transition-colors ${
                settingsOpen
                  ? 'border-[#d4af37]/70 bg-[#d4af37]/15 text-[#d4af37]'
                  : 'border-transparent text-[#a8a296] hover:border-[#2e2c26] hover:bg-[#1f1e1a] hover:text-[#d4af37]'
              }`}
            >
              <Settings className="h-4 w-4" />
            </button>

            {settingsOpen && (
              <div
                role="dialog"
                aria-label="Görünüm ve Ses Ayarları"
                className="absolute right-0 mt-2 w-[275px] overflow-hidden rounded-xl border border-[#2f2d27] bg-[#1e1d1a] p-3.5 shadow-[0_18px_46px_rgba(0,0,0,0.82)]"
              >
                <div className="mb-2.5 flex items-center justify-between border-b border-[#292722] pb-2">
                  <span className="text-[11px] font-bold tracking-wider text-[#d4af37] uppercase">
                    Tahta & Ses Ayarları
                  </span>
                  <button
                    type="button"
                    onClick={() => setSettingsOpen(false)}
                    aria-label="Ayarları kapat"
                    className="text-[#847e72] hover:text-[#f2ede2]"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>

                {/* Tahta Teması */}
                <div className="space-y-1.5">
                  <span className="text-[10px] font-semibold tracking-wider text-[#9c968a] uppercase">
                    Tahta Teması
                  </span>
                  <div className="space-y-1">
                    {BOARD_THEME_OPTIONS.map((t) => {
                      const active = boardTheme === t.id;
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => setBoardTheme(t.id)}
                          className={`flex w-full items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-left text-xs transition-all ${
                            active
                              ? 'border-[#d4af37] bg-[#d4af37]/14 text-[#f6f1e4]'
                              : 'border-[#2a2824] bg-[#161512] text-[#bfb9ac] hover:border-[#423e36]'
                          }`}
                        >
                          <div className="flex items-center gap-2.5">
                            <span className="grid h-5 w-5 shrink-0 grid-cols-2 overflow-hidden rounded-xs border border-black/45">
                              <span style={{ backgroundColor: t.lightHex }} />
                              <span style={{ backgroundColor: t.darkHex }} />
                              <span style={{ backgroundColor: t.darkHex }} />
                              <span style={{ backgroundColor: t.lightHex }} />
                            </span>
                            <span className="font-medium">{t.name}</span>
                          </div>
                          {active && <Check className="h-3.5 w-3.5 text-[#d4af37]" />}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Ses Efektleri & Koordinatlar */}
                <div className="mt-3 space-y-2 border-t border-[#292722] pt-3">
                  <button
                    type="button"
                    onClick={toggleSound}
                    className="flex w-full items-center justify-between rounded-lg border border-[#2a2824] bg-[#161512] px-2.5 py-2 text-xs text-[#dfd8cb] hover:border-[#3e3a32]"
                  >
                    <span className="flex items-center gap-2">
                      {soundEnabled ? (
                        <Volume2 className="h-3.5 w-3.5 text-[#d4af37]" />
                      ) : (
                        <VolumeX className="h-3.5 w-3.5 text-[#b56666]" />
                      )}
                      <span>Ses Efektleri</span>
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        soundEnabled
                          ? 'bg-[#1c3325] text-[#6cd69a]'
                          : 'bg-[#331c1c] text-[#e08686]'
                      }`}
                    >
                      {soundEnabled ? 'Açık' : 'Kapalı'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={toggleCoordinates}
                    className="flex w-full items-center justify-between rounded-lg border border-[#2a2824] bg-[#161512] px-2.5 py-2 text-xs text-[#dfd8cb] hover:border-[#3e3a32]"
                  >
                    <span className="flex items-center gap-2">
                      <Grid2x2 className="h-3.5 w-3.5 text-[#d4af37]" />
                      <span>Tahta Koordinatları</span>
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        showCoordinates
                          ? 'bg-[#1c3325] text-[#6cd69a]'
                          : 'bg-[#2a2824] text-[#8f897d]'
                      }`}
                    >
                      {showCoordinates ? 'Açık' : 'Gizli'}
                    </span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Mesajlar (DM) */}
          <button
            type="button"
            onClick={toggleDm}
            aria-label="Mesajlar (DM)"
            aria-expanded={isDmOpen}
            title="Mesajlar (DM)"
            className={`relative flex h-8 w-8 items-center justify-center rounded-md border transition-colors ${
              isDmOpen
                ? 'border-[#d4af37]/70 bg-[#d4af37]/15 text-[#d4af37]'
                : 'border-transparent text-[#a8a296] hover:border-[#2e2c26] hover:bg-[#1f1e1a] hover:text-[#d4af37]'
            }`}
          >
            <MessageSquare className="h-4 w-4" />
            {totalUnread > 0 && (
              <span className="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#d4af37] px-1 text-[10px] font-extrabold leading-none text-[#161512] shadow-[0_0_8px_rgba(212,175,55,0.5)]">
                {totalUnread > 9 ? '9+' : totalUnread}
              </span>
            )}
          </button>

          {/* Giriş / Üye Ol veya Profil Menüsü */}
          {!isAuthenticated || !user ? (
            <div className="flex items-center gap-2">
              <Link
                to="/login"
                className="rounded-md px-3 py-1.5 text-xs font-medium text-[#cfc9bc] transition-colors hover:bg-[#1f1e1b] hover:text-[#f5f0e5]"
              >
                Giriş Yap
              </Link>
              <Link
                to="/register"
                className="rounded-md border border-[#d4af37]/75 bg-[#d4af37]/10 px-3.5 py-1.5 text-xs font-semibold text-[#e7c860] transition-all hover:bg-[#d4af37] hover:text-[#161512]"
              >
                Üye Ol
              </Link>
            </div>
          ) : (
            <div className="relative" ref={dropdownRef}>
              <button
                type="button"
                onClick={() => {
                  setSearchOpen(false);
                  setSettingsOpen(false);
                  setMenuOpen((o) => !o);
                }}
                aria-expanded={menuOpen}
                aria-haspopup="menu"
                className="flex items-center gap-2 rounded-md border border-[#2c2a24] bg-[#1e1d1a] px-2.5 py-1.5 text-xs transition-colors hover:border-[#d4af37]/50"
              >
                <span className="flex h-5 w-5 items-center justify-center rounded bg-[#d4af37]/18 text-[11px] font-bold text-[#d4af37] uppercase">
                  {user.username.charAt(0)}
                </span>
                <span className="max-w-[100px] truncate font-semibold text-[#f1ece0]">
                  {user.username}
                </span>
                <span className="rounded bg-[#161512] px-1.5 py-0.5 font-mono text-[11px] font-bold text-[#d4af37]">
                  {user.ratings.blitz}
                </span>
                <ChevronDown
                  className={`h-3.5 w-3.5 text-[#8f897d] transition-transform ${
                    menuOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {menuOpen && (
                <div
                  role="menu"
                  className="absolute right-0 mt-1.5 w-48 overflow-hidden rounded-lg border border-[#2e2c26] bg-[#1e1d1a] py-1 shadow-[0_14px_38px_rgba(0,0,0,0.65)]"
                >
                  <div className="border-b border-[#292722] px-3 py-2">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-xs font-semibold text-[#f2ede2]">
                        {user.username}
                      </span>
                      {user.role === 'admin' && (
                        <span className="shrink-0 rounded bg-[#d4af37]/20 px-1.5 py-0.5 text-[9px] font-extrabold tracking-wide text-[#e8c65e] uppercase">
                          Yönetici
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 flex items-center gap-2 font-mono text-[10px] text-[#9b9589]">
                      <span>B:{user.ratings.bullet}</span>
                      <span>•</span>
                      <span className="text-[#d4af37]">Z:{user.ratings.blitz}</span>
                      <span>•</span>
                      <span>R:{user.ratings.rapid}</span>
                    </div>
                  </div>

                  <Link
                    to="/profile"
                    role="menuitem"
                    onClick={() => setMenuOpen(false)}
                    className="flex items-center gap-2 px-3 py-2 text-xs text-[#d6d0c4] transition-colors hover:bg-[#272521] hover:text-[#f5f0e5]"
                  >
                    <UserIcon className="h-3.5 w-3.5 text-[#d4af37]" />
                    <span>Profilim</span>
                  </Link>

                  {isAdmin && (
                    <Link
                      to="/admin"
                      role="menuitem"
                      onClick={() => setMenuOpen(false)}
                      className="flex items-center gap-2 px-3 py-2 text-xs font-semibold text-[#e8c65e] transition-colors hover:bg-[#2a2518] hover:text-[#f6e4a3]"
                    >
                      <Shield className="h-3.5 w-3.5 text-[#d4af37]" />
                      <span>Yönetici Paneli</span>
                    </Link>
                  )}

                  <button
                    type="button"
                    role="menuitem"
                    onClick={handleLogout}
                    className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs text-[#df8686] transition-colors hover:bg-[#2c2020] hover:text-[#f2a4a4]"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    <span>Çıkış Yap</span>
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Mobil / Tablet Gezinme Çekmecesi (< lg) */}
      {mobileNavOpen && (
        <nav
          aria-label="Mobil Menü"
          className="border-t border-[#25231f] bg-[#161512] px-4 py-2.5 lg:hidden"
        >
          <div className="grid grid-cols-2 gap-1 sm:grid-cols-4">
            {[
              { to: '/', label: 'Oyna', end: true },
              { to: '/tournaments', label: 'Turnuvalar' },
              { to: '/tv', label: 'TV' },
              { to: '/teams', label: 'Topluluklar' },
              { to: '/puzzles', label: 'Bulmacalar' },
              { to: '/openings', label: 'Açılışlar' },
              { to: '/analysis', label: 'Analiz' },
              { to: '/leaderboard', label: 'Liderlik Tablosu' },
            ].map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                onClick={() => setMobileNavOpen(false)}
                className={navLinkClass}
              >
                {item.label}
              </NavLink>
            ))}
          </div>
        </nav>
      )}
    </header>
  );
};

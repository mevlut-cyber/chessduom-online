import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { CheckCircle2, ExternalLink, Loader2, MailCheck, UserPlus } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

interface PendingVerificationState {
  email: string;
  username: string;
  message: string;
  devMode?: boolean;
  devVerificationUrl?: string;
}

function toLocalVerifyRoute(url?: string): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    return `${parsed.pathname}${parsed.search}`;
  } catch {
    return url.startsWith('/') ? url : null;
  }
}

export const RegisterPage: React.FC = () => {
  const { register } = useAuth();
  const navigate = useNavigate();

  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendingVerification, setPendingVerification] =
    useState<PendingVerificationState | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (password !== confirmPassword) {
      setError('Şifreler birbiriyle eşleşmiyor.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await register({ username, email, password });
      if (!res.ok) {
        setError(res.error ?? 'Kayıt işlemi tamamlanamadı.');
        return;
      }
      if (res.requiresVerification) {
        setPendingVerification({
          email: res.email ?? email.trim(),
          username: res.username ?? username.trim(),
          message:
            res.message ??
            'Doğrulama bağlantısı e-posta adresinize gönderildi. Lütfen gelen kutunuzu kontrol edin.',
          devMode: res.devMode,
          devVerificationUrl: res.devVerificationUrl,
        });
        return;
      }
      navigate('/profile');
    } finally {
      setSubmitting(false);
    }
  };

  if (pendingVerification) {
    const localRoute = toLocalVerifyRoute(pendingVerification.devVerificationUrl);

    return (
      <main className="mx-auto flex min-h-[calc(100vh-3.5rem)] w-full max-w-[460px] flex-col items-center justify-center px-4 py-10">
        <section className="w-full rounded-xl border border-[#d4af37]/40 bg-[#1e1d1a] p-6 text-center shadow-[0_18px_50px_rgba(0,0,0,0.6)]">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl border border-[#d4af37]/45 bg-[#d4af37]/12 text-[#d4af37]">
            <MailCheck className="h-6 w-6" />
          </div>

          <h1 className="text-lg font-bold text-[#f3eee3]">E-posta Doğrulaması Bekleniyor</h1>
          <p className="mt-2 text-xs leading-relaxed text-[#bfb9ac]">
            <strong className="text-[#f3eee3]">{pendingVerification.email}</strong> adresine
            aktivasyon bağlantısı gönderildi. Hesabını aktifleştirmek için bağlantıya tıkla.
          </p>

          {pendingVerification.devVerificationUrl && (
            <div className="mt-5 rounded-xl border border-[#d4af37]/45 bg-[#252116] p-4 text-left">
              <div className="flex items-center gap-1.5 text-[11px] font-bold tracking-wider text-[#e8c65e] uppercase">
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>Yerel Geliştirici Modu — Test Aktivasyon Linki</span>
              </div>
              <p className="mt-1 text-[11px] leading-relaxed text-[#c6c0b3]">
                SMTP ayarları yapılmadığı için doğrulama bağlantısı anında test etmen amacıyla
                aşağıda ve sunucu terminalinde paylaşıldı:
              </p>
              {localRoute ? (
                <Link
                  to={localRoute}
                  className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#d4af37] px-4 py-2.5 text-xs font-bold text-[#161512] transition-colors hover:bg-[#e5c455]"
                >
                  <span>Hesabımı Şimdi Aktifleştir</span>
                  <ExternalLink className="h-3.5 w-3.5" />
                </Link>
              ) : (
                <a
                  href={pendingVerification.devVerificationUrl}
                  className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#d4af37] px-4 py-2.5 text-xs font-bold text-[#161512] transition-colors hover:bg-[#e5c455]"
                >
                  <span>Hesabımı Şimdi Aktifleştir</span>
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              )}
              <p className="mt-2 break-all font-mono text-[10px] text-[#a79f8e]">
                {pendingVerification.devVerificationUrl}
              </p>
            </div>
          )}

          <div className="mt-5 flex items-center justify-center gap-3 border-t border-[#292722] pt-4 text-xs">
            <Link to="/login" className="font-semibold text-[#d4af37] hover:underline">
              Giriş Sayfasına Git
            </Link>
            <span className="text-[#4c4840]">•</span>
            <Link to="/" className="text-[#9c968a] hover:text-[#f2ede2]">
              Ana Sayfa
            </Link>
          </div>
        </section>
      </main>
    );
  }

  return (
    <main className="mx-auto flex min-h-[calc(100vh-3.5rem)] w-full max-w-[440px] flex-col items-center justify-center px-4 py-10">
      <section className="w-full rounded-xl border border-[#2a2824] bg-[#1e1d1a] p-6 shadow-[0_18px_50px_rgba(0,0,0,0.55)]">
        <div className="mb-6 flex flex-col items-center text-center">
          <div className="mb-3 flex h-14 w-14 items-center justify-center">
            <img
              src="/logo-icon.jpg"
              alt="ChessDuoM"
              className="h-full w-full object-contain mix-blend-lighten"
            />
          </div>
          <h1 className="text-lg font-bold text-[#f3eee3]">ChessDuoM Hesabı Oluştur</h1>
          <p className="mt-1 text-xs text-[#918b7f]">
            Bullet, Blitz ve Rapid 1500 Elo ile arenaya hemen katıl
          </p>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5">
          {error && (
            <div
              role="alert"
              className="rounded-lg border border-[#b94444]/60 bg-[#361b1b] px-3 py-2 text-xs text-[#f2a6a6]"
            >
              {error}
            </div>
          )}

          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-[#bfb9ac]">Kullanıcı Adı</span>
            <input
              type="text"
              required
              minLength={3}
              maxLength={20}
              autoComplete="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="ornek_oyuncu"
              className="w-full rounded-lg border border-[#312e28] bg-[#161512] px-3 py-2.5 text-sm text-[#f3eee3] placeholder-[#615c53] outline-none transition-colors focus:border-[#d4af37]"
            />
          </label>

          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-[#bfb9ac]">E-posta Adresi</span>
            <input
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="oyuncu@chessduom.org"
              className="w-full rounded-lg border border-[#312e28] bg-[#161512] px-3 py-2.5 text-sm text-[#f3eee3] placeholder-[#615c53] outline-none transition-colors focus:border-[#d4af37]"
            />
          </label>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-[#bfb9ac]">Şifre</span>
              <input
                type="password"
                required
                minLength={6}
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="En az 6 karakter"
                className="w-full rounded-lg border border-[#312e28] bg-[#161512] px-3 py-2.5 text-sm text-[#f3eee3] placeholder-[#615c53] outline-none transition-colors focus:border-[#d4af37]"
              />
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-[#bfb9ac]">Şifre Tekrar</span>
              <input
                type="password"
                required
                minLength={6}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Şifreyi doğrula"
                className="w-full rounded-lg border border-[#312e28] bg-[#161512] px-3 py-2.5 text-sm text-[#f3eee3] placeholder-[#615c53] outline-none transition-colors focus:border-[#d4af37]"
              />
            </label>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="mt-1 flex w-full items-center justify-center gap-2 rounded-lg bg-[#d4af37] py-2.5 text-sm font-bold text-[#161512] transition-colors hover:bg-[#e5c455] disabled:opacity-55"
          >
            {submitting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <UserPlus className="h-4 w-4" />
            )}
            <span>{submitting ? 'Kaydediliyor...' : 'Üye Ol'}</span>
          </button>
        </form>

        <div className="mt-5 border-t border-[#292722] pt-4 text-center text-xs text-[#918b7f]">
          Zaten bir hesabın var mı?{' '}
          <Link to="/login" className="font-semibold text-[#d4af37] hover:underline">
            Giriş Yap
          </Link>
        </div>
      </section>
    </main>
  );
};

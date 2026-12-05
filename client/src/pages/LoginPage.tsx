import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ExternalLink, Loader2, LogIn, Mail } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

function toLocalVerifyRoute(url?: string): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    return `${parsed.pathname}${parsed.search}`;
  } catch {
    return url.startsWith('/') ? url : null;
  }
}

export const LoginPage: React.FC = () => {
  const { login, resendVerification } = useAuth();
  const navigate = useNavigate();

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [resending, setResending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [needsVerification, setNeedsVerification] = useState(false);
  const [devVerifyUrl, setDevVerifyUrl] = useState<string | null>(null);
  const [resendInfo, setResendInfo] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setResendInfo(null);
    setNeedsVerification(false);
    setDevVerifyUrl(null);
    setSubmitting(true);
    try {
      const res = await login({ identifier, password });
      if (!res.ok) {
        setError(res.error ?? 'Giriş yapılamadı.');
        if (res.code === 'EMAIL_NOT_VERIFIED') {
          setNeedsVerification(true);
          if (res.devVerificationUrl) {
            setDevVerifyUrl(res.devVerificationUrl);
          }
        }
        return;
      }
      navigate('/');
    } finally {
      setSubmitting(false);
    }
  };

  const handleResend = async () => {
    if (!identifier.trim() || resending) return;
    setResending(true);
    setResendInfo(null);
    try {
      const res = await resendVerification(identifier.trim());
      if (res.ok) {
        setResendInfo(res.message ?? 'Doğrulama bağlantısı tekrar gönderildi.');
        if (res.devVerificationUrl) setDevVerifyUrl(res.devVerificationUrl);
      } else {
        setResendInfo(res.error ?? 'Bağlantı gönderilemedi.');
      }
    } finally {
      setResending(false);
    }
  };

  const localRoute = toLocalVerifyRoute(devVerifyUrl ?? undefined);

  return (
    <main className="mx-auto flex min-h-[calc(100vh-3.5rem)] w-full max-w-[420px] flex-col items-center justify-center px-4 py-10">
      <section className="w-full rounded-xl border border-[#2a2824] bg-[#1e1d1a] p-6 shadow-[0_18px_50px_rgba(0,0,0,0.55)]">
        <div className="mb-6 flex flex-col items-center text-center">
          <div className="mb-3 flex h-14 w-14 items-center justify-center">
            <img
              src="/logo-icon.jpg"
              alt="ChessDuoM"
              className="h-full w-full object-contain mix-blend-lighten"
            />
          </div>
          <h1 className="text-lg font-bold text-[#f3eee3]">ChessDuoM’a Giriş Yap</h1>
          <p className="mt-1 text-xs text-[#918b7f]">
            Elo puanlarını ve maç geçmişini takip etmek için oturum aç
          </p>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          {error && (
            <div
              role="alert"
              className="space-y-2 rounded-lg border border-[#b94444]/60 bg-[#361b1b] px-3 py-2.5 text-xs text-[#f2a6a6]"
            >
              <p>{error}</p>
              {needsVerification && (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    disabled={resending}
                    onClick={() => void handleResend()}
                    className="inline-flex items-center gap-1 rounded border border-[#d4af37]/50 bg-[#252116] px-2.5 py-1 text-[11px] font-semibold text-[#f3df98] hover:bg-[#312b1c] disabled:opacity-50"
                  >
                    <Mail className="h-3 w-3" />
                    <span>{resending ? 'Gönderiliyor...' : 'Bağlantıyı Tekrar Gönder'}</span>
                  </button>
                  {localRoute && (
                    <Link
                      to={localRoute}
                      className="inline-flex items-center gap-1 rounded bg-[#d4af37] px-2.5 py-1 text-[11px] font-bold text-[#161512] hover:bg-[#e5c455]"
                    >
                      <span>Şimdi Aktifleştir</span>
                      <ExternalLink className="h-3 w-3" />
                    </Link>
                  )}
                </div>
              )}
              {resendInfo && <p className="text-[11px] text-[#e8c65e]">{resendInfo}</p>}
            </div>
          )}

          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-[#bfb9ac]">Kullanıcı Adı veya E-posta</span>
            <input
              type="text"
              required
              autoComplete="username"
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              placeholder="ornek_oyuncu"
              className="w-full rounded-lg border border-[#312e28] bg-[#161512] px-3 py-2.5 text-sm text-[#f3eee3] placeholder-[#615c53] outline-none transition-colors focus:border-[#d4af37]"
            />
          </label>

          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-[#bfb9ac]">Şifre</span>
            <input
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full rounded-lg border border-[#312e28] bg-[#161512] px-3 py-2.5 text-sm text-[#f3eee3] placeholder-[#615c53] outline-none transition-colors focus:border-[#d4af37]"
            />
          </label>

          <button
            type="submit"
            disabled={submitting}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#d4af37] py-2.5 text-sm font-bold text-[#161512] transition-colors hover:bg-[#e5c455] disabled:opacity-55"
          >
            {submitting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <LogIn className="h-4 w-4" />
            )}
            <span>{submitting ? 'Giriş yapılıyor...' : 'Giriş Yap'}</span>
          </button>
        </form>

        <div className="mt-5 border-t border-[#292722] pt-4 text-center text-xs text-[#918b7f]">
          Henüz hesabın yok mu?{' '}
          <Link to="/register" className="font-semibold text-[#d4af37] hover:underline">
            Üye Ol
          </Link>
        </div>
      </section>
    </main>
  );
};

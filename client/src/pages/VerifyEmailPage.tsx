import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { CheckCircle2, Loader2, Shield, XCircle } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export const VerifyEmailPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token') ?? '';
  const { verifyEmail } = useAuth();
  const navigate = useNavigate();

  const [status, setStatus] = useState<'verifying' | 'success' | 'error'>('verifying');
  const [message, setMessage] = useState<string>('Hesabınız doğrulanıyor...');
  const [verifiedUsername, setVerifiedUsername] = useState<string | null>(null);
  const [isAdminUser, setIsAdminUser] = useState<boolean>(false);
  const [redirectSec, setRedirectSec] = useState<number>(3);

  const verifiedOnceRef = useRef<string | null>(null);

  useEffect(() => {
    if (!token.trim()) {
      setStatus('error');
      setMessage('Doğrulama bağlantısı eksik veya geçersiz.');
      return;
    }
    // React StrictMode'da aynı token'ın iki kez gönderilip 2. çağrıda geçersiz sayılmasını önle
    if (verifiedOnceRef.current === token) return;
    verifiedOnceRef.current = token;

    let cancelled = false;
    void verifyEmail(token).then((res) => {
      if (cancelled) return;
      if (res.ok && res.user) {
        setStatus('success');
        setMessage(res.message ?? 'Hesabınız aktifleştirildi!');
        setVerifiedUsername(res.user.username);
        setIsAdminUser(res.user.role === 'admin');
      } else {
        setStatus('error');
        setMessage(res.error ?? 'Doğrulama bağlantısı geçersiz veya süresi dolmuş.');
      }
    });

    return () => {
      cancelled = true;
    };
  }, [token, verifyEmail]);

  useEffect(() => {
    if (status !== 'success') return;
    let remaining = 3;
    setRedirectSec(remaining);
    const timer = window.setInterval(() => {
      remaining -= 1;
      if (remaining <= 0) {
        window.clearInterval(timer);
        setRedirectSec(0);
        navigate('/');
      } else {
        setRedirectSec(remaining);
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [status, navigate]);

  return (
    <main className="mx-auto flex min-h-[calc(100vh-3.5rem)] w-full max-w-[440px] flex-col items-center justify-center px-4 py-10">
      <section className="w-full rounded-xl border border-[#2a2824] bg-[#1e1d1a] p-7 text-center shadow-[0_18px_50px_rgba(0,0,0,0.6)]">
        {status === 'verifying' && (
          <div className="flex flex-col items-center gap-3 py-4">
            <Loader2 className="h-9 w-9 animate-spin text-[#d4af37]" />
            <h1 className="text-base font-bold text-[#f3eee3]">E-posta Doğrulanıyor</h1>
            <p className="text-xs text-[#9c968a]">{message}</p>
          </div>
        )}

        {status === 'success' && (
          <div className="flex flex-col items-center gap-3 py-2">
            <div className="flex h-12 w-12 items-center justify-center rounded-full border border-[#4caf78]/50 bg-[#4caf78]/15 text-[#7ee0a8]">
              <CheckCircle2 className="h-7 w-7" />
            </div>
            <h1 className="text-lg font-bold text-[#f4efe4]">{message}</h1>
            {verifiedUsername && (
              <p className="text-xs text-[#c7c1b4]">
                Hoş geldin <strong className="text-[#f3df98]">{verifiedUsername}</strong>,
                oturumun otomatik olarak açıldı.
              </p>
            )}
            {isAdminUser && (
              <div className="inline-flex items-center gap-1.5 rounded-full border border-[#d4af37]/50 bg-[#d4af37]/15 px-3 py-1 text-[11px] font-bold text-[#f4df96]">
                <Shield className="h-3.5 w-3.5 text-[#d4af37]" />
                <span>Platform Yöneticisi (Admin) Yetkisi Aktif</span>
              </div>
            )}
            <p className="mt-1 text-[11px] text-[#8f897d]">
              {redirectSec > 0
                ? `${redirectSec} saniye içinde ana sayfaya yönlendiriliyorsun...`
                : 'Yönlendiriliyorsun...'}
            </p>
            <Link
              to="/"
              className="mt-2 inline-flex items-center justify-center rounded-lg bg-[#d4af37] px-5 py-2.5 text-xs font-bold text-[#161512] transition-colors hover:bg-[#e5c455]"
            >
              Hemen Ana Sayfaya Git
            </Link>
          </div>
        )}

        {status === 'error' && (
          <div className="flex flex-col items-center gap-3 py-2">
            <div className="flex h-12 w-12 items-center justify-center rounded-full border border-[#b94444]/50 bg-[#b94444]/15 text-[#f2a6a6]">
              <XCircle className="h-7 w-7" />
            </div>
            <h1 className="text-base font-bold text-[#f3eee3]">Doğrulama Başarısız</h1>
            <p className="text-xs leading-relaxed text-[#b6b0a3]">{message}</p>
            <div className="mt-3 flex items-center gap-3">
              <Link
                to="/login"
                className="rounded-lg bg-[#d4af37] px-4 py-2 text-xs font-bold text-[#161512] hover:bg-[#e5c455]"
              >
                Giriş Yap
              </Link>
              <Link
                to="/register"
                className="rounded-lg border border-[#34312b] bg-[#161512] px-4 py-2 text-xs font-semibold text-[#dcd5c7] hover:border-[#d4af37]/60"
              >
                Yeni Hesap Oluştur
              </Link>
            </div>
          </div>
        )}
      </section>
    </main>
  );
};

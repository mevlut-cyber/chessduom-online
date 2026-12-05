import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';
import {
  logoutAccount,
  readGuestMatches,
  recordCompletedMatch,
  type AuthResult,
  type LoginPayload,
  type RecordMatchInput,
  type RegisterPayload,
} from '../services/authService';
import { API_URL } from '../config';
import type { MatchHistoryEntry, UserAccount } from '../types/chess';

const SERVER_SESSION_USER_KEY = 'chessduom_server_user_v3';

function readInitialUser(): UserAccount | null {
  try {
    const raw = localStorage.getItem(SERVER_SESSION_USER_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as UserAccount;
      if (parsed?.username && parsed?.ratings) return parsed;
    }
  } catch {
    // yoksay
  }
  return null;
}

function writeCachedUser(user: UserAccount | null): void {
  try {
    if (user) {
      localStorage.setItem(SERVER_SESSION_USER_KEY, JSON.stringify(user));
    } else {
      localStorage.removeItem(SERVER_SESSION_USER_KEY);
    }
  } catch {
    // yoksay
  }
}

interface AuthContextValue {
  user: UserAccount | null;
  guestMatches: MatchHistoryEntry[];
  isAuthenticated: boolean;
  isAdmin: boolean;
  login: (payload: LoginPayload) => Promise<AuthResult>;
  register: (payload: RegisterPayload) => Promise<AuthResult>;
  verifyEmail: (token: string) => Promise<AuthResult>;
  resendVerification: (identifier: string) => Promise<AuthResult>;
  logout: () => void;
  recordMatch: (input: RecordMatchInput) => MatchHistoryEntry;
  applyServerUser: (serverUser: UserAccount) => void;
}

async function fetchJsonWithTimeout(url: string, options: RequestInit, timeoutMs = 25000): Promise<Response> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    window.clearTimeout(timer);
  }
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<UserAccount | null>(() => readInitialUser());
  const [guestMatches, setGuestMatches] = useState<MatchHistoryEntry[]>(() => readGuestMatches());

  const applyServerUser = useCallback((serverUser: UserAccount) => {
    setUser((prev) => {
      const seen = new Set<string>();
      const mergedMatches: MatchHistoryEntry[] = [];
      for (const m of [...(serverUser.matches ?? []), ...(prev?.matches ?? [])]) {
        if (!seen.has(m.id)) {
          seen.add(m.id);
          mergedMatches.push(m);
        }
      }
      const next: UserAccount = {
        ...serverUser,
        matches: mergedMatches.slice(0, 100),
      };
      writeCachedUser(next);
      return next;
    });
  }, []);

  const login = useCallback(async (payload: LoginPayload): Promise<AuthResult> => {
    try {
      const resp = await fetchJsonWithTimeout(
        `${API_URL}/api/login`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        },
        25000
      );
      const data = (await resp.json()) as AuthResult;
      if (data.ok && data.user) {
        setUser(data.user);
        writeCachedUser(data.user);
        return data;
      }
      return {
        ok: false,
        code: data.code,
        error: data.error ?? 'Giriş yapılamadı.',
        email: data.email,
        devMode: data.devMode,
        devVerificationUrl: data.devVerificationUrl,
      };
    } catch {
      return {
        ok: false,
        error: 'Sunucuya bağlanılamadı veya yanıt gecikti. 10 saniye sonra tekrar deneyin.',
      };
    }
  }, []);

  const register = useCallback(async (payload: RegisterPayload): Promise<AuthResult> => {
    try {
      const resp = await fetchJsonWithTimeout(
        `${API_URL}/api/register`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        },
        25000
      );
      const data = (await resp.json()) as AuthResult;
      if (data.ok) {
        // E-posta doğrulaması gerekiyorsa henüz oturum açılmaz
        if (data.user && !data.requiresVerification) {
          setUser(data.user);
          writeCachedUser(data.user);
        }
        return data;
      }
      return { ok: false, error: data.error ?? 'Kayıt işlemi tamamlanamadı.' };
    } catch {
      return {
        ok: false,
        error: 'Sunucu yanıt vermedi (Render uyanıyor olabilir). Lütfen birkaç saniye sonra tekrar deneyin.',
      };
    }
  }, []);

  const verifyEmail = useCallback(async (token: string): Promise<AuthResult> => {
    try {
      const resp = await fetch(
        `${API_URL}/api/verify-email?token=${encodeURIComponent(token.trim())}`
      );
      const data = (await resp.json()) as AuthResult;
      if (data.ok && data.user) {
        setUser(data.user);
        writeCachedUser(data.user);
        return data;
      }
      return { ok: false, error: data.error ?? 'E-posta doğrulaması başarısız oldu.' };
    } catch {
      return {
        ok: false,
        error: 'Doğrulama sunucusuna bağlanılamadı. Lütfen tekrar deneyin.',
      };
    }
  }, []);

  const resendVerification = useCallback(async (identifier: string): Promise<AuthResult> => {
    try {
      const resp = await fetch(`${API_URL}/api/resend-verification`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier }),
      });
      const data = (await resp.json()) as AuthResult;
      return data;
    } catch {
      return { ok: false, error: 'Sunucuya bağlanılamadı.' };
    }
  }, []);

  const logout = useCallback(() => {
    logoutAccount();
    writeCachedUser(null);
    setUser(null);
  }, []);

  const recordMatch = useCallback(
    (input: RecordMatchInput): MatchHistoryEntry => {
      const { entry } = recordCompletedMatch(input);
      if (user) {
        setUser((prev) => {
          if (!prev) return prev;
          const next: UserAccount = {
            ...prev,
            matches: [entry, ...prev.matches].slice(0, 100),
          };
          writeCachedUser(next);
          return next;
        });
      } else {
        setGuestMatches(readGuestMatches());
      }
      return entry;
    },
    [user]
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      guestMatches,
      isAuthenticated: Boolean(user),
      isAdmin: user?.role === 'admin',
      login,
      register,
      verifyEmail,
      resendVerification,
      logout,
      recordMatch,
      applyServerUser,
    }),
    [
      user,
      guestMatches,
      login,
      register,
      verifyEmail,
      resendVerification,
      logout,
      recordMatch,
      applyServerUser,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth yalnızca AuthProvider içinde kullanılabilir.');
  }
  return ctx;
}

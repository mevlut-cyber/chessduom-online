import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { Socket } from 'socket.io-client';
import { useAuth } from './AuthContext';
import { soundEngine } from '../audio/soundEngine';
import {
  emitWithAck,
  getSessionGuestName,
  getSessionPlayerId,
  getSocket,
  SERVER_URL,
} from '../services/socket';
import type {
  AckResponse,
  IncomingChallenge,
  MatchFoundPayload,
  OnlineTimeControl,
  PlayerSearchItem,
  ServerStats,
} from '../types/online';
import type { RatingCategory, UserAccount } from '../types/chess';

export interface PlayerIdentity {
  playerId: string;
  name: string;
  username: string | null;
  elo: number;
}

interface OutgoingChallengeNotice {
  text: string;
  kind: 'info' | 'error';
}

interface SocketContextValue {
  socket: Socket;
  connected: boolean;
  connectionError: string | null;
  serverUrl: string;
  serverStats: ServerStats | null;
  playerId: string;
  getIdentity: (category: RatingCategory) => PlayerIdentity;
  searchPlayers: (query: string) => Promise<PlayerSearchItem[]>;
  incomingChallenges: IncomingChallenge[];
  challengeNotice: OutgoingChallengeNotice | null;
  clearChallengeNotice: () => void;
  sendChallenge: (
    targetUsername: string,
    timeControl: OnlineTimeControl,
    rated?: boolean
  ) => Promise<AckResponse>;
  acceptChallenge: (challengeId: string) => Promise<AckResponse>;
  declineChallenge: (challengeId: string) => Promise<void>;
}

const SocketContext = createContext<SocketContextValue | null>(null);

export const SocketProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, applyServerUser, logout } = useAuth();
  const navigate = useNavigate();
  const socket = useMemo(() => getSocket(), []);
  const playerId = useMemo(() => getSessionPlayerId(), []);

  const [connected, setConnected] = useState<boolean>(socket.connected);
  const [connectionError, setConnectionError] = useState<string | null>(null);
  const [serverStats, setServerStats] = useState<ServerStats | null>(null);
  const [incomingChallenges, setIncomingChallenges] = useState<IncomingChallenge[]>([]);
  const [challengeNotice, setChallengeNotice] = useState<OutgoingChallengeNotice | null>(null);

  const showNotice = useCallback((text: string, kind: 'info' | 'error' = 'info') => {
    setChallengeNotice({ text, kind });
    window.setTimeout(() => {
      setChallengeNotice((prev) => (prev?.text === text ? null : prev));
    }, 4500);
  }, []);

  const userRef = useRef(user);
  useEffect(() => {
    userRef.current = user;
  }, [user]);

  const sendIdentify = useCallback(() => {
    const guestName = getSessionGuestName();
    const currentUser = userRef.current;
    socket.emit(
      'identify',
      {
        playerId,
        username: currentUser?.username ?? null,
        name: currentUser?.username ?? guestName,
        email: currentUser?.email,
        ratings: currentUser?.ratings,
      },
      (res?: { ok?: boolean; user?: UserAccount | null; sessionInvalid?: boolean }) => {
        if (res?.ok && res.user) {
          applyServerUser(res.user);
        } else if (res?.sessionInvalid && userRef.current) {
          logout();
        }
      }
    );
  }, [socket, playerId, applyServerUser, logout]);

  // Kimlik yalnızca bağlantı kurulduğunda veya kullanıcı adı (giriş/çıkış) değiştiğinde bildirilir
  useEffect(() => {
    if (connected) {
      sendIdentify();
    }
  }, [connected, user?.username, sendIdentify]);

  useEffect(() => {
    const onConnect = () => {
      setConnected(true);
      setConnectionError(null);
      sendIdentify();
    };
    const onDisconnect = () => setConnected(false);
    const onConnectError = () => {
      setConnected(false);
      setConnectionError('Oyun sunucusuna ulaşılamıyor.');
    };
    const onStats = (stats: ServerStats) => setServerStats(stats);

    const onUserUpdated = (updated: UserAccount) => {
      applyServerUser(updated);
    };

    const onMatchFound = (payload: MatchFoundPayload) => {
      if (!payload?.roomId) return;
      setIncomingChallenges([]);
      setChallengeNotice(null);
      soundEngine.playGameStart();
      navigate(`/game/${payload.roomId}`);
    };

    const onChallengeReceived = (challenge: IncomingChallenge) => {
      soundEngine.playGameStart();
      setIncomingChallenges((prev) => [
        ...prev.filter((c) => c.challengeId !== challenge.challengeId),
        challenge,
      ]);
    };

    const onChallengeExpired = (payload: { challengeId: string; targetUsername?: string }) => {
      setIncomingChallenges((prev) =>
        prev.filter((c) => c.challengeId !== payload.challengeId)
      );
      if (payload.targetUsername) {
        showNotice(`${payload.targetUsername} meydan okumaya yanıt vermedi (süre doldu).`, 'info');
      }
    };

    const onChallengeDeclined = (payload: { challengeId: string; targetUsername?: string }) => {
      setIncomingChallenges((prev) =>
        prev.filter((c) => c.challengeId !== payload.challengeId)
      );
      if (payload.targetUsername) {
        showNotice(`${payload.targetUsername} meydan okumanı reddetti.`, 'error');
      }
    };

    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('connect_error', onConnectError);
    socket.on('server_stats', onStats);
    socket.on('user_updated', onUserUpdated);
    socket.on('match_found', onMatchFound);
    socket.on('challenge_received', onChallengeReceived);
    socket.on('challenge_expired', onChallengeExpired);
    socket.on('challenge_declined', onChallengeDeclined);

    if (socket.connected) onConnect();

    return () => {
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('connect_error', onConnectError);
      socket.off('server_stats', onStats);
      socket.off('user_updated', onUserUpdated);
      socket.off('match_found', onMatchFound);
      socket.off('challenge_received', onChallengeReceived);
      socket.off('challenge_expired', onChallengeExpired);
      socket.off('challenge_declined', onChallengeDeclined);
    };
  }, [socket, sendIdentify, applyServerUser, navigate, showNotice]);

  const getIdentity = useCallback(
    (category: RatingCategory): PlayerIdentity => ({
      playerId,
      name: user?.username ?? getSessionGuestName(),
      username: user?.username ?? null,
      elo: user ? user.ratings[category] : 1500,
    }),
    [playerId, user]
  );

  const searchPlayers = useCallback(async (query: string): Promise<PlayerSearchItem[]> => {
    try {
      const res = await emitWithAck<{ ok: boolean; players?: PlayerSearchItem[] }>(
        'search_players',
        { query },
        4000
      );
      if (res?.ok && Array.isArray(res.players)) return res.players;
    } catch {
      // REST fallback
      try {
        const resp = await fetch(
          `${SERVER_URL}/api/players/search?q=${encodeURIComponent(query)}`
        );
        const data = (await resp.json()) as { ok?: boolean; players?: PlayerSearchItem[] };
        if (data.ok && Array.isArray(data.players)) return data.players;
      } catch {
        // yoksay
      }
    }
    return [];
  }, []);

  const sendChallenge = useCallback(
    async (
      targetUsername: string,
      timeControl: OnlineTimeControl,
      rated = true
    ): Promise<AckResponse> => {
      try {
        const res = await emitWithAck<AckResponse>('send_challenge', {
          targetUsername,
          timeControl,
          rated,
        });
        if (res.ok) {
          showNotice(
            `${targetUsername} oyuncusuna ${timeControl.label} ${timeControl.category} meydan okuması gönderildi (15 sn).`,
            'info'
          );
        } else if (res.error) {
          showNotice(res.error, 'error');
        }
        return res;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Meydan okuma gönderilemedi.';
        showNotice(msg, 'error');
        return { ok: false, error: msg };
      }
    },
    [showNotice]
  );

  const acceptChallenge = useCallback(
    async (challengeId: string): Promise<AckResponse> => {
      setIncomingChallenges((prev) => prev.filter((c) => c.challengeId !== challengeId));
      try {
        const res = await emitWithAck<AckResponse & { roomId?: string }>('accept_challenge', {
          challengeId,
        });
        if (!res.ok && res.error) {
          showNotice(res.error, 'error');
        }
        return res;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Meydan okuma kabul edilemedi.';
        showNotice(msg, 'error');
        return { ok: false, error: msg };
      }
    },
    [showNotice]
  );

  const declineChallenge = useCallback(async (challengeId: string): Promise<void> => {
    setIncomingChallenges((prev) => prev.filter((c) => c.challengeId !== challengeId));
    try {
      await emitWithAck<AckResponse>('decline_challenge', { challengeId });
    } catch {
      // yoksay
    }
  }, []);

  const value = useMemo<SocketContextValue>(
    () => ({
      socket,
      connected,
      connectionError,
      serverUrl: SERVER_URL,
      serverStats,
      playerId,
      getIdentity,
      searchPlayers,
      incomingChallenges,
      challengeNotice,
      clearChallengeNotice: () => setChallengeNotice(null),
      sendChallenge,
      acceptChallenge,
      declineChallenge,
    }),
    [
      socket,
      connected,
      connectionError,
      serverStats,
      playerId,
      getIdentity,
      searchPlayers,
      incomingChallenges,
      challengeNotice,
      sendChallenge,
      acceptChallenge,
      declineChallenge,
    ]
  );

  return <SocketContext.Provider value={value}>{children}</SocketContext.Provider>;
};

export function useSocket(): SocketContextValue {
  const ctx = useContext(SocketContext);
  if (!ctx) throw new Error('useSocket yalnızca SocketProvider içinde kullanılabilir.');
  return ctx;
}

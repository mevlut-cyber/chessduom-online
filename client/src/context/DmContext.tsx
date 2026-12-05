import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useAuth } from './AuthContext';
import { useSocket } from './SocketContext';
import { emitWithAck, getSessionGuestName } from '../services/socket';
import type {
  AckResponse,
  ServerDmContact,
  ServerDmMessage,
  ServerDmThread,
} from '../types/online';

const norm = (name: string) => name.trim().toLocaleLowerCase('tr-TR');

interface DmContextValue {
  isOpen: boolean;
  openDrawer: () => void;
  openDrawerWithUser: (username: string) => void;
  closeDrawer: () => void;
  toggleDrawer: () => void;
  contacts: ServerDmContact[];
  threads: Record<string, ServerDmThread>;
  activeUsername: string;
  selectContact: (username: string) => void;
  sendMessage: (toUsername: string, text: string) => void;
  totalUnread: number;
  getUnreadForContact: (username: string) => number;
  currentUsername: string;
}

const DmContext = createContext<DmContextValue | null>(null);

export const DmProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user } = useAuth();
  const { socket, connected } = useSocket();
  const currentUsername = user?.username ?? getSessionGuestName();
  const currentKey = norm(currentUsername);

  const [isOpen, setIsOpen] = useState(false);
  const [contacts, setContacts] = useState<ServerDmContact[]>([]);
  const [threads, setThreads] = useState<Record<string, ServerDmThread>>({});
  const [activeUsername, setActiveUsername] = useState<string>('');

  const isOpenRef = useRef(isOpen);
  const activeKeyRef = useRef(norm(activeUsername));
  const currentKeyRef = useRef(currentKey);

  useEffect(() => {
    isOpenRef.current = isOpen;
  }, [isOpen]);

  useEffect(() => {
    activeKeyRef.current = norm(activeUsername);
  }, [activeUsername]);

  useEffect(() => {
    currentKeyRef.current = currentKey;
  }, [currentKey]);

  const loadDmsFromServer = useCallback(async () => {
    if (!connected) return;
    try {
      const res = await emitWithAck<{
        ok: boolean;
        contacts?: ServerDmContact[];
        threads?: Record<string, ServerDmThread>;
      }>('dm_load', {}, 5000);
      if (res?.ok) {
        if (Array.isArray(res.contacts)) {
          setContacts(res.contacts);
          setActiveUsername((curr) => {
            if (curr && res.contacts!.some((c) => norm(c.username) === norm(curr))) return curr;
            return res.contacts![0]?.username ?? '';
          });
        }
        if (res.threads) {
          setThreads(res.threads);
        }
      }
    } catch {
      // yoksay
    }
  }, [connected]);

  // Bağlantı kurulduğunda veya kullanıcı değiştiğinde DM'leri sunucudan yükle
  useEffect(() => {
    if (!connected) return;
    const t = window.setTimeout(() => {
      void loadDmsFromServer();
    }, 150);
    return () => window.clearTimeout(t);
  }, [connected, currentUsername, loadDmsFromServer]);

  // Canlı gelen özel mesajlar (private_message) ve çevrimiçi durum güncellemeleri
  useEffect(() => {
    const onPrivateMessage = (msg: ServerDmMessage) => {
      const me = currentKeyRef.current;
      const isFromMe = norm(msg.from) === me;
      const peerName = isFromMe ? msg.to : msg.from;
      const peerKey = norm(peerName);
      const isCurrentlyReading = isOpenRef.current && activeKeyRef.current === peerKey;

      const normalizedMsg: ServerDmMessage = {
        ...msg,
        read: isFromMe || isCurrentlyReading,
      };

      setThreads((prev) => {
        const existing = prev[peerKey] ?? {
          peerUsername: peerName,
          updatedAt: msg.timestamp,
          messages: [],
        };
        if (existing.messages.some((m) => m.id === msg.id)) return prev;
        return {
          ...prev,
          [peerKey]: {
            peerUsername: existing.peerUsername || peerName,
            updatedAt: msg.timestamp,
            messages: [...existing.messages, normalizedMsg],
          },
        };
      });

      // Yeni bir kişiden mesaj geldiyse kişi listesinde yoksa ekle
      setContacts((prev) => {
        if (prev.some((c) => norm(c.username) === peerKey)) return prev;
        return [
          {
            username: peerName,
            title: null,
            roleLabel: 'Oyuncu',
            elo: 1500,
            online: true,
          },
          ...prev,
        ];
      });

      if (!isFromMe && isCurrentlyReading) {
        socket.emit('dm_mark_read', { withUsername: peerName });
      }
    };

    const onPresenceChanged = () => {
      void loadDmsFromServer();
    };

    socket.on('private_message', onPrivateMessage);
    socket.on('presence_changed', onPresenceChanged);

    return () => {
      socket.off('private_message', onPrivateMessage);
      socket.off('presence_changed', onPresenceChanged);
    };
  }, [socket, loadDmsFromServer]);

  const markReadLocallyAndRemote = useCallback(
    (peerUsername: string) => {
      const peerKey = norm(peerUsername);
      setThreads((prev) => {
        const tr = prev[peerKey];
        if (!tr) return prev;
        return {
          ...prev,
          [peerKey]: {
            ...tr,
            messages: tr.messages.map((m) => (m.read ? m : { ...m, read: true })),
          },
        };
      });
      socket.emit('dm_mark_read', { withUsername: peerUsername });
    },
    [socket]
  );

  const selectContact = useCallback(
    (username: string) => {
      setActiveUsername(username);
      markReadLocallyAndRemote(username);
    },
    [markReadLocallyAndRemote]
  );

  const openDrawer = useCallback(() => {
    setIsOpen(true);
    void loadDmsFromServer();
    if (activeUsername) {
      markReadLocallyAndRemote(activeUsername);
    }
  }, [loadDmsFromServer, activeUsername, markReadLocallyAndRemote]);

  const openDrawerWithUser = useCallback(
    (username: string) => {
      const clean = username.trim();
      if (!clean) return;
      const key = norm(clean);
      setContacts((prev) => {
        if (prev.some((c) => norm(c.username) === key)) return prev;
        return [
          {
            username: clean,
            title: null,
            roleLabel: 'Oyuncu',
            elo: 1500,
            online: true,
          },
          ...prev,
        ];
      });
      setActiveUsername(clean);
      setIsOpen(true);
      void loadDmsFromServer();
      markReadLocallyAndRemote(clean);
    },
    [loadDmsFromServer, markReadLocallyAndRemote]
  );

  const closeDrawer = useCallback(() => setIsOpen(false), []);

  const toggleDrawer = useCallback(() => {
    if (isOpenRef.current) closeDrawer();
    else openDrawer();
  }, [closeDrawer, openDrawer]);

  const sendMessage = useCallback(
    (toUsername: string, text: string) => {
      const trimmed = text.trim();
      if (!trimmed || !toUsername) return;
      socket.emit(
        'private_message',
        { toUsername, text: trimmed },
        (res?: AckResponse) => {
          if (res && !res.ok) {
            // Hata varsa yoksay (UI boş kalmaz)
          }
        }
      );
    },
    [socket]
  );

  const getUnreadForContact = useCallback(
    (username: string): number => {
      const tr = threads[norm(username)];
      if (!tr) return 0;
      return tr.messages.filter((m) => !m.read && norm(m.from) !== currentKey).length;
    },
    [threads, currentKey]
  );

  const totalUnread = useMemo(() => {
    return Object.values(threads).reduce((sum, tr) => {
      return (
        sum + tr.messages.filter((m) => !m.read && norm(m.from) !== currentKey).length
      );
    }, 0);
  }, [threads, currentKey]);

  const value = useMemo<DmContextValue>(
    () => ({
      isOpen,
      openDrawer,
      openDrawerWithUser,
      closeDrawer,
      toggleDrawer,
      contacts,
      threads,
      activeUsername,
      selectContact,
      sendMessage,
      totalUnread,
      getUnreadForContact,
      currentUsername,
    }),
    [
      isOpen,
      openDrawer,
      openDrawerWithUser,
      closeDrawer,
      toggleDrawer,
      contacts,
      threads,
      activeUsername,
      selectContact,
      sendMessage,
      totalUnread,
      getUnreadForContact,
      currentUsername,
    ]
  );

  return <DmContext.Provider value={value}>{children}</DmContext.Provider>;
};

export function useDm(): DmContextValue {
  const ctx = useContext(DmContext);
  if (!ctx) throw new Error('useDm yalnızca DmProvider içinde kullanılabilir.');
  return ctx;
}

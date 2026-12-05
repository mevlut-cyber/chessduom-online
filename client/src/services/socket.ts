import { io, type Socket } from 'socket.io-client';
import { API_URL, SOCKET_URL } from '../config';

/**
 * ChessDuoM — Global Socket.io İstemci Servisi (tekil bağlantı)
 * Tüm sunucu ve API adresleri merkezi `src/config.js` dosyasından okunur.
 */

export const SERVER_URL: string = API_URL;

let socketInstance: Socket | null = null;

export function getSocket(): Socket {
  if (!socketInstance) {
    socketInstance = io(SOCKET_URL, {
      autoConnect: true,
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionDelay: 800,
      reconnectionDelayMax: 4000,
      timeout: 8000,
    });
  }
  return socketInstance;
}

/** Ack (geri bildirim) bekleyen emit için Promise sarmalayıcı (zaman aşımı korumalı) */
export function emitWithAck<TResponse>(
  event: string,
  payload: unknown,
  timeoutMs = 6000
): Promise<TResponse> {
  const socket = getSocket();
  return new Promise((resolve, reject) => {
    socket.timeout(timeoutMs).emit(event, payload, (err: Error | null, response: TResponse) => {
      if (err) {
        reject(new Error('Sunucu yanıt vermedi. Bağlantınızı kontrol edin.'));
      } else {
        resolve(response);
      }
    });
  });
}

const PLAYER_ID_KEY = 'chessduom_session_player_id_v1';
const GUEST_NAME_KEY = 'chessduom_session_guest_name_v1';

function randomToken(len: number): string {
  const alphabet = 'abcdefghijklmnopqrstuvwxyz0123456789';
  const bytes = new Uint8Array(len);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('');
}

/**
 * Sekmeye özel kalıcı oyuncu kimliği (sessionStorage).
 * Sayfa yenilense bile aynı kalır → sunucu oyuncuyu yeniden bağlanmış olarak tanır.
 * Farklı sekmeler farklı kimlik alır → aynı tarayıcıda iki sekmeyle test edilebilir.
 */
export function getSessionPlayerId(): string {
  try {
    let id = sessionStorage.getItem(PLAYER_ID_KEY);
    if (!id) {
      id = `p_${randomToken(16)}`;
      sessionStorage.setItem(PLAYER_ID_KEY, id);
    }
    return id;
  } catch {
    return `p_${randomToken(16)}`;
  }
}

export function getSessionGuestName(): string {
  try {
    let name = sessionStorage.getItem(GUEST_NAME_KEY);
    if (!name) {
      name = `Misafir-${randomToken(4).toUpperCase()}`;
      sessionStorage.setItem(GUEST_NAME_KEY, name);
    }
    return name;
  } catch {
    return 'Misafir';
  }
}

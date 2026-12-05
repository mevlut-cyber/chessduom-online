/**
 * ChessDuoM — Merkezi API ve Socket.io Yapılandırması (Production & Dev)
 * Ayrı dağıtımlarda (Vercel + Render) VITE_API_URL ortam değişkeni kullanılır.
 * Geliştirme ortamında varsayılan olarak http://localhost:3001 kullanılır.
 */

const normalizeBaseUrl = (raw) => (raw ? raw.trim().replace(/\/+$/, '') : '');

const envApiUrl = normalizeBaseUrl(import.meta.env.VITE_API_URL);

export const API_URL = envApiUrl || 'http://localhost:3001';
export const SOCKET_URL = normalizeBaseUrl(import.meta.env.VITE_SOCKET_URL) || API_URL;

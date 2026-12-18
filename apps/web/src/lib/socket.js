import { io } from 'socket.io-client';
import { getAccessToken } from './api.js';

const SOCKET_URL = (import.meta.env.VITE_API_URL || 'http://localhost:4000/api/v1').replace(/\/api\/v1\/?$/, '');

export function connectSocket() {
  const token = getAccessToken();
  if (!token) return null;
  return io(SOCKET_URL, {
    auth: { token },
    withCredentials: true,
    transports: ['websocket', 'polling']
  });
}

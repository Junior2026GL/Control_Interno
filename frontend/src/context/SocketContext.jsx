import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import { AuthContext } from './AuthContext';

export const SocketContext = createContext(null);

const BACKEND_URL = import.meta.env.VITE_API_URL
  ? import.meta.env.VITE_API_URL.replace('/api', '')
  : 'http://localhost:4000';

export function SocketProvider({ children }) {
  const { user } = useContext(AuthContext);
  const socketRef = useRef(null);
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    const token = localStorage.getItem('token');
    if (!user || !token) {
      if (socketRef.current) {
        socketRef.current.disconnect();
        socketRef.current = null;
        setConnected(false);
      }
      return;
    }

    // Ya conectado con el mismo token — no reconectar
    if (socketRef.current?.connected) return;

    const socket = io(BACKEND_URL, {
      // Función: cada reconexión usa el token vigente.
      auth: (cb) => cb({ token: localStorage.getItem('token') }),
      transports: ['polling', 'websocket'],
      reconnection: true,
      reconnectionDelay: 2000,
    });

    socket.on('connect',    () => setConnected(true));
    socket.on('disconnect', () => setConnected(false));

    socketRef.current = socket;

    // Al activar el 2FA el servidor cierra las conexiones: reconectar con la sesión nueva.
    const reconectar = () => socket.disconnect().connect();
    window.addEventListener('sesion-renovada', reconectar);

    return () => {
      window.removeEventListener('sesion-renovada', reconectar);
      socket.disconnect();
      socketRef.current = null;
      setConnected(false);
    };
  }, [user]);

  return (
    <SocketContext.Provider value={{ socket: socketRef.current, connected }}>
      {children}
    </SocketContext.Provider>
  );
}

export function useSocket() {
  return useContext(SocketContext);
}

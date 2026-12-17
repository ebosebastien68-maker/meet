// app/_layout.tsx
import React, { useEffect, useRef } from 'react';
import { AppState, AppStateStatus } from 'react-native';
import { Stack } from 'expo-router';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { API_BASE_URL } from '../lib/api';
import { connectSocket, disconnectSocket, getSocket } from '../src/lib/socket';

const SESSION_STORAGE_KEY = '@new_relation_user_session';
const PRESENCE_INTERVAL_MS = 60_000;

export default function RootLayout() {
  const lastPingRef = useRef<number>(0);

  useEffect(() => {
    let active = true;

    const getStoredToken = async (): Promise<string | null> => {
      try {
        const stored = await AsyncStorage.getItem(SESSION_STORAGE_KEY);
        if (!stored) return null;
        const session = JSON.parse(stored);
        return typeof session?.access_token === 'string' && session.access_token.trim()
          ? session.access_token
          : null;
      } catch {
        return null;
      }
    };

    const pingPresence = async () => {
      const now = Date.now();
      if (now - lastPingRef.current < PRESENCE_INTERVAL_MS) return;

      try {
        const token = await getStoredToken();
        if (!token) {
          disconnectSocket();
          return;
        }

        lastPingRef.current = now;

        const socket = getSocket();
        if (socket?.connected) {
          socket.emit('heartbeat');
        } else {
          connectSocket(token);
          await fetch(`${API_BASE_URL}/profile`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({ action: 'get_me' }),
          });
        }
      } catch {
        // Ignorer
      }
    };

    const init = async () => {
      const token = await getStoredToken();
      if (!token || !active) return;

      connectSocket(token);
      lastPingRef.current = Date.now();
    };

    init();

    const interval = setInterval(() => {
      pingPresence();
    }, PRESENCE_INTERVAL_MS);

    const sub = AppState.addEventListener('change', (state: AppStateStatus) => {
      if (state === 'active') {
        pingPresence();
      }
    });

    return () => {
      active = false;
      clearInterval(interval);
      sub.remove();
      disconnectSocket();
    };
  }, []);

  return <Stack screenOptions={{ headerShown: false }} />;
}

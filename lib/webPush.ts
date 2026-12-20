// lib/webPush.ts
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { API_BASE_URL } from './api';

const SESSION_STORAGE_KEY = '@new_relation_user_session';
const SERVICE_WORKER_PATH = '/sw.js';
// Clé VAPID PUBLIQUE (elle peut être dans le code ; la clé privée reste sur le backend)
const VAPID_PUBLIC_KEY =
  'BGi8DibveDoeGEBXgz7uH2iK6zq8DW7g-NS1D0zwtVWjgn7Mkrg8M8Yy0L2U_YcWnvxhzNrWX9irbneUi9Rc__Q';

// Même lecture de session que les autres écrans (index, profile, [slug], notifications)
async function getAccessToken(): Promise<string | null> {
  try {
    const raw = await AsyncStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed?.access_token || null;
  } catch {
    return null;
  }
}

function urlBase64ToArrayBuffer(base64String: string): ArrayBuffer {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);

  const buffer = new ArrayBuffer(rawData.length);
  const view = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; i += 1) {
    view[i] = rawData.charCodeAt(i);
  }
  return buffer;
}

async function callPushApi(body: Record<string, any>, token: string): Promise<boolean> {
  const res = await fetch(`${API_BASE_URL}/push/subscribe`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(body),
  });
  return res.ok;
}

// Le navigateur gère-t-il les notifications push ?
export function isWebPushSupported(): boolean {
  return (
    Platform.OS === 'web' &&
    typeof window !== 'undefined' &&
    typeof navigator !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

export type WebPushStatus = 'unsupported' | 'denied' | 'enabled' | 'available';

// État actuel : non supporté, bloqué par l'utilisateur, déjà activé, ou activable
export async function getWebPushStatus(): Promise<WebPushStatus> {
  if (!isWebPushSupported()) return 'unsupported';
  if (Notification.permission === 'denied') return 'denied';

  try {
    if (Notification.permission === 'granted') {
      const registration = await navigator.serviceWorker.getRegistration(SERVICE_WORKER_PATH);
      const subscription = registration ? await registration.pushManager.getSubscription() : null;
      if (subscription) return 'enabled';
    }
  } catch {
    // Ignorer
  }
  return 'available';
}

export async function registerWebPush(): Promise<boolean> {
  if (!isWebPushSupported()) return false;
  try {
    const token = await getAccessToken();
    if (!token) return false;

    // Ne redemande pas la permission si l'utilisateur l'a déjà refusée
    if (Notification.permission === 'denied') return false;
    if (Notification.permission !== 'granted') {
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') return false;
    }

    const registration = await navigator.serviceWorker.register(SERVICE_WORKER_PATH);
    await navigator.serviceWorker.ready;

    let subscription = await registration.pushManager.getSubscription();
    if (!subscription) {
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToArrayBuffer(VAPID_PUBLIC_KEY),
      });
    }

    return await callPushApi(
      {
        action: 'subscribe',
        subscription: subscription.toJSON(),
        user_agent: navigator.userAgent,
      },
      token
    );
  } catch (err) {
    console.warn('[webPush] Inscription impossible :', err);
    return false;
  }
}

export async function unregisterWebPush(): Promise<boolean> {
  if (!isWebPushSupported()) return false;

  try {
    const token = await getAccessToken();
    const registration = await navigator.serviceWorker.getRegistration(SERVICE_WORKER_PATH);
    if (!registration) return true;

    const subscription = await registration.pushManager.getSubscription();
    if (!subscription) return true;

    const endpoint = subscription.endpoint;
    await subscription.unsubscribe();

    if (!token) return true;

    return await callPushApi({ action: 'unsubscribe', endpoint }, token);
  } catch (err) {
    console.warn('[webPush] Désinscription impossible :', err);
    return false;
  }
}

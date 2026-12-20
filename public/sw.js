// public/sw.js — Service worker MEET (notifications push)

const DEFAULT_URL = '/notifications';
const DEFAULT_TITLE = 'MEET';
const ICON_URL = '/icon-192.png';

// Active la nouvelle version du service worker tout de suite
self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

// N'accepte que les liens de notre propre site (jamais un lien externe venu d'un push)
function resolveSafeUrl(rawUrl) {
  const fallback = new URL(DEFAULT_URL, self.location.origin).href;
  try {
    const url = new URL(rawUrl || DEFAULT_URL, self.location.origin);
    return url.origin === self.location.origin ? url.href : fallback;
  } catch {
    return fallback;
  }
}

self.addEventListener('push', (event) => {
  if (!event.data) return;

  let data = {};
  try {
    data = event.data.json();
  } catch {
    data = { title: DEFAULT_TITLE, body: event.data.text() };
  }

  const title = data.title || DEFAULT_TITLE;
  const options = {
    body: data.body || '',
    icon: ICON_URL,
    badge: ICON_URL,
    data: {
      url: resolveSafeUrl(data.url),
      id: data.id || null,
      category: data.category || 'system',
    },
    tag: data.id || data.category || 'default',
    renotify: true,
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = resolveSafeUrl(event.notification && event.notification.data && event.notification.data.url);

  event.waitUntil(
    (async () => {
      const clientList = await self.clients.matchAll({
        type: 'window',
        includeUncontrolled: true,
      });

      // Réutilise une fenêtre déjà ouverte de l'application
      for (const client of clientList) {
        try {
          if (new URL(client.url).origin !== self.location.origin) continue;

          const focused = await client.focus();
          if (focused && 'navigate' in focused) {
            await focused.navigate(targetUrl);
          }
          return;
        } catch {
          // Essaie la fenêtre suivante, puis ouvre une nouvelle fenêtre
        }
      }

      if (self.clients.openWindow) {
        await self.clients.openWindow(targetUrl);
      }
    })()
  );
});

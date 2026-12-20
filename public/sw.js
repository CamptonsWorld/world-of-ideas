// World of Ideas service worker: phone alerts and an offline page.
// It never caches the app itself, so a new deploy shows up on the next visit.
const OFFLINE = '/offline.html';
const CACHE = 'woi-offline-v1';

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll([OFFLINE, '/icons/icon-192.png'])).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) if (key !== CACHE) await caches.delete(key);
    await self.clients.claim();
  })());
});

// Page loads go to the network as usual; only when that fails is the offline
// page shown.
self.addEventListener('fetch', (event) => {
  if (event.request.mode !== 'navigate') return;
  event.respondWith(fetch(event.request).catch(async () => (await caches.match(OFFLINE)) || Response.error()));
});

// Only links inside the site are opened.
const safeLink = (link) => {
  try {
    const url = new URL(link || '/', self.location.origin);
    return url.origin === self.location.origin ? url.href : self.location.origin + '/';
  } catch {
    return self.location.origin + '/';
  }
};

self.addEventListener('push', (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { data = { body: event.data ? event.data.text() : '' }; }
  const title = String(data.title || 'World of Ideas').slice(0, 120);
  event.waitUntil(self.registration.showNotification(title, {
    body: String(data.body || '').slice(0, 240),
    icon: '/icons/icon-192.png',
    badge: '/icons/badge-96.png',
    tag: data.tag ? String(data.tag).slice(0, 64) : undefined,
    renotify: !!data.tag,
    data: { link: safeLink(data.link) },
  }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = safeLink(event.notification.data && event.notification.data.link);
  event.waitUntil((async () => {
    const open = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const same = open.find((c) => new URL(c.url).origin === self.location.origin);
    if (same) {
      await same.focus();
      // The open app moves to the link without a full reload.
      same.postMessage({ type: 'woi-open-link', link: target });
      return;
    }
    await self.clients.openWindow(target);
  })());
});

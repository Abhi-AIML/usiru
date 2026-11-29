/* Usiru service worker: app-shell caching (stale-while-revalidate) + notification clicks.
   API calls always go to the network: air data must be fresh. */
const CACHE = 'usiru-shell-v2';
const SHELL = [
  '/',
  '/index.html',
  '/css/tokens.css',
  '/css/app.css',
  '/manifest.webmanifest',
  '/icons/icon.svg',
  '/js/main.js',
  '/js/dom.js',
  '/js/icons.js',
  '/js/api.js',
  '/js/store.js',
  '/js/ui.js',
  '/js/render.js',
  '/js/components/shared.js',
  '/js/components/basic.js',
  '/js/components/air.js',
  '/js/components/budget.js',
  '/js/components/timeline.js',
  '/js/components/lists.js',
  '/js/components/swaps.js',
  '/js/components/message.js',
  '/js/notify.js',
  '/js/map.js',
  '/js/trip.js',
  '/js/meter.js',
  '/js/views/onboarding.js',
  '/js/views/today.js',
  '/js/views/move.js',
  '/js/views/run.js',
  '/js/views/snap.js',
  '/js/views/ask.js',
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches
      .open(CACHE)
      .then((c) => c.addAll(SHELL))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/'))
    return;
  e.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const cached = await cache.match(e.request);
      const network = fetch(e.request)
        .then((res) => {
          if (res.ok) cache.put(e.request, res.clone());
          return res;
        })
        .catch(() => cached);
      return cached ?? network;
    }),
  );
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(
    self.clients
      .matchAll({ type: 'window' })
      .then((list) => (list[0] ? list[0].focus() : self.clients.openWindow('/#/move'))),
  );
});

const CACHE_NAME = 'ashok-suraj-game-v2';
const CORE_ASSETS = [
  '/',
  '/manifest.json',
  '/profile.jpg',
  '/192x192.png',
  '/512x512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(CORE_ASSETS))
      .catch(() => {})
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_NAME)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  // Only handle same-origin requests; never intercept Firebase/Firestore or external APIs
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/')) return;

  // Always fetch fresh HTML bypassing browser HTTP cache on app launches so published updates appear immediately
  const networkFetch =
    request.mode === 'navigate' || url.pathname === '/'
      ? fetch(new Request(request, { cache: 'no-store' }))
      : fetch(request);

  event.respondWith(
    networkFetch
      .then((response) => {
        if (response && response.ok && response.type === 'basic') {
          const clone = response.clone();
          caches.open(CACHE_NAME).then((cache) => {
            cache.put(request, clone).catch(() => {});
          });
        }
        return response;
      })
      .catch(() =>
        caches.match(request).then((cached) => {
          if (cached) return cached;
          if (request.mode === 'navigate') {
            return caches.match('/');
          }
          return Response.error();
        })
      )
  );
});

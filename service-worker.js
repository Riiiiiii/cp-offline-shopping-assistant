const CACHE_PREFIX = 'cp-offline-shopping-assistant-' + self.registration.scope + '-';
const CACHE_NAME = `${CACHE_PREFIX}ios-pwa-v28-cp33-import`;
const APP_SHELL = [
  './index_ios.html',
  './manifest.webmanifest?v=flame-1',
  './icons/apple-touch-icon.png?v=flame-1',
  './icons/icon-192.png?v=flame-1',
  './icons/icon-512.png?v=flame-1',
  './icons/icon-maskable-512.png?v=flame-1'
];
const IOS_ENTRY_PATH = new URL('./index_ios.html', self.registration.scope).pathname;
const APP_SHELL_PATHS = new Set(
  APP_SHELL.map(path => new URL(path, self.registration.scope).pathname)
);

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(
        keys
          .filter(key => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
          .map(key => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    if (url.pathname !== IOS_ENTRY_PATH) return;
    event.respondWith(
      fetch(request)
        .then(async response => {
          if (response.ok) {
            const cache = await caches.open(CACHE_NAME);
            await cache.put(request, response.clone());
          }
          return response;
        })
        .catch(async () =>
          (await caches.match(request)) ||
          (await caches.match('./index_ios.html')) ||
          caches.match(request, { ignoreSearch: true })
        )
    );
    return;
  }

  if (!APP_SHELL_PATHS.has(url.pathname)) return;

  event.respondWith(
    caches.match(request).then(async cached => {
      if (cached) return cached;
      const fallback = await caches.match(request, { ignoreSearch: true });
      if (fallback) return fallback;
      return fetch(request).then(async response => {
        if (response.ok) {
          const cache = await caches.open(CACHE_NAME);
          await cache.put(request, response.clone());
        }
        return response;
      });
    })
  );
});

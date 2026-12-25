const CACHE_PREFIX = 'cp-offline-shopping-assistant-' + self.registration.scope + '-';
const CACHE_NAME = CACHE_PREFIX + 'ios-pwa-v32-cp33-recovery';
const APP_SHELL = [
  './index_ios.html',
  './manifest.webmanifest?v=flame-1',
  './icons/apple-touch-icon.png?v=flame-1',
  './icons/icon-192.png?v=flame-1',
  './icons/icon-512.png?v=flame-1',
  './icons/icon-maskable-512.png?v=flame-1'
].map(path => new URL(path,self.registration.scope).href);
const ENTRY = APP_SHELL[0];
const ENTRY_PATH = new URL(ENTRY).pathname;

async function cacheReady(cache) {
  const responses = await Promise.all(APP_SHELL.map(url => cache.match(url)));
  return responses.every(response => response?.ok);
}

// addAll 整批成功才替换，修复失败时保留已有缓存。
async function prepare(cache) {
  await cache.addAll(APP_SHELL.map(url => new Request(url,{cache:'reload'})));
}

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE_NAME).then(prepare).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys => Promise.all(
      keys.filter(key => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
        .map(key => caches.delete(key))
    )).then(() => self.clients.claim())
  );
});

self.addEventListener('message', event => {
  if (event.data?.type !== 'check-offline' || !event.ports[0]) return;
  event.waitUntil((async () => {
    let ready = false;
    try {
      const cache = await caches.open(CACHE_NAME);
      if (event.data.repair) await prepare(cache);
      ready = await cacheReady(cache);
    } finally {
      event.ports[0].postMessage(ready);
    }
  })().catch(() => {}));
});

async function navigate(request) {
  const controller = new AbortController();
  const fallback = caches.open(CACHE_NAME).then(cache => cache.match(ENTRY)).catch(() => null);
  // 网络慢时只在有可用副本的情况下中止请求。读取完整 HTML 后再更新缓存。
  const timeout = setTimeout(async () => { if (await fallback) controller.abort() }, 4000);
  try {
    const response = await fetch(request,{signal:controller.signal});
    if (!response.ok || response.redirected) return (await fallback) || response;
    const html = await response.clone().text();
    if (!html.includes('id="settingsBtn"') || !html.includes('</html>')) return (await fallback) || response;
    try {
      const cache = await caches.open(CACHE_NAME);
      await cache.put(ENTRY,response.clone());
    } catch { /* 存储空间不足时仍然返回在线页面。 */ }
    return response;
  } catch (error) {
    const cached = await fallback;
    if (cached) return cached;
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (request.mode === 'navigate') {
    if (url.pathname === ENTRY_PATH) event.respondWith(navigate(request));
    return;
  }
  if (APP_SHELL.includes(url.href)) {
    event.respondWith(caches.match(request,{cacheName:CACHE_NAME}).then(hit => hit || fetch(request)));
  }
});

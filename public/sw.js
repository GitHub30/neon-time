const CACHE_NAME = 'neon-time-shell-__BUILD_HASH__';
const CORE_ASSETS = [
  './',
  './index.html',
  './app.js',
  './manifest.webmanifest',
  './lang/en.json',
  './lang/zh.json',
  './lang/ko.json',
  './lang/vi.json',
  './assets/favicon.svg',
  './assets/icon-192.png',
  './assets/icon-512.png',
  './assets/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(CORE_ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
      )
      .then(() => self.clients.claim())
  );
});

function isAppShellPath(pathname) {
  const scopePath = new URL(self.registration.scope).pathname;
  return (
    pathname === scopePath ||
    pathname === `${scopePath}index.html` ||
    (scopePath.endsWith('/') && pathname === scopePath.slice(0, -1))
  );
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  // Never intercept cross-origin requests (e.g. Google One Tap accounts.google.com, avatars)
  if (url.origin !== self.location.origin) return;

  // Network-first for HTML app-shell navigations ONLY (never poison index.html with llms.txt / sitemap.xml)
  if (request.mode === 'navigate') {
    if (!isAppShellPath(url.pathname)) {
      event.respondWith(
        fetch(request).catch(() => new Response('Offline', { status: 503, statusText: 'Offline' }))
      );
      return;
    }
    event.respondWith(
      fetch(request)
        .then((res) => {
          const ct = res.headers.get('content-type') || '';
          if (res && res.ok && res.type === 'basic' && ct.includes('text/html')) {
            const copy = res.clone();
            event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.put('./index.html', copy)));
          }
          return res;
        })
        .catch(() =>
          caches
            .match('./index.html')
            .then((hit) => hit || new Response('Offline', { status: 503, statusText: 'Offline' }))
        )
    );
    return;
  }

  // Strip query string when matching static cache entries to avoid unbounded cache growth
  const cacheKey = new Request(url.origin + url.pathname);
  event.respondWith(
    caches.match(cacheKey).then((cached) => {
      const networkFetch = fetch(request)
        .then((res) => {
          if (res && res.ok && res.type === 'basic' && !url.search) {
            const copy = res.clone();
            event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.put(cacheKey, copy)));
          }
          return res;
        })
        .catch(() => cached || new Response('Offline', { status: 503, statusText: 'Offline' }));
      return cached || networkFetch;
    })
  );
});

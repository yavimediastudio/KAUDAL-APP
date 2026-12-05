const SHELL_CACHE = 'kaudal-shell-v3';
const FONT_CACHE = 'kaudal-fonts-v1';

const PRECACHE_URLS = [
  '/manifest.webmanifest',
  '/kaudal-logo.png',
  '/favicon-32x32.png',
  '/pwa-192x192.png',
  '/pwa-512x512.png',
  '/pwa-maskable-512x512.png',
  '/apple-touch-icon.png',
];

const BYPASS_HOST_FRAGMENTS = [
  'firestore.googleapis.com',
  'identitytoolkit.googleapis.com',
  'securetoken.googleapis.com',
  'firebaseinstallations.googleapis.com',
  'firebase',
  'binance.com',
  'binance.us',
  'googleapis.com/v1',
];

const DEV_PATH_PREFIXES = [
  '/@vite',
  '/@fs',
  '/@id',
  '/@react-refresh',
  '/src/',
  '/node_modules/',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .catch(() => undefined)
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== SHELL_CACHE && key !== FONT_CACHE)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // Never intercept API calls, auth endpoints, Firestore streams, or live crypto prices
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/__/')) return;
  if (BYPASS_HOST_FRAGMENTS.some((frag) => url.href.includes(frag))) return;

  // Never intercept Vite dev-server module endpoints
  if (DEV_PATH_PREFIXES.some((prefix) => url.pathname.startsWith(prefix))) {
    return;
  }

  // Cache-first for Google Fonts stylesheets & font files
  if (
    url.hostname === 'fonts.googleapis.com' ||
    url.hostname === 'fonts.gstatic.com'
  ) {
    event.respondWith(
      caches.open(FONT_CACHE).then(async (cache) => {
        const cached = await cache.match(request);
        if (cached) return cached;
        const response = await fetch(request);
        if (response && response.ok) {
          cache.put(request, response.clone()).catch(() => undefined);
        }
        return response;
      }),
    );
    return;
  }

  // Only handle same-origin requests from here
  if (url.origin !== self.location.origin) return;

  // Network-first with cached shell fallback for HTML navigations
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.ok) {
            const copy = response.clone();
            caches
              .open(SHELL_CACHE)
              .then((cache) => cache.put('/', copy))
              .catch(() => undefined);
          }
          return response;
        })
        .catch(async () => {
          const cached = await caches.match('/');
          return cached || Response.error();
        }),
    );
    return;
  }

  // Stale-while-revalidate for production hashed assets & static icons
  const isCacheableAsset =
    url.pathname.startsWith('/assets/') ||
    /\.(?:png|jpg|jpeg|svg|webp|woff2?|ico|webmanifest)$/i.test(url.pathname);

  if (isCacheableAsset) {
    event.respondWith(
      caches.open(SHELL_CACHE).then(async (cache) => {
        const cached = await cache.match(request);
        const networkPromise = fetch(request)
          .then((response) => {
            if (response && response.ok) {
              cache.put(request, response.clone()).catch(() => undefined);
            }
            return response;
          })
          .catch(() => undefined);

        return cached || (await networkPromise) || Response.error();
      }),
    );
  }
});

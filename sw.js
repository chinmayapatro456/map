/* sw.js — offline support for Bharat Map (v21).
 *
 * Strategies:
 *   data/**   cache-first            — boundaries, notes, questions, and district
 *                                      files load instantly offline after first visit.
 *   shell     stale-while-revalidate — HTML/CSS/JS open immediately from cache and
 *                                      update quietly in the background.
 *
 * Supports messages from pwa.js:
 *   'SKIP_WAITING'                — activate waiting worker immediately
 *   { type: 'CACHE_DATA', url }   — proactively cache an enabled thematic layer
 */

const VERSION = 'v29';
const SHELL = 'bm-shell-' + VERSION;
const DATA = 'bm-data-' + VERSION;
const KEEP = [SHELL, DATA];

const SHELL_FILES = [
  './',
  './index.html',
  './offline.html',
  './manifest.json',
  './404.html',
  './assets/css/style.css',
  './assets/css/quiz.css',
  './assets/css/study.css',
  './assets/css/mobile.css',
  './assets/js/app.js',
  './assets/js/fallback-map.js',
  './assets/js/router.js',
  './assets/js/config.js',
  './assets/js/state.js',
  './assets/js/layers.js',
  './assets/js/study-panel.js',
  './assets/js/world.js',
  './assets/js/world-physical.js',
  './assets/js/feature-card.js',
  './assets/js/thematic.js',
  './assets/js/search.js',
  './assets/js/tools.js',
  './assets/js/sources.js',
  './assets/js/legend.js',
  './assets/js/tour.js',
  './assets/js/upsc-layers.js',
  './assets/js/quiz.js',
  './assets/js/quiz-ui.js',
  './assets/js/pwa.js',
  './assets/js/a11y.js',
  './assets/js/basemap.js',
  './assets/js/commodity-groups.js',
  './assets/js/i18n.js',
  './data/meta/district-codes.json',
  './data/meta/feature-ids.json',
  './data/meta/catalog.json',
  './data/meta/indicators.json',
  './data/meta/categories.json',
  './data/meta/search-index.json',
  './data/meta/capitals.json',
  './data/meta/provenance.json',
  './data/meta/questions.json',
  './data/meta/borders.json',
  './data/notes/states-notes.json',
  './data/notes/features-notes.json',
  './data/india-states.geojson',
  './data/districts/_index.json',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(SHELL);
      await Promise.all(
        SHELL_FILES.map(async (url) => {
          try {
            const res = await fetch(url, { cache: 'reload' });
            if (res && res.ok) await cache.put(url, res.clone());
          } catch (err) {
            console.warn('sw: could not precache', url, err);
          }
        })
      );
      await self.skipWaiting();
    })()
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(
        names.filter((n) => n.startsWith('bm-') && !KEEP.includes(n)).map((n) => caches.delete(n))
      );
      await self.clients.claim();
    })()
  );
});

self.addEventListener('message', (event) => {
  const msg = event.data;
  if (msg === 'SKIP_WAITING') {
    self.skipWaiting();
    return;
  }
  if (msg && msg.type === 'CACHE_DATA' && msg.url) {
    event.waitUntil(
      caches.open(DATA).then((cache) =>
        fetch(msg.url).then((res) => (res && res.ok ? cache.put(msg.url, res) : null)).catch(() => null)
      )
    );
  }
});

async function cacheFirst(event, cacheName) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(event.request, { ignoreSearch: true });
  if (cached) return cached;

  const res = await fetch(event.request);
  if (res && res.ok) cache.put(event.request, res.clone()).catch(() => {});
  return res;
}

async function staleWhileRevalidate(event) {
  const cache = await caches.open(SHELL);
  const cached = await cache.match(event.request, { ignoreSearch: true });

  const network = fetch(event.request)
    .then((res) => {
      if (res && res.ok) cache.put(event.request, res.clone()).catch(() => {});
      return res;
    })
    .catch(() => null);

  if (cached) {
    event.waitUntil(network);
    return cached;
  }

  const fresh = await network;
  if (fresh) return fresh;

  if (event.request.mode === 'navigate') {
    const shell =
      (await cache.match('./index.html')) ||
      (await cache.match('./')) ||
      (await cache.match('./offline.html'));
    if (shell) return shell;
  }
  return Response.error();
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (url.pathname.includes('/data/')) {
    event.respondWith(cacheFirst(event, DATA));
    return;
  }
  event.respondWith(staleWhileRevalidate(event));
});

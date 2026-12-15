/* sw.js — offline support for Bharat Map.
 *
 * The atlas is a static GitHub Pages site, so everything it needs is already a
 * file on disk. Two strategies, chosen by what the file is:
 *
 *   data/**   cache-first            — boundaries, notes, questions and the
 *                                      district files never change within a
 *                                      build, and a revision session must not
 *                                      wait for the network to redraw a layer.
 *   everything else (HTML/CSS/JS)    stale-while-revalidate — the page opens
 *                                      instantly from cache and quietly picks
 *                                      up the new build on the next visit.
 *
 * Anything from another origin (MapLibre, Google Fonts, the basemap tiles) is
 * left alone: those hosts have their own caching, and a tile cache of India's
 * 3D relief would not fit in a phone's storage quota.
 *
 * Bump VERSION on every release. Old caches are dropped in `activate`.
 */

const VERSION = 'v12';
const SHELL = 'bm-shell-' + VERSION;
const DATA = 'bm-data-' + VERSION;
const KEEP = [SHELL, DATA];

/* The shell is small and known: fetch it at install so the very first offline
   visit still opens the atlas. Each file is cached on its own, so one missing
   file cannot fail the whole install. */
const SHELL_FILES = [
  './',
  './index.html',
  './manifest.json',
  './404.html',
  './assets/css/style.css',
  './assets/js/app.js',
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
  './assets/js/practice.js',
  './assets/js/progress.js',
  './assets/js/tour.js',
  './assets/js/upsc-layers.js',
  './data/meta/district-codes.json',
  './data/meta/feature-ids.json',
  './data/meta/questions.json',
  './data/meta/catalog.json',
  './data/meta/indicators.json',
  './data/meta/categories.json',
  './data/meta/search-index.json',
  './data/meta/capitals.json',
  './data/meta/provenance.json',
  './data/notes/states-notes.json',
  './data/meta/borders.json',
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
            /* a file that is not there yet must not fail the install */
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

/* data files are immutable within a build: serve from cache, fetch once */
async function cacheFirst(event, cacheName) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(event.request, { ignoreSearch: true });
  if (cached) return cached;

  const res = await fetch(event.request);
  if (res && res.ok) cache.put(event.request, res.clone()).catch(() => {});
  return res;
}

/* the shell changes with every build: answer from cache, refresh in the
   background so the next visit is current */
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

  /* offline and never cached: a navigation still gets the shell, so the atlas
     opens and says what is missing instead of showing the browser's error page */
  if (event.request.mode === 'navigate') {
    const shell = (await cache.match('./index.html')) || (await cache.match('./'));
    if (shell) return shell;
  }
  return Response.error();
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; /* CDN + tiles: leave alone */

  if (url.pathname.includes('/data/')) {
    event.respondWith(cacheFirst(event, DATA));
    return;
  }
  event.respondWith(staleWhileRevalidate(event));
});

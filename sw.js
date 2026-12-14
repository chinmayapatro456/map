/* ==========================================================================
   sw.js — service worker for Bharat Map.

   What it is for: an aspirant revises in a metro, a library or a hostel with
   bad connectivity. The atlas should open, draw India and show its notes
   without a network. It cannot redraw the *basemap* offline — tiles belong to
   OpenFreeMap and their usage policy is not a licence to hoard them — so the
   offline view is the atlas's own layers over a plain background, which is
   exactly what a paper atlas gives you.

   Strategy per request type:

     navigation            network first → cached page → offline.html
     same-origin CSS/JS    stale-while-revalidate
     same-origin data/     stale-while-revalidate
     versioned CDN library cache first (URL carries the version, so it is safe)
     basemap tiles/styles  network only — never cached, by policy
     everything else       network, with the cache as a fallback

   Bump CACHE_VERSION whenever a shell file changes; the old cache is dropped on
   activate and the new one fills on install.
   ========================================================================== */

const CACHE_VERSION = 'bharatmap-v1';
const SHELL_CACHE = CACHE_VERSION + '-shell';
const DATA_CACHE = CACHE_VERSION + '-data';
const VENDOR_CACHE = CACHE_VERSION + '-vendor';

/* The app shell: everything needed to render the page and its panels. */
const SHELL = [
  './',
  './index.html',
  './offline.html',
  './manifest.webmanifest',
  './404.html',
  './assets/css/style.css',
  './assets/css/mobile.css',
  './assets/js/app.js',
  './assets/js/config.js',
  './assets/js/state.js',
  './assets/js/layers.js',
  './assets/js/world.js',
  './assets/js/router.js',
  './assets/js/study-panel.js',
  './assets/js/search.js',
  './assets/js/tools.js',
  './assets/js/a11y.js',
  './assets/js/i18n.js',
  './assets/js/pwa.js',
  './assets/icons/icon.svg',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png',
  './assets/icons/apple-touch-icon-180.png',
];

/* The India view's data. Kept small on purpose: this is the boundary file, the
   notes, the indicators, the capitals, the district index and the search index —
   about 400 KB. Thematic layers load lazily and are cached on first use. */
const CORE_DATA = [
  './data/india-states.geojson',
  './data/meta/indicators.json',
  './data/meta/capitals.json',
  './data/meta/search-index.json',
  './data/notes/states-notes.json',
  './data/districts/_index.json',
];

/* Third-party code, cached by full versioned URL. */
const VENDOR = [
  'https://unpkg.com/maplibre-gl@6.22.0/dist/maplibre-gl.mjs',
  'https://unpkg.com/maplibre-gl@6.22.0/dist/maplibre-gl.css',
  'https://cdn.jsdelivr.net/npm/bharatmap@0.2.0/dist/bharatmap.iife.js',
];

/* Hosts whose responses are never cached: map tiles and styles (OpenFreeMap /
   OpenStreetMap policy), the DEM tiles, and analytics-free fonts. */
const NEVER_CACHE = [
  'tiles.openfreemap.org',
  's3.amazonaws.com', // AWS Terrain Tiles (the Geographical hillshade)
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const shell = await caches.open(SHELL_CACHE);
    /* addAll is all-or-nothing; one missing file would leave the app with no
       offline shell at all, so each file is added on its own. */
    await Promise.all(SHELL.map((url) => shell.add(new Request(url, { cache: 'reload' })).catch(() => {})));

    const data = await caches.open(DATA_CACHE);
    await Promise.all(CORE_DATA.map((url) => data.add(new Request(url, { cache: 'reload' })).catch(() => {})));

    const vendor = await caches.open(VENDOR_CACHE);
    await Promise.all(VENDOR.map((url) => vendor.add(new Request(url, { mode: 'cors' })).catch(() => {})));

    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keep = new Set([SHELL_CACHE, DATA_CACHE, VENDOR_CACHE]);
    const names = await caches.keys();
    await Promise.all(names.filter((n) => !keep.has(n)).map((n) => caches.delete(n)));
    await self.clients.claim();
  })());
});

/* A page can ask the waiting worker to take over, so an update applies on the
   next reload instead of the one after. */
self.addEventListener('message', (event) => {
  const data = event.data;
  if (data === 'SKIP_WAITING' || (data && data.type === 'SKIP_WAITING')) {
    self.skipWaiting();
    return;
  }
  /* a layer the user turned on, so the next offline session has it */
  if (data && data.type === 'CACHE_DATA' && typeof data.url === 'string') {
    event.waitUntil((async () => {
      const cache = await caches.open(DATA_CACHE);
      try {
        await cache.add(new Request(data.url, { cache: 'reload' }));
      } catch (err) {
        /* a layer that will not cache is not a failure worth reporting */
      }
    })());
  }
});

const isNeverCached = (url) => NEVER_CACHE.some((host) => url.hostname.endsWith(host));

async function staleWhileRevalidate(request, cacheName) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);
  const network = fetch(request)
    .then((response) => {
      if (response && response.ok && response.type !== 'opaque') cache.put(request, response.clone());
      return response;
    })
    .catch(() => null);
  return cached || (await network) || Response.error();
}

async function networkFirst(request, fallbackUrl) {
  const cache = await caches.open(SHELL_CACHE);
  try {
    const response = await fetch(request);
    if (response && response.ok) cache.put(request, response.clone());
    return response;
  } catch (err) {
    const cached = (await cache.match(request)) || (await cache.match(fallbackUrl || './index.html'));
    if (cached) return cached;
    return (await cache.match('./offline.html')) || Response.error();
  }
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  /* map tiles and styles: straight to the network, never stored */
  if (isNeverCached(url)) return;

  /* navigations: the page, or the offline page */
  if (request.mode === 'navigate') {
    event.respondWith(networkFirst(request, './index.html'));
    return;
  }

  const sameOrigin = url.origin === self.location.origin;

  if (sameOrigin && /\/data\//.test(url.pathname)) {
    event.respondWith(staleWhileRevalidate(request, DATA_CACHE));
    return;
  }

  if (sameOrigin && /\.(css|js|png|svg|webmanifest)$/.test(url.pathname)) {
    event.respondWith(staleWhileRevalidate(request, SHELL_CACHE));
    return;
  }

  /* versioned library URLs are immutable, so the cache is authoritative */
  if (!sameOrigin && /unpkg\.com|cdn\.jsdelivr\.net/.test(url.hostname)) {
    event.respondWith((async () => {
      const cache = await caches.open(VENDOR_CACHE);
      const cached = await cache.match(request);
      if (cached) return cached;
      try {
        const response = await fetch(request);
        if (response && response.ok) cache.put(request, response.clone());
        return response;
      } catch (err) {
        return cached || Response.error();
      }
    })());
    return;
  }

  /* anything else same-origin (404.html, docs) — cache as a fallback */
  if (sameOrigin) event.respondWith(staleWhileRevalidate(request, SHELL_CACHE));
});

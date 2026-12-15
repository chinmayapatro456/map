/* basemap.js — the sea and the land the atlas stands on, drawn from files this
   repository already ships.

   Why this exists. The tile basemap (OpenFreeMap) supplies the water, the
   neighbouring countries and their labels. When that host is slow, blocked or
   down, the atlas used to fall back to a flat colour: boundaries floating on a
   cream rectangle with no water and no neighbours — a wireframe, not a map.

   Two layers of defence, in this order:

     1. ALWAYS — a sea background plus land fill and coast stroke built from
        data/world/countries.geojson (241 countries, already in the repo). It is
        added first, under every atlas layer. Where the tile basemap loads, it
        covers this exactly and nothing changes; where it does not, the reader
        gets water, land and a coastline instead of a blank field.
     2. ONLY WHEN THE BASEMAP IS DOWN — neighbour-country labels (from the
        label_x / label_y the country file already carries) and the sea and gulf
        names from data/world/seas.geojson. Adding these unconditionally would
        double every label against the basemap's own.

   Nothing here is data invention: every coordinate is read from a shipped file,
   and the palette is per theme so the base never fights the map on top of it. */

import { app } from './state.js';

const LAND_URL = './data/world/countries.geojson';
const SEAS_URL = './data/world/seas.geojson';

/* sea and land per theme. The sea is what the page background is, so a slow
   first paint already reads as water rather than as a blank rectangle. */
const SEA = { atlas: '#cfe1f2', light: '#d9e7f4', dark: '#0b1520' };
const LAND = { atlas: '#f6efe2', light: '#f4f6f9', dark: '#161f2b' };
const COAST = { atlas: '#b9c6d4', light: '#c3cfdc', dark: '#2b3a4c' };
const NEIGHBOUR_INK = { atlas: '#7d8b9b', light: '#7d8b9b', dark: '#8fa3b8' };
const SEA_INK = { atlas: '#6f93b8', light: '#7ea3c6', dark: '#5d7f9f' };

/* countries whose names the draft shows at national framing; the rest are drawn
   only when the reader zooms out to the world view */
const INDIA_NEIGHBOURS = new Set([
  'PAK', 'AFG', 'CHN', 'NPL', 'BTN', 'BGD', 'MMR', 'LKA', 'MDV', 'TJK', 'KGZ', 'IND',
]);

let landCache = null;
let seaCache = null;

async function getLand() {
  if (landCache) return landCache;
  const res = await fetch(LAND_URL);
  if (!res.ok) throw new Error('land ' + res.status);
  landCache = await res.json();
  return landCache;
}

async function getSeas() {
  if (seaCache) return seaCache;
  const res = await fetch(SEAS_URL);
  if (!res.ok) throw new Error('seas ' + res.status);
  seaCache = await res.json();
  return seaCache;
}

/* one point per country, from the label_x / label_y the source file carries —
   the same trick the state labels use, so a big country is labelled inside its
   own landmass rather than at the centroid of a ring that may sit offshore */
function countryLabelPoints(land) {
  const features = [];
  const seen = new Set();
  (land.features || []).forEach((f) => {
    const p = f.properties || {};
    const x = Number(p.label_x);
    const y = Number(p.label_y);
    const name = p.name || p.name_long;
    if (!Number.isFinite(x) || !Number.isFinite(y) || !name) return;
    if (seen.has(name)) return;
    seen.add(name);
    features.push({
      type: 'Feature',
      properties: { name, iso3: p.iso3 || '', neighbour: INDIA_NEIGHBOURS.has(p.iso3) ? 1 : 0 },
      geometry: { type: 'Point', coordinates: [x, y] },
    });
  });
  return { type: 'FeatureCollection', features };
}

/* a sea name sits at the middle of its polygon's bounding box: the shipped
   marine polygons are large and irregular, so a centroid is often on land */
function seaLabelPoints(seas) {
  const features = [];
  (seas.features || []).forEach((f) => {
    const p = f.properties || {};
    const name = p.name || p.NAME || p.title;
    if (!name || !f.geometry) return;
    const coords = [];
    const walk = (c) => {
      if (typeof c[0] === 'number') coords.push(c);
      else c.forEach(walk);
    };
    walk(f.geometry.coordinates);
    if (!coords.length) return;
    const xs = coords.map((c) => c[0]);
    const ys = coords.map((c) => c[1]);
    const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
    const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
    /* a name belongs on a sea, not on the coast: the small gulfs and straits
       put their bounding-box centre on land (Mannar lands in Sri Lanka), so
       only bodies wide enough to hold a word get one */
    const spanX = Math.max(...xs) - Math.min(...xs);
    const spanY = Math.max(...ys) - Math.min(...ys);
    if (Math.max(spanX, spanY) < 5) return;
    features.push({
      type: 'Feature',
      properties: { name: String(name).toUpperCase() },
      geometry: { type: 'Point', coordinates: [cx, cy] },
    });
  });
  return { type: 'FeatureCollection', features };
}

/* the id of the first layer this module owns, so a re-entry can tell whether it
   has already run against the current style */
const BASE_LAYERS = ['base-land-fill', 'base-land-line', 'base-sea-label', 'base-country-label'];

function hasBase(map) {
  return !!map.getLayer('base-land-fill');
}

/* Add the base under whatever is already on the map. MapLibre appends, so the
   caller must run this before the atlas adds its own layers on `load`; on a
   style swap there is nothing under it yet and appending is already the bottom. */
export async function addBase(map, theme, opts = {}) {
  const degraded = !!opts.degraded;
  if (hasBase(map)) return;

  const t = SEA[theme] ? theme : 'atlas';

  /* the style's own background is the sea */
  if (map.getLayer('bm-background')) {
    map.setPaintProperty('bm-background', 'background-color', SEA[t]);
  }

  let land = null;
  try {
    land = await getLand();
  } catch (err) {
    console.warn('base map: land file unavailable', err);
  }

  if (land) {
    if (!map.getSource('base-land')) map.addSource('base-land', { type: 'geojson', data: land });
    if (!map.getLayer('base-land-fill')) {
      map.addLayer({
        id: 'base-land-fill',
        type: 'fill',
        source: 'base-land',
        paint: { 'fill-color': LAND[t], 'fill-opacity': 1 },
      });
    }
    if (!map.getLayer('base-land-line')) {
      map.addLayer({
        id: 'base-land-line',
        type: 'line',
        source: 'base-land',
        paint: { 'line-color': COAST[t], 'line-width': 0.7, 'line-opacity': 0.9 },
      });
    }
  }

  if (!degraded) return;

  /* --- below here: only when the tile basemap is unavailable --------------- */

  if (!map.getSource('base-country-pts')) {
    map.addSource('base-country-pts', {
      type: 'geojson',
      data: land ? countryLabelPoints(land) : { type: 'FeatureCollection', features: [] },
    });
  }
  if (!map.getLayer('base-country-label')) {
    map.addLayer({
      id: 'base-country-label',
      type: 'symbol',
      source: 'base-country-pts',
      layout: {
        'text-field': ['upcase', ['get', 'name']],
        'text-font': ['Noto Sans Regular'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 2, 9, 4, 10, 6, 12],
        'text-letter-spacing': 0.08,
        'text-max-width': 8,
        'text-padding': 6,
        'text-optional': true,
        /* a neighbour is named before a country on the far side of the world,
           which is the order an Indian reader needs them in */
        'symbol-sort-key': ['case', ['==', ['get', 'neighbour'], 1], 0, 1],
      },
      paint: {
        'text-color': NEIGHBOUR_INK[t],
        'text-halo-color': LAND[t],
        'text-halo-width': 1.1,
        'text-opacity': 0.95,
      },
    });
  }

  try {
    const seas = await getSeas();
    if (!map.getSource('base-sea-pts')) {
      map.addSource('base-sea-pts', { type: 'geojson', data: seaLabelPoints(seas) });
    }
    if (!map.getLayer('base-sea-label')) {
      map.addLayer({
        id: 'base-sea-label',
        type: 'symbol',
        source: 'base-sea-pts',
        layout: {
          'text-field': ['get', 'name'],
          'text-font': ['Noto Sans Regular'],
          'text-size': ['interpolate', ['linear'], ['zoom'], 2, 9, 5, 11],
          'text-letter-spacing': 0.22,
          'text-max-width': 9,
          'text-padding': 8,
          'text-optional': true,
        },
        paint: {
          'text-color': SEA_INK[t],
          'text-halo-color': SEA[t],
          'text-halo-width': 1.2,
          'text-opacity': 0.85,
        },
      });
    }
  } catch (err) {
    console.warn('base map: sea names unavailable', err);
  }
}

/* a theme swap rebuilds the style, so the base has to be put back. Called from
   app.js after setStyle; safe to call when the base is already there. */
export function reapply(map, theme, opts = {}) {
  if (!map) return Promise.resolve();
  if (map.isStyleLoaded && !map.isStyleLoaded()) {
    return new Promise((resolve) => {
      map.once('styledata', () => { addBase(map, theme, opts).then(resolve, resolve); });
    });
  }
  return addBase(map, theme, opts);
}

export { BASE_LAYERS };

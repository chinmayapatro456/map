/* state.js — the shared app object plus small helpers. No map imports here, so
   every module can read app without creating an import cycle. */

export const DEFAULT_LAYERS = {
  states: true,
  'state-labels': true,
  districts: true,
  capitals: false,
  rivers: false,
  highways: false,
  ranges: false,
  glaciers: false,
  parks: false,
  ramsar: false,
  unesco: false,
  passes: false,
  dams: false,
  reserves: false,
  ports: false,
  tropic: false,
  ist: false,
  graticule: false,
};

export const app = {
  map: null,
  statesGeo: null,
  index: [],
  notes: {},
  indicators: {},
  capitals: null,
  districtGeo: null,
  districtState: null,
  selectedId: null,
  hoverId: null,
  /* Atlas is the default: the warm parchment palette reads as a printed atlas,
     which is the point of the site. Light and Dark stay one click away. */
  theme: 'atlas',
  labelScale: 1,
  mode: 'explore',
  shade: 'none',
  layers: {
    states: true,
    'state-labels': true,
    districts: true,
    capitals: false,
    rivers: false,
    highways: false,
    ranges: false,
    glaciers: false,
    parks: false,
    ramsar: false,
    unesco: false,
    passes: false,
    dams: false,
    reserves: false,
    ports: false,
    tropic: false,
    ist: false,
    graticule: false,
  },
  measure: null,
  notesTool: null,
  relief: false,
  /* World mode: nothing is fetched until the tab is opened. */
  world: {
    geo: null,
    blocs: [],
    meta: null,
    metric: 'none',
    bloc: null,
    refs: [],
    iso: null,
    breaks: null,
    /* PHASE-5: world physical layers, all off until ticked */
    layers: {
      wplates: false,
      wseas: false,
      wdeserts: false,
      wislands: false,
      wcurrents: false,
      wstraits: false,
      wvolcanoes: false,
    },
    indicators: {},
    hdi: {},
  },
  /* filled in by app.js so layers.js and the panel can talk without importing
     each other */
  hooks: {},
};

export async function getJSON(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(url + ' → HTTP ' + res.status);
  return res.json();
}

export function bboxOf(geojson) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const walk = (c) => {
    if (typeof c[0] === 'number') {
      x0 = Math.min(x0, c[0]); y0 = Math.min(y0, c[1]);
      x1 = Math.max(x1, c[0]); y1 = Math.max(y1, c[1]);
      return;
    }
    c.forEach(walk);
  };
  const feats = geojson.type === 'FeatureCollection' ? geojson.features : [geojson];
  feats.forEach((f) => f.geometry && walk(f.geometry.coordinates));
  return [[x0, y0], [x1, y1]];
}

export function setStatus(text, isError) {
  const el = document.getElementById('status');
  if (!el) return;
  el.textContent = text || '';
  el.hidden = !text;
  el.classList.toggle('is-error', !!isError);
}

export function fmt(n) {
  if (n === null || n === undefined || Number.isNaN(n)) return '—';
  return Number(n).toLocaleString('en-IN');
}

/* Great-circle distance in km — used by the measure tool. */
export function haversine(a, b) {
  const R = 6371.0088;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(b[1] - a[1]);
  const dLon = toRad(b[0] - a[0]);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a[1])) * Math.cos(toRad(b[1])) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

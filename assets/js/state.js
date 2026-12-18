/* state.js — the shared app object plus small helpers. No map imports here, so
   every module can read app without creating an import cycle. */

export const DEFAULT_LAYERS = {
  states: true,
  'state-labels': true,
  districts: true,
  capitals: false,
  cities: false,
  'urban-areas': false,
  rivers: false,
  lakes: false,
  highways: false,
  'highways-sh': false,
  'highways-expressway': false,
  'highways-other': false,
  railways: false,
  airports: false,
  ranges: false,
  peaks: false,
  physiography: false,
  glaciers: false,
  coastline: false,
  maritime: false,
  parks: false,
  'national-parks': false,
  sanctuaries: false,
  ramsar: false,
  unesco: false,
  passes: false,
  dams: false,
  coalfields: false,
  'coal-blocks': false,
  'mineral-deposits': false,
  'critical-minerals': false,
  'coal-cil': false,
  'coal-scci': false,
  'coal-mmdr': false,
  'coal-cmsp': false,
  'coal-addl': false,
  'minerals-iron': false,
  'minerals-copper': false,
  'minerals-bauxite': false,
  'minerals-gold': false,
  'minerals-leadzinc': false,
  'minerals-manganese': false,
  'minerals-chromite': false,
  'minerals-other-metal': false,
  'minerals-diamond': false,
  'minerals-barite': false,
  'minerals-fluorite': false,
  'minerals-pyrite': false,
  'minerals-uranium': false,
  'minerals-rare-earth': false,
  'critical-copper': false,
  'critical-rare-earth': false,
  'critical-graphite': false,
  'critical-nickel': false,
  'critical-tungsten': false,
  'critical-potash': false,
  'critical-titanium': false,
  'critical-other': false,
  'hydrocarbon-blocks': false,
  soils: false,
  'climate-zones': false,
  'power-plants': false,
  'intl-borders': false,
  tropic: false,
  ist: false,
  graticule: false,
};

export const app = {
  map: null,
  /* 'gl' — MapLibre draws with the GPU; '2d' — assets/js/fallback-map.js draws
     the same layers on a canvas because this browser has no WebGL2 */
  engine: 'gl',
  statesGeo: null,
  index: [],
  notes: {},
  /* PHASE-2: district study notes, keyed by dt_code (data/notes/districts-notes.json) */
  districtNotes: {},
  featureNotes: null,
  /* the state/UT and country border register (data/meta/borders.json) */
  borders: null,
  indicators: {},
  categories: {},
  catalog: { maps: [] },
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
  /* the thematic map painted on the state polygons, or null */
  activeMap: null,
  sitesActive: [],
  lastDossier: null,
  shade: 'none',
  shadeKind: 'none',
  categoryKey: null,
  categoryClasses: null,
  layers: { ...DEFAULT_LAYERS },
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
  /* PHASE-1 / PHASE-6: set by quiz-ui.js and study.js. Kept on `app` so the
     panel modules and the hooks in app.js can reach each other without an
     import cycle. */
  quiz: null,
  studio: null,
  /* feature flags: a phase can be merged dark and switched on here */
  features: { quiz: true, study: true, news: true },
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

/* ---------------------------------------------------- thematic map helpers */
/* the Explore drawer's own two series, used when nothing else is painted */
const FALLBACK_MAP = { kind: 'numeric', key: 'area_km2', title: 'Mapped area', unit: 'km²' };
const currentMap = () => app.activeMap || FALLBACK_MAP;
/* what the drawer should call the series it is showing */
export const effectiveMap = currentMap;

/* which value does a state carry for the map currently painted? */
export function valueOf(stCode) {
  const m = currentMap();
  if (!m) return null;
  if (m.kind === 'numeric') {
    const rec = app.indicators[stCode] || {};
    return typeof rec[m.key] === 'number' ? rec[m.key] : null;
  }
  if (m.kind === 'category') {
    const rec = app.categories[stCode] || {};
    return typeof rec[m.key] === 'string' ? rec[m.key] : null;
  }
  return null;
}

export function labelOf(stCode) {
  const m = currentMap();
  const v = valueOf(stCode);
  if (v === null) return '—';
  if (!m || m.kind === 'category') return String(v);
  return Number(v).toLocaleString('en-IN', { maximumFractionDigits: 2 });
}

/* every state/UT that has a value for the active map, best first */
export function ranking() {
  const rows = app.index
    .map((e) => ({ code: e.st_code, name: e.name, value: valueOf(e.st_code) }))
    .filter((r) => r.value !== null && r.value !== undefined);
  if (currentMap().kind === 'category') {
    rows.sort((a, b) => String(a.value).localeCompare(String(b.value)) || a.name.localeCompare(b.name));
  } else {
    rows.sort((a, b) => b.value - a.value);
  }
  return rows;
}

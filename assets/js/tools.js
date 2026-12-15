/* tools.js — measure distance and the notes overlay. Both are pure client-side;
   nothing is uploaded and nothing is stored on a server.

   Notes mode is a focus mode: entering it locks the map, hides the chrome and
   puts a pill on top, so a stylus or a finger draws instead of panning. */

import * as maplibregl from 'https://unpkg.com/maplibre-gl@6.22.0/dist/maplibre-gl.mjs';
import { DATA } from './config.js';
import { app, haversine, setStatus, getJSON } from './state.js';
import * as layers from './layers.js';

/* ------------------------------------------------------------------ measure */
const M = { active: false, points: [], markers: [], total: 0 };
app.measure = M;

const emptyFC = () => ({ type: 'FeatureCollection', features: [] });

function measureData() {
  const feats = [];
  if (M.points.length > 1) {
    feats.push({
      type: 'Feature',
      properties: {},
      geometry: { type: 'LineString', coordinates: M.points },
    });
  }
  M.points.forEach((p, i) =>
    feats.push({
      type: 'Feature',
      properties: { i: i + 1 },
      geometry: { type: 'Point', coordinates: p },
    })
  );
  return { type: 'FeatureCollection', features: feats };
}

function ensureMeasureLayers() {
  const m = app.map;
  const P = app.theme === 'dark' ? '#2dd4bf' : app.theme === 'atlas' ? '#9a5b18' : '#0f766e';
  if (!m.getSource('measure')) {
    m.addSource('measure', { type: 'geojson', data: emptyFC() });
  }
  if (!m.getLayer('measure-line')) {
    m.addLayer({
      id: 'measure-line',
      type: 'line',
      source: 'measure',
      filter: ['==', ['geometry-type'], 'LineString'],
      paint: { 'line-color': P, 'line-width': 2, 'line-dasharray': [1.6, 1.2] },
    });
  }
  if (!m.getLayer('measure-dots')) {
    m.addLayer({
      id: 'measure-dots',
      type: 'circle',
      source: 'measure',
      filter: ['==', ['geometry-type'], 'Point'],
      paint: {
        'circle-radius': 5,
        'circle-color': P,
        'circle-stroke-color': '#ffffff',
        'circle-stroke-width': 2,
      },
    });
  }
}

function drawMeasure() {
  const m = app.map;
  if (!m || !m.getSource('measure')) return;
  m.getSource('measure').setData(measureData());
  M.total = 0;
  for (let i = 1; i < M.points.length; i++) {
    M.total += haversine(M.points[i - 1], M.points[i]);
  }
  if (!M.points.length) {
    setStatus('');
    return;
  }
  setStatus(
    'Measure: ' + M.total.toFixed(1) + ' km over ' + M.points.length + ' point' +
    (M.points.length === 1 ? '' : 's') + ' — click to add, Esc to finish'
  );
}

function onMeasureClick(e) {
  if (!M.active) return;
  M.points.push([e.lngLat.lng, e.lngLat.lat]);
  ensureMeasureLayers();
  drawMeasure();
}

export function toggleMeasure(force) {
  const m = app.map;
  M.active = force === undefined ? !M.active : force;
  const btn = document.getElementById('btn-measure');
  if (btn) btn.classList.toggle('is-active', M.active);

  if (M.active) {
    ensureMeasureLayers();
    m.getCanvas().style.cursor = 'crosshair';
    m.doubleClickZoom.disable();
    m.on('click', onMeasureClick);
    setStatus('Measure: click two or more points on the map. Esc to finish.');
  } else {
    m.off('click', onMeasureClick);
    m.doubleClickZoom.enable();
    m.getCanvas().style.cursor = '';
    M.points = [];
    M.markers.forEach((mk) => mk.remove());
    M.markers = [];
    if (m.getSource('measure')) m.getSource('measure').setData(emptyFC());
    setStatus('');
  }
  return M.active;
}

/* -------------------------------------------------------------------- notes */
const N = {
  active: false,
  tool: 'pen',
  color: '#e11d48',
  size: 3,
  pattern: 'solid',
  strokes: [],
  redo: [],
  current: null,
};

const SWATCHES = [
  '#e11d48', '#b91c1c', '#c2410c', '#a16207',
  '#15803d', '#0f766e', '#1d4ed8', '#7c3aed',
];
const SIZES = [
  { label: 'S', value: 2 },
  { label: 'M', value: 3 },
  { label: 'L', value: 6 },
  { label: 'XL', value: 10 },
];
const PATTERNS = [
  { key: 'solid', label: 'Solid', dash: null },
  { key: 'dashed', label: 'Dashed', dash: [3, 2] },
  { key: 'dotted', label: 'Dotted', dash: [0.1, 2] },
  { key: 'dashdot', label: 'Dash-dot', dash: [4, 2, 0.1, 2] },
];

const canvas = () => document.getElementById('notes-canvas');

function sizeCanvas() {
  const c = canvas();
  if (!c) return;
  const dpr = window.devicePixelRatio || 1;
  const w = window.innerWidth;
  const h = window.innerHeight;
  c.style.width = w + 'px';
  c.style.height = h + 'px';
  c.width = Math.round(w * dpr);
  c.height = Math.round(h * dpr);
  const ctx = c.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  redraw();
}

function strokeStyleFor(ctx, s) {
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (s.tool === 'eraser') {
    ctx.globalCompositeOperation = 'destination-out';
    ctx.strokeStyle = 'rgba(0,0,0,1)';
    ctx.lineWidth = s.size * 3;
    ctx.globalAlpha = 1;
    ctx.setLineDash([]);
    return;
  }
  ctx.globalCompositeOperation = 'source-over';
  ctx.strokeStyle = s.color;
  ctx.lineWidth = s.tool === 'highlighter' ? s.size * 4 : s.size;
  ctx.globalAlpha = s.tool === 'highlighter' ? 0.32 : 1;
  const pattern = PATTERNS.find((p) => p.key === s.pattern) || PATTERNS[0];
  /* dash lengths scale with the stroke so a thin line does not become a mess */
  ctx.setLineDash(pattern.dash ? pattern.dash.map((d) => d * Math.max(2, ctx.lineWidth)) : []);
}

function redraw() {
  const c = canvas();
  if (!c) return;
  const ctx = c.getContext('2d');
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, c.width, c.height);
  ctx.restore();
  N.strokes.forEach((s) => paintStroke(ctx, s));
}

function paintStroke(ctx, s) {
  if (!s.points.length) return;
  ctx.save();
  strokeStyleFor(ctx, s);
  ctx.beginPath();
  ctx.moveTo(s.points[0].x, s.points[0].y);
  if (s.points.length === 1) {
    ctx.lineTo(s.points[0].x + 0.1, s.points[0].y + 0.1);
  } else {
    for (let i = 1; i < s.points.length; i++) ctx.lineTo(s.points[i].x, s.points[i].y);
  }
  ctx.stroke();
  ctx.restore();
}

function pointerPos(e) {
  const r = canvas().getBoundingClientRect();
  return { x: e.clientX - r.left, y: e.clientY - r.top };
}

function bindNotesCanvas() {
  const c = canvas();
  if (c.__bound) return;
  c.addEventListener('pointerdown', (e) => {
    if (!N.active) return;
    c.setPointerCapture(e.pointerId);
    N.redo = [];
    N.current = {
      tool: N.tool,
      color: N.color,
      size: N.size,
      pattern: N.pattern,
      points: [pointerPos(e)],
    };
    N.strokes.push(N.current);
    redraw();
  });
  c.addEventListener('pointermove', (e) => {
    if (!N.active || !N.current) return;
    N.current.points.push(pointerPos(e));
    redraw();
  });
  const end = () => { N.current = null; };
  c.addEventListener('pointerup', end);
  c.addEventListener('pointercancel', end);
  c.__bound = true;
}

/* The map stops listening while the pen is out. What was disabled before Notes
   was opened is remembered and put back, so leaving Notes cannot switch a
   control back on that the reader had turned off, and a handler MapLibre has
   not built yet is skipped instead of throwing. */
const PAN_HANDLERS = [
  'dragPan', 'dragRotate', 'pitchWithRotate', 'scrollZoom', 'doubleClickZoom',
  'touchZoomRotate', 'touchPitch', 'boxZoom', 'keyboard', 'cooperativeGestures',
];
let lockedHandlers = null;

function lockMap(lock) {
  const m = app.map;
  if (!m) return;
  if (lock) {
    lockedHandlers = new Map();
    PAN_HANDLERS.forEach((h) => {
      const handler = m[h];
      if (!handler) return;
      const wasOn = typeof handler.isEnabled === 'function' ? handler.isEnabled() : true;
      lockedHandlers.set(h, wasOn);
      try {
        handler.disable();
      } catch (err) {
        /* a handler the style has not built yet */
      }
    });
    return;
  }
  if (lockedHandlers) {
    lockedHandlers.forEach((wasOn, h) => {
      const handler = m[h];
      if (!handler || !wasOn) return;
      try {
        handler.enable();
      } catch (err) {
        /* nothing to restore */
      }
    });
    lockedHandlers = null;
  }
  if (m.getCanvas()) m.getCanvas().style.cursor = '';
}

/* The bar carried four fixed sizes and no way to fold it away, so a stylus user
   who wanted 4 px had 3 or 6, and the bar sat over the drawing. The slider sets
   any width from 1 to 24 and the chevron folds the bar to a single pill. */
function wireNotesBar() {
  const bar = document.getElementById('notes-bar');
  if (!bar || bar.__wired) return;
  const slider = document.getElementById('notes-size');
  const readout = document.getElementById('notes-size-out');
  const sync = (v) => {
    const size = Math.max(1, Math.min(24, Number(v) || 3));
    N.size = size;
    if (readout) readout.textContent = size + ' px';
    if (slider) slider.value = String(size);
    bar.querySelectorAll('[data-size]').forEach((b) => {
      b.classList.toggle('is-active', Number(b.dataset.size) === size);
    });
  };
  if (slider) slider.addEventListener('input', () => sync(slider.value));
  bar.querySelectorAll('[data-size]').forEach((b) => {
    b.addEventListener('click', () => sync(b.dataset.size));
  });
  sync(N.size);

  const fold = document.getElementById('notes-fold');
  if (fold) {
    fold.addEventListener('click', () => {
      const folded = bar.classList.toggle('is-folded');
      fold.setAttribute('aria-expanded', String(!folded));
      fold.title = folded ? 'Show the pen controls' : 'Hide the pen controls';
      sizeCanvas();
    });
  }
  bar.__wired = true;
}

export function toggleNotes(force) {
  N.active = force === undefined ? !N.active : force;
  const c = canvas();
  const bar = document.getElementById('notes-bar');
  const btn = document.getElementById('btn-notes');
  const pill = document.getElementById('notes-pill');
  if (btn) btn.classList.toggle('is-active', N.active);

  if (N.active) {
    if (M.active) toggleMeasure(false);
    document.body.classList.add('is-notes-mode');
    c.hidden = false;
    bar.hidden = false;
    if (pill) pill.hidden = false;
    bindNotesCanvas();
    wireNotesBar();
    sizeCanvas();
    lockMap(true);
    setStatus('');
  } else {
    document.body.classList.remove('is-notes-mode');
    c.hidden = true;
    bar.hidden = true;
    if (pill) pill.hidden = true;
    lockMap(false);
    setStatus('');
  }
  return N.active;
}

export function notesCanvas() {
  const c = canvas();
  return c && !c.hidden ? c : null;
}

/* --------------------------------------------------------- blank / blind map */
/* A blind map is the oldest revision tool there is: the outline and nothing else, so
   the aspirant has to supply the names. Everything here is reversible — the previous
   visibility of every layer touched is stored and put back. */
const BLANK = { on: false, saved: new Map(), bound: false };

/* our own text layers: names of states, districts, rivers, ranges, parks, capitals */
const OUR_TEXT_LAYERS = [
  'states-label',
  'districts-label',
  'rivers-label',
  'rivers-label-pt',
  'ranges-label',
  'capitals-label',
  'sites-label',
  'world-ref-label',
];

/* the fills that carry a choropleth or a category, not the outline */
const THEMATIC_FILLS = [
  'states-fill',
  'districts-fill',
  'ranges-fill',
  'parks-fill',
  'ramsar-fill',
  'glaciers-fill',
  'world-fill',
  'world-bloc-fill',
];

function hideForBlank(m) {
  const remember = (id) => {
    if (!m.getLayer(id) || BLANK.saved.has(id)) return;
    const vis = (m.getLayoutProperty(id, 'visibility') || 'visible') === 'none' ? 'none' : 'visible';
    BLANK.saved.set(id, vis);
  };
  /* every basemap label — place names, road shields, water names */
  const style = m.getStyle();
  if (style && style.layers) {
    style.layers.forEach((l) => {
      if (l.type !== 'symbol') return;
      if (OUR_TEXT_LAYERS.includes(l.id)) return;
      remember(l.id);
      try {
        m.setLayoutProperty(l.id, 'visibility', 'none');
      } catch {}
    });
  }
  OUR_TEXT_LAYERS.forEach((id) => {
    if (!m.getLayer(id)) return;
    remember(id);
    try {
      m.setLayoutProperty(id, 'visibility', 'none');
    } catch {}
  });
  THEMATIC_FILLS.forEach((id) => {
    if (!m.getLayer(id)) return;
    remember(id);
    try {
      m.setLayoutProperty(id, 'visibility', 'none');
    } catch {}
  });
}

function restoreFromBlank(m) {
  BLANK.saved.forEach((vis, id) => {
    if (!m.getLayer(id)) return;
    try {
      m.setLayoutProperty(id, 'visibility', vis);
    } catch {}
  });
  BLANK.saved.clear();
  /* the layer drawer owns the India overlays; let it re-assert what is ticked */
  if (layers && layers.applyVisibility) layers.applyVisibility();
}

/**
 * Hide every label, every place name and every thematic fill, leaving the outline.
 * @param {object} [map] the MapLibre map (defaults to app.map)
 * @param {boolean} [enabled] force on/off instead of toggling
 * @returns {boolean} whether the blind map is now on
 */
/* Hold Space while self-testing: the names come back for as long as the key is
   down, then vanish again. BLANK.on never changes, so letting go restores the
   drill exactly as it was. */
export function peekBlank(map, on) {
  const m = map || app.map;
  if (!m || !BLANK.on) return;
  if (on) {
    BLANK.saved.forEach((vis, id) => {
      if (!m.getLayer(id)) return;
      try {
        m.setLayoutProperty(id, 'visibility', 'visible');
      } catch (err) {
        /* a layer removed by a theme swap: nothing to show */
      }
    });
    document.body.classList.add('is-peeking');
  } else {
    document.body.classList.remove('is-peeking');
    hideForBlank(m);
  }
}

export function toggleBlankMap(map, enabled) {
  const m = map || app.map;
  if (!m) return false;
  BLANK.on = enabled === undefined ? !BLANK.on : !!enabled;

  if (!BLANK.bound) {
    /* a theme switch reloads the style, which rebuilds every layer: re-apply */
    m.on('style.load', () => {
      if (BLANK.on) {
        BLANK.saved.clear();
        hideForBlank(m);
      }
    });
    BLANK.bound = true;
  }

  if (BLANK.on) hideForBlank(m);
  else restoreFromBlank(m);

  document.body.classList.toggle('is-blind-map', BLANK.on);
  const btn = document.getElementById('btn-blank-map');
  if (btn) {
    btn.classList.toggle('is-active', BLANK.on);
    btn.setAttribute('aria-pressed', String(BLANK.on));
  }
  setStatus(
    BLANK.on
      ? 'Blind map on — every name is hidden. Test yourself, then press the button again.'
      : ''
  );
  return BLANK.on;
}

export const blankMapOn = () => BLANK.on;

/* ------------------------------------------------- printable outline / sheet */
/* A4 at 200 dpi: big enough to print and to write on, small enough for a phone. */
const SHEET = { w: 1654, h: 2339, pad: 120 };
const INDIA_BOX = [67.0, 6.5, 97.5, 37.6];

function mercator(lat) {
  const l = Math.max(-85, Math.min(85, lat));
  return Math.log(Math.tan(Math.PI / 4 + (l * Math.PI) / 360));
}

function makeProjection(box, w, h, pad) {
  const [west, south, east, north] = box;
  const x0 = west;
  const x1 = east;
  const y0 = mercator(south);
  const y1 = mercator(north);
  const scale = Math.min((w - 2 * pad) / (x1 - x0), (h - 2 * pad) / (y1 - y0));
  const ox = pad + ((w - 2 * pad) - (x1 - x0) * scale) / 2;
  const oy = pad + ((h - 2 * pad) - (y1 - y0) * scale) / 2;
  return {
    scale,
    project: (lon, lat) => [ox + (lon - x0) * scale, oy + (y1 - mercator(lat)) * scale],
    unproject: (px, py) => [x0 + (px - ox) / scale, invMercator(y1 - (py - oy) / scale)],
    extent: { left: ox, right: ox + (x1 - x0) * scale, top: oy, bottom: oy + (y1 - y0) * scale },
  };
}

function invMercator(y) {
  return ((2 * Math.atan(Math.exp(y)) - Math.PI / 2) * 180) / Math.PI;
}

function ringsOf(geom) {
  if (!geom) return [];
  if (geom.type === 'Polygon') return geom.coordinates;
  if (geom.type === 'MultiPolygon') return geom.coordinates.reduce((a, p) => a.concat(p), []);
  return [];
}

/* Everything the sheet is made of, in page pixels. Both the PNG and the SVG render
   from this, so the two exports can never drift apart. */
function buildSheet(opts) {
  const { width = SHEET.w, height = SHEET.h, pad = SHEET.pad } = opts || {};
  const showTropic = opts && opts.tropic !== false;
  const showIst = opts && opts.ist !== false;
  const proj = makeProjection(INDIA_BOX, width, height, pad);
  const borders = [];

  ((app.statesGeo && app.statesGeo.features) || []).forEach((f) => {
    ringsOf(f.geometry).forEach((ring) => {
      const pts = [];
      ring.forEach((c) => {
        const p = proj.project(c[0], c[1]);
        const last = pts[pts.length - 1];
        if (last && Math.abs(last[0] - p[0]) < 0.7 && Math.abs(last[1] - p[1]) < 0.7) return;
        pts.push(p);
      });
      if (pts.length > 2) borders.push(pts);
    });
  });

  const guides = [];
  const texts = [];
  const ink = [];

  if (showTropic) {
    const y = proj.project(80, 23.5)[1];
    guides.push({
      pts: [
        [proj.extent.left - 30, y],
        [proj.extent.right + 30, y],
      ],
      dash: [10, 7],
      color: '#b45309',
      label: 'Tropic of Cancer · 23.5°N',
      labelAt: [proj.extent.right + 34, y + 4],
    });
  }
  if (showIst) {
    const x = proj.project(82.5, 22)[0];
    guides.push({
      pts: [
        [x, proj.extent.top - 30],
        [x, proj.extent.bottom + 30],
      ],
      dash: [10, 7],
      color: '#0f766e',
      label: '82.5°E · IST meridian',
      labelAt: [x + 8, proj.extent.bottom + 46],
    });
  }

  /* the aspirant's own ink, re-projected from the screen onto the sheet */
  if (opts && opts.ink !== false && N.strokes.length && app.map) {
    N.strokes.forEach((s) => {
      const pts = [];
      s.points.forEach((p) => {
        let ll = null;
        try {
          ll = app.map.unproject([p.x, p.y]);
        } catch {
          ll = null;
        }
        if (!ll) return;
        pts.push(proj.project(ll.lng, ll.lat));
      });
      if (pts.length) ink.push({ pts, color: s.color || '#e11d48', width: Math.max(1.4, (s.size || 3) * 1.1) });
    });
  }

  /* scale bar: a round distance that fits a quarter of the sheet */
  const kmPerDegLon = 111.32 * Math.cos((22 * Math.PI) / 180);
  const pxPerKm = (proj.project(81, 22)[0] - proj.project(80, 22)[0]) / kmPerDegLon;
  const choices = [100, 200, 250, 500, 1000, 1500];
  const maxPx = width * 0.26;
  let barKm = choices[0];
  choices.forEach((k) => {
    if (k * pxPerKm <= maxPx) barKm = k;
  });
  const scalebar = {
    x: pad * 0.62,
    y: height - pad * 0.72,
    px: barKm * pxPerKm,
    label: barKm.toLocaleString('en-IN') + ' km',
  };

  const arrow = { x: width - pad * 0.72, y: pad * 0.66, size: 34 };

  texts.push({
    x: pad * 0.62,
    y: pad * 0.55,
    text: 'India — outline practice sheet',
    size: 34,
    weight: '600',
    color: '#111827',
    anchor: 'start',
  });
  texts.push({
    x: pad * 0.62,
    y: pad * 0.55 + 30,
    text:
      'Blank base map for Mains and Geography Optional answer practice' +
      (showTropic || showIst ? ' · ' + [showTropic ? 'Tropic of Cancer' : '', showIst ? '82.5°E' : ''].filter(Boolean).join(' and ') : ''),
    size: 17,
    weight: '400',
    color: '#4b5563',
    anchor: 'start',
  });
  texts.push({
    x: pad * 0.62,
    y: height - pad * 0.34,
    text: 'Bharat Map · boundaries from open data, not an authoritative depiction. Not for navigation.',
    size: 15,
    weight: '400',
    color: '#6b7280',
    anchor: 'start',
  });

  return { width, height, borders, guides, ink, texts, scalebar, arrow, proj };
}

function sheetToCanvas(sheet) {
  const c = document.createElement('canvas');
  c.width = sheet.width;
  c.height = sheet.height;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  ctx.strokeStyle = '#1f2937';
  ctx.lineWidth = 1.6;
  sheet.borders.forEach((pts) => {
    ctx.beginPath();
    pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
    ctx.stroke();
  });

  sheet.guides.forEach((g) => {
    ctx.save();
    ctx.setLineDash(g.dash || []);
    ctx.strokeStyle = g.color;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(g.pts[0][0], g.pts[0][1]);
    ctx.lineTo(g.pts[1][0], g.pts[1][1]);
    ctx.stroke();
    ctx.restore();
    ctx.fillStyle = g.color;
    ctx.font = '400 15px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(g.label, g.labelAt[0], g.labelAt[1]);
  });

  sheet.ink.forEach((s) => {
    ctx.strokeStyle = s.color;
    ctx.lineWidth = s.width;
    ctx.beginPath();
    s.pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
    if (s.pts.length === 1) ctx.lineTo(s.pts[0][0] + 0.1, s.pts[0][1] + 0.1);
    ctx.stroke();
  });

  sheet.texts.forEach((t) => {
    ctx.fillStyle = t.color;
    ctx.font = t.weight + ' ' + t.size + 'px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
    ctx.textAlign = t.anchor || 'left';
    ctx.fillText(t.text, t.x, t.y);
  });

  /* north arrow */
  const a = sheet.arrow;
  ctx.fillStyle = '#111827';
  ctx.beginPath();
  ctx.moveTo(a.x, a.y - a.size);
  ctx.lineTo(a.x - a.size * 0.38, a.y + a.size * 0.42);
  ctx.lineTo(a.x, a.y + a.size * 0.14);
  ctx.lineTo(a.x + a.size * 0.38, a.y + a.size * 0.42);
  ctx.closePath();
  ctx.fill();
  ctx.font = '600 18px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('N', a.x, a.y + a.size * 0.95);

  /* scale bar */
  const sb = sheet.scalebar;
  ctx.strokeStyle = '#111827';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(sb.x, sb.y);
  ctx.lineTo(sb.x + sb.px, sb.y);
  ctx.moveTo(sb.x, sb.y - 6);
  ctx.lineTo(sb.x, sb.y + 6);
  ctx.moveTo(sb.x + sb.px, sb.y - 6);
  ctx.lineTo(sb.x + sb.px, sb.y + 6);
  ctx.stroke();
  ctx.fillStyle = '#111827';
  ctx.font = '500 16px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(sb.label, sb.x, sb.y - 14);

  return c;
}

function sheetToSVG(sheet) {
  const esc2 = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
  const path = (pts) =>
    pts.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' ');
  const out = [];
  out.push(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${sheet.width}" height="${sheet.height}" viewBox="0 0 ${sheet.width} ${sheet.height}">`
  );
  out.push(`<rect width="100%" height="100%" fill="#ffffff"/>`);
  out.push('<g fill="none" stroke="#1f2937" stroke-width="1.6" stroke-linejoin="round">');
  sheet.borders.forEach((pts) => out.push(`<path d="${path(pts)}"/>`));
  out.push('</g>');
  sheet.guides.forEach((g) => {
    out.push(
      `<line x1="${g.pts[0][0].toFixed(1)}" y1="${g.pts[0][1].toFixed(1)}" x2="${g.pts[1][0].toFixed(
        1
      )}" y2="${g.pts[1][1].toFixed(1)}" stroke="${g.color}" stroke-width="1.4" stroke-dasharray="${(
        g.dash || []
      ).join(' ')}"/>`
    );
    out.push(
      `<text x="${g.labelAt[0].toFixed(1)}" y="${g.labelAt[1].toFixed(1)}" font-size="15" fill="${
        g.color
      }" font-family="system-ui, sans-serif">${esc2(g.label)}</text>`
    );
  });
  sheet.ink.forEach((s) => {
    out.push(
      `<path d="${path(s.pts)}" fill="none" stroke="${s.color}" stroke-width="${s.width.toFixed(
        1
      )}" stroke-linecap="round" stroke-linejoin="round"/>`
    );
  });
  sheet.texts.forEach((t) => {
    out.push(
      `<text x="${t.x.toFixed(1)}" y="${t.y.toFixed(1)}" font-size="${t.size}" font-weight="${
        t.weight
      }" fill="${t.color}" font-family="system-ui, sans-serif" text-anchor="${
        t.anchor === 'middle' ? 'middle' : 'start'
      }">${esc2(t.text)}</text>`
    );
  });
  const a = sheet.arrow;
  out.push(
    `<path d="M${a.x} ${a.y - a.size} L${a.x - a.size * 0.38} ${a.y + a.size * 0.42} L${a.x} ${
      a.y + a.size * 0.14
    } L${a.x + a.size * 0.38} ${a.y + a.size * 0.42} Z" fill="#111827"/>`
  );
  out.push(
    `<text x="${a.x}" y="${(a.y + a.size * 0.95).toFixed(1)}" font-size="18" font-weight="600" fill="#111827" text-anchor="middle" font-family="system-ui, sans-serif">N</text>`
  );
  const sb = sheet.scalebar;
  out.push(
    `<g stroke="#111827" stroke-width="2.4"><line x1="${sb.x}" y1="${sb.y}" x2="${(sb.x + sb.px).toFixed(
      1
    )}" y2="${sb.y}"/><line x1="${sb.x}" y1="${sb.y - 6}" x2="${sb.x}" y2="${sb.y + 6}"/><line x1="${(
      sb.x + sb.px
    ).toFixed(1)}" y1="${sb.y - 6}" x2="${(sb.x + sb.px).toFixed(1)}" y2="${sb.y + 6}"/></g>`
  );
  out.push(
    `<text x="${sb.x}" y="${sb.y - 14}" font-size="16" font-weight="500" fill="#111827" font-family="system-ui, sans-serif">${esc2(
      sb.label
    )}</text>`
  );
  out.push('</svg>');
  return out.join('\n');
}

function download(name, blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/**
 * Export a printable outline map: clean borders, optional Tropic of Cancer and IST
 * meridian, north arrow, scale bar, and the aspirant's own ink strokes.
 * @param {object} [opts] { format: 'png'|'svg', tropic, ist, ink }
 */
export function exportOutlineMap(opts = {}) {
  const format = opts.format === 'svg' ? 'svg' : 'png';
  if (!app.statesGeo) {
    setStatus('The boundary file is still loading — try again in a moment.', true);
    setTimeout(() => setStatus(''), 3200);
    return;
  }
  const sheet = buildSheet(opts);
  if (format === 'svg') {
    download('bharat-map-outline.svg', new Blob([sheetToSVG(sheet)], { type: 'image/svg+xml' }));
  } else {
    const c = sheetToCanvas(sheet);
    c.toBlob((blob) => {
      if (blob) download('bharat-map-outline.png', blob);
    }, 'image/png');
  }
  setStatus('Outline sheet exported — ' + (format === 'svg' ? 'SVG' : 'PNG, A4 at 200 dpi') + '.');
  setTimeout(() => setStatus(''), 3200);
}

/* ------------------------------------------------------ border & neighbour */
const BI = { active: false, data: null, loading: null, code: null, iso: null };

async function borders() {
  if (BI.data) return BI.data;
  if (!BI.loading) {
    BI.loading = getJSON(DATA + '/meta/borders.json').catch((err) => {
      console.error('borders.json', err);
      BI.loading = null;
      throw err;
    });
  }
  BI.data = await BI.loading;
  return BI.data;
}

const accent = () =>
  getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#0f766e';

const esc = (s) =>
  String(s === undefined || s === null ? '' : s).replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])
  );

function ensureInspectorLayers() {
  const m = app.map;
  if (!m) return;
  if (!m.getSource('border-inspector')) {
    m.addSource('border-inspector', {
      type: 'geojson',
      data: { type: 'FeatureCollection', features: [] },
    });
  }
  if (!m.getLayer('border-inspector-fill')) {
    m.addLayer({
      id: 'border-inspector-fill',
      type: 'fill',
      source: 'border-inspector',
      filter: ['==', ['geometry-type'], 'Polygon'],
      paint: { 'fill-color': accent(), 'fill-opacity': 0.16 },
    });
  }
  if (!m.getLayer('border-inspector-line')) {
    m.addLayer({
      id: 'border-inspector-line',
      type: 'line',
      source: 'border-inspector',
      paint: { 'line-color': accent(), 'line-width': 2.2, 'line-opacity': 0.9 },
    });
  }
}

function highlight(features) {
  const m = app.map;
  ensureInspectorLayers();
  const src = m.getSource('border-inspector');
  if (src) src.setData({ type: 'FeatureCollection', features });
}

function clearHighlight() {
  const m = app.map;
  const src = m && m.getSource('border-inspector');
  if (src) src.setData({ type: 'FeatureCollection', features: [] });
}

function card() {
  let el = document.getElementById('border-card');
  if (!el) {
    el = document.createElement('div');
    el.id = 'border-card';
    el.className = 'panel';
    el.setAttribute('role', 'region');
    el.setAttribute('aria-label', 'Border and neighbour summary');
    el.style.cssText = [
      'position:fixed',
      'left:50%',
      'transform:translateX(-50%)',
      'bottom:86px',
      'z-index:30',
      'width:min(420px,calc(100vw - 24px))',
      'max-height:46vh',
      'overflow:auto',
      'padding:12px 14px',
      'display:none',
    ].join(';');
    document.body.appendChild(el);
  }
  return el;
}

function rowList(rows) {
  if (!rows.length) return '<li>None on this map.</li>';
  return rows
    .map(
      (r) =>
        '<li style="display:flex;justify-content:space-between;gap:10px">' +
        '<span>' + esc(r.name) + '</span>' +
        '<span style="color:var(--muted);white-space:nowrap">' + fmtKm(r.km) + '</span></li>'
    )
    .join('');
}

function fmtKm(km) {
  if (typeof km !== 'number') return '—';
  return km.toLocaleString('en-IN', { maximumFractionDigits: 0 }) + ' km';
}

function stateSummary(code, name, rec, features) {
  const neighbours = rec ? rec.neighbours || [] : [];
  const countries = rec ? rec.countries || [] : [];
  const el = card();
  el.innerHTML =
    '<div style="display:flex;justify-content:space-between;gap:8px;align-items:flex-start">' +
    '<div><p class="eyebrow">Border inspector</p><h3 style="margin:0 0 6px;font-size:15px">' +
    esc(name) +
    '</h3></div>' +
    '<button id="border-card-close" class="ghost icon-only" title="Close the border note"><svg class="ico" aria-hidden="true"><use href="#i-close"/></svg><span class="sr-only">Close the border note</span></button></div>' +
    '<p class="tab-note">' +
    neighbours.length +
    ' land ' +
    (neighbours.length === 1 ? 'neighbour' : 'neighbours') +
    ' · ' +
    countries.length +
    ' international ' +
    (countries.length === 1 ? 'border' : 'borders') +
    '</p>' +
    '<div class="field"><h4>Neighbouring states / UTs</h4><ul class="notes" style="list-style:none;padding-left:0">' +
    rowList(neighbours) +
    '</ul></div>' +
    (countries.length
      ? '<div class="field"><h4>International borders</h4><ul class="notes" style="list-style:none;padding-left:0">' +
        rowList(countries) +
        '</ul></div>'
      : '') +
    '<p class="foot-note">Lengths are measured on the mapped boundary, not on Survey of India figures; state-to-country lengths are approximate. Land borders only — no maritime neighbour is listed.</p>';
  el.style.display = 'block';
  el.querySelector('#border-card-close').addEventListener('click', () => {
    el.style.display = 'none';
    clearHighlight();
  });
  highlight(features);
}

function countrySummary(iso, name, rec, features) {
  const neighbours = rec ? rec.neighbours || [] : [];
  const el = card();
  el.innerHTML =
    '<div style="display:flex;justify-content:space-between;gap:8px;align-items:flex-start">' +
    '<div><p class="eyebrow">Border inspector</p><h3 style="margin:0 0 6px;font-size:15px">' +
    esc(name) +
    '</h3></div>' +
    '<button id="border-card-close" class="ghost icon-only" title="Close the border note"><svg class="ico" aria-hidden="true"><use href="#i-close"/></svg><span class="sr-only">Close the border note</span></button></div>' +
    '<p class="tab-note">' +
    neighbours.length +
    ' land ' +
    (neighbours.length === 1 ? 'neighbour' : 'neighbours') +
    ' on this map</p>' +
    '<div class="field"><h4>Shared land borders</h4><ul class="notes" style="list-style:none;padding-left:0">' +
    rowList(neighbours) +
    '</ul></div>' +
    '<p class="foot-note">Lengths are measured on the Natural Earth outline, so they differ from official figures. Land borders only; disputed areas and dependencies are not listed as neighbours.</p>';
  el.style.display = 'block';
  el.querySelector('#border-card-close').addEventListener('click', () => {
    el.style.display = 'none';
    clearHighlight();
  });
  highlight(features);
}

async function onInspectorClick(e) {
  if (!BI.active || !app.map) return;
  const m = app.map;
  let data;
  try {
    data = await borders();
  } catch {
    setStatus('The border data could not be loaded.', true);
    setTimeout(() => setStatus(''), 3200);
    return;
  }

  /* an Indian state */
  try {
    if (m.getLayer('states-fill')) {
      const hit = m.queryRenderedFeatures(e.point, { layers: ['states-fill'] });
      if (hit && hit.length) {
        const props = hit[0].properties;
        const code = String(props.st_code || '');
        const rec = data.states[code];
        const feats = [];
        const wanted = new Set([code].concat((rec ? rec.neighbours : []).map((n) => n.st_code)));
        ((app.statesGeo && app.statesGeo.features) || []).forEach((f) => {
          if (wanted.has(String(f.properties.st_code))) feats.push(f);
        });
        BI.code = code;
        stateSummary(code, props.st_nm || (rec && rec.name) || 'State', rec, feats);
        return;
      }
    }
  } catch (err) {
    console.error('border inspector: state', err);
  }

  /* a world country */
  try {
    if (m.getLayer('world-fill')) {
      const hit = m.queryRenderedFeatures(e.point, { layers: ['world-fill'] });
      if (hit && hit.length) {
        const props = hit[0].properties;
        const iso = props.iso3;
        const rec = data.countries[iso];
        const feats = [];
        const wanted = new Set([iso].concat((rec ? rec.neighbours : []).map((n) => n.iso3)));
        ((app.world.geo && app.world.geo.features) || []).forEach((f) => {
          if (wanted.has(f.properties.iso3)) feats.push(f);
        });
        BI.iso = iso;
        countrySummary(iso, props.name || (rec && rec.name) || 'Country', rec, feats);
      }
    }
  } catch (err) {
    console.error('border inspector: country', err);
  }
}

/**
 * Toggle the border and neighbour inspector: click any state or country to light up
 * everything it touches, with the shared lengths.
 * @param {boolean} [enabled]
 */
export async function toggleBorderInspector(enabled) {
  const m = app.map;
  if (!m) return false;
  BI.active = enabled === undefined ? !BI.active : !!enabled;
  const btn = document.getElementById('btn-border-inspector');
  if (btn) {
    btn.classList.toggle('is-active', BI.active);
    btn.setAttribute('aria-pressed', String(BI.active));
  }
  if (BI.active) {
    ensureInspectorLayers();
    m.getCanvas().style.cursor = 'pointer';
    m.on('click', onInspectorClick);
    setStatus('Border inspector: click a state or a country to see what it touches.');
    try {
      await borders();
    } catch {
      setStatus('The border data could not be loaded.', true);
    }
  } else {
    m.off('click', onInspectorClick);
    m.getCanvas().style.cursor = '';
    clearHighlight();
    const el = document.getElementById('border-card');
    if (el) el.style.display = 'none';
    setStatus('');
  }
  return BI.active;
}

/* the printable-sheet options card */
function outlineCard() {
  let el = document.getElementById('outline-card');
  if (el) return el;
  el = document.createElement('div');
  el.id = 'outline-card';
  el.className = 'panel';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-label', 'Printable outline map');
  el.style.cssText = [
    'position:fixed',
    'left:50%',
    'transform:translateX(-50%)',
    'bottom:86px',
    'z-index:30',
    'width:min(360px,calc(100vw - 24px))',
    'padding:12px 14px',
    'display:none',
  ].join(';');
  el.innerHTML =
    '<div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px">' +
    '<div><p class="eyebrow">Mains practice</p><h3 style="margin:0 0 4px;font-size:15px">Printable outline map</h3></div>' +
    '<button id="outline-card-close" class="ghost icon-only" title="Close the outline note"><svg class="ico" aria-hidden="true"><use href="#i-close"/></svg><span class="sr-only">Close the outline note</span></button></div>' +
    '<p class="tab-note">A4 sheet with clean borders, a north arrow and a scale bar. Your ink strokes are carried over.</p>' +
    '<label style="display:flex;gap:8px;align-items:center;font-size:12.5px;margin:6px 0">' +
    '<input type="checkbox" id="opt-tropic" checked> Tropic of Cancer (23.5°N)</label>' +
    '<label style="display:flex;gap:8px;align-items:center;font-size:12.5px;margin:6px 0">' +
    '<input type="checkbox" id="opt-ist" checked> IST meridian (82.5°E)</label>' +
    '<label style="display:flex;gap:8px;align-items:center;font-size:12.5px;margin:6px 0">' +
    '<input type="checkbox" id="opt-ink" checked> Include my ink strokes</label>' +
    '<div class="study-actions" style="margin-top:10px">' +
    '<button id="outline-png">PNG (200 dpi)</button><button id="outline-svg">SVG</button></div>';
  document.body.appendChild(el);
  const readOpts = (format) => ({
    format,
    tropic: document.getElementById('opt-tropic').checked,
    ist: document.getElementById('opt-ist').checked,
    ink: document.getElementById('opt-ink').checked,
  });
  el.querySelector('#outline-card-close').addEventListener('click', () => (el.style.display = 'none'));
  el.querySelector('#outline-png').addEventListener('click', () => exportOutlineMap(readOpts('png')));
  el.querySelector('#outline-svg').addEventListener('click', () => exportOutlineMap(readOpts('svg')));
  return el;
}

function openOutlineCard() {
  const el = outlineCard();
  el.style.display = el.style.display === 'block' ? 'none' : 'block';
}

/* ------------------------------------------------------------- tool rail */
/* The three tools need a home, so this rail mounts
   itself into the existing top-left stack and steps aside if real buttons are added
   there later (see docs/patches/agent-4-patch.md). */
/* One icon family, same 24 px grid and 1.75 stroke as the rest of the app, and
   a visible label: three unlabelled glyphs beside the search box was the least
   discoverable part of the interface. */
const ICONS = {
  blank: '<svg class="ico" aria-hidden="true"><use href="#i-blank"/></svg>',
  border: '<svg class="ico" aria-hidden="true"><use href="#i-shapes"/></svg>',
  print: '<svg class="ico" aria-hidden="true"><use href="#i-download"/></svg>',
};

function mountToolRail() {
  if (document.getElementById('btn-blank-map')) return; /* index.html owns them */
  const host = document.getElementById('hud-tl');
  if (!host) return;
  const rail = document.createElement('div');
  rail.className = 'seg icon-seg';
  rail.id = 'mains-tools';
  rail.setAttribute('role', 'group');
  rail.setAttribute('aria-label', 'Mains practice tools');
  rail.innerHTML =
    '<button id="btn-blank-map" title="Blind map — hide every label" aria-label="Blind map" aria-pressed="false">' +
    ICONS.blank + '<span>Blind</span>' +
    '</button>' +
    '<button id="btn-border-inspector" title="Border &amp; neighbour inspector" aria-label="Border and neighbour inspector" aria-pressed="false">' +
    ICONS.border + '<span>Border</span>' +
    '</button>' +
    '<button id="btn-outline" title="Printable outline map" aria-label="Printable outline map">' +
    ICONS.print + '<span>Outline</span>' +
    '</button>';
  host.appendChild(rail);
}

function wireMainsTools() {
  const blank = document.getElementById('btn-blank-map');
  if (blank) blank.addEventListener('click', () => toggleBlankMap(app.map));
  const border = document.getElementById('btn-border-inspector');
  if (border) border.addEventListener('click', () => toggleBorderInspector());
  const outline = document.getElementById('btn-outline');
  if (outline) outline.addEventListener('click', openOutlineCard);
}

/* ------------------------------------------------------------------- wiring */
function markActive(root, attr, value) {
  if (!root) return;
  root.querySelectorAll(`[${attr}]`).forEach((b) =>
    b.classList.toggle('is-active', b.getAttribute(attr) === String(value))
  );
}

export function initTools() {
  mountToolRail();
  wireMainsTools();

  window.addEventListener('resize', () => {
    if (N.active) sizeCanvas();
  });

  const inkTools = document.getElementById('ink-tools');
  if (inkTools) {
    inkTools.querySelectorAll('[data-ink]').forEach((b) => {
      b.addEventListener('click', () => {
        N.tool = b.dataset.ink;
        inkTools.querySelectorAll('[data-ink]').forEach((x) => x.classList.toggle('is-active', x === b));
      });
    });
  }

  /* eight quick colours plus the wheel */
  const swatches = document.getElementById('ink-swatches');
  if (swatches) {
    swatches.innerHTML = SWATCHES.map(
      (c) => `<button data-swatch="${c}" style="--sw:${c}" title="${c}"></button>`
    ).join('');
    swatches.querySelectorAll('[data-swatch]').forEach((b) => {
      b.addEventListener('click', () => {
        N.color = b.dataset.swatch;
        const wheel = document.getElementById('ink-color');
        if (wheel) wheel.value = N.color;
        markActive(swatches, 'data-swatch', N.color);
      });
    });
    markActive(swatches, 'data-swatch', N.color);
  }

  const color = document.getElementById('ink-color');
  if (color) {
    color.addEventListener('input', () => {
      N.color = color.value;
      if (swatches) markActive(swatches, 'data-swatch', N.color);
    });
  }

  /* four stroke sizes instead of one slider */
  const sizes = document.getElementById('ink-sizes');
  if (sizes) {
    sizes.innerHTML = SIZES.map(
      (s) => `<button data-size="${s.value}" title="${s.label} stroke">${s.label}</button>`
    ).join('');
    sizes.querySelectorAll('[data-size]').forEach((b) => {
      b.addEventListener('click', () => {
        N.size = Number(b.dataset.size);
        markActive(sizes, 'data-size', N.size);
      });
    });
    markActive(sizes, 'data-size', N.size);
  }

  const patterns = document.getElementById('ink-patterns');
  if (patterns) {
    patterns.innerHTML = PATTERNS.map(
      (p) => `<button data-pattern="${p.key}" title="${p.label} stroke">${p.label}</button>`
    ).join('');
    patterns.querySelectorAll('[data-pattern]').forEach((b) => {
      b.addEventListener('click', () => {
        N.pattern = b.dataset.pattern;
        markActive(patterns, 'data-pattern', N.pattern);
      });
    });
    markActive(patterns, 'data-pattern', N.pattern);
  }

  const undo = document.getElementById('ink-undo');
  if (undo) {
    undo.addEventListener('click', () => {
      const s = N.strokes.pop();
      if (s) N.redo.push(s);
      redraw();
    });
  }
  const redo = document.getElementById('ink-redo');
  if (redo) {
    redo.addEventListener('click', () => {
      const s = N.redo.pop();
      if (s) N.strokes.push(s);
      redraw();
    });
  }
  const clear = document.getElementById('ink-clear');
  if (clear) {
    clear.addEventListener('click', () => {
      N.strokes = [];
      N.redo = [];
      redraw();
    });
  }
  const save = document.getElementById('ink-save');
  if (save) {
    save.addEventListener('click', () => {
      if (app.hooks.screenshot) app.hooks.screenshot();
    });
  }
  const done = document.getElementById('notes-done');
  if (done) done.addEventListener('click', () => toggleNotes(false));

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (M.active) toggleMeasure(false);
      if (N.active) toggleNotes(false);
      const oc = document.getElementById('outline-card');
      if (oc && oc.style.display === 'block') oc.style.display = 'none';
      const bc = document.getElementById('border-card');
      if (bc && bc.style.display === 'block') bc.style.display = 'none';
    }
    /* ctrl/cmd+Z and shift+ctrl/cmd+Z while drawing */
    if (N.active && (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      if (e.shiftKey) {
        const s = N.redo.pop();
        if (s) N.strokes.push(s);
      } else {
        const s = N.strokes.pop();
        if (s) N.redo.push(s);
      }
      redraw();
    }
  });
}

/* tools.js — measure distance and the notes overlay. Both are pure client-side;
   nothing is uploaded and nothing is stored on a server.

   Notes mode is a focus mode: entering it locks the map, hides the chrome and
   puts a pill on top, so a stylus or a finger draws instead of panning. */

import * as maplibregl from 'https://unpkg.com/maplibre-gl@6.22.0/dist/maplibre-gl.mjs';
import { app, haversine, setStatus } from './state.js';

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

/* the map stops listening while the pen is out */
function lockMap(lock) {
  const m = app.map;
  if (!m) return;
  ['dragPan', 'dragRotate', 'scrollZoom', 'doubleClickZoom', 'touchZoomRotate', 'boxZoom', 'keyboard'].forEach(
    (h) => {
      const handler = m[h];
      if (!handler) return;
      if (lock) handler.disable();
      else handler.enable();
    }
  );
  if (!lock) {
    m.getCanvas().style.cursor = '';
  }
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

/* ------------------------------------------------------------------- wiring */
function markActive(root, attr, value) {
  if (!root) return;
  root.querySelectorAll(`[${attr}]`).forEach((b) =>
    b.classList.toggle('is-active', b.getAttribute(attr) === String(value))
  );
}

export function initTools() {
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

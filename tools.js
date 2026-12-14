/* tools.js — measure distance and the freehand notes overlay. Both are pure
   client-side; nothing is uploaded and nothing is stored on a server. */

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
const N = { active: false, tool: 'pen', color: '#e11d48', size: 3, strokes: [], current: null };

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
  } else {
    ctx.globalCompositeOperation = 'source-over';
    ctx.strokeStyle = s.color;
    ctx.lineWidth = s.tool === 'highlighter' ? s.size * 4 : s.size;
    ctx.globalAlpha = s.tool === 'highlighter' ? 0.32 : 1;
  }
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
    N.current = { tool: N.tool, color: N.color, size: N.size, points: [pointerPos(e)] };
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

export function toggleNotes(force) {
  N.active = force === undefined ? !N.active : force;
  const c = canvas();
  const bar = document.getElementById('notes-bar');
  const btn = document.getElementById('btn-notes');
  if (btn) btn.classList.toggle('is-active', N.active);

  if (N.active) {
    c.hidden = false;
    bar.hidden = false;
    bindNotesCanvas();
    sizeCanvas();
    setStatus('Notes: draw on the map. Pen, highlighter or eraser — Save PNG keeps it.');
  } else {
    c.hidden = true;
    bar.hidden = true;
    setStatus('');
  }
  return N.active;
}

export function notesCanvas() {
  const c = canvas();
  return c && !c.hidden ? c : null;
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
  const color = document.getElementById('ink-color');
  if (color) color.addEventListener('input', () => (N.color = color.value));
  const size = document.getElementById('ink-size');
  if (size) size.addEventListener('input', () => (N.size = Number(size.value)));
  const undo = document.getElementById('ink-undo');
  if (undo) undo.addEventListener('click', () => { N.strokes.pop(); redraw(); });
  const clear = document.getElementById('ink-clear');
  if (clear) clear.addEventListener('click', () => { N.strokes = []; redraw(); });
  const save = document.getElementById('ink-save');
  if (save) save.addEventListener('click', () => {
    if (app.hooks.screenshot) app.hooks.screenshot();
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (M.active) toggleMeasure(false);
      if (N.active) toggleNotes(false);
    }
  });
}

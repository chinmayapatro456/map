/* world-admin1.js — the internal divisions of 24 major nations.

   The World atlas answers "where is this country"; a UPSC question usually asks
   the next one: "which province of China borders Tibet", "which Turkish
   province does the Bosphorus cut". This module draws a nation's first-order
   divisions on demand from data/world/admin1/ (Natural Earth 1:10m Admin-1,
   public domain), one small file per country, so ticking Russia fetches 800 KB
   and ticking Nepal 23 KB — never the 40 MB global file.

   Only the World mode uses it, and nothing is fetched until a nation is picked. */

import * as maplibregl from 'https://unpkg.com/maplibre-gl@6.22.0/dist/maplibre-gl.mjs';
import { app, getJSON, setStatus } from './state.js';
import { DATA } from './config.js';

const SRC = 'world-admin1';
const FILL = 'world-admin1-fill';
const LINE = 'world-admin1-line';
const LABEL = 'world-admin1-label';

let index = null;          // { ISO3: { name, count, bbox, file } }
let active = null;         // the ISO3 on the map
let hoverPopup = null;
let wired = false;

const COLORS = {
  light: { fill: '#1d4ed8', line: '#1e3a8a', halo: '#ffffff' },
  atlas: { fill: '#a3541a', line: '#6b3f0d', halo: '#fdf8ee' },
  dark: { fill: '#2dd4bf', line: '#5eead4', halo: '#0b1220' },
};
const palette = () => COLORS[app.theme] || COLORS.light;

/* --------------------------------------------------------------- drawer */
export async function init() {
  const box = document.getElementById('world-admin1');
  if (!box || wired) return;
  wired = true;
  box.innerHTML = '<p class="foot-note">Loading the nation list…</p>';
  try {
    const doc = await getJSON(DATA + '/world/admin1/_index.json');
    index = doc.countries || {};
  } catch (err) {
    console.error('admin1 index', err);
    box.innerHTML = '<p class="foot-note">The nation list could not be loaded.</p>';
    return;
  }
  const rows = Object.entries(index).sort((a, b) => a[1].name.localeCompare(b[1].name));
  box.innerHTML =
    '<div class="admin1-grid">' +
    rows.map(([iso, rec]) =>
      '<button class="admin1-chip" type="button" data-admin1="' + iso + '"' +
      ' title="' + rec.name + ' — ' + rec.count + ' first-order divisions">' +
      '<span>' + rec.name + '</span><span class="count">' + rec.count + '</span></button>'
    ).join('') +
    '</div>' +
    '<div class="admin1-actions">' +
    '<button id="admin1-clear" class="chip" type="button">Clear divisions</button>' +
    '<span id="admin1-status" class="foot-note"></span>' +
    '</div>';

  box.querySelectorAll('[data-admin1]').forEach((b) => {
    b.addEventListener('click', () => show(b.dataset.admin1));
  });
  const clear = document.getElementById('admin1-clear');
  if (clear) clear.addEventListener('click', () => clearLayer());
}

function setStatusLine(text) {
  const el = document.getElementById('admin1-status');
  if (el) el.textContent = text || '';
}

function markActive(iso) {
  document.querySelectorAll('#world-admin1 [data-admin1]').forEach((b) => {
    b.classList.toggle('is-on', b.dataset.admin1 === iso);
  });
}

/* ------------------------------------------------------------------ map */
function ensureLayers(m, data) {
  if (!m.getSource(SRC)) m.addSource(SRC, { type: 'geojson', data });
  else m.getSource(SRC).setData(data);
  const P = palette();
  if (!m.getLayer(FILL)) {
    m.addLayer({
      id: FILL, type: 'fill', source: SRC,
      paint: { 'fill-color': P.fill, 'fill-opacity': 0.14 },
    }, firstSymbolLayer(m));
  }
  if (!m.getLayer(LINE)) {
    m.addLayer({
      id: LINE, type: 'line', source: SRC,
      paint: { 'line-color': P.line, 'line-width': ['interpolate', ['linear'], ['zoom'], 2, 0.5, 6, 1.4], 'line-opacity': 0.85 },
    }, firstSymbolLayer(m));
  }
  if (!m.getLayer(LABEL)) {
    m.addLayer({
      id: LABEL, type: 'symbol', source: SRC, minzoom: 3.2,
      layout: {
        'text-field': ['get', 'name'],
        'text-font': ['Noto Sans Regular'],
        'text-size': ['interpolate', ['linear'], ['zoom'], 3.2, 9.5, 6, 12],
        'text-max-width': 8,
        'text-padding': 2,
      },
      paint: { 'text-color': P.line, 'text-halo-color': P.halo, 'text-halo-width': 1.3 },
    });
  }
  if (!m.__admin1Hover) {
    m.__admin1Hover = true;
    m.on('mousemove', FILL, (e) => {
      const f = e.features && e.features[0];
      if (!f) return;
      m.getCanvas().style.cursor = 'pointer';
      if (!hoverPopup) {
        hoverPopup = new maplibregl.Popup({ closeButton: false, closeOnClick: false, offset: 8, maxWidth: '260px' });
      }
      const p = f.properties || {};
      hoverPopup.setLngLat(e.lngLat)
        .setHTML('<strong>' + p.name + '</strong>' +
          (p.type ? '<br><span style="opacity:.72">' + p.type + '</span>' : '') +
          (p.iso ? '<br><span style="opacity:.72">' + p.iso + '</span>' : ''))
        .addTo(m);
    });
    m.on('mouseleave', FILL, () => {
      m.getCanvas().style.cursor = '';
      if (hoverPopup) hoverPopup.remove();
    });
  }
}

/* Under the labels and the reference lines, above the country fill. */
function firstSymbolLayer(m) {
  const style = m.getStyle && m.getStyle();
  const layers = (style && style.layers) || [];
  const sym = layers.find((l) => l.type === 'symbol');
  return sym ? sym.id : undefined;
}

export async function show(iso) {
  const rec = index && index[iso];
  const m = app.map;
  if (!rec || !m) return;
  setStatusLine('Loading ' + rec.name + '…');
  try {
    const data = await getJSON(DATA + '/world/admin1/' + iso + '.geojson');
    ensureLayers(m, data);
    active = iso;
    markActive(iso);
    setStatusLine(rec.name + ' — ' + rec.count + ' first-order divisions');
    const [w, s, e, n] = rec.bbox;
    m.fitBounds([[w, s], [e, n]], { padding: 40, duration: 700 });
  } catch (err) {
    console.error('admin1 ' + iso, err);
    setStatus('Could not load ' + rec.name + '’s divisions.');
    setTimeout(() => setStatus(''), 3000);
    setStatusLine('');
  }
}

export function clearLayer() {
  const m = app.map;
  if (!m) return;
  [FILL, LINE, LABEL].forEach((id) => {
    if (m.getLayer(id)) m.removeLayer(id);
  });
  if (m.getSource(SRC)) m.removeSource(SRC);
  if (hoverPopup) hoverPopup.remove();
  active = null;
  markActive(null);
  setStatusLine('');
}

/* the theme changed: repaint with the new palette */
export function rebuild() {
  const m = app.map;
  if (!m || !active || !m.getLayer(FILL)) return;
  const P = palette();
  m.setPaintProperty(FILL, 'fill-color', P.fill);
  m.setPaintProperty(LINE, 'line-color', P.line);
  m.setPaintProperty(LABEL, 'text-color', P.line);
  m.setPaintProperty(LABEL, 'text-halo-color', P.halo);
}

export const current = () => active;

/* news.js — PHASE-6: the "In the News" pin layer.
   A curated, date-stamped file (data/news/pins.json) rather than a live feed:
   every pin carries the official page it came from, so a student can check it.
   Phase 5 adds world pins in the same file; this module reads both. */

import { app, getJSON, setStatus } from './state.js';
import { DATA } from './config.js';

const SRC = 'news-pins';
const LAYERS = ['news-pins-dot', 'news-pins-label'];

const state = { pins: [], loaded: null, month: 'all', on: false };

const esc = (s) =>
  String(s === undefined || s === null ? '' : s).replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])
  );

function colours() {
  const dark = app.theme === 'dark';
  const atlas = app.theme === 'atlas';
  return {
    pin: dark ? '#fbbf24' : atlas ? '#a3541a' : '#b45309',
    halo: dark ? '#0b1220' : atlas ? '#fdf8ee' : '#ffffff',
  };
}

/* A pin sits at the centre of the state or country it names. */
function centreOf(pin) {
  if (pin.st_code && app.statesGeo) {
    const f = app.statesGeo.features.find((x) => String(x.properties.st_code) === String(pin.st_code));
    if (f) return bboxCentre(f.geometry);
  }
  if (pin.iso3 && app.world && app.world.geo) {
    const f = app.world.geo.features.find((x) => x.properties.iso3 === pin.iso3);
    if (f) return bboxCentre(f.geometry);
  }
  return null;
}

function bboxCentre(geometry) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const walk = (c) => {
    if (typeof c[0] === 'number') {
      x0 = Math.min(x0, c[0]); y0 = Math.min(y0, c[1]);
      x1 = Math.max(x1, c[0]); y1 = Math.max(y1, c[1]);
      return;
    }
    c.forEach(walk);
  };
  if (geometry) walk(geometry.coordinates);
  if (!Number.isFinite(x0)) return null;
  return [(x0 + x1) / 2, (y0 + y1) / 2];
}

export async function load() {
  if (state.loaded) return state.pins;
  state.loaded = (async () => {
    try {
      const payload = await getJSON(DATA + '/news/pins.json');
      state.pins = (payload.pins || []).filter((p) => p && p.id && p.fact);
    } catch (err) {
      console.warn('news pins', err);
      state.pins = [];
    }
    return state.pins;
  })();
  return state.loaded;
}

export function months() {
  const set = new Set(state.pins.map((p) => String(p.date || '').slice(0, 7)).filter(Boolean));
  return [...set].sort().reverse();
}

export function filtered() {
  const list = state.pins.slice();
  if (state.month !== 'all') return list.filter((p) => String(p.date).slice(0, 7) === state.month);
  return list;
}

/* ------------------------------------------------------------------- layer */
function ensureLayers() {
  const m = app.map;
  if (!m) return;
  const c = colours();
  const feats = [];
  filtered().forEach((pin) => {
    const at = centreOf(pin);
    if (!at) return;
    feats.push({
      type: 'Feature',
      properties: { id: pin.id, place: pin.place, fact: pin.fact, date: pin.date, source: pin.source },
      geometry: { type: 'Point', coordinates: at },
    });
  });
  const data = { type: 'FeatureCollection', features: feats };

  if (!m.getSource(SRC)) {
    m.addSource(SRC, { type: 'geojson', data });
  } else {
    m.getSource(SRC).setData(data);
  }
  if (!m.getLayer('news-pins-dot')) {
    m.addLayer({
      id: 'news-pins-dot',
      type: 'circle',
      source: SRC,
      paint: {
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 3, 4, 6, 7, 9, 9],
        'circle-color': c.pin,
        'circle-stroke-color': c.halo,
        'circle-stroke-width': 2,
        'circle-opacity': 0.92,
      },
    });
  }
  if (!m.getLayer('news-pins-label')) {
    m.addLayer({
      id: 'news-pins-label',
      type: 'symbol',
      source: SRC,
      minzoom: 5,
      layout: {
        'text-field': ['get', 'place'],
        'text-size': 11,
        'text-font': ['Noto Sans Regular'],
        'text-offset': [0, 1.2],
        'text-anchor': 'top',
        'text-max-width': 8,
      },
      paint: { 'text-color': c.pin, 'text-halo-color': c.halo, 'text-halo-width': 1.4 },
    });
  }
  applyVisibility();

  if (!m.__newsEvents) {
    m.on('click', 'news-pins-dot', (e) => {
      const f = e.features && e.features[0];
      if (!f) return;
      const p = f.properties;
      setStatus(p.date + ' · ' + p.fact + ' (' + p.source + ')');
      setTimeout(() => setStatus(''), 6000);
    });
    m.__newsEvents = true;
  }
}

export function applyVisibility() {
  const m = app.map;
  if (!m) return;
  const on = state.on && (app.mode === 'explore' || app.mode === 'world');
  LAYERS.forEach((id) => {
    if (m.getLayer(id)) m.setLayoutProperty(id, 'visibility', on ? 'visible' : 'none');
  });
}

export function setOn(on) {
  state.on = !!on;
  if (state.on) ensureLayers();
  applyVisibility();
  if (app.hooks.hashChanged) app.hooks.hashChanged();
}

export function isOn() {
  return state.on;
}

export function setMonth(month) {
  state.month = month || 'all';
  if (state.on) ensureLayers();
}

export function rebuild() {
  if (state.on) ensureLayers();
}

/* -------------------------------------------------------------------- list */
export function render(container) {
  if (!container) return;
  container.innerHTML = '';
  if (!state.pins.length) {
    const p = document.createElement('p');
    p.className = 'studio-empty';
    p.textContent = 'No pins yet. Add one to data/news/pins.json with its official source.';
    container.appendChild(p);
    return;
  }

  const bar = document.createElement('div');
  bar.className = 'news-bar';
  const toggle = document.createElement('label');
  toggle.className = 'row inline';
  const cb = document.createElement('input');
  cb.type = 'checkbox';
  cb.checked = state.on;
  cb.addEventListener('change', () => {
    setOn(cb.checked);
    render(container);
  });
  toggle.appendChild(cb);
  toggle.appendChild(document.createTextNode(' Show pins on the map'));
  bar.appendChild(toggle);

  const select = document.createElement('select');
  select.className = 'studio-select';
  select.setAttribute('aria-label', 'Filter pins by month');
  const all = document.createElement('option');
  all.value = 'all';
  all.textContent = 'All months';
  select.appendChild(all);
  months().forEach((m) => {
    const o = document.createElement('option');
    o.value = m;
    o.textContent = new Date(m + '-01').toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
    select.appendChild(o);
  });
  select.value = state.month;
  select.addEventListener('change', () => {
    setMonth(select.value);
    render(container);
  });
  bar.appendChild(select);
  container.appendChild(bar);

  const list = filtered();
  if (!list.length) {
    const p = document.createElement('p');
    p.className = 'studio-empty';
    p.textContent = 'No pins in that month.';
    container.appendChild(p);
  }
  const ul = document.createElement('ul');
  ul.className = 'news-list';
  list
    .slice()
    .sort((a, b) => String(b.date).localeCompare(String(a.date)))
    .forEach((pin) => {
      const li = document.createElement('li');
      li.className = 'news-pin';
      const when = new Date(pin.date + 'T00:00:00');
      li.innerHTML =
        '<p class="news-date">' +
        esc(when.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })) +
        '</p><p class="news-place"></p><p class="news-fact"></p>';
      li.querySelector('.news-place').textContent = pin.place;
      li.querySelector('.news-fact').textContent = pin.fact;
      const foot = document.createElement('p');
      foot.className = 'news-source';
      const a = document.createElement('a');
      a.href = pin.source_url;
      a.target = '_blank';
      a.rel = 'noopener';
      a.textContent = pin.source || 'Source';
      foot.appendChild(a);
      li.appendChild(foot);
      if (pin.st_code) {
        li.addEventListener('click', (e) => {
          if (e.target.tagName === 'A') return;
          const f = app.statesGeo
            ? app.statesGeo.features.find((x) => String(x.properties.st_code) === String(pin.st_code))
            : null;
          if (f && app.hooks.selectState) app.hooks.selectState(f.properties.st_nm, { fit: true });
        });
        li.classList.add('is-linked');
      }
      ul.appendChild(li);
    });
  container.appendChild(ul);

  const foot = document.createElement('p');
  foot.className = 'studio-note';
  foot.textContent =
    'Curated by hand from official pages (PIB, NTCA, Ramsar). A pin is added only when the fact can be read on the page it cites.';
  container.appendChild(foot);
}

/* app.js calls this on a mode change */
app.hooks.newsVisibility = applyVisibility;

export const news = {
  load,
  render,
  setOn,
  isOn,
  setMonth,
  rebuild,
  applyVisibility,
  filtered,
};

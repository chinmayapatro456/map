/* thematic.js — the catalog of thematic maps (Maps+, Economy, History & Art),
   painting one of them on the state polygons or as a point overlay, and the
   rankings the study drawer reads.

   Nothing here invents a number: every series is a key in
   data/meta/indicators.json (numeric) or data/meta/categories.json
   (categorical), and each catalog entry carries the source it came from. */

import * as maplibregl from 'https://unpkg.com/maplibre-gl@6.22.0/dist/maplibre-gl.mjs';
import { DATA } from './config.js';
import { app, getJSON, setStatus } from './state.js';
import * as layers from './layers.js';
import * as study from './study-panel.js';
import * as legend from './legend.js';

const esc = (s) =>
  String(s === undefined || s === null ? '' : s).replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])
  );

/* one colour per category, reused across every categorical series */
const CLASS_COLORS = [
  '#0f766e', '#b45309', '#4f46e5', '#059669', '#7c3aed',
  '#c2410c', '#0284c7', '#a16207', '#be185d', '#475569',
];

/* --------------------------------------------------------------- loading */
async function optionalJSON(url) {
  try {
    return await getJSON(url);
  } catch (err) {
    return null;
  }
}

export async function initCatalog() {
  const [catalog, categories, sites] = await Promise.all([
    optionalJSON(DATA + '/meta/catalog.json'),
    optionalJSON(DATA + '/meta/categories.json'),
    optionalJSON(DATA + '/history/sites.json'),
  ]);
  app.catalog = catalog || { maps: [] };
  app.categories = categories || {};
  app.siteData = sites || { collections: {} };

  /* a category series may carry its class list in the catalog; if it does not,
     derive it from the data so the legend can never drift from the paint */
  app.catalog.maps.forEach((m) => {
    if (m.kind !== 'category') return;
    if (!m.classes || !m.classes.length) {
      const seen = new Set();
      Object.values(app.categories).forEach((rec) => {
        if (rec && typeof rec[m.key] === 'string') seen.add(rec[m.key]);
      });
      m.classes = [...seen].sort().map((label) => ({ label }));
    }
    m.classes.forEach((c, i) => {
      if (!c.color) c.color = CLASS_COLORS[i % CLASS_COLORS.length];
    });
  });
}

export const mapsFor = (mode) => (app.catalog.maps || []).filter((m) => m.mode === mode);
export const mapById = (id) => (app.catalog.maps || []).find((m) => m.id === id) || null;

/* ------------------------------------------------------------- the paint */
export function applyMap(map) {
  if (!map) {
    clearThematic();
    return;
  }
  /* a `layer` map is an Explore layer wearing a catalog row. Leaving one on
     while another map paints would stack two answers on the same shape, so the
     previous overlay goes out first. */
  if (app.activeOverlay && app.activeOverlay !== map.key) {
    layers.setVisibility(app.activeOverlay, false);
    const prev = document.querySelector('[data-layer="' + app.activeOverlay + '"]');
    if (prev) prev.checked = false;
    app.activeOverlay = null;
  }
  if (map.kind === 'numeric') {
    if (!hasNumericSeries(map.key)) {
      setStatus('No data bundled for “' + map.title + '” yet.', true);
      setTimeout(() => setStatus(''), 2600);
      return;
    }
    layers.setNumeric(map.key, map);
  } else if (map.kind === 'category') {
    layers.setCategory(map.key, map.classes, map);
  } else if (map.kind === 'sites') {
    layers.setNumeric('none', null);
    setSiteCollections([map.collection]);
  } else if (map.kind === 'layer') {
    /* the file is the Explore layer's own file; this only turns it on and keeps
       the drawer's checkbox and its on/total count in step */
    layers.setNumeric('none', null);
    app.activeOverlay = map.key;
    const box = document.querySelector('[data-layer="' + map.key + '"]');
    if (app.hooks.ensureLayer) {
      Promise.resolve(app.hooks.ensureLayer({ [map.key]: true }))
        .then(() => {
          layers.setVisibility(map.key, true);
          if (box) box.checked = true;
          if (app.hooks.refreshLayerCounts) app.hooks.refreshLayerCounts();
        })
        .catch((err) => console.error('thematic layer ' + map.key, err));
    }
  }
  app.activeMap = map;
  renderActiveBar();
  renderMapInfo(map);
  if (app.hooks.studyRefresh) app.hooks.studyRefresh();
}

/* leaving a thematic mode clears its paint; the card that described that paint
   has to go with it, or the drawer keeps describing a map nobody is looking at */
export function resetMapInfo() {
  renderMapInfo(null);
}

/* a `layer` map borrows an Explore layer, so it has to give it back. Called on
   every mode change as well as from clearThematic, or the polygons would outlive
   the drawer row that asked for them. */
export function clearOverlay() {
  if (!app.activeOverlay) return;
  layers.setVisibility(app.activeOverlay, false);
  const box = document.querySelector('[data-layer="' + app.activeOverlay + '"]');
  if (box) box.checked = false;
  if (app.hooks.refreshLayerCounts) app.hooks.refreshLayerCounts();
  app.activeOverlay = null;
}

export function clearThematic() {
  layers.setNumeric('none', null);
  clearOverlay();
  app.activeMap = null;
  renderActiveBar();
  renderMapInfo(null);
  if (app.hooks.studyRefresh) app.hooks.studyRefresh();
}

function hasNumericSeries(key) {
  return Object.values(app.indicators).some((rec) => rec && typeof rec[key] === 'number');
}

/* ------------------------------------------------ the per-map info tab */
/* Every thematic map is its own addressable thing: a breadcrumb, a blurb that
   says what it shows and what to notice, a legend you can show or hide, and —
   where the question bank covers the topic — a drill on it. This is the
   difference between an atlas and a reference. */
export function renderMapInfo(map) {
  const el = document.getElementById('map-info');
  if (!el) return;
  if (!map) {
    el.hidden = true;
    el.innerHTML = '';
    return;
  }

  const modeLabel = { mapsplus: 'Maps+', economy: 'Economy', history: 'History & Art' }[map.mode] || map.mode;

  el.hidden = false;
  el.innerHTML =
    '<nav class="crumbs-mini" aria-label="Breadcrumb">' +
    '<span>India</span><span class="sep">/</span>' +
    '<span>' + esc(modeLabel) + '</span><span class="sep">/</span>' +
    '<strong>' + esc(map.title) + '</strong></nav>' +
    (map.blurb ? '<p class="map-blurb">' + esc(map.blurb) + '</p>' : '') +
    '<div class="map-info-actions">' +
    '<button class="chip" id="map-legend-toggle">' +
    (legend.isCollapsed() ? 'Show legend' : 'Hide legend') +
    '</button>' +
    '</div>' +
    (map.legend_note ? '<p class="foot-note">' + esc(map.legend_note) + '</p>' : '');

  const toggle = document.getElementById('map-legend-toggle');
  if (toggle) {
    toggle.addEventListener('click', () => {
      legend.setCollapsed(!legend.isCollapsed());
      toggle.textContent = legend.isCollapsed() ? 'Show legend' : 'Hide legend';
    });
  }
}

/* --------------------------------------------------------------- site pins */
function siteCollection(key) {
  const c = app.siteData && app.siteData.collections && app.siteData.collections[key];
  return c || null;
}

function siteFeatures(keys) {
  const feats = [];
  keys.forEach((key) => {
    const c = siteCollection(key);
    if (!c) return;
    (c.sites || []).forEach((s) => {
      if (typeof s.lat !== 'number' || typeof s.lon !== 'number') return;
      feats.push({
        type: 'Feature',
        properties: {
          name: s.name,
          state: s.state || '',
          note: s.note || '',
          in_india: s.in_india !== false,
          collection: key,
          era: c.era || '',
          title: c.title || key,
        },
        geometry: { type: 'Point', coordinates: [s.lon, s.lat] },
      });
    });
  });
  return { type: 'FeatureCollection', features: feats };
}

let sitePopup = null;

/* paint every active collection as one point layer */
export function setSiteCollections(keys) {
  app.sitesActive = keys || [];
  const m = app.map;
  if (!m) return;
  const data = siteFeatures(app.sitesActive);

  if (m.getSource('sites')) {
    m.getSource('sites').setData(data);
  } else {
    m.addSource('sites', { type: 'geojson', data });
  }

  const P = app.theme === 'dark' ? '#fbbf24' : app.theme === 'atlas' ? '#7a4712' : '#b45309';
  const before = m.getLayer('states-label') ? 'states-label' : undefined;

  if (!m.getLayer('sites-dot')) {
    m.addLayer(
      {
        id: 'sites-dot',
        type: 'circle',
        source: 'sites',
        paint: {
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 3, 3.4, 6, 5.4, 9, 7],
          'circle-color': ['case', ['==', ['get', 'in_india'], false], '#94a3b8', P],
          'circle-stroke-color': '#ffffff',
          'circle-stroke-width': 1.4,
          'circle-opacity': 0.95,
        },
      },
      before
    );
  }
  if (!m.getLayer('sites-label')) {
    m.addLayer(
      {
        id: 'sites-label',
        type: 'symbol',
        source: 'sites',
        minzoom: 4.6,
        layout: {
          'text-field': ['get', 'name'],
          'text-size': ['interpolate', ['linear'], ['zoom'], 4.6, 9.5 * app.labelScale, 8, 12 * app.labelScale],
          'text-font': ['Noto Sans Regular'],
          'text-offset': [0, 0.7],
          'text-anchor': 'top',
          'text-max-width': 8,
          'text-padding': 2,
        },
        paint: {
          'text-color': app.theme === 'dark' ? '#e2e8f0' : '#3a2c1c',
          'text-halo-color': app.theme === 'dark' ? '#0b1220' : '#fdf8ee',
          'text-halo-width': 1.4,
        },
      },
      before
    );
  }

  if (!m.__siteEvents) {
    m.on('mousemove', 'sites-dot', (e) => {
      const f = e.features && e.features[0];
      if (!f) return;
      m.getCanvas().style.cursor = 'pointer';
      if (!sitePopup) sitePopup = new maplibregl.Popup({ closeButton: false, closeOnClick: false, offset: 8 });
      const p = f.properties;
      sitePopup
        .setLngLat(e.lngLat)
        .setHTML('<strong>' + esc(p.name) + '</strong><br><span style="opacity:.7">' + esc(p.state) + '</span>')
        .addTo(m);
    });
    m.on('mouseleave', 'sites-dot', () => {
      m.getCanvas().style.cursor = '';
      if (sitePopup) sitePopup.remove();
    });
    m.on('click', 'sites-dot', (e) => {
      const f = e.features && e.features[0];
      if (f) study.openSite(f.properties);
    });
    m.__siteEvents = true;
  }
}

export function clearSites() {
  const m = app.map;
  app.sitesActive = [];
  if (!m) return;
  ['sites-label', 'sites-dot'].forEach((id) => {
    if (m.getLayer(id)) m.removeLayer(id);
  });
  if (m.getSource('sites')) m.removeSource('sites');
}

/* --------------------------------------------------------------- the panel */
function mapRow(m) {
  const tag = [m.year, m.unit].filter(Boolean).join(' · ');
  const unavailable = m.kind === 'unavailable';
  return `
    <button class="map-row ${unavailable ? 'is-off' : ''}" data-map="${esc(m.id)}"
            ${unavailable ? 'disabled' : ''} aria-pressed="false"
            ${unavailable && m.blocker ? 'title="' + esc(m.blocker) + '"' : ''}>
      <span class="map-title">${esc(m.title)}</span>
      ${tag ? '<span class="map-tag">' + esc(tag) + '</span>' : ''}
      ${unavailable ? '<span class="map-tag warn">not bundled</span>' : ''}
    </button>`;
}

/* one catalog panel: a filter box, then one accordion per group */

/* ------------------------------------------------------- reference overlays */
/* Maps+, Economy and History all paint over the same India layers, and a reader
   comparing a choropleth with the rivers or the Tropic of Cancer had to leave
   the drawer and open the Explore panel to switch them on. This strip does it
   from inside whichever drawer is open. */
const REF_OVERLAYS = [
  { key: 'states', label: 'States', grid: false },
  { key: 'rivers', label: 'Rivers', grid: false },
  { key: 'capitals', label: 'Capitals', grid: false },
  { key: 'tropic', label: 'Tropic 23.5° N', grid: true },
  { key: 'ist', label: 'IST 82.5° E', grid: true },
  { key: 'graticule', label: 'Lat/lon grid', grid: true },
];

function referenceBar() {
  const on = (k) => Boolean(app.layers && app.layers[k]);
  return (
    '<div class="ref-overlays" role="group" aria-label="Reference overlays">' +
    '<span class="ref-label">Reference</span>' +
    REF_OVERLAYS.map(
      (o) =>
        '<button class="chip tiny' + (on(o.key) ? ' primary' : '') + '" data-ref="' + o.key +
        '" aria-pressed="' + (on(o.key) ? 'true' : 'false') + '">' + esc(o.label) + '</button>'
    ).join('') +
    '</div>' +
    '<p class="foot-note">Overlays draw on top of whichever map is painted; they are the same layers the Explore drawer owns.</p>'
  );
}

function wireReferenceBar(box) {
  if (!box) return;
  box.querySelectorAll('[data-ref]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const key = btn.dataset.ref;
      const want = !(app.layers && app.layers[key]);
      const spec = REF_OVERLAYS.find((o) => o.key === key);
      if (want && app.hooks.ensureLayer) {
        try {
          await app.hooks.ensureLayer({ [key]: true });
        } catch (err) {
          console.error('reference overlay', key, err);
        }
      }
      layers.setVisibility(key, want);
      if (spec && spec.grid) layers.ensureGrid();
      /* the Explore drawer's own checkbox and the legend follow, so the two
         places never disagree about what is on */
      const drawerBox = document.querySelector('[data-layer="' + key + '"]');
      if (drawerBox) drawerBox.checked = want;
      if (app.hooks.refreshLayerCounts) app.hooks.refreshLayerCounts();
      layers.renderLegend();
      btn.classList.toggle('primary', want);
      btn.setAttribute('aria-pressed', String(want));
    });
  });
}

export function renderCatalog(container, mode) {
  if (!container) return;
  const maps = mapsFor(mode);
  const groups = [];
  maps.forEach((m) => {
    let g = groups.find((x) => x.title === m.group);
    if (!g) groups.push((g = { title: m.group, maps: [] }));
    g.maps.push(m);
  });

  container.innerHTML =
    '<div class="catalog-filter"><input type="search" placeholder="Filter maps…" aria-label="Filter maps" /></div>' +
    (groups.length
      ? groups
          .map(
            (g, i) =>
              `<details class="catalog-group" ${i === 0 ? 'open' : ''}>
                 <summary><span>${esc(g.title)}</span><em>${g.maps.filter((m) => m.kind !== 'unavailable').length}</em></summary>
                 ${g.maps.map(mapRow).join('')}
               </details>`
          )
          .join('')
      : '<p class="foot-note">No maps in this mode yet.</p>') +
    referenceBar() +
    '<p class="foot-note">Each map is a published state-level series; the source and year sit under the legend.</p>';

  wireReferenceBar(container);

  const input = container.querySelector('.catalog-filter input');
  input.addEventListener('input', () => {
    const q = input.value.trim().toLowerCase();
    container.querySelectorAll('.catalog-group').forEach((grp) => {
      let shown = 0;
      grp.querySelectorAll('.map-row').forEach((row) => {
        const hit = !q || row.textContent.toLowerCase().includes(q);
        row.hidden = !hit;
        if (hit) shown++;
      });
      grp.hidden = shown === 0;
      if (q && shown) grp.open = true;
    });
  });

  container.querySelectorAll('.map-row').forEach((row) => {
    row.addEventListener('click', () => {
      const m = mapById(row.dataset.map);
      if (!m) return;
      const on = app.activeMap && app.activeMap.id === m.id;
      container.querySelectorAll('.map-row').forEach((r) => r.classList.remove('is-active'));
      if (on) {
        applyMap(null);
        row.setAttribute('aria-pressed', 'false');
      } else {
        applyMap(m);
        row.classList.add('is-active');
        row.setAttribute('aria-pressed', 'true');
      }
    });
  });

  markActive(container);
}

/* keep the tick on whichever map is painted, after a mode switch or a deep link */
export function markActive(container) {
  if (!container) return;
  const id = app.activeMap && app.activeMap.id;
  container.querySelectorAll('.map-row').forEach((row) => {
    const on = !!id && row.dataset.map === id;
    row.classList.toggle('is-active', on);
    row.setAttribute('aria-pressed', String(on));
  });
}

/* the strip under the drawer title: what is painted, and where it comes from */
export function renderActiveBar() {
  const el = document.getElementById('active-map');
  if (!el) return;
  const m = app.activeMap;
  if (!m) {
    el.hidden = true;
    el.innerHTML = '';
    return;
  }
  el.hidden = false;
  el.innerHTML =
    '<div class="active-head"><span class="eyebrow">Now showing</span>' +
    '<button id="active-clear" class="ghost icon-only" title="Clear this map"><svg class="ico" aria-hidden="true"><use href="#i-close"/></svg><span class="sr-only">Clear this map</span></button></div>' +
    '<strong>' + esc(m.title) + '</strong>' +
    '<p class="active-meta">' +
    esc([m.year, m.unit, m.coverage].filter(Boolean).join(' · ')) +
    '</p>' +
    (m.source ? '<p class="active-source">' + esc(m.source) + '</p>' : '');
  const clear = document.getElementById('active-clear');
  if (clear) clear.addEventListener('click', () => applyMap(null));
}

/* --------------------------------------------------------- history helpers */
export function collectionSites(key) {
  const c = siteCollection(key);
  return (c && c.sites) || [];
}

export function historyCollections() {
  return Object.entries((app.siteData && app.siteData.collections) || {}).map(([key, c]) => ({
    key,
    title: c.title || key,
    era: c.era || '',
    /* `from` is the opening year the collection's own `era` string states,
       signed and negative for BCE: it exists to put the collections in
       chronological order for the era scrubber, and is not a new claim */
    from: Number.isFinite(c.from) ? c.from : null,
    count: (c.sites || []).length,
    source: c.source_name || '',
  }));
}

/* the six collections as a timeline: oldest first, undated ones last */
export function historyEras() {
  return historyCollections()
    .filter((c) => c.from !== null)
    .sort((a, b) => a.from - b.from);
}

/* re-render the open history drawer, so the chips agree with the scrubber */
export function refreshHistoryPanel() {
  const box = document.getElementById('history-panel');
  if (box) renderHistoryPanel(box);
}

/* ------------------------------------------------------------ history panel */
/* The History & Art drawer: one chip per collection, then the collections
   themselves as accordions of site names. Ticking a chip draws its pins. */
export function renderHistoryPanel(box) {
  if (!box) return;
  const cols = historyCollections();
  const active = app.sitesActive || [];
  const unavailable = (app.catalog.maps || []).filter(
    (m) => m.mode === 'history' && m.kind === 'unavailable'
  );

  const chips = [
    `<button class="chip ${active.length ? '' : 'primary'}" data-set="__none__">None</button>`,
    ...cols.map(
      (c) =>
        `<button class="chip ${active.includes(c.key) ? 'primary' : ''}" data-set="${c.key}">${c.title} <span class="count">${c.count}</span></button>`
    ),
  ].join('');

  box.innerHTML = `
    <p class="mode-blurb">Heritage and historical site collections. Tick as many as you like; they draw together on the map.</p>
    <div class="chips set-chips">${chips}</div>
    <div class="history-list">
      ${cols
        .map(
          (c) => `
        <details class="catalog-group">
          <summary><span>${c.title}</span><em>${c.count}</em></summary>
          <p class="layer-note">${c.era ? c.era + '. ' : ''}${c.source ? 'Source: ' + c.source : ''}</p>
          <div class="chips">
            ${collectionSites(c.key)
              .slice(0, 40)
              .map((s) => `<button class="chip plain" data-site="${s.name}">${s.name}</button>`)
              .join('')}
          </div>
        </details>`
        )
        .join('')}
    </div>
    ${
      unavailable.length
        ? `<details class="catalog-group">
             <summary><span>Not bundled</span><em>${unavailable.length}</em></summary>
             ${unavailable
               .map(
                 (m) =>
                   `<div class="row is-off"><span>${m.title}</span><span class="map-tag warn">no data</span></div>
                    <p class="layer-note">${m.note || ''}</p>`
               )
               .join('')}
           </details>`
        : ''
    }
    ${referenceBar()}
    <p class="foot-note">Pins come from published site coordinates; sites outside present-day India are drawn in grey.</p>
  `;

  wireReferenceBar(box);

  box.querySelectorAll('[data-set]').forEach((chip) => {
    chip.addEventListener('click', () => {
      const key = chip.dataset.set;
      let next;
      if (key === '__none__') next = [];
      else next = active.includes(key) ? active.filter((k) => k !== key) : [...active, key];
      setSiteCollections(next);
      renderHistoryPanel(box);
      if (app.hooks.refreshHash) app.hooks.refreshHash();
    });
  });

  box.querySelectorAll('[data-site]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const name = btn.dataset.site;
      const cols2 = (app.siteData && app.siteData.collections) || {};
      for (const [key, c] of Object.entries(cols2)) {
        const hit = (c.sites || []).find((s) => s.name === name);
        if (hit) {
          study.openSite({ ...hit, collection: key, title: c.title, era: c.era });
          if (app.map && typeof hit.lat === 'number') {
            app.map.flyTo({ center: [hit.lon, hit.lat], zoom: 6.4, duration: 700 });
          }
          return;
        }
      }
    });
  });
}

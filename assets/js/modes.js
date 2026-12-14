/* modes.js — the five atlas modes, the panel each one shows, and the URL hash
   that keeps a view shareable.

   One rule holds everything together: leaving a mode always calls
   clearModeLayers() first, so a choropleth or a heritage overlay can never be
   left painted underneath the next mode's layers. */

import { app, setStatus } from './state.js';
import * as layers from './layers.js';
import * as thematic from './thematic.js';
import * as world from './world.js';
import * as study from './study-panel.js';

export const MODES = [
  { key: 'explore', label: 'Explore', title: 'Layers', blurb: 'States, districts, rivers and grids.' },
  { key: 'mapsplus', label: 'Maps+', title: 'Maps+', blurb: 'Physical and thematic maps of India.' },
  { key: 'economy', label: 'Economy', title: 'Economy', blurb: 'Crops, minerals, power and people.' },
  { key: 'history', label: 'History & Art', title: 'History & Art', blurb: 'Sites, eras and heritage collections.' },
  { key: 'world', label: 'World', title: 'World', blurb: 'Countries, choropleths and blocs.' },
];

const panelFor = (key) => document.querySelector(`[data-mode-panel="${key}"]`);

/* --------------------------------------------------------------- switching */
export async function setMode(key, opts = {}) {
  const mode = MODES.find((m) => m.key === key) || MODES[0];
  if (app.mode === mode.key && !opts.force) return;

  clearModeLayers();
  app.mode = mode.key;

  document.querySelectorAll('.mode').forEach((b) => {
    const on = b.dataset.mode === mode.key;
    b.classList.toggle('is-active', on);
    b.setAttribute('aria-current', on ? 'true' : 'false');
  });

  document.querySelectorAll('[data-mode-panel]').forEach((el) => {
    el.hidden = el.dataset.modePanel !== mode.key;
  });

  const picker = document.getElementById('mode-select');
  if (picker) picker.value = mode.key;

  const title = document.getElementById('drawer-title');
  if (title) title.textContent = mode.title;
  const blurb = document.getElementById('drawer-blurb');
  if (blurb) blurb.textContent = mode.blurb;

  document.body.dataset.mode = mode.key;
  const pills = document.getElementById('world-pills');
  if (pills) pills.hidden = mode.key !== 'world';

  if (mode.key === 'explore') {
    layers.applyVisibility();
    layers.applyPaints();
    layers.renderLegend();
  } else if (mode.key === 'mapsplus' || mode.key === 'economy') {
    thematic.renderCatalog(panelFor(mode.key), mode.key);
  } else if (mode.key === 'history') {
    renderHistory();
  } else if (mode.key === 'world') {
    await world.ensureWorldData();
    world.enterWorld();
    world.renderWorldPanel(document.getElementById('world-panel'));
    renderWorldPills();
  }

  if (!opts.silent && app.hooks.syncHash) app.hooks.syncHash();
}

/* deterministic teardown: everything a mode added, gone before the next one */
export function clearModeLayers() {
  thematic.clearSites();
  world.exitWorld();
  layers.setNumeric('none', null);
  app.activeMap = null;
  thematic.renderActiveBar();
  /* the Explore drawer's radios must not claim a shading that was cleared */
  const none = document.querySelector('input[name="shade"][value="none"]');
  if (none) none.checked = true;
}

/* --------------------------------------------------------------- history */
function renderHistory() {
  const box = document.getElementById('history-panel');
  if (!box) return;
  const cols = thematic.historyCollections();
  const unavailable = (app.catalog.maps || []).filter(
    (m) => m.mode === 'history' && m.kind === 'unavailable'
  );

  const active = app.sitesActive || [];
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
            ${(thematic.collectionSites ? thematic.collectionSites(c.key) : [])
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
    <p class="foot-note">Pins come from published site coordinates; sites outside present-day India are drawn in grey.</p>
  `;

  box.querySelectorAll('[data-set]').forEach((chip) => {
    chip.addEventListener('click', () => {
      const key = chip.dataset.set;
      let next;
      if (key === '__none__') next = [];
      else next = active.includes(key) ? active.filter((k) => k !== key) : [...active, key];
      thematic.setSiteCollections(next);
      renderHistory();
      if (app.hooks.syncHash) app.hooks.syncHash();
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

/* ------------------------------------------------------------ world pills */
function renderWorldPills() {
  const el = document.getElementById('world-pills');
  if (!el) return;
  const refs = [
    { key: 'arctic', label: 'Arctic Circle 66.5° N' },
    { key: 'cancer', label: 'Tropic of Cancer 23.5° N' },
    { key: 'equator', label: 'Equator 0°' },
    { key: 'capricorn', label: 'Tropic of Capricorn 23.5° S' },
    { key: 'meridian', label: 'Prime Meridian 0° Lon' },
  ];
  el.innerHTML = refs
    .map(
      (r) =>
        `<button class="ref-pill ${app.world.refs.includes(r.key) ? 'is-on' : ''}" data-worldref="${r.key}">${r.label}</button>`
    )
    .join('');
  el.querySelectorAll('[data-worldref]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const key = btn.dataset.worldref;
      const on = !app.world.refs.includes(key);
      app.world.refs = on ? [...app.world.refs, key] : app.world.refs.filter((k) => k !== key);
      if (key === 'meridian') world.setMeridian(on);
      else world.setRefLine ? world.setRefLine(key, on) : null;
      /* keep the drawer checkbox in step with the pill */
      const box = document.querySelector(`[data-ref="${key}"]`);
      if (box) box.checked = on;
      renderWorldPills();
      if (app.hooks.syncHash) app.hooks.syncHash();
    });
  });
}

/* ---------------------------------------------------------------- the hash */
/* #/mapsplus?map=forest_cover_pct&ll=22.6,82,3.6 */
export function syncHash() {
  if (!app.map) return;
  const parts = ['#/' + app.mode];
  const q = new URLSearchParams();
  if (app.activeMap) q.set('map', app.activeMap.id);
  if (app.mode === 'history' && app.sitesActive && app.sitesActive.length) {
    q.set('sets', app.sitesActive.join(','));
  }
  if (app.mode === 'world') {
    if (app.world.choropleth) q.set('chor', app.world.choropleth);
    if (app.world.activeBlocs && app.world.activeBlocs.length) q.set('blocs', app.world.activeBlocs.join(','));
    if (app.world.refs && app.world.refs.length) q.set('refs', app.world.refs.join(','));
  }
  const c = app.map.getCenter();
  q.set('ll', c.lat.toFixed(3) + ',' + c.lng.toFixed(3) + ',' + app.map.getZoom().toFixed(2));
  const hash = parts[0] + (q.toString() ? '?' + q.toString() : '');
  history.replaceState(null, '', hash);
}

export async function applyHash() {
  const raw = location.hash.replace(/^#\/?/, '');
  if (!raw) return false;
  const [modeKey, query] = raw.split('?');
  const mode = MODES.find((m) => m.key === modeKey);
  if (!mode) return false;
  const q = new URLSearchParams(query || '');

  await setMode(mode.key, { silent: true, force: true });

  const mapId = q.get('map');
  if (mapId) {
    const m = thematic.mapById(mapId);
    if (m) {
      thematic.applyMap(m);
      thematic.markActive(panelFor(mode.key));
    }
  }

  if (mode.key === 'history') {
    const sets = (q.get('sets') || '').split(',').filter(Boolean);
    if (sets.length) {
      thematic.setSiteCollections(sets);
      renderHistory();
    }
  }

  if (mode.key === 'world') {
    if (q.get('chor')) world.applyChoropleth(q.get('chor'));
    const blocs = (q.get('blocs') || '').split(',').filter(Boolean);
    if (blocs.length) world.applyBlocs(blocs);
    const refs = (q.get('refs') || '').split(',').filter(Boolean);
    if (refs.length) {
      app.world.refs = refs;
      refs.forEach((r) => (r === 'meridian' ? world.setMeridian(true) : world.setRefLine(r, true)));
      renderWorldPills();
      world.renderWorldPanel(document.getElementById('world-panel'));
    }
  }

  const ll = q.get('ll');
  if (ll) {
    const [lat, lng, z] = ll.split(',').map(Number);
    if ([lat, lng].every((n) => Number.isFinite(n))) {
      app.map.jumpTo({ center: [lng, lat], zoom: Number.isFinite(z) ? z : app.map.getZoom() });
    }
  }
  return true;
}

/* --------------------------------------------------------------- the share */
export async function shareLink() {
  syncHash();
  const url = location.origin + location.pathname + location.hash;
  const btn = document.getElementById('btn-share');
  const label = () => (btn ? btn.textContent : '');
  const before = label();
  try {
    await navigator.clipboard.writeText(url);
    if (btn) btn.textContent = 'Link copied';
  } catch (err) {
    if (btn) btn.textContent = url;
  }
  if (btn) setTimeout(() => (btn.textContent = before), 1800);
}

/* -------------------------------------------------------------- the wiring */
export function initModes() {
  document.querySelectorAll('.mode').forEach((btn) => {
    btn.addEventListener('click', () => setMode(btn.dataset.mode));
  });

  const picker = document.getElementById('mode-select');
  if (picker) picker.addEventListener('change', () => setMode(picker.value));

  const share = document.getElementById('btn-share');
  if (share) share.addEventListener('click', shareLink);

  app.hooks.syncHash = syncHash;
  app.hooks.rebuildMode = () => {
    /* a theme change drops every custom layer; put the mode's layers back */
    if (app.mode === 'explore') {
      layers.rebuild();
    } else if (app.mode === 'world') {
      world.enterWorld();
    } else if (app.mode === 'history') {
      thematic.setSiteCollections(app.sitesActive || []);
    } else if (app.activeMap) {
      thematic.applyMap(app.activeMap);
    }
  };
  app.hooks.applyHash = applyHash;

  window.addEventListener('hashchange', () => {
    if (!app.ready) return;
    applyHash();
  });
}

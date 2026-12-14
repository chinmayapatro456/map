/* search.js — universal multi-layer search.
 *
 * Two indexes, merged at load time:
 *
 *   data/meta/search-index.json    states and districts (written by
 *                                  scripts/build-data.py)
 *   data/meta/search-layers.json   rivers, ranges, parks, Ramsar wetlands,
 *                                  reserves, passes, dams, UNESCO properties,
 *                                  heritage sites, places in the news, world
 *                                  countries and blocs (written by
 *                                  scripts/build-search-layers.py)
 *
 * The big one is fetched on first focus rather than on boot, so the atlas still
 * paints before the 200 KB index arrives; the service worker keeps it cached
 * after that.
 *
 * A hit either opens a dossier (state, district, country) or flies the camera to
 * the feature and names it in the status pill. Nothing here invents a place: the
 * coordinates come out of the index, which is built from the files on disk.
 */

import { DATA } from './config.js';
import { app, getJSON, setStatus } from './state.js';
import * as world from './world.js';

let base = [];            // states + districts
let layers = [];          // everything else
let layersState = 'idle'; // idle | loading | ready | failed
let filter = 'all';
const LIMIT = 14;

const esc = (s) =>
  String(s === undefined || s === null ? '' : s).replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])
  );

/* One chip per question an aspirant actually asks of a search box. */
const CHIPS = [
  { key: 'all', label: 'All', types: null },
  { key: 'state', label: 'States', types: ['state'] },
  { key: 'district', label: 'Districts', types: ['district'] },
  { key: 'rivers', label: 'Rivers', types: ['river'] },
  { key: 'nature', label: 'Nature', types: ['range', 'park', 'wetland', 'reserve', 'pass', 'dam'] },
  { key: 'heritage', label: 'Heritage', types: ['heritage'] },
  { key: 'news', label: 'News', types: ['news'] },
  { key: 'world', label: 'World', types: ['country', 'bloc'] },
];

const TYPE_LABEL = {
  state: 'State / UT',
  district: 'District',
  river: 'River',
  range: 'Range / plateau',
  park: 'Protected area',
  wetland: 'Ramsar wetland',
  reserve: 'Reserve',
  pass: 'Mountain pass',
  dam: 'Dam / project',
  heritage: 'Heritage',
  news: 'In the news',
  country: 'Country',
  bloc: 'Bloc',
};

const chipFor = (key) => CHIPS.find((c) => c.key === key) || CHIPS[0];

export async function initSearch() {
  try {
    base = await getJSON(DATA + '/meta/search-index.json');
    app.searchIndex = base;
  } catch (err) {
    console.error('search index', err);
    return;
  }

  const input = document.getElementById('search');
  const box = document.getElementById('search-results');
  if (!input || !box) return;

  /* the first focus is the earliest moment the extra index can matter */
  const warm = () => {
    if (layersState !== 'idle') return;
    layersState = 'loading';
    getJSON(DATA + '/meta/search-layers.json')
      .then((data) => {
        layers = (data && data.entries) || [];
        layersState = 'ready';
        if (!box.hidden) run();
      })
      .catch((err) => {
        layersState = 'failed';
        console.warn('search: layer index unavailable', err);
      });
  };

  const closeBox = () => {
    box.hidden = true;
    input.setAttribute('aria-expanded', 'false');
  };

  const pool = () => {
    const chip = chipFor(filter);
    const all = layersState === 'ready' ? base.concat(layers) : base;
    if (!chip.types) return all;
    return all.filter((r) => chip.types.includes(r.type));
  };

  const run = () => {
    const q = input.value.trim().toLowerCase();
    const rows = pool();

    if (!q) {
      box.hidden = false;
      input.setAttribute('aria-expanded', 'true');
      box.innerHTML =
        head(rows.length, '') +
        '<div class="empty">' +
        (filter === 'all'
          ? 'Type a name — 36 states/UTs, 787 districts, rivers, parks, wetlands, reserves, passes, dams, heritage sites, places in the news and 242 countries.'
          : 'Type a ' + esc(chipFor(filter).label.toLowerCase().replace(/s$/, '')) + ' name — ' + rows.length + ' indexed.') +
        (layersState === 'loading' ? ' Loading the rest of the atlas…' : '') +
        '</div>';
      wireChips(box, run);
      return;
    }

    const hits = rows
      .filter((r) => r.name.toLowerCase().includes(q))
      .sort((a, b) => {
        const sa = a.name.toLowerCase().startsWith(q) ? 0 : 1;
        const sb = b.name.toLowerCase().startsWith(q) ? 0 : 1;
        return sa - sb || a.name.length - b.name.length || a.name.localeCompare(b.name);
      });
    const shown = hits.slice(0, LIMIT);

    box.hidden = false;
    input.setAttribute('aria-expanded', 'true');
    box.innerHTML =
      head(hits.length, q) +
      (shown.length
        ? shown.map((h, i) => hitRow(h, i)).join('')
        : '<div class="empty">Nothing matched. Try “Brahmaputra”, “Chilika”, “Zoji La” or “Kerala”.</div>');

    wireChips(box, run);
    box.querySelectorAll('.hit').forEach((el) => {
      el.addEventListener('click', () => {
        goTo(shown[Number(el.dataset.i)]);
        closeBox();
        input.blur();
      });
    });
  };

  input.addEventListener('input', () => { warm(); run(); });
  input.addEventListener('focus', () => { warm(); run(); });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { closeBox(); input.blur(); }
    if (e.key === 'Enter') {
      const first = box.querySelector('.hit');
      if (first) first.click();
    }
  });
  document.addEventListener('click', (e) => {
    if (!e.target.closest('.search-wrap')) closeBox();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === '/' && document.activeElement !== input) {
      e.preventDefault();
      input.focus();
      input.select();
    }
  });
}

/* one description of a hit, used by both the row and the status pill */
function describe(h) {
  const parts = [];
  const push = (value) => {
    const text = String(value === undefined || value === null ? '' : value).trim();
    if (!text) return;
    if (parts.some((p) => p.toLowerCase() === text.toLowerCase())) return;
    parts.push(text);
  };
  push(TYPE_LABEL[h.type] || h.type);
  if (h.state && h.state.toLowerCase() !== String(h.name).toLowerCase()) push(h.state);
  if (h.meta) String(h.meta).split(' · ').forEach(push);
  return parts.join(' · ');
}

function hitRow(h, i) {
  return `<button class="hit" data-i="${i}"><b>${esc(h.name)}</b><span>${esc(describe(h))}</span></button>`;
}

function head(count, q) {
  const chips = CHIPS.map(
    (c) =>
      `<button class="chip ${filter === c.key ? 'primary' : ''}" data-filter="${c.key}">${c.label}</button>`
  ).join('');
  return (
    '<div class="head"><span>' +
    (q ? count + ' match' + (count === 1 ? '' : 'es') : 'Search the atlas') +
    '</span><span class="chips">' + chips + '</span></div>'
  );
}

function wireChips(box, rerun) {
  box.querySelectorAll('[data-filter]').forEach((el) => {
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      filter = el.dataset.filter;
      rerun();
    });
  });
}

/* --------------------------------------------------------------- navigation */
async function goTo(hit) {
  if (!hit) return;

  if (hit.type === 'state') {
    if (app.hooks.selectState) app.hooks.selectState(hit.name);
    return;
  }

  if (hit.type === 'district') {
    if (app.hooks.selectState) app.hooks.selectState(hit.state, { fit: false });
    setTimeout(() => {
      if (app.hooks.focusDistrict) app.hooks.focusDistrict(hit.name);
      if (app.hooks.crumbs) app.hooks.crumbs('district', { state: hit.state, district: hit.name });
      const f =
        app.districtGeo && app.districtGeo.features.find((x) => x.properties.district === hit.name);
      if (f && app.hooks.clickDistrict) app.hooks.clickDistrict(f.properties);
    }, 160);
    return;
  }

  if (hit.type === 'country') {
    if (app.mode !== 'world' && app.hooks.setMode) await app.hooks.setMode('world');
    if (hit.key) world.focusCountry(hit.key);
    return;
  }

  if (hit.type === 'bloc') {
    if (app.mode !== 'world' && app.hooks.setMode) await app.hooks.setMode('world');
    if (hit.key) {
      world.applyState({ bloc: hit.key });
      if (world.syncControls) world.syncControls();
      if (app.hooks.hashChanged) app.hooks.hashChanged();
    }
    setStatus(hit.name + ' shaded on the world map.');
    setTimeout(() => setStatus(''), 2600);
    return;
  }

  /* everything else is a point: fly there and say what it is */
  if (!app.map) return;
  if (app.mode === 'world' && app.hooks.setMode) await app.hooks.setMode('explore');
  app.map.flyTo({ center: [hit.lon, hit.lat], zoom: hit.zoom || 6.5, duration: 900 });
  setStatus(hit.name + ' — ' + describe(hit));
  setTimeout(() => setStatus(''), 3200);
}

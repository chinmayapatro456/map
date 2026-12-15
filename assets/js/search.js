/* search.js — one box over the whole atlas.
   States and districts are only a third of what this site holds: there are rivers,
   mountain ranges, 615 parks and sanctuaries, Ramsar wetlands, heritage pins, 241
   world countries and the blocs they sit in. Every one of them is in
   data/meta/search-index.json (built by scripts/build-data.py), and every entry says
   how to reach it — a bbox or a centre to fly to, the layer to switch on, and the
   dossier to open.

   PHASE-4: the chips filter by layer group; picking a result flies the camera, turns
   the parent layer on if it was off, and opens the dossier or a tooltip. */

import * as maplibregl from 'https://unpkg.com/maplibre-gl@6.22.0/dist/maplibre-gl.mjs';
import { DATA } from './config.js';
import { app, getJSON, setStatus } from './state.js';
import * as world from './world.js';
import * as layers from './layers.js';
import * as thematic from './thematic.js';
import * as study from './study-panel.js';
import * as worldPhysical from './world-physical.js';
import * as featureCard from './feature-card.js';

let index = [];
let filter = 'all';
const LIMIT = 14;

/* the chips, in the order the brief asks for. `range` entries have no chip of their
   own — they are physical features that belong to the Rivers-and-ranges family — so
   they are found through All, and their layer still switches on when picked. */
const CHIPS = [
  { key: 'all', label: 'All' },
  { key: 'state', label: 'States' },
  { key: 'district', label: 'Districts' },
  { key: 'river', label: 'Rivers' },
  { key: 'peak', label: 'Peaks' },
  { key: 'city', label: 'Cities' },
  { key: 'airport', label: 'Airports' },
  { key: 'park', label: 'Parks' },
  { key: 'ramsar', label: 'Ramsar' },
  { key: 'history', label: 'History' },
  { key: 'world', label: 'World' },
];

const PLACEHOLDER = 'Search states, districts, rivers, parks, sites…';

const esc = (s) =>
  String(s === undefined || s === null ? '' : s).replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])
  );

/* which fetcher switches each lazy layer on */
const ENSURERS = {
  rivers: () => layers.ensureRivers(),
  ranges: () => layers.ensureRanges(),
  parks: () => layers.ensureParks(),
  ramsar: () => layers.ensureRamsar(),
  highways: () => layers.ensureHighways(),
  glaciers: () => layers.ensureGlaciers(),
  cities: () => layers.ensureCities(),
  peaks: () => layers.ensurePeaks(),
  physiography: () => layers.ensurePhysiography(),
  maritime: () => layers.ensureMaritime(),
  railways: () => layers.ensureRailways(),
  airports: () => layers.ensureAirports(),
  'urban-areas': () => layers.ensureUrbanAreas(),
  /* the NGDR and lake layers were indexed in builds 10 and 11 but missing from
     this table, so a search turned their flag on without ever fetching the file */
  lakes: () => layers.ensureLakes(),
  coalfields: () => layers.ensureCoalfields(),
  'coal-blocks': () => layers.ensureCoalBlocks(),
  'mineral-deposits': () => layers.ensureMineralDeposits(),
  'hydrocarbon-blocks': () => layers.ensureHydrocarbonBlocks(),
  'critical-minerals': () => layers.ensureCriticalMinerals(),
  'intl-borders': () => layers.ensureIntlBorders(),
  coastline: () => layers.ensureCoastline(),
};

/* the seven UPSC overlays are switched on by their own checkbox, because that
   module owns the source, the paint and the legend for them */
async function ensureUpsc(key) {
  const box = document.querySelector('[data-upsc-layer="' + key + '"]');
  if (!box) return false;
  if (!box.checked) {
    box.checked = true;
    box.dispatchEvent(new Event('change'));
    await new Promise((r) => setTimeout(r, 380));
  }
  return true;
}

export async function initSearch() {
  try {
    index = await getJSON(DATA + '/meta/search-index.json');
    app.searchIndex = index;
  } catch (err) {
    console.error('search index', err);
    return;
  }

  const input = document.getElementById('search');
  const box = document.getElementById('search-results');
  if (!input || !box) return;

  /* the box searches the whole atlas in every mode now, so say so */
  input.placeholder = PLACEHOLDER;
  input.setAttribute('aria-label', 'Search states, districts, rivers, parks, sites and countries');
  /* app.js rewrites the placeholder for World mode; put the full promise back after
     any mode change, whichever control made it */
  const restorePlaceholder = () =>
    setTimeout(() => {
      input.placeholder = PLACEHOLDER;
    }, 0);
  const picker = document.getElementById('mode-select');
  if (picker) picker.addEventListener('change', restorePlaceholder);
  document.querySelectorAll('.mode').forEach((b) => b.addEventListener('click', restorePlaceholder));

  const closeBox = () => {
    box.hidden = true;
    input.setAttribute('aria-expanded', 'false');
  };

  const run = () => {
    const q = input.value.trim().toLowerCase();
    const pool = filter === 'all' ? index : index.filter((r) => r.group === filter);

    if (!q) {
      box.hidden = false;
      input.setAttribute('aria-expanded', 'true');
      box.innerHTML = head(0, '') + chipsHtml() + idleHint(pool);
      wireChips(box, run);
      return;
    }

    const scored = [];
    for (const r of pool) {
      const name = r.name.toLowerCase();
      let score = -1;
      if (name.startsWith(q)) score = 0;
      else if (name.includes(q)) score = 1;
      else if ((r.sub || '').toLowerCase().includes(q)) score = 2;
      else if (r.type === 'district' && (r.state || '').toLowerCase().startsWith(q)) score = 3;
      if (score >= 0) scored.push({ r, score });
    }
    scored.sort((a, b) => a.score - b.score || a.r.name.localeCompare(b.r.name));
    const hits = scored.slice(0, LIMIT).map((s) => s.r);

    box.hidden = false;
    input.setAttribute('aria-expanded', 'true');
    box.innerHTML =
      head(scored.length, q) +
      chipsHtml() +
      (hits.length
        ? hits
            .map(
              (h, i) =>
                `<button class="hit" data-i="${i}"><b>${esc(h.name)}</b><span>${esc(
                  h.sub || labelOf(h)
                )}</span></button>`
            )
            .join('')
        : `<div class="empty">Nothing matched “${esc(q)}”. Try “Chilika”, “Aravalli”, “Harappa” or “Nepal”.</div>`);

    wireChips(box, run);
    box.querySelectorAll('.hit').forEach((el) => {
      el.addEventListener('click', async () => {
        const hit = hits[Number(el.dataset.i)];
        closeBox();
        input.blur();
        try {
          await goTo(hit);
          /* the result is also a card: the facts the index carries, and the two
             ways out to read more about the name that was searched */
          featureCard.show({
            title: hit.name,
            kicker: labelOf(hit),
            facts: [
              ['Where', hit.state || ''],
              ['Detail', hit.sub || ''],
              ['Layer', hit.layer ? hit.layer.replace(/^w-/, '').replace(/-/g, ' ') : ''],
            ],
            query: hit.name + (hit.type === 'district' && hit.state ? ' ' + hit.state : ''),
            /* the index stores centre as [lng, lat] */
            point: Array.isArray(hit.center) ? { lat: hit.center[1], lng: hit.center[0] } : null,
          });
        } catch (err) {
          console.error('search goTo', err);
          setStatus('That result could not be opened.', true);
          setTimeout(() => setStatus(''), 3200);
        }
      });
    });
  };

  input.addEventListener('input', run);
  input.addEventListener('focus', run);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeBox();
      input.blur();
    }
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

/* --------------------------------------------------------------- fragments */
function labelOf(h) {
  if (h.type === 'state') return 'State / UT';
  if (h.type === 'district') return h.state || 'District';
  if (h.type === 'country') return 'Country';
  if (h.type === 'bloc') return 'Bloc';
  if (h.type === 'river') return 'River';
  if (h.type === 'range') return 'Range / plateau';
  if (h.type === 'park') return 'Protected area';
  if (h.type === 'ramsar') return 'Ramsar site';
  if (h.type === 'history') return 'Heritage site';
  if (h.type === 'world-feature') {
    const byGroup = {
      volcano: 'Volcano', 'sea-world': 'Sea or gulf', strait: 'Strait or channel',
    };
    return byGroup[h.group] || 'World feature';
  }
  if (h.type === 'layer-feature') {
    const byGroup = {
      city: 'City', peak: 'Peak', zone: 'Physiographic zone', sea: 'Sea, gulf or strait',
      pass: 'Mountain pass', dam: 'Dam or hydel project', port: 'Port or waterway',
      airport: 'Airport',
      news: 'Place in the news', lake: 'Lake',
      coalfield: 'Coalfield', mineral: 'Mineral deposit', critical: 'Critical mineral',
    };
    return byGroup[h.group] || 'Layer feature';
  }
  return h.group || 'Result';
}

function head(count, q) {
  const right = q
    ? count + ' match' + (count === 1 ? '' : 'es')
    : 'Search the atlas';
  return '<div class="head"><span>' + esc(right) + '</span><span>' + esc(filterLabel()) + '</span></div>';
}

function filterLabel() {
  const c = CHIPS.find((x) => x.key === filter);
  return c ? c.label : 'All';
}

function chipsHtml() {
  return (
    '<div class="chips" style="padding:0 6px 6px">' +
    CHIPS.map(
      (c) =>
        `<button class="chip ${filter === c.key ? 'primary' : ''}" data-filter="${c.key}">${c.label}</button>`
    ).join('') +
    '</div>'
  );
}

function idleHint(pool) {
  const counts = {};
  pool.forEach((r) => {
    counts[r.group] = (counts[r.group] || 0) + 1;
  });
  const bits = [
    ['state', 'states/UTs'],
    ['district', 'districts'],
    ['river', 'rivers'],
    ['range', 'ranges'],
    ['peak', 'peaks'],
    ['city', 'cities'],
    ['zone', 'physiographic zones'],
    ['sea', 'seas and straits'],
    ['pass', 'mountain passes'],
    ['dam', 'dams'],
    ['port', 'ports and waterways'],
    ['airport', 'airports'],
    ['coalfield', 'coalfields'],
    ['mineral', 'mineral deposits'],
    ['critical', 'critical mineral sites'],
    ['park', 'parks & sanctuaries'],
    ['ramsar', 'Ramsar sites'],
    ['history', 'heritage pins'],
    ['world', 'countries & blocs'],
  ]
    .filter(([k]) => counts[k])
    .map(([k, label]) => counts[k].toLocaleString('en-IN') + ' ' + label);
  return (
    '<div class="empty">Type a name — ' +
    (bits.length ? bits.join(', ') : 'nothing in this filter') +
    '. Picking a result flies to it and switches its layer on.</div>'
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

/* -------------------------------------------------------------- the camera */
function fitBbox(bbox, opts = {}) {
  if (!bbox || !app.map) return;
  app.map.fitBounds(
    [
      [bbox[0], bbox[1]],
      [bbox[2], bbox[3]],
    ],
    {
      padding: { top: 90, bottom: 70, left: 60, right: 60 },
      maxZoom: 9.5,
      duration: 800,
      ...opts,
    }
  );
}

let searchPopup = null;

function showPopup(hit) {
  const m = app.map;
  if (!m) return;
  const where = hit.center || (hit.bbox ? [(hit.bbox[0] + hit.bbox[2]) / 2, (hit.bbox[1] + hit.bbox[3]) / 2] : null);
  if (!where) return;
  if (!searchPopup) searchPopup = new maplibregl.Popup({ closeButton: true, offset: 10 });
  searchPopup
    .setLngLat(where)
    .setHTML(
      '<strong>' + esc(hit.name) + '</strong><br><span style="opacity:.7">' + esc(hit.sub || labelOf(hit)) + '</span>'
    )
    .addTo(m);
}

/* Switching mode has to go through the atlas's own controls: app.js owns setMode,
   the mode buttons call it directly, and the drawer's <select> carries the four
   India modes only (World is a top-bar tab), so the button is tried first. */
function requestMode(mode) {
  const btn = document.querySelector('.mode[data-mode="' + mode + '"]');
  if (btn) {
    btn.click();
    return true;
  }
  const picker = document.getElementById('mode-select');
  if (picker) {
    picker.value = mode;
    if (picker.value === mode) {
      picker.dispatchEvent(new Event('change'));
      return true;
    }
  }
  return false;
}

async function ensureWorld() {
  if (app.mode === 'world' && app.world.geo) return;
  requestMode('world');
  for (let i = 0; i < 60 && !app.world.geo; i++) {
    await new Promise((r) => setTimeout(r, 100));
  }
  await new Promise((r) => setTimeout(r, 120));
}

async function ensureMode(mode) {
  if (app.mode === mode) return;
  requestMode(mode);
  await new Promise((r) => setTimeout(r, 420));
}

/* poll a condition for up to `ms`, resolving with the value or null */
async function waitFor(fn, ms) {
  const step = 80;
  for (let waited = 0; waited <= ms; waited += step) {
    const v = fn();
    if (v) return v;
    await new Promise((r) => setTimeout(r, step));
  }
  return null;
}

async function goTo(hit) {
  if (!hit) return;

  /* --- a state: hand it to the atlas, which fits and opens the dossier ----- */
  if (hit.type === 'state') {
    if (app.hooks.selectState) app.hooks.selectState(hit.name);
    return;
  }

  /* --- a district: select its state without refitting, then zoom in ------ */
  if (hit.type === 'district') {
    if (app.mode !== 'explore') await ensureMode('explore');
    if (app.hooks.selectState) app.hooks.selectState(hit.state, { fit: false });
    /* the state's district file arrives asynchronously, and the old state's features
       may still be in place, so wait for this district of this state specifically */
    const found = await waitFor(
      () =>
        app.districtGeo &&
        app.districtGeo.features.find(
          (x) => x.properties.district === hit.name && x.properties.st_nm === hit.state
        ),
      2500
    );
    if (app.hooks.focusDistrict) app.hooks.focusDistrict(hit.name);
    if (app.hooks.crumbs) app.hooks.crumbs('district', { state: hit.state, district: hit.name });
    if (found && app.hooks.clickDistrict) app.hooks.clickDistrict(found.properties);
    return;
  }

  /* --- a world physical feature: World mode owns those layers ------------ */
  if (hit.layer && hit.layer.startsWith('w-')) {
    const key = hit.layer.slice(2);
    await ensureWorld();
    await worldPhysical.toggle(key, true);
    const box = document.querySelector('[data-world-layer="' + key + '"]');
    if (box) box.checked = true;
    if (hit.center && app.map) {
      app.map.flyTo({ center: hit.center, zoom: Math.max(app.map.getZoom(), 3.4), duration: 800 });
    }
    showPopup(hit);
    return;
  }

  /* --- a physical layer: switch it on, fly, then name it ------------------ */
  if (hit.layer) {
    if (app.mode !== 'explore' && app.mode !== 'mapsplus') await ensureMode('explore');
    /* an UPSC overlay is not in this module's table: its own checkbox owns it */
    const viaUpsc = await ensureUpsc(hit.layer);
    if (!viaUpsc) {
      layers.setVisibility(hit.layer, true);
      const ensure = ENSURERS[hit.layer];
      if (ensure) {
        try {
          await ensure();
        } catch (err) {
          console.error('layer', hit.layer, err);
        }
      }
      const box = document.querySelector('[data-layer="' + hit.layer + '"]');
      if (box) box.checked = true;
      if (app.hooks.refreshLayerCounts) app.hooks.refreshLayerCounts();
    }
    if (hit.bbox) fitBbox(hit.bbox);
    else if (hit.center && app.map) {
      app.map.flyTo({ center: hit.center, zoom: Math.max(app.map.getZoom(), 5.5), duration: 700 });
    }
    showPopup(hit);
    return;
  }

  /* --- a heritage pin: switch History on, then open the site -------------- */
  if (hit.type === 'history') {
    const coll = (app.siteData && app.siteData.collections && app.siteData.collections[hit.collection]) || null;
    const site = coll && (coll.sites || []).find((s) => s.name === hit.name);
    if (app.mode !== 'history') {
      await ensureMode('history');
      thematic.setSiteCollections([hit.collection]);
    } else if (!(app.sitesActive || []).includes(hit.collection)) {
      thematic.setSiteCollections([...(app.sitesActive || []), hit.collection]);
    }
    if (hit.center && app.map) {
      app.map.flyTo({ center: hit.center, zoom: Math.max(app.map.getZoom(), 6.2), duration: 800 });
    }
    if (site) {
      study.openSite({ ...site, title: (coll && coll.title) || 'Heritage site', era: site.era || (coll && coll.era) });
    } else {
      showPopup(hit);
    }
    return;
  }

  /* --- a country or a bloc: the world atlas owns those -------------------- */
  if (hit.type === 'country') {
    await ensureWorld();
    world.focusCountry(hit.iso3);
    return;
  }

  if (hit.type === 'bloc') {
    await ensureWorld();
    world.setBloc(hit.bloc);
    if (hit.bbox) fitBbox(hit.bbox, { maxZoom: 4 });
    setStatus(hit.name + ' — members are shaded on the world map. ' + (hit.sub || ''));
    setTimeout(() => setStatus(''), 4200);
    return;
  }

  /* --- anything else: just go there -------------------------------------- */
  if (hit.bbox) fitBbox(hit.bbox);
  showPopup(hit);
}

/* news-filter.js — narrow the Places-in-News layer by year, category or country.
 *
 * The layer carries 40 curated, dated places. Read as a whole it is a scatter of
 * dots; the question a reader actually has is "what happened in 2025" or "which
 * of these are chokepoints". This module adds that question as three selects and
 * answers it by filtering the MapLibre layers in place — the data is already on
 * the map, so nothing is refetched.
 *
 * It listens to two events the overlay module already dispatches, so no other
 * file needs to know it exists:
 *   bm:upsc-state   { key, state, count }   show or hide the bar
 *   bm:upsc-feature { layer, properties, lngLat }   open the shared card
 *
 * buildFilter() is exported and pure so the filter expression can be tested
 * without a map.
 */

import { app, getJSON } from './state.js';
import { DATA } from './config.js';
import * as featureCard from './feature-card.js';

const KEY = 'places-in-news';
const POINTS = 'upsc-' + KEY + '-pt';
const LABELS = 'upsc-' + KEY + '-lbl';

const ALL = 'all';
const sel = { year: ALL, category: ALL, country: ALL };
let places = null;
let loading = null;
let bound = false;

/* --------------------------------------------------------------- the filter */
/** Build a MapLibre filter expression, or null when nothing is narrowed. */
export function buildFilter(s = sel) {
  const parts = [];
  if (s.year !== ALL) parts.push(['==', ['slice', ['get', 'date'], 0, 4], s.year]);
  if (s.category !== ALL) parts.push(['==', ['get', 'category'], s.category]);
  if (s.country !== ALL) parts.push(['==', ['get', 'country'], s.country]);
  return parts.length ? ['all', ...parts] : null;
}

/** How many places the current selection matches. Pure, so it is testable. */
export function matching(s = sel, list = places || []) {
  return list.filter((p) => {
    if (s.year !== ALL && String(p.date || '').slice(0, 4) !== s.year) return false;
    if (s.category !== ALL && p.category !== s.category) return false;
    if (s.country !== ALL && p.country !== s.country) return false;
    return true;
  }).length;
}

export function currentSelection() {
  return { ...sel };
}

/* ------------------------------------------------------------------- the UI */
const el = (id) => document.getElementById(id);

function options(values) {
  return '<option value="' + ALL + '">All</option>' +
    values.map((v) => '<option value="' + v.replace(/"/g, '&quot;') + '">' + v + '</option>').join('');
}

function unique(list, pick) {
  return [...new Set(list.map(pick).filter(Boolean))].sort((a, b) => String(b).localeCompare(String(a)));
}

function paint() {
  const count = el('news-filter-count');
  if (!count || !places) return;
  const n = matching(sel);
  count.textContent = n === places.length
    ? places.length + ' places'
    : n + ' of ' + places.length + ' places';
}

function applyFilter() {
  const m = app.map;
  const f = buildFilter(sel);
  if (!m) return;
  [POINTS, LABELS].forEach((id) => {
    if (m.getLayer(id)) m.setFilter(id, f);
  });
}

function reset() {
  sel.year = ALL;
  sel.category = ALL;
  sel.country = ALL;
  ['nf-year', 'nf-category', 'nf-country'].forEach((id) => {
    const node = el(id);
    if (node) node.value = ALL;
  });
  applyFilter();
  paint();
}

function render() {
  const box = el('news-filter');
  if (!box || !places) return;
  const years = unique(places, (p) => String(p.date || '').slice(0, 4));
  const cats = [...new Set(places.map((p) => p.category).filter(Boolean))].sort();
  const countries = [...new Set(places.map((p) => p.country).filter(Boolean))].sort();

  box.innerHTML =
    '<div class="nf-head"><b>Places in the news</b><span id="news-filter-count"></span></div>' +
    '<div class="nf-row">' +
    '<label>Year<select id="nf-year">' + options(years) + '</select></label>' +
    '<label>Category<select id="nf-category">' + options(cats) + '</select></label>' +
    '<label>Country<select id="nf-country">' + options(countries) + '</select></label>' +
    '<button type="button" class="nf-reset" id="nf-reset">Reset</button>' +
    '</div>';

  const on = (id, field) => {
    const node = el(id);
    if (node) node.addEventListener('change', () => { sel[field] = node.value; applyFilter(); paint(); });
  };
  on('nf-year', 'year');
  on('nf-category', 'category');
  on('nf-country', 'country');
  const r = el('nf-reset');
  if (r) r.addEventListener('click', reset);
  paint();
}

function show(visible) {
  const box = el('news-filter');
  if (box) box.hidden = !visible;
}

/* -------------------------------------------------------- feature card open */
function openCard(detail) {
  const p = (detail && detail.properties) || {};
  const facts = [
    ['Where', p.region || ''],
    ['Country', p.country || ''],
    ['In the news', p.date || ''],
    ['Category', p.category || ''],
    ['Why it matters', p.news_summary || ''],
    ['Syllabus', p.syllabus_link || ''],
    ['Verified', p.verified ? 'source checked' : ''],
  ];
  const point = detail && detail.lngLat ? { lat: detail.lngLat.lat, lng: detail.lngLat.lng } : null;
  featureCard.show({
    title: p.name || 'Place in the news',
    kicker: 'Places in the news',
    facts,
    query: [p.name, p.region, p.country].filter(Boolean).join(', '),
    point,
    source: p.source || '',
  });
}

/* ------------------------------------------------------------------- wiring */
export async function initNewsFilter() {
  if (bound) return places;
  bound = true;

  document.addEventListener('bm:upsc-state', (e) => {
    const d = (e && e.detail) || {};
    if (d.key !== KEY) return;
    if (d.state === 'loaded') { show(true); applyFilter(); }
    else if (d.state === 'hidden') show(false);
  });

  document.addEventListener('bm:upsc-feature', (e) => {
    const d = (e && e.detail) || {};
    if (d.layer !== KEY) return;
    openCard(d);
  });

  /* a basemap style change rebuilds the overlay layers, which drops the filter */
  if (app.map) {
    app.map.on('style.load', () => setTimeout(applyFilter, 0));
  }

  if (!loading) {
    loading = (async () => {
      try {
        const raw = await getJSON(DATA + '/themes/places-in-news.json');
        places = (raw && raw.places) || [];
      } catch (err) {
        console.warn('news filter: places-in-news.json did not load', err);
        places = [];
      }
      render();
      return places;
    })();
  }
  return loading;
}

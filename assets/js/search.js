/* search.js — instant search over states and districts, with category chips. */

import { DATA } from './config.js';
import { app, getJSON } from './state.js';
import * as world from './world.js';

let index = [];
let filter = 'all';
const LIMIT = 12;

const esc = (s) =>
  String(s === undefined || s === null ? '' : s).replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])
  );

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

  const closeBox = () => {
    box.hidden = true;
    input.setAttribute('aria-expanded', 'false');
  };

  const run = () => {
    const q = input.value.trim().toLowerCase();
    /* the same box searches whichever atlas is on screen */
    const pool = inWorld()
      ? app.world.geo.features.map((f) => ({
          type: 'country',
          name: f.properties.name,
          iso3: f.properties.iso3,
          state: f.properties.continent,
        }))
      : filter === 'all' ? index : index.filter((r) => r.type === filter);
    if (!q) {
      box.hidden = false;
      input.setAttribute('aria-expanded', 'true');
      box.innerHTML =
        head(pool.length, q) +
        (inWorld()
          ? '<div class="empty">Type a country name — ' + pool.length +
            ' countries, plus their population and GDP in the World panel.</div>'
          : '<div class="empty">Type a state, UT or district name — 36 states/UTs and ' +
            index.filter((r) => r.type === 'district').length +
            ' districts are indexed.</div>');
      wireChips(box, run);
      return;
    }
    const hits = pool
      .filter((r) => r.name.toLowerCase().includes(q))
      .sort((a, b) => {
        const sa = a.name.toLowerCase().startsWith(q) ? 0 : 1;
        const sb = b.name.toLowerCase().startsWith(q) ? 0 : 1;
        return sa - sb || a.name.localeCompare(b.name);
      })
      .slice(0, LIMIT);

    box.hidden = false;
    input.setAttribute('aria-expanded', 'true');
    box.innerHTML =
      head(pool.filter((r) => r.name.toLowerCase().includes(q)).length, q) +
      (hits.length
        ? hits
            .map(
              (h, i) =>
                `<button class="hit" data-i="${i}"><b>${esc(h.name)}</b><span>${esc(
                  h.type === 'state' ? 'State / UT' : h.state || 'Country'
                )}</span></button>`
            )
            .join('')
        : '<div class="empty">Nothing matched. Try “Madhya”, “Chilika” or “Kerala”.</div>');

    wireChips(box, run);
    box.querySelectorAll('.hit').forEach((el) => {
      el.addEventListener('click', () => {
        const hit = hits[Number(el.dataset.i)];
        goTo(hit);
        closeBox();
        input.blur();
      });
    });
  };

  input.addEventListener('input', run);
  input.addEventListener('focus', run);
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

function head(count, q) {
  const chips = inWorld()
    ? ''
    : '<span class="chips">' +
      ['all', 'state', 'district']
        .map(
          (k) =>
            `<button class="chip ${filter === k ? 'primary' : ''}" data-filter="${k}">${
              k === 'all' ? 'All' : k === 'state' ? 'States' : 'Districts'
            }</button>`
        )
        .join('') +
      '</span>';
  return (
    '<div class="head"><span>' +
    (q ? count + ' match' + (count === 1 ? '' : 'es') : inWorld() ? 'Search the world' : 'Search the atlas') +
    '</span>' + chips + '</div>'
  );
}

function inWorld() {
  return app.mode === 'world' && app.world.geo && app.world.geo.features;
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

function goTo(hit) {
  if (!hit) return;
  if (hit.type === 'country') {
    world.focusCountry(hit.iso3);
    return;
  }
  if (hit.type === 'state') {
    if (app.hooks.selectState) app.hooks.selectState(hit.name);
    return;
  }
  if (app.hooks.selectState) app.hooks.selectState(hit.state, { fit: false });
  setTimeout(() => {
    if (app.hooks.focusDistrict) app.hooks.focusDistrict(hit.name);
    if (app.hooks.crumbs) app.hooks.crumbs('district', { state: hit.state, district: hit.name });
    const f = app.districtGeo && app.districtGeo.features.find((x) => x.properties.district === hit.name);
    if (f && app.hooks.clickDistrict) app.hooks.clickDistrict(f.properties);
  }, 160);
}

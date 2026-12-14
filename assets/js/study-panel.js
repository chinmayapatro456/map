/* study-panel.js — the right-hand drawer: state facts, exam notes, district chips. */

import { app, fmt } from './state.js';
/* PHASE-7: the panel's own labels follow the interface language; the notes
   themselves are content and stay English until Phase 2 owns translation. */
import { t, stateName, currentLang } from './i18n.js';

const esc = (s) =>
  String(s === undefined || s === null ? '' : s).replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])
  );

const panel = () => document.getElementById('study');
const body = () => document.getElementById('study-body');

export function close() {
  panel().hidden = true;
  if (app.hooks.crumbs) app.hooks.crumbs('india');
}

function open() {
  panel().hidden = false;
}

export function openState(props) {
  const code = String(props.st_code || '');
  const name = props.st_nm || 'Unnamed';
  const note = app.notes[code] || {};
  const ind = app.indicators[code] || {};
  const entry = app.index.find((e) => e.name === name) || {};

  document.getElementById('study-eyebrow').textContent = t('study.eyebrow');
  const shown = stateName(code, currentLang(), name);
  document.getElementById('study-title').innerHTML =
    esc(shown) + (code ? '<span class="code">' + esc(code) + '</span>' : '');

  const districts = (app.districtGeo && app.districtGeo.features) || [];
  const chips = districts
    .map((f) => f.properties.district)
    .filter(Boolean)
    .sort((a, b) => a.localeCompare(b));

  body().innerHTML = `
    <div class="stats">
      <div class="stat"><dt>${esc(t('study.capital'))}</dt><dd>${esc(note.capital || '—')}</dd></div>
      <div class="stat"><dt>${esc(t('study.districts'))}</dt><dd>${fmt(ind.districts ?? entry.districts ?? districts.length)}</dd></div>
      <div class="stat"><dt>${esc(t('study.area'))}</dt><dd>${ind.area_km2 ? fmt(ind.area_km2) + ' km²' : '—'}</dd></div>
      <div class="stat"><dt>${esc(t('study.code'))}</dt><dd>${esc(code || '—')}</dd></div>
    </div>

    ${note.zone ? `<div class="field"><h4>${esc(t('study.zone'))}</h4><p>${esc(note.zone)}</p></div>` : ''}
    ${note.drainage ? `<div class="field"><h4>${esc(t('study.drainage'))}</h4><p>${esc(note.drainage)}</p></div>` : ''}
    ${note.forest ? `<div class="field"><h4>${esc(t('study.forest'))}</h4><p>${esc(note.forest)}</p></div>` : ''}

    ${note.exam_notes && note.exam_notes.length
      ? `<div class="field"><h4>${esc(t('study.examNotes'))}</h4><ul class="notes">${note.exam_notes
          .map((n) => '<li>' + esc(n) + '</li>')
          .join('')}</ul></div>`
      : ''}

    ${note.heritage_sites && note.heritage_sites.length
      ? `<div class="field"><h4>${esc(t('study.heritage'))}</h4><div class="chips">${note.heritage_sites
          .map((h) => '<span class="chip plain">' + esc(h) + '</span>')
          .join('')}</div></div>`
      : ''}

    <div class="field">
      <h4>${esc(t('study.districtList'))}</h4>
      <div class="chips">${chips
        .map((d) => `<button data-district="${esc(d)}">${esc(d)}</button>`)
        .join('') || '<span class="chip plain">No district file listed</span>'}</div>
    </div>

    <div class="study-actions">
      <button id="back-india">${esc(t('study.back'))}</button>
      <button id="copy-link">${esc(t('study.copyLink'))}</button>
    </div>
    <p class="foot-note">Area is computed from the boundary file, so it differs slightly from Census figures. Notes: NCERT, MoEFCC, UNESCO.</p>
  `;

  body().querySelectorAll('[data-district]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const d = btn.dataset.district;
      if (app.hooks.focusDistrict) app.hooks.focusDistrict(d);
      if (app.hooks.crumbs) app.hooks.crumbs('district', { state: name, district: d });
    });
  });

  const back = document.getElementById('back-india');
  if (back) back.addEventListener('click', () => { if (app.hooks.resetView) app.hooks.resetView(); });

  const copy = document.getElementById('copy-link');
  if (copy) {
    copy.addEventListener('click', async () => {
      const url = app.hooks.link ? app.hooks.link() : location.href;
      try {
        await navigator.clipboard.writeText(url);
        copy.textContent = 'Copied';
      } catch {
        copy.textContent = url;
      }
      setTimeout(() => (copy.textContent = t('study.copyLink')), 1600);
    });
  }

  open();
}

export function openDistrict(props) {
  const name = props.district || 'District';
  const state = props.st_nm || app.districtState || '';
  document.getElementById('study-eyebrow').textContent = 'District · ' + esc(state);
  document.getElementById('study-title').innerHTML = esc(name);
  body().innerHTML = `
    <div class="stats">
      <div class="stat"><dt>State / UT</dt><dd>${esc(state)}</dd></div>
      <div class="stat"><dt>District code</dt><dd>${esc(props.dt_code || '—')}</dd></div>
    </div>
    <div class="field">
      <h4>Study notes</h4>
      <p>District-level notes are not in this dataset yet. Add them in
      <code>data/notes/districts-notes.json</code> keyed by <code>dt_code</code>, and the panel picks
      them up without touching the geometry.</p>
    </div>
    <div class="study-actions">
      <button id="back-state">Back to ${esc(state)}</button>
    </div>
  `;
  const back = document.getElementById('back-state');
  if (back) {
    back.addEventListener('click', () => {
      if (app.hooks.selectState) app.hooks.selectState(state, { fit: false });
      if (app.hooks.crumbs) app.hooks.crumbs('state', { state });
    });
  }
  open();
}

/* ------------------------------------------------------------ World mode */
/* A country dossier: the same drawer, fed from data/world/countries.geojson
   and the bloc membership in data/world/blocs.json. */
export function openCountry(props) {
  const p = props || {};
  const iso = String(p.iso3 || '');
  document.getElementById('study-eyebrow').textContent = 'Country · ' + (p.continent || 'World');
  document.getElementById('study-title').innerHTML =
    esc(p.name || 'Country') + (iso ? '<span class="code">' + esc(iso) + '</span>' : '');

  const perPerson = p.gdp_md && p.pop ? (p.gdp_md * 1e6) / p.pop : null;
  const money = (v) => (typeof v === 'number' ? 'US$ ' + fmt(Math.round(v)) : '—');

  const blocs = (app.world.blocs || [])
    .filter((b) => b.members.includes(iso) || (b.partners || []).includes(iso))
    .map((b) =>
      '<span class="chip plain">' + esc(b.name) +
      (b.partners && b.partners.includes(iso) ? ' · partner' : '') + '</span>'
    );

  body().innerHTML = `
    <div class="stats">
      <div class="stat"><dt>Population</dt><dd>${p.pop ? fmt(p.pop) : '—'}</dd></div>
      <div class="stat"><dt>GDP, nominal</dt><dd>${typeof p.gdp_md === 'number' ? 'US$ ' + (p.gdp_md / 1000).toFixed(p.gdp_md >= 100000 ? 0 : 1) + ' bn' : '—'}</dd></div>
      <div class="stat"><dt>GDP per person</dt><dd>${money(perPerson)}</dd></div>
      <div class="stat"><dt>Income group</dt><dd>${esc(p.income || '—')}</dd></div>
    </div>

    <div class="field">
      <h4>Where it sits</h4>
      <p>${esc(p.subregion || '—')}${p.region ? ' · ' + esc(p.region) : ''}${p.sovereign && p.sovereign !== p.name ? ' · part of ' + esc(p.sovereign) : ''}</p>
    </div>

    <div class="field">
      <h4>Groupings</h4>
      <div class="chips">${blocs.length ? blocs.join('') : '<span class="chip plain">Not in any bloc this atlas tracks</span>'}</div>
    </div>

    <div class="field">
      <h4>Study angle</h4>
      <p>Click another country to compare, or shade the map by population, GDP or income
      group in the World panel. Blocs overlap — a country can sit in BRICS+, the G20 and
      the SCO at once.</p>
    </div>

    <div class="study-actions">
      <button id="back-world">Back to the world</button>
      <button id="copy-link">Copy link</button>
    </div>
    <p class="foot-note">Population and GDP are Natural Earth estimates${p.pop_year ? ' (' + esc(p.pop_year) + ')' : ''}, not current official figures. Bloc membership follows each group's published list, December 2026.</p>
  `;

  const back = document.getElementById('back-world');
  if (back) {
    back.addEventListener('click', () => { if (app.hooks.worldReset) app.hooks.worldReset(); });
  }
  const copy = document.getElementById('copy-link');
  if (copy) {
    copy.addEventListener('click', async () => {
      const url = app.hooks.link ? app.hooks.link() : location.href;
      try {
        await navigator.clipboard.writeText(url);
        copy.textContent = 'Copied';
      } catch {
        copy.textContent = url;
      }
      setTimeout(() => (copy.textContent = t('study.copyLink')), 1600);
    });
  }
  open();
}

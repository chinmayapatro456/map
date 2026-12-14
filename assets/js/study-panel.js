/* study-panel.js — the right-hand drawer. Every dossier has three tabs:
   Overview & Top States, State-Wise Data and Exam Notes. A state, a district,
   a heritage site and a country each open the same drawer. */

import { app, fmt, valueOf, labelOf, ranking, effectiveMap } from './state.js';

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

/* --------------------------------------------------------------- tab shell */
const TABS = [
  { key: 'overview', label: 'Overview & Top States' },
  { key: 'data', label: 'State-Wise Data' },
  { key: 'notes', label: 'Exam Notes' },
];

function shell(tabs, active, contents) {
  return (
    '<div class="study-tabs" role="tablist">' +
    tabs
      .map(
        (t) =>
          `<button role="tab" data-tab="${t.key}" class="${t.key === active ? 'is-active' : ''}" aria-selected="${
            t.key === active ? 'true' : 'false'
          }">${t.label}</button>`
      )
      .join('') +
    '</div>' +
    tabs
      .map(
        (t) =>
          `<div class="study-tab" data-tab-body="${t.key}" ${t.key === active ? '' : 'hidden'}>${
            contents[t.key] || ''
          }</div>`
      )
      .join('')
  );
}

function wireTabs() {
  const root = body();
  root.querySelectorAll('[data-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const key = btn.dataset.tab;
      app.studyTab = key;
      root.querySelectorAll('[data-tab]').forEach((b) => {
        const on = b.dataset.tab === key;
        b.classList.toggle('is-active', on);
        b.setAttribute('aria-selected', String(on));
      });
      root.querySelectorAll('[data-tab-body]').forEach((el) => {
        el.hidden = el.dataset.tabBody !== key;
      });
    });
  });
}

/* --------------------------------------------------------- shared fragments */
function activeMapCard(stCode) {
  const m = app.activeMap;
  if (!m || m.kind === 'sites') return '';
  const v = labelOf(stCode);
  const unit = m.unit ? ' ' + esc(m.unit) : '';
  return `
    <div class="field">
      <h4>${esc(m.title)}</h4>
      <p class="big-value">${esc(v)}${unit}</p>
      <p class="foot-note">${esc([m.year, m.source, m.coverage].filter(Boolean).join(' · '))}</p>
    </div>`;
}

function rankingList(limit = 5) {
  const rows = ranking();
  if (!rows.length) return '';
  const m = effectiveMap();
  const unit = m && m.unit ? ' ' + esc(m.unit) : '';
  const top = rows.slice(0, limit);
  const bottom = rows.slice(-limit).reverse();
  const line = (r, i) => `
    <li><span class="rank">${i + 1}</span>
      <button data-goto="${esc(r.name)}">${esc(r.name)}</button>
      <span class="rank-value">${esc(labelOf(r.code))}${unit}</span></li>`;
  return `
    <div class="field">
      <h4>Top ${top.length} — ${esc(m.title)}</h4>
      <ol class="rank-list">${top.map(line).join('')}</ol>
      <h4>Lowest ${bottom.length}</h4>
      <ol class="rank-list low">${bottom.map(line).join('')}</ol>
    </div>`;
}

function dataTable(stCode) {
  const rows = ranking();
  const m = effectiveMap();
  const unit = m && m.unit ? ' ' + esc(m.unit) : '';
  const title = m.title;

  if (!app.activeMap) {
    /* no thematic map painted: fall back to what the boundary file gives us */
    const fallback = app.index
      .map((e) => {
        const ind = app.indicators[e.st_code] || {};
        return `<tr class="${e.st_code === stCode ? 'is-current' : ''}">
          <td><button data-goto="${esc(e.name)}">${esc(e.name)}</button></td>
          <td class="num">${fmt(ind.area_km2)}</td>
          <td class="num">${fmt(ind.districts)}</td></tr>`;
      })
      .join('');
    return `
      <p class="tab-note">No thematic map is painted. Showing the two series every state always has — mapped area and district count.</p>
      <table class="data-table">
        <thead><tr><th>State / UT</th><th class="num">Area km²</th><th class="num">Districts</th></tr></thead>
        <tbody>${fallback}</tbody>
      </table>`;
  }

  return `
    <p class="tab-note">${esc(title)}${unit ? ' (' + unit.trim() + ')' : ''} — ${esc(
    [m && m.year, m && m.source].filter(Boolean).join(' · ')
  )}. ${esc((m && m.coverage) || '')}</p>
    <table class="data-table">
      <thead><tr><th>#</th><th>State / UT</th><th class="num">Value</th></tr></thead>
      <tbody>
        ${rows
          .map(
            (r, i) => `<tr class="${r.code === stCode ? 'is-current' : ''}">
              <td class="num muted">${i + 1}</td>
              <td><button data-goto="${esc(r.name)}">${esc(r.name)}</button></td>
              <td class="num">${esc(labelOf(r.code))}</td></tr>`
          )
          .join('')}
      </tbody>
    </table>`;
}

function examNotesBlock(note) {
  const bits = [];
  if (note.exam_notes && note.exam_notes.length) {
    bits.push(
      `<div class="field"><h4>Exam notes</h4><ul class="notes">${note.exam_notes
        .map((n) => '<li>' + esc(n) + '</li>')
        .join('')}</ul></div>`
    );
  }
  if (note.heritage_sites && note.heritage_sites.length) {
    bits.push(
      `<div class="field"><h4>Heritage &amp; sites</h4><div class="chips">${note.heritage_sites
        .map((h) => '<span class="chip plain">' + esc(h) + '</span>')
        .join('')}</div></div>`
    );
  }
  return bits.join('') || '<p class="tab-note">No exam notes for this state yet.</p>';
}

function wireGoto() {
  body().querySelectorAll('[data-goto]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (app.hooks.selectState) app.hooks.selectState(btn.dataset.goto);
    });
  });
}

/* ------------------------------------------------------------ a state / UT */
export function openState(props) {
  const code = String(props.st_code || '');
  const name = props.st_nm || 'Unnamed';
  const note = app.notes[code] || {};
  const ind = app.indicators[code] || {};
  const entry = app.index.find((e) => e.name === name) || {};

  document.getElementById('study-eyebrow').textContent = 'State / Union Territory';
  document.getElementById('study-title').innerHTML =
    esc(name) + (code ? '<span class="code">' + esc(code) + '</span>' : '');

  const districts = (app.districtGeo && app.districtGeo.features) || [];
  const chips = districts
    .map((f) => f.properties.district)
    .filter(Boolean)
    .sort((a, b) => a.localeCompare(b));

  const overview = `
    <div class="stats">
      <div class="stat"><dt>Capital</dt><dd>${esc(note.capital || '—')}</dd></div>
      <div class="stat"><dt>Districts</dt><dd>${fmt(ind.districts ?? entry.districts ?? districts.length)}</dd></div>
      <div class="stat"><dt>Mapped area</dt><dd>${ind.area_km2 ? fmt(ind.area_km2) + ' km²' : '—'}</dd></div>
      <div class="stat"><dt>State code</dt><dd>${esc(code || '—')}</dd></div>
    </div>
    ${activeMapCard(code)}
    ${rankingList(5)}
    ${note.zone ? `<div class="field"><h4>Physiographic zone</h4><p>${esc(note.zone)}</p></div>` : ''}
    ${note.drainage ? `<div class="field"><h4>Drainage</h4><p>${esc(note.drainage)}</p></div>` : ''}
    ${note.forest ? `<div class="field"><h4>Forest &amp; vegetation</h4><p>${esc(note.forest)}</p></div>` : ''}
    <div class="field">
      <h4>Districts — click to zoom</h4>
      <div class="chips">${
        chips.map((d) => `<button data-district="${esc(d)}">${esc(d)}</button>`).join('') ||
        '<span class="chip plain">No district file listed</span>'
      }</div>
    </div>
    <div class="study-actions">
      <button id="back-india">Back to India</button>
      <button id="copy-link">Copy link</button>
    </div>
    <p class="foot-note">Area is computed from the boundary file, so it differs slightly from Census figures. Notes: NCERT, MoEFCC, UNESCO.</p>
  `;

  body().innerHTML = shell(TABS, app.studyTab || 'overview', {
    overview,
    data: dataTable(code),
    notes: examNotesBlock(note),
  });

  wireTabs();
  wireGoto();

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
      if (app.hooks.syncHash) app.hooks.syncHash();
      const url = location.origin + location.pathname + location.hash;
      try {
        await navigator.clipboard.writeText(url);
        copy.textContent = 'Copied';
      } catch {
        copy.textContent = url;
      }
      setTimeout(() => (copy.textContent = 'Copy link'), 1600);
    });
  }

  open();
}

/* ---------------------------------------------------------------- district */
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

/* ------------------------------------------------------------ a heritage pin */
export function openSite(site) {
  const name = site.name || 'Site';
  document.getElementById('study-eyebrow').textContent = site.title ? esc(site.title) : 'Heritage site';
  document.getElementById('study-title').innerHTML = esc(name);

  const inside = site.in_india !== false;
  body().innerHTML = `
    <div class="stats">
      <div class="stat"><dt>Location</dt><dd>${esc(site.state || '—')}</dd></div>
      <div class="stat"><dt>Coordinates</dt><dd class="mono">${esc(
        typeof site.lat === 'number' ? site.lat.toFixed(3) + '°N, ' + site.lon.toFixed(3) + '°E' : '—'
      )}</dd></div>
    </div>
    ${site.era ? `<div class="field"><h4>Period</h4><p>${esc(site.era)}</p></div>` : ''}
    ${site.note ? `<div class="field"><h4>Why it matters</h4><p>${esc(site.note)}</p></div>` : ''}
    ${
      inside
        ? ''
        : '<p class="tab-note">This site lies outside present-day India, so it is drawn in grey on the map.</p>'
    }
    <div class="study-actions">
      <button id="copy-link">Copy link</button>
    </div>
    <p class="foot-note">Coordinates come from the published site record; they mark the site, not its boundary.</p>
  `;
  const copy = document.getElementById('copy-link');
  if (copy) {
    copy.addEventListener('click', async () => {
      if (app.hooks.syncHash) app.hooks.syncHash();
      const url = location.origin + location.pathname + location.hash;
      try {
        await navigator.clipboard.writeText(url);
        copy.textContent = 'Copied';
      } catch {
        copy.textContent = url;
      }
      setTimeout(() => (copy.textContent = 'Copy link'), 1600);
    });
  }
  open();
}

/* ----------------------------------------------------------------- a country */
export function openCountry(props) {
  const clean = (v) => String(v || '').replace(/^\d+\.\s*/, '').trim();
  document.getElementById('study-eyebrow').textContent = 'Country · World atlas';
  document.getElementById('study-title').innerHTML =
    esc(props.name || 'Country') +
    (props.iso3 ? '<span class="code">' + esc(props.iso3) + '</span>' : '');

  const pop = typeof props.pop === 'number' ? Number(props.pop).toLocaleString('en-IN') : '—';
  const gdp =
    typeof props.gdp_md === 'number'
      ? 'US$ ' + Math.round(props.gdp_md / 1000).toLocaleString('en-IN') + ' bn'
      : '—';

  const blocs = (app.world.blocs && app.world.blocs.blocs) || {};
  const memberOf = Object.entries(blocs)
    .filter(([, b]) => Array.isArray(b.members) && b.members.includes(props.iso3))
    .map(([, b]) => b.title);

  body().innerHTML = `
    <div class="stats">
      <div class="stat"><dt>Population</dt><dd>${pop}</dd></div>
      <div class="stat"><dt>GDP</dt><dd>${gdp}</dd></div>
      <div class="stat"><dt>Continent</dt><dd>${esc(props.continent || '—')}</dd></div>
      <div class="stat"><dt>Income group</dt><dd>${esc(clean(props.income_grp) || '—')}</dd></div>
    </div>
    ${
      memberOf.length
        ? `<div class="field"><h4>Member of</h4><div class="chips">${memberOf
            .map((b) => '<span class="chip plain">' + esc(b) + '</span>')
            .join('')}</div></div>`
        : ''
    }
    <div class="field">
      <h4>Region</h4>
      <p>${esc([props.subregion, props.region].filter(Boolean).join(' · ') || '—')}</p>
    </div>
    <p class="foot-note">Population and GDP are Natural Earth estimates (${esc(
      String(props.pop_year || '')
    )} and ${esc(String(props.gdp_year || ''))}); income group follows the World Bank classification carried by Natural Earth.</p>
  `;
  open();
}

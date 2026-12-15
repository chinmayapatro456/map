/* sources.js — the "Data & sources" modal.
 *
 * PHASE-3: every layer's provenance lives in data/meta/provenance.json (source,
 * licence, retrieval date, vintage, limitations). The footer used to carry a long
 * paragraph that nobody read; this renders the same information as a table, per
 * layer, with the limitations shown rather than buried.
 *
 * The modal degrades quietly: if the file is missing or malformed, the footer line
 * stays and the button says so instead of opening an empty dialog.
 */

import { FEEDBACK_EMAIL, BUILD } from './config.js';

const esc = (s) =>
  String(s === undefined || s === null ? '' : s).replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])
  );

let cache = null;

async function loadProvenance() {
  if (cache) return cache;
  const res = await fetch('./data/meta/provenance.json');
  if (!res.ok) throw new Error('provenance.json → HTTP ' + res.status);
  cache = await res.json();
  return cache;
}

/* Corrections are the cheapest data-quality pipeline a study atlas has. The
   link pre-fills the layer, its source and the current view, so a reader does
   not have to describe what they were looking at. */
function reportHref(rec) {
  const subject = 'Bharat Map correction: ' + (rec.name || 'a layer');
  const body =
    'Layer: ' + (rec.name || '') +
    '\nSource the atlas names: ' + (rec.source || '') +
    '\nVintage: ' + (rec.vintage || '') +
    '\n\nWhat is wrong (a figure, a name, a location):\n\n\n' +
    'What it should be, and the source for the correction:\n\n\n' +
    '---\nView: ' + location.origin + location.pathname + (location.hash || '') +
    '\nBuild: ' + BUILD.label + ' (v' + BUILD.version + ')';
  return 'mailto:' + FEEDBACK_EMAIL + '?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(body);
}

const link = (url, text) =>
  url ? `<a href="${esc(url)}" target="_blank" rel="noopener">${esc(text)}</a>` : esc(text);

function row(key, rec) {
  const count =
    rec.count === null || rec.count === undefined
      ? '—'
      : Number(rec.count).toLocaleString('en-IN');
  const limits = (rec.limitations || []).map((l) => `<li>${esc(l)}</li>`).join('');
  return `
    <tr${rec.status === 'roadmap' ? ' class="is-roadmap"' : ''}>
      <th scope="row">${esc(rec.name)}${rec.status === 'roadmap' ? ' <span class="tag soon">soon</span>' : ''}</th>
      <td data-label="Source">${link(rec.source_url, rec.source)}</td>
      <td data-label="Licence">${link(rec.licence_url, rec.licence)}</td>
      <td class="num" data-label="In file">${count}</td>
      <td data-label="Vintage">${esc(rec.vintage || '—')}</td>
    </tr>
    <tr class="prov-detail">
      <td colspan="5" data-label="">
        ${rec.count_basis ? `<p class="prov-basis">${esc(rec.count_basis)}</p>` : ''}
        ${limits ? `<ul class="prov-limits">${limits}</ul>` : ''}
        <a class="prov-report" href="${esc(reportHref(rec))}">Report a mistake on this layer</a>
      </td>
    </tr>`;
}

function render(prov) {
  const layers = Object.entries(prov.layers || {});
  const live = layers.filter(([, r]) => r.status === 'live');
  const roadmap = layers.filter(([, r]) => r.status !== 'live');

  return `
    <p class="prov-intro">
      Every layer below names its publisher, its licence and the vintage of the numbers.
      Where the count in this atlas differs from the authoritative total, both are stated —
      an exam atlas that quietly rounds a figure is worse than one that admits the gap.
    </p>
    <table class="prov-table">
      <thead>
        <tr><th scope="col">Layer</th><th scope="col">Source</th><th scope="col">Licence</th>
        <th scope="col" class="num">In file</th><th scope="col">Vintage</th></tr>
      </thead>
      <tbody>${live.map(([k, r]) => row(k, r)).join('')}</tbody>
    </table>
    ${
      roadmap.length
        ? `<h3 class="prov-h">Not built yet</h3>
           <table class="prov-table">
             <thead><tr><th scope="col">Layer</th><th scope="col">Planned source</th>
             <th scope="col">Licence</th><th scope="col" class="num">In file</th>
             <th scope="col">Vintage</th></tr></thead>
             <tbody>${roadmap.map(([k, r]) => row(k, r)).join('')}</tbody>
           </table>`
        : ''
    }
    <p class="prov-foot">
      Boundary data is ODbL 1.0 and derived from OpenStreetMap — © OpenStreetMap contributors.
      It is <b>not</b> an authoritative depiction of India's international boundary: the
      Survey of India publishes that. See <code>docs/DATA-AUDIT.md</code> for every figure
      checked against its primary source.
      Found something wrong? <a href="${esc('mailto:' + FEEDBACK_EMAIL + '?subject=' + encodeURIComponent('Bharat Map correction'))}">Write to us</a>
      — every record below has its own report link.
    </p>`;
}

export async function open() {
  const modal = document.getElementById('sources');
  const body = document.getElementById('sources-body');
  if (!modal || !body) return;
  modal.hidden = false;
  if (body.dataset.loaded === '1') return;
  body.innerHTML = '<p class="prov-intro">Loading…</p>';
  try {
    const prov = await loadProvenance();
    body.innerHTML = render(prov);
    body.dataset.loaded = '1';
  } catch (err) {
    console.error(err);
    body.innerHTML =
      '<p class="prov-intro">The provenance file could not be loaded. The footer still lists the sources.</p>';
  }
}

export function close() {
  const modal = document.getElementById('sources');
  if (modal) modal.hidden = true;
}

export function init() {
  const modal = document.getElementById('sources');
  if (!modal) return;

  document.querySelectorAll('[data-open-sources]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      open();
    });
  });

  const closeBtn = document.getElementById('sources-close');
  if (closeBtn) closeBtn.addEventListener('click', close);

  modal.addEventListener('click', (e) => {
    if (e.target === modal) close();
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !modal.hidden) close();
  });
}

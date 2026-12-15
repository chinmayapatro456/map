/* history-timeline.js — the 25-era chronology bar for History & Art.

   The atlas already draws 126 heritage pins in six collections. A collection is
   not a chronology though: "Bhakti centres" spans a thousand years. This bar
   walks the eras in order — Indus to 2026 CE — and each stop carries its own
   dossier (span, capitals, zones, three exam insights) plus the pin collections
   this atlas holds for it.

   Data: data/history/eras.json (scripts/build-eras.py). Nothing is fetched until
   the History mode is opened. The era track scrolls on its own so a long walk
   never shifts the map. */

import { app, getJSON, setStatus } from './state.js';
import { DATA } from './config.js';
import * as thematic from './thematic.js';

let eras = null;
let at = 0;
let playing = null;
let wired = false;

const $ = (id) => document.getElementById(id);

const esc = (s) =>
  String(s === undefined || s === null ? '' : s).replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export async function init() {
  const bar = $('history-timeline');
  if (!bar || wired) return;
  wired = true;
  try {
    const doc = await getJSON(DATA + '/history/eras.json');
    eras = doc.eras || [];
  } catch (err) {
    console.error('eras.json', err);
    bar.hidden = true;
    return;
  }
  render();
}

function render() {
  const bar = $('history-timeline');
  if (!bar || !eras || !eras.length) return;
  bar.innerHTML =
    '<div class="tl-collapsed">' +
      '<button class="tl-step" type="button" data-tl="prev" aria-label="Previous era">‹</button>' +
      '<button class="tl-now" type="button" data-tl="expand" aria-expanded="false" aria-controls="tl-track">' +
        '<span id="tl-label">' + esc(eras[at].name) + '</span>' +
        '<span id="tl-span" class="tl-span">' + esc(eras[at].label) + '</span>' +
      '</button>' +
      '<button class="tl-step" type="button" data-tl="next" aria-label="Next era">›</button>' +
    '</div>' +
    '<div class="tl-expanded" id="tl-track" hidden>' +
      '<div class="tl-controls">' +
        '<button class="chip" type="button" data-tl="play" aria-pressed="false">▶ Play tour</button>' +
        '<span class="tl-count" id="tl-count">' + (at + 1) + ' of ' + eras.length + '</span>' +
      '</div>' +
      '<div class="tl-scroll" id="tl-scroll" role="tablist" aria-label="Historical eras">' +
        eras.map((e, i) =>
          '<button class="tl-era" type="button" role="tab" data-era="' + i + '"' +
          ' aria-selected="' + (i === at) + '">' +
          '<span class="tl-era-name">' + esc(e.name) + '</span>' +
          '<span class="tl-era-span">' + esc(e.label) + '</span>' +
          '</button>').join('') +
      '</div>' +
    '</div>';

  bar.querySelectorAll('[data-tl]').forEach((b) => {
    b.addEventListener('click', () => onControl(b.dataset.tl, b));
  });
  bar.querySelectorAll('[data-era]').forEach((b) => {
    b.addEventListener('click', () => show(Number(b.dataset.era)));
  });
}

function onControl(kind, btn) {
  if (kind === 'prev') show((at - 1 + eras.length) % eras.length);
  else if (kind === 'next') show((at + 1) % eras.length);
  else if (kind === 'expand') toggleTrack(btn);
  else if (kind === 'play') play(btn);
}

function toggleTrack(btn) {
  const track = $('tl-track');
  if (!track) return;
  track.hidden = !track.hidden;
  btn.setAttribute('aria-expanded', String(!track.hidden));
  if (!track.hidden) {
    const active = track.querySelector('[data-era][aria-selected="true"]');
    if (active) active.scrollIntoView({ block: 'nearest', inline: 'center' });
  }
}

function play(btn) {
  if (playing) {
    clearInterval(playing);
    playing = null;
    btn.textContent = '▶ Play tour';
    btn.setAttribute('aria-pressed', 'false');
    return;
  }
  btn.textContent = '❙❙ Pause';
  btn.setAttribute('aria-pressed', 'true');
  playing = setInterval(() => show((at + 1) % eras.length), 2600);
}

/* --------------------------------------------------------------- one era */
export function show(i) {
  if (!eras || !eras.length) return;
  at = Math.max(0, Math.min(eras.length - 1, i));
  const e = eras[at];
  const label = $('tl-label');
  const span = $('tl-span');
  const count = $('tl-count');
  if (label) label.textContent = e.name;
  if (span) span.textContent = e.label;
  if (count) count.textContent = (at + 1) + ' of ' + eras.length;
  document.querySelectorAll('#history-timeline [data-era]').forEach((b) => {
    const on = Number(b.dataset.era) === at;
    b.setAttribute('aria-selected', String(on));
    if (on) b.scrollIntoView({ block: 'nearest', inline: 'center' });
  });
  renderDossier(e);
  /* the era's own pins, if this atlas holds any */
  if (e.collections && e.collections.length) {
    thematic.setSiteCollections(e.collections);
    thematic.refreshHistoryPanel();
  }
  if (app.hooks.hashChanged) app.hooks.hashChanged();
}

function renderDossier(e) {
  const box = $('era-dossier');
  if (!box) return;
  box.hidden = false;
  box.innerHTML =
    '<header class="era-head">' +
      '<div>' +
        '<p class="eyebrow">Era ' + (at + 1) + ' of ' + eras.length + '</p>' +
        '<h2>' + esc(e.name) + '</h2>' +
        '<p class="era-span">' + esc(e.label) + '</p>' +
      '</div>' +
      '<button id="era-close" class="ghost icon-only" type="button" aria-label="Close the era dossier">' +
        '<svg class="ico" aria-hidden="true"><use href="#i-close"/></svg>' +
      '</button>' +
    '</header>' +
    '<div class="era-body">' +
      '<p class="era-overview">' + esc(e.overview) + '</p>' +
      (e.capitals && e.capitals.length
        ? '<div class="era-row"><span class="era-key">Capitals</span><div class="chips">' +
          e.capitals.map((c) => '<span class="chip plain">' + esc(c) + '</span>').join('') + '</div></div>'
        : '') +
      (e.zones && e.zones.length
        ? '<div class="era-row"><span class="era-key">Zones</span><div class="chips">' +
          e.zones.map((z) => '<span class="chip plain">' + esc(z) + '</span>').join('') + '</div></div>'
        : '') +
      '<ol class="era-insights">' +
        (e.insights || []).map((t) => '<li>' + esc(t) + '</li>').join('') +
      '</ol>' +
      '<p class="foot-note">' +
        (e.sites ? e.sites + ' pins in this atlas belong to this era — they are drawn on the map.'
                 : 'This atlas holds no pins for this era; the dossier is the chronology.') +
      '</p>' +
    '</div>';
  const close = $('era-close');
  if (close) close.addEventListener('click', () => { box.hidden = true; });
}

/* the mode changed: stop the tour when History is left */
export function leave() {
  if (playing) {
    clearInterval(playing);
    playing = null;
    const btn = document.querySelector('#history-timeline [data-tl="play"]');
    if (btn) {
      btn.textContent = '▶ Play tour';
      btn.setAttribute('aria-pressed', 'false');
    }
  }
  const box = $('era-dossier');
  if (box) box.hidden = true;
}

export const eraList = () => eras || [];
export const currentEra = () => (eras ? eras[at] : null);

/* feature-card.js — the card a click opens.
 *
 * Clicking any mapped feature opens a compact study panel with:
 *   1. Facts carried by the GeoJSON feature itself
 *   2. Structured study notes loaded from data/notes/features-notes.json
 *      (location, key_facts, exam_relevance, clickable linked_features)
 *   3. An explicit UNVERIFIED badge whenever the dataset or note is unverified
 *   4. External reference links (Wikipedia, Google search, Google Maps)
 */

import { app, getJSON } from './state.js';
import { DATA } from './config.js';

const esc = (s) =>
  String(s === undefined || s === null ? '' : s).replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])
  );

let notesLoading = null;
let notesByKey = null;

function normKey(s) {
  return String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export async function loadFeatureNotes() {
  if (notesByKey) return notesByKey;
  if (notesLoading) return notesLoading;
  notesLoading = getJSON(DATA + '/notes/features-notes.json')
    .then((doc) => {
      const idx = Object.create(null);
      const map = (doc && doc.features) || {};
      Object.entries(map).forEach(([k, rec]) => {
        if (!rec || typeof rec !== 'object') return;
        idx[normKey(k)] = rec;
        if (rec.name) idx[normKey(rec.name)] = rec;
        (rec.aliases || []).forEach((a) => { idx[normKey(a)] = rec; });
      });
      notesByKey = idx;
      app.featureNotes = idx;
      return idx;
    })
    .catch(() => {
      notesByKey = Object.create(null);
      return notesByKey;
    });
  return notesLoading;
}

function findNote(title) {
  if (!notesByKey || !title) return null;
  const k = normKey(title);
  if (notesByKey[k]) return notesByKey[k];
  /* fallback: match prefix like "Kaziranga National Park Core" -> "kaziranga national park" */
  for (const key of Object.keys(notesByKey)) {
    if (key.length >= 5 && (k.startsWith(key) || key.startsWith(k))) return notesByKey[key];
  }
  return null;
}

export function wikiUrl(name) {
  return 'https://en.wikipedia.org/w/index.php?search=' + encodeURIComponent(String(name || '')) + '&go=Go';
}

export function googleUrl(name) {
  return 'https://www.google.com/search?q=' + encodeURIComponent(String(name || ''));
}

export function gmapsUrl(name, point) {
  const lat = point ? Number(point.lat) : NaN;
  const lng = point ? Number(point.lng) : NaN;
  const q = Number.isFinite(lat) && Number.isFinite(lng)
    ? lat + ',' + lng
    : encodeURIComponent(String(name || ''));
  return 'https://www.google.com/maps/search/?api=1&query=' + q;
}

const el = () => document.getElementById('feature-card');

export function hide() {
  const card = el();
  if (card) card.hidden = true;
}

function renderStudyNote(note) {
  if (!note) return '';
  const parts = [];
  if (note.location) {
    parts.push('<div class="fc-note-sec"><strong>Location</strong><p>' + esc(note.location) + '</p></div>');
  }
  if (Array.isArray(note.key_facts) && note.key_facts.length) {
    parts.push(
      '<div class="fc-note-sec"><strong>Key facts</strong><ul>' +
      note.key_facts.map((b) => '<li>' + esc(b) + '</li>').join('') +
      '</ul></div>'
    );
  }
  if (Array.isArray(note.exam_relevance) && note.exam_relevance.length) {
    parts.push(
      '<div class="fc-note-sec"><strong>Exam relevance</strong><ul>' +
      note.exam_relevance.map((b) => '<li>' + esc(b) + '</li>').join('') +
      '</ul></div>'
    );
  }
  if (Array.isArray(note.linked_features) && note.linked_features.length) {
    parts.push(
      '<div class="fc-note-sec"><strong>Linked features</strong><div class="fc-linked">' +
      note.linked_features
        .map((lf) => '<button type="button" class="fc-link-chip" data-jump="' + esc(lf) + '">' + esc(lf) + '</button>')
        .join('') +
      '</div></div>'
    );
  }
  return parts.length ? '<div class="fc-study-notes">' + parts.join('') + '</div>' : '';
}

function renderCard(card, spec, note) {
  const facts = (spec.facts || []).filter((row) => row && row[1] !== '' && row[1] !== null && row[1] !== undefined);
  const query = spec.query || spec.title || '';
  const isUnverified = !!(spec.unverified || (note && note.verification_status === 'UNVERIFIED'));
  const sourceLine = [spec.source, note && note.source].filter(Boolean).join(' · ');

  card.innerHTML =
    '<button class="fc-close" type="button" aria-label="Close">' +
    '<svg class="ico" aria-hidden="true"><use href="#i-close"/></svg></button>' +
    '<p class="fc-kicker">' + esc(spec.kicker || 'Feature') +
    (isUnverified ? ' <span class="badge-unverified" title="Geometry, coordinates, or figures pending official verification">UNVERIFIED</span>' : '') +
    '</p>' +
    '<h3 class="fc-title">' + esc(spec.title || '') + '</h3>' +
    (facts.length
      ? '<dl class="fc-facts">' +
        facts.map(([k, v]) => '<dt>' + esc(k) + '</dt><dd>' + esc(v) + '</dd>').join('') +
        '</dl>'
      : '') +
    renderStudyNote(note) +
    '<p class="fc-links">' +
    '<a class="fc-link" href="' + wikiUrl(query) + '" target="_blank" rel="noopener noreferrer">' +
    'Wikipedia<svg class="ico" aria-hidden="true"><use href="#i-share"/></svg></a>' +
    '<a class="fc-link quiet" href="' + googleUrl(query) + '" target="_blank" rel="noopener noreferrer">' +
    'Google search</a>' +
    '<a class="fc-link quiet" href="' + gmapsUrl(query, spec.point) + '" target="_blank" rel="noopener noreferrer">' +
    'Open in Google Maps</a>' +
    '</p>' +
    (sourceLine ? '<p class="fc-source">' + esc(sourceLine) + '</p>' : '');
  card.hidden = false;

  const close = card.querySelector('.fc-close');
  if (close) close.addEventListener('click', hide);
  card.querySelectorAll('[data-jump]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const q = btn.getAttribute('data-jump');
      const input = document.getElementById('search');
      if (input && q) {
        input.value = q;
        input.focus();
        input.dispatchEvent(new Event('input', { bubbles: true }));
      }
    });
  });
}

export function show(spec) {
  const card = el();
  if (!card || !spec) return;
  const note = findNote(spec.title);
  renderCard(card, spec, note);
  if (!notesByKey) {
    loadFeatureNotes().then(() => {
      const fresh = findNote(spec.title);
      if (fresh && !card.hidden) renderCard(card, spec, fresh);
    });
  }
  card.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') hide();
  }, { once: true });
  if (app.hooks.status) app.hooks.status('');
}

export function closeOnModeChange() {
  hide();
}

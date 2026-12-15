/* feature-card.js — the card a click opens.
 *
 * Hovering a feature on this map names it. Clicking one should do more than that:
 * a reader who taps "Jharia" wants the coalfield's numbers and a way to read
 * about it. This module is that card — a small panel with the facts the layer
 * already carries, and three ways out: the Wikipedia article for that name, a
 * plain Google search as the fallback when the name is a code or a locality that
 * no article covers, and the same feature on Google Maps.
 *
 *   featureCard.show({ title, kicker, facts: [[label, value], ...], query, source })
 *   featureCard.hide()
 *
 * Nothing here invents a fact: every row comes from the property the caller read
 * off the feature, and the source line is the layer's own.
 */

import { app } from './state.js';

const esc = (s) =>
  String(s === undefined || s === null ? '' : s).replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])
  );

/* Wikipedia's own lookup: an exact title goes straight to the article, anything
   else lands on the search results for the name, which is what a reader wants
   when the article is called something slightly different. */
export function wikiUrl(name) {
  /* go=Go is MediaWiki's own "Go" button: the reader lands on the article when
     a page with that title exists, and on the search results when it does not. */
  return 'https://en.wikipedia.org/w/index.php?search=' + encodeURIComponent(String(name || '')) + '&go=Go';
}

export function googleUrl(name) {
  return 'https://www.google.com/search?q=' + encodeURIComponent(String(name || ''));
}

/* Google Maps takes the exact point when the caller knows where the feature is,
   and the name otherwise. The api=1 form is the one Google documents for links
   into Maps from another page. */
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

/**
 * Show the card.
 * @param {object} spec
 * @param {string} spec.title    the feature's name
 * @param {string} [spec.kicker] what kind of thing it is ("Coalfield", "Peak")
 * @param {Array<[string,string]>} [spec.facts] label/value rows
 * @param {string} [spec.query]  the string to search for; defaults to the title
 * @param {{lat:number,lng:number}} [spec.point] where the feature is, for Google Maps
 * @param {string} [spec.source] the layer's source line
 */
export function show(spec) {
  const card = el();
  if (!card || !spec) return;
  const facts = (spec.facts || []).filter((row) => row && row[1] !== '' && row[1] !== null && row[1] !== undefined);
  const query = spec.query || spec.title || '';
  card.innerHTML =
    '<button class="fc-close" type="button" aria-label="Close">' +
    '<svg class="ico" aria-hidden="true"><use href="#i-close"/></svg></button>' +
    '<p class="fc-kicker">' + esc(spec.kicker || 'Feature') + '</p>' +
    '<h3 class="fc-title">' + esc(spec.title || '') + '</h3>' +
    (facts.length
      ? '<dl class="fc-facts">' +
        facts.map(([k, v]) => '<dt>' + esc(k) + '</dt><dd>' + esc(v) + '</dd>').join('') +
        '</dl>'
      : '') +
    '<p class="fc-links">' +
    '<a class="fc-link" href="' + wikiUrl(query) + '" target="_blank" rel="noopener noreferrer">' +
    'Wikipedia<svg class="ico" aria-hidden="true"><use href="#i-share"/></svg></a>' +
    '<a class="fc-link quiet" href="' + googleUrl(query) + '" target="_blank" rel="noopener noreferrer">' +
    'Google search</a>' +
    '<a class="fc-link quiet" href="' + gmapsUrl(query, spec.point) + '" target="_blank" rel="noopener noreferrer">' +
    'Open in Google Maps</a>' +
    '</p>' +
    (spec.source ? '<p class="fc-source">' + esc(spec.source) + '</p>' : '');
  card.hidden = false;

  const close = card.querySelector('.fc-close');
  if (close) close.addEventListener('click', hide);
  /* the card is a panel, not a route: it never steals the map's keyboard */
  card.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') hide();
  });
  if (app.hooks.status) app.hooks.status('');
}

/* the card closes when the reader moves to another mode or opens a dossier */
export function closeOnModeChange() {
  hide();
}

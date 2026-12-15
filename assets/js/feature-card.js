/* feature-card.js — the card a click opens.
 *
 * Hovering a feature on this map names it. Clicking one should do more than that:
 * a reader who taps "Jharia" wants the coalfield's numbers and a way to read
 * about it. This module is that card — a small panel with the facts the layer
 * already carries, and two ways out: the Wikipedia article for that name, and a
 * plain web search as the fallback when the name is a code or a locality that no
 * article covers.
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
  return 'https://en.wikipedia.org/w/index.php?search=' + encodeURIComponent(String(name || ''));
}

export function googleUrl(name) {
  return 'https://www.google.com/search?q=' + encodeURIComponent(String(name || ''));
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
    'Web search</a>' +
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

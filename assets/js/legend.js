/* legend.js — one legend card for every series the atlas paints.
 *
 * There used to be four: #legend for the Explore shading and the thematic
 * ramps, #world-legend for the world choropleths, #relief-legend for the
 * elevation key, and the thematic ramp rendered inline. They had three
 * different visual styles, none of them dismissible on a phone.
 *
 * Every caller now describes what it is showing and this module draws it:
 *
 *   setLegend({ title, ramp, ticks, classes, note, source, kind,
 *               unit, vintage, groups })
 *   clearLegend()          // nothing to show: hide the card
 *   refreshLegend()        // theme or label size changed
 *
 * A closed legend stays a chip (its header row) so it is one tap to bring
 * back, and `pin` keeps it open across mode changes. On a phone it starts
 * collapsed, because the map is what the reader came for.
 *
 * When more than one series is on, pass `groups` instead of the flat fields:
 * each group is a collapsible row, so a reader with rivers, parks and a
 * choropleth all running can still tell which key belongs to which layer.
 */

const KEY_HIDDEN = 'bm-legend-collapsed';
const KEY_PINNED = 'bm-legend-pinned';

let spec = null;
let pinned = false;
let collapsed = false;
let inited = false;

const el = () => document.getElementById('legend');
const body = () => document.getElementById('legend-body');

const esc = (s) =>
  String(s === undefined || s === null ? '' : s).replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])
  );

export function initLegend() {
  if (inited) return;
  const card = el();
  if (!card) return;
  inited = true;

  pinned = localStorage.getItem(KEY_PINNED) === '1';
  collapsed = localStorage.getItem(KEY_HIDDEN) === '1' || window.innerWidth <= 700;
  apply();

  document.getElementById('legend-close')?.addEventListener('click', () => {
    setCollapsed(true);
    localStorage.setItem(KEY_HIDDEN, '1');
  });

  /* the title row is the chip: tapping it re-opens a collapsed legend */
  card.querySelector('.legend-head')?.addEventListener('click', (e) => {
    if (e.target.closest('button')) return;
    if (!collapsed) return;
    setCollapsed(false);
    localStorage.removeItem(KEY_HIDDEN);
  });

  const pin = document.getElementById('legend-pin');
  if (pin) {
    pin.setAttribute('aria-pressed', String(pinned));
    pin.classList.toggle('is-active', pinned);
    pin.addEventListener('click', () => {
      pinned = !pinned;
      pin.setAttribute('aria-pressed', String(pinned));
      pin.classList.toggle('is-active', pinned);
      if (pinned) {
        localStorage.setItem(KEY_PINNED, '1');
        setCollapsed(false);
        localStorage.removeItem(KEY_HIDDEN);
      } else {
        localStorage.removeItem(KEY_PINNED);
      }
    });
  }
}

export function setCollapsed(on) {
  collapsed = !!on;
  apply();
}

export const isCollapsed = () => collapsed;
export const isPinned = () => pinned;

function apply() {
  const card = el();
  if (!card) return;
  card.classList.toggle('is-collapsed', collapsed && !!spec);
  if (!spec) {
    card.hidden = true;
    return;
  }
  card.hidden = false;
}

/* the one entry point */
export function setLegend(next) {
  spec = next || null;
  render();
}

export function clearLegend() {
  spec = null;
  render();
}

export function refreshLegend() {
  if (spec) render();
}

/* one series: a ramp, a class list, or both, plus its own note */
function seriesHtml(spec) {
  let html = '';

  if (spec.classes && spec.classes.length) {
    html +=
      '<div class="legend-classes">' +
      spec.classes
        .map(
          (c) =>
            '<span class="legend-class"><i style="background:' +
            esc(c.color) +
            '"></i>' +
            esc(c.label) +
            '</span>'
        )
        .join('') +
      '</div>';
  }

  if (spec.ramp && spec.ramp.length) {
    html +=
      '<div class="ramp" style="background:linear-gradient(90deg,' +
      spec.ramp.map(esc).join(',') +
      ')"></div>';
    if (spec.ticks && spec.ticks.length) {
      html +=
        '<div class="ticks ' +
        (spec.ticks.length === 4 ? 'four' : '') +
        '">' +
        spec.ticks.map((t) => '<span>' + esc(t) + '</span>').join('') +
        '</div>';
    }
  }

  if (spec.note) html += '<p class="legend-note">' + esc(spec.note) + '</p>';
  if (spec.source) html += '<p class="legend-source">' + esc(spec.source) + '</p>';
  return html;
}

function render() {
  const card = el();
  const box = body();
  if (!card || !box) return;

  if (!spec) {
    card.hidden = true;
    box.innerHTML = '';
    return;
  }

  const title = document.getElementById('legend-title');
  if (title) title.textContent = spec.title || 'Legend';

  let html = '';

  /* the unit belongs to the heading, not buried in a note: "Mapped area" is
     not interpretable until you know it is km² */
  if (spec.unit) html += '<p class="legend-unit">' + esc(spec.unit) + '</p>';

  if (spec.groups && spec.groups.length) {
    html += spec.groups
      .map((g, i) => {
        const open = g.open === false ? '' : ' open';
        return (
          '<details class="legend-group"' +
          open +
          '><summary>' +
          esc(g.title || 'Layer ' + (i + 1)) +
          '</summary>' +
          seriesHtml(g) +
          '</details>'
        );
      })
      .join('');
  } else {
    html += seriesHtml(spec);
  }

  /* the vintage is what makes a number safe to quote in an answer */
  if (spec.vintage) html += '<p class="legend-vintage">' + esc(spec.vintage) + '</p>';

  box.innerHTML = html;
  card.hidden = false;
  apply();
}

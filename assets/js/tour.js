/* tour.js — a three-step first-run tour that performs the gesture.
 *
 * The guide modal explains the atlas; this acts on it. Step 1 waits for a
 * real state click, step 2 highlights the Layers drawer, step 3 points at
 * Measure. A tour that performs the gesture teaches faster than a screenshot,
 * and it can be skipped at any point without leaving anything half-open.
 */

const KEY_DONE = 'bm-tour-done';

let step = 0;
let done = false;
let onStateClickRef = null;

const el = (id) => document.getElementById(id);

const STEPS = [
  {
    title: 'Click any state',
    text: 'Its study notes open on the left: capital, districts, drainage and exam pointers.',
    wait: 'state',
  },
  {
    title: 'Open the layers',
    text: 'Every checkbox is a real overlay with a source. Try the Ecology preset for rivers, parks and wetlands together.',
    target: '[data-dock="layers"]',
  },
  {
    title: 'Measure a distance',
    text: 'Tap Measure, then two points on the map for the great-circle distance — the quickest way to fix scale in your head.',
    target: '[data-dock="measure"]',
  },
];

function paint() {
  const box = el('tour');
  if (!box) return;
  const s = STEPS[step];
  if (!s) return;
  el('tour-step').textContent = 'Step ' + (step + 1) + ' of ' + STEPS.length;
  el('tour-title').textContent = s.title;
  el('tour-text').textContent = s.text;

  document.querySelectorAll('.tour-target').forEach((n) => n.classList.remove('tour-target'));
  if (s.target) {
    const target = document.querySelector(s.target);
    if (target) {
      target.classList.add('tour-target');
      box.classList.add('is-docked');
      /* sit the card above the highlighted control */
      const r = target.getBoundingClientRect();
      box.style.left = Math.max(12, Math.min(window.innerWidth - 300, r.left)) + 'px';
      box.style.top = Math.max(12, r.top - 150) + 'px';
      return;
    }
  }
  box.classList.remove('is-docked');
  box.style.left = '';
  box.style.top = '';
}

function clearHighlight() {
  document.querySelectorAll('.tour-target').forEach((n) => n.classList.remove('tour-target'));
}

export function finish(markDone = true) {
  done = true;
  const box = el('tour');
  if (box) box.hidden = true;
  clearHighlight();
  if (onStateClickRef && onStateClickRef.hook) {
    onStateClickRef.hook.practiceTour = null;
    onStateClickRef = null;
  }
  if (markDone) {
    try {
      localStorage.setItem(KEY_DONE, '1');
    } catch (err) {
      /* the tour will simply offer itself again */
    }
  }
}

function next() {
  step += 1;
  if (step >= STEPS.length) {
    finish();
    return;
  }
  paint();
}

export function start(app) {
  if (!el('tour')) return;
  step = 0;
  done = false;
  el('tour').hidden = false;
  paint();

  /* step 1 completes on a real click, not on "Next" */
  if (app && app.hooks) {
    app.hooks.tourStateClick = () => {
      if (!done && STEPS[step] && STEPS[step].wait === 'state') setTimeout(next, 550);
    };
  }

  el('tour-next').onclick = () => next();
  el('tour-skip').onclick = () => finish();
}

export const shouldOffer = () => {
  try {
    return localStorage.getItem(KEY_DONE) !== '1';
  } catch (err) {
    return false;
  }
};

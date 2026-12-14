/* guide.js — the two-tab user guide modal: controls and icons, then what the
   atlas is for. Shown once on a first visit; the "hide on startup" box is
   remembered in localStorage. */

const KEY = 'bm-guide-hidden';

const STEPS = [
  {
    title: 'Pick a mode',
    body: 'The five pills in the header switch the atlas: <b>Explore</b> for states and districts, <b>Maps+</b> for physical and thematic maps, <b>Economy</b> for crops, minerals and power, <b>History &amp; Art</b> for heritage sites, and <b>World</b> for countries and blocs.',
  },
  {
    title: 'Open the left drawer',
    body: 'Every mode fills the same left drawer with its own catalog. Type in <b>Filter maps…</b> to find a series, then click one to paint it on the states. Click it again to clear.',
  },
  {
    title: 'Click anything for a dossier',
    body: 'A state, a district, a heritage pin or a country opens the right drawer with three tabs: <b>Overview &amp; Top States</b>, <b>State-Wise Data</b> and <b>Exam Notes</b>. The tabs follow whichever map you have painted.',
  },
  {
    title: 'Measure, draw, save',
    body: 'The ruler measures great-circle distance between clicks. The pen opens <b>Notes Mode</b>: the map locks, the chrome hides, and you get eight colours, four stroke sizes and solid, dashed, dotted or dash-dot lines. <b>Save PNG</b> keeps the map and the ink together.',
  },
  {
    title: 'Share what you see',
    body: 'The mode, the painted map, the heritage sets, the blocs and the camera position all live in the URL. <b>Share current map link</b> copies it, so a classmate opens exactly your view.',
  },
];

const EXAM = [
  ['Rainfall and forests', 'Maps+ carries the published state-level series — forest cover from the India State of Forest Report, and the demographic series that pair with it.'],
  ['Economy revision', 'Economy groups crops, minerals, power and human development. Paint one, then read the ranked list in the drawer: the top five and the bottom five are what a question usually asks.'],
  ['History & Art', 'Heritage collections draw as pins. Grey pins lie outside present-day India — the Indus sites in Pakistan, Lumbini in Nepal — which is exactly the distinction a map question tests.'],
  ['World', 'Shade countries by population, GDP, income group or continent, then tick a bloc (BRICS+, QUAD, SCO, BIMSTEC, ASEAN, G20 and six more) to see its members lit up.'],
  ['Where the numbers come from', 'Every map states its source, year and coverage under the legend and in the dossier. Nothing on this site is estimated to fill a gap; a series that could not be sourced is listed as not bundled.'],
];

export function initGuide() {
  const modal = document.getElementById('guide');
  if (!modal) return;

  const body = document.getElementById('guide-body');
  const tabs = [
    { key: 'controls', label: 'Controls & Icons' },
    { key: 'exam', label: 'Maps & Exam Guide' },
  ];

  const render = (active) => {
    body.innerHTML =
      '<div class="study-tabs" role="tablist">' +
      tabs
        .map(
          (t) =>
            `<button role="tab" data-gtab="${t.key}" class="${t.key === active ? 'is-active' : ''}">${t.label}</button>`
        )
        .join('') +
      '</div>' +
      (active === 'controls'
        ? '<ol class="guide-steps">' +
          STEPS.map(
            (s, i) =>
              `<li><span class="step-no">${i + 1}</span><div><h4>${s.title}</h4><p>${s.body}</p></div></li>`
          ).join('') +
          '</ol>'
        : '<dl class="guide-list">' +
          EXAM.map(([t, d]) => `<dt>${t}</dt><dd>${d}</dd>`).join('') +
          '</dl>');

    body.querySelectorAll('[data-gtab]').forEach((btn) => {
      btn.addEventListener('click', () => render(btn.dataset.gtab));
    });
  };

  render('controls');

  const show = () => {
    modal.hidden = false;
  };
  const hide = () => {
    modal.hidden = true;
    const box = document.getElementById('guide-hide');
    if (box && box.checked) localStorage.setItem(KEY, '1');
    else if (box) localStorage.removeItem(KEY);
  };

  document.getElementById('guide-close')?.addEventListener('click', hide);
  document.getElementById('guide-open')?.addEventListener('click', show);
  modal.addEventListener('click', (e) => {
    if (e.target === modal) hide();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !modal.hidden) hide();
  });

  if (!localStorage.getItem(KEY)) show();
}

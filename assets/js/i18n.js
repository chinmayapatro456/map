/* ==========================================================================
   i18n.js — Phase 7: the string table and Hindi labels.

   Scope, deliberately narrow: the *interface* and the *state names* are
   translatable here. The study notes themselves are content and stay English
   until Phase 2 owns translated content; translating them badly would be worse
   than leaving them.

   How it works
     - Every translatable element in index.html carries data-i18n="key"; the
       English text stays in the HTML, so the page reads correctly with JS off
       and there is only one source of truth for the default.
     - applyLang('hi') walks those elements and swaps the text. Attributes are
       handled too: data-i18n-aria="key" for aria-label, data-i18n-title for
       title, data-i18n-placeholder for placeholder.
     - Map labels are MapLibre text-field expressions rebuilt from st_code, so
       they follow the language without touching the boundary data.

   Keys are flat and dotted by area: nav.explore, layers.title, preset.ecology.
   ========================================================================== */

import { app } from './state.js';

export const LANGS = [
  { code: 'en', label: 'English', native: 'English' },
  { code: 'hi', label: 'Hindi', native: 'हिन्दी' },
];

const STORAGE_KEY = 'bm-lang';

/* ------------------------------------------------------------- UI strings */
export const STRINGS = {
  en: {
    'skip.map': 'Skip to the map',
    'brand.name': 'Bharat Map',
    'brand.tagline': 'Educational Atlas',
    'nav.aria': 'Atlas modes',
    'nav.explore': 'Explore',
    'nav.mapsplus': 'Maps+',
    'nav.economy': 'Economy',
    'nav.history': 'History & Art',
    'nav.world': 'World',
    'tool.share': 'Share this view',
    'tool.fullscreen': 'Fullscreen',
    'tool.png': 'Save map as PNG',
    'tool.options': 'Options',
    'menu.theme': 'Map theme',
    'menu.labels': 'Label size',
    'menu.guide': 'User guide',
    'menu.link': 'Copy link to this view',
    'menu.sources': 'Data sources & licences',
    'menu.language': 'Language',
    'menu.table': 'Table view (states as text)',
    'menu.cvd': 'Colour-blind-safe shading',
    'menu.install': 'Install this atlas',
    'search.placeholder': 'Search states, districts…',
    'search.aria': 'Search states and districts',
    'search.world.placeholder': 'Search 241 countries and territories…',
    'search.world.aria': 'Search countries',
    'tools.aria': 'Study tools',
    'tool.measure': 'Measure distance',
    'tool.notes': 'Draw notes',
    'layers.title': 'Layers',
    'layers.filter': 'Filter layers…',
    'layers.aria': 'Layers',
    'preset.political': 'Political',
    'preset.physical': 'Physical',
    'preset.ecology': 'Ecology',
    'preset.grids': 'Grids',
    'preset.clear': 'Clear',
    'group.admin': 'States, Cities & Roads',
    'group.water': 'Rivers, Lakes & Wetlands',
    'group.relief': 'Mountains & Glaciers',
    'group.parks': 'Parks & Sanctuaries',
    'group.grid': 'Borders & Grids',
    'group.shading': 'Data shading',
    'shade.none': 'No shading',
    'shade.districts': 'Districts per state',
    'shade.area': 'Mapped area (km²)',
    'layer.states': 'State & UT boundaries',
    'layer.stateLabels': 'State names',
    'layer.districts': 'Districts (on click)',
    'layer.capitals': 'Capitals',
    'layer.highways': 'National Highways',
    'layer.rivers': 'Rivers & lake centrelines',
    'layer.ramsar': 'Ramsar wetlands',
    'layer.ranges': 'Ranges & plateaus',
    'layer.glaciers': 'Glaciers & icefields',
    'layer.parks': 'National parks & sanctuaries',
    'layer.tropic': 'Tropic of Cancer 23.5°N',
    'layer.ist': 'IST meridian 82.5°E',
    'layer.graticule': 'Lat / lon graticule',
    'roadmap.summary': 'Not built yet (3)',
    'roadmap.dams': 'Dams & canals',
    'roadmap.passes': 'Mountain passes',
    'roadmap.unesco': 'UNESCO World Heritage sites',
    'roadmap.note': 'These need a source this atlas can verify; they are not shipped as disabled checkboxes.',
    'roadmap.tag': 'roadmap',
    'study.capital': 'Capital',
    'study.districts': 'Districts',
    'study.area': 'Mapped area',
    'study.code': 'State code',
    'study.zone': 'Physiographic zone',
    'study.drainage': 'Drainage',
    'study.forest': 'Forest & vegetation',
    'study.examNotes': 'Exam notes',
    'study.heritage': 'Heritage & sites',
    'study.districtList': 'Districts — click to zoom',
    'study.back': 'Back to India',
    'study.copyLink': 'Copy link',
    'study.eyebrow': 'State / Union Territory',
    'relief.toggle': 'Geographical',
    'relief.key': 'Elevation key (metres)',
    'ctrl.zoomIn': 'Zoom in',
    'ctrl.zoomOut': 'Zoom out',
    'ctrl.pan': 'Pan the map',
    'ctrl.reset': 'Reset to India',
    'table.title': 'States and union territories',
    'table.caption': 'The same facts the map shows, as text: 36 states and union territories with capital, physiographic zone, districts and mapped area. Activate a name to open it on the map.',
    'table.close': 'Close table view',
    'table.colName': 'State / UT',
    'table.colCapital': 'Capital',
    'table.colZone': 'Physiographic zone',
    'table.colDistricts': 'Districts',
    'table.colArea': 'Mapped area (km²)',
    'a11y.online': 'Back online.',
    'a11y.offline': 'You are offline. The cached atlas still works.',
    'a11y.selected': 'Selected',
  },

  hi: {
    'skip.map': 'नक्शे पर जाएँ',
    'brand.name': 'भारत मैप',
    'brand.tagline': 'शैक्षिक एटलस',
    'nav.aria': 'एटलस मोड',
    'nav.explore': 'अन्वेषण',
    'nav.mapsplus': 'मैप्स+',
    'nav.economy': 'अर्थव्यवस्था',
    'nav.history': 'इतिहास और कला',
    'nav.world': 'विश्व',
    'tool.share': 'यह दृश्य साझा करें',
    'tool.fullscreen': 'पूर्ण स्क्रीन',
    'tool.png': 'नक्शे को PNG में सहेजें',
    'tool.options': 'विकल्प',
    'menu.theme': 'नक्शे की थीम',
    'menu.labels': 'लेबल का आकार',
    'menu.guide': 'उपयोगकर्ता गाइड',
    'menu.link': 'इस दृश्य का लिंक कॉपी करें',
    'menu.sources': 'डेटा स्रोत और लाइसेंस',
    'menu.language': 'भाषा',
    'menu.table': 'तालिका दृश्य (राज्य पाठ के रूप में)',
    'menu.cvd': 'वर्णांधता-सुरक्षित छायांकन',
    'menu.install': 'यह एटलस इंस्टॉल करें',
    'search.placeholder': 'राज्य, ज़िले खोजें…',
    'search.aria': 'राज्य और ज़िले खोजें',
    'search.world.placeholder': '241 देश व क्षेत्र खोजें…',
    'search.world.aria': 'देश खोजें',
    'tools.aria': 'अध्ययन उपकरण',
    'tool.measure': 'दूरी मापें',
    'tool.notes': 'नोट्स बनाएँ',
    'layers.title': 'परतें',
    'layers.filter': 'परतें छाँटें…',
    'layers.aria': 'परतें',
    'preset.political': 'राजनीतिक',
    'preset.physical': 'भौतिक',
    'preset.ecology': 'पारिस्थितिकी',
    'preset.grids': 'ग्रिड',
    'preset.clear': 'हटाएँ',
    'group.admin': 'राज्य, शहर और सड़कें',
    'group.water': 'नदियाँ, झीलें और आर्द्रभूमि',
    'group.relief': 'पर्वत और हिमनद',
    'group.parks': 'उद्यान और अभयारण्य',
    'group.grid': 'सीमाएँ और ग्रिड',
    'group.shading': 'डेटा छायांकन',
    'shade.none': 'कोई छायांकन नहीं',
    'shade.districts': 'प्रति राज्य ज़िले',
    'shade.area': 'मानचित्रित क्षेत्र (किमी²)',
    'layer.states': 'राज्य और केंद्रशासित प्रदेश की सीमाएँ',
    'layer.stateLabels': 'राज्यों के नाम',
    'layer.districts': 'ज़िले (क्लिक पर)',
    'layer.capitals': 'राजधानियाँ',
    'layer.highways': 'राष्ट्रीय राजमार्ग',
    'layer.rivers': 'नदियाँ और झील केंद्ररेखाएँ',
    'layer.ramsar': 'रामसर आर्द्रभूमियाँ',
    'layer.ranges': 'पर्वतश्रेणियाँ और पठार',
    'layer.glaciers': 'हिमनद और हिमक्षेत्र',
    'layer.parks': 'राष्ट्रीय उद्यान और अभयारण्य',
    'layer.tropic': 'कर्क रेखा 23.5°उ',
    'layer.ist': 'भारतीय मानक याम्योत्तर 82.5°पू',
    'layer.graticule': 'अक्षांश / देशांतर ग्रिड',
    'roadmap.summary': 'अभी नहीं बना (3)',
    'roadmap.dams': 'बाँध और नहरें',
    'roadmap.passes': 'पर्वतीय दर्रे',
    'roadmap.unesco': 'यूनेस्को विश्व धरोहर स्थल',
    'roadmap.note': 'इनके लिए ऐसा स्रोत चाहिए जिसे यह एटलस सत्यापित कर सके; इन्हें बंद चेकबॉक्स के रूप में नहीं दिखाया जाता।',
    'roadmap.tag': 'प्रस्तावित',
    'study.capital': 'राजधानी',
    'study.districts': 'ज़िले',
    'study.area': 'मानचित्रित क्षेत्र',
    'study.code': 'राज्य कोड',
    'study.zone': 'भौगोलिक क्षेत्र',
    'study.drainage': 'अपवाह तंत्र',
    'study.forest': 'वन और वनस्पति',
    'study.examNotes': 'परीक्षा बिंदु',
    'study.heritage': 'धरोहर और स्थल',
    'study.districtList': 'ज़िले — ज़ूम के लिए क्लिक करें',
    'study.back': 'भारत पर वापस',
    'study.copyLink': 'लिंक कॉपी करें',
    'study.eyebrow': 'राज्य / केंद्रशासित प्रदेश',
    'relief.toggle': 'भौगोलिक',
    'relief.key': 'ऊँचाई संकेत (मीटर)',
    'ctrl.zoomIn': 'ज़ूम इन',
    'ctrl.zoomOut': 'ज़ूम आउट',
    'ctrl.pan': 'नक्शा खिसकाएँ',
    'ctrl.reset': 'भारत पर लौटें',
    'table.title': 'राज्य और केंद्रशासित प्रदेश',
    'table.caption': 'वही तथ्य जो नक्शा दिखाता है, पाठ के रूप में: 36 राज्य और केंद्रशासित प्रदेश, राजधानी, भौगोलिक क्षेत्र, ज़िले और मानचित्रित क्षेत्र के साथ। किसी नाम को सक्रिय करने पर वह नक्शे पर खुलता है।',
    'table.close': 'तालिका दृश्य बंद करें',
    'table.colName': 'राज्य / केंद्रशासित प्रदेश',
    'table.colCapital': 'राजधानी',
    'table.colZone': 'भौगोलिक क्षेत्र',
    'table.colDistricts': 'ज़िले',
    'table.colArea': 'मानचित्रित क्षेत्र (किमी²)',
    'a11y.online': 'फिर से ऑनलाइन।',
    'a11y.offline': 'आप ऑफ़लाइन हैं। कैश किया गया एटलस अभी भी काम करता है।',
    'a11y.selected': 'चयनित',
  },
};

/* ------------------------------------------------------- state names (hi) */
/* Keyed on Census st_code, the same key as every other file in data/. */
export const STATE_NAMES = {
  hi: {
    '01': 'जम्मू और कश्मीर',
    '02': 'हिमाचल प्रदेश',
    '03': 'पंजाब',
    '04': 'चंडीगढ़',
    '05': 'उत्तराखंड',
    '06': 'हरियाणा',
    '07': 'दिल्ली',
    '08': 'राजस्थान',
    '09': 'उत्तर प्रदेश',
    '10': 'बिहार',
    '11': 'सिक्किम',
    '12': 'अरुणाचल प्रदेश',
    '13': 'नागालैंड',
    '14': 'मणिपुर',
    '15': 'मिज़ोरम',
    '16': 'त्रिपुरा',
    '17': 'मेघालय',
    '18': 'असम',
    '19': 'पश्चिम बंगाल',
    '20': 'झारखंड',
    '21': 'ओडिशा',
    '22': 'छत्तीसगढ़',
    '23': 'मध्य प्रदेश',
    '24': 'गुजरात',
    '26': 'दादरा और नगर हवेली तथा दमन और दीव',
    '27': 'महाराष्ट्र',
    '29': 'कर्नाटक',
    '30': 'गोवा',
    '31': 'लक्षद्वीप',
    '32': 'केरल',
    '33': 'तमिलनाडु',
    '34': 'पुदुचेरी',
    '35': 'अंडमान और निकोबार द्वीपसमूह',
    '36': 'तेलंगाना',
    '37': 'आंध्र प्रदेश',
    '38': 'लद्दाख',
  },
};

/* --------------------------------------------------------------- runtime */
export function t(key, lang = app.lang || 'en') {
  const table = STRINGS[lang] || STRINGS.en;
  return table[key] !== undefined ? table[key] : STRINGS.en[key] !== undefined ? STRINGS.en[key] : key;
}

export function stateName(code, lang = app.lang || 'en', fallback = '') {
  const table = STATE_NAMES[lang];
  return (table && table[String(code)]) || fallback;
}

/* Swap every data-i18n element. English is the HTML's own text, so switching
   back needs the original strings kept once, on first apply. */
const originals = new Map();

function applyElement(el, lang) {
  const key = el.dataset.i18n;
  if (!originals.has(el)) {
    originals.set(el, {
      text: el.textContent,
      aria: el.getAttribute('aria-label'),
      title: el.getAttribute('title'),
      placeholder: el.getAttribute('placeholder'),
    });
  }
  const was = originals.get(el);
  const value = lang === 'en' ? null : t(key, lang);
  /* An element with child elements (an icon button, a row with a checkbox) must
     keep its markup: only its attributes are translated. Wrap the text in a span
     with data-i18n if the visible words need to change too. */
  const textIsSafe = el.children.length === 0 || el.dataset.i18nText === 'own';
  if (value === null) {
    if (textIsSafe) el.textContent = was.text;
    if (was.aria !== null) el.setAttribute('aria-label', was.aria);
    if (was.title !== null) el.setAttribute('title', was.title);
    if (was.placeholder !== null) el.setAttribute('placeholder', was.placeholder);
    return;
  }
  if (textIsSafe) el.textContent = value;
  if (was.aria !== null) el.setAttribute('aria-label', value);
  if (was.title !== null) el.setAttribute('title', value);
  if (was.placeholder !== null) el.setAttribute('placeholder', value);
}

/* The map's own labels: a MapLibre match expression built from st_code, so the
   boundary file never has to carry a second name field. */
export function stateLabelExpression(lang = app.lang || 'en') {
  const table = STATE_NAMES[lang];
  if (!table) return ['coalesce', ['get', 'st_nm'], ''];
  const args = ['match', ['get', 'st_code']];
  Object.entries(table).forEach(([code, name]) => args.push(code, name));
  args.push(['coalesce', ['get', 'st_nm'], '']);
  return args;
}

export function applyMapLabels(lang = app.lang || 'en') {
  const map = app.map;
  if (!map || !map.getLayer('states-label')) return;
  map.setLayoutProperty('states-label', 'text-field', stateLabelExpression(lang));
}

export function applyLang(lang) {
  const next = STRINGS[lang] ? lang : 'en';
  app.lang = next;
  document.documentElement.lang = next === 'hi' ? 'hi-IN' : 'en';
  document.documentElement.dataset.lang = next;
  localStorage.setItem(STORAGE_KEY, next);

  document.querySelectorAll('[data-i18n]').forEach((el) => applyElement(el, next));
  applyMapLabels(next);

  /* anything rendered after load (the study panel, the legend, the table view)
     reads the language through t() on its next render */
  if (app.hooks.onLangChange) app.hooks.onLangChange(next);
  document.dispatchEvent(new CustomEvent('bm:lang', { detail: { lang: next } }));
  return next;
}

export function currentLang() {
  return app.lang || 'en';
}

export function initI18n() {
  const saved = localStorage.getItem(STORAGE_KEY);
  app.lang = STRINGS[saved] ? saved : 'en';
  document.documentElement.lang = app.lang === 'hi' ? 'hi-IN' : 'en';
  document.documentElement.dataset.lang = app.lang;

  document.querySelectorAll('[data-i18n]').forEach((el) => {
    if (app.lang !== 'en') applyElement(el, app.lang);
    else {
      /* remember the English text before any swap can happen */
      if (!originals.has(el)) {
        originals.set(el, {
          text: el.textContent,
          aria: el.getAttribute('aria-label'),
          title: el.getAttribute('title'),
          placeholder: el.getAttribute('placeholder'),
        });
      }
    }
  });

  /* the language buttons in the options menu */
  document.querySelectorAll('[data-lang-btn]').forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.langBtn === app.lang);
    btn.addEventListener('click', () => {
      const lang = applyLang(btn.dataset.langBtn);
      document.querySelectorAll('[data-lang-btn]').forEach((b) => {
        b.classList.toggle('is-active', b.dataset.langBtn === lang);
      });
    });
  });

  if (app.lang !== 'en') applyMapLabels(app.lang);
  return app.lang;
}

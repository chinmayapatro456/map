#!/usr/bin/env node
/* ==========================================================================
   validate.mjs — the gate every data change has to pass.

   Two halves:

     1. SCHEMA — every data file validates against the JSON Schema in schemas/.
     2. DATA TESTS — the invariants the schemas cannot express: st_code
        coverage across files, duplicate ids, name-keyed answers, GeoJSON size,
        WGS 84, ring validity and self-intersection, layer keys wired in both
        index.html and state.js.

   Usage:
     node scripts/validate.mjs              # errors fail, warnings do not
     node scripts/validate.mjs --strict     # warnings fail too (used by CI)
     node scripts/validate.mjs --quiet      # summary only

   A file that belongs to a phase not merged yet (provenance.json from Phase 3)
   is a *warning*, never an error: main must stay green while the phases land
   one by one.
   ========================================================================== */

import { readFileSync, writeFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { join, relative, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import Ajv2020 from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const ARGS = new Set(process.argv.slice(2));
const STRICT = ARGS.has('--strict');
const QUIET = ARGS.has('--quiet');
const WRITE_BASELINE = ARGS.has('--write-baseline');
const BASELINE_FILE = 'data/meta/geometry-baseline.json';

const MAX_LAYER_BYTES = 2 * 1024 * 1024;

/* ------------------------------------------------------------------ output */
const C = process.stdout.isTTY
  ? { ok: '\x1b[32m', bad: '\x1b[31m', warn: '\x1b[33m', dim: '\x1b[2m', off: '\x1b[0m', bold: '\x1b[1m' }
  : { ok: '', bad: '', warn: '', dim: '', off: '', bold: '' };

/* pending: a known, documented gap — a file a later phase owns, or a defect in
   the source data that Phase 8 must not hide and must not block on. Printed,
   counted, never a failure. */
const results = [];
function report(name, { errors = [], warnings = [], pending = [], notes = [] } = {}) {
  results.push({ name, errors, warnings, pending, notes });
  if (QUIET) return;
  const mark = errors.length ? C.bad + '✗' + C.off : warnings.length ? C.warn + '!' + C.off : C.ok + '✓' + C.off;
  console.log(`${mark} ${name}`);
  notes.forEach((n) => console.log(`    ${C.dim}${n}${C.off}`));
  warnings.forEach((w) => console.log(`    ${C.warn}warn${C.off} ${w}`));
  pending.forEach((w) => console.log(`    ${C.dim}pending${C.off} ${w}`));
  errors.slice(0, 12).forEach((e) => console.log(`    ${C.bad}error${C.off} ${e}`));
  if (errors.length > 12) console.log(`    ${C.bad}… ${errors.length - 12} more errors${C.off}`);
}

/* ----------------------------------------------------------------- helpers */
const abs = (p) => join(ROOT, p);
const readJSON = (p) => JSON.parse(readFileSync(abs(p), 'utf8'));
const has = (p) => existsSync(abs(p));
const kb = (bytes) => (bytes / 1024).toFixed(0) + ' KB';

function walk(dir, ext) {
  const out = [];
  const stack = [abs(dir)];
  while (stack.length) {
    const here = stack.pop();
    if (!existsSync(here)) continue;
    for (const entry of readdirSync(here, { withFileTypes: true })) {
      const full = join(here, entry.name);
      if (entry.isDirectory()) stack.push(full);
      else if (entry.name.endsWith(ext)) out.push(relative(ROOT, full));
    }
  }
  return out.sort();
}

/* ------------------------------------------------------- 1. JSON Schemas */
const ajv = new Ajv2020({ allErrors: true, strict: false });
addFormats(ajv);

const SCHEMAS = [
  { schema: 'states-notes.schema.json', file: 'data/notes/states-notes.json', required: true },
  { schema: 'capitals.schema.json', file: 'data/meta/capitals.json', required: true },
  { schema: 'indicators.schema.json', file: 'data/meta/indicators.json', required: true },
  { schema: 'districts-index.schema.json', file: 'data/districts/_index.json', required: true },
  { schema: 'search-index.schema.json', file: 'data/meta/search-index.json', required: true },
  { schema: 'blocs.schema.json', file: 'data/world/blocs.json', required: true },
  { schema: 'provenance.schema.json', file: 'data/meta/provenance.json', required: false, phase: 3 },
];

function validateSchemas() {
  for (const entry of SCHEMAS) {
    const label = `schema · ${entry.file}`;
    if (!has(entry.file)) {
      report(label, entry.required
        ? { errors: ['file is missing'] }
        : { pending: [`not present yet (Phase ${entry.phase}) — schema is ready for it`] });
      continue;
    }
    let data;
    try {
      data = readJSON(entry.file);
    } catch (err) {
      report(label, { errors: [`not valid JSON: ${err.message}`] });
      continue;
    }
    let validate;
    try {
      validate = ajv.compile(readJSON('schemas/' + entry.schema));
    } catch (err) {
      report(label, { errors: [`schema ${entry.schema} does not compile: ${err.message}`] });
      continue;
    }
    if (validate(data)) {
      report(label, { notes: [`${kb(statSync(abs(entry.file)).size)} · valid`] });
    } else {
      const errors = (validate.errors || []).map((e) => `${e.instancePath || '/'} ${e.message}`);
      report(label, { errors });
    }
  }
}

/* ---------------------------------------------------- 2. data invariants */
const load = (p) => (has(p) ? readJSON(p) : null);

/* every st_code that the boundary file carries, in order */
function boundaryCodes() {
  const geo = load('data/india-states.geojson');
  if (!geo) return [];
  return geo.features.map((f) => String(f.properties.st_code ?? '').padStart(2, '0'));
}

function checkCoverage() {
  const codes = boundaryCodes();
  if (!codes.length) {
    report('coverage · st_code across files', { errors: ['data/india-states.geojson missing or empty'] });
    return;
  }
  const expected = new Set(codes);
  const errors = [];
  const notes = [`${expected.size} st_codes in the boundary file`];

  const sources = [
    ['data/notes/states-notes.json', load('data/notes/states-notes.json')],
    ['data/meta/indicators.json', load('data/meta/indicators.json')],
    ['data/meta/capitals.json', load('data/meta/capitals.json')],
  ];

  for (const [file, data] of sources) {
    if (!data) { errors.push(`${file} is missing`); continue; }
    const keys = new Set(Object.keys(data).filter((k) => k !== '_meta'));
    for (const code of expected) if (!keys.has(code)) errors.push(`${file} has no entry for st_code ${code}`);
    for (const key of keys) if (!expected.has(key)) errors.push(`${file} has st_code ${key}, which no boundary feature carries`);
  }

  const index = load('data/districts/_index.json') || [];
  const idxCodes = new Set(index.map((e) => e.st_code));
  for (const code of expected) if (!idxCodes.has(code)) errors.push(`data/districts/_index.json has no entry for st_code ${code}`);
  for (const code of idxCodes) if (!expected.has(code)) errors.push(`data/districts/_index.json has st_code ${code} with no boundary`);

  report('coverage · st_code across files', { errors, notes });
}

function checkDuplicates() {
  const errors = [];
  const notes = [];

  const dupes = (list, label) => {
    const seen = new Map();
    for (const v of list) seen.set(v, (seen.get(v) || 0) + 1);
    for (const [v, n] of seen) if (n > 1) errors.push(`${label}: "${v}" appears ${n} times`);
    notes.push(`${label}: ${seen.size} unique of ${list.length}`);
  };

  const geo = load('data/india-states.geojson');
  if (geo) dupes(geo.features.map((f) => String(f.properties.st_code)), 'boundary st_code');

  const index = load('data/districts/_index.json') || [];
  dupes(index.map((e) => e.slug), 'district-index slug');
  dupes(index.map((e) => e.st_code), 'district-index st_code');

  const search = load('data/meta/search-index.json') || [];
  /* The index is deliberately repetitive: a mineral name repeats once per
     deposit, and a park appears in both the national-parks and the sanctuaries
     collection. What is a defect is the same row twice — the search panel would
     then offer the reader one place under two identical results. Districts and
     states are covered by the district-index and boundary checks above. */
  dupes(search.map((e) => JSON.stringify(e)), 'search-index identical entry');

  const blocs = load('data/world/blocs.json');
  if (blocs) dupes(blocs.blocs.map((b) => b.id), 'bloc id');


  report('duplicates · ids and keys', { errors, notes });
}

/* ------------------------------------------------------------ GeoJSON pass */
function ringArea(ring) {
  let a = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    a += ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1];
  }
  return a / 2;
}

/* Proper segment intersection, by sweep on x. Adjacent segments share an
   endpoint and are skipped, as are the first and last of a closed ring. */
function selfIntersections(ring) {
  const segs = [];
  for (let i = 0; i < ring.length - 1; i += 1) {
    const a = ring[i];
    const b = ring[i + 1];
    segs.push({ i, x0: Math.min(a[0], b[0]), x1: Math.max(a[0], b[0]), a, b });
  }
  segs.sort((p, q) => p.x0 - q.x0);
  const hits = [];
  for (let m = 0; m < segs.length; m += 1) {
    const s = segs[m];
    for (let n = m + 1; n < segs.length; n += 1) {
      const t = segs[n];
      if (t.x0 > s.x1) break;
      if (Math.abs(s.i - t.i) <= 1) continue;
      if (s.i === 0 && t.i === segs.length - 1) continue;
      if (t.x1 < s.x0) continue;
      if (cross(s.a, s.b, t.a, t.b)) hits.push([s.i, t.i]);
      if (hits.length > 3) return hits;
    }
  }
  return hits;
}

function cross(p1, p2, p3, p4) {
  const d = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  const d1 = d(p3, p4, p1);
  const d2 = d(p3, p4, p2);
  const d3 = d(p1, p2, p3);
  const d4 = d(p1, p2, p4);
  return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
}

function polygonRings(geometry) {
  if (!geometry) return [];
  if (geometry.type === 'Polygon') return geometry.coordinates;
  if (geometry.type === 'MultiPolygon') return geometry.coordinates.flat();
  return [];
}

function checkGeoJSON() {
  const files = [
    'data/india-states.geojson',
    ...walk('data/districts', '.geojson'),
    ...walk('data/themes', '.geojson'),
    ...walk('data/world', '.geojson'),
  ].filter((f) => !f.startsWith('data/raw/'));

  const errors = [];
  const warnings = [];
  const defects = [];
  const unnamed = [];
  let features = 0;
  let rings = 0;
  let bytes = 0;

  /* Known defects in the source geometry are recorded in a baseline file, so a
     *new* self-intersection fails CI while the ones already in the data do not
     stop every PR. Regenerate deliberately: node scripts/validate.mjs --write-baseline */
  const baseline = has(BASELINE_FILE) ? new Set(load(BASELINE_FILE).entries) : null;
  const seen = new Set();

  for (const file of files) {
    const size = statSync(abs(file)).size;
    bytes += size;
    if (size > MAX_LAYER_BYTES) errors.push(`${file} is ${kb(size)}, over the 2 MB budget`);

    let geo;
    try {
      geo = readJSON(file);
    } catch (err) {
      errors.push(`${file}: not valid JSON (${err.message})`);
      continue;
    }
    if (geo.type !== 'FeatureCollection' || !Array.isArray(geo.features)) {
      errors.push(`${file}: not a FeatureCollection`);
      continue;
    }
    if (geo.crs && !/CRS84|WGS ?84|EPSG:4326/i.test(JSON.stringify(geo.crs))) {
      errors.push(`${file}: carries a non-WGS84 crs member`);
    }

    for (const feature of geo.features) {
      features += 1;
      const props = feature.properties || {};
      const named = ['name', 'st_nm', 'district'].some((k) => typeof props[k] === 'string' && props[k].trim());
      if (!named) unnamed.push(file);

      if (!feature.geometry) { errors.push(`${file}: a feature has null geometry`); continue; }

      const label = props.name || props.st_nm || '(unnamed)';
      for (const ring of polygonRings(feature.geometry)) {
        rings += 1;
        if (ring.length < 4) {
          errors.push(`${file}: ring with ${ring.length} positions in "${label}"`);
          continue;
        }
        const [first, last] = [ring[0], ring[ring.length - 1]];
        if (first[0] !== last[0] || first[1] !== last[1]) {
          errors.push(`${file}: unclosed ring in "${label}"`);
        }
        if (ringArea(ring) === 0) defects.push([`${file}|${label}|zero-area`, `${file}: zero-area ring in "${label}"`]);
        if (selfIntersections(ring).length) {
          defects.push([`${file}|${label}|self-intersection`, `${file}: ring of "${label}" self-intersects`]);
        }
      }

      /* coordinate range — the cheap way to catch a projected file */
      const walkCoords = (c) => {
        if (typeof c[0] === 'number') {
          if (!Number.isFinite(c[0]) || !Number.isFinite(c[1])) errors.push(`${file}: non-finite coordinate`);
          else if (c[0] < -180 || c[0] > 180 || c[1] < -90 || c[1] > 90) {
            errors.push(`${file}: coordinate [${c[0]}, ${c[1]}] outside WGS 84 bounds`);
          }
          return;
        }
        c.forEach(walkCoords);
      };
      if (feature.geometry.coordinates) walkCoords(feature.geometry.coordinates);
    }
  }

  /* A feature with no name cannot be searched, labelled or asked about. It is a
     warning, not an error, because the fix belongs to the data owner: inventing a
     name would be worse than shipping a feature without one. */
  const unnamedByFile = {};
  unnamed.forEach((f) => { unnamedByFile[f] = (unnamedByFile[f] || 0) + 1; });
  const unnamedNotes = Object.entries(unnamedByFile).map(
    ([f, n]) => `${f}: ${n} feature(s) with no name property — they cannot be labelled or searched`
  );

  /* split the defects into known (baseline) and new (regression) */
  const newDefects = [];
  const known = [];
  for (const [key, message] of defects) {
    if (seen.has(key)) continue;
    seen.add(key);
    if (baseline && baseline.has(key)) known.push(message + ' (known, in the baseline)');
    else newDefects.push(message);
  }

  if (WRITE_BASELINE) {
    const entries = [...new Set(defects.map(([key]) => key))].sort();
    writeFileSync(
      abs(BASELINE_FILE),
      JSON.stringify(
        {
          _meta: {
            note: 'Known defects in the source geometry. A defect listed here is reported as a warning; anything not listed fails validation, so a new one cannot slip in unnoticed. Regenerate with `node scripts/validate.mjs --write-baseline` and say why in the PR.',
            generated: new Date().toISOString().slice(0, 10),
            entries_format: 'file|feature|kind',
          },
          entries,
        },
        null,
        1
      ) + '\n'
    );
    console.log(`${C.dim}wrote ${BASELINE_FILE} with ${entries.length} entries${C.off}`);
  }

  report('geojson · size, CRS, rings, geometry', {
    errors: [...errors, ...newDefects].slice(0, 20),
    warnings: warnings.slice(0, 6),
    pending: [...unnamedNotes, ...known.slice(0, 4), ...(known.length > 4 ? [`… ${known.length - 4} more known geometry defects`] : [])],
    notes: [
      `${files.length} files · ${features} features · ${rings} rings · ${kb(bytes)} total`,
      `${new Set(defects.map(([k]) => k)).size} known geometry defects, ${newDefects.length} new`,
    ],
  });
}

/* ------------------------------------------------ district counts agree */
function checkDistrictCounts() {
  const index = load('data/districts/_index.json') || [];
  const indicators = load('data/meta/indicators.json') || {};
  const errors = [];
  const warnings = [];
  let checked = 0;

  for (const entry of index) {
    const file = 'data/districts/' + entry.file;
    if (!has(file)) { errors.push(`${file} named in _index.json does not exist`); continue; }
    const geo = readJSON(file);
    const actual = geo.features.length;
    checked += 1;
    if (entry.districts !== actual) {
      errors.push(`${entry.name}: _index.json says ${entry.districts} districts, ${entry.file} has ${actual}`);
    }
    const ind = indicators[entry.st_code];
    if (ind && ind.districts !== actual) {
      warnings.push(`${entry.name}: indicators.json says ${ind.districts} districts, ${entry.file} has ${actual}`);
    }
  }

  report('districts · counts agree across files', { errors, warnings, notes: [`${checked} state files read`] });
}

/* --------------------------------- every data-layer key is wired in both */
function checkLayerKeys() {
  const html = readFileSync(abs('index.html'), 'utf8');
  const stateSrc = readFileSync(abs('assets/js/state.js'), 'utf8');
  const layersSrc = readFileSync(abs('assets/js/layers.js'), 'utf8');

  const upscSrc = readFileSync(abs('assets/js/upsc-layers.js'), 'utf8');
  const upscBlock = upscSrc.match(/export const UPSC_LAYERS = \{([\s\S]*?)\n\};/);
  /* the UPSC drawer rows are built at run time, so their keys are read from the
     registry rather than from index.html */
  const inUpsc = new Set(
    upscBlock ? [...upscBlock[1].matchAll(/^  '?([a-z0-9-]+)'?:\s*\{/gm)].map((m) => m[1]) : []
  );
  /* a few layer ids are drawn by layers.js without a checkbox of their own */
  const inLayers = new Set([...layersSrc.matchAll(/'([a-z0-9-]+)'/g)].map((m) => m[1]));

  const inHtml = new Set([...html.matchAll(/data-layer="([^"]+)"/g)].map((m) => m[1]));
  const block = stateSrc.match(/export const DEFAULT_LAYERS = \{([\s\S]*?)\n\};/);
  const inState = new Set(
    block
      ? block[1]
          .split('\n')
          .map((line) => line.trim())
          .filter((line) => line && !line.startsWith('//') && line.includes(':'))
          .map((line) => line.slice(0, line.indexOf(':')).trim().replace(/^['"]|['"]$/g, ''))
      : []
  );

  const errors = [];
  for (const key of inHtml) if (!inState.has(key)) errors.push(`index.html has data-layer="${key}" but DEFAULT_LAYERS does not list it`);
  for (const key of inState) {
    if (inHtml.has(key) || inUpsc.has(key) || inLayers.has(key)) continue;
    errors.push(`DEFAULT_LAYERS lists "${key}" but nothing in index.html, upsc-layers.js or layers.js draws it`);
  }

  /* every toggle should reach applyVisibility(), which is what makes it work */
  if (!/export function applyVisibility/.test(layersSrc)) errors.push('layers.js no longer exports applyVisibility()');

  report('ui · layer keys wired in index.html and state.js', {
    errors,
    notes: [`${inHtml.size} static toggles, ${inUpsc.size} UPSC toggles, ${inState.size} default keys`],
  });
}

/* ------------------------------------ strict-mode content completeness */
function checkCompleteness() {
  const notes = load('data/notes/states-notes.json') || {};
  const capitals = load('data/meta/capitals.json') || {};
  const codes = boundaryCodes();
  const errors = [];
  const fields = ['name', 'capital', 'zone', 'drainage', 'forest', 'exam_notes', 'heritage_sites'];

  for (const code of codes) {
    const entry = notes[code];
    if (!entry) { errors.push(`st_code ${code}: no study notes`); continue; }
    for (const field of fields) {
      if (entry[field] === undefined || entry[field] === null) errors.push(`st_code ${code}: missing "${field}"`);
    }
    if (Array.isArray(entry.exam_notes) && entry.exam_notes.length < 3) {
      errors.push(`st_code ${code}: ${entry.exam_notes.length} exam_notes, want at least 3`);
    }
    if (!capitals[code] || !capitals[code].length) errors.push(`st_code ${code}: no capital`);
  }

  report('content · every state has full notes and a capital', {
    errors: STRICT ? errors : [],
    warnings: STRICT ? [] : errors.map((e) => e + ' (fails under --strict)'),
    notes: [`${codes.length} states/UTs`],
  });
}

/* --------------------------------------------- provenance, when present */
function checkProvenance() {
  const prov = load('data/meta/provenance.json');
  if (!prov) {
    report('provenance · every shipped layer has a source', {
      pending: ['data/meta/provenance.json not present yet (Phase 3) — every layer needs source + licence + as_of'],
    });
    return;
  }
  const errors = [];
  const declared = new Set();
  /* entries declare their files as a `files` array; the singular `file` is kept
     for older entries, and the layer key itself counts too */
  Object.values(prov.layers || {}).forEach((l) => {
    if (l.file) declared.add(l.file);
    (l.files || []).forEach((f) => declared.add(f));
  });
  Object.keys(prov.layers || {}).forEach((k) => declared.add(k));

  const shipped = [
    'data/india-states.geojson',
    ...walk('data/themes', '.geojson'),
    ...walk('data/world', '.geojson'),
  ];
  for (const file of shipped) {
    const base = file.split('/').pop().replace('.geojson', '');
    if (!declared.has(file) && !declared.has(base)) errors.push(`${file} has no provenance entry`);
  }

  /* A layer entry is only a licence record if it carries the licence, the
     source, the vintage and the caveats. An entry with a name and a URL is a
     placeholder that reads like a record. */
  const REQUIRED = ['source', 'source_url', 'licence', 'licence_url', 'retrieved', 'vintage'];
  for (const [key, l] of Object.entries(prov.layers || {})) {
    for (const field of REQUIRED) {
      if (!l[field]) errors.push(`${key}: no ${field}`);
    }
    if (!Array.isArray(l.limitations) || !l.limitations.length) {
      errors.push(`${key}: no limitations — say what the layer does not cover`);
    }
  }

  /* Sources whose own terms forbid what a public repository does with them.
     docs/ATTRIBUTION.md states this to readers; this check is what makes it
     true. GADM forbids redistribution, the WDPA forbids it through
     downloadable web maps, and Bhuvan/NRSC forbids derivative works. */
  const RESTRICTED = [
    [/\bgadm\b/i, 'GADM allows no redistribution — link to it, do not bundle it'],
    [/\bwdpa\b|protected planet/i, 'WDPA / Protected Planet geometry may not be redistributed'],
    [/\bbhuvan\b|\bnrsc\b/i, 'Bhuvan / NRSC terms forbid derivative works and republication'],
  ];
  for (const [key, l] of Object.entries(prov.layers || {})) {
    const hay = `${l.source || ''} ${l.licence || ''} ${l.name || ''}`;
    for (const [re, why] of RESTRICTED) {
      if (re.test(hay)) errors.push(`${key}: restricted source — ${why}`);
    }
  }

  /* The credits page is generated from this register, so a layer that is in
     the register and not on the page means somebody skipped the generator. */
  const attribution = (() => {
    try {
      return readFileSync(abs('docs/ATTRIBUTION.md'), 'utf8');
    } catch {
      return '';
    }
  })();
  if (!attribution) {
    errors.push('docs/ATTRIBUTION.md is missing — run node scripts/build-attribution.mjs');
  } else {
    for (const key of Object.keys(prov.layers || {})) {
      if (!attribution.includes('`' + key + '`')) {
        errors.push(`${key}: not on docs/ATTRIBUTION.md — run node scripts/build-attribution.mjs`);
      }
    }
  }

  report('provenance · every shipped layer has a source', {
    errors,
    notes: [`${Object.keys(prov.layers || {}).length} layers documented, credits page current`],
  });
}

/* --------------------------------------- every JSON file in data/ parses */
function checkJSONParses() {
  const files = walk('data', '.json');
  const errors = [];
  for (const file of files) {
    try {
      JSON.parse(readFileSync(abs(file), 'utf8'));
    } catch (err) {
      errors.push(`${file}: ${err.message}`);
    }
  }
  report('json · every data file parses', { errors, notes: [`${files.length} files`] });
}

/* -------------------------------------------------------------- run them */
console.log(C.bold + 'Bharat Map — data validation' + C.off + (STRICT ? ' (strict)' : ''));
console.log(C.dim + 'schemas in schemas/, invariants in scripts/validate.mjs' + C.off + '\n');

validateSchemas();
checkJSONParses();
checkCoverage();
checkDuplicates();
checkDistrictCounts();
checkGeoJSON();
checkLayerKeys();
checkCompleteness();
checkProvenance();

const errors = results.reduce((n, r) => n + r.errors.length, 0);
const warnings = results.reduce((n, r) => n + r.warnings.length, 0);
const pending = results.reduce((n, r) => n + (r.pending || []).length, 0);
const failed = results.filter((r) => r.errors.length).length;

console.log('');
console.log(
  `${results.length} checks · ${C.bad}${errors} errors${C.off} · ${C.warn}${warnings} warnings${C.off} · ` +
    `${C.dim}${pending} pending (later phases and known source defects)${C.off}`
);
if (errors || (STRICT && warnings)) {
  console.log(C.bad + (failed ? `${failed} check(s) failed.` : 'Strict mode: warnings count as failures.') + C.off);
  process.exit(1);
}
console.log(C.ok + 'All checks passed.' + C.off);

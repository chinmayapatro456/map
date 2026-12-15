#!/usr/bin/env node
/* check-links.mjs — every source URL this atlas cites, checked.

   The atlas's whole claim is that a number can be traced to a source. A source
   that has rotted to a 404 breaks that claim quietly, so this walks the data and
   the page for URLs and reports the ones that no longer answer.

   Usage:
     node scripts/check-links.mjs            # check everything
     node scripts/check-links.mjs --list     # print the URLs, check nothing
     node scripts/check-links.mjs --strict   # exit 1 on a dead link (CI)

   Some government portals block HEAD requests or rate-limit; a link is only
   reported dead when a GET also fails, and 403/429 count as "reachable but
   guarded" rather than dead. */

import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { join, dirname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const ARGS = new Set(process.argv.slice(2));
const LIST_ONLY = ARGS.has('--list');
const STRICT = ARGS.has('--strict');
const TIMEOUT = 15_000;

const abs = (p) => join(ROOT, p);

function walk(dir, exts) {
  const out = [];
  const stack = [abs(dir)];
  while (stack.length) {
    const here = stack.pop();
    if (!existsSync(here)) continue;
    for (const entry of readdirSync(here, { withFileTypes: true })) {
      const full = join(here, entry.name);
      if (entry.isDirectory()) stack.push(full);
      else if (exts.some((e) => entry.name.endsWith(e))) out.push(relative(ROOT, full));
    }
  }
  return out;
}

/* Collect URLs with the file they came from, so a failure can be fixed. */
const found = new Map(); // url -> Set(file)
function add(url, file) {
  if (!/^https?:\/\//i.test(url)) return;
  if (/^https?:\/\/(localhost|127\.0\.0\.1)/i.test(url)) return;
  /* XML/SVG namespaces are identifiers, not links */
  if (/^https?:\/\/www\.w3\.org\//i.test(url)) return;
  const clean = url.replace(/[)"'.,]+$/, '');
  if (!found.has(clean)) found.set(clean, new Set());
  found.get(clean).add(file);
}

const files = [
  'index.html',
  'README.md',
  'docs/HOW-TO-EXTEND.md',
  '404.html',
  ...walk('data', ['.json', '.geojson']),
  ...walk('docs', ['.md']),
].filter((f) => existsSync(abs(f)));

for (const file of files) {
  const text = readFileSync(abs(file), 'utf8');
  for (const m of text.matchAll(/https?:\/\/[^\s"'<>()\\]+/g)) add(m[0], file);
}

const urls = [...found.keys()].sort();
console.log(`${urls.length} source URLs across ${files.length} files`);

if (LIST_ONLY) {
  urls.forEach((u) => console.log(`  ${u}\n    ${[...found.get(u)].join(', ')}`));
  process.exit(0);
}

async function probe(url, method) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT);
  try {
    const res = await fetch(url, {
      method,
      redirect: 'follow',
      signal: ctrl.signal,
      headers: { 'user-agent': 'BharatMap link checker (+https://github.com/chinmayapatro456/map)' },
    });
    return { status: res.status, ok: res.ok, location: res.headers.get('location') };
  } catch (err) {
    return { status: 0, ok: false, error: err.name === 'AbortError' ? 'timed out' : err.message };
  } finally {
    clearTimeout(timer);
  }
}

const dead = [];
const guarded = [];

for (const url of urls) {
  let result = await probe(url, 'HEAD');
  if (!result.ok && (result.status === 0 || result.status === 405 || result.status === 403)) {
    result = await probe(url, 'GET');
  }
  const files = [...found.get(url)].join(', ');
  if (result.ok) {
    console.log(`  ✓ ${result.status} ${url}`);
  } else if ([401, 403, 429, 999].includes(result.status)) {
    guarded.push(url);
    console.log(`  ~ ${result.status} ${url} (reachable, but guarded — check by hand)`);
  } else {
    dead.push({ url, status: result.status, error: result.error, files });
    console.log(`  ✗ ${result.status || result.error} ${url}  ← ${files}`);
  }
}

console.log('');
console.log(`${urls.length} checked · ${urls.length - dead.length - guarded.length} ok · ${guarded.length} guarded · ${dead.length} dead`);

if (dead.length) {
  console.log('\nDead source URLs:');
  dead.forEach((d) => console.log(`  ${d.url} (${d.status || d.error}) — cited in ${d.files}`));
  if (STRICT) process.exit(1);
}

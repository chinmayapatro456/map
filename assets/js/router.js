/* router.js — the address bar. Two shapes, one state machine:
 *
 *   #/explore?layers=states,state-labels,districts,rivers&shade=area_km2
 *             &theme=atlas&label=1.25&s=kerala&z=4.7&c=78.4,21.2
 *   #/world?metric=pop&bloc=brics&ref=cancer,equator&iso=IND&z=2.1&c=20,10
 *   #/practice?topic=rivers&type=map-click
 *
 * and a real path, which is what a shared link should look like:
 *
 *   /economy/rice-production        → #/economy?map=rice_production
 *   /explore/kerala                 → #/explore?s=kerala
 *   /practice/rivers                → #/practice?topic=rivers
 *
 * GitHub Pages cannot route, so 404.html stores the requested path and
 * forwards to index.html; fromPath() turns it back into a hash. Nothing else
 * in the app needs to know that the pretty URL exists.
 *
 * Two kinds of history write:
 *
 *   write(hash)              replaceState — camera moves, nothing to go back to
 *   write(hash, {push:true}) pushState    — a mode, a map or a state you can undo
 *
 * The hash stays the source of truth: MapLibre's own `hash: true` is off,
 * because two things cannot own the same fragment. */

const MODES = ['explore', 'mapsplus', 'economy', 'history', 'practice', 'world'];

/* `history.replaceState` keeps the address bar in step without filling the
   back button with every pan and zoom. */
let writing = 0;

export function parse(hash = location.hash) {
  const raw = String(hash || '').replace(/^#\/?/, '');
  if (!raw) return null;
  const [head, query = ''] = raw.split('?');
  const mode = MODES.includes(head) ? head : null;
  if (!mode) return null;
  return { mode, params: new URLSearchParams(query) };
}

export function paramsToObject(searchParams) {
  const out = {};
  searchParams.forEach((v, k) => { out[k] = v; });
  return out;
}

export function build(mode, params = {}) {
  const q = new URLSearchParams();
  Object.keys(params).forEach((key) => {
    const v = params[key];
    if (v === null || v === undefined || v === '') return;
    if (Array.isArray(v)) {
      if (!v.length) return;
      q.set(key, v.join(','));
      return;
    }
    q.set(key, String(v));
  });
  const s = q.toString();
  return '#/' + mode + (s ? '?' + s : '');
}

export function write(hash, opts = {}) {
  if (!hash || location.hash === hash) return;
  writing += 1;
  try {
    const url = location.pathname + location.search + hash;
    if (opts.push) history.pushState({ bm: hash }, '', url);
    else history.replaceState({ bm: hash }, '', url);
  } catch (err) {
    console.warn('hash write', err);
  }
  setTimeout(() => { writing = Math.max(0, writing - 1); }, 0);
}

export function link(hash = location.hash) {
  return location.origin + location.pathname + location.search + (hash || '');
}

/* ------------------------------------------------------------ real paths */
/* slug <-> id. The catalog id is snake_case; the path is kebab-case. */
export const slugify = (id) => String(id || '').replace(/_/g, '-').toLowerCase();
export const unslug = (slug) => String(slug || '').replace(/-/g, '_');

const STATE_SLUGS = () => {
  /* districts/_index.json is loaded before any link is applied, so the state
     slugs are read from the app object rather than fetched again here */
  try {
    return (window.BM && window.BM.index) || [];
  } catch (err) {
    return [];
  }
};

/* /economy/rice-production → {mode, params} */
export function fromPath(pathname = location.pathname) {
  const clean = String(pathname || '/').replace(/^\/+|\/+$/g, '');
  if (!clean) return null;
  const [head, ...rest] = clean.split('/');
  if (!MODES.includes(head)) return null;
  const params = new URLSearchParams();
  const tail = rest.join('/');
  if (!tail) return { mode: head, params };

  if (head === 'practice') {
    params.set('topic', tail);
    return { mode: head, params };
  }
  if (head === 'explore') {
    const entry = STATE_SLUGS().find((e) => e.slug === tail);
    if (entry) {
      params.set('s', tail);
      return { mode: head, params };
    }
    params.set('layers', tail.split(',').filter(Boolean).join(','));
    return { mode: head, params };
  }
  /* mapsplus / economy / history: a thematic map id */
  params.set('map', unslug(tail));
  return { mode: head, params };
}

/* the pretty path for a view, used by the share sheet and the stub pages */
export function toPath(mode, params = {}) {
  if (mode === 'practice') {
    const topic = params.topic || params.type;
    return '/practice/' + (topic ? String(topic).toLowerCase() : '');
  }
  if (params.map) return '/' + mode + '/' + slugify(params.map);
  if (mode === 'explore' && params.s) return '/explore/' + params.s;
  return '/' + mode + '/';
}

export function onChange(fn) {
  window.addEventListener('hashchange', () => {
    if (writing) return;
    const parsed = parse();
    if (parsed) fn(parsed);
  });
  /* the back button now walks views, so a popstate has to be read too */
  window.addEventListener('popstate', () => {
    const parsed = parse();
    if (parsed) fn(parsed);
  });
  /* a pasted ?s=slug link from an older build still works */
  const legacy = new URLSearchParams(location.search).get('s');
  if (legacy && !location.hash) {
    write(build('explore', { s: legacy }));
  }
}

/* ------------------------------------------------- the 404.html handshake */
/* 404.html puts the path it was asked for in sessionStorage and redirects to
   index.html. app.js calls this once at boot; a normal visit finds nothing. */
export function takeRequestedPath() {
  try {
    const path = sessionStorage.getItem('bm-path');
    if (!path) return null;
    sessionStorage.removeItem('bm-path');
    return fromPath(path);
  } catch (err) {
    return null;
  }
}

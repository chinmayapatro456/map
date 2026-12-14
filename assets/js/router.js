/* router.js — hash deep links. One shape for every shareable view:

     #/explore?layers=states,state-labels,districts,rivers&shade=area_km2
                &theme=atlas&label=1.25&s=kerala&z=4.7&c=78.4,21.2
     #/world?metric=pop&bloc=brics&ref=cancer,equator&iso=IND&z=2.1&c=20,10

   Hash routing is deliberate: GitHub Pages serves static files, so anything
   after `#` stays out of the server's way. MapLibre's own `hash: true` is off,
   because two things cannot own the same fragment. */

/* PHASE-1 adds `quiz`, PHASE-6 adds `study`: both are views of the same map,
   not separate modes, but each needs its own shareable fragment. */
const MODES = ['explore', 'mapsplus', 'economy', 'history', 'world', 'quiz', 'study'];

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

export function write(hash) {
  if (!hash || location.hash === hash) return;
  writing += 1;
  try {
    history.replaceState(null, '', location.pathname + location.search + hash);
  } catch (err) {
    console.warn('hash write', err);
  }
  setTimeout(() => { writing = Math.max(0, writing - 1); }, 0);
}

export function link(hash = location.hash) {
  return location.origin + location.pathname + location.search + (hash || '');
}

export function onChange(fn) {
  window.addEventListener('hashchange', () => {
    if (writing) return;
    const parsed = parse();
    if (parsed) fn(parsed);
  });
  /* a pasted ?s=slug link from an older build still works */
  const legacy = new URLSearchParams(location.search).get('s');
  if (legacy && !location.hash) {
    write(build('explore', { s: legacy }));
  }
}

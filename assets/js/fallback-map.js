/* fallback-map.js — the 2D map engine the atlas uses when WebGL2 is missing.
 *
 * Why this exists. MapLibre GL needs WebGL2. On a school lab machine, a
 * software-rendered VM, a locked-down browser or an old laptop, `new
 * maplibregl.Map()` throws and — because that call used to sit in the middle of
 * the boot sequence — it took the header, the menus, the router, the study
 * notes and the whole Practice engine down with it. A learner on such a machine
 * got a red banner and a dead page.
 *
 * This module is a small, dependency-free canvas renderer that speaks the part
 * of the MapLibre API the atlas actually uses: sources, layers (fill, line,
 * circle, symbol, background), paint/layout properties, filters, a subset of
 * MapLibre expressions, events (including layer-scoped `on('click', 'id', fn)`),
 * camera methods and `project`/`unproject`. Every module in assets/js/ can run
 * against it unchanged, so the whole atlas — Explore, Maps+, Economy, History,
 * World, dossiers, legends, Practice — keeps working without a GPU.
 *
 * It is deliberately not a full MapLibre: no tiles, no glyph atlas, no 3D
 * terrain, no hillshade. Those degrade; nothing breaks.
 */

/* --------------------------------------------------------------- capability */

/** True when this browser can create a WebGL2 context. Never throws. */
export function webgl2Available() {
  if (typeof document === 'undefined') return false;
  if (typeof window === 'undefined' || !window.WebGL2RenderingContext) return false;
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2');
    if (!gl) return false;
    /* some drivers hand out a context that cannot draw; a lost context on the
       first frame is the same dead end as no context at all */
    const lost = typeof gl.isContextLost === 'function' && gl.isContextLost();
    const dispose = gl.getExtension && gl.getExtension('WEBGL_lose_context');
    if (dispose) dispose.loseContext();
    return !lost;
  } catch (err) {
    return false;
  }
}

/* ------------------------------------------------------------- projection */
/* Web Mercator, the same projection the atlas's coordinates assume. */

const MAX_LAT = 85.05112878;

function lngToWorldX(lng, worldSize) {
  return ((lng + 180) / 360) * worldSize;
}

function latToWorldY(lat, worldSize) {
  const clamped = Math.max(-MAX_LAT, Math.min(MAX_LAT, lat));
  const rad = (clamped * Math.PI) / 180;
  const y = Math.log(Math.tan(Math.PI / 4 + rad / 2));
  return (0.5 - y / (2 * Math.PI)) * worldSize;
}

function worldXToLng(x, worldSize) {
  return (x / worldSize) * 360 - 180;
}

function worldYToLat(y, worldSize) {
  const n = Math.PI - (2 * Math.PI * y) / worldSize;
  return (180 / Math.PI) * Math.atan(Math.sinh(n));
}

/* ------------------------------------------------------------ expressions */
/* A subset big enough for the atlas's own styles: match, case, step,
   interpolate, coalesce, comparisons, string helpers and `get`. Anything it
   does not understand resolves to undefined, and every caller treats undefined
   as "leave this alone" rather than as an error. */

function isExpression(value) {
  return Array.isArray(value) && typeof value[0] === 'string';
}

function evalExpression(expr, props, zoom) {
  if (!isExpression(expr)) return expr;
  const op = expr[0];
  const arg = (i) => evalExpression(expr[i], props, zoom);
  switch (op) {
    case 'literal':
      return expr[1];
    case 'get': {
      const key = arg(1);
      if (key === undefined || key === null) return undefined;
      const v = props ? props[key] : undefined;
      return v === null ? null : v;
    }
    case 'has': {
      const key = arg(1);
      return !!(props && Object.prototype.hasOwnProperty.call(props, key));
    }
    case 'zoom':
      return zoom;
    case 'coalesce': {
      for (let i = 1; i < expr.length; i += 1) {
        const v = evalExpression(expr[i], props, zoom);
        if (v !== undefined && v !== null) return v;
      }
      return undefined;
    }
    case 'match': {
      const input = arg(1);
      const pairs = expr.slice(2, -1);
      const fallback = expr[expr.length - 1];
      for (let i = 0; i < pairs.length; i += 2) {
        const label = pairs[i];
        const out = pairs[i + 1];
        if (Array.isArray(label)) {
          if (label.some((l) => l === input)) return evalExpression(out, props, zoom);
        } else if (label === input) {
          return evalExpression(out, props, zoom);
        }
      }
      return evalExpression(fallback, props, zoom);
    }
    case 'case': {
      for (let i = 1; i < expr.length - 1; i += 2) {
        if (evalExpression(expr[i], props, zoom)) return evalExpression(expr[i + 1], props, zoom);
      }
      return evalExpression(expr[expr.length - 1], props, zoom);
    }
    case 'step': {
      const input = Number(arg(1));
      let out = evalExpression(expr[2], props, zoom);
      for (let i = 3; i < expr.length; i += 2) {
        if (input >= Number(expr[i])) out = evalExpression(expr[i + 1], props, zoom);
      }
      return out;
    }
    case 'interpolate': {
      /* ['interpolate', ['linear'], input, stop1, out1, stop2, out2, ...] */
      const input = Number(arg(2));
      const stops = [];
      for (let i = 3; i < expr.length; i += 2) {
        stops.push([Number(evalExpression(expr[i], props, zoom)), expr[i + 1]]);
      }
      if (!stops.length || !Number.isFinite(input)) return undefined;
      if (input <= stops[0][0]) return evalExpression(stops[0][1], props, zoom);
      const last = stops[stops.length - 1];
      if (input >= last[0]) return evalExpression(last[1], props, zoom);
      for (let i = 1; i < stops.length; i += 1) {
        if (input <= stops[i][0]) {
          const [x0, y0] = stops[i - 1];
          const [x1, y1] = stops[i];
          const t = x1 === x0 ? 0 : (input - x0) / (x1 - x0);
          const a = evalExpression(y0, props, zoom);
          const b = evalExpression(y1, props, zoom);
          if (typeof a === 'number' && typeof b === 'number') return a + (b - a) * t;
          /* colours: a canvas cannot blend two css colours cheaply, so take
             the nearer stop — the shading still reads as a ramp */
          return t < 0.5 ? a : b;
        }
      }
      return evalExpression(last[1], props, zoom);
    }
    case '==':
      /* eslint-disable-next-line eqeqeq */
      return arg(1) == arg(2);
    case '!=':
      /* eslint-disable-next-line eqeqeq */
      return arg(1) != arg(2);
    case '<':
      return Number(arg(1)) < Number(arg(2));
    case '>':
      return Number(arg(1)) > Number(arg(2));
    case '<=':
      return Number(arg(1)) <= Number(arg(2));
    case '>=':
      return Number(arg(1)) >= Number(arg(2));
    case '!':
      return !arg(1);
    case 'all':
      return expr.slice(1).every((e) => !!evalExpression(e, props, zoom));
    case 'any':
      return expr.slice(1).some((e) => !!evalExpression(e, props, zoom));
    case 'in': {
      const needle = arg(1);
      const hay = arg(2);
      if (Array.isArray(hay)) return hay.includes(needle);
      if (typeof hay === 'string') return hay.includes(String(needle));
      return false;
    }
    case 'to-string': {
      const v = arg(1);
      return v === undefined || v === null ? '' : String(v);
    }
    case 'to-number': {
      const v = Number(arg(1));
      return Number.isFinite(v) ? v : undefined;
    }
    case 'upcase': {
      const v = arg(1);
      return typeof v === 'string' ? v.toUpperCase() : v;
    }
    case 'downcase': {
      const v = arg(1);
      return typeof v === 'string' ? v.toLowerCase() : v;
    }
    case 'concat':
      return expr.slice(1).map((e) => {
        const v = evalExpression(e, props, zoom);
        return v === undefined || v === null ? '' : String(v);
      }).join('');
    default:
      return undefined;
  }
}

/* MapLibre accepts both the legacy filter syntax (['==', 'name', 'Goa']) and
   the expression syntax (['==', ['get', 'name'], 'Goa']). Both arrive here. */
function matchFilter(filter, props, zoom) {
  if (!filter) return true;
  if (!Array.isArray(filter) || !filter.length) return true;
  const op = filter[0];
  if (typeof op !== 'string') return true;
  const legacy = op === 'in' || op === 'has' || op === '!in' || op === '!has';
  const looksLegacy = !isExpression(filter[1]) && (legacy || typeof filter[1] === 'string');
  if (looksLegacy && ['==', '!=', '<', '>', '<=', '>=', 'in', '!in', 'has', '!has'].includes(op)) {
    const key = filter[1];
    const value = props ? props[key] : undefined;
    switch (op) {
      /* eslint-disable eqeqeq */
      case '==': return value == filter[2];
      case '!=': return value != filter[2];
      case '<': return Number(value) < Number(filter[2]);
      case '>': return Number(value) > Number(filter[2]);
      case '<=': return Number(value) <= Number(filter[2]);
      case '>=': return Number(value) >= Number(filter[2]);
      case 'in': return Array.isArray(filter[2]) ? filter[2].includes(value) : false;
      case '!in': return Array.isArray(filter[2]) ? !filter[2].includes(value) : true;
      case 'has': return value !== undefined && value !== null;
      case '!has': return value === undefined || value === null;
      default: return true;
    }
  }
  if (op === 'all') return filter.slice(1).every((f) => matchFilter(f, props, zoom));
  if (op === 'any') return filter.slice(1).some((f) => matchFilter(f, props, zoom));
  if (op === 'none') return !filter.slice(1).some((f) => matchFilter(f, props, zoom));
  const result = evalExpression(filter, props, zoom);
  return result === undefined ? true : !!result;
}

/* -------------------------------------------------------------- geometry */

function walkCoords(geometry, visit) {
  if (!geometry || !geometry.coordinates) return;
  const walk = (c) => {
    if (typeof c[0] === 'number') visit(c);
    else c.forEach(walk);
  };
  walk(geometry.coordinates);
}

function bboxOf(geometry) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  walkCoords(geometry, (c) => {
    if (c[0] < minX) minX = c[0];
    if (c[0] > maxX) maxX = c[0];
    if (c[1] < minY) minY = c[1];
    if (c[1] > maxY) maxY = c[1];
  });
  if (!Number.isFinite(minX)) return null;
  return [minX, minY, maxX, maxY];
}

function polygonRings(geometry) {
  if (!geometry) return [];
  if (geometry.type === 'Polygon') return [geometry.coordinates];
  if (geometry.type === 'MultiPolygon') return geometry.coordinates;
  return [];
}

function linePaths(geometry) {
  if (!geometry) return [];
  if (geometry.type === 'LineString') return [geometry.coordinates];
  if (geometry.type === 'MultiLineString') return geometry.coordinates;
  if (geometry.type === 'Polygon') return geometry.coordinates;
  if (geometry.type === 'MultiPolygon') return geometry.coordinates.flat();
  return [];
}

function pointList(geometry) {
  if (!geometry) return [];
  if (geometry.type === 'Point') return [geometry.coordinates];
  if (geometry.type === 'MultiPoint') return geometry.coordinates;
  return [];
}

function pointInRing(px, py, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
    const xi = ring[i][0];
    const yi = ring[i][1];
    const xj = ring[j][0];
    const yj = ring[j][1];
    const intersects = yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi;
    if (intersects) inside = !inside;
  }
  return inside;
}

function distanceToSegment(px, py, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  if (dx === 0 && dy === 0) return Math.hypot(px - ax, py - ay);
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

/* ------------------------------------------------------------- the engine */

const DEFAULT_STYLE = {
  version: 8,
  sources: {},
  layers: [{ id: 'bm-background', type: 'background', paint: { 'background-color': '#cfe1f2' } }],
};

export function createFallbackMap(options = {}) {
  const container = typeof options.container === 'string'
    ? document.getElementById(options.container)
    : options.container;
  if (!container) throw new Error('fallback map: no container');

  const state = {
    center: options.center ? [...options.center] : [80, 22],
    zoom: Number.isFinite(options.zoom) ? options.zoom : 3.6,
    minZoom: Number.isFinite(options.minZoom) ? options.minZoom : 1,
    maxZoom: Number.isFinite(options.maxZoom) ? options.maxZoom : 12,
    style: options.style && typeof options.style === 'object' ? options.style : DEFAULT_STYLE,
    sources: new Map(),
    layers: [],
    listeners: new Map(),
    frame: 0,
    width: 0,
    height: 0,
    removed: false,
    loaded: false,
    dragging: null,
    lastPoint: null,
  };

  const canvas = document.createElement('canvas');
  canvas.className = 'bm-fallback-canvas';
  canvas.setAttribute('aria-label', 'Map of India, 2D rendering');
  canvas.setAttribute('role', 'img');
  const ctx = canvas.getContext('2d');
  container.appendChild(canvas);

  /* the badge tells the reader which engine drew this, without an alert */
  const badge = document.createElement('div');
  badge.className = 'bm-fallback-badge';
  badge.textContent = '2D view';
  badge.title = 'This browser has no WebGL2, so the atlas is drawing a 2D map. Every note, layer and practice round still works.';
  container.appendChild(badge);

  /* --------------------------------------------------------------- events */
  function on(type, a, b) {
    const layerId = typeof a === 'string' ? a : null;
    const fn = typeof a === 'function' ? a : b;
    if (typeof fn !== 'function') return map;
    if (!state.listeners.has(type)) state.listeners.set(type, []);
    state.listeners.get(type).push({ fn, layerId });
    return map;
  }

  function off(type, a, b) {
    const layerId = typeof a === 'string' ? a : null;
    const fn = typeof a === 'function' ? a : b;
    const list = state.listeners.get(type);
    if (!list) return map;
    state.listeners.set(type, list.filter((l) => l.fn !== fn || l.layerId !== layerId));
    return map;
  }

  function once(type, a, b) {
    const layerId = typeof a === 'string' ? a : null;
    const fn = typeof a === 'function' ? a : b;
    const wrapped = (e) => { off(type, layerId || wrapped, wrapped); fn(e); };
    if (layerId) on(type, layerId, wrapped);
    else on(type, wrapped);
    return map;
  }

  function emit(type, payload) {
    const list = state.listeners.get(type);
    if (!list || !list.length) return;
    list.slice().forEach((entry) => {
      if (entry.layerId) {
        const feats = (payload && payload.features) || [];
        const hit = feats.filter((f) => f.layer && f.layer.id === entry.layerId);
        if (!hit.length) return;
        try { entry.fn({ ...payload, features: hit }); } catch (err) { console.warn('fallback map listener', type, err); }
        return;
      }
      try { entry.fn(payload); } catch (err) { console.warn('fallback map listener', type, err); }
    });
  }

  /* --------------------------------------------------------------- camera */
  function worldSize() {
    return 512 * Math.pow(2, state.zoom);
  }

  function cameraWorld() {
    const size = worldSize();
    return {
      size,
      x: lngToWorldX(state.center[0], size),
      y: latToWorldY(state.center[1], size),
    };
  }

  function project(lngLat) {
    const lng = Array.isArray(lngLat) ? lngLat[0] : lngLat.lng;
    const lat = Array.isArray(lngLat) ? lngLat[1] : lngLat.lat;
    const cam = cameraWorld();
    return {
      x: lngToWorldX(lng, cam.size) - cam.x + state.width / 2,
      y: latToWorldY(lat, cam.size) - cam.y + state.height / 2,
    };
  }

  function unproject(point) {
    const cam = cameraWorld();
    const x = (point.x !== undefined ? point.x : point[0]) - state.width / 2 + cam.x;
    const y = (point.y !== undefined ? point.y : point[1]) - state.height / 2 + cam.y;
    return { lng: worldXToLng(x, cam.size), lat: worldYToLat(y, cam.size) };
  }

  function viewBounds() {
    const nw = unproject({ x: 0, y: 0 });
    const se = unproject({ x: state.width, y: state.height });
    return { west: nw.lng, north: nw.lat, east: se.lng, south: se.lat };
  }

  function clampZoom(z) {
    return Math.max(state.minZoom, Math.min(state.maxZoom, z));
  }

  function requestRender() {
    if (state.removed) return;
    if (state.frame) return;
    state.frame = requestAnimationFrame(() => {
      state.frame = 0;
      render();
    });
  }

  function emitMove() {
    emit('move', {});
    emit('zoom', {});
    requestRender();
  }

  function emitMoveEnd() {
    emit('moveend', {});
    requestRender();
  }

  /* ---------------------------------------------------------------- style */
  function backgroundColour() {
    const layer = (state.style.layers || []).find((l) => l.type === 'background');
    if (!layer) return null;
    const value = layer.paint && layer.paint['background-color'];
    const resolved = isExpression(value) ? evalExpression(value, {}, state.zoom) : value;
    return typeof resolved === 'string' ? resolved : null;
  }

  function setStyle(style) {
    state.style = style && typeof style === 'object' ? style : DEFAULT_STYLE;
    /* a style swap drops every source and layer the app added — the same thing
       MapLibre does, and what the rebuild-on-style.load code expects */
    state.sources.clear();
    state.layers = [];
    requestRender();
    setTimeout(() => {
      emit('styledata', {});
      emit('style.load', {});
      requestRender();
    }, 0);
    return map;
  }

  /* -------------------------------------------------------------- sources */
  function addSource(id, spec) {
    if (!id) return map;
    const data = spec && spec.data;
    const source = { id, spec, features: [], data: null };
    state.sources.set(id, source);
    if (data && typeof data === 'object' && data.type === 'FeatureCollection') {
      setSourceData(source, data);
    } else if (typeof data === 'string') {
      fetch(data)
        .then((r) => (r.ok ? r.json() : null))
        .then((json) => {
          if (!json || state.sources.get(id) !== source) return;
          setSourceData(source, json);
          emit('sourcedata', { sourceId: id });
          requestRender();
        })
        .catch((err) => console.warn('fallback map: source failed', id, err));
    }
    return map;
  }

  function setSourceData(source, data) {
    source.data = data;
    source.features = (data && data.features ? data.features : []).map((f) => ({
      feature: f,
      bbox: bboxOf(f.geometry),
    }));
  }

  function getSource(id) {
    const source = state.sources.get(id);
    if (!source) return undefined;
    return {
      id,
      type: 'geojson',
      _data: source.data,
      setData(data) {
        setSourceData(source, data);
        requestRender();
      },
      getData() {
        return source.data;
      },
    };
  }

  function removeSource(id) {
    state.sources.delete(id);
    requestRender();
    return map;
  }

  /* --------------------------------------------------------------- layers */
  function addLayer(layer, beforeId) {
    if (!layer || !layer.id) return map;
    const existing = state.layers.findIndex((l) => l.id === layer.id);
    if (existing >= 0) state.layers.splice(existing, 1);
    if (beforeId) {
      const at = state.layers.findIndex((l) => l.id === beforeId);
      if (at >= 0) {
        state.layers.splice(at, 0, layer);
        requestRender();
        return map;
      }
    }
    state.layers.push(layer);
    requestRender();
    return map;
  }

  function getLayer(id) {
    return state.layers.find((l) => l.id === id);
  }

  function removeLayer(id) {
    state.layers = state.layers.filter((l) => l.id !== id);
    requestRender();
    return map;
  }

  function setLayoutProperty(id, name, value) {
    const layer = getLayer(id);
    if (!layer) return map;
    layer.layout = layer.layout || {};
    layer.layout[name] = value;
    requestRender();
    return map;
  }

  function setPaintProperty(id, name, value) {
    const layer = getLayer(id);
    if (!layer) return map;
    layer.paint = layer.paint || {};
    layer.paint[name] = value;
    requestRender();
    return map;
  }

  function setFilter(id, filter) {
    const layer = getLayer(id);
    if (!layer) return map;
    layer.filter = filter;
    requestRender();
    return map;
  }

  /* --------------------------------------------------------------- render */
  function projectGeometry(geometry) {
    const cam = cameraWorld();
    const ox = cam.x - state.width / 2;
    const oy = cam.y - state.height / 2;
    const px = (lng) => lngToWorldX(lng, cam.size) - ox;
    const py = (lat) => latToWorldY(lat, cam.size) - oy;
    return { px, py };
  }

  function layerVisible(layer) {
    const v = layer.layout && layer.layout.visibility;
    return v !== 'none';
  }

  function paintValue(layer, prop, props, fallback) {
    const raw = layer.paint ? layer.paint[prop] : undefined;
    if (raw === undefined) return fallback;
    const value = isExpression(raw) ? evalExpression(raw, props, state.zoom) : raw;
    return value === undefined || value === null ? fallback : value;
  }

  function layoutValue(layer, prop, props, fallback) {
    const raw = layer.layout ? layer.layout[prop] : undefined;
    if (raw === undefined) return fallback;
    const value = isExpression(raw) ? evalExpression(raw, props, state.zoom) : raw;
    return value === undefined || value === null ? fallback : value;
  }

  function drawFill(layer, source) {
    const view = viewBounds();
    source.features.forEach((entry) => {
      const props = entry.feature.properties || {};
      if (!matchFilter(layer.filter, props, state.zoom)) return;
      const bb = entry.bbox;
      if (bb && (bb[2] < view.west || bb[0] > view.east || bb[3] < view.south || bb[1] > view.north)) return;
      const colour = paintValue(layer, 'fill-color', props, 'rgba(120,140,160,0.5)');
      if (!colour) return;
      const opacity = Number(paintValue(layer, 'fill-opacity', props, 1));
      const { px, py } = projectGeometry(entry.feature.geometry);
      ctx.save();
      ctx.globalAlpha = Number.isFinite(opacity) ? Math.max(0, Math.min(1, opacity)) : 1;
      ctx.fillStyle = colour;
      ctx.beginPath();
      polygonRings(entry.feature.geometry).forEach((poly) => {
        poly.forEach((ring) => {
          if (!ring.length) return;
          ring.forEach((c, i) => {
            const x = px(c[0]);
            const y = py(c[1]);
            if (i === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          });
          ctx.closePath();
        });
      });
      /* the even-odd rule keeps enclaves and holes open, as a fill layer does */
      ctx.fill('evenodd');
      ctx.restore();
    });
  }

  function drawLine(layer, source) {
    const view = viewBounds();
    const colour = paintValue(layer, 'line-color', {}, '#334');
    if (!colour) return;
    source.features.forEach((entry) => {
      const props = entry.feature.properties || {};
      if (!matchFilter(layer.filter, props, state.zoom)) return;
      const bb = entry.bbox;
      if (bb && (bb[2] < view.west || bb[0] > view.east || bb[3] < view.south || bb[1] > view.north)) return;
      const width = Number(paintValue(layer, 'line-width', props, 1));
      const opacity = Number(paintValue(layer, 'line-opacity', props, 1));
      const { px, py } = projectGeometry(entry.feature.geometry);
      ctx.save();
      ctx.strokeStyle = paintValue(layer, 'line-color', props, colour);
      ctx.lineWidth = Number.isFinite(width) ? Math.max(0.2, width) : 1;
      ctx.globalAlpha = Number.isFinite(opacity) ? Math.max(0, Math.min(1, opacity)) : 1;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.beginPath();
      linePaths(entry.feature.geometry).forEach((path) => {
        path.forEach((c, i) => {
          const x = px(c[0]);
          const y = py(c[1]);
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
      });
      ctx.stroke();
      ctx.restore();
    });
  }

  function drawCircle(layer, source) {
    const view = viewBounds();
    source.features.forEach((entry) => {
      const props = entry.feature.properties || {};
      if (!matchFilter(layer.filter, props, state.zoom)) return;
      const bb = entry.bbox;
      if (bb && (bb[2] < view.west || bb[0] > view.east || bb[3] < view.south || bb[1] > view.north)) return;
      const radius = Number(paintValue(layer, 'circle-radius', props, 4));
      const fill = paintValue(layer, 'circle-color', props, '#2b6cb0');
      const stroke = paintValue(layer, 'circle-stroke-color', props, 'transparent');
      const strokeWidth = Number(paintValue(layer, 'circle-stroke-width', props, 0));
      const opacity = Number(paintValue(layer, 'circle-opacity', props, 1));
      const { px, py } = projectGeometry(entry.feature.geometry);
      pointList(entry.feature.geometry).forEach((c) => {
        const x = px(c[0]);
        const y = py(c[1]);
        if (x < -20 || y < -20 || x > state.width + 20 || y > state.height + 20) return;
        ctx.save();
        ctx.globalAlpha = Number.isFinite(opacity) ? Math.max(0, Math.min(1, opacity)) : 1;
        ctx.beginPath();
        ctx.arc(x, y, Number.isFinite(radius) ? Math.max(0.5, radius) : 4, 0, Math.PI * 2);
        ctx.fillStyle = fill;
        ctx.fill();
        if (strokeWidth > 0 && stroke && stroke !== 'transparent') {
          ctx.lineWidth = strokeWidth;
          ctx.strokeStyle = stroke;
          ctx.stroke();
        }
        ctx.restore();
      });
    });
  }

  function drawSymbol(layer, source) {
    const view = viewBounds();
    source.features.forEach((entry) => {
      const props = entry.feature.properties || {};
      if (!matchFilter(layer.filter, props, state.zoom)) return;
      const bb = entry.bbox;
      if (bb && (bb[2] < view.west || bb[0] > view.east || bb[3] < view.south || bb[1] > view.north)) return;
      const raw = layoutValue(layer, 'text-field', props, undefined);
      const text = raw === undefined || raw === null ? '' : String(raw);
      if (!text.trim()) return;
      const size = Number(paintValue(layer, 'text-size', props, 11))
        || Number(layoutValue(layer, 'text-size', props, 11)) || 11;
      const colour = paintValue(layer, 'text-color', props, '#233');
      const haloColour = paintValue(layer, 'text-halo-color', props, 'rgba(255,255,255,0.85)');
      const haloWidth = Number(paintValue(layer, 'text-halo-width', props, 1.2));
      const opacity = Number(paintValue(layer, 'text-opacity', props, 1));
      const letterSpacing = Number(layoutValue(layer, 'text-letter-spacing', props, 0));
      const { px, py } = projectGeometry(entry.feature.geometry);
      pointList(entry.feature.geometry).forEach((c) => {
        const x = px(c[0]);
        const y = py(c[1]);
        if (x < -60 || y < -20 || x > state.width + 60 || y > state.height + 20) return;
        ctx.save();
        ctx.globalAlpha = Number.isFinite(opacity) ? Math.max(0, Math.min(1, opacity)) : 1;
        ctx.font = '600 ' + (Number.isFinite(size) ? size : 11) + 'px system-ui, -apple-system, Segoe UI, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const label = letterSpacing > 0 ? text.toUpperCase() : text;
        if (haloWidth > 0) {
          ctx.lineWidth = haloWidth * 2;
          ctx.strokeStyle = haloColour;
          ctx.lineJoin = 'round';
          ctx.strokeText(label, x, y);
        }
        ctx.fillStyle = colour;
        ctx.fillText(label, x, y);
        ctx.restore();
      });
    });
  }

  function render() {
    if (state.removed || !ctx) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const width = container.clientWidth || 1;
    const height = container.clientHeight || 1;
    if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width = width + 'px';
      canvas.style.height = height + 'px';
    }
    state.width = width;
    state.height = height;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = backgroundColour() || '#cfe1f2';
    ctx.fillRect(0, 0, width, height);

    state.layers.forEach((layer) => {
      if (!layerVisible(layer)) return;
      if (layer.type === 'background') return;
      const source = state.sources.get(layer.source);
      if (!source || !source.features.length) return;
      try {
        if (layer.type === 'fill') drawFill(layer, source);
        else if (layer.type === 'line') drawLine(layer, source);
        else if (layer.type === 'circle') drawCircle(layer, source);
        else if (layer.type === 'symbol') drawSymbol(layer, source);
      } catch (err) {
        console.warn('fallback map: layer failed', layer.id, err);
      }
    });

    if (!state.loaded) {
      state.loaded = true;
      emit('load', {});
      emit('idle', {});
    }
  }

  /* ------------------------------------------------------------ hit tests */
  function queryRenderedFeatures(point, opts = {}) {
    const target = point && point.point ? point.point : point;
    const x = target.x !== undefined ? target.x : target[0];
    const y = target.y !== undefined ? target.y : target[1];
    const only = opts.layers && opts.layers.length ? new Set(opts.layers) : null;
    const hits = [];
    for (let i = state.layers.length - 1; i >= 0; i -= 1) {
      const layer = state.layers[i];
      if (layer.type === 'background' || !layerVisible(layer)) continue;
      if (only && !only.has(layer.id)) continue;
      const source = state.sources.get(layer.source);
      if (!source) continue;
      const { px, py } = projectGeometry({});
      for (let f = 0; f < source.features.length; f += 1) {
        const entry = source.features[f];
        const props = entry.feature.properties || {};
        if (!matchFilter(layer.filter, props, state.zoom)) continue;
        let hit = false;
        if (layer.type === 'fill') {
          hit = polygonRings(entry.feature.geometry).some((poly) => {
            if (!poly.length) return false;
            const outer = poly[0].map((c) => [px(c[0]), py(c[1])]);
            if (!pointInRing(x, y, outer)) return false;
            return !poly.slice(1).some((hole) => pointInRing(x, y, hole.map((c) => [px(c[0]), py(c[1])])));
          });
        } else if (layer.type === 'line') {
          const width = Number(paintValue(layer, 'line-width', props, 1)) || 1;
          const slack = Math.max(4, width + 2);
          hit = linePaths(entry.feature.geometry).some((path) => {
            for (let k = 1; k < path.length; k += 1) {
              const a = path[k - 1];
              const b = path[k];
              if (distanceToSegment(x, y, px(a[0]), py(a[1]), px(b[0]), py(b[1])) <= slack) return true;
            }
            return false;
          });
        } else if (layer.type === 'circle' || layer.type === 'symbol') {
          const radius = layer.type === 'circle'
            ? Number(paintValue(layer, 'circle-radius', props, 4)) + 3
            : 12;
          hit = pointList(entry.feature.geometry).some((c) => Math.hypot(x - px(c[0]), y - py(c[1])) <= radius);
        }
        if (hit) hits.push({ ...entry.feature, layer: { id: layer.id, type: layer.type }, source: layer.source });
      }
    }
    return hits;
  }

  /* ---------------------------------------------------------- interaction */
  let pointerDown = null;

  function pointFromEvent(event) {
    const rect = canvas.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }

  function onPointerDown(event) {
    if (event.button !== undefined && event.button !== 0) return;
    canvas.setPointerCapture && canvas.setPointerCapture(event.pointerId);
    pointerDown = { point: pointFromEvent(event), center: [...state.center], moved: false };
    canvas.classList.add('is-dragging');
  }

  function onPointerMove(event) {
    const point = pointFromEvent(event);
    state.lastPoint = point;
    if (pointerDown) {
      const dx = point.x - pointerDown.point.x;
      const dy = point.y - pointerDown.point.y;
      if (Math.abs(dx) > 2 || Math.abs(dy) > 2) pointerDown.moved = true;
      const cam = cameraWorld();
      state.center = [
        worldXToLng(lngToWorldX(pointerDown.center[0], cam.size) - dx, cam.size),
        worldYToLat(latToWorldY(pointerDown.center[1], cam.size) - dy, cam.size),
      ];
      emitMove();
      return;
    }
    const features = queryRenderedFeatures(point);
    emit('mousemove', {
      point,
      lngLat: unproject(point),
      features,
      originalEvent: event,
    });
    if (features.length) canvas.classList.add('is-over-feature');
    else canvas.classList.remove('is-over-feature');
    if (!features.length) emit('mouseleave', { point, features: [], originalEvent: event });
  }

  function onPointerUp(event) {
    if (!pointerDown) return;
    const wasDrag = pointerDown.moved;
    pointerDown = null;
    canvas.classList.remove('is-dragging');
    const point = pointFromEvent(event);
    if (!wasDrag) {
      const features = queryRenderedFeatures(point);
      emit('click', {
        point,
        lngLat: unproject(point),
        features,
        originalEvent: event,
      });
    } else {
      emitMoveEnd();
    }
  }

  function onWheel(event) {
    event.preventDefault();
    const point = pointFromEvent(event);
    const before = unproject(point);
    const factor = Math.exp(-event.deltaY * 0.0015);
    state.zoom = clampZoom(state.zoom + Math.log2(factor));
    const after = unproject(point);
    /* keep the place under the cursor under the cursor */
    state.center = [
      state.center[0] + (before.lng - after.lng),
      state.center[1] + (before.lat - after.lat),
    ];
    emitMove();
    emitMoveEnd();
  }

  function onDoubleClick(event) {
    event.preventDefault();
    const point = pointFromEvent(event);
    const before = unproject(point);
    state.zoom = clampZoom(state.zoom + 1);
    const after = unproject(point);
    state.center = [
      state.center[0] + (before.lng - after.lng),
      state.center[1] + (before.lat - after.lat),
    ];
    emitMove();
    emitMoveEnd();
  }

  let touchState = null;
  function onTouchStart(event) {
    if (event.touches.length === 1) {
      pointerDown = { point: pointFromEvent(event.touches[0]), center: [...state.center], moved: false };
    } else if (event.touches.length === 2) {
      const [a, b] = event.touches;
      touchState = { distance: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), zoom: state.zoom };
    }
  }

  function onTouchMove(event) {
    if (event.touches.length === 2 && touchState) {
      event.preventDefault();
      const [a, b] = event.touches;
      const distance = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
      state.zoom = clampZoom(touchState.zoom + Math.log2(distance / (touchState.distance || distance)));
      emitMove();
    } else if (event.touches.length === 1 && pointerDown) {
      event.preventDefault();
      const point = pointFromEvent(event.touches[0]);
      const dx = point.x - pointerDown.point.x;
      const dy = point.y - pointerDown.point.y;
      if (Math.abs(dx) > 4 || Math.abs(dy) > 4) pointerDown.moved = true;
      const cam = cameraWorld();
      state.center = [
        worldXToLng(lngToWorldX(pointerDown.center[0], cam.size) - dx, cam.size),
        worldYToLat(latToWorldY(pointerDown.center[1], cam.size) - dy, cam.size),
      ];
      emitMove();
    }
  }

  function onTouchEnd(event) {
    if (touchState) {
      touchState = null;
      emitMoveEnd();
      return;
    }
    if (pointerDown && !pointerDown.moved) {
      const point = pointerDown.point;
      const features = queryRenderedFeatures(point);
      emit('click', { point, lngLat: unproject(point), features, originalEvent: event });
    }
    pointerDown = null;
    emitMoveEnd();
  }

  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointercancel', onPointerUp);
  canvas.addEventListener('wheel', onWheel, { passive: false });
  canvas.addEventListener('dblclick', onDoubleClick);
  canvas.addEventListener('touchstart', onTouchStart, { passive: true });
  canvas.addEventListener('touchmove', onTouchMove, { passive: false });
  canvas.addEventListener('touchend', onTouchEnd);

  /* ------------------------------------------------------------- the map */
  const map = {
    /* identity */
    _bmEngine: '2d',
    getCanvas: () => canvas,
    getContainer: () => container,
    getStyle: () => state.style,

    /* camera */
    getZoom: () => state.zoom,
    getCenter: () => ({ lng: state.center[0], lat: state.center[1] }),
    getBounds: () => {
      const b = viewBounds();
      return {
        getWest: () => b.west,
        getEast: () => b.east,
        getSouth: () => b.south,
        getNorth: () => b.north,
        toArray: () => [[b.west, b.south], [b.east, b.north]],
      };
    },
    project,
    unproject,
    jumpTo(opts = {}) {
      if (opts.center) {
        const c = Array.isArray(opts.center) ? opts.center : [opts.center.lng, opts.center.lat];
        if (Number.isFinite(c[0]) && Number.isFinite(c[1])) state.center = [c[0], c[1]];
      }
      if (Number.isFinite(opts.zoom)) state.zoom = clampZoom(opts.zoom);
      emitMove();
      emitMoveEnd();
      return map;
    },
    easeTo(opts = {}) {
      return map.jumpTo(opts);
    },
    flyTo(opts = {}) {
      return map.jumpTo(opts);
    },
    fitBounds(bounds, opts = {}) {
      const b = bounds && bounds.toArray ? bounds.toArray() : bounds;
      if (!b || b.length < 2) return map;
      const west = Math.min(b[0][0], b[1][0]);
      const east = Math.max(b[0][0], b[1][0]);
      const south = Math.min(b[0][1], b[1][1]);
      const north = Math.max(b[0][1], b[1][1]);
      const padding = typeof opts.padding === 'number'
        ? { top: opts.padding, bottom: opts.padding, left: opts.padding, right: opts.padding }
        : (opts.padding || { top: 0, bottom: 0, left: 0, right: 0 });
      const width = Math.max(40, state.width - (padding.left || 0) - (padding.right || 0));
      const height = Math.max(40, state.height - (padding.top || 0) - (padding.bottom || 0));
      const spanX = Math.max(1e-6, east - west);
      const spanY = Math.max(1e-6, north - south);
      const zoomX = Math.log2(width / (512 * (spanX / 360)));
      const zoomY = Math.log2(height / (512 * ((latToWorldY(north, 512) - latToWorldY(south, 512)) / 512)));
      state.zoom = clampZoom(Math.min(zoomX, zoomY));
      state.center = [(west + east) / 2, (south + north) / 2];
      emitMove();
      emitMoveEnd();
      return map;
    },
    zoomIn() {
      state.zoom = clampZoom(state.zoom + 0.6);
      emitMove();
      emitMoveEnd();
      return map;
    },
    zoomOut() {
      state.zoom = clampZoom(state.zoom - 0.6);
      emitMove();
      emitMoveEnd();
      return map;
    },
    setMaxZoom(z) {
      state.maxZoom = Number(z) || state.maxZoom;
      return map;
    },
    setMinZoom(z) {
      state.minZoom = Number(z) || state.minZoom;
      return map;
    },

    /* style, sources, layers */
    setStyle,
    addSource,
    getSource,
    removeSource,
    addLayer,
    getLayer,
    removeLayer,
    setLayoutProperty,
    setPaintProperty,
    setFilter,
    isStyleLoaded: () => true,
    loaded: () => state.loaded,
    triggerRepaint: () => {
      requestRender();
      return map;
    },
    resize() {
      requestRender();
      return map;
    },
    addControl: () => map,
    removeControl: () => map,
    queryRenderedFeatures,
    setMaxBounds: () => map,

    /* events */
    on,
    off,
    once,
    /* MapLibre's `stop` is used to end a flyTo; there is nothing in flight */
    stop: () => map,

    remove() {
      state.removed = true;
      if (state.frame) cancelAnimationFrame(state.frame);
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointercancel', onPointerUp);
      canvas.removeEventListener('wheel', onWheel);
      canvas.removeEventListener('dblclick', onDoubleClick);
      canvas.removeEventListener('touchstart', onTouchStart);
      canvas.removeEventListener('touchmove', onTouchMove);
      canvas.removeEventListener('touchend', onTouchEnd);
      canvas.remove();
      badge.remove();
      state.listeners.clear();
    },
  };

  /* first paint happens on the next frame, once the container has a size */
  requestAnimationFrame(() => {
    render();
    emit('style.load', {});
  });

  /* anything the atlas calls that this renderer has not implemented becomes a
     quiet no-op instead of a TypeError halfway through a click handler */
  return new Proxy(map, {
    get(target, prop, receiver) {
      if (prop in target) return Reflect.get(target, prop, receiver);
      if (typeof prop !== 'string') return undefined;
      return function fallbackMethod() {
        return target;
      };
    },
    has(target, prop) {
      return prop in target;
    },
  });
}

export default createFallbackMap;

/* export.js — PHASE-6: printable outline maps, an answer-writing-ready PNG and
   a shareable result card. Everything is drawn in the browser on a canvas;
   nothing is uploaded and no library is added.

   The atlas already had a bare "Save PNG" (app.js). This module keeps that
   path working and bakes in what a map answer actually needs: a title, a
   north arrow, a scale bar, a legend and the attribution line. */

import { app, setStatus } from './state.js';
import { PALETTE } from './config.js';

const ATTRIB =
  'Boundaries from open data — not an authoritative depiction. Basemap © OpenStreetMap contributors, OpenFreeMap.';

const LAYER_LABELS = {
  states: ['State & UT boundary', 'line'],
  districts: ['District boundary', 'districtLine'],
  capitals: ['Capital', 'selected'],
  rivers: ['River', 'river'],
  highways: ['National highway', 'highway'],
  ranges: ['Range / plateau', 'range'],
  glaciers: ['Glacier', 'glacier'],
  parks: ['Park / sanctuary', 'park'],
  ramsar: ['Ramsar wetland', 'ramsar'],
  tropic: ['Tropic of Cancer', 'special'],
  ist: ['IST meridian', 'special'],
  graticule: ['Graticule', 'grid'],
};

const pal = () => PALETTE[app.theme] || PALETTE.light;

/* layers hidden for a blank outline: fills, labels and every overlay, so only
   the boundary lines are left to draw on */
const BLANK_HIDE = [
  'states-fill', 'districts-fill', 'districts-line', 'districts-label',
  'states-label', 'rivers-line', 'rivers-hit', 'rivers-label', 'rivers-label-pt',
  'ranges-fill', 'ranges-line', 'ranges-label', 'glaciers-fill', 'glaciers-line',
  'parks-fill', 'parks-line', 'ramsar-fill', 'ramsar-line', 'capitals-dot',
  'capitals-label', 'highways-line', 'highways-hit', 'grid-tropic', 'grid-ist',
  'grid-graticule', 'progress-heat', 'news-pins-dot', 'news-pins-label',
];

/* ------------------------------------------------------------------ helpers */
function hexToRgba(hex, alpha) {
  const h = String(hex || '#000').replace('#', '');
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  const n = parseInt(full.slice(0, 6) || '000000', 16);
  return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + alpha + ')';
}

function drawNorthArrow(ctx, x, y, size, colour) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = colour;
  ctx.beginPath();
  ctx.moveTo(0, -size);
  ctx.lineTo(size * 0.38, size * 0.55);
  ctx.lineTo(0, size * 0.22);
  ctx.lineTo(-size * 0.38, size * 0.55);
  ctx.closePath();
  ctx.fill();
  ctx.font = '700 ' + Math.round(size * 0.62) + 'px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('N', 0, -size * 1.18);
  ctx.restore();
}

/* A round bar whose length is a round number of kilometres, computed the same
   way the on-screen scale bar does. */
function scaleBarInfo() {
  const map = app.map;
  if (!map) return null;
  const z = map.getZoom();
  const lat = map.getCenter().lat;
  const mPerPx = (156543.03392 * Math.cos((lat * Math.PI) / 180)) / Math.pow(2, z);
  const target = mPerPx * 130;
  const pow = Math.pow(10, Math.floor(Math.log10(target)));
  const n = target / pow;
  const nice = (n >= 5 ? 5 : n >= 2 ? 2 : 1) * pow;
  const px = nice / mPerPx;
  return { km: nice / 1000, px };
}

function drawScaleBar(ctx, x, y, colour, bg) {
  const info = scaleBarInfo();
  if (!info) return;
  const w = Math.round(info.px);
  const label = info.km >= 1 ? Math.round(info.km) + ' km' : Math.round(info.km * 1000) + ' m';
  ctx.save();
  ctx.fillStyle = hexToRgba(bg, 0.72);
  ctx.fillRect(x - 8, y - 22, w + 62, 40);
  ctx.strokeStyle = colour;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + w, y);
  ctx.moveTo(x, y - 5);
  ctx.lineTo(x, y + 5);
  ctx.moveTo(x + w, y - 5);
  ctx.lineTo(x + w, y + 5);
  ctx.stroke();
  ctx.fillStyle = colour;
  ctx.font = '600 15px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(label, x + w + 10, y + 5);
  ctx.restore();
}

function activeLegend() {
  const P = pal();
  const rows = [];
  Object.entries(LAYER_LABELS).forEach(([key, [label, colourKey]]) => {
    if (!app.layers[key]) return;
    rows.push({ label, colour: P[colourKey] || P.line });
  });
  if (app.shade && app.shade !== 'none') {
    rows.push({
      label: 'Shading: ' + (app.shade === 'districts' ? 'districts per state' : 'mapped area'),
      ramp: P.ramp,
    });
  }
  return rows;
}

function drawLegend(ctx, x, y, rows, colour, bg) {
  if (!rows.length) return;
  const w = 250;
  const rowH = 19;
  const h = 14 + rows.length * rowH;
  ctx.save();
  ctx.fillStyle = hexToRgba(bg, 0.78);
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = hexToRgba(colour, 0.25);
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
  ctx.font = '500 12px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
  ctx.textAlign = 'left';
  rows.forEach((r, i) => {
    const ry = y + 14 + i * rowH;
    if (r.ramp) {
      const seg = (w - 40) / r.ramp.length;
      r.ramp.forEach((c, k) => {
        ctx.fillStyle = c;
        ctx.fillRect(x + 12 + k * seg, ry, seg - 1, 8);
      });
      ctx.fillStyle = colour;
      ctx.fillText(r.label, x + 12, ry + 20);
    } else {
      ctx.fillStyle = r.colour;
      ctx.fillRect(x + 12, ry, 16, 3);
      ctx.fillStyle = colour;
      ctx.fillText(r.label, x + 36, ry + 5);
    }
  });
  ctx.restore();
}

/* --------------------------------------------------------------- PNG export */
/* Compose the map canvas plus the cartographic furniture and download it. */
export function png(opts = {}) {
  const map = app.map;
  if (!map) return;
  const mc = map.getCanvas();
  const banner = Math.round(mc.height * 0.10);
  const foot = Math.round(mc.height * 0.075);
  const out = document.createElement('canvas');
  out.width = mc.width;
  out.height = mc.height + banner + foot;
  const ctx = out.getContext('2d');
  const P = pal();
  const ink = app.theme === 'dark' ? '#e5eaf2' : '#16202e';
  const bg = app.theme === 'dark' ? '#0f1723' : app.theme === 'atlas' ? '#fdf8ee' : '#ffffff';

  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, out.width, out.height);
  ctx.drawImage(mc, 0, banner);

  /* the notes overlay, when the user is drawing on the map */
  if (app.hooks.notesCanvas) {
    const nc = app.hooks.notesCanvas();
    if (nc) ctx.drawImage(nc, 0, banner, mc.width, mc.height);
  }

  const pad = Math.round(out.width * 0.022);
  const title = opts.title || 'Bharat Map';
  ctx.fillStyle = ink;
  ctx.font = '700 ' + Math.round(banner * 0.34) + 'px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(title, pad, Math.round(banner * 0.48));
  ctx.font = Math.round(banner * 0.19) + 'px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
  ctx.fillStyle = hexToRgba(ink, 0.65);
  ctx.fillText(
    (opts.subtitle || 'Educational atlas of India') + ' · ' + new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }),
    pad,
    Math.round(banner * 0.78)
  );

  drawNorthArrow(ctx, out.width - pad - 26, banner + 54, 26, ink);
  drawScaleBar(ctx, pad + 6, out.height - foot - 18, ink, bg);
  drawLegend(ctx, out.width - pad - 250, banner + 96, activeLegend(), ink, bg);

  ctx.textAlign = 'left';
  ctx.font = Math.round(foot * 0.3) + 'px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
  ctx.fillStyle = hexToRgba(ink, 0.55);
  ctx.fillText(ATTRIB, pad, out.height - pad);

  const a = document.createElement('a');
  a.download = 'bharat-map-' + (opts.slug || 'view') + '.png';
  a.href = out.toDataURL('image/png');
  a.click();
  setStatus('PNG saved with title, scale, north arrow and attribution.');
  setTimeout(() => setStatus(''), 2800);
}

/* ------------------------------------------------------------ print sheets */
function nextPaint(map) {
  return new Promise((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      resolve();
    };
    map.once('render', finish);
    map.triggerRepaint();
    setTimeout(finish, 450);
  });
}

function setBlank(on) {
  const map = app.map;
  if (!map) return;
  BLANK_HIDE.forEach((id) => {
    if (!map.getLayer(id)) return;
    map.setLayoutProperty(id, 'visibility', on ? 'none' : 'visible');
  });
}

async function capture(opts) {
  const map = app.map;
  if (!map) return null;
  const before = { blank: !!opts.blank, camera: null };
  if (opts.bounds) {
    const c = map.getCenter();
    const z = map.getZoom();
    before.camera = { center: [c.lng, c.lat], zoom: z };
    map.fitBounds(opts.bounds, { padding: 40, duration: 0 });
    await nextPaint(map);
  }
  if (opts.blank) {
    setBlank(true);
    await nextPaint(map);
  }
  const url = map.getCanvas().toDataURL('image/png');
  if (opts.blank) {
    setBlank(false);
    if (app.hooks.applyVisibility) app.hooks.applyVisibility();
  }
  if (before.camera) map.jumpTo(before.camera);
  return url;
}

function fillSheet(opts, imgUrl) {
  const sheet = document.getElementById('print-sheet');
  if (!sheet) return;
  document.getElementById('sheet-title').textContent = opts.title;
  document.getElementById('sheet-sub').textContent = opts.subtitle;
  document.getElementById('sheet-img').src = imgUrl;
  const legend = document.getElementById('sheet-legend');
  legend.innerHTML = '';
  if (opts.blank) {
    const p = document.createElement('p');
    p.textContent = 'Blank outline — draw the answer yourself.';
    legend.appendChild(p);
  } else {
    activeLegend().forEach((r) => {
      const row = document.createElement('span');
      row.className = 'sheet-key';
      const sw = document.createElement('i');
      if (r.ramp) sw.style.background = 'linear-gradient(90deg,' + r.ramp.join(',') + ')';
      else sw.style.background = r.colour;
      row.appendChild(sw);
      row.appendChild(document.createTextNode(r.label));
      legend.appendChild(row);
    });
  }
  document.getElementById('sheet-attrib').textContent = ATTRIB + ' ' + (opts.note || '');
}

/* Print the current view, or a blank outline of India / the world / one state. */
export async function printSheet(kind = 'view') {
  if (!app.map) return;
  let opts = { title: 'Bharat Map', subtitle: 'India', note: '' };
  if (kind === 'india-blank') {
    opts = {
      title: 'India — blank outline',
      subtitle: 'Blank map for practice · states and UTs only',
      blank: true,
      bounds: [[67.0, 6.5], [97.5, 37.6]],
      note: 'No labels, no fills: draw the answer from memory.',
    };
  } else if (kind === 'world-blank') {
    opts = {
      title: 'World — blank outline',
      subtitle: 'Blank map for practice · countries only',
      blank: true,
      bounds: [[-168, -56], [178, 79]],
      note: 'Switch to World first if the country fills are needed.',
    };
  } else if (kind === 'state-blank') {
    const entry = app.districtState && app.index.find((e) => e.name === app.districtState);
    if (!entry) {
      setStatus('Pick a state first — its districts make the blank outline.');
      setTimeout(() => setStatus(''), 3000);
      return;
    }
    opts = {
      title: entry.name + ' — blank outline',
      subtitle: 'Districts only, no labels',
      blank: true,
      bounds: entry.bbox,
      note: '',
    };
  } else if (kind === 'world') {
    opts = {
      title: 'World atlas',
      subtitle: 'Countries, blocs and reference lines',
      bounds: [[-168, -56], [178, 79]],
    };
  } else {
    const state = app.districtState;
    opts = {
      title: state ? state + ' — district map' : 'India',
      subtitle: state ? 'Districts and study notes' : 'States, cities and the layers you turned on',
      bounds: state ? app.index.find((e) => e.name === state)?.bbox : [[67.0, 6.5], [97.5, 37.6]],
    };
  }

  const url = await capture(opts);
  if (!url) return;
  fillSheet(opts, url);
  document.body.classList.add('is-printing');
  const done = () => {
    document.body.classList.remove('is-printing');
    window.removeEventListener('afterprint', done);
  };
  window.addEventListener('afterprint', done);
  setTimeout(() => window.print(), 120);
  setTimeout(done, 4000);
}

/* ------------------------------------------------------------ result cards */
/* A square-ish card for a challenge post: the score, the mode and the link. */
export function resultCard(round, summary) {
  const W = 1080;
  const H = 1350;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d');
  const P = pal();
  const dark = app.theme === 'dark';
  const bg = dark ? '#0b1220' : app.theme === 'atlas' ? '#fdf8ee' : '#ffffff';
  const ink = dark ? '#e5eaf2' : '#16202e';

  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = P.selected;
  ctx.fillRect(0, 0, W, 18);

  ctx.fillStyle = hexToRgba(ink, 0.55);
  ctx.font = '600 30px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('BHARAT MAP · PRACTICE', 72, 130);

  const acc = summary ? summary.accuracy : 0;
  ctx.fillStyle = ink;
  ctx.font = '700 230px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
  ctx.fillText(acc + '%', 64, 400);
  ctx.font = '500 42px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
  ctx.fillStyle = hexToRgba(ink, 0.7);
  ctx.fillText('accuracy', 76, 452);

  const lines = [
    [(summary ? summary.correct : 0) + ' of ' + (summary ? summary.total : 0) + ' correct', 'right'],
    ['Best streak ' + (summary ? summary.best : 0), 'streak'],
    ['Mode: ' + (round && round.mode ? round.mode : 'practice'), 'mode'],
    [new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }), 'date'],
  ];
  ctx.font = '500 40px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
  lines.forEach(([text], i) => {
    ctx.fillStyle = hexToRgba(ink, 0.82);
    ctx.fillText(text, 76, 590 + i * 74);
  });

  /* a row of ticks, one per answer: a quick shape of the round */
  const answers = (round && round.answers) || [];
  const cols = Math.min(10, Math.max(1, answers.length));
  const cell = 72;
  answers.slice(0, 30).forEach((a, i) => {
    const x = 76 + (i % cols) * (cell + 8);
    const y = 920 + Math.floor(i / cols) * (cell + 8);
    ctx.fillStyle = a.correct ? '#059669' : '#dc2626';
    ctx.fillRect(x, y, cell, cell);
  });

  ctx.fillStyle = hexToRgba(ink, 0.5);
  ctx.font = '400 26px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
  ctx.fillText('Can you beat this? Open Bharat Map → Practice.', 72, H - 130);
  ctx.fillText('bharat-map · educational atlas · boundaries are not authoritative', 72, H - 88);

  const a = document.createElement('a');
  a.download = 'bharat-map-result.png';
  a.href = c.toDataURL('image/png');
  a.click();
  setStatus('Result card saved — post it or send it to a study group.');
  setTimeout(() => setStatus(''), 2800);
}

app.hooks.exportPng = () => png();
app.hooks.exportPrint = (kind) => printSheet(kind);
app.hooks.exportCard = (round, summary) => resultCard(round, summary);

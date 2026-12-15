/* config.js — constants: data paths, basemap styles, theme palettes. */

export const DATA = './data';

/* OpenFreeMap: free, no API key, no request limit. */
export const STYLES = {
  light: 'https://tiles.openfreemap.org/styles/positron',
  atlas: 'https://tiles.openfreemap.org/styles/liberty',
  dark: 'https://tiles.openfreemap.org/styles/dark',
};

export const INDIA_BOUNDS = [[67.0, 6.5], [97.5, 37.6]];
export const INDIA_CENTER = [82.0, 22.6];

/* ---------------------------------------------------------- group hues
   One hue per layer group, used three times over: the checkbox swatch in the
   drawer, the legend key, and the paint on the map. A reader who learns that
   blue is water keeps that meaning everywhere, and a group's hue never
   collides with the hue of the choropleth ramp.
     water      rivers, lakes, wetlands, Ramsar sites
     parks      national parks, sanctuaries, biosphere reserves
     relief     ranges, plateaus, peaks
     ice        glaciers and icefields
     transport  highways, railways, airports
     political  boundaries, names, capitals
     mining     coalfields, mineral and hydrocarbon blocks
     grid       graticule, Tropic of Cancer, IST meridian            */
export const GROUP_HUES = {
  light: {
    water: '#1d6fb8',
    parks: '#2f7d32',
    relief: '#8a5a2b',
    ice: '#6fb6dd',
    transport: '#5b6675',
    political: '#0f766e',
    mining: '#8a4b1f',
    grid: '#94a3b8',
  },
  atlas: {
    water: '#1e5aa8',
    parks: '#3f7a3a',
    relief: '#8a6a2a',
    ice: '#4d8fbf',
    transport: '#6b6152',
    political: '#9a5b18',
    mining: '#7a4712',
    grid: '#a08a6a',
  },
  dark: {
    water: '#60a5fa',
    parks: '#34d399',
    relief: '#d6b06a',
    ice: '#7dd3fc',
    transport: '#fbbf24',
    political: '#2dd4bf',
    mining: '#fbbf24',
    grid: '#475569',
  },
};

/* ------------------------------------------------------- data shading ramps
   Perceptual, not decorative. Viridis for "Districts per state" and the
   ColorBrewer YlGnBu sequential for "Mapped area": both keep a monotonic
   lightness order, so a reader with deuteranopia or protanopia still reads
   dark = more. Both are the 7-class ColorBrewer / viridis tables. */
export const RAMPS = {
  viridis: ['#440154', '#443983', '#31688e', '#21918c', '#35b779', '#90d743', '#fde725'],
  ylgnbu: ['#ffffd9', '#edf8b1', '#c7e9b4', '#7fcdbb', '#41b6c4', '#1d91c0', '#225ea8'],
};

/* Per-theme paint colours for the boundary layers. Every layer colour comes
   from GROUP_HUES, so the swatch and the map can never drift apart. */
export const PALETTE = {
  light: {
    fill: '#7dd3fc',
    hover: GROUP_HUES.light.political,
    selected: '#0b5d56',
    line: '#0f172a',
    label: '#0f172a',
    halo: '#ffffff',
    districtLine: GROUP_HUES.light.political,
    districtFill: GROUP_HUES.light.political,
    districtLabel: '#134e4a',
    accent: GROUP_HUES.light.political,
    grid: GROUP_HUES.light.grid,
    special: '#b45309',
    river: GROUP_HUES.light.water,
    riverLabel: '#17457f',
    highway: GROUP_HUES.light.transport,
    range: GROUP_HUES.light.relief,
    rangeFill: '#d8b483',
    glacier: GROUP_HUES.light.ice,
    park: GROUP_HUES.light.parks,
    parkFill: '#7fc47f',
    ramsar: GROUP_HUES.light.water,
    reliefShadow: '#3f2d1a',
    reliefHighlight: '#fff7e6',
    ramp: RAMPS.viridis,
    rampArea: RAMPS.ylgnbu,
    nodata: '#e2e8f0',
  },
  atlas: {
    fill: '#c8a97a',
    hover: '#b07b3a',
    selected: '#8a5a1c',
    line: '#4a3722',
    label: '#3a2c1c',
    halo: '#fdf8ee',
    districtLine: '#8a5a1c',
    districtFill: '#a9793c',
    districtLabel: '#5a3d18',
    accent: GROUP_HUES.atlas.political,
    grid: GROUP_HUES.atlas.grid,
    special: '#7a4712',
    river: GROUP_HUES.atlas.water,
    riverLabel: '#17457f',
    highway: GROUP_HUES.atlas.transport,
    range: GROUP_HUES.atlas.relief,
    rangeFill: '#c9a86a',
    glacier: GROUP_HUES.atlas.ice,
    park: GROUP_HUES.atlas.parks,
    parkFill: '#7fa86a',
    ramsar: GROUP_HUES.atlas.water,
    reliefShadow: '#4a3722',
    reliefHighlight: '#fdf8ee',
    ramp: RAMPS.viridis,
    rampArea: RAMPS.ylgnbu,
    nodata: '#e8ddc9',
  },
  /* the dark theme keeps the palette it shipped with */
  dark: {
    fill: '#38bdf8',
    hover: '#2dd4bf',
    selected: '#14b8a6',
    line: '#cbd5e1',
    label: '#e2e8f0',
    halo: '#0b1220',
    districtLine: '#2dd4bf',
    districtFill: '#2dd4bf',
    districtLabel: '#99f6e4',
    accent: '#2dd4bf',
    grid: '#475569',
    special: '#fbbf24',
    river: '#60a5fa',
    riverLabel: '#93c5fd',
    highway: '#fbbf24',
    range: '#d6b06a',
    rangeFill: '#8a6a2a',
    glacier: '#7dd3fc',
    park: '#34d399',
    parkFill: '#065f46',
    ramsar: '#22d3ee',
    reliefShadow: '#000000',
    reliefHighlight: '#cbd5e1',
    ramp: ['#0b1a2b', '#12507a', '#1f8fbf', '#7dd3fc'],
    rampArea: ['#0b1a2b', '#12507a', '#1f8fbf', '#7dd3fc'],
    nodata: '#1e293b',
  },
};

export const LABEL_FONT = ['Noto Sans Regular'];
export const LABEL_FONT_BOLD = ['Noto Sans Bold'];

/* ---------------------------------------------------------------- build info
   One place for the stamp the page shows and for the freshness dots. Bump
   BUILD.date on every real change: the "New" dot on a mode tab compares this
   date with the date this reader last opened that mode. */
export const BUILD = {
  version: 14,
  date: '2026-12-15',
  label: 'Updated 15 Dec 2026',
  stats: '787 districts · 36 layer switches · 7 world physical · 337 questions',
};

/* Where "Report a mistake" goes. Change this one line to move the feedback
   channel; nothing else in the codebase hardcodes it. */
export const FEEDBACK_EMAIL = 'patrochinmaya65@gmail.com';

/* Modes that carry freshness dots, in header order. */
export const MODES = ['explore', 'mapsplus', 'economy', 'history', 'practice', 'world'];

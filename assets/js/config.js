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

/* Per-theme paint colours for the boundary layers. */
export const PALETTE = {
  light: {
    fill: '#7dd3fc',
    hover: '#14b8a6',
    selected: '#0f766e',
    line: '#0f172a',
    label: '#0f172a',
    halo: '#ffffff',
    districtLine: '#0f766e',
    districtFill: '#0f766e',
    districtLabel: '#134e4a',
    accent: '#0f766e',
    grid: '#94a3b8',
    special: '#b45309',
    river: '#2563eb',
    riverLabel: '#1d4ed8',
    ramp: ['#f0f9ff', '#a5d8f3', '#3b82c4', '#0b3d6b'],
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
    accent: '#9a5b18',
    grid: '#a08a6a',
    special: '#7a4712',
    river: '#1e5aa8',
    riverLabel: '#17457f',
    ramp: ['#fbf3e2', '#e8c894', '#c98f45', '#7a4712'],
    nodata: '#e8ddc9',
  },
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
    ramp: ['#0b1a2b', '#12507a', '#1f8fbf', '#7dd3fc'],
    nodata: '#1e293b',
  },
};

export const LABEL_FONT = ['Noto Sans Regular'];
export const LABEL_FONT_BOLD = ['Noto Sans Bold'];

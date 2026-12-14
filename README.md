# Bharat Map — India educational atlas

A static, zero-backend interactive map of India: 28 states and 8 union territories,
district drill-down on click, study notes for exam revision, search, data shading,
distance measurement and a notes overlay. Built as a single page with MapLibre GL JS
and served free from GitHub Pages.

Live site: https://chinmayapatro456.github.io/map/

Modelled on the feature set of [BharatMap Pro](https://bharatmap.ai.studio/explore).
This is an independent personal study project, not affiliated with that site.

## What works today

| Feature | Where it lives |
|---|---|
| Full-screen map, pan/zoom, scale bar, zoom readout | `index.html`, `assets/js/app.js` |
| 36 state/UT polygons, hover highlight, one label per state | `data/india-states.geojson`, `assets/js/layers.js` |
| Click a state → zoom, breadcrumb, districts, study panel | `assets/js/study-panel.js` |
| 724 districts in 36 per-state files, loaded only when clicked | `data/districts/*.geojson` |
| Study panel: capital, districts, mapped area, physiographic zone, drainage, forest, exam notes, heritage sites | `data/notes/states-notes.json` |
| Instant search over 36 states and 724 districts, with filter chips and match counts | `assets/js/search.js` |
| Data shading: districts per state, mapped area (choropleth + legend) | `data/meta/indicators.json` |
| Capitals layer (42 points, including second/winter capitals) | `data/meta/capitals.json` |
| Rivers layer: 40 rivers as one merged line per name, labels at two zoom bands, hover shows length inside India | `data/themes/rivers.geojson` |
| Tropic of Cancer 23.5°N, IST meridian 82.5°E, lat/lon graticule | generated in `assets/js/layers.js` |
| Three themes (Light / Atlas / Dark), label sizes A / A+ / A++ | `assets/css/style.css`, `assets/js/app.js` |
| Measure distance (great-circle, multi-point) and freehand notes (pen, highlighter, eraser, undo, save PNG) | `assets/js/tools.js` |
| Shareable view (`hash` in the URL) and `?s=<state-slug>` deep links | `assets/js/app.js` |

The mountains and parks groups are in the drawer but marked **soon**: the UI is ready,
the data files are not in the repo yet. Adding one is one GeoJSON file and one
`addLayer` call — see *Adding a thematic layer* below.

## Repository layout

```
map/
├── index.html                    the page: header, map, drawers, tools
├── 404.html                      friendly not-found page
├── .nojekyll                     stops Jekyll eating _index.json
├── assets/
│   ├── css/style.css             layout, panels, three themes, responsive rules
│   └── js/
│       ├── config.js             data path, basemap styles, theme palettes
│       ├── state.js              shared app object + helpers (no map imports)
│       ├── layers.js             sources, layers, shading, legend, grid overlays
│       ├── study-panel.js        the right-hand drawer
│       ├── search.js             search index, chips, jump-to
│       ├── tools.js              measure + notes canvas
│       └── app.js                boot, theme, breadcrumbs, wiring
├── data/
│   ├── india-states.geojson      36 dissolved state/UT polygons (107 KB)
│   ├── districts/
│   │   ├── _index.json           name → slug → file → districts → bbox
│   │   └── <slug>.geojson        36 files, 508 KB in total
│   ├── notes/states-notes.json   study notes keyed by Census st_code
│   ├── meta/
│   │   ├── indicators.json       districts + mapped area, computed from geometry
│   │   ├── capitals.json         42 capital points
│   │   └── search-index.json     760 search rows
│   ├── themes/
│   │   └── rivers.geojson        40 rivers, clipped to India (97 KB)
│   └── raw/india-districts.geojson   the one download everything derives from
└── scripts/
    ├── build-data.py             the boundary + notes data layer, in one command
    └── build-rivers.py           Natural Earth rivers → clipped, merged, simplified
```

The split is deliberate: geometry lives in `data/`, facts live in `data/notes/` and
`data/meta/`, joined by the Census `st_code`. Editing a study note never touches a
multi-megabyte coordinate file.

## Rebuilding the data layer

One national district file goes in, everything else comes out:

```bash
curl -L -o data/raw/india-districts.geojson \
  https://cdn.jsdelivr.net/gh/udit-001/india-maps-data@2884453/geojson/india.geojson

pip install shapely
python3 scripts/build-data.py data/raw/india-districts.geojson
```

The script:

1. groups the 760 district features by `st_nm` and writes one minified file per state;
2. merges districts that arrive as several polygons (and drops nameless features),
   so the district count in the panel matches the polygons on the map;
3. dissolves each state's districts into a single outline — the state border is
   literally the union of its districts, so a click can never reveal a district
   outside the border;
4. rounds coordinates to 5 decimals (~1 m) to cut file size;
5. writes `_index.json`, `search-index.json` and `indicators.json`, computing each
   state's area with the spherical-excess formula (this is why the panel's
   "mapped area" differs slightly from Census figures).

A new district in 2027 means: replace `data/raw/india-districts.geojson`, re-run the
script, commit. No code change.

## Rebuilding the rivers layer

```bash
curl -sL -o /tmp/ne-rivers.json \
  https://cdn.jsdelivr.net/gh/martynafford/natural-earth-geojson/10m/physical/ne_10m_rivers_lake_centerlines.json
python3 scripts/build-rivers.py /tmp/ne-rivers.json
```

The script clips the global 12 MB file to the India outline in
`data/india-states.geojson` (so the rivers always agree with the boundary layer),
simplifies to about 400 m, drops fragments under 25 km, and merges the segments of
one river into a single `MultiLineString` — without that merge Natural Earth's split
segments put the word "Ganga" on the map three times. It also records `length_km`,
the drawn length inside India, which is what the hover tooltip reports.

## Run it locally

Browsers block `fetch()` on `file://`, so serve over HTTP:

```bash
python3 -m http.server 8000
# open http://localhost:8000
```

To reproduce the `/map/` subfolder that Pages uses:

```bash
mkdir -p /tmp/preview && cp -r . /tmp/preview/map
cd /tmp/preview && python3 -m http.server 8000   # http://localhost:8000/map/
```

## Deploying

Repository → **Settings → Pages → Source: Deploy from a branch → `main` / (root)**.
Every push to `main` redeploys in about a minute. Two things break first deploys and
both are already handled here:

- **Paths** — a project site is served from `/map/`, so every path in this repo is
  relative (`./assets/…`, `./data/…`), never absolute.
- **Jekyll** — an empty `.nojekyll` at the root stops GitHub from ignoring files whose
  names start with `_`, which includes `data/districts/_index.json`.

## Adding a thematic layer

1. Put a simplified GeoJSON (WGS 84, under ~2 MB) in `data/themes/`.
2. Add it to `layers.js` next to `ensureGrid()`:

```js
const geo = await getJSON(DATA + '/themes/rivers.geojson');
map.addSource('rivers', { type: 'geojson', data: geo });
map.addLayer({ id: 'rivers-line', type: 'line', source: 'rivers',
  paint: { 'line-color': '#2563eb', 'line-width': ['interpolate', ['linear'], ['zoom'], 4, 0.8, 8, 2.2] } });
```

3. Un-disable its checkbox in `index.html` and add the key to `app.layers`.

Line geometries (rivers, railways) get a `line` layer; points (parks, heritage sites)
get `circle`; polygons get `fill` + `line`. Each new theme needs its own legend row and
its own source note — a soil map without its classification is decoration.

## Data sources and attribution

- **Boundaries** — India district boundaries from
  [udit-001/india-maps-data](https://github.com/udit-001/india-maps-data), curated from
  public sources (largely DataMeet / Survey of India outlines, CC BY 4.0). The repository
  carries no licence file, so treat the boundaries as *derived from public sources* and
  verify before republishing. If you want an unambiguous licence, rebuild from
  [DataMeet maps](https://github.com/datameet/maps) (CC BY 4.0) with the same script.
- **Basemap** — [OpenFreeMap](https://openfreemap.org), styles from OpenMapTiles, data
  © OpenStreetMap contributors. No API key, no request limit.
- **Border depiction** — corrected in the browser by
  [bharatmap](https://bharatmap.vkrishna04.me/) (Apache-2.0, border data ODbL 1.0), which
  redraws India's boundary in the basemap's own line style. Without it an OSM-derived
  basemap draws the LoC, the LAC and the China side of Arunachal Pradesh differently from
  the Survey of India depiction.
- **Rivers** — Natural Earth 1:10m rivers and lake centrelines, public domain (CC0),
  clipped to India and simplified by `scripts/build-rivers.py`. Major rivers only: at
  this scale the layer is for location and drainage pattern, not for tributary detail.
- **Study notes** — NCERT *India Physical Environment*, MoEFCC / Wildlife Institute of
  India protected-area lists, UNESCO World Heritage List, Government of India state
  profiles. Figures are qualitative on purpose; add your own sourced numbers to
  `data/notes/states-notes.json`.

## Disclaimer

This is an independent personal educational project. It collects no user data and has no
backend. The boundary data is **not an authoritative depiction of India's international
boundary** — the Survey of India publishes that. Figures and notes are for study practice
and should be checked against the primary source before you rely on them in an exam.

Code: MIT (see `LICENSE`). Boundary data is not covered by that licence; each source
carries its own terms.

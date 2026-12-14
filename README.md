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
| National Highways layer: 8,105 MoRTH segments, hover shows name, state and length | `data/themes/highways.geojson` |
| Ranges & plateaus (17 named), glaciers and icefields (131), hover for names | `data/themes/ranges.geojson`, `glaciers.geojson` |
| National parks & sanctuaries (615 MoEFCC polygons), hover for area and year notified | `data/themes/parks.geojson` |
| Ramsar wetlands (99 sites), hover for district and state | `data/themes/ramsar.geojson` |
| **Geographical** relief toggle: hillshade + 3D terrain from AWS Terrain Tiles, with an elevation key and rivers | `assets/js/layers.js` |
| On-map controls: zoom in/out, pan lock, reset to India, and a live scale + context bar (`1.0× · 250 km · National overview`) | `assets/js/app.js` |
| Layer drawer on the right with a `Filter layers…` box, per-group counts and five presets | `index.html`, `assets/js/app.js` |
| Options menu (theme, label size, user guide, copy link) and a boot-failure banner with Retry | `index.html`, `assets/js/app.js` |
| Tropic of Cancer 23.5°N, IST meridian 82.5°E, lat/lon graticule | generated in `assets/js/layers.js` |
| Three themes (Light / Atlas / Dark), label sizes A / A+ / A++ | `assets/css/style.css`, `assets/js/app.js` |
| Measure distance (great-circle, multi-point) and freehand notes (pen, highlighter, eraser, undo, save PNG) | `assets/js/tools.js` |
| **World atlas**: 242 countries, choropleths (population, GDP, GDP per person, income group, continent), 12 geopolitical blocs, the five latitude/longitude reference lines, per-country dossiers and a searchable country list | `assets/js/world.js`, `data/world/` |
| Shareable views: `#/explore?layers=…&s=kerala&z=5.4` and `#/world?metric=pop&bloc=brics`, plus a **share** button and *Copy link to this view* | `assets/js/router.js`, `assets/js/app.js` |
| Default **Atlas** theme with DM Sans, frosted glass panels and semantic accent colours (relief, tools, warnings) | `assets/css/style.css` |
| User guide: three tabs (controls, study workflow, world & sharing) with *don't show on startup* | `index.html`, `assets/js/app.js` |
| **Practice** (Phase 1): map-click, identify, name-it, timed 60s, Daily 10 and blank-outline recall across nine levels, with Leitner spaced repetition, streaks and a review sorted weakest-first | `assets/js/quiz.js`, `assets/js/quiz-ui.js`, `data/meta/questions.seed.json` |
| **Study tools** (Phase 6): progress heatmap and weakest list, bookmarks, per-state notes, flashcards, a 7/30-day revision plan, printable blank outlines, a PNG with title/scale/key, result cards and *In the News* pins | `assets/js/study.js`, `assets/js/news.js`, `assets/js/export.js`, `data/news/pins.json` |

Every checkbox in the drawer now loads a real file. Three overlays are still on the
roadmap, listed under *Not built yet* in the drawer rather than as dead checkboxes:
dams & canals, mountain passes, and UNESCO World Heritage sites. Each needs a source
this project can verify; adding one is one GeoJSON file and one `addLayer` call — see
*Adding a thematic layer* below.

## Repository layout

```
map/
├── index.html                    the page: header, map, drawers, tools
├── 404.html                      friendly not-found page
├── .nojekyll                     stops Jekyll eating _index.json
├── assets/
│   ├── css/style.css             layout, panels, three themes, responsive rules
│   ├── css/quiz.css              Phase 1: the practice panel
│   ├── css/study.css             Phase 6: the study drawer and the print sheet
│   └── js/
│       ├── config.js             data path, basemap styles, theme palettes
│       ├── state.js              shared app object + helpers (no map imports)
│       ├── layers.js             sources, layers, shading, legend, grid overlays
│       ├── world.js              the World mode: countries, blocs, reference lines
│       ├── router.js             hash deep links (#/mode?…)
│       ├── study-panel.js        the right-hand drawer (state and country dossiers)
│       ├── search.js             search index, chips, jump-to (states or countries)
│       ├── tools.js              measure + notes canvas
│       ├── quiz.js               Phase 1: deck, grading, Leitner boxes, summary (no DOM)
│       ├── quiz-ui.js            Phase 1: the practice panel, map highlight, click capture
│       ├── study.js              Phase 6: progress, bookmarks, notes, cards, plan
│       ├── news.js               Phase 6: the 'In the News' pin layer
│       ├── export.js             Phase 6: blank outlines, print sheet, PNG, result card
│       └── app.js                boot, modes, theme, breadcrumbs, deep links, wiring
├── data/
│   ├── india-states.geojson      36 dissolved state/UT polygons (107 KB)
│   ├── districts/
│   │   ├── _index.json           name → slug → file → districts → bbox
│   │   └── <slug>.geojson        36 files, 508 KB in total
│   ├── notes/states-notes.json   study notes keyed by Census st_code
│   ├── meta/
│   │   ├── questions.seed.json   48 practice questions, keyed on st_code / iso3
│   │   ├── indicators.json       districts + mapped area, computed from geometry
│   │   ├── capitals.json         42 capital points
│   │   └── search-index.json     760 search rows
│   ├── world/
│   │   ├── countries.geojson     242 countries + population, GDP, income group (0.6 MB)
│   │   ├── blocs.json            12 groupings with members, partners and sources
│   │   └── meta.json             counts, years, source for the panel footer
│   ├── news/pins.json            date-stamped current-affairs pins, each with its source
│   ├── themes/
│   │   └── rivers.geojson        40 rivers, clipped to India (97 KB)
│   └── raw/india-districts.geojson   the one download everything derives from
├── tests/
│   ├── engine.test.mjs           54 headless checks: schema, grading, Leitner, planner
│   └── ui.smoke.mjs              59 jsdom checks: both panels render and play
└── scripts/
    ├── build-data.py             the boundary + notes data layer, in one command
    ├── build-rivers.py           Natural Earth rivers → clipped, merged, simplified
    ├── build-extra-layers.py     highways, parks, Ramsar, ranges, glaciers
    └── build-world.py            countries + bloc membership for the World mode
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

## Rebuilding the extra overlays

The highways, ranges, glaciers, parks and Ramsar layers are built by one script from
the downloads listed in its docstring:

```bash
# National Highways (MoRTH via PM GatiShakti, CC0)
gh release download "infra/national-highways" --repo yashveeeeeeer/india-geodata \
  --pattern "GatiShakti_MORTH_National_Highways.geojsonl.7z" --dir /tmp/ne
# National parks and wildlife sanctuaries (MoEFCC via GatiShakti, CC0)
gh release download "environment/forests" --repo yashveeeeeeer/india-geodata \
  --pattern "*Wildlife_Sanctuaries*geojsonl.7z" --dir /tmp/ne
# Ramsar wetlands (Bharatmaps / Parivesh, CC0)
gh release download wetlands --repo ramSeraph/indian_water_features \
  --pattern "*Ramsar*geojsonl.7z" --dir /tmp/ne
# Ranges and glaciers (Natural Earth 1:10m, public domain)
curl -sL -o /tmp/ne/ne_10m_geography_regions_polys.json \
  https://cdn.jsdelivr.net/gh/martynafford/natural-earth-geojson/10m/physical/ne_10m_geography_regions_polys.json
curl -sL -o /tmp/ne/ne_10m_glaciated_areas.json \
  https://cdn.jsdelivr.net/gh/martynafford/natural-earth-geojson/10m/physical/ne_10m_glaciated_areas.json

python3 scripts/build-extra-layers.py --src /tmp/ne            # all five
python3 scripts/build-extra-layers.py --src /tmp/ne --only parks,ramsar
```

The script unzips the `.7z` archives, clips every feature to India's national outline
(the union of `data/india-states.geojson`, so overlays always agree with the boundary
layer), simplifies to country scale, strips the sources' long attribute tables and
writes one small file per layer. The National Highways source is a 200 MB line-delimited
GeoJSON, so that layer is streamed rather than loaded whole. Requires `shapely` and
`py7zr`.

## Rebuilding the World atlas data

```bash
python3 scripts/build-world.py            # fetches Natural Earth 1:50m itself
python3 scripts/build-world.py --src ne_50m_admin_0_countries.geojson
```

The script drops islands below a size cut (always keeping each country's largest
polygon), simplifies to ~5 km, rounds coordinates to 3 decimals and keeps eight
attributes per country: ISO code, name, continent, subregion, region, population, GDP
and income group. Bloc membership lives in the `BLOCS` table at the top of the script —
edit a list there, re-run, commit. Each bloc carries its own `note` and `source`, which
the World panel shows when you select it.

Population and GDP are Natural Earth's own estimates (2019 vintage, `POP_EST` and
`GDP_MD`). They are fine for a rank-shaded choropleth and wrong for quoting as current
figures — the panel says so.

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

## Tests

No browser and no network needed — the engine modules are DOM-free on purpose.

```bash
node tests/engine.test.mjs   # schema, answer resolution, grading, Leitner, deck, planner
node tests/ui.smoke.mjs      # loads index.html in jsdom and drives both panels
```

`ui.smoke.mjs` needs `npm i jsdom` and skips itself if it cannot find it. The
engine test's most useful assertion is that **every question's `answer_code`
resolves against the data this repo ships**, so a renamed park or river breaks the
build instead of the quiz.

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
- **Highways, parks, sanctuaries** — Government of India through PM GatiShakti
  (MoRTH and MoEFCC layers), CC0-1.0, redistributed by
  [yashveeeeeeer/india-geodata](https://github.com/yashveeeeeeer/india-geodata) and
  clipped by `scripts/build-extra-layers.py`. Boundaries are the published
  GatiShakti geometry, simplified; do not read them as survey-accurate.
- **Ranges, plateaus, glaciers** — Natural Earth 1:10m physical vectors, public domain
  (CC0). Ranges are drawn as polygons, not ridgelines: at national scale they are a
  location aid, not a landform survey.
- **Ramsar wetlands** — Bharatmaps / Parivesh, CC0-1.0, redistributed by
  [ramSeraph/indian_water_features](https://github.com/ramSeraph/indian_water_features).
  The layer carries the 99 sites in that snapshot; the Ramsar list itself grows, so
  check [rsis.ramsar.org](https://rsis.ramsar.org/) for the current count.
- **Elevation (Geographical toggle)** — [AWS Terrain Tiles](https://registry.opendata.aws/terrain-tiles/)
  (terrarium-encoded DEM, no key). Rendered as a hillshade plus 3D terrain, so the
  relief you see is real elevation, not a decorative gradient.
- **World countries** — Natural Earth 1:50m Admin-0 Countries, public domain (CC0),
  simplified by `scripts/build-world.py`. Population and GDP are the same 2019
  estimates; boundaries are Natural Earth's, so they are a world-overview depiction,
  not a political statement.
- **Bloc membership** — each group's own published list, read in December 2026 and
  recorded with a `source` URL per bloc in `data/world/blocs.json`: the 2026 BRICS
  chair's list (11 members, 10 partners, Saudi Arabia counted as a member), the SCO
  secretariat (10 members), ASEAN, BIMSTEC, G7, G20, EU-27, NATO (32), OPEC+ (11 OPEC
  members plus 10 non-OPEC producers after the UAE left in May 2026), Mercosur (five
  states parties, Venezuela suspended) and the African Union. Membership changes; that
  file is data, so update it and re-run the script.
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

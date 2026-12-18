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
| **A base map the atlas owns**: sea background, land fill and coast from the 241 countries already in `data/world/`, with neighbour-country and sea names drawn when the tile host is unreachable — so a basemap outage degrades to a real map instead of a cream wireframe | `assets/js/basemap.js` |
| **Header breadcrumb** naming the map actually painted (`India › Maps+ › Population density`), refreshed by a `bm:activemap` event rather than by polling | `assets/js/app.js`, `assets/js/layers.js` |
| **Era scrubber** in History & Art: `‹` and `›` walk the six collections in the order they happened, oldest first | `assets/js/app.js`, `data/history/sites.json` |
| 36 state/UT polygons, hover highlight, one label per state | `data/india-states.geojson`, `assets/js/layers.js` |
| Click a state → zoom, breadcrumb, districts, study panel | `assets/js/study-panel.js` |
| 788 districts in 36 per-state files, loaded only when clicked, with a boundary-vintage badge | `data/districts/*.geojson` |
| Study panel: capital, districts, mapped area, **border states** (derived from the boundary file, with shared lengths), physiographic zone, drainage, forest, exam notes, heritage sites | `data/notes/states-notes.json` |
| District study panel: notes keyed by `dt_code` for the 150 districts that host a capital, Ramsar site, park, UNESCO site, dam or GI product | `data/notes/districts-notes.json` |
| **Question bank: 443 map-practice questions** (map-click, identify-highlighted, name-it, north–south / west–east ordering, and UPSC "how many pairs" items marked +2 / −0.66) in the `HOW-TO-EXTEND` §7 schema, every answer keyed on a code | `data/meta/questions.json` |
| **Practice mode**: a drill engine over the question bank — topic and type filters, map-click / four-choice / typed / drag-to-label / blank-outline answering, north–south and west–east **ordering** drills, UPSC **"how many pairs"** items marked **+2 / −0.66**, keyboard answering, a session summary with a paper score, accuracy by topic, a wrong-answer queue on a 1 / 3 / 7 / 14-day ladder, and deep links (`#/practice?topic=rivers&type=map-click`) | `assets/js/quiz.js`, `assets/js/quiz-ui.js` |
| **UPSC overlays**: passes, dams, tiger reserves, biosphere reserves (UNESCO MAB shaded separately), UNESCO sites, ports and waterways, places in news, and world physical — each with an exam note on hover and a per-row loading state | `assets/js/upsc-layers.js`, `data/themes/` |
| State-PSC deep-dive packs for Odisha, Uttar Pradesh, Bihar, Maharashtra and Rajasthan | `data/notes/state-psc/<st_code>.json` |
| **Data & sources modal**: per-layer source, licence, retrieval date, vintage, count basis and limitations | `data/meta/provenance.json`, `assets/js/sources.js` |
| **Maps+ / Economy / History & Art modes**: 37 thematic maps (16 Maps+ · 19 Economy · 2 History maps, including a seismic-zone map, annual rainfall normals, livestock and poultry counts, net irrigated area, tourist visits and the value of mineral production) generated from sourced tables (including annual rainfall normals and ISFR 2023 forest cover), plus 126 heritage pins in six collections. A greyed row carries the reason it has no dataset — `blocker` in the catalog, shown as its tooltip — so the drawer never just says "not bundled". Each map has its own info tab — a breadcrumb, a two-or-three sentence blurb with an exam hook, a legend you can show or hide, and a drill on its topic | `data/meta/catalog.json`, `data/history/sites.json`, `assets/js/thematic.js` |
| Instant search over 5,205 entries — states, districts, rivers, ranges, parks, Ramsar sites, heritage pins, countries, blocs, cities, peaks, physiographic zones, seas, passes, dams, ports and places in news — with filter chips and match counts | `assets/js/search.js` |
| Data shading: districts per state, mapped area (choropleth + legend) | `data/meta/indicators.json` |
| Capitals layer (42 points, including second/winter capitals) | `data/meta/capitals.json` |
| Rivers layer: 79 rivers as one merged line per name (unnamed centre lines dropped, spellings normalised to the syllabus name), drawn across the **South Asian subcontinent** so the Indus, Ganga and Brahmaputra run from their sources, labels at two zoom bands, hover shows length inside the window | `data/themes/rivers.geojson` |
| National Highways layer: 8,105 MoRTH segments, hover shows name, state and length | `data/themes/highways.geojson` |
| Ranges & plateaus (29 named, Himalaya to the Tibetan plateau), glaciers and icefields (344) | `data/themes/ranges.geojson`, `glaciers.geojson` |
| National parks and wildlife sanctuaries (615 MoEFCC polygons of the 683 the ministry counts) behind **two switches**, one per category, so either half can be drawn on its own — hover for area and year notified | `data/themes/parks.geojson` |
| Ramsar wetlands (99 mapped sites of the 103 designated on 15 Oct 2026), hover for district and state | `data/themes/ramsar.geojson` |
| **Major cities**: the 100 largest Indian urban places in Natural Earth 1:10m, hover for state and the agglomeration estimate | `data/themes/major-cities.geojson` |
| **Peaks**: 88 summits across the subcontinent with a published elevation — Everest, K2, Kangchenjunga, Nanga Parbat, Namcha Barwa — hover for elevation, range and state | `data/themes/peaks.geojson` |
| **Lakes & reservoirs**: 56, the larger water bodies of the subcontinent and Tibet plus the named lakes a syllabus asks about (Wular, Chilika, Sambhar, Loktak, Vembanad…) | `data/themes/lakes.geojson` |
| **Physiographic zones**: 12 South Asian plains, plateaus, deserts, deltas, coasts, valleys and wetlands | `data/themes/physiography-zones.geojson` |
| **Seas, gulfs & straits**: 11 named marine areas around the subcontinent, from the Gulf of Oman to the Strait of Malacca, drawn under the land layers | `data/themes/maritime-zones.geojson` |
| **International borders**: one line per neighbour, coloured by country, with the mapped length in km in the popup | `data/themes/international-borders.geojson` |
| **Coastline**: India's coast from Natural Earth 1:10m | `data/themes/coastline.geojson` |
| **Rail network**: 461 mapped segments, drawn dashed, with the source's electrified and multiple-track flags in the popup — no line names, because the source has none | `data/themes/railways.geojson` |
| **Airports**: 51 with an IATA or GPS code, labelled by code and searchable by name or code | `data/themes/airports.geojson` |
| **Urban areas**: 671 built-up footprints with the source's own area in km² — a physical footprint, not a municipal boundary | `data/themes/urban-areas.geojson` |
| **Coalfields**: 62 basinal areas, coloured by the age the source records (Gondwana or Tertiary) | `data/themes/coalfields.geojson` |
| **Coal blocks**: 1,060 blocks with coalfield, exploration status, resource and allotted company in the popup | `data/themes/coal-blocks.geojson` |
| **Commodity families**: 27 switches that narrow the mining layers — 14 mineral families (Iron ore 78, Copper 104, Bauxite 50 …), 8 critical-mineral families and the 5 coal-block categories. One source, one layer, one filter: the parent row means everything, a family means only that | `assets/js/commodity-groups.js`, `assets/js/layers.js` |
| **Mineral deposits**: 476 deposits coloured by commodity, with metallogenic belt, reserve and grade | `data/themes/mineral-deposits.geojson` |
| **Oil & gas blocks**: 810 blocks and fields — auction rounds, nomination, PEL/PML and producing — coloured onland against offshore, with basin and operator | `data/themes/hydrocarbon-blocks.geojson` |
| **Critical minerals**: 590 recorded localities for lithium, rare earths, copper and the rest of the GSI list | `data/themes/critical-minerals.geojson` |
| **Reference overlays strip** inside the Maps+, Economy and History drawers: states, rivers, capitals, the Tropic, the IST meridian and the graticule, without leaving the drawer | `assets/js/thematic.js` |
| **Geographical** relief toggle: hillshade + 3D terrain from AWS Terrain Tiles, with an elevation key and rivers | `assets/js/layers.js` |
| On-map controls: zoom in/out, pan lock, reset to India, and a live scale + context bar (`1.0× · 250 km · National overview`) | `assets/js/app.js` |
| Layer drawer on the right with a `Filter layers…` box, **collapsible groups** (each with a master *All* switch and a live `on/total` count), **Expand/Collapse all**, and nine presets — 62 layer switches in all | `index.html`, `assets/js/app.js` |
| Options menu (theme, label size, user guide, copy link) and a boot banner that names the actual failure — module, basemap, container or data — with a Retry that rebuilds only what failed and falls back to a plain background when the basemap host is down | `index.html`, `assets/js/app.js` |
| Tropic of Cancer 23.5°N, IST meridian 82.5°E, lat/lon graticule | generated in `assets/js/layers.js` |
| Three themes (Light / Atlas / Dark), label sizes A / A+ / A++ | `assets/css/style.css`, `assets/js/app.js` |
| Measure distance (great-circle, multi-point) and freehand notes (pen, highlighter, eraser, undo, save PNG) | `assets/js/tools.js` |
| **World physical features**: seven layers — rivers (1:50m), lakes (420 largest), peaks (644), **volcanoes** (1,215, Smithsonian GVP), seas and gulfs (199), straits and channels (73) and ocean deeps below 7,000 m (59) | `assets/js/world-physical.js`, `data/world/` |
| **Internal divisions of 24 major nations**: states, provinces, governorates, oblasts and prefectures drawn on demand — one small file per nation (India 36, China 32, Türkiye 81, Japan 47, USA 51, France 101, Russia 86 …), hover for the division's name, type and ISO code | `assets/js/world-admin1.js`, `data/world/admin1/` |
| **25-era chronology in History & Art**: a timeline bar that walks the Indus Valley to 2026 CE — collapsed pill with ‹ ›, expandable track with a Play tour, and an era dossier (span, capitals, zones, three exam insights, the pins this atlas holds for it) | `assets/js/history-timeline.js`, `data/history/eras.json` |
| **World atlas**: 241 countries and territories, choropleths (population, GDP, GDP per person, income group, continent), 17 geopolitical blocs, the five latitude/longitude reference lines, per-country dossiers and a searchable country list | `assets/js/world.js`, `data/world/` |
| Shareable views: `#/explore?layers=…&s=kerala&z=5.4` and `#/world?metric=pop&bloc=brics`, plus a **share** button and *Copy link to this view*. The back button walks views (modes, maps, states) because discrete changes are pushed to history; camera moves are not | `assets/js/router.js`, `assets/js/app.js` |
| **Real paths**: `/economy/rice-production` and `/explore/kerala` are generated stub pages with their own title, description and canonical link, so a shared link is readable and indexable. `404.html` routes anything without a stub back into the atlas | `scripts/build-routes.py`, `404.html`, `assets/js/router.js` |
| **Four navigation destinations** — Explore, Thematic Atlas (Maps+, Economy, History & Art as sub-modes), Practice, World — kept separate from the **tool dock** (Search / Layers / Study / Measure / Notes / More), so "what am I studying?" never looks like "what am I doing on this map?" | `index.html`, `assets/js/app.js` |
| **Feature card**: clicking any mapped feature, any search result or any dossier opens a panel with that feature's own facts and two links — the Wikipedia article for the name, and a plain web search when the name is a code | `assets/js/feature-card.js` |
| One legend card for every series, grouped per layer with units, vintage and the caveat that matters, and a three-step first-run tour that acts on the map | `index.html`, `assets/js/legend.js`, `assets/js/tour.js` |
| One **icon family** in a single inline sprite (24 px grid, 1.75 stroke) — see `docs/ICON-SYSTEM.md` | `index.html`, `docs/ICON-SYSTEM.md` |
| Default **Atlas** theme with DM Sans, frosted glass panels and semantic accent colours (relief, tools, warnings) | `assets/css/style.css` |
| User guide: three tabs (controls, study workflow, world & sharing) with *don't show on startup* | `index.html`, `assets/js/app.js` |

Every checkbox in the drawer loads a real file, and every one of them has a live
provenance record in `data/meta/provenance.json` — that record is the gate, so a
missing file can never turn into a dead checkbox. The seven UPSC overlays (mountain
passes 35, dams 37, tiger reserves 58, biosphere reserves 18, UNESCO sites 45, ports
and waterways 20, places in news 36) and the world physical layer (59) are all live.

Adding one is one GeoJSON file, one `addLayer` call and one provenance record — see
*Adding a thematic layer* below.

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
│       ├── world.js              the World mode: countries, blocs, reference lines
│       ├── router.js             hash deep links (#/mode?…)
│       ├── study-panel.js        the right-hand drawer (state and country dossiers)
│       ├── search.js             search index, chips, jump-to (states or countries)
│       ├── tools.js              measure + notes canvas
│       └── app.js                boot, modes, theme, breadcrumbs, deep links, wiring
├── data/
│   ├── india-states.geojson      36 dissolved state/UT polygons (304 KB)
│   ├── districts/
│   │   ├── _index.json           name → slug → file → districts → bbox
│   │   └── <slug>.geojson        36 files, 1,462 KB in total (788 districts)
│   ├── notes/
│   │   ├── states-notes.json     study notes keyed by Census st_code
│   │   ├── districts-notes.json  district notes keyed by dt_code (150 districts)
│   │   └── state-psc/<st_code>.json  five state-PSC deep-dive packs
│   ├── meta/
│   │   ├── indicators.json       districts + mapped area, computed from geometry
│   │   ├── capitals.json         42 capital points
│   │   ├── search-index.json     824 search rows (36 states + 788 districts)
│   │   ├── questions.json        443 questions, answers keyed on codes
│   │   ├── feature-ids.json      780 stable ids for rivers, ranges, parks, wetlands, capitals
│   │   ├── district-codes.json   the dt_code registry (788 entries)
│   │   └── provenance.json       per-layer source, licence, vintage, count basis, limitations
│   ├── world/
│   │   ├── countries.geojson     241 countries and territories + population, GDP, income group (0.6 MB)
│   │   ├── blocs.json            12 groupings with members, partners and sources
│   │   └── meta.json             counts, years, source for the panel footer
│   ├── themes/
│   │   └── rivers.geojson        40 rivers, clipped to India (97 KB)
│   └── raw/india-districts.geojson   the one download everything derives from (788 districts)
└── scripts/
    ├── rebuild-boundaries.py     per-state GeoJSON → national file + dt_code registry
    ├── build-data.py             the boundary + notes data layer, in one command
    ├── build-rivers.py           Natural Earth rivers → clipped, merged, simplified
    ├── build-extra-layers.py     highways, parks, Ramsar, ranges, glaciers
    ├── build-parity-layers.py    cities, peaks, physiographic and maritime zones,
    │                             international borders, coastline, railways,
    │                             airports, urban areas (Natural Earth)
    ├── build-ngdr-layers.py      coalfields, coal blocks, mineral deposits,
    │                             oil and gas blocks, critical minerals (NGDR/GSI)
    ├── build-world-physical.py   world rivers, lakes, peaks, volcanoes, seas,
    │                             straits, ocean deeps + subcontinent lakes
    ├── build-world.py            countries + bloc membership for the World mode
    ├── build-feature-ids.py      stable fids for rivers, ranges, parks, wetlands, capitals
    ├── build-questions.py        the question bank, with derived answers
    ├── build-district-notes.py   district notes from the atlas's own layers + curated table
    ├── audit-data.py             structural validation (exit 1 on any failure)
    └── audit-counts.py           every count the UI shows vs the file behind it
```

The split is deliberate: geometry lives in `data/`, facts live in `data/notes/` and
`data/meta/`, joined by the Census `st_code`. Editing a study note never touches a
multi-megabyte coordinate file.

## Rebuilding the data layer

Per-state district files go in, everything else comes out:

```bash
# 1. fetch the 36 per-state district files from the boundary source
mkdir -p boundaries
for s in andhra-pradesh assam bihar ... ; do
  curl -sL -o "boundaries/$s.geojson" \
    "https://raw.githubusercontent.com/.../geojson/states/$s.geojson"
done

pip install shapely

# 2. merge, assign dt_codes, repair invalid rings
python3 scripts/rebuild-boundaries.py boundaries

# 3. dissolve, index, search index, indicators
python3 scripts/build-data.py data/raw/india-districts.geojson

# 4. regenerate everything keyed on the new codes
python3 scripts/build-feature-ids.py
python3 scripts/build-questions.py
python3 scripts/build-district-notes.py

# 5. prove it
python3 scripts/audit-data.py
python3 scripts/audit-counts.py
```

`rebuild-boundaries.py` keeps the `dt_code` a district already had, so notes, quiz
answers and deep links survive a boundary refresh. It mints new codes only for
districts that are genuinely new, and it never hands out a code twice.

The script:

1. groups the 788 district features by `st_nm` and writes one minified file per state;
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

# Cities, peaks, physiographic and maritime zones, borders and coastline
# (Natural Earth 1:10m/50m, public domain)
curl -sL -o /tmp/ne/ne_10m_populated_places_simple.geojson \
  https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_10m_populated_places_simple.geojson
curl -sL -o /tmp/ne/ne_10m_geography_regions_elevation_points.geojson \
  https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_10m_geography_regions_elevation_points.geojson
curl -sL -o /tmp/ne/ne_10m_geography_regions_polys.geojson \
  https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_10m_geography_regions_polys.geojson
curl -sL -o /tmp/ne/ne_10m_geography_marine_polys.geojson \
  https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_10m_geography_marine_polys.geojson
curl -sL -o /tmp/ne/ne_10m_coastline.geojson \
  https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_10m_coastline.geojson

python3 scripts/build-parity-layers.py --src /tmp/ne           # all six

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

## Simplifying the boundary files

```bash
npm i -g mapshaper                       # the one build step outside Python
python3 scripts/simplify-geo.py          # states, parks, highways, rivers, ramsar, glaciers, ranges
python3 scripts/simplify-geo.py --check  # report the sizes, write nothing
```

The states file was 297 KB gzipped and sat on the critical path before the atlas
was usable. It is now about 102 KB: each shared border is stored once (through
TopoJSON), coordinates are quantized to about 11 m, and the vertex count is cut
back. The script checks every feature afterwards and writes any feature that lost
more than 2 % of its area (0.4 km² sanctuaries, short road segments) from the
original, quantized only — so Lakshadweep and Chandigarh keep their shape while
Rajasthan loses most of its vertices. Run `scripts/audit-data.py` afterwards: the
feature counts and codes must not move.

## Generating the real paths

```bash
python3 scripts/build-routes.py           # /economy/rice-production, /explore/kerala, …
```

One stub page per thematic map and per state/UT: title, description, canonical
link and a redirect into the atlas. Regenerate it whenever the catalog or the
district index changes; `router.fromPath()` is the reader and `404.html` is the
fallback.

## Run it locally

Browsers block `fetch()` on `file://`, so serve over HTTP:

```bash
python3 -m http.server 8000
# open http://localhost:8000
```

or, with the validation tooling installed:

```bash
npm ci
npm run serve          # http://127.0.0.1:4173/
npm run validate       # schemas + data invariants, about half a second
npm test               # Playwright smoke tests, desktop + Pixel 7
```

To reproduce the `/map/` subfolder that Pages uses:

```bash
mkdir -p /tmp/preview && cp -r . /tmp/preview/map
cd /tmp/preview && python3 -m http.server 8000   # http://localhost:8000/map/
```

## Checking a change

The site has no build step, so the checks are the build step. CI runs them on every
pull request; run them before you push:

| Command | What it proves |
|---|---|
| `npm run validate` | every data file matches its JSON Schema in `schemas/`; `st_code` coverage, duplicate ids, name-keyed answers, district counts, GeoJSON size and WGS 84, closed and non-self-intersecting rings, and layer checkboxes wired in both `index.html` and `state.js` |
| `npm test` | the page loads with 36 states, every layer toggle adds its MapLibre layer, clicking a state opens its notes, the World atlas loads, a shared link restores a view — at 1440 px and at Pixel 7 |
| `npm run check:links` | every source URL the atlas cites still answers |

A state added to one file and forgotten in another fails in the first command, in under a
second, naming the `st_code`. Full details, including the known data defects the checks
found and the three ways to watch the gate fail on purpose, are in
[`docs/PHASE-8-NOTES.md`](docs/PHASE-8-NOTES.md). How to contribute, and the rules a data
change has to follow, are in [`CONTRIBUTING.md`](CONTRIBUTING.md); the licences behind
every layer are consolidated in [`LICENSES.md`](LICENSES.md).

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

- **Boundaries** — 36 states/UTs and 788 districts from
  [vardhan-maps](https://www.npmjs.com/package/vardhan-maps) 0.21.0: OSM-derived, with
  editorial patches toward the Government of India depiction. Code MIT, **data ODbL
  1.0**, which is why every page carries "© OpenStreetMap contributors". Rebuilt and
  re-coded by `scripts/rebuild-boundaries.py`.
- **Goa, Puducherry, Lakshadweep, Chandigarh and DNH & DD district boundaries** —
  [udit-001/india-maps-data](https://github.com/udit-001/india-maps-data) (ODbL data),
  swapped in by `scripts/patch-five-uts.py` because the vardhan-maps geometry for those
  five did not draw as a map. See `docs/DATA-AUDIT.md` for the district counts against
  the Local Government Directory and the two-district gap.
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

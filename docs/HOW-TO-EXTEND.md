# How to extend this atlas

Short recipes for the things you will actually want to change. Every one of them is a
data edit, not a code rewrite.

## 1. Edit a state's study notes

Open `data/notes/states-notes.json`. Entries are keyed by Census `st_code` (the same key
carried by every boundary feature), not by name:

```json
"23": {
  "name": "Madhya Pradesh",
  "capital": "Bhopal",
  "zone": "Central Highlands — Malwa plateau, Vindhya and Satpura ranges, Bundelkhand",
  "drainage": "Narmada and Tapi flow west; Son, Betwa, Chambal and Wainganga drain north and south.",
  "forest": "Largest forest cover by area of any state; sal, teak and mixed deciduous.",
  "exam_notes": ["...", "...", "..."],
  "heritage_sites": ["Khajuraho (UNESCO)", "Sanchi Stupa (UNESCO)"]
}
```

Any field you leave out simply does not render. Commit, and the live site updates in a
minute. No geometry file is touched.

## 2. Add district-level notes

The district panel is already wired for this; it just has no data yet. Create
`data/notes/districts-notes.json` keyed by `dt_code`:

```json
{ "444": { "name": "Bhopal", "notes": ["State capital since 1956.", "Upper lake, one of the oldest man-made lakes in India."] } }
```

Then in `assets/js/study-panel.js`, inside `openDistrict()`, look the record up:

```js
const rec = (app.districtNotes || {})[props.dt_code];
```

and load the file next to the other `getJSON` calls in `app.js` (`map.on('load')`).

## 3. Add a whole new thematic layer (parks, heritage, soils)

1. Get a simplified GeoJSON in WGS 84, under ~2 MB. `npx mapshaper in.shp -simplify 10% keep-shapes -o out.geojson format=geojson`
   converts a shapefile; Mapshaper's web version does the same by drag and drop.
2. Drop it in `data/themes/`.
3. In `assets/js/layers.js`, copy `ensureRivers()` — it is the full pattern: lazy
   `getJSON`, source, a wide invisible hit line so hover is easy, the visible line,
   labels, and `applyVisibility()` at the end. Two things it demonstrates that cost
   an afternoon to learn the hard way:

   - **`zoom` must be the outermost expression.** `['case', …, ['interpolate', …, ['zoom'], …]]`
     throws *"zoom expression may only be used as input to a top-level step or interpolate"*
     and the layer silently never appears. Wrap the case inside the interpolate instead.
   - **Line labels need a wide `text-max-angle`.** With `symbol-placement: 'line'` and a
     tight angle limit, a meandering river places zero labels; 60–70° with
     `symbol-spacing` around 300 works.

4. In `index.html`, give the checkbox a real key: `data-layer="parks"`, drop `disabled`
   and the `soon` tag. Add `parks: false` to `app.layers` in `state.js`, call
   `ensureParks()` from the checkbox handler in `app.js`, add the line to
   `applyVisibility()`, and add the key to every preset in `PRESETS`.
5. Add a legend row and a source note for the layer. A layer without its classification
   and its year is decoration, not study material.

Point data (parks, UNESCO sites) uses `circle` + `symbol` layers instead of `line`.

## 4. Add a new indicator to the shading menu

`data/meta/indicators.json` is keyed by `st_code`:

```json
"23": { "districts": 52, "area_km2": 309437.4, "literacy": 69.3 }
```

Add the field to every state, add a radio button in `index.html` with
`value="literacy"`, and add a colour ramp entry in `config.js` if you want different
colours. `setShade()` and `renderLegend()` pick it up automatically. Keep a year and a
source next to every number — a figure without one is a wrong figure.

## 5. Change the look

- Colours and type: `assets/css/style.css` at the top — three theme blocks
  (`:root`, `html[data-theme="atlas"]`, `html[data-theme="dark"]`).
- Map paint colours: `PALETTE` in `assets/js/config.js`, one object per theme.
- Basemap styles: `STYLES` in `assets/js/config.js` — any OpenFreeMap style URL works,
  and `bharatmap.fixStyle()` keeps the border depiction corrected after every switch.
- World choropleth colours: `COLORS` at the top of `assets/js/world.js`, one set per
  theme. The categories (continents, income groups) and their colours are in
  `CATEGORIES` just below it.
- Panels are frosted glass: `--panel` is a translucent colour and `--glass` is the
  `backdrop-filter`. Raise the alpha in `--panel` if a panel ever reads as too faint
  over a busy basemap.

## 5b. Add a bloc or change its members

`data/world/blocs.json` is generated, so edit the `BLOCS` table at the top of
`scripts/build-world.py` instead and re-run it:

```python
{
    'id': 'asean',                       # used in the URL: #/world?bloc=asean
    'name': 'ASEAN',                     # what the chip says
    'full': 'Association of Southeast Asian Nations',
    'members': ['BRN', 'KHM', ...],      # ISO-3166 alpha-3, matched to the geometry
    'partners': [...],                   # optional; drawn lighter
    'note': 'Ten members; Timor-Leste is an observer pending accession.',
    'source': 'https://asean.org/',      # shown under the chip list
}
```

Members are matched by `iso3`, so a country missing from the geometry file is dropped
with a warning on stderr rather than silently mis-shading a neighbour. A bloc with no
`partners` key works fine.

## 6. Add a shareable view

Every view is a hash link built by `shareParams()` in `assets/js/app.js` and serialised
by `assets/js/router.js`. To make a new piece of state shareable:

1. add it to `shareParams()` (omit it when it is at its default, so URLs stay short);
2. read it back in `applyHash()` and apply it through the module that owns it;
3. call `app.hooks.hashChanged()` when the user changes it outside the URL.

`router.write()` uses `history.replaceState`, so panning does not fill the back button,
and `MapLibre`'s own `hash: true` stays off — two owners of one fragment fight.

## 7. Add a quiz question

The quiz mode is built (Phase 1) — see `docs/QUIZ.md` for the modes, the schema
and the progress contract. The short version:

`data/meta/questions.json` is merged with the seed bank in
`data/meta/questions.seed.json` at load. Drop a file in the same shape and it is
picked up:

```json
{ "id": "q001", "type": "map-click",
  "question": "Click the state formed on 2 June 2014.",
  "answer_code": "36", "level": "state",
  "explain": "Telangana, the 29th state, was carved out of Andhra Pradesh.",
  "tags": ["polity", "statehood"], "source": "Andhra Pradesh Reorganisation Act, 2014" }
```

Key on `answer_code`, never on a name — `st_code`/`dt_code` for administrative
levels, `iso3` for countries. Theme layers (rivers, ranges, parks, wetlands,
highways) carry no code in their source data, so their `answer_code` is the
feature name exactly as the GeoJSON spells it.

Optional fields are ignored by everything that does not understand them:
`pyq: {year, paper, qno}`, `exam: ["upsc"]`, `region: "<st_code>"`,
`difficulty: 1-3`.

Then run `node tests/engine.test.mjs` — it fails if an `answer_code` does not
resolve against the data this repo ships, which is the mistake that actually
happens.

## 8. Extend the study tools

`assets/js/study.js` owns the drawer, `assets/js/news.js` the pins and
`assets/js/export.js` the printing. Storage keys, the pin schema and the
editorial rule for news pins are in `docs/STUDY-TOOLS.md`.

Two rules worth repeating here:

* **Read the progress store, do not write it.** `localStorage['bharatmap.progress.v1']`
  belongs to `quiz.js`.
* **A pin needs an official page.** PIB, MEA, MoEFCC, NTCA, UNESCO, Ramsar RSIS.
  If the fact cannot be read on the page it cites, it does not go in the file.

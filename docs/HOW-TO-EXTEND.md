# How to extend this atlas

Short recipes for the things you will actually want to change. Every one of them is a
data edit, not a code rewrite.

Before you commit, run `npm run validate`. It checks every data file against its schema in
`schemas/`, and catches the mistakes this document's recipes can cause: an `st_code` present
in one file and missing in another, a checkbox in `index.html` that `DEFAULT_LAYERS` does not
know about, a GeoJSON over 2 MB or outside WGS 84, a question answered with a name instead of
a code. `npm test` then loads the page and clicks through it. Both run in CI on every pull
request — see `CONTRIBUTING.md`.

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

4. In `index.html`, give the checkbox a real key: `data-layer="parks"`, drop `disabled`, and
   wrap the visible label text in `<span data-i18n="layer.parks">…</span>` with a matching key
   in `assets/js/i18n.js` (both the `en` and `hi` tables) if you want it translated
   and the `soon` tag. Add `parks: false` to `app.layers` in `state.js`, call
   `ensureParks()` from the checkbox handler in `app.js`, add the line to
   `applyVisibility()`, and add the key to every preset in `PRESETS`.
5. Add a legend row and a source note for the layer. A layer without its classification
   and its year is decoration, not study material.

Point data (parks, UNESCO sites) uses `circle` + `symbol` layers instead of `line`.

## 3b. Where the newer layers live

Two modules own the layers added after this file was written, so the shared
`layers.js` stays small:

- `assets/js/layers-phase4.js` — UNESCO sites, mountain passes, dams, tiger and
  biosphere reserves, ports. Every layer is one entry in its `LAYERS` table; adding
  another is a GeoJSON file in `data/themes/`, one table entry, one checkbox with
  `data-layer="…"`, a key in `DEFAULT_LAYERS` and `app.layers`, one line in
  `ENSURERS` and one key in each `PRESETS` entry in `app.js`. The data is built by
  `scripts/build-phase4-layers.py`; provenance goes in `docs/LAYER-NOTES.md`.
- `assets/js/world-layers.js` — the World-mode physical layers (plates, seas,
  straits, deserts, islands, volcanoes, currents). Same idea, `data-wlayer` on the
  checkbox, and the ticked set is shared in the hash as `wl=`. Built by
  `scripts/build-world-extra.py`; provenance in `docs/WORLD-NOTES.md`.

`layers.js` calls `applyPhase4Visibility()`, `applyPhase4Paints()` and
`rebuildPhase4()` from the first module — that is the whole coupling, so two
phases can still work in parallel without touching each other's code.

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

`router.write()` takes a `push` flag: discrete view changes (a mode, a thematic map, a
selected state, a country dossier) call `writeHash({ push: true })` so the back button
undoes them, while camera moves replace the current entry so panning does not fill the
history. `MapLibre`'s own `hash: true` stays off — two owners of one fragment fight.

The same view also has a real path: `router.toPath()` builds `/economy/rice-production`,
`scripts/build-routes.py` writes the stub page that serves it, and `404.html` routes a
path with no stub back into the atlas. Add a view and you get all three by adding the
`map`/`s`/`topic` key to `shareParams()`.

## 7. Add questions to the drill engine

Practice mode is `assets/js/quiz.js` (the engine: deck, grading, progress) plus
`assets/js/quiz-ui.js` (the panel, the map highlight, the timer). The Leitner ladder
lives in `quiz.js` (`INTERVALS = [0, 1, 3, 7, 14]`). Adding a question is a data
edit: append it to `data/meta/questions.json` and run `scripts/audit-data.py`, which
checks the id is unique, the `answer_code` resolves against this build, and no answer
is keyed on a name.

A question looks like this:

```json
{ "id": "q001", "type": "map-click",
  "question": "Click the state formed on 2 June 2014.",
  "answer_code": "36", "level": "state",
  "explain": "Telangana, the 29th state, was carved out of Andhra Pradesh.",
  "tags": ["polity", "statehood"], "source": "Andhra Pradesh Reorganisation Act, 2014" }
```

Key on `answer_code`, never on a name. The engine reads the code and scores it:

| `type` | `level` | How it is asked |
|---|---|---|
| `map-click` | `state` | click the state on the map |
| `map-click` | `district` | the state's districts load, then click the district |
| `map-click` | `country` | asked as a typed answer — the world atlas is a separate screen |
| `identify-highlighted` | `state` | four state names from `choices` |
| `name-it` | `capital` / `river` / `range` | typed, matched against `feature-ids.json` |
| `order` | any level with codes | four features put in sequence; `answer_order` is the key and `options` is what is shown |
| `pairs` | `state` / `park` / `ramsar` | count the correctly matched pairs; `pairs[].ok` is the key and `answer_count` must equal the number of `ok` entries |

The two multi-feature types are checked by `scripts/audit-data.py` as well: an `order`
must have an `answer_order` whose codes resolve and the same number of `options`, and a
`pairs` question's `answer_count` must equal its `ok` flags. `scripts/build-questions-v2.py`
generates both kinds from the shipped layers, so a rebuild of `capitals.json`,
`parks.geojson` or `ramsar.geojson` is followed by a re-run of that script.

`topic` is the first entry of `tags`, which is what the topic filter, the accuracy
table and the deep link (`#/practice?topic=rivers`) all read. Write 30 questions
before trusting a new type — if you cannot write 30, the feature is not ready.

## 8. Keep the 2D engine in step

The atlas has two renderers behind one API. `assets/js/fallback-map.js` is a
canvas renderer that runs when the browser has no WebGL2 — see
[BUILD-20.md](BUILD-20.md) for why it exists.

When you add a layer, the MapLibre path needs nothing extra. The 2D path needs
the layer *type* to be one the fallback knows: `fill`, `line`, `circle`, `symbol`
or `background`. If you reach for `raster`, `heatmap`, `fill-extrusion` or
`hillshade`, the 2D renderer draws nothing for it — so either build the layer out
of the five supported types, or add the type to `drawFill`/`drawLine`/… in
`fallback-map.js` and to the hit test in `queryRenderedFeatures`.

Expressions are evaluated by `evalExpression`. It understands `get`, `match`,
`case`, `step`, `interpolate`, `coalesce`, `==`/`!=`/`<`/`>`/`<=`/`>=`, `all`,
`any`, `!`, `in`, `to-string`, `to-number`, `upcase`, `downcase`, `concat`,
`literal`, `has` and `zoom`. A new expression operator returns `undefined`, and
every caller treats that as "leave this alone", so the layer still draws — just
without that property. Add the operator there if the property matters.

Two rules that keep the two paths honest:

1. Nothing in `assets/js/` may construct a `maplibregl.Map`. Engines are built in
   `createEngine()` in `app.js`, and nowhere else.
2. Anything that binds to a map belongs in `initMapBoundUI()`, not in
   `initShellUI()`. The shell runs before the engine on purpose.

`tests/fallback.spec.mjs` runs the whole smoke path with WebGL switched off; a
layer or an interaction that only works on the GPU path fails there.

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

## 6. Build the quiz mode

The map already emits a click with `st_code` on every state, which is the hard part.
`data/meta/questions.json` plus a small state machine is the whole feature:

```json
{ "id": "q001", "type": "map-click",
  "question": "Click the state formed on 2 June 2014.",
  "answer_code": "36", "level": "state",
  "explain": "Telangana, the 29th state, was carved out of Andhra Pradesh.",
  "tags": ["polity", "statehood"], "source": "Andhra Pradesh Reorganisation Act, 2014" }
```

Key on `answer_code`, never on a name. Write 30 questions before writing the UI — if you
cannot write 30, the feature is not ready.

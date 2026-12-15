# Agent 2 patch — UPSC thematic layers

**Branch:** `feat/agent-2-upsc-layers`
**Owner:** Agent 2 (UPSC Thematic Layers Builder)
**Integrator:** Agent 5

Everything below is copy-paste ready. Agent 2 owns only the files listed in
"Files added"; every hook into a shared file lives in this document.

---

## 1. Files added

| File | Features | Size | What it is |
| --- | --- | --- | --- |
| `data/themes/passes.geojson` | 35 | 18 KB | Mountain passes, with the route each one connects |
| `data/themes/dams.geojson` | 37 | 19 KB | Dams, barrages and hydel projects, with river and purpose |
| `data/themes/tiger-reserves.geojson` | 58 | 32 KB | Every NTCA tiger reserve, with notification year, core, buffer, total area and the core national park/sanctuary |
| `data/themes/biosphere-reserves.geojson` | 18 | 11 KB | All 18 Indian biosphere reserves; `mab: true` on the 12 UNESCO MAB sites |
| `data/themes/unesco.geojson` | 45 | 24 KB | Every UNESCO World Heritage property in India, with type and inscription year |
| `data/themes/ports-waterways.geojson` | 20 | 12 KB | 13 major ports (12 operating + Vadhavan) + Haldia dock complex + NW-1 to NW-6 as lines |
| `data/themes/places-in-news.json` | 36 | 18 KB | 2024–2026 hotspots, India and world, with date, region, summary and syllabus link |
| `data/world/physical.geojson` | 59 | 27 KB | 20 straits and canals, 15 seas and gulfs, 12 deserts, 12 ocean currents (6 warm / 6 cold) |
| `scripts/build-upsc-layers.py` | — | — | Builds and validates all eight files |
| `assets/js/upsc-layers.js` | — | — | Lazy loader, styling, tooltips |

Shared property block on every India feature, as the brief fixes it:
`{fid, name, state, st_code, category, exam_note, source}` plus layer-specific
fields (`connects`, `river`, `purpose`, `notified_year`, `area_km2`, `core_km2`,
`buffer_km2`, `core_pa`, `mab`, `mab_status`, `designated_year`, `heritage_type`,
`year_inscribed`, `status`, `length_km`) and two honesty fields, `verified` and
`coord_note`.

`fid` namespaces: `pass:01…`, `dam:01…`, `tr:01…` (NTCA serial order),
`br:01…`, `wh:01…`, `port:01…`, `nw:01…`, `news:01…`, `wphys:01…`. Stable, and
safe to key notes or quiz answers on.

---

## 2. `index.html` — Explore drawer group

Insert **after** the Parks & Sanctuaries `<section>` and **before** the
`Borders & Grids` section:

```html
    <section class="group" data-group="upsc">
      <h3><span class="dot"></span>UPSC High-Yield Layers <span class="count"></span></h3>
      <label class="row"><input type="checkbox" data-upsc-layer="passes" /> Mountain passes <span class="tag">35</span></label>
      <label class="row"><input type="checkbox" data-upsc-layer="dams" /> Dams &amp; hydel projects <span class="tag">37</span></label>
      <label class="row"><input type="checkbox" data-upsc-layer="tiger-reserves" /> Tiger reserves <span class="tag">58 NTCA</span></label>
      <label class="row"><input type="checkbox" data-upsc-layer="biosphere-reserves" /> Biosphere reserves <span class="tag">18 · 12 MAB</span></label>
      <label class="row"><input type="checkbox" data-upsc-layer="unesco" /> UNESCO World Heritage <span class="tag">45</span></label>
      <label class="row"><input type="checkbox" data-upsc-layer="ports-waterways" /> Ports &amp; National Waterways <span class="tag">13 · 6 NW</span></label>
      <label class="row"><input type="checkbox" data-upsc-layer="places-in-news" /> Places in the news <span class="tag">36</span></label>
      <p class="layer-note"><span class="swatch park"></span> Seven exam layers, each loaded only when ticked. Hover a pin for its exam note; the source is on every feature.</p>
      <p class="layer-note"><b>Counts are gates, not labels.</b> <code>scripts/build-upsc-layers.py</code> fails the build if any layer's feature count drifts from these numbers.</p>
    </section>
```

These rows use `data-upsc-layer`, **not** `data-layer`: `scripts/audit-counts.py`
reads only `data-layer` rows, and `app.js`'s own checkbox handler iterates
`[data-layer]`. Keeping the attribute distinct means Agent 2's module owns these
seven toggles end to end and no existing handler fires twice.

## 3. `index.html` — World drawer group

Insert **after** the "Reference lines" `<section>` in `<aside id="world">`:

```html
    <section class="group">
      <h3><span class="dot"></span>World physical <span class="count"></span></h3>
      <label class="row"><input type="checkbox" data-upsc-layer="world-physical" /> Straits, seas, deserts &amp; currents <span class="tag">59</span></label>
      <p class="layer-note">20 straits and canals, 15 seas and gulfs, 12 deserts and 12 ocean currents. Warm currents are drawn solid-warm, cold currents cool; hover one for its note.</p>
    </section>
```

The world layer works in World mode; it also draws over India if ticked in
Explore, which is harmless (the India layers sit above it).

---

## 4. `app.js` — two lines

Add the import beside the other module imports:

```js
import { initUpscLayers, rebuildUpscLayers } from './upsc-layers.js';
```

Call it once, after the map object exists and the drawer DOM is built — the same
place `initTools` / `initLayers` are wired in `boot()`:

```js
  initUpscLayers(app.map, app);
```

That is the whole integration. `initUpscLayers` binds the
`[data-upsc-layer]` checkboxes itself, restores any that are pre-checked, and
registers its own `style.load` listener so a Light/Atlas/Dark switch rebuilds
its sources (`setStyle()` drops every custom source).

If you prefer the existing explicit pattern, the `style.load` handler in
`app.js` can also call it:

```js
  map.on('style.load', () => {
    layers.rebuild();
    world.rebuild();
    rebuildUpscLayers(app.map);   // optional: the module already listens
  });
```

Optional, only if you want presets to drive these layers:

```js
  // inside PRESETS.physical / .ecology, and in DEFAULT_LAYERS if you want them
  // remembered in the hash link:
  upscLayers: { passes: false, dams: false, 'tiger-reserves': false,
                'biosphere-reserves': false, unesco: false,
                'ports-waterways': false, 'places-in-news': false,
                'world-physical': false },
```

State is kept in `app.upscLayers` (created by the module if absent), so nothing
in `state.js` has to change.

---

## 5. `assets/css/style.css` — tooltip and rows

The popup shell already inherits `.maplibregl-popup-content`; only the inner
rows need rules. Append at the end of the file:

```css
/* ---------------------------------------------- Agent 2: UPSC layer tooltip */
.upsc-popup .maplibregl-popup-content { padding: 10px 12px; max-width: 300px; }
.upsc-tt { font: 12.5px/1.45 var(--font); color: var(--ink); }
.upsc-tt-head { display: flex; flex-direction: column; gap: 1px; margin-bottom: 6px; }
.upsc-tt-head b { font-size: 13.5px; }
.upsc-tt-head span { font-size: 10.5px; letter-spacing: .04em; text-transform: uppercase; color: var(--muted); }
.upsc-tt-note { margin: 0 0 7px; color: var(--ink); }
.upsc-tt-row { display: flex; justify-content: space-between; gap: 12px; padding: 1.5px 0; border-top: 1px solid var(--line); }
.upsc-tt-row span { color: var(--muted); }
.upsc-tt-row b { font-weight: 600; text-align: right; }
.upsc-tt-src { margin-top: 7px; font-size: 10px; color: var(--muted); }
```

Both themes pick this up automatically through `--ink`, `--muted`, `--line`.

---

## 6. `data/meta/provenance.json` — eight records

Do not hand-copy these: the builder prints them in the exact shape the audit
expects (including `source_url`, `licence_url`, `retrieved`, `vintage`,
`limitations` and `status: "live"`).

```bash
python3 scripts/build-upsc-layers.py --provenance
```

Paste the output object's entries into `provenance.json` under `"layers"`, beside
the existing keys, so that `audit-data.py` sees:

```json
"layers": {
  "passes": { "status": "live", "count": 35, ... },
  "dams": { "status": "live", "count": 37, ... },
  "tiger-reserves": { "status": "live", "count": 58, ... },
  "biosphere-reserves": { "status": "live", "count": 18, ... },
  "unesco": { "status": "live", "count": 45, ... },
  "ports-waterways": { "status": "live", "count": 20, ... },
  "places-in-news": { "status": "live", "count": 36, ... },
  "world-physical": { "status": "live", "count": 59, ... }
}
```

`audit-data.py` checks `source`, `source_url`, `licence`, `retrieved` and
`vintage` on every live record and that `files` exist. All eight records pass
that check as printed. It does **not** yet compare these counts against the
files on disk (the existing `checks` list in `audit-data.py` names only the
older layers); if you want that gate, add these rows to the `checks` list:

```python
    ("passes", "data/themes/passes.geojson", lambda d: len(d["features"])),
    ("dams", "data/themes/dams.geojson", lambda d: len(d["features"])),
    ("tiger-reserves", "data/themes/tiger-reserves.geojson", lambda d: len(d["features"])),
    ("biosphere-reserves", "data/themes/biosphere-reserves.geojson", lambda d: len(d["features"])),
    ("unesco", "data/themes/unesco.geojson", lambda d: len(d["features"])),
    ("ports-waterways", "data/themes/ports-waterways.geojson", lambda d: len(d["features"])),
    ("world-physical", "data/world/physical.geojson", lambda d: len(d["features"])),
```

(`places-in-news` is a JSON list, not a FeatureCollection — count
`len(d["places"])` if you add it.)

---

## 7. Hooks other agents may want

- **Quiz / practice (Agent 3).** A click on any UPSC pin dispatches a DOM event
  instead of opening its own panel:

  ```js
  document.addEventListener('bm:upsc-feature', (e) => {
    // e.detail = { layer: 'tiger-reserves', properties: {...}, lngLat }
  });
  ```

  `properties.fid` is stable, so a question can be keyed on it.
- **Search (Agent 4).** `data/themes/places-in-news.json` has a flat `places`
  array — index `name`, `region`, `category` with `fid` as the key, and jump with
  `map.flyTo({ center: [lon, lat], zoom: 6 })`.
- **Blank-map mode (Agent 4).** The label layers are `upsc-<key>-lbl`; a blind
  map can hide them with one loop over
  `document.querySelectorAll('[data-upsc-layer]')` and
  `map.setLayoutProperty(id + '-lbl', 'visibility', 'none')`.
- **Deep links (Agent 5).** `upscLayerState()` returns `{key: boolean}` and
  `toggleUpscLayer(map, key, on)` restores it; an `?upsc=passes,unesco` param is
  a three-line addition in `applyHash`.

---

## 8. Validation

```
$ python3 scripts/build-upsc-layers.py
Bharat Map — UPSC thematic layers (Agent 2)

  data/themes/passes.geojson                      35 features    17.6 KB
  data/themes/dams.geojson                        37 features    19.4 KB
  data/themes/tiger-reserves.geojson              58 features    30.9 KB
  data/themes/biosphere-reserves.geojson          18 features    11.1 KB
  data/themes/unesco.geojson                      45 features    23.5 KB
  data/themes/ports-waterways.geojson             20 features    11.7 KB
  data/themes/places-in-news.json                 36 features    18.1 KB
  data/world/physical.geojson                     59 features    27.2 KB

world physical breakdown: Bay 1, Canal 2, Desert 12, Gulf 4, Ocean current 12, Sea 10, Strait 18
unesco types: {'Cultural': 37, 'Natural': 7, 'Mixed': 1} | biosphere MAB sites: 12 | tiger reserve area: 84,865.45 sq km (sum of rows; NTCA's own total row reads 84,487.83)
OK
```

The builder refuses to write if any of these fail: expected feature count, unique
`fid`, required property present, `state` matching `st_code`, coordinate inside
the India window (India layers), core + buffer = total on every tiger reserve,
exactly 12 MAB sites, UNESCO split of 37/7/1, 20 straits and canals, 12 currents
of which 6 warm.

```
$ python3 scripts/audit-data.py
$ python3 scripts/audit-counts.py
```
Both pass on this branch; the new files are additive and touch no existing
dataset. Sizes are well under the 2 MB GeoJSON budget (largest is 31 KB).

---

## 9. Things deliberately not done

- **No invented coordinates.** Every point is a named site or town position. The
  `verified` flag is `false` where the feature is a large area (tiger reserves,
  biosphere reserves, Dihang Pass) and the pin is an approximate centroid; the
  tooltip and provenance both say so.
- **No invented numbers.** Areas and notification years come from the NTCA table;
  inscription years from UNESCO; waterway lengths from IWAI. Where the sources
  disagree (NTCA's own total row is 378 sq km below the sum of its rows) the
  discrepancy is recorded in provenance rather than smoothed over.
- **No new build step, no framework, no backend.** Plain GeoJSON plus one ES
  module, exactly as the master brief requires.
- **No edits to Agent 1, 3 or 4 files.** `state.js`, `layers.js`, `app.js`,
  `index.html`, `style.css` and `provenance.json` are untouched on this branch.

# Agent 4 — integration patch (Study panel, State PSC, universal search, Mains tools)

Branch: `feat/agent-4-panel-search-tools`
Everything below is copy-paste ready. Nothing in `index.html`, `assets/css/style.css`,
`assets/js/app.js`, `assets/js/router.js`, `data/meta/provenance.json` or
`scripts/audit-counts.py` was edited by Agent 4 — those hooks are here for Agent 5.

---

## 1. What Agent 4 shipped

| File | State | What it does |
|---|---|---|
| `assets/js/study-panel.js` | edited | Lazy-loads the five State-PSC packs, adds a **State PSC** tab, adds a **Quiz this State** CTA that dispatches `bharatmap:start-quiz` |
| `assets/js/search.js` | rewritten | Universal search over 1,974 entries: states, districts, rivers, ranges, parks, Ramsar sites, heritage pins, world countries and blocs, with filter chips, fly-to, automatic layer switch and dossier/tooltip opening |
| `assets/js/tools.js` | extended | `toggleBlankMap(map, enabled)`, `exportOutlineMap(opts)`, `toggleBorderInspector(enabled)`; mounts its own tool rail if `index.html` has none |
| `scripts/build-data.py` | edited | Search-index builder now indexes every layer; new `--search-only` mode rebuilds the index without touching the boundary files |
| `scripts/build-borders.py` | **new** | Builds `data/meta/borders.json` (state ↔ state, state ↔ country, country ↔ country shared-border lengths) |
| `data/meta/search-index.json` | regenerated | 1,974 entries (36 states, 787 districts, 40 rivers, 17 ranges, 615 parks, 99 Ramsar, 126 heritage pins, 242 countries, 12 blocs) |
| `data/meta/borders.json` | **new** | 67 domestic neighbour pairs, 28 state↔country borders, 317 country pairs, 48 KB |
| `scripts/audit-data.py` | edited | The old "search-index length == 36 + districts" assertion is replaced by a superset check (see §5) |

Validation on this branch:

```
python3 scripts/audit-data.py     → 14 checks passed, 0 warnings, 0 failures
python3 scripts/audit-counts.py   → 4 counts match the data
```

---

## 2. `index.html` — toolbar buttons (Agent 5)

`tools.js` already mounts a working rail into `#hud-tl` (right under the existing
measure/draw segment) **only when `#btn-blank-map` does not exist**. So the site works
today with no HTML edit. If you want the buttons to live in the markup instead, add
this next to the existing study-tools segment and the JS will wire it automatically:

```html
<div class="seg icon-seg" role="group" aria-label="Mains practice tools">
  <button id="btn-blank-map" title="Blind map — hide every label"
          aria-label="Blind map" aria-pressed="false">
    <svg viewBox="0 0 24 24" width="16" height="16"><path d="M4 6h16M4 12h16M4 18h10" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-dasharray="2 3"/></svg>
  </button>
  <button id="btn-border-inspector" title="Border &amp; neighbour inspector"
          aria-label="Border and neighbour inspector" aria-pressed="false">
    <svg viewBox="0 0 24 24" width="16" height="16"><path d="M4 4h7v7H4zM13 13h7v7h-7zM11 7h2M7 11v2" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg>
  </button>
  <button id="btn-outline" title="Printable outline map" aria-label="Printable outline map">
    <svg viewBox="0 0 24 24" width="16" height="16"><path d="M7 9V4h10v5M7 18H5a2 2 0 01-2-2v-4a2 2 0 012-2h14a2 2 0 012 2v4a2 2 0 01-2 2h-2M7 14h10v6H7z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg>
  </button>
</div>
```

If you add it, delete nothing in `tools.js` — `mountToolRail()` returns early when the
buttons exist and `wireMainsTools()` binds them.

### Search box copy (recommended)

The box no longer searches only states and districts. `search.js` rewrites the
placeholder at boot, but the markup should say the same thing for no-JS readers:

```html
<input id="search" type="search"
       placeholder="Search states, districts, rivers, parks, sites…"
       autocomplete="off"
       aria-label="Search states, districts, rivers, parks, sites and countries"
       aria-expanded="false" />
```

Also update the `<meta name="description">` if you want the description to mention
universal search and the Mains tools.

### `mode-select` is missing the World option (bug in current markup)

`#mode-select` in the drawer carries four options (`explore`, `mapsplus`, `economy`,
`history`) but not `world`, so `setMode('world')` can never be reached through the
select — World is only reachable from the top-bar tab. `search.js` works around it by
clicking `.mode[data-mode="world"]`. Fixing the markup is your call:

```html
<option value="world">World</option>
```

---

## 3. `app.js` — nothing required

Agent 4 needed no hook. Two notes:

* The state dossier's **Quiz this State** button dispatches
  `window.dispatchEvent(new CustomEvent('bharatmap:start-quiz', { detail: { st_code, name } }))`.
  Agent 3's `practice.js` should listen on `window` for `bharatmap:start-quiz` and read
  `event.detail.st_code` (string, zero-padded, e.g. `'08'`, `'21'`). If no engine is
  present, the button says so in `#status` instead of failing silently.
* `tools.js` imports `layers.js` (`setVisibility`, `applyVisibility`) — no new hook needed.

---

## 4. `data/meta/provenance.json` — two derived datasets to declare

```json
"search-index": {
  "title": "Universal search index",
  "source": "Derived from this atlas's own layers: data/districts/_index.json, data/districts/*.geojson, data/themes/{rivers,ranges,parks,ramsar}.geojson, data/history/sites.json, data/world/countries.geojson, data/world/blocs.json",
  "licence": "Inherits the licence of each source layer (see those entries)",
  "retrieved": "2026-12-15",
  "vintage": "2026",
  "count_basis": "one entry per named feature; 1,974 entries",
  "limitations": "Unnamed river centrelines are not indexed. A bloc's bbox is the union of its members' boxes, not a boundary.",
  "build": "python3 scripts/build-data.py --search-only"
},
"borders": {
  "title": "Shared land borders and neighbours",
  "source": "Derived from data/india-states.geojson and data/world/countries.geojson (Natural Earth 1:50m)",
  "licence": "Inherits the licence of the two boundary files",
  "retrieved": "2026-12-15",
  "vintage": "2026",
  "count_basis": "67 domestic neighbour pairs, 28 state-to-country pairs, 317 country pairs; a pair is listed only above 1 km of shared border",
  "limitations": "Lengths are measured on the mapped boundary, not on Survey of India figures. State-to-country lengths use a ~6 km tolerance because the two datasets do not share vertices. Land borders only. Disputed areas and dependencies drawn on the world map are excluded from the lists.",
  "build": "python3 scripts/build-borders.py"
}
```

---

## 5. `scripts/audit-data.py` — one assertion changed

The old check required `len(search-index.json) == 36 + total_districts`, which cannot
hold once the index covers every layer. It is replaced by a check that nothing is
missing and that every entry can actually be used. **Already applied on this branch**;
take it or keep it, but the old assertion will fail against the new index.

```python
search = load("data/meta/search-index.json", [])
by_type = {}
for e in search:
    by_type.setdefault(e.get("type"), []).append(e)

state_index = load("data/districts/_index.json", [])
want_states = {e["name"] for e in state_index}
got_states = {e["name"] for e in by_type.get("state", [])}
missing_states = want_states - got_states
if missing_states:
    fail(f"search-index.json is missing {len(missing_states)} states/UTs")
else:
    ok(f"search-index.json carries all {len(want_states)} states/UTs")

want_districts = set()
for e in state_index:
    geo = load("data/districts/" + e["file"], {"features": []})
    for f in geo["features"]:
        want_districts.add((e["name"], f["properties"]["district"]))
got_districts = {(e.get("state"), e["name"]) for e in by_type.get("district", [])}
missing_districts = want_districts - got_districts
if missing_districts:
    fail(f"search-index.json is missing {len(missing_districts)} districts")
else:
    ok(f"search-index.json carries all {len(want_districts)} districts")

layer_keys = set(re.findall(r'data-layer="([a-z-]+)"', open(os.path.join(ROOT, "index.html"), encoding="utf-8").read()))
blind = [e for e in search if not e.get("bbox") and not e.get("center")]
if blind:
    fail(f"{len(blind)} search entries have no bbox and no centre")
stray = [e for e in search if e.get("layer") and e["layer"] not in layer_keys]
if stray:
    fail(f"{len(stray)} search entries point at a layer with no checkbox")
else:
    ok("every search entry can be flown to and every layer it names has a checkbox")
```

The docstring line `derived  the search index covers every state and district` was
updated to describe the new check.

---

## 6. Optional CSS (Agent 5) — `style.css`

`tools.js` adds `document.body.classList` `is-blind-map` while the blind map is on.
Nothing depends on it; if you want the chrome to step back during recall practice:

```css
body.is-blind-map #relief-legend,
body.is-blind-map #scalebar { opacity: .35; }
body.is-blind-map #map { filter: saturate(.25); }
```

The two cards Agent 4 creates (`#border-card`, `#outline-card`) are positioned and
styled inline from `var(--panel)`, `var(--line)`, `var(--muted)` and `var(--accent)`, so
they follow all three themes already. Move them into `style.css` if you prefer.

---

## 7. Keyboard shortcuts — proposed for Agent 5

Agent 4 added none (Agent 5 owns the shortcut map). These are free:

| Key | Action | Function |
|---|---|---|
| `B` | blind map on/off | `toggleBlankMap(app.map)` |
| `I` | border inspector on/off | `toggleBorderInspector()` |
| `P` | printable outline card | click `#btn-outline` |

`Escape` already closes both cards (handled in `tools.js`).

---

## 8. Mobile note

Both cards are `position: fixed`, `left: 50%`, `translateX(-50%)`, `width: min(420px, 100vw - 24px)`,
`bottom: 86px` — they clear the bottom HUD at 360 px width. If Agent 5 converts drawers
to bottom sheets, keep `bottom` above the sheet height.

---

## 9. How it was verified

* `python3 scripts/audit-data.py` → 14 passed, 0 failures.
* `python3 scripts/audit-counts.py` → 4 counts match.
* A headless Chromium run (puppeteer, local static server, basemap style stubbed
  because the tile host is unreachable from the build sandbox) exercised 23 checks:
  boot, index contents, chip labels, a Ramsar search → layer + tooltip, a heritage pin →
  History mode + dossier, a country → world atlas, State PSC tab + pack render + quiz
  event, no-tab for a state without a pack, blind map on/off with full restore, border
  card contents for Odisha, district search, and PNG + SVG export (blob type, size,
  3,528 paths, both reference lines, north arrow, scale bar). All 23 passed.
* The border inspector's click hit-test was stubbed with the answer the real map gives
  over Odisha, because the sandbox has no GPU compositor and therefore never rasterises
  a frame for `queryRenderedFeatures`.

---

## 10. Known limitations (stated honestly)

1. **Blind map and theme switch.** A theme change reloads the style and rebuilds the
   layers; `tools.js` re-applies the blind state on `style.load`, but a layer added
   after that moment (for example by a preset) may show a label until the button is
   pressed again.
2. **Ink on the printed sheet.** Ink strokes are re-projected from the screen, so they
   land correctly only for the camera that was on screen when they were drawn. Ink is
   optional in the export dialog.
3. **Search has no fuzzy matching.** It matches prefixes, then substrings, then the
   subtitle (e.g. a park's state) and finally a district's parent state. Misspellings
   return nothing rather than a guess.
4. **Ranges have no chip.** The eight chips are the ones the brief specifies; `range`
   entries are found through **All** and still switch the ranges layer on.
5. **Blocs have no boundary.** A bloc's bbox is the union of its members, used only to
   frame the camera; the shading itself comes from `world.setBloc()`.

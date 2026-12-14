# Agent 4 patch — universal search, State-PSC tab, and what is left in tools.js

**Owner:** Agent 4 (Panel & Tools)
**Branch that did this work:** `feat/agent-4-tasks-search-and-psc`
**Integrator:** Agent 5

This document exists so the two branches can be reconciled without a fight.
Nothing here touches `tools.js`, so the printable export and the border
inspector are still Agent 4's to build.

---

## 1. What is already done, and where

| Task | State | Where |
| --- | --- | --- |
| Universal multi-layer search with chips and fly-to | **done** | `assets/js/search.js` |
| Search index beyond states and districts | **done** | `data/meta/search-layers.json`, built by `scripts/build-search-layers.py` |
| State-PSC tab in the study panel | **done** | `assets/js/study-panel.js` |
| Quiz CTA | **done** | `assets/js/study-panel.js` |
| Blank / blind map mode | **already shipped** | `assets/js/app.js` (Agent 5), `B` shortcut and the Blank button |
| Printable outline export | **not done** | `assets/js/tools.js` — Agent 4 |
| Border & neighbour inspector | **not done** | `assets/js/tools.js` — Agent 4 |

The blank-map mode landed with the Agent 5 shell pass: `B`, or the **Blank**
button next to *Geographical*, hides every `symbol` layer on the map, remembers
which ones the user had already hidden, and re-applies itself after a theme
change. Building a second one in `tools.js` would give the atlas two switches
for one state, so `tools.js` should not re-implement it — it should only add the
printable export and the border inspector, and can call the existing button:

```js
document.getElementById('blank-toggle').click();   // toggle blind mode
document.getElementById('blank-toggle').getAttribute('aria-pressed'); // "true"|"false"
```

---

## 2. Why a second index file

`data/meta/search-index.json` is written by `scripts/build-data.py`, which
regenerates the file from scratch on every run and which Agent 4 owns. Growing
it from here would be undone by the next `build-data.py`.

So the split is:

- `data/meta/search-index.json` — states and districts only, unchanged, 823 rows,
  still produced by `build-data.py`, still the file `audit-data.py` checks.
- `data/meta/search-layers.json` — everything else, produced by
  `scripts/build-search-layers.py`.

`search.js` merges the two in the browser. If you would rather have one file,
call `build_search_layers()` from `build-data.py` and delete the second fetch —
the entry shape is documented in the file's own `_meta`.

---

## 3. `scripts/build-search-layers.py`

```bash
python3 scripts/build-search-layers.py           # write both indexes
python3 scripts/build-search-layers.py --check   # non-zero if they are stale
```

Two outputs:

- `data/meta/search-layers.json` — 1,343 entries: 602 protected areas, 242
  countries, 165 heritage sites, 81 Ramsar wetlands, 76 reserves, 40 rivers,
  37 dams, 36 places in the news, 35 passes, 17 ranges, 12 blocs.
- `data/notes/state-psc/_index.json` — the five state-PSC packs that exist on
  disk, so the study panel never offers a tab for a pack that is not there.

Coordinates are the point for a point feature and the bounding-box centre for a
line or a polygon. That is a label anchor, not a claim about where a river
"is" — the file's `_meta` says so, and the Atlas already makes the same
distinction elsewhere.

Add `--check` to CI when Agent 8's workflow lands; a stale index means a layer
was added and the search box cannot find it.

---

## 4. `search.js` — what changed

- Two chips rows worth of types collapsed into eight chips: **All · States ·
  Districts · Rivers · Nature · Heritage · News · World**.
- The 206 KB layer index is fetched on first focus, not on boot, and the query
  re-runs when it arrives.
- A hit either opens a dossier (state, district, country) or flies the camera
  and names the feature in the status pill. Country and bloc hits switch to
  World mode first through the new `app.hooks.setMode`.
- `describe()` builds the subtitle once, so the row and the pill can never
  disagree, and repeats are dropped: `Brahmaputra — River · 761 km`, not
  `River · River · 761 km`.

`app.hooks.setMode` is the one line added to `app.js` for this, next to the
existing hooks. `search.js` must not import `app.js` directly — that is a cycle.

---

## 5. `study-panel.js` — the State-PSC tab

- `initStudy()` reads `data/notes/state-psc/_index.json` once at boot
  (`app.js` calls it beside `initSearch()`).
- `openState()` adds a fourth tab only when a pack exists for that `st_code`.
  Kerala, with no pack, still gets three tabs and no empty fourth one.
- The pack itself is fetched when the tab is first opened, not when the state is
  selected — 12 KB of prose that most visits never ask for.
- Every state gets a **Quiz this State** button in the actions row, pack or no
  pack, and the pack tab carries a second one at the end of its sections.

The CTA goes through `app.hooks.startPractice` when a drill engine registers
one, and otherwise sets `#/practice?state=<st_code>&topic=<state name>`. The
Practice route already accepts those params (`router.js`, `app.js`), so the link
works today and Agent 3's engine can read `state` when it lands.

---

## 6. Styles added

All in `assets/css/style.css`, all on the existing custom properties:

```css
#search-results .head .chips { overflow-x: auto; }      /* eight chips, one row */
.study-actions button.primary { background: var(--accent); color: #fff; }
.psc-list, .psc-sources { ... }
.study-tabs { flex-wrap: nowrap; overflow-x: auto; }    /* four tabs, one row */
```

No new colour, no new font, no new theme variable.

---

## 7. Validation

```
python3 scripts/audit-data.py                 11 checks passed, 0 failures
python3 scripts/audit-counts.py               4 counts match the data
python3 scripts/build-search-layers.py --check  both indexes current
```

Headless Chromium at 1440×900:

| check | result |
| --- | --- |
| type "Brahmaputra" | 1 match, subtitle `River · 761 km` |
| click the hit | camera moves to 92.64, 26.91; pill reads `Brahmaputra — River · 761 km` |
| chip **World** with query "a" | 14 hits, every one a Country or a Bloc |
| Rajasthan, State PSC tab | 4 tabs, 6 sections, 20 items, 5 sources, quiz CTA present |
| Kerala, no pack | 3 tabs, no State PSC tab, quiz CTA still present |
| console | no errors |

Not verified here: the mode switch behind the Quiz CTA. `map.on('load')` never
fires in this sandbox — the basemap host is unreachable, and a stubbed style
loads but MapLibre still does not emit `load` — so `applyHash` never runs. The
hash itself (`#/practice?state=32&topic=Kerala`) and its parse were verified;
the switch needs one look on a real connection.

---

## 8. What is left for Agent 4 in `tools.js`

1. **Printable blank outline export.** `screenshot()` in `app.js` already writes
   a PNG of the canvas with an attribution strip; the printable version wants a
   white fill, no basemap labels, the Tropic of Cancer and the 82.5° E meridian
   drawn, a north arrow and a title block. Doing it from the existing canvas is
   cheaper than a second renderer.
2. **Border & neighbour inspector.** On a state polygon, list the states and the
   countries it touches. `data/india-states.geojson` has the geometry; a
   `turf.js`-style shared-boundary test is not needed — buffering the state's
   bbox and testing polygon intersection is enough for an exam atlas, and it
   stays inside the zero-build rule.
3. **Do not re-implement blank map.** See §1.

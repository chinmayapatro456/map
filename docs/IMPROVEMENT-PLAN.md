# Improvement plan — closing the gap to the reference draft

**Trigger.** A 1:55 screen recording of the reference atlas (bharatmap.ai.studio,
"BharatMap Pro") was reviewed frame by frame on 15 Dec 2026 and set beside the
live output of this repository. Five differences carry almost all of the
perceived gap. This file is the plan, then the record of what was built.

Where a row says **Done**, the change is in this branch and the evidence is the
screenshot or the command named beside it.

---

## What the recording shows that this atlas does not

| # | The draft does | This atlas did | Verdict |
|---|---|---|---|
| 1 | Loads, and every mode switch repaints | **Threw on load.** `app.js` imported a name (`initQuizUI`) that `quiz-ui.js` does not export, so the module graph failed and the map never initialised — no map, no layers, no mode switching | Fixed |
| 2 | Sea, neighbouring countries, a land mass to stand on | Sea and neighbours come **only** from the tile host. When `tiles.openfreemap.org` is slow, blocked or down the atlas renders as a cream wireframe: cream background, brown outlines, no water, no neighbours, no context | Fixed |
| 3 | Cool, bright atlas: white panels, blue sea, indigo accent, high-contrast active state | Warm sepia parchment throughout — panels, borders, accent and background all in one brown family, so the active tab and the map compete for attention | Fixed |
| 4 | A path at the top: `India › More Maps › Political` | A label, not a path: `National atlas · States, districts and every layer`, which never names the map that is actually painted | Fixed |
| 5 | A time scrubber at the bottom of History & Art — `‹ Indus (IVC) · 2600–1900 BCE ›` | Six collection checkboxes and an era string inside each row, with no way to walk the eras in order | Fixed |
| 6 | Minerals split into named metallic, non-metallic and atomic groups, coal blocks by category | 476 deposits and 590 critical-mineral localities drawn as two undifferentiated layers | Done |

Two things were checked before writing code and are **not** gaps:

- The tile host refusing the sandbox (`ERR_CONNECTION_CLOSED` on
  `tiles.openfreemap.org`) is a network policy here, not a defect in the repo.
  The repo's own `probeStyle` detects it correctly and falls back — item 2 is
  about what that fallback looks like, not about the probe.
- Glyph fetches from the same host also fail here, yet every label still renders
  through MapLibre's local glyph rasteriser. No font work is needed.

---

## The plan, in order of what a reader notices first

### 1. Boot — the atlas has to load (done)

`import { initQuizUI } from './quiz-ui.js'` → `import './quiz-ui.js'`.
`quiz-ui.js` publishes `app.quiz` as a side effect and has no named exports; the
named import was a hard `SyntaxError` at module-evaluation time, which takes the
whole graph down before `new maplibregl.Map(...)` is ever reached. Caught by
loading the site in headless Chromium and reading `pageerror`.

### 2. A base map the atlas owns (done)

New `assets/js/basemap.js`. Two jobs:

- **Always on, under everything:** a sea background plus land fill and coast
  stroke from `data/world/countries.geojson` (241 countries, already shipped).
  When the tile basemap loads it covers this exactly; when it does not, the
  reader still sees water, land and a coastline instead of a wireframe.
- **Only when the tile basemap is unavailable:** neighbour-country labels (built
  from the `label_x` / `label_y` the country file already carries) and sea and
  gulf names from `data/world/seas.geojson`. Adding these always would double
  every label against the basemap's own.

Re-added on every `setStyle`, so switching Light / Atlas / Dark keeps it.

### 3. Palette: from parchment to the draft's cool atlas (done)

`html[data-theme="atlas"]` retuned: sea-blue page ground, white frosted panels,
near-black ink, indigo accent, and the brown-on-brown borders replaced with a
single cool hairline. The three themes and the serif headings stay — the printed
atlas identity is deliberate — but the default now reads as a modern atlas, and
the active tab is the loudest thing in the header instead of the quietest.

### 4. Breadcrumb instead of a caption (done)

The mode marker becomes a path: `India › Maps+ › Population density`, where the
last segment is the map actually painted (`app.activeMap.title`) and falls back
to the mode's own name. Re-rendered on a `bm:activemap` event that `layers.js`
dispatches when a shade is applied, so the path never lies about what is on the
map.

### 5. Era scrubber for History & Art (done)

A bottom-centre control: `‹`, the era name and its years, `›`. It steps the six
collections in chronological order and turns the chosen one on, which is the
draft's behaviour. Ordered and dated from the `era` string each collection
already carries; `from` / `to` (signed years, BCE negative) are added to
`data/history/sites.json` so the order is data, not a constant in the code.

### 6. Commodity families behind the mining group (done)

`mineral-deposits.geojson` holds 476 deposits across 93 different `commodity`
strings — `Cu`, `Cu(Pb,Zn,Sb,Py)`, `Fe(Hematite)`, `AI (Bauxite)` (a typo in the
source). Drawn as one layer, a reader who wants copper has to hover 476 points
to find it.

`assets/js/commodity-groups.js` is the mapping, written out explicitly: 14
mineral families (metallic, non-metallic, atomic and strategic), 8 critical
mineral families, and the 5 coal-block categories. Each deposit is filed under
the commodity its own string names *first* — `Cu(Pb,Zn)` is copper with lead and
zinc, not three deposits — so the families add up to 476 and nothing is counted
twice. The strings are copied from the data, not guessed; the one record whose
code matches nothing (`Ma`, Kerala) is left unfiled and appears only under the
parent layer.

The drawer shows them as sub-headed rows under the existing parent, and the
mechanism is the one the four highway classes already use: one source, one
layer, one MapLibre filter, no second fetch. The parent row means "everything";
ticking a family narrows to it. 27 new switches, 62 in all.

---

## How each change was checked

| Check | Command |
|---|---|
| The page throws nothing on load | headless Chromium, `pageerror` / `console.error` collected |
| Every mode renders | screenshots of Explore, Maps+, Economy, History & Art, World |
| Named imports all resolve | a static scan of every `import { … }` against every module's exports |
| Data still valid, and every new switch wired in both `index.html` and `state.js` | `node scripts/validate.mjs` |
| Nothing regressed in the suite | `npx playwright test` where the browser is available |

## What this pass deliberately did not touch

- **Data.** No figure, boundary or note was changed. Item 6 adds no data: it
  reads the `commodity` and `category` strings the sources already carry.
- **The layer taxonomy.** The draft's nested sub-cards are prettier than the
  current flat rows, but the current rows already carry `n/m` counters, a master
  toggle and a filter box; restyling them is polish, not parity.
- **The basemap provider.** Still OpenFreeMap. Item 2 means a provider outage
  degrades to a real map rather than to a wireframe, but does not remove the
  dependency.

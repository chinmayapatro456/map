# Build 20 — the 2D engine, the drawer, and the numbers

Build 20 answers the audit of 18 December 2026 (build 19) in severity order. This
file records what changed, why, how it was verified, and what is still open. It
is the honest ledger, not a sales page: three findings in the audit were already
fixed before this build and are listed as such.

## 1. The WebGL2 lock-out (audit chapter 3) — fixed

**What was wrong.** `new maplibregl.Map()` sat in the middle of `bootOnce()`,
after the basemap probe and before `wireUI()`. On any browser without WebGL2 the
constructor throws, `bootOnce()` rejects, and everything below it never ran: the
header menus, the Thematic Atlas, Practice, the study dossiers, the router, the
search box. A school-lab machine or a software-rendered VM got a red banner and a
dead page — including the 443-question Practice engine, which needs no GPU at all.

**What changed.**

1. **The shell boots first.** `initShellUI()` — `wireUI()`, the world panel, the
   guide, the tools, the accessibility layer, the service worker and the scale
   bar — now runs before any renderer is created. The map is one component, not
   the front door to the other nineteen modules.
2. **A capability guard.** `webgl2Available()` (in `assets/js/fallback-map.js`)
   creates a throwaway `webgl2` context and reports whether it worked. The
   MapLibre constructor is only reached when the answer is yes, and it is also
   wrapped in a `try`, because a driver can hand out a context and still refuse
   to draw with it.
3. **A 2D engine.** `assets/js/fallback-map.js` is a dependency-free canvas
   renderer that implements the part of the MapLibre API this app uses:
   GeoJSON sources; `fill`, `line`, `circle`, `symbol` and `background` layers;
   paint and layout properties including a subset of MapLibre expressions
   (`match`, `case`, `step`, `interpolate`, `coalesce`, comparisons, string
   helpers); legacy and expression filters; `on`/`off`/`once`, including
   layer-scoped `on('click', 'states-fill', fn)`; `project`/`unproject`;
   `fitBounds`/`flyTo`/`jumpTo`/`zoomIn`/`zoomOut`; and hit-testing for
   `queryRenderedFeatures`. Pan, wheel zoom, pinch zoom, hover and click all work.
   Unknown methods resolve to a quiet no-op instead of a `TypeError`.
4. **One code path.** `createEngine()` returns either engine, and every module
   below reads `app.map` and cannot tell which it got. `html[data-engine="2d"]`
   hides the two controls that need a GPU (3D relief, the globe) and a small
   "2D view" badge sits in the corner of the map.

**Verified.** `tests/fallback.spec.mjs` boots the site in Chromium with
`--disable-3d-apis --disable-webgl --disable-webgl2` and asserts: engine is 2d,
the canvas is present, all 36 states load, the Thematic menu opens, Practice
opens, a state opened from search shows its dossier, a Maps+ series paints and
names itself in the legend, and the console is clean.

**What degrades, and says so.** Tiles, glyphs, hillshade, terrain and the 3D globe
are not drawn in 2D. Labels are drawn with the browser's own font rather than the
basemap's glyphs, and colour ramps that interpolate between two colours snap to
the nearer stop.

## 2. The layer drawer clipped its own controls (chapter 2) — fixed

The preset rail was a `nowrap` scroll strip under a fade mask inside a 300 px
drawer, so five of the nine presets sat off-screen and "Ecology" read as "Eco…".
Section headers were cut to "POLITICAL GEOGRAP…" by an ellipsis. The rail now
wraps onto two rows, the drawer is 320 px, and group titles take a second line
instead of being clipped. No control is hidden behind a scroll any more.

## 3. The dock on a desktop (chapter 2) — partly fixed, deliberately

The audit asked for the dock to be hidden above 900 px. It is the only entry
point to Measure, Draw notes and the layer drawer's collapsed state, so hiding it
would trade a cosmetic win for three lost controls. Above 900 px it is now an
icon-only rail — same controls, a third of the height, out of the legend's way.
If the dock is ever removed, those three controls need a home in the header first.

## 4. The error overlay z-index (chapter 2) — already fixed before this build

`#boot-error` sits at `z-index: 70`; the dock is 24. The banner is above it. No
change was needed.

## 5. The numbers the interface states (chapter 4, chapter 10) — fixed

Three counts in the copy disagreed with the data:

| Where | Said | Data says |
|---|---|---|
| Thematic Atlas menu, Maps+ | 18 generated topic maps | 16 |
| Guide, "In numbers" | 35 thematic maps | 37 |
| Guide, "In numbers" | 37 topic maps (correct) | 37 |

`syncModeMenuCounts()` in `app.js` now derives the Maps+, Economy and History
sub-labels from `data/meta/catalog.json` and `data/history/sites.json` on every
boot, so a map that ships — or is parked as unavailable — cannot leave the menu
claiming a number the register no longer holds. The static text in `index.html`
(the no-JS fallback) was corrected to match.

Two further internal mismatches from the audit were checked and are already
consistent: the World drawer says seventeen blocs and `data/world/blocs.json`
holds 17; the layer register, `provenance.json` and the credits page agree.

## 6. Two defects found while doing the above — fixed

* **The accessibility and PWA layers never initialised.** `initA11y` and
  `initPWA` were imported by `app.js` and never called, so the skip link, the
  keyboard map, the colour-blind toggle, the "install app" button and the offline
  worker were all dead code. Both are now called from `initShellUI()`.
* **The UPSC overlay suite lost its bind.** `wireUI()` calls `loadUpscLayers()`,
  which binds the overlay module to `app.map`. Because the shell now boots before
  the engine, that first call has no map: the function returns, the `load`
  handler calls it again once the map exists, and a guard makes sure the module
  binds exactly once.
* **A 404 on every page load.** `quiz.js` asked for `data/meta/questions.seed.json`,
  a file that was never shipped. Removed from the list; `questions.json` is the
  register.

## 7. Cache and versioning

* `sw.js` cache version bumped `v28` → `v29`, and `assets/js/fallback-map.js`
  added to the precached shell, so returning readers get the new engine rather
  than a cached build-19 `app.js`.
* `app.js?v=18` → `v=19` in `index.html`.
* `BUILD` in `config.js` and the drawer's build stamp now read build 20,
  18 December 2026.

## 8. Still open — the data half of the audit

The blueprint's chapters 5–9 are data work, not code work, and none of it is in
this build. Every one of these needs an authoritative download, a vintage and a
licence recorded in `data/meta/provenance.json`; inventing a polygon or a number
to close a gap would be worse than the gap.

| Gap | Count | What it needs |
|---|---|---|
| Catalog maps marked `unavailable` | 12 | Köppen (Beck et al. 2023), geology, temperature/pressure, winds, humidity, biogeographic zones, drainage basins, hazards, forest types, 1947/1956 boundaries (CShapes 2.0), cash crops, industries |
| Economy maps | 19 live of 55+ target | State-level series from MoSPI, data.gov.in and the line ministries |
| History eras with no mapped sites | 20 of 25 | Site coordinates per era, plus empire polygons |
| World layers | 7 physical of 29 | Open-data downloads and a World Bank refresh of the 2019 GDP/population vintage |
| District study notes | 637 of 788 districts | Editorial: the notes are written, not scraped |
| Hindi interface | 0 translations | `assets/js/i18n.js` exists; the string table does not |
| Ramsar sites | 99 in the layer | The 103-site official list, with a source for the four missing entries |

`data-collection-runbook.md` (supplied with the audit) is the right instrument for
these: it already fixes the `st_code` join keys, the clipping rule, the payload
budget and the three-file registration step.

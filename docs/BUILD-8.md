# Build 8 — Sprint 1 and Sprint 2 of the BharatMap Pro parity audit

**Date:** 15 December 2026
**Scope:** the two sprints this build took on, what shipped, and what was deliberately
left out because the data to do it honestly is not in this repository.

The parity audit (`bharatmap_pro_feature_parity_blueprint.md`) lists five sprints. The
Hindi interface suggested for Sprint 5 was excluded on request; Sprint 3 (the 40+ map
Economy pack), Sprint 4 (the 25-era history timeline) and the rest of Sprint 5 (World
29 layers, 8 exam presets, 24 country dossiers) are not in this build.

---

## Sprint 1 — the bugs and the shell

| Item | What was wrong | What changed |
|---|---|---|
| **Quiz this State** | The button dispatched a `bharatmap:start-quiz` event that nothing listened for, then waited 900 ms and apologised in the status bar. | `practice.js` exports `startForState(code)`, which builds a drill from every question answered by that state or one of its districts. The study panel calls it through `app.hooks.quizState`, which closes the drawer and switches to Practice. |
| **MCQ shuffle** | All 26 four-choice questions carried the correct answer in slot 1, and the view rendered `q.choices` as shipped. | `dealChoices()` deals a fresh order per question, stored on the session (`session.order`), so a retry deals again and the 1–4 keyboard keys follow what is on screen. |
| **Country ISO scoring** | A country question is asked as a typed answer, and it was scored against `labelFor(iso3)` — which returned `IDN` because the country-name table was only ever loaded inside a function nobody called. Every one of the 19 country questions was unanswerable. | `ensureWorldNames()` loads `data/world/countries.geojson` once, and a typed country answer is matched against the country's name. Verified in a browser: typing anything for "which country is both a continent and a country" now answers "Not quite — the answer is Australia." |
| **A drill that opens on a typed or four-choice question** | Found while testing the shuffle: `prepareQuestion()` returned before `render()` for every question type except a map click, so a session that started on one showed the start screen with the drill running behind it. | `prepareQuestion()` now renders for every type; only the map-shaping work is conditional. |
| **SW cache split** | The shell and the data already had separate caches, but the shell list pinned `app.js?v=6` and `style.css?v=6` while the build was 7, and new modules were never added. | `VERSION` is `v8`, the stale `?v=` queries are gone (the cache version now does that job), and `borders.json` joined the precache list. |
| **Pan lock** | Leaving Notes mode re-enabled every interaction handler unconditionally, including ones the reader had turned off, and threw on handlers MapLibre had not built. | `lockMap()` records which handlers were enabled before the lock and restores exactly those; `touchPitch`, `pitchWithRotate` and `cooperativeGestures` are covered. |
| **Notes `#dock` overlap** | `body.is-notes-mode` hid the top bar, the drawers and the HUD corners — but not `#dock`, which sat on top of the pen controls. | `#dock` is in the rule. The notes bar also gained a continuous 1–24 px stroke slider (replacing four fixed sizes as the only choice) and a chevron that folds the bar to a single pill. |
| **Blank map dedup** | Two implementations existed: `setBlankMap` in `app.js` (symbol layers only) and `toggleBlankMap` in `tools.js` (symbol layers **and** thematic fills), with two different button ids. The weaker one ran, so a blind map kept its choropleth. | `tools.js` owns the behaviour; `app.js` owns the button, the status line and the `app.blank` flag. One implementation, one button id list. |
| **Search coverage** | The index held states, districts, rivers, ranges, parks, Ramsar sites, heritage pins, countries and blocs — and none of the 481-odd features in the seven UPSC overlays, so "Nathu La", "Hirakud" and "Kaziranga" found nothing. | `scripts/build-data.py` now indexes the UPSC overlays and the Sprint-2 layers: 2,392 entries. `search.js` gained chips for peaks and cities, switches an UPSC overlay on through its own checkbox, and flies to a centre when a feature has no bbox. |

## Sprint 1 — the drawer and the study panel

* **Collapsible groups.** Every Explore group is now a disclosure with a master *All*
  switch and a live `on/total` count (`3/5` on a fresh load). The open/closed choice is
  remembered per browser, and the drawer head carries an Expand/Collapse-all control.
  A filter that matches inside a closed group opens it, because a hidden match inside a
  closed disclosure looks like no match.
* **Eight presets.** Physical, Political, Ecology, Wetlands & UNESCO, Roads & borders,
  UPSC high-yield, Grids, Clear. Each names every layer key, on or off, so picking one
  leaves the map in a known state instead of layering onto the last one.
* **Border States card.** `data/meta/borders.json` already carried the shared length of
  every state pair; it was read only by the Border Inspector. The state dossier now
  lists its neighbours with the mapped km, and its international borders separately.
* **Historical significance.** A two-sentence historical orientation for all 36 states
  and UTs in `data/notes/states-notes.json`, with the basis recorded in `_meta`.
* **Constituent districts grid.** The dossier lists every district in the state as a
  clickable grid with the count in the card title.
* **District hover card.** Hovering a district on the map names it in a card at the
  bottom right — name, state, code and the first study note — instead of a popup under
  the pointer that covered the neighbouring districts.

## Sprint 2 — Explore layers

Six new overlays, every geometry from a published file, all built by
`scripts/build-parity-layers.py`:

| Layer | Features | Source |
|---|---|---|
| Major cities | 100 | Natural Earth 1:10m populated places, top 100 by `pop_max` |
| Peaks | 49 | Natural Earth 1:10m elevation points (10) + the Wikipedia summit table (39) |
| Physiographic zones | 10 | Natural Earth 1:10m geography regions, clipped to this atlas's outline |
| Seas, gulfs & straits | 10 | Natural Earth 1:10m marine polygons |
| International borders | 6 | Derived here from this atlas's outline against Natural Earth 1:50m countries; lengths from `borders.json` |
| Coastline | 36 segments | Natural Earth 1:10m coastline |

Plus the parks split (one MoEFCC file, two switches, filtered by `category` — no second
download), and the reference-overlay strip in the Maps+, Economy and History drawers.

## Sprint 2 — Maps+

* **Annual rainfall normals** is live: 35 of 36 states and UTs, IMD long-term normals as
  compiled by FactoData. This is a secondary compilation; the note on the map says so,
  says the averaging period is not stated in it, and gives IMD's own 1971–2020 national
  annual normal (1,160.1 mm) for scale.
* **Forest cover moved to ISFR 2023** for both `%` and `km²`, from the ISFR 2023 annexure
  in the Rajya Sabha reply of 6 February 2025. The state values sum to 7,15,342.61 km²,
  the published national total, and `audit-counts.py` checks that. Percentages are
  computed here against the geographical area printed in the same table; the two UTs
  whose area the table merges (Jammu and Kashmir, Ladakh) use the areas ISFR applies to
  them, and the map note says which.

## What this build did **not** do, and why

These were in the audit's Sprint 2 list. None is bundled, because bundling it would mean
drawing a map this repository cannot source — the same reason `categories.json` is still
empty.

| Item | Why not |
|---|---|
| Köppen climate regions | Beck et al. (2023) is a 1 km raster under CC BY 4.0; there is no raster-to-polygon build step here, and hand-drawing climate polygons would be a guess. |
| Soil distribution | The national soil-order map (NBSS&LUP) is published as raster and print, not as open vector. |
| NCERT forest types (Champion & Seth) | A textual regional classification: it needs a hand-built polygon set with a citation per type. |
| Grasslands (Banni, Shola, Terai-Duar…) | No open vector source. |
| Major lakes (60+) | Natural Earth 1:10m carries only 12 water bodies inside India (mostly reservoirs) — Chilika, Wular and Sambhar are not in it — and a 60-lake table with coordinates has no verifiable open source in this build. |
| GQ / NS-EW corridors, Bharatmala, state highways | MoRTH publishes the highway network (already shipped) but not corridor alignments as open vector data; a schematic line would be a drawn map, not a sourced one. |
| Inter-links (ILR) and canals | Same: project alignments are not published as open vector data. |
| Ramsar 99 → 103 | The four newest designations have no coordinates in the shipped snapshot; the count is already labelled "99 mapped of 103 designated" rather than presented as the national total. |
| District HQ in the hover card | `data/districts/*.geojson` carries name, `dt_code` and state only. The card shows the state, the code and the district's first study note instead of an HQ field this atlas does not have. |

Every one of these is recorded with `status: "roadmap"` or a note in
`data/meta/provenance.json` / `data/meta/catalog.json`, so the gap is visible in the
Data & sources modal rather than hidden.

## Checks run on this build

```
python3 scripts/audit-data.py     14 checks passed, 0 failures
python3 scripts/audit-counts.py   11 counts match the data
```

Both audit scripts were extended: `audit-counts.py` now knows the parks split and the
five new layers with a count tag, and `audit-data.py` accepts a search entry that points
at an UPSC overlay (whose rows are generated at runtime) as well as at an Explore
checkbox.

A headless-browser pass (Chrome, local static server, a stub basemap style so the tile
host is not needed) confirmed, with no console errors:

* the atlas boots and the nine group counts render (`3/5, 0/3, 0/2, 0/2, 0/2, 0/2, 0/1, 0/7, 0/3`);
* the Physical preset sets its layers and the counts follow; the relief group's master
  switch turns both of its layers on (`2/2`); a group folds and unfolds;
* searching "Odisha" and picking the result opens the dossier with the Border States
  card, Historical significance, and 30 district buttons;
* "Quiz this State" on Odisha starts a 12-question drill;
* the Maps+ drawer renders its nine rows and the reference strip, and picking rainfall
  paints it with the legend reading `464 · 1,147 · 1,960 · 3,837 mm`;
* a reference-strip button switches the Explore drawer's own checkbox on;
* Notes mode hides `#dock`, the 1–24 px slider sets 11 px, and the bar folds;
* the blank map survives being toggled three times and restores cleanly;
* a four-choice drill deals a different order every question, and a country question is
  answered by name.

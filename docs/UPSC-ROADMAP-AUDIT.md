# UPSC roadmap audit and phased plan

An audit of *Consolidated Atlas Development Recommendations* (8 pages, 10 sections)
against what **bharat-map** actually ships, plus a plan that respects what can be
built from real, licensable data.

- **Audited:** `main` at `b135564`, 283 tracked files, 12.4 MB of data.
- **Method:** every layer file, layer toggle, mode and JS module in the repository
  was listed and read; each roadmap bullet was matched to a shipped file or marked
  missing. Data-source claims were checked against the sources' own published terms,
  not from memory.
- **Rule applied:** nothing in this plan asks for a layer to be drawn by hand. A
  layer ships only with a real dataset and a recorded licence.

---

## 1. Headline

**Roughly a third of the roadmap is already built, and the document understates it.**
The atlas is not a layer collection waiting to be started; it is a working atlas with
17,755 mapped features, a 5,205-entry search index, 443 practice questions, a study
dossier for all 36 states and UTs, a blank-map challenge, an outline-map exporter and
a 58-layer provenance register.

The real gaps are narrower and more specific than the roadmap implies:

| Area | Reality |
|---|---|
| Places in News | **Largely built.** 36 curated, dated, source-linked entries already wired as a layer. The document calls this the single strongest addition; it exists and needs finishing, not starting. |
| World physical geography | **Mostly built.** Plates, ocean currents, trenches, seas, straits, deserts, islands, peaks, rivers, lakes. |
| India physical geography | **The genuine hole.** No soils, no geology, no climate/rainfall classification, no river-basin polygons, no groundwater. |
| Agriculture | **Almost entirely missing.** Crop belts, agro-climatic regions and agro-ecological regions do not exist. Only state-level rice/wheat/coal/oil choropleths. |
| Disaster geography | **Almost entirely missing.** No flood, drought, cyclone, landslide, GLOF or coastal-vulnerability layers. |
| History & Art mode | **Shipped.** 126 historical sites across heritage collections (IVC, eras), rendered from data by `thematic.renderHistoryPanel`. The empty `history/` folder is not a gap — unlike `explore/` and `economy/`, this mode has no static pages. |

The single biggest constraint is not effort. It is **licensing**, and the document's
own data-source table would, taken literally, put the repository in breach of the
terms of its first-recommended source. Section 4 covers this.

---

## 2. India atlas: coverage against the roadmap

Status key: **Shipped** = usable layer today · **Partial** = related data exists but
not the thing asked for · **Missing** = nothing in the repository.

### A. Physical and geological geography

| Roadmap item | Status | Evidence |
|---|---|---|
| Soil distribution (alluvial, black, red, laterite, arid, forest, mountain) | **Missing** | No soil file. `data/meta/categories.json` reserves a `soil` series and leaves it empty rather than guessed. |
| Geological formations and rock systems | **Missing** | No geology layer. GSI material is used only for minerals. |
| Seismic zones | **Shipped (state level)** | `seismic_zone` series filled for all 36 states/UTs in `categories.json`; catalogued in `data/meta/catalog.json` with a PIB/BIS provenance note. |
| Major faults, historical epicentres | **Missing** | No point layer of earthquakes. |
| Köppen classification, rainfall zones, mean temperature | **Missing** | No climate layer of any kind. |
| River basins, sub-basins, watersheds | **Missing** | `rivers.geojson` carries centrelines (89 features); no basin polygons. |
| Aquifers and groundwater stress | **Missing** | Nothing. |
| Arid and semi-arid regions, desertification | **Partial** | `physiography-zones.geojson` names the Thar and similar regions; `deserts.geojson` covers the world. No desertification layer. |

### B. Agriculture and rural geography

| Roadmap item | Status | Evidence |
|---|---|---|
| Planning Commission 15 agro-climatic regions; ICAR/NBSS&LUP agro-ecological regions | **Missing** | Nothing. |
| Crop belts (rice, wheat, cotton, sugarcane, jute, millets, pulses, oilseeds, tea, coffee) | **Partial** | State-level choropleths only: `economy/rice-production`, `economy/wheat-production`. No crop-belt geometry. |
| Irrigation: canal, tank, groundwater; command areas | **Partial** | `dams.geojson` (points). No canals, no command areas. |
| Dams and reservoirs | **Shipped** | `dams.geojson`, wired as a UPSC layer. |
| Crop diversification, mandis, livestock | **Missing** | Nothing. |
| Fisheries, aquaculture | **Missing** | Nothing (ports exist, fisheries do not). |

### C. Environment and biodiversity

| Roadmap item | Status | Evidence |
|---|---|---|
| Tiger reserves with core and buffer areas | **Partial** | `tiger-reserves.geojson` — one point per reserve, not its boundary (stated in `docs/LAYER-NOTES.md`). |
| Elephant reserves and corridors | **Missing** | Nothing. |
| Biosphere reserves with zones | **Partial** | `biosphere-reserves.geojson` as points. |
| Biodiversity hotspots, important bird areas | **Missing** | Nothing. |
| Mangroves, coral reefs, seagrass | **Missing** | Mentioned in notes text only; no layer. |
| Wetlands | **Shipped** | `ramsar.geojson` (99 sites) and `lakes.geojson` (56). |
| Forest-cover classes | **Partial** | `mapsplus/forest-cover-km2` and `forest-cover-pct` — state choropleths, not spatial classes. |
| Forest-fire hotspots, land degradation | **Missing** | Nothing. |
| Coastal erosion, glacier retreat | **Partial** | `glaciers.geojson` (344 features), `coastline.geojson`. No change-over-time data. |
| Wildlife corridors | **Missing** | Nothing. |

### D. Economic and infrastructure geography

| Roadmap item | Status | Evidence |
|---|---|---|
| Industrial locations (steel, textiles, aluminium, cement, fertiliser, automobiles, electronics) | **Missing** | Nothing. |
| Coalfields and coal blocks | **Shipped** | `coalfields.geojson`, `coal-blocks.geojson` (1,060 blocks). |
| Oil and gas blocks | **Shipped** | `hydrocarbon-blocks.geojson`. |
| Refineries, pipelines, renewable-energy parks | **Missing** | Nothing. |
| Critical minerals | **Shipped** | `critical-minerals.geojson`, `mineral-deposits.geojson`. |
| Ports and inland waterways | **Shipped** | `ports-waterways.geojson`. |
| Railways, highways, airports | **Shipped** | `railways.geojson`, `highways.geojson`, `airports.geojson`. |
| Industrial corridors, SEZs, dedicated freight corridors | **Missing** | Nothing. |
| Nuclear power stations | **Missing** | Nothing. |
| Industry-to-raw-material linkage | **Missing** | Nothing. |

### E. Human and social geography

| Roadmap item | Status | Evidence |
|---|---|---|
| Population density and urbanisation | **Shipped** | `mapsplus/density-2011`, `mapsplus/population-2011`, `urban-areas.geojson` (671), `major-cities.geojson` (100). |
| Sex ratio, literacy | **Shipped** | `economy/sex-ratio-2011`, `economy/literacy-2011`. |
| Population growth | **Missing** | Single-year snapshots only. |
| ST/SC concentration, tribal regions | **Missing** | Nothing. |
| Language distribution, migration, settlement patterns | **Missing** | Nothing. |
| Aspirational districts and development indicators | **Missing** | Nothing. |
| State study dossiers | **Shipped** | `data/notes/states-notes.json` — all 36 states/UTs with capital, zone, drainage, forest, heritage, exam notes, history. |

### F. Disaster and climate geography

| Roadmap item | Status | Evidence |
|---|---|---|
| Flood- and drought-prone regions | **Missing** | Nothing. |
| Heatwave hotspots | **Missing** | Nothing. |
| Historical cyclone tracks | **Missing** | Nothing. |
| Landslide susceptibility | **Missing** | Nothing. |
| Earthquake epicentres | **Missing** | Only the state-level zone series (see A). |
| Tsunami-vulnerable coasts, GLOF, fire hotspots | **Missing** | Nothing. |
| Coastal vulnerability, erosion, inundation, sea-level exposure | **Partial** | `coastline.geojson`, `maritime-zones.geojson` — geometry, not vulnerability. |
| Industrial hazard locations | **Missing** | Nothing. |

---

## 3. World atlas: coverage against the roadmap

### A. Physical and geological

| Roadmap item | Status | Evidence |
|---|---|---|
| Tectonic plates and boundary types | **Shipped** | `plates.geojson`, 241 segments from PB2002, each carrying `name` (e.g. `EU-AF`) and `kind`. |
| Global earthquake belts | **Missing** | Nothing. |
| Mountain systems, plateaus, plains | **Partial** | `peaks.geojson`, `physical.geojson`. Named systems not enumerated. |
| Köppen zones, vegetation, grasslands, deserts | **Partial** | `deserts.geojson` (34), `physical.geojson`. No Köppen, no grasslands. |
| Ocean currents | **Shipped** | `currents.json` (20, schematic paths drawn for this atlas — recorded as such in `docs/WORLD-NOTES.md`). |
| Ocean-floor relief, ridges, trenches, shelves | **Partial** | `deeps.geojson` (trenches). No ridges or shelves. |
| River basins, glacial regions, permafrost, coral reefs | **Partial** | `rivers.geojson`, `lakes.geojson`. No basins, permafrost or coral. |

### B. Political and geopolitical

| Roadmap item | Status | Evidence |
|---|---|---|
| Countries and boundaries | **Shipped** | `countries.geojson` (241), `international-borders.geojson`. |
| Disputed territories and claims | **Missing** | Nothing as data. |
| Landlocked countries, enclaves, dependencies | **Missing** | Nothing as data. |
| EEZs, continental shelves, maritime boundaries | **Partial** | `maritime-zones.geojson` (India-centric). No global EEZ. |
| Trade blocs, international organisations | **Partial** | `blocs.json` (12). |
| Geopolitical flashpoints with explanations | **Partial** | Covered case-by-case inside `places-in-news.json`; no dedicated layer. |

### C. Economic and resource

| Roadmap item | Status | Evidence |
|---|---|---|
| Oil, gas, coal regions | **Partial** | India only (`hydrocarbon-blocks`, `coalfields`). |
| Critical minerals globally | **Partial** | India only (`critical-minerals`). |
| Agricultural belts | **Missing** | Nothing. |
| Industrial regions, financial centres | **Missing** | Nothing. |
| Ports, shipping routes, energy corridors | **Partial** | `straits.geojson` (73 features), `seas.geojson` (199 features). |
| Strategic chokepoints | **Shipped** | `straits.geojson` + `straits.json`. |
| Global fishing grounds | **Missing** | Nothing. |

### D. Environmental and human

| Roadmap item | Status | Evidence |
|---|---|---|
| Biodiversity hotspots, rainforests, mangroves, coral reefs | **Missing** | Nothing. |
| IBAs, migratory routes, deforestation, wildfire | **Missing** | Nothing. |
| Climate vulnerability, sea-level rise, Arctic sea ice | **Missing** | Nothing. |
| Population, HDI, indicators | **Shipped** | `indicators.json`, `hdi.json`, `blocs.json` with world choropleths. |
| Megacities, migration, refugee regions, language families | **Partial** | `major-cities`. Nothing on migration or language. |
| Food insecurity, tourism | **Missing** | Nothing. |

**The document's data-freshness warning is already recorded in the repo.** The world
population and GDP shading is flagged for review, and each layer's vintage is held in
`data/meta/provenance.json` (`as_of`, `vintage`, `retrieved`). The gap is not the
register; it is that the shaded world indicators are single-vintage snapshots.

---

## 4. Places in News: mostly done, and better than the document assumes

The document calls this "the strongest single addition for UPSC Prelims". It already
exists:

- `data/themes/places-in-news.json` — **36 curated places**, dated 2017–2025,
  each with `fid`, `name`, `country`, `region`, `lat`, `lon`, `date`, `category`,
  `news_summary`, `syllabus_link`, `source`, `verified` and `coord_note`.
- Wired as a real layer through `assets/js/upsc-layers.js` (key `places-in-news`).

Against the document's "location card" specification:

| Required field | Present? |
|---|---|
| Name, coordinates, country/state | Yes |
| Neighbouring countries | No |
| Nearby rivers, seas, mountains, borders | No |
| Why it is in the news, source-linked | Yes (`news_summary` + `source`) |
| Strategic/economic/environmental significance | Partly, inside `news_summary` |
| Prelims facts and a Mains explanation | Partly (`syllabus_link`) |
| Related map locations, last-updated date | No / partly |

Two things need doing, and neither is a rebuild:

1. **Consolidate.** A second dataset, `data/news/pins.json`, holds 7 different pins and
   is imported by `assets/js/news.js` — which only `assets/js/study.js` imports, and
   `study.js` is not wired into the running app. Two half-live news datasets is a
   correctness risk: one gets updated and the other silently rots.
2. **Filter.** There is no way to filter the 36 places by month, year, country or
   feature type. That is a small addition to the existing search index.

---

## 5. Learning tools: what exists

| Roadmap feature | Status | Evidence |
|---|---|---|
| Blank Map Challenge | **Shipped** | `tools.js` — `toggleBlankMap`, `peekBlank`, `blankMapOn`. |
| Map practice and quizzes | **Shipped** | `quiz.js` + `quiz-ui.js` + 443 questions keyed on codes, with a 0/1/3/7/14-day review ladder, ordering and pair-counting drills, and UPSC +2 / −0.66 marking. |
| Downloadable maps | **Shipped** | `export.js` (`png`, `resultCard`) and `tools.js` (`exportOutlineMap`). |
| Layer stacking | **Shipped** | 29 India toggles, 7 world toggles, plus `thematic.js` presets. |
| Layer comparison (two layers side by side) | **Partial** | Layers can be stacked; there is no compare view. |
| Smart revision and bookmarks | **Partial** | Attempts and the wrong-answer queue exist; user bookmarks do not. |
| Cross-section / elevation profile | **Missing** | 3D terrain and hillshade exist (AWS terrarium DEM); no profile tool. |
| PYQ Map Explorer | **Missing** | `questions.json` records `exam` and `tags` but the file's own `_meta` states there is deliberately **no `pyq` field**. |
| Historical map / time slider | **Missing** | The History & Art mode holds 126 dated sites, but nothing shows the same layer at two dates. A slider needs repeat vintages, which the repository has for almost nothing. |

---

## 6. The constraint the document does not account for: licensing

This is the most important finding in the audit.

### Bhuvan / NRSC

Bhuvan is the document's first-recommended source (land use, geomorphology, flood
hazards, water bodies). Its own terms of service say the opposite of what a public
GitHub Pages atlas needs:

- content is "provided for viewing purposes only";
- you "must not copy, translate, modify, or make derivative works of the content";
- you "must not redistribute, sublicense, rent, publish, sell ... or otherwise make the
  content available to third parties";
- you must not permit "mass downloads or bulk feeds";
- content sourced from third parties — including **NBSS&LUP**, Survey of India and the
  Census Commissioner — carries those parties' copyright and needs their permission.

Converting a Bhuvan layer into a GeoJSON file in a public repository is exactly the
act those terms prohibit. **No Bhuvan-derived layer should ship without written
authorisation from NRSC/ISRO.**

### GODL-India (data.gov.in)

The Open Government Data Platform's Government Open Data License is the opposite:
a worldwide, royalty-free, non-exclusive licence to "use, adapt, publish (either in
original, or in adapted and/or derivative forms) ... and create derivative works", for
commercial and non-commercial use, conditional on an attribution statement naming the
provider, year, dataset, repository, version and URL.

**Datasets published on data.gov.in under GODL are usable.** That is the lane the
atlas should stay in.

### What the repository already does right

The existing 58-layer register shows a working licence discipline — the atlas already
sources Survey of India and GSI material under **GoI Open Data Licence**, and
DataMeet-redistributed **GSI/NGDR CC0** data. It has not needed Bhuvan to get this far.
Any new layer should meet the same bar: a named source, a recorded licence, a vintage
and stated limitations, or it does not ship.

---

## 7. Source assessment

Reachability was tested from this build environment. "Licence" records what the
source's own published terms say, and is marked unverified where this pass did not
read them.

| Source | Reachable here | Licence position | Verdict |
|---|---|---|---|
| **data.gov.in** (OGD platform) | Yes | **GODL-India** — reuse and republication with attribution | **Primary lane.** Use first. |
| **GSI** (Geological Survey of India) | Yes | CC0-1.0 via NGDR/DataMeet for the mineral data already used | Good for geology and minerals |
| **Survey of India** | Yes | GoI Open Data Licence per existing register entries | Usable, keep attribution |
| **Census of India** | Yes | Unverified in this pass; the atlas already republishes Census-derived 2011 indicators | Usable, verify per table |
| **India-WRIS** | Yes | Unverified in this pass | Worth a licence read before use |
| **IMD** | Yes | Unverified in this pass | Worth a licence read before use |
| **MoEFCC / ENVIS** | Yes | Unverified in this pass | Worth a licence read before use |
| **NBSS&LUP** (soils, agro-ecological) | **No** — blocked here | Bhuvan terms state NBSS&LUP content is third-party copyright | **Written permission required** |
| **Bhuvan / NRSC** | Yes | **Forbids derivatives and redistribution** | **Do not use for republished layers** |
| **UNESCO** | **No** — blocked here | Existing entry records UNESCO terms of use | Verify per dataset |
| **Smithsonian GVP** | **No** — blocked here | Existing entry: free to use with attribution | Fine, needs a re-check |
| **Natural Earth** | Site blocked; data reachable via GitHub | Public domain (CC0) | Fine — already in use |
| **PB2002 plate model** | Via repository copy | ODC-By 1.0 | Fine — already in use |

The practical consequence: **the two sources the roadmap leans on hardest for India
physical and agricultural geography — Bhuvan and NBSS&LUP — are the two that cannot be
used without permission.** Soils and agro-ecological regions cannot be built from the
recommended sources as things stand. Plan around that instead of discovering it at
build time.

---

## 8. Revised phased plan

The document's phases are ordered by subject. This one is ordered by *what can actually
be shipped*, and it puts the two blocked subjects where they can be unblocked by a
licence request rather than at the head of the queue.

Effort is sized in focused working sessions: **S** = 1, **M** = 2–3, **L** = 4+.

### Phase 0 — Consolidate what the merges left behind (S)

Do this before adding anything.

1. **One news dataset.** Retire `data/news/pins.json` or merge its 7 pins into
   `places-in-news.json`; either delete `assets/js/news.js` or wire it deliberately.
2. **Clear the four failing validation checks** carried over from the merge:
   273 duplicate search-index entries, 53 geometry defects, 23 layer keys missing from
   `DEFAULT_LAYERS`, 7 files without provenance entries.
3. **Check the empty `history/` folder** is intentional — the mode renders from data, so
   the folder is unused. Delete it or document why it stays.

*Gate:* `npm run validate` green, or every remaining failure listed and accepted.

### Phase 1 — Places in News, finished (M) — the document's highest-value item

- Filter the 36 places by month, year, country and category, driven off the existing
  search index.
- Add the missing card fields: neighbouring countries, nearby physical features,
  Prelims facts, Mains explanation, last-updated date.
- Add an editorial checklist to `docs/` so a pin cannot be added without a source and a
  date, honouring the document's own safeguard against an unverified stream of pins.

*Gate:* every entry has a `source`, a `verified` flag and a date; filtering returns
correct subsets.

### Phase 2 — World physical geography, finishing what is half-built (M)

Cheapest real coverage, because the hard parts already exist.

- Earthquake belts and epicentres (USGS/GVP-class open data).
- Ocean ridges and continental shelves alongside the existing `deeps`.
- Köppen climate zones and grasslands alongside the existing deserts.
- Global coral-reef distribution.

*Gate:* each layer has a provenance entry with source, licence, vintage and limitations.

### Phase 3 — India human and economic depth (M)

Fills gaps that need only Census-class data the atlas already republishes.

- Population growth (two Census years, not a new source).
- ST/SC concentration.
- Industrial locations: steel, cement, fertiliser, textiles, aluminium.
- Refineries and nuclear power stations.

*Gate:* no indicator without a stated reference year, per the document's freshness rule.

### Phase 4 — Disaster geography (L)

The document's Phase 6, and the largest genuine hole.

- Flood and drought-prone regions, heatwave hotspots.
- Cyclone tracks, Bay of Bengal and Arabian Sea.
- Landslide susceptibility, Himalaya and Western Ghats.
- GLOF susceptibility and coastal vulnerability.

**Dependency:** most of this is IMD and Bhuvan territory. Start the licence enquiry
before writing code, and be prepared to ship only the subset available under GODL.

### Phase 5 — Soils, geology and agro-ecology (L, blocked)

The document's #1 priority, and the one that cannot proceed on the recommended sources.

1. Send a written request to NRSC/ISRO and NBSS&LUP for permission to republish derived
   layers.
2. In parallel, look for GODL-published equivalents on data.gov.in.
3. Only then build soil orders, geological formations and agro-climatic regions.

*Do not* substitute hand-drawn polygons. In a study atlas, an invented soil map is
worse than no soil map.

### Phase 6 — Tools (M, ongoing)

Ordered by UPSC value per unit of work:

1. **PYQ Map Explorer** — needs a `pyq` field added to `questions.json` and a filter;
   the question bank and map-click engine already exist.
2. **Bookmarks and targeted revision** — extends `progress.js`, which already tracks
   attempts and errors.
3. **Layer comparison** — two layers side by side.
4. **Cross-section profile** — the DEM is already loaded for 3D terrain.
5. **Historical time slider** — last, because it needs repeat vintages of the same
   layer, which the repository has for almost nothing.

---

## 9. What this plan will not do

- It will not draw soil, rainfall, agro-climatic or hazard polygons by hand. Every
  layer needs a real dataset behind it.
- It will not ship Bhuvan-derived geometry while the portal's terms forbid derivative
  works and redistribution.
- It will not add a layer without a provenance entry, because the validation gate added
  in Phase 8 of the earlier work now enforces exactly that.
- It will not treat the roadmap's phase order as fixed. Subject order and buildable
  order are different things, and the difference here is a licensing question.

---

## 10. Immediate next actions

1. **One hour:** consolidate the two news datasets and delete the dead import.
2. **One hour:** clear the four failing validation checks so new work starts from green.
3. **One day:** finish Places in News filtering and card fields — the highest-value
   item in the document, and it is 80% done.
4. **One email:** written permission from NRSC/ISRO and NBSS&LUP for soils, agro-ecology
   and hazard layers. Everything in the document's top priority depends on that reply.
5. **Then:** World physical gaps (Phase 2), which need no permissions at all.

---

## 11. Built since this audit

| Item | Where |
|---|---|
| Scheduled Caste and Scheduled Tribe share of population, Census 2011 (31 of 36 states/UTs) — the "ST/SC concentration" gap in §2E | `scripts/build-sc-st-share.py`, `data/raw/sc-st-share-source.json`, two new Economy maps |
| Per-layer licence enforcement: an entry must carry source, licence, licence URL, retrieval date, vintage and limitations, and may not name GADM, the WDPA or Bhuvan/NRSC | `scripts/validate.mjs` |
| One generated, reader-facing credits page for all 59 layers | `docs/ATTRIBUTION.md`, `scripts/build-attribution.mjs` |

Soils, geology, agro-ecology and the disaster layers remain where §8 puts them: blocked on a
licence reply from NRSC/ISRO and NBSS&LUP, not on effort.

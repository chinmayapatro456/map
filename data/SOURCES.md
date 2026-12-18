# Data Sources, Licences, and Verification Status

**Last audited:** 2026-12-18  
**Scope:** All vector boundaries, thematic layers, world atlas datasets, and study notes shipped under `/data/`.

Every dataset whose geometry or coordinates cannot be independently verified against an authoritative Survey of India / Government of India primary release is explicitly marked **`UNVERIFIED`** both inside the data file (`_meta.verification_status` / `properties.verification_status`) and in the application UI.

## Primary Administrative & Base Layers

| Dataset / File | Primary Source | Version / Vintage | Licence | Retrieval Date | Verification Status | Notes & Caveats |
|---|---|---|---|---|---|---|
| `data/india-states.geojson` (36 states/UTs) | `vardhan-maps` (OpenStreetMap-derived with GoI-aligned patches) + `bharatmap@0.2.0` render overlay | `vardhan-maps` 0.21.0 / 2026 admin units (28 states + 8 UTs) | ODbL 1.0 (data), Apache-2.0 (`bharatmap`) | 2026-12-15 | **UNVERIFIED** | Reflects 28 states + 8 UTs (merged DNH & DD; Ladakh UT). However, J&K (`max_lat 34.785°N`) and Ladakh (`max_lat 35.673°N`, `max_lon 79.461°E`) polygons in the bundled GeoJSON stop at LoC/LAC rather than full Survey of India extent (PoK, Gilgit-Baltistan, Aksai Chin to `~37.09°N`). Replace with official Survey of India political boundary shapefile. |
| `data/districts/*.geojson` (788 districts) | `vardhan-maps` 0.21.0, audited against Local Government Directory (LGD, Ministry of Panchayati Raj / ORGI); Goa, Puducherry, Lakshadweep, Chandigarh and DNH & DD from `udit-001/india-maps-data` (see below) | 2026 snapshot vs LGD 13 Dec 2026 (790 districts) | ODbL 1.0 | 2026-12-15 | **UNVERIFIED** | 2 districts short of LGD (790): Haryana (22 vs 23) and Ladakh (6 vs 8 — missing 2 newly notified districts). See `data/TODO_VERIFY.md` for post-Census-2011 district changes. |
| Goa, Puducherry, Lakshadweep, Chandigarh and DNH & DD district polygons | `udit-001/india-maps-data` `geojson/states/*.geojson`, swapped in by `scripts/patch-five-uts.py` | 2011 Census boundaries | ODbL 1.0 (data), MIT (code) | 2026-12-15 | VERIFIED (source geometry; not audited against Survey of India) | The vardhan-maps geometry for these five did not draw as a map: a phantom Goa district `Kushavati`, Mahe and Yanam merged into the Puducherry polygon, Lakshadweep parts at 71.9°E and 12.4°N off the archipelago, and very coarse Daman, Diu and Chandigarh rings. The reference polygons replace only those five; the newer district splits elsewhere (Rajasthan 41, Ladakh 6, Madhya Pradesh 55 …) are untouched. |
| `data/world/countries.geojson` (241 features) | Natural Earth 1:50m Admin-0 Countries, reconciled with `india-states.geojson` | Natural Earth v5.1.1 (1:50m) | Public Domain (CC0) | 2026-12-15 | **UNVERIFIED** | Siachen Glacier merged into India and overlapping Pakistan/China polygons clipped against `india-states.geojson`. Still requires official Survey of India polygon for full PoK/Gilgit-Baltistan/Aksai Chin depiction. |
| `data/themes/international-borders.geojson` | Derived from `data/india-states.geojson` and Natural Earth 1:50m | 2026-12-15 | ODbL 1.0 / CC0 | 2026-12-15 | **UNVERIFIED** | Covers 6 neighbours (Pakistan, Bangladesh, China, Nepal, Myanmar, Bhutan). Omits the 106 km Afghanistan (Wakhan Corridor) border pending Survey of India J&K/Ladakh boundary update. |
| Basemap tiles | OpenFreeMap / OpenMapTiles (`© OpenStreetMap contributors`) | Live | ODbL 1.0 | Live | VERIFIED | Render-time border correction applied via `bharatmap@0.2.0`. |
| Elevation / Relief | AWS Terrain Tiles (Terrarium DEM) | Live | Open Data | Live | VERIFIED | Used for 3D terrain and hillshade toggle. |

## Thematic Layers (India)

| Layer / File | Source | Version / Vintage | Licence | Retrieval Date | Verification Status |
|---|---|---|---|---|---|
| `data/themes/rivers.geojson` (89) | Natural Earth 1:10m Rivers & Lake Centerlines (subcontinent clip); cross-referenced with India-WRIS concepts | NE 1:10m | Public Domain (CC0) | 2026-12-15 | VERIFIED (major rivers only; tributary detail pending India-WRIS vector import) |
| `data/themes/ranges.geojson` (29), `glaciers.geojson` (344), `peaks.geojson` (88), `lakes.geojson` (56), `physiography-zones.geojson` (12), `maritime-zones.geojson` (11), `coastline.geojson`, `major-cities.geojson` (100), `urban-areas.geojson` (671), `airports.geojson` (51), `railways.geojson` (461) | Natural Earth 1:10m / 1:50m physical and cultural vectors | NE 1:10m / 1:50m | Public Domain (CC0) | 2026-12-15 | VERIFIED (scale-appropriate educational reference) |
| `data/themes/highways.geojson` (8,105 segments: 7,910 NH, 75 Expressways, 62 SH, 58 Other) | Ministry of Road Transport & Highways (MoRTH) via PM GatiShakti (`yashveeeeeeer/india-geodata`) | 2025–2026 | CC0-1.0 | 2026-12-15 | VERIFIED |
| `data/themes/parks.geojson` (615 of 683) | MoEFCC via PM GatiShakti (`yashveeeeeeer/india-geodata`) | MoEFCC 2024-25 | CC0-1.0 | 2026-12-15 | VERIFIED (68 parks/sanctuaries lack polygons; gap disclosed in UI) |
| `data/themes/ramsar.geojson` (99 of 103) | Bharatmaps / Parivesh (MoEFCC) via `ramSeraph/indian_water_features` | Snapshot prior to Oct 2026 (103 designated as of 15 Oct 2026) | CC0-1.0 | 2026-12-15 | VERIFIED (4 newest sites listed in `TODO_VERIFY.md`) |
| `data/themes/coalfields.geojson` (62), `coal-blocks.geojson` (1,060), `mineral-deposits.geojson` (476), `hydrocarbon-blocks.geojson` (810), `critical-minerals.geojson` (590) | Geological Survey of India (GSI) / National Geoscience Data Repository (NGDR) | NGDR 2025–2026 | Government Open Data (NDSAP) | 2026-12-15 | VERIFIED |
| `data/themes/passes.geojson` (35), `dams.geojson` (37), `tiger-reserves.geojson` (58), `biosphere-reserves.geojson` (18), `unesco.geojson` (45), `ports-waterways.geojson` (20) | Survey of India 1:50k sheet names, CWC NRLD (2019), NTCA, MoEFCC/UNESCO MAB, UNESCO WHC, Ministry of Ports/IWAI | 2024–2026 | Public factual reference | 2026-12-15 | VERIFIED (point locations for educational scale) |
| `data/themes/soils.geojson` (6) | ICAR / NCERT Class XI (*India: Physical Environment*) | Schematic regional zones | Educational schematic | 2026-12-15 | **UNVERIFIED** (schematic polygons; NBSS&LUP vector shapefile not openly licensed) |
| `data/themes/climate-zones.geojson` (8) | Köppen Climate Classification of India (NCERT Class XI / IMD) | Schematic regional zones | Educational schematic | 2026-12-15 | **UNVERIFIED** (schematic polygons; pending Beck et al. / IMD vector polygons) |
| `data/themes/power-plants.geojson` (22) | Central Electricity Authority (CEA) / NPCIL / NTPC public lists | 2026 | Public factual reference | 2026-12-15 | **UNVERIFIED** (approximate station coordinates; verify against CEA / OSM) |

## Thematic Map Series (Economy)

Every series below is a state table transcribed into `data/meta/indicators.json`
(numeric) or `data/meta/categories.json` (categorical) by
`scripts/build-economy-maps.py`, which sums each column and compares it with the
all-India total the publisher prints. A table that does not reconcile is refused,
not shipped.

| Series | File / key | Source | Vintage | Licence | Retrieval | Verification |
|---|---|---|---|---|---|---|
| Livestock, poultry | `indicators.json` `livestock_total`, `poultry_total` (35 units) | Department of Animal Husbandry & Dairying, 20th Livestock Census 2019, state table as reproduced in the Annual Report 2025-26, Table 47 | 2019 | Government of India, factual table | 2026-12-18 | VERIFIED — all 13 columns sum to the published national totals |
| Net irrigated area | `indicators.json` `net_irrigated_area_kha` (31 units) | Land Use Statistics 2022-23, Ministry of Agriculture & Farmers Welfare, via RBI Handbook of Statistics, Table 61 | 2022-23 (provisional) | Government of India, factual table | 2026-12-18 | VERIFIED — 79,287 listed vs 79,312 published; residual of 25 thousand ha is the five UTs the table omits |
| Domestic and foreign tourist visits | `indicators.json` `tourism_domestic_million`, `tourism_foreign_million` (36 units) | Ministry of Tourism, India Tourism Data Compendium 2024, Table 4.1.2 | 2023 | Government of India, factual table | 2026-12-18 | VERIFIED — sums to 2,509.66 / 19.25 million against published 2,509.63 / 19.25; 0.03 is the source's rounding |
| Value of mineral production | `indicators.json` `mineral_value_crore` (20 units) | Indian Bureau of Mines, Indian Minerals Yearbook 2024, Table 1 | 2023-24 (provisional) | Government of India, factual table | 2026-12-18 | VERIFIED — sums to ₹1,41,803 crore, the published total. Excludes atomic, fuel and minor minerals |
| Majority religion | `categories.json` `majority_religion` (34 units) | Census of India 2011, Table C-01 | 2011 | Government of India, factual table | 2026-12-18 | VERIFIED — every row sums to 100.00 ± 0.15 |

Two Maps+ rows now point at layers that already existed rather than at new data:
`mapsplus-soils` and `mapsplus-koppen` are catalog entries of kind `layer`, which
turn on `data/themes/soils.geojson` and `data/themes/climate-zones.geojson` from
inside the drawer. Both stay **UNVERIFIED** schematic polygons, and the row title
says "schematic".

## Study Notes & Practice Bank

| File | Source | Licence | Retrieval Date | Verification Status |
|---|---|---|---|---|
| `data/notes/states-notes.json` (36 states/UTs) | NCERT *India: Physical Environment*, GoI state profiles, MoEFCC, UNESCO | Educational summary | 2026-12-15 | VERIFIED |
| `data/notes/districts-notes.json` (150 districts) | Derived from atlas layers + curated GoI/GI/UNESCO tables | Educational summary | 2026-12-15 | VERIFIED |
| `data/notes/features-notes.json` (16 core features) | NCERT Class XI, India-WRIS, Ramsar RSIS, NTCA, NPCIL, BRO | Educational summary | 2026-12-15 | Mixed (null/unverified fields explicitly marked `UNVERIFIED` and listed in `data/TODO_VERIFY.md`) |
| `data/meta/questions.json` (337 questions) | Generated by `scripts/build-questions.py` from verified geometry + GoI Reorganisation Acts | MIT (code) / Public factual | 2026-12-15 | VERIFIED (`origin: derived` or `curated` with named source; no unverified PYQ numbers) |

# Thematic map coverage against a printed UPSC atlas

A printed atlas's India thematic section lists 32 map titles (numbered 30–69 in
the source table of contents; eight of them run across two pages). This file records, for each one, what **bharat-map**
already draws, and for the rest, exactly what dataset would be needed.

Status key:

- **Live map** — a Maps+/Economy choropleth with data behind it, selectable today.
- **Live layer** — a toggleable overlay in Explore, not a choropleth.
- **Partial** — part of the title is drawn; the rest is missing.
- **Not bundled** — registered in the drawer as unavailable, with the reason.

## The 28 titles

| # | Printed title | Here | What exists / what is needed |
|---|---|---|---|
| 30 | Geology, geological formations, structure, major faults and thrusts | **Not bundled** | GSI publishes its geological map as printed sheets and PDFs, not an open vector file. No formation polygons can be attributed. |
| 31 | Physiography | **Live layer** | `physiography-zones` — 12 named zones (plains, plateaus, deserts, deltas, coasts, valleys, wetlands). |
| 32 | Temperature and pressure | **Not bundled** | IMD gridded normals; needs a licence and a raster-to-polygon step. A state average would not be the isotherm map the printed atlas shows. |
| 33 | Rainfall and winds | **Partial** | `rainfall_normals` — annual rainfall for 35 states/UTs. Winds are **not bundled**: station wind roses are not a vector layer. |
| 34 | Relative humidity, annual temperature and annual rainfall | **Partial** | Rainfall as above. Humidity and temperature are **not bundled**. |
| 35 | Monsoon, rainfall trends and climatic regions | **Partial** | Rainfall normals live. Köppen is registered but **not bundled** (needs a licensed polygon set; the open product is a 1 km raster). |
| 36 | Natural vegetation and forest cover | **Partial** | `forest_cover_pct` and `forest_cover_km2` for all 36 states/UTs. NCERT forest types are registered but **not bundled**. |
| 37 | Bio-geographic zones, wildlife and wetlands | **Partial** | Live layers: `biosphere-reserves`, `tiger-reserves`, `parks`, `ramsar` (99), `lakes`. The ten WII bio-geographic zones are **not bundled**. |
| 38 | Drainage basins and east- and west-flowing rivers | **Partial** | `rivers` — 89 centrelines. Basin polygons are **not bundled**; centrelines cannot be dissolved into basins without inventing divides. |
| 39 | Soil and land use | **Partial** | The six schematic soil groups ship as a Maps+ layer, badged UNVERIFIED (`soils.geojson`). NBSS&LUP soil orders are raster and print and not openly licensed for redistribution, so a surveyed soil-order map is still not bundled; land use is not bundled either. |
| 40 | Irrigation and net irrigated area | **Live map** | `net_irrigated_area_kha` — net irrigated area for 31 of 36 units, 2022-23, from Land Use Statistics via the RBI Handbook, Table 61. The 25 thousand hectares between the listed units and the published all-India total are five small UTs the table omits, and the note says so. |
| 41 | Foodgrain production, livestock, milk and fisheries | **Partial** | `rice_production` (31 states), `wheat_production` (25), and now `livestock_total` and `poultry_total` for 35 units from the 20th Livestock Census. Milk and fisheries are **not bundled**. |
| 42–43 | Food crops | **Partial** | Rice and wheat live. Other foodgrains are **not bundled**. |
| 44–45 | Cash crops | **Not bundled** | Cotton, sugarcane, jute, oilseeds, tea and coffee are not in the state table the atlas holds. |
| 46 | Important mineral belts and reported mines | **Partial** | Live layers: `mineral-deposits`, `critical-minerals`, `coalfields`. Mine counts per state are **not bundled**. |
| 47 | Production of metallic and non-metallic minerals | **Live map** | `mineral_value_crore` — ex-mine value of metallic and non-metallic minerals, 2023-24, for the 20 states that reported under the MCDR. Excludes atomic, fuel and minor minerals by the source's own definition. |
| 48–49 | Metallic minerals | **Partial** | `mineral-deposits` shows where deposits are, not tonnage. |
| 50 | Non-metallic minerals | **Partial** | As above. |
| 51 | Mineral deposits and mineral fuels | **Partial** | Live layers `coalfields`, `coal-blocks` (1,060), `hydrocarbon-blocks`; live maps `coal_production` (10 states), `crude_oil_production` (7). |
| 52–53 | Industrial regions and levels of industrial development | **Not bundled** | No plant locations in the repository; ASI gives state totals, not a spatial layer. |
| 54 | Power projects and power consumption | **Partial** | `installed_power_mw` (35 states) is capacity. Individual projects and consumption are **not bundled**. |
| 55 | Roads and inland waterways | **Live layer** | `highways`, `ports-waterways`. |
| 56 | Railways | **Live layer** | `railways` — 461 features. |
| 57 | Air and sea routes | **Partial** | `airports` and `maritime-zones` are live. Route lines are **not bundled**. |
| 58–59 | Population | **Live map** | `population_2011` (34 states) and `density_2011` (32), plus `major-cities` (100) and `urban-areas` (671). |
| 60–61 | Human development | **Live map** | `hdi` (34), `literacy_2011` (31), `sex_ratio_2011` (33). |
| 62 | Religions and languages | **Partial** | `majority_religion` for 34 of 36 units from Census 2011 C-01. Languages (C-8) are **not bundled**: same transcription, not in this build. |
| 63 | Tourism | **Live map** | `tourism_domestic_million` and `tourism_foreign_million` for all 36 units, 2023, from the India Tourism Data Compendium. |
| 64 | World Heritage sites | **Live layer** | `unesco` — inscribed properties with year and type. |
| 65 | Cultural heritage | **Partial** | The UNESCO layer covers inscribed properties; state-level heritage lists are **not bundled**. |
| 66–67 | Environmental concerns | **Partial** | Forest cover, `glaciers` (344), `critical-minerals`. Pollution and land degradation are **not bundled**. |
| 68–69 | Natural hazards | **Partial** | `seismic_zone` — all 36 states/UTs. Flood, drought, cyclone and landslide are **not bundled**: the Bhuvan hazard sets forbid derivative works, and the rest have no open vector source here. |

## The count

- **9 titles fully covered** — 31, 40, 47, 55, 56, 58–59, 60–61, 63, 64
- **19 partially covered** — part of the title is drawn
- **4 not bundled** — registered in the drawer with the reason

9 + 19 + 4 = 32.

## What closed in this build, and how it was checked

Five Economy titles moved on 18 Dec 2026, all from published state tables rather
than from a drawn map. `scripts/build-economy-maps.py` holds the transcribed table
and sums every column against the all-India total the publisher prints, because a
dropped digit in a 36-row table is invisible by eye and fatal on an exam atlas:

| Series | Source | Check |
|---|---|---|
| `livestock_total`, `poultry_total` | 20th Livestock Census 2019, DAHD | all 13 columns sum to the published national totals, to the animal |
| `net_irrigated_area_kha` | Land Use Statistics 2022-23 via RBI Handbook Table 61 | 79,287 listed vs 79,312 published; the 25 thousand ha residual is the five UTs the table omits, and is stated, not spread |
| `tourism_domestic_million`, `tourism_foreign_million` | India Tourism Data Compendium 2024, Table 4.1.2 | 2,509.66 vs 2,509.63 million; the 0.03 is the source's own rounding |
| `mineral_value_crore` | Indian Minerals Yearbook 2024, Table 1 | 20 units sum to ₹1,41,803 crore, the published total |
| `majority_religion` | Census 2011 C-01 | every row sums to 100.00 ± 0.15 |

## Why four are still not drawn

Every one of them needs a dataset that is not in this repository. The atlas has
one rule it has kept: a layer ships with a source, a licence, a vintage and stated
limitations, or it does not ship. Drawing geological boundaries or basin divides by
hand would put invented geography in front of a student preparing for an exam that
tests exactly those boundaries.

- **Geology** (GSI) — published as sheets and PDFs; no vector file to attribute.
- **Temperature and pressure** — IMD gridded normals are raster and not openly
  licensed for redistribution, and a state average is not the isotherm map the
  printed atlas shows, so it is not offered as one.
- **Cash crops** — *Agricultural Statistics at a Glance* prints the top ten states
  per crop with an all-India total, not all 36; a ten-state choropleth would leave
  most of the country blank while implying zero.
- **Industrial regions** — ASI gives state totals of factories and workers, not
  plant locations; there is no spatial layer to draw.

Two more stay blocked by licence rather than by effort: the **hazard sets**
(Bhuvan/NRSC terms forbid derivative works and republication) and the surveyed
**soil orders** (NBSS&LUP, raster and print).

## What the polygon maps would need, and what was searched

On 18 Dec 2026 this build searched GitHub code and repository search and the
Zenodo API for open vector copies of the Maps+ polygon maps. One Köppen vector
file surfaced — a Beck et al. (2018) derivative under CC BY 4.0 in a public app
repository — and it was rejected on measurement, not on principle: 16 polygons
covering 45% of India's area, with 18% of their own area outside the country.
Half a climate map is worse than a grey row. HydroBASINS is not on GitHub and
hydrosheds.org is not reachable from this build, so no basin polygons either.

Every remaining grey row now carries the reason as its `blocker` field, shown as
the row's tooltip, so a reader who wonders why a row is grey gets the answer
without leaving the drawer.

## Fastest route to more green

In descending order of value per hour, all needing only a table rather than a map:

1. **Milk and fisheries** — DAHD state tables, the other half of title 41.
2. **Languages** — Census 2011 C-8, the other half of title 62.
3. **Cash crops** — needs the full 36-row table, not the top-ten summary the
   yearbook prints; the crop-wise annexure in *Agricultural Statistics at a
   Glance* has it.
4. **Industrial development** — ASI state table of factories and workers.
5. **Hazards** — only if a licensed state-level hazard table appears; the Bhuvan
   sets cannot be redistributed.

Each is one indicator series and one catalog entry. None needs a licence enquiry.

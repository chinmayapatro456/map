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
| 39 | Soil and land use | **Not bundled** | NBSS&LUP soil orders are raster and print, and not openly licensed for redistribution. |
| 40 | Irrigation and net irrigated area | **Not bundled** | Needs a citable state table from the Directorate of Economics and Statistics or India-WRIS. |
| 41 | Foodgrain production, livestock, milk and fisheries | **Partial** | `rice_production` (31 states) and `wheat_production` (25). Livestock, milk and fisheries are **not bundled** — PDF census tables. |
| 42–43 | Food crops | **Partial** | Rice and wheat live. Other foodgrains are **not bundled**. |
| 44–45 | Cash crops | **Not bundled** | Cotton, sugarcane, jute, oilseeds, tea and coffee are not in the state table the atlas holds. |
| 46 | Important mineral belts and reported mines | **Partial** | Live layers: `mineral-deposits`, `critical-minerals`, `coalfields`. Mine counts per state are **not bundled**. |
| 47 | Production of metallic and non-metallic minerals | **Not bundled** | Indian Bureau of Mines Yearbook, PDF tables only. |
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
| 62 | Religions and languages | **Not bundled** | Census 2011 C-8 and C-9 tables exist but are not transcribed here. |
| 63 | Tourism | **Not bundled** | Ministry of Tourism state tables, PDF. |
| 64 | World Heritage sites | **Live layer** | `unesco` — inscribed properties with year and type. |
| 65 | Cultural heritage | **Partial** | The UNESCO layer covers inscribed properties; state-level heritage lists are **not bundled**. |
| 66–67 | Environmental concerns | **Partial** | Forest cover, `glaciers` (344), `critical-minerals`. Pollution and land degradation are **not bundled**. |
| 68–69 | Natural hazards | **Partial** | `seismic_zone` — all 36 states/UTs. Flood, drought, cyclone and landslide are **not bundled**: the Bhuvan hazard sets forbid derivative works, and the rest have no open vector source here. |

## The count

- **6 titles fully covered** — 31, 55, 56, 58–59, 60–61, 64
- **17 partially covered** — part of the title is drawn
- **9 not bundled** — registered in the drawer with the reason

6 + 17 + 9 = 32.

## Why the nine are not simply drawn

Every one of them needs a dataset that is not in this repository. The atlas has
one rule it has kept: a layer ships with a source, a licence, a vintage and stated
limitations, or it does not ship. Drawing soil orders, basin divides or geological
boundaries by hand would put invented geography in front of a student preparing
for an exam that tests exactly those boundaries.

Three of the nine are blocked by licensing rather than by effort:

- **Soil** (NBSS&LUP) — raster and print, not openly licensed for redistribution.
- **Hazard sets** (Bhuvan/NRSC) — the portal's terms forbid derivative works and
  republication; they name NBSS&LUP, Survey of India and the Census Commissioner
  as third-party rights holders.
- **Geology** (GSI) — published as sheets and PDFs; no vector file to attribute.

The rest are blocked by transcription effort, not by permission: irrigation,
livestock and milk, cash crops, mineral production, religions and languages, and
tourism are all published as state tables. Any one of them becomes a live map as
soon as its table is transcribed into `data/meta/indicators.json` and given a
catalog entry with `kind: "numeric"` — the mechanism the rice and wheat maps
already use.

## Fastest route to more green

In descending order of value per hour, all needing only a table rather than a map:

1. **Religions and languages** — Census 2011 C-8 and C-9.
2. **Livestock and milk** — 20th Livestock Census, state tables.
3. **Net irrigated area** — Directorate of Economics and Statistics.
4. **Mineral production** — Indian Bureau of Mines Yearbook.
5. **Cash crops** — cotton, sugarcane, jute, oilseeds, tea, coffee.
6. **Tourism** — Ministry of Tourism state tables.

Each is one indicator series and one catalog entry. None needs a licence enquiry.

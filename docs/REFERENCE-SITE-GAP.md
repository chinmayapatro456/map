# Gap against the reference site (bharatmap.ai.studio, "BharatMap Pro")

Read from screenshots of the live site on 15 Dec 2026. The reference is a
MapLibre India+World atlas with four panels — Explore, Maps+, Economy, World Map
Explorer — and a three-tab World drawer.

This file records what it offers, what **bharat-map** already offers, and what
the rest would need. It is not a wish list: every "missing" row names the dataset
that would make it real.

Status: **Live** = drawn today · **Partial** = something close exists · **Missing**.

## 1. Interface: where the two already agree

| Reference pattern | bharat-map |
|---|---|
| Layer drawer with a filter box | Yes — `#layer-filter` |
| Groups with `n/m` counters and an "All" master toggle | Yes — `data-count`, `data-all` |
| Quick presets (Physical, Political, Ecology…) | Yes — 9 presets |
| Per-layer count tag on each row | Yes |
| Reference overlay strip inside the thematic drawers | Yes — `REF_OVERLAYS` |
| Legend, scale bar, measure, notes, export | Yes |
| Style switcher ("Geographical") | Partial — three styles (light / atlas / dark), not named Geographical/Political/Satellite |
| "National Overview" framing label | Missing — the atlas shows the map title, not a named framing |
| "New" / "Updated" badges on individual layers | Partial — freshness dots exist on modes, not on layers |
| Eye-toggle affordance instead of checkboxes | Cosmetic difference; same function |

The interface is largely at parity. **The gap is layers**, and layers need data.

## 2. Explore drawer

| Reference group and layers | Here |
|---|---|
| Base & Reference: State Names, Lat/Lon Grid, Tropic 23.5°N, IST 82.5°E | **Live** — all four |
| States, Cities & Highways: State Names, Districts, Capitals, Major Cities | **Live** — all four |
| Highways: National Highways, State Highways | **Live** (split added this pass: 7,910 / 62) |
| Highways: State Expressways, Other Major Roads | **Live** — added this pass (75 / 58) |
| Highways: Golden Quadrilateral, NS-EW Corridor, Bharatmala | **Missing** — needs corridor geometry; the road file carries classes only, not the corridor scheme |
| Rivers, Dams & Lakes: Major River Systems, River Dams, Lakes | **Live** |
| Rivers: Inter-Links, Canals | **Missing** — no canal or link geometry in the repository |
| Mountains & Glaciers: Ranges, Peaks, Passes, Glaciers | **Live** — all four |
| Relief: Geographical Relief Mode | **Live** — hillshade and 3D terrain |
| Relief: Northern Plains, Desert & Rann, Highland, Coastal Plains | **Live** — `physiography-zones` (12 zones) |
| Sea & Maritime Zones (channels, EEZ) | **Live** — `maritime-zones` |
| Parks, Sanctuaries, Biosphere, Ramsar, UNESCO | **Live** — all five |
| Borders & Grid Lines | **Live** |

## 3. Maps+ collection

| Reference map | Here |
|---|---|
| Political (states, UTs, district density) | **Live** — states, districts, `density_2011` |
| Rainfall Distribution | **Live** — `rainfall_normals`, 35 states/UTs |
| Köppen Climate Regions | **Missing** — registered as not bundled; the open product is a 1 km raster |
| Soil Distribution | **Missing** — NBSS&LUP raster, not openly licensed |
| NCERT Forest Types | **Missing** — registered as not bundled |
| State Forest Cover (ISFR) | **Live** — `forest_cover_pct`, `forest_cover_km2` |
| Vegetation & Grasslands | **Missing** — no dataset |

## 4. Economy collection

| Reference group | Here |
|---|---|
| Agro-Climatic Zones | **Missing** — Planning Commission / ICAR regions |
| Food Crops: Rice, Wheat | **Live** — `rice_production` (31), `wheat_production` (25) |
| Food Crops: Millets, Maize, Pulses, Barley, Gram, Tur, Potato/Onion | **Missing** — not in the state table the atlas holds |
| Cash & Plantation: Sugarcane, Cotton, Jute, Oilseeds, Tea, Coffee, Rubber, Spices, Tobacco, Coconut, Silk | **Missing** — 11 series, all needing a state table |
| Sources of Irrigation | **Missing** |
| Metallic Minerals: Iron Ore, Bauxite, Manganese, Copper, Gold, Lead-Zinc | **Partial** — `mineral-deposits` holds 476 features across 93 commodities, drawn as **one** layer; it can be split by `commodity` the way the road classes now are |
| Non-Metallic: Mica, Limestone, Diamond, Gypsum, Barite, Graphite | **Partial** — same file |
| Fossil Fuels: Coal, Lignite, Crude Petroleum, Natural Gas | **Live** — `coalfields`, `coal-blocks` (1,060), `hydrocarbon-blocks` (810) |
| Atomic & Strategic: Uranium, Thorium & Rare Earths, Lithium | **Partial** — `critical-minerals` (590, 15 commodities), one layer, splittable |
| Industrial Regions, Agro-Based, Mineral-Based Industries | **Missing** — no plant locations |
| Power Projects (All Types) | **Partial** — `installed_power_mw` is state capacity, not projects |
| Tourism & Heritage Sites | **Missing** |
| Ports & National Waterways | **Live** — `ports-waterways` |
| Rail Zones & Highways | **Live** — `railways`, highways |
| Space Exploration (ISRO), Defence & Missile Hubs, Semiconductors & SEZs | **Missing** — no dataset |
| Population & Demography | **Live** — `population_2011`, `density_2011` |
| Languages of India, Religion Demography | **Missing** — Census C-8 and C-9 tables, not transcribed |
| Human Development (HDI & MPI) | **Partial** — `hdi`; MPI not held |

## 5. World Map Explorer

| Reference | Here |
|---|---|
| Tabs: Layers / Data & Blocs / Countries | **Partial** — world mode has one drawer with pills, not three tabs |
| Names, Lat/Lon, Tropics reference lines | **Live** |
| Mountain Ranges, Seven Summits, Plateaus & Shields | **Partial** — `peaks` (644), `physical` |
| Tectonic Plates & Orogens (241) | **Live** — `plates` (241, PB2002) |
| Volcanoes & Ring of Fire | **Live** — `volcanoes` (1,215) |
| Islands & Archipelagos | **Live** — `islands` (43) |
| Rivers, Lakes | **Live** — `rivers` (449), `lakes` |
| Canals | **Missing** |
| Major World Seaports (24), Global Trade & Sea Routes (10) | **Missing** — `straits` (73) and `seas` (199) are chokepoints, not ports or routes |
| Major Mineral & Energy Belts (28) | **Missing** |
| Country Capitals (119), World Major Cities (79) | **Missing** — India capitals only |
| Major World Tribes & Ethnic Groups (24) | **Missing** |
| UNESCO Heritage & Civilizations (24) | **Partial** — India UNESCO only |
| World Time Zones (120) | **Missing** |
| Data: Population, GDP, Income Group, Continents | **Partial** — `indicators`, `hdi`; income group and continents not held |
| Geopolitical Blocs (12) | **Live** — `blocs` (12) |
| Exam study presets | **Partial** — presets exist for India, not for the world drawer |

## 6. What this pass actually built

The four road classes are now separate toggles, driven by the `type` property
already in `data/themes/highways.geojson` — one download, one source, four
checkboxes and one MapLibre filter, the same shape the national parks and
sanctuaries pair already used. No new data was invented.

The same split is available for free in two more places, and is the cheapest way
to close a large part of the gap:

- **`mineral-deposits.geojson`** — 476 features, 93 commodities → the reference's
  six metallic and six non-metallic toggles.
- **`critical-minerals.geojson`** — 590 features, 15 commodities → the reference's
  atomic and strategic toggles.

## 7. Ranked by value per hour

1. **Split minerals by commodity** — data already here, no licence question.
2. **Split critical minerals by commodity** — same.
3. **Coal blocks by category** (CIL / MMDR / CMSP / SCCL / Additional CIL) — same.
4. **Census C-8 and C-9** → Languages and Religion maps. One table each.
5. **20th Livestock Census** → livestock and milk.
6. **World seaports and trade routes** — needs a ports list and route geometry.
7. **Corridor schemes** (Golden Quadrilateral, NS-EW, Bharatmala) — needs the
   corridor definitions, which are a published map rather than a dataset.

Items 1–3 need no new data at all and would add roughly 20 toggles that mirror
the reference's Minerals and Atomic groups exactly.

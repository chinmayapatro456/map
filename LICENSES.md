# Licences and attribution

Bharat Map's own code is MIT (see `LICENSE`). The **data** is not mine, and every layer
carries someone else's terms. This file consolidates them so the obligations live in one
place instead of in a footer line.

If you add a layer, add a matching entry in `data/meta/provenance.json` — that register is
the authoritative record, one entry per layer with source, licence, retrieval date, vintage and
limitations. The reader-facing version of it is generated into `docs/ATTRIBUTION.md`
(`node scripts/build-attribution.mjs`), and `npm run validate` fails when a layer is in the
register and missing from that page, when an entry lacks a licence or a limitation, or when an
entry names a source whose terms forbid redistribution (GADM, WDPA, Bhuvan/NRSC).

This file covers the things the register cannot: the basemap, fonts, libraries, and the
obligations that need a person to read them. A layer with no licence does not ship.

## Data and basemap

| What | Source | Licence | Notes |
|---|---|---|---|
| State / UT and district boundaries | [`vardhan-maps` 0.21.0](https://www.npmjs.com/package/vardhan-maps) — OpenStreetMap-derived, with editorial patches toward the Government of India depiction | **ODbL 1.0** (data); MIT (code) | The atlas is a Produced Work built on the OSM database: the `© OpenStreetMap contributors` credit in the footer is a licence condition, not a courtesy. The border patches for Jammu & Kashmir, Ladakh and Arunachal Pradesh are the upstream package's best effort, not a survey correction. Rebuilt by `scripts/rebuild-boundaries.py`; an earlier build used `udit-001/india-maps-data`, which carries no licence file and is no longer the source. |
| Basemap tiles and styles | [OpenFreeMap](https://openfreemap.org) (styles from OpenMapTiles) | Data © OpenStreetMap contributors, **ODbL 1.0**; style schema © OpenMapTiles | The `© OpenStreetMap contributors` credit must stay visible wherever tiles are drawn. Respect the tile-usage policy: no bulk pre-fetching, and the service worker in `sw.js` must not hoard tiles. |
| Border depiction correction | [bharatmap](https://bharatmap.vkrishna04.me/) (`bharatmap@0.2.0`, loaded from jsDelivr) | Apache-2.0 (code), **ODbL 1.0** (border data) | Redraws India's boundary in the basemap's own line style in the browser. Optional: if it fails to load the atlas still runs. |
| Rivers, lake centrelines | [Natural Earth](https://www.naturalearthdata.com/) 1:10m | **Public domain (CC0)** | Clipped to India and simplified by `scripts/build-rivers.py`. |
| Ranges, plateaus, glaciers | Natural Earth 1:10m physical vectors | **Public domain (CC0)** | Drawn as polygons, not ridgelines. |
| World countries, population, GDP | Natural Earth 1:50m Admin-0 Countries | **Public domain (CC0)** | Population and GDP are the same 2019 Natural Earth estimates. |
| National highways | PM GatiShakti (MoRTH layer), redistributed by [yashveeeeeeer/india-geodata](https://github.com/yashveeeeeeer/india-geodata) | **CC0-1.0** | Simplified; not survey-accurate. |
| National parks and sanctuaries | PM GatiShakti (MoEFCC layer), same redistribution | **CC0-1.0** | Simplified; not survey-accurate. |
| Ramsar wetlands | Bharatmaps / Parivesh (MoEFCC), redistributed by [ramSeraph/indian_water_features](https://github.com/ramSeraph/indian_water_features) | **CC0-1.0** | The 99 sites in that snapshot; the Ramsar list grows — check [rsis.ramsar.org](https://rsis.ramsar.org/). |
| Elevation (the *Geographical* toggle) | [AWS Terrain Tiles](https://registry.opendata.aws/terrain-tiles/) (terrarium DEM) | **Public domain / no key required** | Rendered as hillshade plus 3D terrain. |
| State indicators: literacy, sex ratio, density, scheduled-caste and scheduled-tribe share | Census of India 2011, Primary Census Abstract (PCA-SD), Office of the Registrar General & Census Commissioner | **Government of India tables — no explicit reuse licence on the table page** | Republished as derived percentages with the source printed under the legend, which is the basis on which these figures have always been carried. Confirm terms with ORGI before any commercial reuse; the SC/ST series cover 31 of 36 states/UTs because the 2011 census predates the Telangana, Ladakh and merged-UT boundaries. |
| Geopolitical bloc membership | Each organisation's own published list | Facts, not copyrightable; per-bloc `source` URL recorded in `data/world/blocs.json` | Read in December 2026. |

## Fonts and libraries

| What | Licence |
|---|---|
| MapLibre GL JS 6.22.0 (unpkg) | BSD-3-Clause |
| DM Sans (Google Fonts) | SIL Open Font License 1.1 |
| Noto Sans — MapLibre glyphs from the basemap style | SIL Open Font License 1.1 |

## Boundary depiction

The Survey of India publishes the authoritative boundary of India. This is a personal
educational project built from open data; the boundaries here are **not** an authoritative
depiction and the page says so in the footer. Where an OpenStreetMap-derived basemap draws
the LoC, the LAC or the China side of Arunachal Pradesh differently from India's official
position, `bharatmap` redraws it in the basemap's line style. Nothing here is legal advice;
check the current Indian rules on publishing geospatial data before republishing.

## Attribution in the interface

The footer line in `index.html` and the PNG export in `assets/js/app.js` both carry the
credits. Any new export path (Phase 6's printable outline maps, for instance) must bake the
same credits into the image: a downloaded map that has lost its attribution is a licence
breach that travels.

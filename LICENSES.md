# Licences and attribution

Bharat Map's own code is MIT (see `LICENSE`). The **data** is not mine, and every layer
carries someone else's terms. This file consolidates them so the obligations live in one
place instead of in a footer line.

If you add a layer, add a row here and a matching entry in `data/meta/provenance.json`
(Phase 3). A layer with no licence does not ship.

## Data and basemap

| What | Source | Licence | Notes |
|---|---|---|---|
| State / UT and district boundaries | [udit-001/india-maps-data](https://github.com/udit-001/india-maps-data), curated from public sources (largely DataMeet / Survey of India outlines) | **Unclear — the repository carries no licence file** | Treat as *derived from public sources*. For an unambiguous licence, rebuild from [DataMeet maps](https://github.com/datameet/maps) (CC BY 4.0) with `scripts/build-data.py`. Attribution is displayed in the page footer. |
| Basemap tiles and styles | [OpenFreeMap](https://openfreemap.org) (styles from OpenMapTiles) | Data © OpenStreetMap contributors, **ODbL 1.0**; style schema © OpenMapTiles | The `© OpenStreetMap contributors` credit must stay visible wherever tiles are drawn. Respect the tile-usage policy: no bulk pre-fetching, and the service worker in `sw.js` must not hoard tiles. |
| Border depiction correction | [bharatmap](https://bharatmap.vkrishna04.me/) (`bharatmap@0.2.0`, loaded from jsDelivr) | Apache-2.0 (code), **ODbL 1.0** (border data) | Redraws India's boundary in the basemap's own line style in the browser. Optional: if it fails to load the atlas still runs. |
| Rivers, lake centrelines | [Natural Earth](https://www.naturalearthdata.com/) 1:10m | **Public domain (CC0)** | Clipped to India and simplified by `scripts/build-rivers.py`. |
| Ranges, plateaus, glaciers | Natural Earth 1:10m physical vectors | **Public domain (CC0)** | Drawn as polygons, not ridgelines. |
| World countries, population, GDP | Natural Earth 1:50m Admin-0 Countries | **Public domain (CC0)** | Population and GDP are the same 2019 Natural Earth estimates. |
| National highways | PM GatiShakti (MoRTH layer), redistributed by [yashveeeeeeer/india-geodata](https://github.com/yashveeeeeeer/india-geodata) | **CC0-1.0** | Simplified; not survey-accurate. |
| National parks and sanctuaries | PM GatiShakti (MoEFCC layer), same redistribution | **CC0-1.0** | Simplified; not survey-accurate. |
| Ramsar wetlands | Bharatmaps / Parivesh (MoEFCC), redistributed by [ramSeraph/indian_water_features](https://github.com/ramSeraph/indian_water_features) | **CC0-1.0** | The 99 sites in that snapshot; the Ramsar list grows — check [rsis.ramsar.org](https://rsis.ramsar.org/). |
| Elevation (the *Geographical* toggle) | [AWS Terrain Tiles](https://registry.opendata.aws/terrain-tiles/) (terrarium DEM) | **Public domain / no key required** | Rendered as hillshade plus 3D terrain. |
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

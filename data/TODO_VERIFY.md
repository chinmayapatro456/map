# Data & Study Notes — Verification Backlog (`TODO_VERIFY.md`)

**Last updated:** 2026-12-15  
This file tracks every boundary gap, post-Census-2011 administrative change not yet reflected in geometry, `UNVERIFIED` dataset, and `null` study-note field so no unverified fact is ever silently presented as authoritative.

## 1. Official Survey of India Boundary Alignment (Critical)
- **`data/india-states.geojson` & `data/districts/jammu-and-kashmir.geojson` + `ladakh.geojson`:** Current polygons derive from `vardhan-maps` (OSM-derived) and stop at `35.673°N` / `79.461°E` (LoC/LAC). Obtain and integrate the official Survey of India political boundary shapefile so full Jammu & Kashmir (including PoK) and Ladakh (including Gilgit-Baltistan, Shaksgam Valley, and Aksai Chin up to `~37.09°N`) are depicted in both state and world layers.
- **`data/world/countries.geojson`:** `Siachen Glacier` has been merged into India and overlapping Pakistan/China geometry clipped against `india-states.geojson`, but full alignment with the Survey of India northern boundary is still pending the official polygon above.
- **`data/themes/international-borders.geojson`:** Add the 106 km India–Afghanistan border (Wakhan Corridor) once the Survey of India Ladakh/Gilgit-Baltistan boundary is integrated.

## 2. Post-Census-2011 District Changes & LGD Gaps
The atlas ships **788 districts** across **28 states and 8 UTs** (incorporating major post-2011 reorganizations such as Telangana's 33 districts, Andhra Pradesh's 28 districts, Rajasthan's 41 districts, Madhya Pradesh's 55 districts, Tamil Nadu's 38 districts, Arunachal Pradesh's 27 districts, and merged DNH & DD). Against the **Local Government Directory (LGD, 13 Dec 2026: 790 districts)**, the following gaps remain:
- **Haryana (22 mapped vs 23 LGD):** 1 newly notified district missing from geometry. Verify official LGD boundary and add polygon.
- **Ladakh (6 mapped vs 8 LGD):** Currently mapped: `Drass`, `Kargil district`, `Leh district`, `Nubra`, `Sham`, `Zanskar`. Missing 2 districts notified in LGD (including `Changthang` and `Sankoo`). Verify official revenue boundaries from UT Ladakh / LGD.
- **Puducherry (4 mapped vs 4 Census districts):** fixed 2026-12-15 — `Puducherry`, `Karaikal`, `Mahe` and `Yanam` are now four separate polygons (`scripts/patch-five-uts.py`). LGD lists 4 districts for the UT, so the count now agrees; verify the Mahe and Yanam rings against Survey of India sheets before treating them as authoritative.
- **Goa (2 mapped vs 2 LGD):** fixed 2026-12-15 — the phantom district `Kushavati` (dt_code 9139) was removed and its notes moved to South Goa; North and South Goa now come from `udit-001/india-maps-data`.
- **Census-2011 vs Current Demographic Indicators:** `data/meta/indicators.json` demographic series (`population_2011`, `density_2011`, `literacy_2011`, `sex_ratio_2011`, `sc_pct_2011`, `st_pct_2011`) remain Census 2011 vintage until the next decennial Census release.

## 3. Datasets Marked `UNVERIFIED`
- **`data/themes/soils.geojson`:** Schematic regional polygons based on NCERT Class XI / ICAR classification. Replace with official NBSS&LUP / ICAR vector polygons if an openly licensed release becomes available.
- **`data/themes/climate-zones.geojson`:** Schematic regional polygons based on NCERT Class XI / IMD Köppen-Geiger zones. Replace with verified high-resolution Köppen vector dataset (e.g., Beck et al. / IMD).
- **`data/themes/power-plants.geojson`:** 22 major nuclear, thermal, and hydroelectric stations with approximate point coordinates. Cross-check every coordinate against CEA / OSM / Bhuvan.
- **`data/themes/ramsar.geojson` (99 of 103):** Missing polygons for the 4 sites designated in 2026:
  1. Surha Tal (Jai Prakash Narayan Bird Sanctuary), Uttar Pradesh (June 2026)
  2. Glaw Lake, Arunachal Pradesh (August 2026)
  3. Sauj Jheel, Uttar Pradesh (15 Oct 2026)
  4. Sukhna Wetland, Chandigarh (15 Oct 2026)
- **`data/themes/parks.geojson` (615 of 683):** 68 national parks/wildlife sanctuaries counted in MoEFCC Annual Report 2024–25 lack polygons in the PM GatiShakti snapshot.
- **`data/themes/rivers.geojson` (89):** Derived from Natural Earth 1:10m; add verified minor tributary centrelines and basin polygons from India-WRIS.

## 4. Study Notes — Null / Pending Fields (`data/notes/features-notes.json`)
- **`kudankulam nuclear power plant` → `capacity_mw: null`:** Verify current commissioned vs under-construction MW across Units 1–6 from NPCIL.
- **`alluvial soil` → `exact_area_pct: null`:** Verify authoritative percentage of India's geographical area from NBSS&LUP / ICAR Soil Resource Inventory.
- **`black (regur) soil` → `exact_area_pct: null`:** Verify authoritative percentage of India's geographical area from NBSS&LUP / ICAR Soil Resource Inventory.
- **Remaining thematic features:** Expand `data/notes/features-notes.json` with verified notes (leaving uncertain numbers `null`) for all 35 mountain passes, 37 dams, 58 tiger reserves, 18 biosphere reserves, 45 UNESCO sites, and 20 ports/waterways.

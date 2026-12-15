# Build 10 — the "below ground" layers: coal, minerals, oil and seismic hazard

**Date:** 15 December 2026
**Reference:** [bharatlas.com/layers](https://bharatlas.com/layers) — the "Below ground" shelf
**Scope:** the layers from that catalogue that matter for the UPSC syllabus, added where a
source could be reached and cited; and an honest account of the one that could not.

---

## What the reference catalogue has below ground

bharatlas lists, among others: geology by district, geomorphology at 1:250k and 1:50k,
**seismic zones (IS 1893:2016)**, earthquake epicentres, geology at 1:2M, **coal blocks**,
**critical mineral occurrences**, lineaments, lithology at 1:50k, mineral exploration
boreholes, **oil and gas blocks**, **mineral deposits**, and a geomorphology sheet from
Bhuvan.

Most of that is a geologist's working set: lineaments, lithology at 1:50k, 4.9 lakh
landform polygons, boreholes. For an exam atlas the useful subset is the one that answers
"where is India's coal", "where are the minerals", "where is the oil", "how hazardous is
this district" — so this build took those five, and the seismic question separately.

## What build 10 adds

Five layers, all from the National Geoscience Data Repository (Geological Survey of India),
redistributed CC0 by `ramSeraph/indian_land_features`, rebuilt by
`scripts/build-ngdr-layers.py`:

| Layer | Features | What the popup adds |
|---|---|---|
| **Coalfields (basinal areas)** | 62 | coalfield name, age group (Gondwana / Tertiary), area |
| **Coal blocks** | 1,060 | coalfield, category, exploration status, area, resource, allotted company |
| **Mineral deposits** | 476 | metallogenic belt, commodity, state, reserve, grade, host rock |
| **Oil & gas blocks** | 810 | basin, onland/offshore, operator, auction round or licence, state |
| **Critical minerals** | 590 | commodity, state, resource, grade, age, host rock |

They sit in a new Explore group, **Coal, minerals & oil**, with its own master switch and
count, a ninth preset (**Coal & minerals**), a legend entry each, and a provenance record
each. Coalfields are coloured by the age the source records — Gondwana (Permian) against
Tertiary — which is the distinction a coalfield question usually turns on. Mineral
deposits and critical minerals are coloured by commodity family, so the map reads as belts
rather than dots. Oil and gas blocks are coloured onland against offshore.

## The seismic zones: a state-level map, not drawn polygons

The user asked for earthquake zones, and this is the one place where the honest answer is
not the obvious one.

The reference catalogue's seismic layer comes from a data.gov.in shapefile. Three things
were tried and each failed: the shapefile's download path on data.gov.in now returns
`page_not_found`; the GSI's own Bhukosh server does not answer from here; and the two
open GeoJSON copies of the IS 1893 zones that a search turns up are either a
bounding-box approximation (the `SRIC-Geosafe` repo says so in its own limitations: "No
official IS 1893 zone shapefile is publicly available") or a derived file whose zone field
does not survive inspection.

So this build does **not** draw zone polygons. It adds what the Government of India does
publish in words: the **state- and area-wise breakdown of Zones II to V** in the PIB
release of 5 February 2021, turned into a categorical Maps+ map, **Seismic zone**, in a new
**Hazards** group.

* The series is the **highest zone any part of the state or UT falls in**, and the map says
  so on its face. Most large states span two or three zones — West Bengal, Uttar Pradesh,
  Gujarat and Maharashtra each carry three — and a single-colour state would otherwise be a
  wrong answer to "which zone is this district in".
* All 36 states and UTs are covered. Puducherry and Dadra and Nagar Haveli and Daman and Diu
  are not named in the source breakdown, so they take the zone of the state or coast around
  them, and the map note says that too.
* The basis, the two exceptions and the reason no state is Zone II as its highest zone are
  recorded in `data/meta/categories.json` under `_meta`, next to the data.

If polygon-level zones are wanted later, the route is a citable vector file — not a trace
of a raster, and not a bounding-box approximation dressed up as a zone.

## Wiring

* **Search**: coalfields, mineral deposits and critical minerals are indexed (1,128 new
  entries, 3,571 in total) — "Jharia" finds the coalfield, "Lithium" finds Kharsali in
  Himachal Pradesh. Coal blocks and oil and gas blocks are **left out on purpose**: their
  names are block codes (`CB-ONHP-2017/7`, `GK-DW-1`), which nobody searches for, and 1,870
  of them would double a file fetched at boot.
* **Counts**: `audit-counts.py` checks all five tags against the files (19 counts now), and
  the thousands separator the panel prints for 1,060 is handled by the checker.
* **Provenance**: five records, each carrying the source, the licence, the NGDR snapshot and
  the limitations that matter — a block is a licence area not a field outline, an occurrence
  is a locality not a reserve, the source's basin names are its own abbreviations.

## Checks

```
python3 scripts/audit-data.py     14 checks passed, 0 failures
python3 scripts/audit-counts.py   19 counts match the data
```

Headless-browser pass (local static server, stub basemap style), no console errors:

* the Maps+ **Seismic zone** row paints, and the legend carries all four classes with the
  BIS attribution;
* the **Coal & minerals** preset turns coalfields, deposits and oil and gas blocks on,
  leaves coal blocks off, and the group header reads `3/5`;
* the legend reports the Gondwana / Tertiary split for coalfields;
* searching "Jharia" returns the coalfield first; searching "Lithium" returns Kharsali
  (Himachal Pradesh) first.

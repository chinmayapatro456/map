# Build 9 — what the Wikimedia Atlas of India shows, brought into the atlas

**Date:** 15 December 2026
**Reference:** [Atlas of India](https://commons.wikimedia.org/wiki/Atlas_of_India) on Wikimedia Commons
**Scope:** the feature classes from that atlas that this repository can source from open
data, added as Explore layers; and an honest list of the ones it still cannot.

---

## What the reference atlas puts on an Indian map

The Atlas of India entry is a curated collection of *images*, organised as:

* **General maps** — location, India and its neighbours, a physical map, and a physical
  map "with various physiographic divisions";
* **Maps of divisions** — states and union territories, districts, disputed territories;
* **History maps** — about forty eras and polities, from the Indus Valley Civilisation
  through the Maurya, Gupta, Chola and Mughal periods to 1947;
* **Old maps and satellite maps**.

Two of those are already what this atlas is: the divisions are the boundary file, the
physiographic divisions are the `physiography-zones` layer added in build 8. What the
physical maps show and this atlas did not yet have is the **built and moved landscape** —
the rail network, the airports, and the built-up footprints of the cities.

## What build 9 adds

Three new Explore layers, all Natural Earth 1:10m, all built by
`scripts/build-parity-layers.py`:

| Layer | Features | Where it sits in the drawer |
|---|---|---|
| **Rail network** | 461 mapped segments | Infrastructure & trade |
| **Airports** | 51, each with an IATA or GPS code | Infrastructure & trade |
| **Urban areas (built-up)** | 671 polygons, with the source's own area in km² | Political geography, beside Major cities |

Wiring that came with them:

* each layer has a **legend entry**, a **hover popup** and a **provenance record**;
* **airports are in the search index** (51 new entries, 2,443 in total) — "Indira Gandhi"
  finds `Indira Gandhi Int'l · Airport · DEL · VIDP` and switches the layer on;
* the **Political preset** now includes built-up areas; the **Roads & borders preset is
  now "Transport & borders"** and includes rail and air;
* `audit-counts.py` checks all three tags against the files, so 461, 51 and 671 cannot
  drift away from what is on disk.

The rail layer is drawn dashed, in one colour where the source flags a segment
electrified and a second where it does not. It carries **no line names** — the source has
none — so the popup reports the electrified and multiple-track flags and says so, rather
than inventing "Northern Railway" over a segment.

## What the reference atlas shows that this build still does not

| Reference section | Status here | Why |
|---|---|---|
| Physical map with physiographic divisions | **Done in build 8** — `physiographic-zones.geojson`, 10 named regions | — |
| States, union territories, districts | **Already the atlas** — 36 states/UTs, 787 districts | — |
| Disputed territories of India | Not drawn | The boundary file already follows the Government of India depiction. A second, differently-sourced claim line laid over it would be a different map, not a correction of this one, and the atlas's own `border-correction` provenance record is where that decision is documented. |
| ~40 history maps (Indus Valley to 1947) | Not drawn | These are scanned and hand-drawn images of empire extents. Turning them into polygons would mean tracing someone's drawing by hand — a fabricated map. The History mode's 126 pins are published site coordinates, which is a different kind of claim. |
| Old maps, satellite maps | Not applicable | They are images of a past state and of a photographic view, not feature classes this atlas can paint. |
| Climate, soil, geology, seismic zones | Not drawn | Same reason as in build 8: the sources are rasters and printed maps. |

If any of the history maps are wanted, the honest route is a **vector set from a citable
source** (for example a published historical GIS with a licence), not a trace of the
Commons image. That is a Sprint of its own and needs the source first.

## Checks

```
python3 scripts/audit-data.py     14 checks passed, 0 failures
python3 scripts/audit-counts.py   14 counts match the data
```

Headless-browser pass (local static server, stub basemap style), no console errors:

* the Transport & borders preset turns rail and air on and leaves built-up areas off;
  the group counts follow (`3/3` in Infrastructure & trade);
* built-up areas turn on and paint, and the legend card carries its group;
* searching "Indira Gandhi" returns two hits, the first labelled
  `Airport · DEL · VIDP`, and picking it switches the airports layer on;
* the drawer now carries 30 layer switches across nine groups.

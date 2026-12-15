# Layer notes — Phase 4 (UNESCO sites, passes, dams, reserves, ports)

Everything here was added by `scripts/build-phase4-layers.py`. The rule the atlas
already lives by is kept: **no source, no layer.** Every point carries either a
Wikidata Q-id in `wd` or `src: "wikipedia"`, so any single dot on the map can be
traced back to the record it came from. `data/meta/layers-phase4.json` holds the
same provenance in machine-readable form; the panel footnote and this page are
its prose version.

Rebuild:

```bash
python3 scripts/build-phase4-layers.py     # needs shapely + network
```

The script caches every HTTP response under `data/.cache/`, so a second run is
offline and instant. Unresolved names are logged to stderr rather than guessed —
a layer that quietly invents a coordinate is worse than a layer that is one
feature short.

---

## 1. UNESCO World Heritage sites — `data/themes/unesco.geojson`

| | |
|---|---|
| Features | 45 (one per inscribed property) |
| List, category, year | UNESCO World Heritage Centre, State Party page for India |
| Source | <https://whc.unesco.org/en/statesparties/in>, read December 2026 |
| Coordinates | Wikidata (CC0), one Q-id per feature |
| As of | December 2026 — 37 cultural, 7 natural, 1 mixed |

* One point per **property**, at its principal component. Serial properties carry
  the component count in `components`: Hill Forts of Rajasthan (6), Great Living
  Chola Temples (3), Mountain Railways of India (3), Sacred Ensembles of the
  Hoysalas (3), Maratha Military Landscapes (12), Western Ghats (39).
* Where Wikidata has no coordinate for the property itself the script uses the
  component it does have (Mountain Railways is placed at the Darjeeling Himalayan
  Railway; Le Corbusier at the Chandigarh Capitol Complex). The popup names the
  UNESCO property in full so the student is never misled by the short label.
* `Sarnath (2026)` is included because the UNESCO page lists it; if the user's
  copy of the list is older, that one point is the difference.

## 2. Mountain passes — `data/themes/passes.geojson`

| | |
|---|---|
| Features | 34 |
| Source | Wikidata (CC0) and Wikipedia GeoData, which cite Survey of India sheets and state PWD records |
| As of | December 2026 |

A **curated set, not an inventory.** Wikidata holds roughly 950 pass-like items in
India; most are unnamed trails with no elevation, and drawing them would teach
nothing. The 34 here are the passes that recur in UPSC and State PSC questions:
Zoji La, Khardung La, Rohtang, Baralacha La, Nathu La, Jelep La, Shipki La,
Lipulekh, Niti, Mana, Sela, Bomdi La, Diphu, Karakoram, Banihal, Fotu La, Thal and
Bhor Ghats, Palakkad Gap, Asirgarh, Haldighati and their neighbours.

* `elev_m` is null where the source records no elevation — not zero, and not an
  estimate.
* `note` is filled only where the road the pass carries is certain (Srinagar–Leh,
  Leh–Nubra, Tawang–Dirang, Kullu–Lahaul). It is deliberately blank elsewhere.

## 3. Major dams — `data/themes/dams.geojson`

| | |
|---|---|
| Features | 47 |
| Source | Wikidata (CC0) and Wikipedia GeoData; heights trace to CWC and state irrigation records |
| As of | December 2026 |

* `height_m` is the dam height (Wikidata P2048); `opened` is the **date of official
  opening** (P1619), not the start of construction — Bhakra's 1948 construction
  start is exactly the sort of number an exam will not ask for.
* `river` is filled where Wikidata records the water body the dam sits on. Nulls
  are honest gaps, not zeros.
* Curated: the country has several thousand large dams and the CWC National
  Register is not machine-readable. Kakrapar is the one name in the list that did
  not resolve; it is omitted rather than placed by hand.

## 4. Tiger and biosphere reserves — `data/themes/reserves.geojson`

| | |
|---|---|
| Features | 75 — 58 tiger reserves, 17 biosphere reserves |
| Source | NTCA list of tiger reserves (<https://ntca.gov.in/tiger-reserves/>) and the MoEFCC/UNESCO biosphere reserve list, as tabulated with coordinates on Wikipedia |
| As of | December 2026 — 58 tiger reserves, 18 biosphere reserves |

* Tiger reserves are **complete**: the NTCA's 58, from Bandipur (1973–74) to the
  reserves notified in 2025.
* `year` is the last notification year for a tiger reserve and the designation year
  for a biosphere reserve.
* One point per reserve, at the coordinate the source gives — usually the core
  area. It marks the reserve, it is not its boundary. For extents, tick **National
  parks & sanctuaries** (MoEFCC polygons) alongside.
* Panna is the one biosphere reserve without a resolvable coordinate, so 17 of 18
  are drawn.

## 5. Ports — `data/themes/ports.geojson`

| | |
|---|---|
| Features | 18 — 13 major, 5 non-major |
| Source | Ministry of Ports, Shipping and Waterways for the major-port list; coordinates from Wikidata and Wikipedia GeoData |
| As of | December 2026 |

The 13 major ports are those the Ministry lists (Deendayal/Kandla, Mumbai, JNPA,
Mormugao, New Mangalore, Cochin, Chennai, Kamarajar, V.O. Chidambaranar,
Visakhapatnam, Paradip, Syama Prasad Mookerjee/Kolkata, Haldia). The five
non-major ones are the largest in operation: Mundra, Vizhinjam, Krishnapatnam,
Dhamra, Vadhavan. `coast` says East or West, which is the form the question
usually takes.

---

## What is still not built, and why

The "Not built yet" list in the panel is now four items, all of them waiting on a
verifiable source rather than on code:

* **Soils, climate and seismic zones** — ICAR-NBSS&LUP soil polygons, IMD climate
  regions and the BIS seismic zoning map (IS 1893) are published as PDFs and
  images. Hand-digitising them would produce a layer this atlas could not defend.
* **Minerals, coal fields, oil & gas basins** — GSI and Ministry of Coal publish
  reports, not open geometry. The USGS world mineral-deposit set covers India
  thinly and at the wrong scale for a state-level question.
* **Power plants and irrigation canals** — CEA and India-WRIS publish plant lists
  and canal networks, but access terms are unclear; Phase 3's provenance rule says
  wait until the licence is written down.
* **Elephant reserves** — 33 of them, and no open list with coordinates.

If you can point at an open, licensed dataset for any of these, it is a
thirty-minute job now: drop the file in `data/themes/`, copy one entry in
`LAYERS` in `assets/js/layers-phase4.js`, add the checkbox and the preset key.

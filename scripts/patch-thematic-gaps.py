#!/usr/bin/env python3
"""Close the two Maps+ rows that have a layer behind them, and make every
remaining "not bundled" row say why.

    python3 scripts/patch-thematic-gaps.py

Why a `layer` kind rather than a new paint
------------------------------------------
Soil distribution and Köppen climate regions are drawn polygons, not a value per
state, so neither fits `numeric` or `category`. Both already exist as Explore
layers (data/themes/soils.geojson, data/themes/climate-zones.geojson, both
badged UNVERIFIED). The catalog entry therefore points at the layer instead of
re-deriving it, and the Maps+ row turns that layer on. One file, one paint, one
legend — the drawer and the Explore panel can never disagree about what is on.

Everything else stays unbundled, and now carries the reason it stays that way.
The reason is shown as the row's tooltip, so a reader who wonders why the row is
grey gets the answer without leaving the drawer.

Sources checked on 18 December 2026
-----------------------------------
GitHub code and repository search, the Zenodo API, and publisher pages. The one
Köppen vector file found on a public GitHub repo (a Beck et al. 2018 derivative,
CC BY 4.0, in GFA-DIU/BEAT-ALCBT) covers 45% of India's area and puts 18% of its
own area outside the country, so it is not shippable — the schematic zone layer
already in the repository is more complete. That check is recorded in the blocker
for the row rather than silently dropped.
"""
import json
import os

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CATALOG = os.path.join(HERE, "data", "meta", "catalog.json")

LAYER_ENTRIES = [
    {
        "id": "mapsplus-soils",
        "mode": "mapsplus",
        "group": "Soils, Forests & Vegetation",
        "title": "Soil distribution (schematic)",
        "kind": "layer",
        "key": "soils",
        "year": "schematic",
        "source": "Authored for this atlas from the NCERT Class XI soil classification and the ICAR/NBSS&LUP soil-order scheme, as regional polygons",
        "source_url": "https://github.com/chinmayapatro456/map/blob/main/data/themes/soils.geojson",
        "coverage": "6 soil groups",
        "note": "Schematic, badged UNVERIFIED, and drawn as regional polygons rather than a soil survey: the national soil-order map (NBSS&LUP) is published as raster and print and is not openly licensed for redistribution. The polygons show where each group dominates, not the boundary of a mapped soil unit, and no area figure is attached because the areas are not surveyed areas. The layer is the same one the Explore drawer offers under 'Soils'.",
        "blurb": "Six soil groups — alluvial, black (regur), red, laterite, arid and mountain — drawn as the regions where each dominates. Alluvial soil fills the Indo-Gangetic-Brahmaputra plain and the coastal deltas, black regur sits on the Deccan Traps, laterite on the high-rainfall western edge and the eastern plateau. Exam hook: the pair to keep straight is khadar and bhangar, the new and old alluvium of the same plain, and the fact that black soil's moisture retention — not its fertility — is why it holds cotton.",
        "legend_note": "One colour per soil group. The boundaries are schematic regional limits, not surveyed soil-unit boundaries; the layer is badged UNVERIFIED and carries no area figure.",
    },
    {
        "id": "mapsplus-koppen",
        "mode": "mapsplus",
        "group": "Climate & Monsoon",
        "title": "Köppen climate regions (schematic)",
        "kind": "layer",
        "key": "climate-zones",
        "year": "schematic",
        "source": "Authored for this atlas from the Köppen–Geiger classification as taught in NCERT Class XI and used by IMD, drawn as regional zones",
        "source_url": "https://github.com/chinmayapatro456/map/blob/main/data/themes/climate-zones.geojson",
        "coverage": "8 climate zones",
        "note": "Schematic, badged UNVERIFIED. The open authoritative product is Beck et al. (2018, 2023), a 1 km raster under CC BY 4.0, and there is no raster-to-polygon step in this build. The only vector copy of it reachable on a public repository covered 45% of India's area and put 18% of its own area outside the country, so it was rejected rather than shipped; this schematic set is more complete. The layer is the same one the Explore drawer offers under 'Climate zones (Köppen)'.",
        "blurb": "Eight Köppen zones — Amw, As, Aw, BWh, BSh, BWh, Cwa, Cwb, Cfa and ET — drawn as the regions each describes. The monsoon types (Am, Amw, As, Aw) cover the peninsula and the plain, the dry types (BWh, BSh) cover the Thar and the rain-shadow, Cwa and Cwb cover the Ganga plain and the hills, and ET survives only above the snow line. Exam hook: Köppen is coded, not named — the first letter is the group (A tropical, B dry, C temperate, D continental, E polar), the second is the rainfall rhythm and the third the heat — so reading the code is the exam skill, not memorising the zones.",
        "legend_note": "One colour per zone. Boundaries are schematic regional limits, not the 1 km Beck et al. classification; the layer is badged UNVERIFIED.",
    },
]

BLOCKERS = {
    "mapsplus-geology": "GSI publishes its geological map as printed sheets and PDFs, not an open vector file, so no formation polygon can be attributed. Searched public GitHub and Zenodo on 18 Dec 2026: only app repositories carrying unlicensed copies.",
    "mapsplus-temperature-pressure": "IMD gridded normals are raster and not openly licensed for redistribution; WorldClim and CHELSA are CC BY but sit behind hosts this build cannot reach. A state average would not be the isotherm map the printed atlas shows, so it is not offered as one.",
    "mapsplus-winds": "Station wind roses are point observations, not a vector layer, and IMD does not publish them as open data. The rainfall half of this title is live under 'Annual rainfall normals'.",
    "mapsplus-humidity": "Same blocker as temperature: IMD publishes relative humidity as a gridded raster with no open vector release, and a state average is not an isohyet.",
    "mapsplus-forest-types": "Champion & Seth is a textual regional classification. FSI publishes forest-type plates as print and PDF; there is no open vector file to attribute, and hand-building the polygon set would invent the type boundaries.",
    "mapsplus-biogeographic": "The ten Wildlife Institute of India bio-geographic zones exist as printed maps and book chapters, not as an open vector dataset. The wildlife half of this title is live as the parks, tiger-reserve, biosphere-reserve and Ramsar layers.",
    "mapsplus-basins": "Basin polygons need a watershed dataset. Centrelines cannot be dissolved into basins without inventing divides, and no licensed basin file is reachable from this build — HydroBASINS is not on GitHub and hydrosheds.org is not reachable.",
    "mapsplus-hazards": "The Bhuvan/NRSC hazard sets forbid derivative works and republication, and the flood, drought, cyclone and landslide layers have no open vector source this atlas may redistribute. The seismic half of this title is live.",
    "economy-cash-crops": "Agricultural Statistics at a Glance prints the top ten states per crop with an all-India total, not all 36. A ten-state choropleth would leave most of the country blank while implying zero, so it is not drawn.",
    "economy-industries": "ASI gives state totals of factories and workers, not plant locations, and there is no spatial layer. The state annexure is a PDF that has not been transcribed.",
    "history-1947": "No open vector of the 1947 provinces and the 565 princely states exists. Hand-drawing them would be invention, not data.",
    "history-1956": "No open vector of the States Reorganisation Act 1956 boundaries exists; the fourteen-state map survives only as printed maps.",
}


def main():
    cat = json.load(open(CATALOG, encoding="utf-8"))
    by_id = {m["id"]: i for i, m in enumerate(cat["maps"])}

    for entry in LAYER_ENTRIES:
        if entry["id"] in by_id:
            cat["maps"][by_id[entry["id"]]] = entry
        else:
            cat["maps"].append(entry)

    missing = []
    for key, reason in BLOCKERS.items():
        if key not in by_id:
            missing.append(key)
            continue
        cat["maps"][by_id[key]]["blocker"] = reason

    still = [m["id"] for m in cat["maps"]
             if m.get("kind") == "unavailable" and not m.get("blocker")]
    cat["note"] = (
        "One entry per map the drawer offers. Every numeric series is a key in "
        "data/meta/indicators.json; every categorical series is a key in "
        "data/meta/categories.json; a `layer` entry points at an Explore layer "
        "that is already drawn. Every entry carries the source and year it came "
        "from, and every `unavailable` entry carries `blocker` — the reason no "
        "dataset ships — so a grey row explains itself instead of just being grey."
    )

    with open(CATALOG, "w", encoding="utf-8") as fh:
        json.dump(cat, fh, indent=1, ensure_ascii=False)
        fh.write("\n")

    counts = {}
    for m in cat["maps"]:
        counts[m.get("kind")] = counts.get(m.get("kind"), 0) + 1
    print("catalog kinds:", counts)
    if missing:
        print("BLOCKER for unknown id:", missing)
    if still:
        print("unavailable rows still without a blocker:", still)


if __name__ == "__main__":
    main()

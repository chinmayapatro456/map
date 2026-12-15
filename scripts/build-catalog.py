#!/usr/bin/env python3
"""Build the thematic catalog from verified source tables.

    python3 scripts/build-catalog.py data/raw/indicators-source.json \
                                    data/raw/heritage-sites-source.json

Inputs
------
indicators-source.json   { "series": { key: {title, unit, year, source_name,
                            source_url, note, values: {State/UT name: number}} } }
heritage-sites-source.json { "collections": { key: {title, era, source_name,
                            source_url, sites: [{name, lat, lon, state, note,
                            in_india}]} } }

Outputs
-------
data/meta/indicators.json   the two geometry-derived series already there, plus
                            every numeric series here, keyed by Census st_code
data/meta/catalog.json      one entry per map the drawer can offer, with the
                            source, year and coverage printed under the legend
data/history/sites.json     the heritage collections, as pins

Series that could not be sourced are written into the catalog as
kind "unavailable" rather than filled with an estimate: the drawer shows them
as "not bundled" so a reader can see the gap.
"""
import json
import os
import sys

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
INDEX = os.path.join(HERE, "data", "districts", "_index.json")
INDICATORS = os.path.join(HERE, "data", "meta", "indicators.json")
CATALOG = os.path.join(HERE, "data", "meta", "catalog.json")
SITES = os.path.join(HERE, "data", "history", "sites.json")

# series key -> (mode, group, display title, unit shown in the legend)
SPEC = [
    ("density_2011", "mapsplus", "Political Atlas", "Population density", "per km²"),
    ("population_2011", "mapsplus", "Political Atlas", "Population", "persons"),
    ("forest_cover_pct", "mapsplus", "Soils, Forests & Vegetation", "Forest cover as share of area", "%"),
    ("forest_cover_km2", "mapsplus", "Soils, Forests & Vegetation", "Forest cover", "km²"),
    ("rice_production", "economy", "Agriculture, Crops & Irrigation", "Rice production", "thousand tonnes"),
    ("wheat_production", "economy", "Agriculture, Crops & Irrigation", "Wheat production", "thousand tonnes"),
    ("coal_production", "economy", "Minerals, Fuels & Atomic", "Coal production", "million tonnes"),
    ("crude_oil_production", "economy", "Minerals, Fuels & Atomic", "Crude oil production", "thousand tonnes"),
    ("installed_power_mw", "economy", "Industries, Power & Transport", "Installed power capacity", "MW"),
    ("hdi", "economy", "Population, Society & HDI", "Human Development Index", "index"),
    ("literacy_2011", "economy", "Population, Society & HDI", "Literacy rate", "%"),
    ("sex_ratio_2011", "economy", "Population, Society & HDI", "Sex ratio", "females per 1000 males"),
]

# maps the report asks for that no reachable source could be verified for
UNAVAILABLE = [
    {
        "id": "mapsplus-rainfall",
        "mode": "mapsplus",
        "group": "Climate & Monsoon",
        "title": "Rainfall distribution",
        "kind": "unavailable",
        "note": "No state-wise rainfall table could be verified from a machine-readable source; IMD publishes district normals as PDFs. Add a series to indicators.json and a row to scripts/build-catalog.py to switch this on.",
    },
    {
        "id": "mapsplus-koppen",
        "mode": "mapsplus",
        "group": "Climate & Monsoon",
        "title": "Köppen climate regions",
        "kind": "unavailable",
        "note": "A Köppen classification is a climate-region polygon set, not a state-level value, so it cannot be shaded from a state table. It needs its own geometry file in data/themes/.",
    },
    {
        "id": "mapsplus-soils",
        "mode": "mapsplus",
        "group": "Soils, Forests & Vegetation",
        "title": "Soil distribution",
        "kind": "unavailable",
        "note": "Soil order is a polygon layer from NBSS&LUP, not a state-level number. Needs a simplified soil map in data/themes/.",
    },
    {
        "id": "mapsplus-forest-types",
        "mode": "mapsplus",
        "group": "Soils, Forests & Vegetation",
        "title": "NCERT forest types",
        "kind": "unavailable",
        "note": "Champion & Seth forest types are mapped as regions; no verifiable state-level table exists, so no series is bundled.",
    },
    {
        "id": "history-1947",
        "mode": "history",
        "group": "Political boundaries",
        "title": "India at Independence, 1947",
        "kind": "unavailable",
        "note": "The 1947 provincial boundaries are not in this repository and could not be sourced; drawing them from memory would be a guess, so the map is not offered.",
    },
    {
        "id": "history-1956",
        "mode": "history",
        "group": "Political boundaries",
        "title": "India in 1956 (14 states)",
        "kind": "unavailable",
        "note": "Same reason as 1947: no boundary geometry could be sourced, and an invented outline would be worse than an absent one.",
    },
]


def main(ind_path, sites_path):
    index = json.load(open(INDEX, encoding="utf-8"))
    by_name = {e["name"]: e["st_code"] for e in index}

    indicators = json.load(open(INDICATORS, encoding="utf-8"))
    src = json.load(open(ind_path, encoding="utf-8"))

    catalog = {
        "note": "One entry per map the drawer offers. Every numeric series is a key in data/meta/indicators.json; every entry carries the source and year it came from.",
        "maps": [],
    }

    unmatched = set()
    for key, mode, group, title, unit in SPEC:
        series = src["series"].get(key)
        if not series:
            continue
        values = {}
        for name, value in series["values"].items():
            code = by_name.get(name)
            if code is None:
                unmatched.add(name)
                continue
            indicators.setdefault(code, {})[key] = value
            values[code] = value
        if not values:
            continue
        covered = len(values)
        catalog["maps"].append(
            {
                "id": key,
                "mode": mode,
                "group": group,
                "title": title,
                "kind": "numeric",
                "key": key,
                "unit": unit,
                "year": series.get("year", ""),
                "source": series.get("source_name", ""),
                "source_url": series.get("source_url", ""),
                "coverage": "%d of %d states/UTs" % (covered, len(index)),
                "note": series.get("note", ""),
            }
        )
        print("%-22s %-9s %2d/%d  %s" % (key, mode, covered, len(index), series.get("year", "")))

    catalog["maps"].extend(UNAVAILABLE)

    # keep the file stable and readable
    with open(INDICATORS, "w", encoding="utf-8") as fh:
        json.dump(indicators, fh, ensure_ascii=False, indent=1, sort_keys=True)
    with open(CATALOG, "w", encoding="utf-8") as fh:
        json.dump(catalog, fh, ensure_ascii=False, indent=1)

    # heritage pins
    hs = json.load(open(sites_path, encoding="utf-8"))
    out = {"note": "Heritage and historical site collections drawn as pins in History & Art mode.", "collections": {}}
    for key, col in hs.get("collections", {}).items():
        sites = [s for s in col.get("sites", []) if isinstance(s.get("lat"), (int, float)) and isinstance(s.get("lon"), (int, float))]
        out["collections"][key] = {
            "title": col.get("title", key),
            "era": col.get("era", ""),
            "source_name": col.get("source_name", ""),
            "source_url": col.get("source_url", ""),
            "sites": sites,
        }
        print("sites %-10s %d" % (key, len(sites)))

    os.makedirs(os.path.dirname(SITES), exist_ok=True)
    with open(SITES, "w", encoding="utf-8") as fh:
        json.dump(out, fh, ensure_ascii=False, indent=1)

    if unmatched:
        print("UNMATCHED state names (not written):", sorted(unmatched))
    print("wrote %s, %s, %s" % (INDICATORS, CATALOG, SITES))


if __name__ == "__main__":
    if len(sys.argv) < 3:
        sys.exit(__doc__)
    main(sys.argv[1], sys.argv[2])

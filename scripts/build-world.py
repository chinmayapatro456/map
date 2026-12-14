#!/usr/bin/env python3
"""Build data/world/countries.geojson for the World atlas mode.

    python3 scripts/build-world.py /path/to/ne_110m_admin_0_countries.json

Natural Earth 1:110m countries carries the figures the World mode shades:
population, GDP, income group and continent (POP_EST / GDP_MD_EST /
INCOME_GRP / CONTINENT, with their reference years). This script keeps
those, drops the other ~60 fields, rounds coordinates to 2 decimals and
writes one small file.

India's outline is replaced by the union of data/india-states.geojson, so
the World layer shows exactly the same border as the Explore atlas instead
of Natural Earth's own depiction. Everything else is Natural Earth.

Source: Natural Earth 1:110m cultural vectors, public domain (CC0).
Mirror: https://cdn.jsdelivr.net/gh/martynafford/natural-earth-geojson/110m/cultural/ne_110m_admin_0_countries.json

Requires: shapely.
"""
import json
import os
import sys

from shapely.geometry import shape, mapping
from shapely.ops import unary_union

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
STATES = os.path.join(HERE, "data", "india-states.geojson")
OUT = os.path.join(HERE, "data", "world", "countries.geojson")

KEEP = {
    "NAME": "name",
    "NAME_LONG": "name_long",
    "ISO_A3": "iso3",
    "ADM0_A3": "adm0_a3",
    "CONTINENT": "continent",
    "SUBREGION": "subregion",
    "REGION_UN": "region",
    "POP_EST": "pop",
    "POP_YEAR": "pop_year",
    "GDP_MD_EST": "gdp_md",
    "GDP_YEAR": "gdp_year",
    "INCOME_GRP": "income_grp",
    "ECONOMY": "economy",
}


def round_coords(node, nd=2):
    if isinstance(node, (int, float)):
        return round(float(node), nd)
    if isinstance(node, list):
        return [round_coords(x, nd) for x in node]
    return node


def main(src):
    with open(src, encoding="utf-8") as fh:
        world = json.load(fh)
    with open(STATES, encoding="utf-8") as fh:
        states = json.load(fh)

    india = unary_union([shape(f["geometry"]) for f in states["features"]])
    india_geom = mapping(india)
    print("India outline from %d state/UT polygons" % len(states["features"]))

    out = []
    replaced = False
    for feat in world["features"]:
        src_props = feat["properties"]
        iso3 = src_props.get("ISO_A3") or src_props.get("ADM0_A3") or ""
        props = {}
        for k, name in KEEP.items():
            v = src_props.get(k)
            if v is None or v == -99:
                continue
            props[name] = v
        props["iso3"] = iso3
        if iso3 == "IND":
            props["border_note"] = "outline from the atlas boundary file"
            geom = india_geom
            replaced = True
        else:
            geom = feat["geometry"]
        out.append(
            {
                "type": "Feature",
                "properties": props,
                "geometry": {"type": geom["type"], "coordinates": round_coords(geom["coordinates"])},
            }
        )

    if not replaced:
        print("WARNING: no IND feature found in the Natural Earth file", file=sys.stderr)

    fc = {
        "type": "FeatureCollection",
        "properties": {
            "note": "Natural Earth 1:110m countries with India's outline taken from data/india-states.geojson.",
            "sources": {
                "geometry": "Natural Earth 1:110m cultural vectors (public domain)",
                "population": "Natural Earth POP_EST (UN population estimates, see pop_year)",
                "gdp": "Natural Earth GDP_MD_EST (million USD, see gdp_year)",
                "income": "World Bank income group, as carried by Natural Earth",
            },
        },
        "features": out,
    }

    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, "w", encoding="utf-8") as fh:
        json.dump(fc, fh, ensure_ascii=False, separators=(",", ":"))
    print("%s — %d features, %.0f KB" % (OUT, len(out), os.path.getsize(OUT) / 1024))


if __name__ == "__main__":
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    main(sys.argv[1])

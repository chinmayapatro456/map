#!/usr/bin/env python3
"""Build the atlas data layer from one national India district GeoJSON.

    python3 scripts/build-data.py data/raw/india-districts.geojson

Outputs
-------
data/india-states.geojson       36 state/UT polygons, dissolved from their districts
data/districts/<slug>.geojson   one file per state/UT, minified
data/districts/_index.json      name -> slug -> file (+ district count, bbox)
data/meta/search-index.json     flat search list for states and districts
data/meta/indicators.json       numbers derived from the geometry itself
                                (districts, mapped area km2) for the choropleth

Everything is derived from the one national file, so the state outline is literally
the union of its districts and a click can never reveal a district outside the border.

Requires: shapely (only for the dissolve step).
"""
import json
import math
import os
import re
import sys

from shapely.geometry import shape, mapping
from shapely.ops import unary_union

R = 6378137.0  # WGS84 equatorial radius, metres


def slug(name):
    s = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")
    return s


def rings(geom):
    """Yield every coordinate ring of a Polygon/MultiPolygon."""
    if geom["type"] == "Polygon":
        yield from geom["coordinates"]
    elif geom["type"] == "MultiPolygon":
        for poly in geom["coordinates"]:
            yield from poly


def round_geom(geom, nd=5):
    def r(c):
        return [round(c[0], nd), round(c[1], nd)]

    if geom["type"] == "Polygon":
        geom["coordinates"] = [[r(c) for c in ring] for ring in geom["coordinates"]]
    elif geom["type"] == "MultiPolygon":
        geom["coordinates"] = [
            [[r(c) for c in ring] for ring in poly] for poly in geom["coordinates"]
        ]
    return geom


def bbox(geom):
    xs, ys = [], []
    for ring in rings(geom):
        for x, y in ring:
            xs.append(x)
            ys.append(y)
    return [min(xs), min(ys), max(xs), max(ys)]


def ring_area(coords):
    """Spherical ring area in m2 (same method as Turf's area)."""
    if len(coords) < 3:
        return 0.0
    total = 0.0
    for i in range(len(coords) - 1):
        p1, p2 = coords[i], coords[i + 1]
        total += math.radians(p2[0] - p1[0]) * (
            2 + math.sin(math.radians(p1[1])) + math.sin(math.radians(p2[1]))
        )
    return abs(total * R * R / 2.0)


def geom_area_km2(geom):
    total = 0.0
    if geom["type"] == "Polygon":
        for i, ring in enumerate(geom["coordinates"]):
            a = ring_area(ring)
            total += a if i == 0 else -a
    elif geom["type"] == "MultiPolygon":
        for poly in geom["coordinates"]:
            for i, ring in enumerate(poly):
                a = ring_area(ring)
                total += a if i == 0 else -a
    return round(abs(total) / 1e6, 1)


def main():
    src = sys.argv[1] if len(sys.argv) > 1 else "data/raw/india-districts.geojson"
    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    os.chdir(root)

    with open(src, encoding="utf-8") as fh:
        national = json.load(fh)

    feats = national["features"]
    props0 = feats[0]["properties"]
    key = "st_nm" if "st_nm" in props0 else "ST_NM"

    groups = {}
    for f in feats:
        p = f["properties"]
        groups.setdefault(p[key], []).append(f)

    os.makedirs("data/districts", exist_ok=True)
    os.makedirs("data/meta", exist_ok=True)

    # `districts` and `area_km2` are the only indicators this script owns. Anything
    # else already in the file (literacy, forest cover, power capacity …) is carried
    # over untouched, so a boundary rebuild never silently drops an indicator.
    try:
        with open("data/meta/indicators.json", encoding="utf-8") as fh:
            prior_indicators = json.load(fh)
    except (OSError, ValueError):
        prior_indicators = {}

    index, search, indicators, state_features = [], [], {}, []

    for name in sorted(groups):
        raw_items = groups[name]
        st_code = str(raw_items[0]["properties"].get("st_code", ""))
        sl = slug(name)

        # Some sources split one district into several polygon features, or carry a
        # feature with no district name at all. Merge same-named districts into one
        # feature and drop the nameless ones, so counts match what the map shows.
        by_name = {}
        for f in raw_items:
            dname = (f["properties"].get("district") or "").strip()
            if not dname:
                continue
            by_name.setdefault(dname, []).append(f)
        items = []
        for dname in sorted(by_name):
            parts = by_name[dname]
            dt_code = str(parts[0]["properties"].get("dt_code", ""))
            if len(parts) == 1:
                geom = parts[0]["geometry"]
            else:
                geom = json.loads(
                    json.dumps(mapping(unary_union([shape(p["geometry"]) for p in parts])))
                )
            items.append(
                {
                    "type": "Feature",
                    "properties": {
                        "district": dname,
                        "dt_code": dt_code,
                        "st_nm": name,
                        "st_code": st_code,
                    },
                    "geometry": round_geom(geom),
                }
            )

        # --- per-state district file ---------------------------------------
        payload = {"type": "FeatureCollection", "features": items}
        with open(f"data/districts/{sl}.geojson", "w", encoding="utf-8") as fh:
            json.dump(payload, fh, separators=(",", ":"), ensure_ascii=False)

        # --- dissolved state polygon ---------------------------------------
        union = unary_union([shape(f["geometry"]) for f in items])
        geom = mapping(union)
        geom = round_geom(json.loads(json.dumps(geom)))
        sb = bbox(geom)
        state_features.append(
            {
                "type": "Feature",
                "properties": {
                    "st_nm": name,
                    "st_code": st_code,
                    "slug": sl,
                    "districts": len(items),
                },
                "geometry": geom,
            }
        )

        index.append(
            {
                "name": name,
                "slug": sl,
                "file": sl + ".geojson",
                "st_code": st_code,
                "districts": len(items),
                "bbox": [round(v, 4) for v in sb],
            }
        )
        rec = dict(prior_indicators.get(st_code) or {})
        rec["districts"] = len(items)
        rec["area_km2"] = geom_area_km2(geom)
        indicators[st_code] = rec

        search.append(
            {
                "name": name,
                "type": "state",
                "state": name,
                "st_code": st_code,
                "file": sl + ".geojson",
                "bbox": [round(v, 4) for v in sb],
            }
        )
        for f in items:
            db = bbox(f["geometry"])
            search.append(
                {
                    "name": f["properties"]["district"],
                    "type": "district",
                    "state": name,
                    "st_code": st_code,
                    "file": sl + ".geojson",
                    "bbox": [round(v, 4) for v in db],
                }
            )

    states = {
        "type": "FeatureCollection",
        "features": sorted(state_features, key=lambda f: f["properties"]["st_nm"]),
    }
    with open("data/india-states.geojson", "w", encoding="utf-8") as fh:
        json.dump(states, fh, separators=(",", ":"), ensure_ascii=False)

    with open("data/districts/_index.json", "w", encoding="utf-8") as fh:
        json.dump(index, fh, separators=(",", ":"), ensure_ascii=False)

    with open("data/meta/search-index.json", "w", encoding="utf-8") as fh:
        json.dump(search, fh, separators=(",", ":"), ensure_ascii=False)

    with open("data/meta/indicators.json", "w", encoding="utf-8") as fh:
        json.dump(indicators, fh, indent=2, ensure_ascii=False, sort_keys=True)

    print(f"{len(feats)} districts, {len(index)} states/UTs")
    print("states file:", round(os.path.getsize("data/india-states.geojson") / 1024), "KB")
    tot = sum(
        os.path.getsize("data/districts/" + e["file"]) for e in index
    )
    print("district files:", round(tot / 1024), "KB total")
    big = sorted(index, key=lambda e: -os.path.getsize("data/districts/" + e["file"]))[:3]
    for e in big:
        print("  largest:", e["file"], round(os.path.getsize("data/districts/" + e["file"]) / 1024), "KB")


if __name__ == "__main__":
    main()

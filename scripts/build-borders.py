#!/usr/bin/env python3
"""Build data/meta/borders.json — who touches whom, and how much border they share.

    python3 scripts/build-borders.py

Output
------
data/meta/borders.json
    states.<st_code>    -> { name, neighbours:[{st_code,name,km}], countries:[{iso3,name,km}] }
    countries.<iso3>    -> { name, neighbours:[{iso3,name,km}] }
    _meta               -> method, tolerances, vintage, limitations

Why a build step instead of runtime geometry
--------------------------------------------
The Border & Neighbour Inspector (assets/js/tools.js) needs adjacency the moment a
state is clicked. Computing it in the browser would mean comparing every boundary
vertex of one state against every vertex of the other thirty-five on each click —
slow on a phone, and unreliable when two sources disagree by a few hundred metres.
Doing it once here, with shapely, gives an exact shared length in kilometres and a
file the browser can read in one request.

Method
------
* Domestic pairs: the part of state A's boundary that lies within TOL_STATE of state B
  is measured and read as the shared border. A pair is listed when that length is at
  least MIN_KM.
* State -> country: same test against the world polygons, with a wider tolerance,
  because Natural Earth coastlines and the India boundary come from different
  sources. Figures are therefore approximate and are labelled that way in the UI.
* Country -> country: same test, world polygons only.

Requires: shapely.
"""
import json
import math
import os
import sys

from shapely.geometry import shape

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

TOL_STATE = 0.004          # ~440 m — enough for dissolve rounding, tight enough to skip straits
TOL_STATE_COUNTRY = 0.06   # ~6.6 km — different sources, so borders are only approximate
TOL_COUNTRY = 0.03         # ~3.3 km
MIN_KM = 1.0               # a shared border shorter than this is a corner, not a border

# Natural Earth draws a few disputed areas and dependencies as their own polygons.
# They belong on the world map, but calling one of them a "neighbouring country"
# would assert a position on a contested border, so they are kept out of the
# adjacency lists and named here instead.
NON_STATE_UNITS = {
    "KAS": "Siachen Glacier (disputed area, drawn on the map)",
    "ESH": "Western Sahara (disputed territory)",
    "SOL": "Somaliland (self-declared, not universally recognised)",
    "CYN": "Northern Cyprus (self-declared, not universally recognised)",
    "KOS": "Kosovo (status contested between states)",
    "IOA": "Indian Ocean Territories (Australian dependency)",
}


# ------------------------------------------------------------------ geometry
def haversine(a, b):
    r = 6371.0088
    p1, p2 = math.radians(a[1]), math.radians(b[1])
    dp = p2 - p1
    dl = math.radians(b[0] - a[0])
    h = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(h))


def lines(geom):
    """Yield coordinate lists for every line in a (multi)geometry."""
    if geom.is_empty:
        return
    t = geom.geom_type
    if t in ("LineString", "LinearRing"):
        yield list(geom.coords)
    elif t in ("MultiLineString", "GeometryCollection"):
        for g in geom.geoms:
            yield from lines(g)
    elif t in ("Polygon", "MultiPolygon"):
        # boundary results can come back as polygons after a buffer; take their rings
        polys = [geom] if t == "Polygon" else list(geom.geoms)
        for p in polys:
            yield list(p.exterior.coords)


def km_of(geom):
    total = 0.0
    for line in lines(geom):
        for a, b in zip(line[:-1], line[1:]):
            total += haversine(a, b)
    return total


def load(path):
    with open(os.path.join(ROOT, path), encoding="utf-8") as fh:
        return json.load(fh)


# ------------------------------------------------------------------- builder
def main():
    states_geo = load("data/india-states.geojson")
    world_geo = load("data/world/countries.geojson")

    states = []
    for f in states_geo["features"]:
        p = f["properties"]
        if not f.get("geometry"):
            continue
        states.append(
            {
                "code": str(p.get("st_code", "")),
                "name": p.get("st_nm", ""),
                "geom": shape(f["geometry"]),
            }
        )
    states.sort(key=lambda s: s["name"])

    countries = []
    skipped = []
    for f in world_geo["features"]:
        p = f["properties"]
        if not f.get("geometry") or not p.get("iso3"):
            continue
        if p["iso3"] in NON_STATE_UNITS:
            skipped.append(p["iso3"])
            continue
        countries.append(
            {
                "iso3": p["iso3"],
                "name": p.get("name") or p["iso3"],
                "geom": shape(f["geometry"]),
            }
        )
    countries.sort(key=lambda c: c["name"])

    out_states = {s["code"]: {"name": s["name"], "neighbours": [], "countries": []} for s in states}
    out_countries = {c["iso3"]: {"name": c["name"], "neighbours": []} for c in countries}

    # --- domestic pairs -----------------------------------------------------
    for i, a in enumerate(states):
        a_buf = a["geom"].buffer(TOL_STATE)
        for b in states[i + 1:]:
            if not a_buf.intersects(b["geom"]):
                continue
            shared = a["geom"].boundary.intersection(b["geom"].buffer(TOL_STATE))
            km = km_of(shared)
            if km < MIN_KM:
                continue
            out_states[a["code"]]["neighbours"].append(
                {"st_code": b["code"], "name": b["name"], "km": round(km, 1)}
            )
            out_states[b["code"]]["neighbours"].append(
                {"st_code": a["code"], "name": a["name"], "km": round(km, 1)}
            )

    # --- country pairs ------------------------------------------------------
    for i, a in enumerate(countries):
        a_buf = a["geom"].buffer(TOL_COUNTRY)
        for b in countries[i + 1:]:
            if not a_buf.intersects(b["geom"]):
                continue
            shared = a["geom"].boundary.intersection(b["geom"].buffer(TOL_COUNTRY))
            km = km_of(shared)
            if km < MIN_KM:
                continue
            out_countries[a["iso3"]]["neighbours"].append(
                {"iso3": b["iso3"], "name": b["name"], "km": round(km, 1)}
            )
            out_countries[b["iso3"]]["neighbours"].append(
                {"iso3": a["iso3"], "name": a["name"], "km": round(km, 1)}
            )

    # --- state -> country (India's international borders) -------------------
    for s in states:
        s_buf = s["geom"].buffer(TOL_STATE_COUNTRY)
        for c in countries:
            if c["iso3"] == "IND":
                continue
            if not s_buf.intersects(c["geom"]):
                continue
            shared = s["geom"].boundary.intersection(c["geom"].buffer(TOL_STATE_COUNTRY))
            km = km_of(shared)
            if km < MIN_KM:
                continue
            out_states[s["code"]]["countries"].append(
                {"iso3": c["iso3"], "name": c["name"], "km": round(km, 1)}
            )

    for rec in out_states.values():
        rec["neighbours"].sort(key=lambda r: -r["km"])
        rec["countries"].sort(key=lambda r: -r["km"])
    for rec in out_countries.values():
        rec["neighbours"].sort(key=lambda r: -r["km"])

    payload = {
        "_meta": {
            "schema": "states.<st_code>.{name,neighbours[{st_code,name,km}],countries[{iso3,name,km}]}, countries.<iso3>.{name,neighbours[{iso3,name,km}]}",
            "generated": "2026-12-15",
            "method": "shapely boundary/buffer intersection; lengths summed with the haversine formula",
            "tolerances_deg": {
                "state_state": TOL_STATE,
                "state_country": TOL_STATE_COUNTRY,
                "country_country": TOL_COUNTRY,
            },
            "sources": [
                "data/india-states.geojson (dissolved from the national district file)",
                "data/world/countries.geojson (Natural Earth 1:50m, via scripts/build-world.py)",
            ],
            "limitations": [
                "Domestic shared lengths are close to the mapped border, not to Survey of India figures; the boundary file is simplified.",
                "State-to-country lengths are approximate: the two datasets do not share vertices, so a tolerance of about 6 km is used.",
                "A pair is listed only when the shared border is at least 1 km, so point corners and single-vertex touches are excluded.",
                "Coastlines and maritime boundaries are not borders: no sea neighbour is listed.",
                "Disputed areas and dependencies drawn on the world map are not listed as border neighbours, so no contested status is asserted here.",
            ],
            "excluded_units": NON_STATE_UNITS,
        },
        "states": out_states,
        "countries": out_countries,
    }

    os.makedirs(os.path.join(ROOT, "data/meta"), exist_ok=True)
    path = os.path.join(ROOT, "data/meta/borders.json")
    with open(path, "w", encoding="utf-8") as fh:
        json.dump(payload, fh, separators=(",", ":"), ensure_ascii=False)

    pairs = sum(len(v["neighbours"]) for v in out_states.values()) // 2
    intl = sum(len(v["countries"]) for v in out_states.values())
    cpairs = sum(len(v["neighbours"]) for v in out_countries.values()) // 2
    print(f"{len(out_states)} states/UTs, {pairs} domestic neighbour pairs, {intl} state-country pairs")
    print(f"{len(out_countries)} countries, {cpairs} country neighbour pairs")
    if skipped:
        print("excluded non-state units:", ", ".join(sorted(skipped)))
    print("borders.json:", round(os.path.getsize(path) / 1024), "KB")
    return 0


if __name__ == "__main__":
    sys.exit(main())

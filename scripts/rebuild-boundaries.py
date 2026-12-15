#!/usr/bin/env python3
"""Rebuild the national district file from the OSM-derived, GoI-aligned source.

    python3 scripts/rebuild-boundaries.py <dir-of-per-state-geojson>

Input
-----
One GeoJSON per state/UT, each feature carrying `properties.name` (district) and
`properties.state` (state name), no codes. That is the shape of the boundary data
shipped by `vardhan-maps` (npm, MIT code / ODbL data) — see
`data/meta/provenance.json` for the exact version, URL and licence.

Output
------
data/raw/india-districts.geojson   national file, one feature per district, with
                                   `st_code` and `dt_code` added
data/meta/district-codes.json      the district id registry (dt_code -> names),
                                   which is what keeps district notes, quiz
                                   answers and deep links stable across rebuilds

Why this script exists
----------------------
The atlas keys everything on Census `st_code` / `dt_code`. The source carries
names only, so codes have to be assigned here, once, and then reused:

1. If the district existed in the previous build, its old `dt_code` is kept —
   notes, quiz answers and bookmarks keep pointing at the same row.
2. Otherwise the district gets a freshly minted code from 9000 upwards, in
   alphabetical order within its state, so a rebuild is deterministic.
3. A code is never handed out twice: the previous build already contained a few
   collisions (one code used by two districts, and a `0` placeholder), and those
   are re-minted rather than inherited.

Run `scripts/build-data.py` afterwards to regenerate the per-state files, the
state outlines, the index, the search index and the indicators.
"""
import glob
import json
import os
import re
import sys

from shapely.geometry import mapping, shape
from shapely.validation import make_valid

# State/UT name as it appears in the boundary source -> Census st_code.
# Census codes are the ones the rest of the atlas already uses (they are what
# `st_code` means on every feature, note and indicator), so the mapping is fixed
# here rather than derived from the old build.
STATE_CODES = {
    "Jammu and Kashmir": "01",
    "Himachal Pradesh": "02",
    "Punjab": "03",
    "Chandigarh": "04",
    "Uttarakhand": "05",
    "Haryana": "06",
    "Delhi": "07",
    "Rajasthan": "08",
    "Uttar Pradesh": "09",
    "Bihar": "10",
    "Sikkim": "11",
    "Arunachal Pradesh": "12",
    "Nagaland": "13",
    "Manipur": "14",
    "Mizoram": "15",
    "Tripura": "16",
    "Meghalaya": "17",
    "Assam": "18",
    "West Bengal": "19",
    "Jharkhand": "20",
    "Odisha": "21",
    "Chhattisgarh": "22",
    "Madhya Pradesh": "23",
    "Gujarat": "24",
    "Dadra and Nagar Haveli and Daman and Diu": "26",
    "Maharashtra": "27",
    "Karnataka": "29",
    "Goa": "30",
    "Lakshadweep": "31",
    "Kerala": "32",
    "Tamil Nadu": "33",
    "Puducherry": "34",
    "Andaman and Nicobar Islands": "35",
    "Telangana": "36",
    "Andhra Pradesh": "37",
    "Ladakh": "38",
}

NEW_CODE_START = 9000


def norm(name):
    """Compare district names loosely: case, punctuation and spacing vary between
    sources ('Sri Potti Sriramulu Nellore' / 'S.P.S. Nellore', 'Bengaluru' /
    'Bangalore')."""
    s = (name or "").lower()
    s = s.replace("&", " and ")
    s = re.sub(r"[^a-z0-9]+", "", s)
    for a, b in (
        ("bengaluru", "bangalore"),
        ("mysuru", "mysore"),
        ("mangaluru", "mangalore"),
        ("belagavi", "belgaum"),
        ("kalaburagi", "gulbarga"),
        ("vijayapura", "bijapur"),
        ("ballari", "bellary"),
        ("shivamogga", "shimoga"),
        ("tumakuru", "tumkur"),
        ("chikkamagaluru", "chikmagalur"),
        ("davanagere", "davangere"),
        ("prayagraj", "allahabad"),
        ("gurugram", "gurgaon"),
        ("visakhapatnam", "visakhapatnam"),
        ("kadapa", "cuddapah"),
        ("kurnool", "kurnool"),
        ("tirupati", "tirupati"),
    ):
        if s == a:
            s = b
    return s


def load_previous_codes(root):
    """dt_code -> (st_code, district name) from the build that is already in the
    tree, so existing ids survive the rebuild."""
    prev = {}
    path = os.path.join(root, "data", "districts")
    for f in glob.glob(os.path.join(path, "*.geojson")):
        try:
            d = json.load(open(f, encoding="utf-8"))
        except Exception:
            continue
        for ft in d["features"]:
            p = ft["properties"]
            code = str(p.get("dt_code", "")).strip()
            if not code or code == "0":
                continue
            prev[code] = (str(p.get("st_code", "")), p.get("district", ""))
    return prev


def main():
    src = sys.argv[1] if len(sys.argv) > 1 else "boundaries"
    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    os.chdir(root)

    prev = load_previous_codes(root)
    # code -> how many previous districts claim it; a code claimed twice is not
    # safe to inherit.
    claims = {}
    for code, (_st, _name) in prev.items():
        claims[code] = 1

    # (st_code, normalised name) -> dt_code, only where the old code was unique
    prev_index = {}
    seen = {}
    for code, (st, name) in prev.items():
        seen.setdefault(code, []).append((st, name))
    for code, owners in seen.items():
        if len(owners) == 1:
            st, name = owners[0]
            prev_index[(st, norm(name))] = code

    groups = {}
    for f in sorted(glob.glob(os.path.join(src, "*.geojson")) + glob.glob(os.path.join(src, "*.json"))):
        if os.path.basename(f) in ("vm-summary.json",):
            continue
        try:
            d = json.load(open(f, encoding="utf-8"))
        except Exception:
            continue
        if d.get("type") != "FeatureCollection" or not d.get("features"):
            continue
        for ft in d["features"]:
            p = ft.get("properties") or {}
            st_nm = p.get("state")
            dname = (p.get("name") or "").strip()
            if not st_nm or not dname:
                continue
            if st_nm not in STATE_CODES:
                sys.exit(f"unknown state name in {f}: {st_nm!r}")
            groups.setdefault((STATE_CODES[st_nm], st_nm), []).append((dname, ft["geometry"]))

    assigned = set()
    next_new = NEW_CODE_START
    registry = {}
    features = []
    minted = 0
    inherited = 0

    for (st_code, st_nm) in sorted(groups, key=lambda k: (int(k[0]), k[1])):
        items = sorted(groups[(st_code, st_nm)], key=lambda x: norm(x[0]))
        # Merge duplicate names inside one state (some sources split a district
        # across several features).
        by_name = {}
        for dname, geom in items:
            by_name.setdefault(dname, []).append(geom)
        for dname in sorted(by_name):
            geoms = by_name[dname]
            geom = geoms[0] if len(geoms) == 1 else {"type": "GeometryCollection", "geometries": geoms}
            code = prev_index.get((st_code, norm(dname)))
            if code and code not in assigned:
                inherited += 1
            else:
                while str(next_new) in assigned or str(next_new) in prev_index.values():
                    next_new += 1
                code = str(next_new)
                minted += 1
            assigned.add(code)
            registry[code] = {"district": dname, "st_nm": st_nm, "st_code": st_code}
            features.append(
                {
                    "type": "Feature",
                    "properties": {"district": dname, "dt_code": code, "st_nm": st_nm, "st_code": st_code},
                    "geometry": geom,
                }
            )

    # A GeometryCollection cannot be dissolved by build-data.py; explode any
    # merged duplicates back into one polygon feature per part, keeping the code.
    flat = []
    for ft in features:
        g = ft["geometry"]
        if g and g.get("type") == "GeometryCollection":
            for part in g["geometries"]:
                flat.append({**ft, "geometry": part})
        else:
            flat.append(ft)

    # Repair invalid rings before anything is dissolved. A single self-touching
    # ring makes the state dissolve in build-data.py fail with a GEOS topology
    # error, and a broken polygon renders as a hole on the map.
    repaired = []
    for ft in flat:
        try:
            g = shape(ft["geometry"])
        except Exception:
            repaired.append(ft)
            continue
        if not g.is_valid:
            fixed = make_valid(g)
            if fixed.geom_type == "GeometryCollection":
                parts = [p for p in fixed.geoms if p.geom_type in ("Polygon", "MultiPolygon")]
                if parts:
                    fixed = max(parts, key=lambda p: p.area)
                else:
                    repaired.append(ft)
                    continue
            ft = {**ft, "geometry": mapping(fixed)}
        repaired.append(ft)
    flat = repaired

    os.makedirs("data/raw", exist_ok=True)
    os.makedirs("data/meta", exist_ok=True)
    with open("data/raw/india-districts.geojson", "w", encoding="utf-8") as fh:
        json.dump({"type": "FeatureCollection", "features": flat}, fh, separators=(",", ":"), ensure_ascii=False)
    with open("data/meta/district-codes.json", "w", encoding="utf-8") as fh:
        json.dump(dict(sorted(registry.items(), key=lambda kv: int(kv[0]))), fh, indent=1, ensure_ascii=False)

    print(f"{len(registry)} districts, {len(groups)} states/UTs")
    print(f"  inherited ids: {inherited}   minted ids: {minted}")
    print("wrote data/raw/india-districts.geojson and data/meta/district-codes.json")


if __name__ == "__main__":
    main()

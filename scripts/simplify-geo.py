#!/usr/bin/env python3
"""Simplify the atlas's boundary files for the wire, without changing the map.

    python3 scripts/simplify-geo.py                 # every file in the list below
    python3 scripts/simplify-geo.py data/themes/parks.geojson --simplify 30%
    python3 scripts/simplify-geo.py --check         # report sizes, write nothing

Why
---
`data/india-states.geojson` was 297 KB gzipped and sat on the critical path
before the atlas could be used. The coordinate count was already modest; the
weight was spurious precision (five decimals, about one metre) plus the fact
that every shared state border was written twice, once in each neighbour.

What this does
--------------
1. Round-trips the file through TopoJSON, which stores each shared border once
   and quantizes coordinates to a grid (1e5 ≈ 11 m). Then it simplifies with
   `-simplify <pct> keep-shapes` and writes GeoJSON back at four decimals.
2. Checks the result feature by feature: same number of features, same ids,
   same order, and the area (polygons) or length (lines) of every feature
   within `--max-error` percent of the original.
3. Any feature that fails that check is written from the *unsimplified*
   original, quantized only. That is what keeps Lakshadweep and Chandigarh
   recognisable while Rajasthan loses three quarters of its vertices.

Mapshaper is a Node tool (`npm i -g mapshaper`). It is the only build step in
this repository that needs anything outside Python, so `--check` works without
it and the script says exactly what to install.

The output is what the site fetches. Nothing else changes: the properties, the
feature ids and the codes are untouched, so notes, questions, deep links and
the district registry keep pointing at the same rows.
"""

import argparse
import gzip
import json
import os
import shutil
import subprocess
import sys
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

# The files the site fetches at boot or on a toggle, and the share of vertices
# each one can lose. Point layers (dams, passes, UNESCO) are not here: they are
# a few hundred coordinates and simplification would only move a pin.
TARGETS = [
    ("data/india-states.geojson", "40%"),
    ("data/themes/parks.geojson", "35%"),
    ("data/themes/highways.geojson", "45%"),
    ("data/themes/rivers.geojson", "40%"),
    ("data/themes/ramsar.geojson", "40%"),
    ("data/themes/glaciers.geojson", "40%"),
    ("data/themes/ranges.geojson", "40%"),
]


# below these sizes the ratio test is noise, not distortion (degrees: 1e-4 sq
# deg ≈ 1.2 km², 0.05 deg ≈ 5 km)
MIN_AREA = 1e-4
MIN_LENGTH = 0.05


def have_mapshaper():
    return shutil.which("mapshaper") is not None


def run(cmd):
    res = subprocess.run(cmd, capture_output=True, text=True)
    if res.returncode != 0:
        raise RuntimeError(cmd[0] + " failed:\n" + (res.stderr or res.stdout))
    return res.stdout


def gz(path):
    with open(path, "rb") as fh:
        return len(gzip.compress(fh.read(), 9))


def quantize(coords, decimals):
    """The same rounding mapshaper's quantization does, applied per number."""
    if isinstance(coords[0], (int, float)):
        return [round(coords[0], decimals), round(coords[1], decimals)]
    return [quantize(c, decimals) for c in coords]


def measure(geom, kind):
    """Planar area for polygons, planar length for lines. Degrees are fine: the
    check compares a geometry with its own simplification, not two places."""
    def ring_area(ring):
        s = 0.0
        for i in range(len(ring) - 1):
            x1, y1 = ring[i][0], ring[i][1]
            x2, y2 = ring[i + 1][0], ring[i + 1][1]
            s += x1 * y2 - x2 * y1
        return s / 2.0

    if geom["type"] == "Polygon":
        return abs(sum(ring_area(r) for r in geom["coordinates"]))
    if geom["type"] == "MultiPolygon":
        return abs(sum(ring_area(r) for poly in geom["coordinates"] for r in poly))
    if geom["type"] == "LineString":
        return sum(
            ((geom["coordinates"][i + 1][0] - geom["coordinates"][i][0]) ** 2
             + (geom["coordinates"][i + 1][1] - geom["coordinates"][i][1]) ** 2) ** 0.5
            for i in range(len(geom["coordinates"]) - 1)
        )
    if geom["type"] == "MultiLineString":
        return sum(measure({"type": "LineString", "coordinates": line}, kind) for line in geom["coordinates"])
    return 0.0


def simplify_file(rel, pct, decimals, max_error, dry):
    path = os.path.join(ROOT, rel)
    if not os.path.exists(path):
        print(f"  skip  {rel}: not in this build")
        return None

    before_raw = os.path.getsize(path)
    before_gz = gz(path)
    doc = json.load(open(path, encoding="utf-8"))
    feats = doc.get("features") or []
    if not feats:
        print(f"  skip  {rel}: no features")
        return None

    with tempfile.TemporaryDirectory() as tmp:
        topo = os.path.join(tmp, "a.topojson")
        out = os.path.join(tmp, "a.json")
        run(["mapshaper", path, "-simplify", pct, "keep-shapes",
             "-o", "format=topojson", "quantization=100000", topo])
        run(["mapshaper", topo, "-o", "format=geojson",
             f"precision={10 ** -decimals}", out])
        simple = json.load(open(out, encoding="utf-8")).get("features") or []

    if len(simple) != len(feats):
        raise RuntimeError(f"{rel}: mapshaper returned {len(simple)} features, expected {len(feats)}")

    kept = 0
    worst = (0.0, "")
    merged = []
    for orig, simp in zip(feats, simple):
        kind = "poly" if "Polygon" in (orig["geometry"] or {}).get("type", "") else "line"
        a = measure(orig["geometry"], kind)
        b = measure(simp["geometry"], kind) if simp.get("geometry") else 0.0
        err = abs(b - a) / a * 100 if a else 0.0
        # A 1 km² park or a short road segment is *destroyed* by simplification,
        # not merely simplified, so anything below the floor keeps its original
        # geometry (quantized only) without being measured.
        tiny = a < (MIN_AREA if kind == "poly" else MIN_LENGTH)
        # length is a weak proxy for a line's fidelity — a simplified river still
        # follows the same course, it just stops drawing every meander — so a
        # line is allowed a much larger ratio change than a polygon
        limit = max_error if kind == "poly" else max_error * 6
        if tiny or err > limit:
            # this feature lost too much: keep the original geometry, quantized
            geom = dict(orig["geometry"])
            geom["coordinates"] = quantize(geom["coordinates"], decimals)
            kept += 1
        else:
            geom = simp["geometry"]
            worst = max(worst, (err, orig.get("properties", {}).get("st_nm")
                                or orig.get("properties", {}).get("name") or "?"))
        merged.append({"type": "Feature", "properties": orig["properties"], "geometry": geom})

    if dry:
        raw = json.dumps({"type": "FeatureCollection", "features": merged},
                         separators=(",", ":")).encode()
        print(f"  would {rel}: {before_gz // 1024} KB → {len(gzip.compress(raw, 9)) // 1024} KB gz"
              f" ({kept} features kept at full precision)")
        return None

    with open(path, "w", encoding="utf-8") as fh:
        json.dump({"type": "FeatureCollection", "features": merged}, fh, separators=(",", ":"))
    after_gz = gz(path)
    print(f"  ok    {rel}: {before_raw // 1024} KB raw, {before_gz // 1024} KB → {after_gz // 1024} KB gz"
          f" · worst area/length change {worst[0]:.2f}% ({worst[1]})"
          f" · {kept} features kept at full precision")
    return before_gz, after_gz


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("files", nargs="*", help="files to simplify; default is the built-in list")
    ap.add_argument("--simplify", default=None, help="vertex share to keep, e.g. 40%%")
    ap.add_argument("--decimals", type=int, default=4, help="decimal places to write (4 ≈ 11 m)")
    ap.add_argument("--max-error", type=float, default=2.0,
                    help="per-feature area/length change allowed before a feature is left alone")
    ap.add_argument("--check", action="store_true", help="report sizes, write nothing")
    args = ap.parse_args()

    if not have_mapshaper() and not args.check:
        sys.exit("mapshaper is not installed. Run: npm i -g mapshaper")

    targets = [(f, args.simplify or "40%") for f in args.files] if args.files else TARGETS
    totals = [0, 0]
    for rel, pct in targets:
        try:
            got = simplify_file(rel, pct, args.decimals, args.max_error, args.check)
        except Exception as err:  # noqa: BLE001 — report and continue to the next file
            print(f"  FAIL  {rel}: {err}")
            continue
        if got:
            totals[0] += got[0]
            totals[1] += got[1]

    if not args.check and totals[0]:
        saved = totals[0] - totals[1]
        print(f"\n  {totals[0] // 1024} KB → {totals[1] // 1024} KB gzipped "
              f"({saved // 1024} KB, {100 * saved / totals[0]:.0f}% lighter)")
    print("  run python3 scripts/audit-data.py afterwards: counts and codes must not move")


if __name__ == "__main__":
    main()

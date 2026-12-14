#!/usr/bin/env python3
"""Build the two small indexes Agent 4's panels read.

    python3 scripts/build-search-layers.py           # write both
    python3 scripts/build-search-layers.py --check   # fail if they are stale

Outputs
-------
data/meta/search-layers.json        every named feature the atlas can fly to:
                                    rivers, ranges, parks, Ramsar wetlands,
                                    tiger and biosphere reserves, passes, dams,
                                    UNESCO properties, heritage sites, places in
                                    the news, world countries and world blocs.
data/notes/state-psc/_index.json    which state-PSC packs exist on disk, so the
                                    study panel can offer the tab without
                                    probing for files that are not there.

Why a second index instead of growing data/meta/search-index.json
-----------------------------------------------------------------
`search-index.json` is written by `scripts/build-data.py`, which regenerates it
from scratch every run and which another agent owns. Adding to it here would be
undone by the next `build-data.py`. So states and districts keep living in
`search-index.json`, everything else lives in `search-layers.json`, and
`search.js` merges the two at load time.

Nothing is invented: names, states and coordinates are read out of the files
that already ship, and every count in the output is counted, not typed.
"""

import json
import math
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_SEARCH = "data/meta/search-layers.json"
OUT_PSC = "data/notes/state-psc/_index.json"

GENERATED = "2026-12-15"


def load(rel):
    with open(os.path.join(ROOT, rel), encoding="utf-8") as fh:
        return json.load(fh)


def bbox_center(geom):
    """Centre of the bounding box. Honest for a label anchor, and the only thing
    we can claim about a line or a polygon without inventing a 'centre'."""
    xs, ys = [], []

    def walk(c):
        if not c:
            return
        if isinstance(c[0], (int, float)):
            xs.append(c[0])
            ys.append(c[1])
            return
        for part in c:
            walk(part)

    if not geom:
        return None
    walk(geom.get("coordinates"))
    if not xs:
        return None
    return [(min(xs) + max(xs)) / 2.0, (min(ys) + max(ys)) / 2.0]


def point_of(feature):
    geom = feature.get("geometry") or {}
    if geom.get("type") == "Point":
        c = geom.get("coordinates") or []
        return [c[0], c[1]] if len(c) >= 2 else None
    return bbox_center(geom)


def tidy(value):
    """Title-case the SHOUTED range names without touching the rest."""
    text = str(value or "").strip()
    if not text:
        return ""
    letters = [ch for ch in text if ch.isalpha()]
    if letters and all(ch.isupper() for ch in letters):
        text = text.title()
    return text


def entry(name, kind, group, lon, lat, zoom, meta="", state="", key=""):
    e = {
        "name": name,
        "type": kind,
        "group": group,
        "lon": round(float(lon), 4),
        "lat": round(float(lat), 4),
        "zoom": zoom,
    }
    if state:
        e["state"] = state
    if meta:
        e["meta"] = meta
    if key:
        e["key"] = key
    return e


def features(rel):
    data = load(rel)
    return data.get("features") or []


def build_search_layers():
    out = []
    seen = set()

    def add(e):
        if not e or not e.get("name"):
            return
        sig = (e["type"], e["name"].lower())
        if sig in seen:
            return
        seen.add(sig)
        out.append(e)

    # ---- rivers (lines: anchor on the bbox centre) -------------------------
    for f in features("data/themes/rivers.geojson"):
        p = f.get("properties") or {}
        name = tidy(p.get("name"))
        pt = point_of(f)
        if not name or not pt:
            continue
        bits = [p.get("kind") or "River"]
        if p.get("length_km"):
            bits.append(f"{round(float(p['length_km']))} km")
        add(entry(name, "river", "rivers", pt[0], pt[1], 5.2, " · ".join(bits)))

    # ---- ranges and plateaus ----------------------------------------------
    for f in features("data/themes/ranges.geojson"):
        p = f.get("properties") or {}
        name = tidy(p.get("name"))
        pt = point_of(f)
        if not name or not pt:
            continue
        add(entry(name, "range", "nature", pt[0], pt[1], 4.8, p.get("kind") or "Range"))

    # ---- national parks and sanctuaries -----------------------------------
    for f in features("data/themes/parks.geojson"):
        p = f.get("properties") or {}
        name = tidy(p.get("name"))
        pt = point_of(f)
        if not name or not pt:
            continue
        bits = [p.get("category") or "Protected area"]
        if p.get("since"):
            bits.append("notified " + str(p["since"]))
        add(entry(name, "park", "nature", pt[0], pt[1], 7.2, " · ".join(bits), p.get("state") or ""))

    # ---- Ramsar wetlands ---------------------------------------------------
    for f in features("data/themes/ramsar.geojson"):
        p = f.get("properties") or {}
        name = tidy(p.get("name"))
        pt = point_of(f)
        if not name or not pt:
            continue
        meta = "Ramsar wetland"
        if p.get("district"):
            meta += " · " + str(p["district"])
        add(entry(name, "wetland", "nature", pt[0], pt[1], 7.4, meta, p.get("state") or ""))

    # ---- Agent 2's point layers -------------------------------------------
    for rel, kind, group, label, zoom in [
        ("data/themes/passes.geojson", "pass", "nature", "Mountain pass", 7.0),
        ("data/themes/dams.geojson", "dam", "nature", "Dam / hydel project", 7.0),
        ("data/themes/tiger-reserves.geojson", "reserve", "nature", "Tiger reserve", 6.8),
        ("data/themes/biosphere-reserves.geojson", "reserve", "nature", "Biosphere reserve", 6.8),
        ("data/themes/unesco.geojson", "heritage", "heritage", "World Heritage property", 7.4),
    ]:
        try:
            rows = features(rel)
        except FileNotFoundError:
            continue
        for f in rows:
            p = f.get("properties") or {}
            name = tidy(p.get("name"))
            pt = point_of(f)
            if not name or not pt:
                continue
            bits = [label]
            if p.get("category") and p["category"] != label:
                bits = [p["category"]]
            if p.get("year_inscribed"):
                bits.append(str(p["year_inscribed"]))
            if p.get("notified_year"):
                bits.append("notified " + str(p["notified_year"]))
            add(entry(name, kind, group, pt[0], pt[1], zoom, " · ".join(bits),
                      p.get("state") or "", p.get("fid") or ""))

    # ---- places in the news ------------------------------------------------
    try:
        news = load("data/themes/places-in-news.json")
        for p in news.get("places") or []:
            name = tidy(p.get("name"))
            if not name or p.get("lon") is None or p.get("lat") is None:
                continue
            bits = ["In the news"]
            if p.get("date"):
                bits.append(str(p["date"]))
            if p.get("region"):
                bits.append(str(p["region"]))
            add(entry(name, "news", "news", p["lon"], p["lat"], 6.2, " · ".join(bits),
                      p.get("region") if p.get("country") == "India" else "", p.get("fid") or ""))
    except FileNotFoundError:
        pass

    # ---- heritage collections (history & art mode) -------------------------
    try:
        sites = load("data/history/sites.json")
        for key, coll in (sites.get("collections") or {}).items():
            for s in coll.get("sites") or []:
                name = tidy(s.get("name"))
                if not name or s.get("lat") is None or s.get("lon") is None:
                    continue
                add(entry(name, "heritage", "heritage", s["lon"], s["lat"], 6.4,
                          coll.get("title") or "Heritage site", s.get("state") or ""))
    except FileNotFoundError:
        pass

    # ---- world countries and blocs ----------------------------------------
    try:
        for f in features("data/world/countries.geojson"):
            p = f.get("properties") or {}
            name = p.get("name")
            pt = point_of(f)
            if not name or not pt:
                continue
            meta = p.get("continent") or ""
            if p.get("iso3"):
                meta = (meta + " · " + p["iso3"]).strip(" ·")
            add(entry(name, "country", "world", pt[0], pt[1], 3.4, meta, "", p.get("iso3") or ""))
    except FileNotFoundError:
        pass

    try:
        blocs = load("data/world/blocs.json").get("blocs") or []
        for b in blocs:
            add(entry(b.get("name") or "", "bloc", "world", 20.0, 12.0, 2.0,
                      b.get("full") or "Geopolitical bloc", "", b.get("id") or ""))
    except FileNotFoundError:
        pass

    out.sort(key=lambda e: (e["group"], e["type"], e["name"].lower()))
    return {
        "_meta": {
            "schema": "entries[{name, type, group, lon, lat, zoom, state?, meta?, key?}]",
            "note": (
                "Everything the universal search can fly to, apart from states and "
                "districts, which stay in data/meta/search-index.json. type is the "
                "feature kind; group is the chip it answers to. lon/lat is the point "
                "for a point feature and the bounding-box centre for a line or a "
                "polygon — a label anchor, not a claimed centre of the feature."
            ),
            "generated": GENERATED,
            "build": "scripts/build-search-layers.py",
            "count": len(out),
        },
        "entries": out,
    }


def build_psc_index():
    folder = os.path.join(ROOT, "data/notes/state-psc")
    packs = []
    if os.path.isdir(folder):
        for name in sorted(os.listdir(folder)):
            if not name.endswith(".json") or name.startswith("_"):
                continue
            data = load(os.path.join("data/notes/state-psc", name))
            packs.append(
                {
                    "st_code": str(data.get("st_code") or name[:2]),
                    "name": data.get("name") or "",
                    "exam": data.get("exam") or [],
                    "sections": len(data.get("sections") or []),
                    "file": name,
                }
            )
    return {
        "_meta": {
            "note": (
                "Which state-PSC packs are on disk. The study panel offers the "
                "State PSC tab only for a state listed here, so a state with no "
                "pack never gets a dead tab."
            ),
            "generated": GENERATED,
            "build": "scripts/build-search-layers.py",
            "count": len(packs),
        },
        "packs": packs,
    }


def dumps(obj):
    return json.dumps(obj, ensure_ascii=False, separators=(",", ":")) + "\n"


def main(argv):
    check = "--check" in argv
    search = build_search_layers()
    psc = build_psc_index()
    targets = [(OUT_SEARCH, search), (OUT_PSC, psc)]

    stale = []
    for rel, obj in targets:
        path = os.path.join(ROOT, rel)
        text = dumps(obj)
        if check:
            try:
                with open(path, encoding="utf-8") as fh:
                    current = fh.read()
            except FileNotFoundError:
                current = None
            if current != text:
                stale.append(rel)
            continue
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, "w", encoding="utf-8") as fh:
            fh.write(text)
        print(f"  {rel:44s} {len(text.encode('utf-8')) / 1024:8.1f} KB")

    if check:
        if stale:
            for rel in stale:
                print(f"  STALE {rel} — run python3 scripts/build-search-layers.py")
            return 1
        print(f"  {OUT_SEARCH} and {OUT_PSC} are current")
        return 0

    by_group = {}
    for e in search["entries"]:
        by_group[e["group"]] = by_group.get(e["group"], 0) + 1
    print("\nsearch entries: " + ", ".join(f"{k} {v}" for k, v in sorted(by_group.items())))
    print(f"state-PSC packs: {psc['_meta']['count']}")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))

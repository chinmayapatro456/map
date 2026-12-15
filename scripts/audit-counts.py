#!/usr/bin/env python3
"""Check that every count the interface shows matches the data it describes.

    python3 scripts/audit-counts.py

The atlas has been burned by this once: the layer panel advertised "36 National
Highways" while the file behind it held 8,105 road segments. A wrong count on an exam
atlas is worse than no count, because an aspirant memorises it.

This script reads index.html, pairs each `data-layer="x"` checkbox with the
`<span class="tag">` on the same row, and compares that number with the actual feature
count of the layer. It also checks the numbers quoted in the guide text and the
boundary-vintage badge, so a relabel cannot drift away from the file it describes.
"""
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

# layer key -> (file, how to count)
LAYERS = {
    "rivers": ("data/themes/rivers.geojson", "features"),
    "ramsar": ("data/themes/ramsar.geojson", "features"),
    # national parks and sanctuaries are one file behind two switches, so the
    # count is checked against the group note rather than a row tag
    "national-parks": ("data/themes/parks.geojson", "features"),
    "ranges": ("data/themes/ranges.geojson", "features"),
    "glaciers": ("data/themes/glaciers.geojson", "features"),
    "highways": ("data/themes/highways.geojson", "type:National Highway"),
    "highways-expressway": ("data/themes/highways.geojson", "type:State Expressway"),
    "highways-sh": ("data/themes/highways.geojson", "type:State Highway"),
    "highways-other": ("data/themes/highways.geojson", "type:Other Major Road"),
    "soils": ("data/themes/soils.geojson", "features"),
    "climate-zones": ("data/themes/climate-zones.geojson", "features"),
    "power-plants": ("data/themes/power-plants.geojson", "features"),
    "capitals": ("data/meta/capitals.json", "capitals"),
    # Sprint 2
    "cities": ("data/themes/major-cities.geojson", "features"),
    "peaks": ("data/themes/peaks.geojson", "features"),
    "physiography": ("data/themes/physiography-zones.geojson", "features"),
    "maritime": ("data/themes/maritime-zones.geojson", "features"),
    "intl-borders": ("data/themes/international-borders.geojson", "features"),
    # Build 9
    "railways": ("data/themes/railways.geojson", "features"),
    "airports": ("data/themes/airports.geojson", "features"),
    "urban-areas": ("data/themes/urban-areas.geojson", "features"),
    # Build 10
    "coalfields": ("data/themes/coalfields.geojson", "features"),
    "coal-blocks": ("data/themes/coal-blocks.geojson", "features"),
    "mineral-deposits": ("data/themes/mineral-deposits.geojson", "features"),
    "hydrocarbon-blocks": ("data/themes/hydrocarbon-blocks.geojson", "features"),
    "critical-minerals": ("data/themes/critical-minerals.geojson", "features"),
    # Build 11
    "lakes": ("data/themes/lakes.geojson", "features"),
}

fails, passes = [], []


def count(kind, rel):
    path = os.path.join(ROOT, rel)
    with open(path, encoding="utf-8") as fh:
        data = json.load(fh)
    if kind == "features":
        return len(data["features"])
    if kind.startswith("type:"):
        want = kind.split(":", 1)[1]
        return sum(1 for ft in data["features"] if (ft.get("properties") or {}).get("type") == want)
    return sum(len(v) for k, v in data.items() if k != "_meta")


def main():
    html = open(os.path.join(ROOT, "index.html"), encoding="utf-8").read()

    for key, (rel, kind) in LAYERS.items():
        actual = count(kind, rel)
        # the checkbox row, and the tag span on that row
        m = re.search(r'data-layer="%s"[^>]*>(.*?)</label>' % re.escape(key), html, re.S)
        if not m:
            fails.append(f'no checkbox row for data-layer="{key}" in index.html')
            continue
        row = m.group(1)
        tag = re.search(r'<span class="tag[^"]*">([^<]+)</span>', row)
        if not tag:
            continue  # a row may legitimately show a source instead of a count
        shown = tag.group(1).strip().replace(",", "")
        if shown.isdigit():
            if int(shown) != actual:
                fails.append(f'{key}: panel shows {shown}, data holds {actual}')
            else:
                passes.append(f"{key}: panel count {shown} matches the data")

    # the parks split: two rows, one file, and a note that must state the total
    parks = count("features", "data/themes/parks.geojson")
    for key in ("national-parks", "sanctuaries"):
        if 'data-layer="%s"' % key not in html:
            fails.append(f'no checkbox row for data-layer="{key}" in index.html')
    m = re.search(r"<b>([\d,]+) mapped</b>", html)
    if not m:
        fails.append("the parks note no longer states how many protected areas are mapped")
    elif int(m.group(1).replace(",", "")) != parks:
        fails.append(f"parks note says {m.group(1)} mapped, data holds {parks}")

    # counts quoted in the guide / roadmap / footer text
    quoted = [
        (r"(\d+)\s+Ramsar", "ramsar", "features"),
        (r"(\d+)\s+(?:national parks|parks)", "national-parks", "features"),
        (r"(\d+)\s+districts", "districts", None),
    ]
    for pattern, label, kind in quoted:
        for m in re.finditer(pattern, html, re.I):
            # A number that is quoting the authoritative total ("615 mapped of the 683
            # national parks ...") is not a claim about this atlas's own data. Only a
            # number stated on its own is checked.
            context = html[max(0, m.start() - 45):m.start()].lower()
            if " of the " in context or "than " in context:
                continue
            n = int(m.group(1))
            if kind is None:
                index = json.load(open(os.path.join(ROOT, "data/districts/_index.json"), encoding="utf-8"))
                actual = sum(e["districts"] for e in index)
            else:
                rel, k = LAYERS[label]
                actual = count(k, rel)
            if n != actual:
                fails.append(f'guide text says "{m.group(0)}", data holds {actual}')

    # the vintage badge must state the district total the files actually hold
    index = json.load(open(os.path.join(ROOT, "data/districts/_index.json"), encoding="utf-8"))
    total = sum(e["districts"] for e in index)
    badge = re.search(r'id="vintage-badge"[^>]*>(.*?)</', html, re.S)
    if badge:
        if str(total) not in badge.group(1):
            fails.append(f"vintage badge does not mention the {total} districts the files hold")
        else:
            passes.append(f"vintage badge states {total} districts, matching the files")

    # ---------------------------------------------------------- headline inventory
    # The atlas must never understate or overstate what it holds: a published audit
    # of a comparable atlas found its copy claiming 40+ thematic maps while the
    # drawers held 84, and 242 countries where the data held 241. Every headline
    # number in the interface and in README.md is checked against the file behind it.
    countries = len(json.load(open(os.path.join(ROOT, "data/world/countries.geojson"),
                                  encoding="utf-8"))["features"])
    blocs = len(json.load(open(os.path.join(ROOT, "data/world/blocs.json"),
                               encoding="utf-8"))["blocs"])
    maps = len(json.load(open(os.path.join(ROOT, "data/meta/catalog.json"),
                              encoding="utf-8"))["maps"])
    switches = len(re.findall(r'data-layer="', html))
    questions = len(json.load(open(os.path.join(ROOT, "data/meta/questions.json"),
                                   encoding="utf-8"))["questions"])
    pins = sum(len(c["sites"]) for c in json.load(
        open(os.path.join(ROOT, "data/history/sites.json"), encoding="utf-8"))["collections"].values())
    entries = len(json.load(open(os.path.join(ROOT, "data/meta/search-index.json"),
                                 encoding="utf-8")))

    readme = open(os.path.join(ROOT, "README.md"), encoding="utf-8").read()
    # (?<![\d.:-]) keeps "1:50m Admin-0 Countries" out of it: a number that is
    # part of a dataset name is not a claim about the atlas
    headline = [
        (r"(?<![\d.:-])(\d+)\s+countries", countries, "countries"),
        (r"(?<![\d.:-])(\d+)\s+geopolitical blocs", blocs, "geopolitical blocs"),
        (r"(?<![\d.:-])(\d+)\s+(?:thematic|topic) maps", maps, "thematic maps"),
        (r"(?<![\d.:-])(\d+)\s+layer switches", switches, "layer switches"),
        (r"(?<![\d.:-])(\d+)\s+(?:practice questions|map drills)", questions, "practice questions"),
        (r"(?<![\d.:-])(\d+)\s+heritage pins", pins, "heritage pins"),
    ]
    for doc, name in ((html, "index.html"), (readme, "README.md")):
        for pattern, actual, label in headline:
            for m in re.finditer(pattern, doc, re.I):
                n = int(m.group(1).replace(",", ""))
                if n != actual:
                    fails.append(f'{name} says "{m.group(0)}" for the {label}, data holds {actual}')
                else:
                    passes.append(f"{name}: {label} stated as {n}, matching the data")

    for p in passes:
        print(f"  ok    {p}")
    if fails:
        print()
        for f in fails:
            print(f"  FAIL  {f}")
        print(f"\n{len(fails)} count mismatches")
        return 1
    print(f"\n{len(passes)} counts match the data")
    return 0


if __name__ == "__main__":
    sys.exit(main())

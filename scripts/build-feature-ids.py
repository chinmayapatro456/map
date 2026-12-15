#!/usr/bin/env python3
"""Build data/meta/feature-ids.json — stable ids for the non-administrative layers.

    python3 scripts/build-feature-ids.py

States and districts already carry Census `st_code` / `dt_code`, and countries carry
`iso3`. Rivers, ranges, parks and Ramsar sites carry nothing but a name, and a name is
not a key: labels get respelled between sources and a quiz answer keyed on one breaks
silently.

So each feature in those layers gets a `fid` here, of the form `<prefix>:<slug>`, and
the question bank keys `answer_code` on the fid. The registry is the single place that
maps an id back to the layer and the label the map draws:

    { "riv:ganga": { "layer": "rivers", "name": "Ganga", "state": null }, ... }

Duplicate labels inside one layer get a numeric suffix (`:2`), assigned in the layer's
own feature order, so the ids are deterministic across rebuilds.

Re-run this whenever a theme layer is rebuilt.
"""
import json
import os
import re
import sys

LAYERS = [
    ("rivers", "riv"),
    ("ranges", "rng"),
    ("parks", "park"),
    ("ramsar", "ram"),
]


def slug(text):
    s = re.sub(r"[^a-z0-9]+", "-", (text or "").strip().lower()).strip("-")
    return s or "unnamed"


def main():
    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    os.chdir(root)

    registry = {}
    report = []
    for layer, prefix in LAYERS:
        path = os.path.join("data", "themes", layer + ".geojson")
        if not os.path.exists(path):
            print(f"  skip {layer}: no file", file=sys.stderr)
            continue
        with open(path, encoding="utf-8") as fh:
            data = json.load(fh)
        # One id per distinct name: a site split across several polygons (a Ramsar
        # wetland with two water bodies, say) is still one answer.
        seen = set()
        for feat in data.get("features", []):
            props = feat.get("properties") or {}
            name = (props.get("name") or "").strip()
            if not name:
                continue
            fid = f"{prefix}:{slug(name)}"
            if fid in seen:
                continue
            seen.add(fid)
            if fid in registry:
                sys.exit(f"fid collision: {fid}")
            registry[fid] = {
                "layer": layer,
                "name": name,
                "state": props.get("state") or props.get("district") or None,
            }
        report.append((layer, len(data.get("features", [])), len(seen)))

    # Capitals are point features in their own file; give them ids too so a
    # "name the capital" question can key its answer on a code rather than on
    # the city name it happens to draw.
    cap_path = os.path.join("data", "meta", "capitals.json")
    if os.path.exists(cap_path):
        with open(cap_path, encoding="utf-8") as fh:
            capitals = json.load(fh)
        n_caps = 0
        for st_code, entries in capitals.items():
            if st_code == "_meta":
                continue
            for entry in entries or []:
                name = (entry.get("name") or "").strip()
                if not name:
                    continue
                fid = f"cap:{slug(name)}"
                if fid in registry:
                    continue
                registry[fid] = {"layer": "capitals", "name": name, "state": entry.get("state"), "st_code": st_code}
                n_caps += 1
        report.append(("capitals", n_caps, n_caps))

    with open(os.path.join("data", "meta", "feature-ids.json"), "w", encoding="utf-8") as fh:
        json.dump(dict(sorted(registry.items())), fh, indent=1, ensure_ascii=False)

    for layer, n, uniq in report:
        print(f"  {layer:8s} {n:5d} features -> {uniq} distinct ids")
    print(f"data/meta/feature-ids.json: {len(registry)} ids")


if __name__ == "__main__":
    main()

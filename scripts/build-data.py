#!/usr/bin/env python3
"""Build the atlas data layer from one national India district GeoJSON.

    python3 scripts/build-data.py data/raw/india-districts.geojson

Outputs
-------
data/india-states.geojson       36 state/UT polygons, dissolved from their districts
data/districts/<slug>.geojson   one file per state/UT, minified
data/districts/_index.json      name -> slug -> file (+ district count, bbox)
data/meta/search-index.json     flat search list: states, districts, rivers, ranges,
                                national parks and sanctuaries, Ramsar sites, heritage
                                pins, world countries and blocs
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


def bbox_any(geom):
    """Bbox of any GeoJSON geometry (point, line or polygon)."""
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

    walk(geom["coordinates"])
    if not xs:
        return None
    return [round(min(xs), 4), round(min(ys), 4), round(max(xs), 4), round(max(ys), 4)]


def centre_of(bb):
    return [round((bb[0] + bb[2]) / 2, 4), round((bb[1] + bb[3]) / 2, 4)]


def load_json(rel):
    try:
        with open(rel, encoding="utf-8") as fh:
            return json.load(fh)
    except (OSError, ValueError):
        return None


# ---------------------------------------------------------------------------
# Search index
# ---------------------------------------------------------------------------
# The search box used to know only states and districts. It now indexes every layer
# the atlas can paint, so a search for "Chilika", "Aravalli" or "Siachen" finds the
# feature, switches its layer on and flies to it. Entries are deliberately flat and
# small — the whole file is fetched at boot — and every entry carries what the UI
# needs to act on it: `type` for behaviour, `group` for the filter chips, `layer` for
# the checkbox to switch on, and `bbox` or `center` for the camera.
#
def search_index(root):
    entries = []

    # --- states and districts, from the derived files -----------------------
    index = load_json("data/districts/_index.json") or []
    for state in index:
        entries.append(
            {
                "name": state["name"],
                "type": "state",
                "group": "state",
                "state": state["name"],
                "st_code": str(state.get("st_code", "")),
                "file": state["file"],
                "bbox": state["bbox"],
                "center": centre_of(state["bbox"]),
            }
        )
        geo = load_json("data/districts/" + state["file"])
        if not geo:
            continue
        for f in geo["features"]:
            bb = bbox_any(f["geometry"])
            if not bb:
                continue
            entries.append(
                {
                    "name": f["properties"]["district"],
                    "type": "district",
                    "group": "district",
                    "state": state["name"],
                    "st_code": str(f["properties"].get("st_code", "")),
                    "dt_code": str(f["properties"].get("dt_code", "")),
                    "file": state["file"],
                    "bbox": bb,
                    "center": centre_of(bb),
                }
            )

    # --- physical layers ---------------------------------------------------
    rivers = load_json("data/themes/rivers.geojson") or {"features": []}
    for f in rivers["features"]:
        p = f["properties"]
        name = (p.get("name") or "").strip()
        if not name:
            continue  # three centrelines carry no name; nothing to match on
        bb = bbox_any(f["geometry"])
        if not bb:
            continue
        sub = p.get("kind") or "River"
        if p.get("length_km"):
            sub += " · " + str(round(p["length_km"])) + " km inside India"
        entries.append(
            {
                "name": name,
                "type": "river",
                "group": "river",
                "sub": sub,
                "layer": "rivers",
                "bbox": bb,
                "center": centre_of(bb),
            }
        )

    ranges = load_json("data/themes/ranges.geojson") or {"features": []}
    for f in ranges["features"]:
        p = f["properties"]
        name = (p.get("name") or "").strip()
        bb = bbox_any(f["geometry"]) if f.get("geometry") else None
        if not name or not bb:
            continue
        entries.append(
            {
                "name": name,
                "type": "range",
                "group": "range",
                "sub": p.get("kind") or "Range",
                "layer": "ranges",
                "bbox": bb,
                "center": centre_of(bb),
            }
        )

    parks = load_json("data/themes/parks.geojson") or {"features": []}
    for f in parks["features"]:
        p = f["properties"]
        name = (p.get("name") or "").strip()
        bb = bbox_any(f["geometry"]) if f.get("geometry") else None
        if not name or not bb:
            continue
        sub = " · ".join([x for x in (p.get("category"), p.get("state")) if x]) or "Protected area"
        # the drawer offers the two categories as separate switches
        layer = "national-parks" if p.get("category") == "National Park" else "sanctuaries"
        entries.append(
            {
                "name": name,
                "type": "park",
                "group": "park",
                "sub": sub,
                "layer": layer,
                "bbox": bb,
                "center": centre_of(bb),
            }
        )

    ramsar = load_json("data/themes/ramsar.geojson") or {"features": []}
    for f in ramsar["features"]:
        p = f["properties"]
        name = (p.get("name") or "").strip()
        bb = bbox_any(f["geometry"]) if f.get("geometry") else None
        if not name or not bb:
            continue
        sub = "Ramsar site" + (" · " + p["state"] if p.get("state") else "")
        entries.append(
            {
                "name": name,
                "type": "ramsar",
                "group": "ramsar",
                "sub": sub,
                "layer": "ramsar",
                "bbox": bb,
                "center": centre_of(bb),
            }
        )

    # --- the UPSC overlays ------------------------------------------------
    # Seven point/polygon layers that the drawer offers but the search box did
    # not know about: a search for "Nathu La", "Hirakud" or "Kaziranga" found
    # nothing while the layer that carries it was one checkbox away.
    upsc = [
        ("passes", "pass", "Mountain pass"),
        ("dams", "dam", "Dam or hydel project"),
        ("tiger-reserves", "park", "Tiger reserve"),
        ("biosphere-reserves", "park", "Biosphere reserve"),
        ("unesco", "history", "UNESCO World Heritage site"),
        ("ports-waterways", "port", "Port or national waterway"),
    ]
    for key, group, label in upsc:
        geo = load_json("data/themes/" + key + ".geojson") or {"features": []}
        for f in geo["features"]:
            p = f["properties"] or {}
            name = (p.get("name") or "").strip()
            if not name:
                continue
            bb = bbox_any(f["geometry"]) if f.get("geometry") else None
            if not bb:
                continue
            sub = " · ".join([x for x in (label, p.get("state"), p.get("river")) if x])
            entries.append(
                {
                    "name": name,
                    "type": "layer-feature",
                    "group": group,
                    "sub": sub,
                    "layer": key,
                    "bbox": bb,
                    "center": centre_of(bb),
                }
            )

    # the news layer is a JSON list of places, not a GeoJSON file
    news = load_json("data/themes/places-in-news.json") or {}
    for place in news.get("places") or []:
        name = (place.get("name") or "").strip()
        if not name or not isinstance(place.get("lat"), (int, float)):
            continue
        entries.append(
            {
                "name": name,
                "type": "layer-feature",
                "group": "news",
                "sub": " · ".join([x for x in ("Place in the news", place.get("state"), place.get("why")) if x]),
                "layer": "places-in-news",
                "center": [round(place["lon"], 4), round(place["lat"], 4)],
            }
        )

    # airports, findable by name or by the code on the tail of an aircraft
    airports = load_json("data/themes/airports.geojson") or {"features": []}
    for f in airports["features"]:
        p = f["properties"] or {}
        name = (p.get("name") or "").strip()
        if not name or not f.get("geometry"):
            continue
        lon, lat = f["geometry"]["coordinates"][:2]
        entries.append(
            {
                "name": name,
                "type": "layer-feature",
                "group": "airport",
                "sub": " · ".join([x for x in ("Airport", p.get("iata"), p.get("icao")) if x]),
                "layer": "airports",
                "center": [round(lon, 4), round(lat, 4)],
            }
        )

    # --- lakes of the subcontinent ----------------------------------------
    lakes = load_json("data/themes/lakes.geojson") or {"features": []}
    for f in lakes["features"]:
        p = f["properties"] or {}
        name = (p.get("name") or "").strip()
        if not name:
            continue
        g = f.get("geometry") or {}
        bb = bbox_any(g) if g else None
        if not bb:
            continue
        entries.append(
            {
                "name": name,
                "type": "layer-feature",
                "group": "lake",
                "sub": " · ".join([x for x in ("Lake", p.get("state")) if x]),
                "layer": "lakes",
                "bbox": bb,
                "center": centre_of(bb),
            }
        )

    # --- schematic physical layers and the power-plant register -----------
    # Soils and Köppen zones are drawn polygons, so each result carries a bbox;
    # a power plant is a point. All three are badged UNVERIFIED in provenance,
    # and the search result says so in its own sub line.
    for file, group, label, key, sub_fields in [
        ("data/themes/soils.geojson", "soil", "Soil", "soils", ("region",)),
        ("data/themes/climate-zones.geojson", "zone", "Climate zone", "climate-zones", ("region",)),
    ]:
        geo = load_json(file) or {"features": []}
        for f in geo["features"]:
            p = f["properties"] or {}
            name = (p.get("name") or "").strip()
            g = f.get("geometry") or {}
            bb = bbox_any(g) if g else None
            if not name or not bb:
                continue
            entries.append(
                {
                    "name": name,
                    "type": "layer-feature",
                    "group": group,
                    "sub": " · ".join([label] + [p.get(k) for k in sub_fields if p.get(k)]),
                    "layer": key,
                    "bbox": bb,
                    "center": centre_of(bb),
                }
            )

    plants = load_json("data/themes/power-plants.geojson") or {"features": []}
    for f in plants["features"]:
        p = f["properties"] or {}
        name = (p.get("name") or "").strip()
        if not name or not f.get("geometry"):
            continue
        lon, lat = f["geometry"]["coordinates"][:2]
        entries.append(
            {
                "name": name,
                "type": "layer-feature",
                "group": "plant",
                "sub": " · ".join([x for x in ("Power plant", p.get("type"), p.get("state")) if x]),
                "layer": "power-plants",
                "center": [round(lon, 4), round(lat, 4)],
            }
        )

    # --- the world's physical features ------------------------------------
    # Volcanoes and peaks are the two the exam asks about by name: Fujisan,
    # Vesuvius, Krakatau, Aconcagua. Seas and straits are added too, because a
    # strait is a place: "Strait of Hormuz" should find the strait.
    for file, group, label, key, fields in [
        ("data/world/volcanoes.geojson", "volcano", "Volcano", "w-volcanoes",
         ("country", "type")),
    ]:
        geo = load_json(file) or {"features": []}
        for f in geo["features"]:
            p = f["properties"] or {}
            name = (p.get("name") or "").strip()
            if not name or not f.get("geometry"):
                continue
            lon, lat = f["geometry"]["coordinates"][:2]
            bits = [label] + [p.get(k) for k in fields]
            if p.get("elev_m"):
                bits.append("{:,} m".format(int(p["elev_m"])))
            entries.append(
                {
                    "name": name,
                    "type": "world-feature",
                    "group": group,
                    "sub": " · ".join([x for x in bits if x]),
                    "layer": key,
                    "center": [round(lon, 4), round(lat, 4)],
                }
            )

    for file, group, label in [
        ("data/world/seas.geojson", "sea-world", "Sea or gulf"),
        ("data/world/straits.geojson", "strait", "Strait or channel"),
    ]:
        geo = load_json(file) or {"features": []}
        for f in geo["features"]:
            p = f["properties"] or {}
            name = (p.get("name") or "").strip()
            bb = bbox_any(f["geometry"]) if f.get("geometry") else None
            if not name or not bb:
                continue
            entries.append(
                {
                    "name": name,
                    "type": "world-feature",
                    "group": group,
                    "sub": label + " · " + (p.get("kind") or ""),
                    "layer": "w-seas" if group == "sea-world" else "w-straits",
                    "center": centre_of(bb),
                }
            )

    # --- the NGDR layers: coalfields, deposits and critical minerals -------
    # Coal blocks and oil and gas blocks are left out on purpose: their names are
    # block codes ("CB-ONHP-2017/7", "GK-DW-1"), which no reader searches for, and
    # 1,870 of them would double the size of a file fetched at boot.
    for key, group, label, file, extra in [
        ("coalfields", "coalfield", "Coalfield", "coalfields", ("origin",)),
        ("mineral-deposits", "mineral", "Mineral deposit", "mineral-deposits", ("commodity", "state")),
        ("critical-minerals", "critical", "Critical mineral", "critical-minerals", ("commodity", "state")),
    ]:
        geo = load_json("data/themes/" + file + ".geojson") or {"features": []}
        for f in geo["features"]:
            p = f["properties"] or {}
            name = (p.get("name") or "").strip()
            if not name:
                continue
            g = f.get("geometry") or {}
            bits = [label] + [p.get(k) for k in extra]
            entry = {
                "name": name,
                "type": "layer-feature",
                "group": group,
                "sub": " · ".join([x for x in bits if x]),
                "layer": key,
            }
            if g.get("type") == "Point":
                lon, lat = g["coordinates"][:2]
                entry["center"] = [round(lon, 4), round(lat, 4)]
            else:
                bb = bbox_any(g)
                if not bb:
                    continue
                entry["bbox"] = bb
                entry["center"] = centre_of(bb)
            entries.append(entry)

    # --- the Sprint-2 Explore layers --------------------------------------
    for key, group, label, file in [
        ("cities", "city", "Major city", "major-cities"),
        ("peaks", "peak", "Peak", "peaks"),
        ("physiography", "zone", "Physiographic zone", "physiography-zones"),
        ("maritime", "sea", "Sea, gulf or strait", "maritime-zones"),
    ]:
        geo = load_json("data/themes/" + file + ".geojson") or {"features": []}
        for f in geo["features"]:
            p = f["properties"] or {}
            name = (p.get("name") or "").strip()
            if not name:
                continue
            bb = bbox_any(f["geometry"]) if f.get("geometry") else None
            if not bb:
                continue
            bits = [label, p.get("state"), p.get("kind") or p.get("range")]
            if p.get("elev_m"):
                bits.append("{:,} m".format(int(p["elev_m"])))
            entries.append(
                {
                    "name": name,
                    "type": "layer-feature",
                    "group": group,
                    "sub": " · ".join([x for x in bits if x]),
                    "layer": key,
                    "bbox": bb,
                    "center": centre_of(bb),
                }
            )

    # --- heritage pins (data/history/sites.json) ---------------------------
    sites = load_json("data/history/sites.json") or {"collections": {}}
    for key, coll in (sites.get("collections") or {}).items():
        for s in coll.get("sites") or []:
            name = (s.get("name") or "").strip()
            if not name or not isinstance(s.get("lat"), (int, float)):
                continue
            entries.append(
                {
                    "name": name,
                    "type": "history",
                    "group": "history",
                    "sub": coll.get("title") or "Heritage site",
                    "collection": key,
                    "state": s.get("state") or "",
                    "center": [round(s["lon"], 4), round(s["lat"], 4)],
                }
            )

    # --- world: countries and blocs ----------------------------------------
    world = load_json("data/world/countries.geojson") or {"features": []}
    country_geo = {}  # iso3 -> {bbox, centre}, so a bloc can be given an extent
    for f in world["features"]:
        p = f["properties"]
        name = (p.get("name") or "").strip()
        if not name:
            continue
        bb = bbox_any(f["geometry"]) if f.get("geometry") else None
        if not bb:
            continue
        # label_x / label_y is where Natural Earth would put the name; it is a
        # better camera target than the bbox centre for countries like Russia.
        centre = [round(p["label_x"], 4), round(p["label_y"], 4)] if p.get("label_x") is not None else centre_of(bb)
        country_geo[p.get("iso3")] = {"bbox": bb, "centre": centre}
        entries.append(
            {
                "name": name,
                "type": "country",
                "group": "world",
                "sub": " · ".join([x for x in (p.get("continent"), p.get("subregion")) if x]) or "Country",
                "iso3": p.get("iso3"),
                "bbox": bb,
                "center": centre,
            }
        )

    blocs = load_json("data/world/blocs.json") or {"blocs": []}
    for b in blocs.get("blocs") or []:
        members = b.get("members") or []
        # A bloc is a group, not a place, so it gets the extent of its members: the
        # search result can then fly to the group's spread on the world map.
        boxes = [country_geo[m]["bbox"] for m in members if m in country_geo]
        entry = {
            "name": b.get("name") or "",
            "type": "bloc",
            "group": "world",
            "sub": (b.get("full") or "Bloc") + " · " + str(len(members)) + " members",
            "bloc": b.get("id"),
            "members": len(members),
        }
        if boxes:
            entry["bbox"] = [
                round(min(x[0] for x in boxes), 4),
                round(min(x[1] for x in boxes), 4),
                round(max(x[2] for x in boxes), 4),
                round(max(x[3] for x in boxes), 4),
            ]
            entry["center"] = centre_of(entry["bbox"])
        entries.append(entry)

    return entries


def write_search_index(root):
    entries = search_index(root)
    with open("data/meta/search-index.json", "w", encoding="utf-8") as fh:
        json.dump(entries, fh, separators=(",", ":"), ensure_ascii=False)
    counts = {}
    for e in entries:
        counts[e["group"]] = counts.get(e["group"], 0) + 1
    order = ["state", "district", "river", "range", "park", "ramsar", "history", "world",
             "city", "peak", "zone", "sea", "pass", "dam", "port", "news", "airport",
             "coalfield", "mineral", "critical", "lake",
             "volcano", "sea-world", "strait"]
    print("search-index.json:", len(entries), "entries —",
          ", ".join(f"{counts.get(k, 0)} {k}" for k in order))
    print("  size:", round(os.path.getsize("data/meta/search-index.json") / 1024), "KB")
    return entries


def main():
    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    os.chdir(root)

    # --search-only rebuilds the index from the derived files, without touching the
    # boundary files: the layer index only depends on data/, not on the raw source.
    if "--search-only" in sys.argv:
        write_search_index(root)
        return

    src = next((a for a in sys.argv[1:] if not a.startswith("--")), "data/raw/india-districts.geojson")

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

    index, indicators, state_features = [], {}, []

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

    states = {
        "type": "FeatureCollection",
        "features": sorted(state_features, key=lambda f: f["properties"]["st_nm"]),
    }
    with open("data/india-states.geojson", "w", encoding="utf-8") as fh:
        json.dump(states, fh, separators=(",", ":"), ensure_ascii=False)

    with open("data/districts/_index.json", "w", encoding="utf-8") as fh:
        json.dump(index, fh, separators=(",", ":"), ensure_ascii=False)

    # the search index reads back what was just written, so states, districts and
    # every other layer are built by one code path (see --search-only)
    write_search_index(root)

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

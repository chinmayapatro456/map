#!/usr/bin/env python3
"""Build data/themes/rivers.geojson from Natural Earth 1:10m river centrelines.

    python3 scripts/build-rivers.py /path/to/ne_10m_rivers_lake_centerlines.json

Natural Earth ships rivers for the whole world. This script keeps the ones that fall
inside India's national outline (built from data/india-states.geojson, so it always
matches the boundary layer on the map), simplifies them, and writes one small file.

Source: Natural Earth 1:10m physical vectors, public domain (CC0).
        https://www.naturalearthdata.com/
Mirror used: https://cdn.jsdelivr.net/gh/martynafford/natural-earth-geojson/10m/physical/ne_10m_rivers_lake_centerlines.json

Requires: shapely.
"""
import json
import math
import os
import sys
import unicodedata

from shapely.geometry import shape, mapping, box
from shapely.ops import unary_union
from shapely.validation import make_valid

WINDOW = box(66.0, 5.0, 98.5, 38.5)   # generous India window, cuts the global file fast
# the South Asian subcontinent: Pakistan and the Indus basin, Nepal, Bhutan,
# Bangladesh, Sri Lanka, Afghanistan and Tibet. Chosen with --extent subcontinent.
SUBCONTINENT = box(60.0, 5.0, 99.0, 40.0)
SIMPLIFY = 0.004                       # ~400 m: keeps the shape of a river at country zoom
MIN_KM = 25                            # drop fragments shorter than this


# Natural Earth's own spellings, corrected to the names an Indian syllabus uses.
# The source transliterates and truncates: 'Mahäna Nadï' becomes 'Mahana Nadi' once the
# diacritics are stripped, and several rivers carry a short local form ('Sapt' for the
# Sapt Kosi, 'Mamas' for the Manas). Each entry below is a spelling fix only — the
# geometry is untouched, so the line on the map is still Natural Earth's.
ALIAS = {
    'Ganges': 'Ganga',
    'Ganges Delta': 'Ganga delta',
    'Mahana Nadi': 'Mahanadi',
    'Sapt': 'Kosi',
    'Mamas': 'Manas',
    'Luhit': 'Lohit',
    'Kolidam': 'Kollidam',
    'Penner': 'Pennar',
}

# Natural Earth leaves a handful of centre lines unnamed. Two of them inside India are
# identifiable from their course alone (rise, course and mouth all match a published
# river), so they are named here rather than drawn as anonymous lines. Keyed on the
# first coordinate of the line, rounded to 0.01°, so a source update that moves the
# geometry simply stops matching instead of mislabelling a different river.
UNNAMED = {
    '85.19,23.31': 'Subarnarekha',   # rises near Ranchi, mouth at the Bay of Bengal off Digha
    '77.77,13.12': 'Ponnaiyar',      # rises in the Nandi Hills, mouth south of Puducherry
}


def clean_name(raw):
    """Natural Earth carries transliterations with diacritics (Godävari)."""
    if not raw:
        return None
    name = ''.join(c for c in unicodedata.normalize('NFKD', raw) if not unicodedata.combining(c))
    return ALIAS.get(name, name)


def haversine(a, b):
    R = 6371.0088
    p1, p2 = math.radians(a[1]), math.radians(b[1])
    dp = p2 - p1
    dl = math.radians(b[0] - a[0])
    h = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * R * math.asin(math.sqrt(h))


def length_km(coords):
    return sum(haversine(coords[i], coords[i + 1]) for i in range(len(coords) - 1))


def round_coords(coords, nd=4):
    return [[round(x, nd), round(y, nd)] for x, y in coords]


def lines_of(geom):
    """Yield coordinate lists from a LineString / MultiLineString / GeometryCollection."""
    if geom.is_empty:
        return
    gt = geom.geom_type
    if gt == 'LineString':
        yield list(geom.coords)
    elif gt == 'MultiLineString':
        for g in geom.geoms:
            yield list(g.coords)
    elif gt == 'GeometryCollection':
        for g in geom.geoms:
            yield from lines_of(g)


def main():
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    extent = 'india'
    for a in sys.argv[1:]:
        if a.startswith('--extent='):
            extent = a.split('=', 1)[1]
        elif a == '--extent':
            i = sys.argv.index(a)
            extent = sys.argv[i + 1] if i + 1 < len(sys.argv) else 'india'
    args = [a for a in args if a not in ('india', 'subcontinent')]
    src = args[0] if args else 'ne-rivers.json'
    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    os.chdir(root)

    with open(src, encoding='utf-8') as fh:
        ne = json.load(fh)

    with open('data/india-states.geojson', encoding='utf-8') as fh:
        states = json.load(fh)
    # the outline is only needed for the India clip, and one ring in the shipped
    # boundary file is self-touching, so every part is made valid before the union
    india = None
    if extent != 'subcontinent':
        parts = []
        for f in states['features']:
            g = shape(f['geometry'])
            if not g.is_valid:
                g = make_valid(g)
            parts.append(g)
        india = unary_union(parts).buffer(0.02)
    # a river outside the clip is dropped; the subcontinent clip is a window, not a
    # coastline, because the Indus, the Ganga and the Brahmaputra all rise outside India
    clip = SUBCONTINENT if extent == 'subcontinent' else india

    feats = []
    kept = dropped = 0
    for f in ne['features']:
        props = f['properties']
        if not f.get('geometry'):
            continue
        geom = shape(f['geometry'])
        if not geom.intersects(SUBCONTINENT if extent == 'subcontinent' else WINDOW):
            continue
        clipped = geom.intersection(clip)
        if clipped.is_empty:
            continue
        simple = clipped.simplify(SIMPLIFY, preserve_topology=False)
        for coords in lines_of(simple):
            coords = round_coords(coords)
            # drop consecutive duplicate points introduced by rounding
            cleaned = [coords[0]]
            for c in coords[1:]:
                if c != cleaned[-1]:
                    cleaned.append(c)
            if len(cleaned) < 2:
                continue
            km = length_km(cleaned)
            if km < MIN_KM:
                dropped += 1
                continue
            name = clean_name(props.get('name_en') or props.get('name'))
            if not name:
                name = UNNAMED.get(f'{cleaned[0][0]:.2f},{cleaned[0][1]:.2f}')
            feats.append({
                'type': 'Feature',
                'properties': {
                    'name': name,
                    'kind': props.get('featurecla'),
                    'rank': int(props.get('scalerank') or 0),
                    'length_km': round(km, 1),
                },
                'geometry': {'type': 'LineString', 'coordinates': cleaned},
            })
            kept += 1

    # One feature per river. Natural Earth splits a river into many segments where
    # tributaries join, which would put the same label on the map three times; merging
    # by name gives one MultiLineString per river and one label.
    merged = {}
    for f in feats:
        name = f['properties']['name']
        key = name or f"__seg{len(merged)}"
        coords = f['geometry']['coordinates']
        if key not in merged:
            merged[key] = {
                'type': 'Feature',
                'properties': {
                    'name': name,
                    'kind': f['properties']['kind'],
                    'rank': f['properties']['rank'],
                    'length_km': 0.0,
                    'segments': 0,
                },
                'geometry': {'type': 'MultiLineString', 'coordinates': []},
            }
        m = merged[key]
        m['geometry']['coordinates'].append(coords)
        m['properties']['length_km'] = round(m['properties']['length_km'] + f['properties']['length_km'], 1)
        m['properties']['segments'] += 1
        m['properties']['rank'] = min(m['properties']['rank'], f['properties']['rank'])

    feats = list(merged.values())
    # Lines the source never named, and that the table above could not identify, are
    # dropped: a line with no name draws no label, cannot be searched and cannot be
    # asked about, so it is ink without information.
    unnamed = sum(1 for f in feats if not f['properties']['name'])
    feats = [f for f in feats if f['properties']['name']]
    feats.sort(key=lambda f: (f['properties']['rank'], -f['properties']['length_km']))
    out = {
        'type': 'FeatureCollection',
        'features': feats,
        '_meta': {
            'source': 'Natural Earth 1:10m rivers + lake centrelines (public domain, CC0)',
            'extent': extent,
            'note': ('Clipped to the subcontinent window (60-99E, 5-40N) so the Indus, the Ganga '
                     'and the Brahmaputra appear from their sources, simplified to about 400 m. '
                     'length_km is the length of the drawn segment inside the window, not the '
                     'whole river. Spellings follow the Indian syllabus name, not the source '
                     'transliteration; unnamed centre lines are dropped.'
                     if extent == 'subcontinent' else
                     'Clipped to the India outline in data/india-states.geojson, simplified to about 400 m. '
                     'length_km is the length of the drawn segment inside India, not the whole river.'),
        },
    }
    os.makedirs('data/themes', exist_ok=True)
    path = 'data/themes/rivers.geojson'
    with open(path, 'w', encoding='utf-8') as fh:
        json.dump(out, fh, separators=(',', ':'), ensure_ascii=False)

    named = sum(1 for f in feats if f['properties']['name'])
    print(f'{kept} segments kept, {dropped} fragments dropped (<{MIN_KM} km)')
    print(f'{unnamed} unnamed lines dropped')
    print(f'{named} named segments')
    print('size:', round(os.path.getsize(path) / 1024), 'KB')
    top = sorted(feats, key=lambda f: -f['properties']['length_km'])[:8]
    for f in top:
        print(f"  {f['properties']['name'] or '(unnamed)':32} {f['properties']['length_km']:>8} km")


if __name__ == '__main__':
    main()

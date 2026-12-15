#!/usr/bin/env python3
"""Build the extra Explore overlays from public open data.

    python3 scripts/build-extra-layers.py --src /path/to/downloads

Writes, into data/themes/:

    highways.geojson   National Highways (MoRTH via PM GatiShakti)
    ranges.geojson     Mountain ranges and plateaus (Natural Earth 1:10m)
    glaciers.geojson   Glaciated areas (Natural Earth 1:10m)
    parks.geojson      National parks and wildlife sanctuaries (MoEFCC via GatiShakti)
    ramsar.geojson     Ramsar wetlands (Bharatmaps / Parivesh)

Every layer is clipped to India's national outline (the union of
data/india-states.geojson, so it matches the boundary layer on the map),
simplified for country-scale drawing and stripped of the source's long
attribute tables. Nothing here is authoritative for legal or survey use.

Sources and licences
--------------------
Natural Earth 1:10m, public domain (CC0):
    https://www.naturalearthdata.com/
    Mirror: https://cdn.jsdelivr.net/gh/martynafford/natural-earth-geojson/10m/
National Highways, National Parks & Sanctuaries: Government of India through
PM GatiShakti, CC0-1.0, redistributed by https://github.com/yashveeeeeeer/india-geodata
Ramsar wetlands: Bharatmaps / Parivesh, CC0-1.0, redistributed by
https://github.com/ramSeraph/indian_water_features

Requires: shapely.
"""
import argparse
import json
import os
import sys

from shapely.geometry import shape, mapping, box
from shapely.ops import unary_union
from shapely.validation import make_valid

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(HERE, 'data', 'themes')
STATES = os.path.join(HERE, 'data', 'india-states.geojson')

WINDOW = box(66.0, 5.0, 98.5, 38.5)      # fast pre-filter for the global files
# the South Asian subcontinent, used by --extent subcontinent for ranges and glaciers
SUBCONTINENT = box(60.0, 5.0, 99.0, 40.0)
ND = 4                                    # ~11 m of precision, plenty here


def log(msg):
    print(msg, file=sys.stderr)


def prop(p, key, default=None):
    """Natural Earth's canonical GeoJSON upper-cases its field names and the
    martynafford mirror lower-cases them; both are read here."""
    for k in (key, key.upper(), key.lower()):
        if k in p and p[k] is not None:
            return p[k]
    return default


def source(src, stem):
    """The Natural Earth mirror ships .json, the canonical repository ships
    .geojson; either name is accepted so the docstring's two download routes both work."""
    for ext in ('.json', '.geojson'):
        path = os.path.join(src, stem + ext)
        if os.path.exists(path):
            return path
    return os.path.join(src, stem + '.json')


def outline():
    """India's national outline, unioned from the state boundary file."""
    with open(STATES) as fh:
        geo = json.load(fh)
    # one ring in the shipped boundary file is self-touching, so each part is made
    # valid before the union or GEOS refuses the whole dissolve
    parts = []
    for f in geo['features']:
        if not f['geometry']:
            continue
        g = shape(f['geometry'])
        if not g.is_valid:
            g = make_valid(g)
        parts.append(g)
    land = unary_union(parts)
    # a hair of buffer keeps coastal parks and river mouths from being cut off
    return land.buffer(0.02)


def flat2d(coords):
    """Some GatiShakti rings carry a Z value; shapely wants a flat 2D shape."""
    if isinstance(coords[0], (int, float)):
        return [coords[0], coords[1]]
    return [flat2d(c) for c in coords]


def geom_of(feature):
    geo = feature.get('geometry') or {}
    if not geo.get('coordinates'):
        return None
    geo = dict(geo)
    geo['coordinates'] = flat2d(geo['coordinates'])
    return shape(geo)


def round_coords(obj, nd=ND):
    if isinstance(obj, (int, float)):
        return round(obj, nd)
    if isinstance(obj, list):
        return [round_coords(v, nd) for v in obj]
    if isinstance(obj, tuple):
        return [round_coords(v, nd) for v in obj]
    return obj


def write(name, features):
    path = os.path.join(OUT, name)
    fc = {'type': 'FeatureCollection', 'features': features}
    text = json.dumps(fc, separators=(',', ':'))
    with open(path, 'w') as fh:
        fh.write(text)
    log('%-16s %4d features  %6.0f KB' % (name, len(features), len(text) / 1024))


def keep_geom(geom, land, simplify):
    """Intersect with India, simplify, and return clean GeoJSON or None."""
    if geom.is_empty:
        return None
    try:
        clipped = geom.intersection(land)
    except Exception:
        return None
    if clipped.is_empty:
        return None
    clipped = clipped.simplify(simplify, preserve_topology=True)
    if clipped.is_empty:
        return None
    geo = mapping(clipped)
    geo['coordinates'] = round_coords(geo['coordinates'])
    return geo


# --------------------------------------------------------------- highways
def build_highways(src, land, simplify=0.012, min_km=8):
    """GatiShakti MoRTH National Highways, streamed: the source is 200 MB."""
    path = os.path.join(src, 'GatiShakti_MORTH_National_Highways.geojsonl')
    feats = []
    with open(path) as fh:
        for line in fh:
            line = line.strip()
            if not line:
                continue
            f = json.loads(line)
            p = f.get('properties') or {}
            length_km = float(p.get('length_2') or 0) / 1000.0
            if length_km < min_km:
                continue
            geom = geom_of(f)
            if geom is None or not geom.intersects(WINDOW):
                continue
            geo = keep_geom(geom, land, simplify)
            if not geo:
                continue
            feats.append({
                'type': 'Feature',
                'properties': {
                    'name': p.get('road_name') or 'National Highway',
                    'state': p.get('state_ut') or '',
                    'km': round(length_km, 1),
                    'type': p.get('road_type') or 'National Highway',
                },
                'geometry': geo,
            })
    write('highways.geojson', feats)


# ----------------------------------------------------------------- ranges
RANGE_CLASSES = {'Range/mtn', 'Plateau'}

# Natural Earth writes its region names in the shorthand of a 1:10m label: 'Arvalli Ra.',
# 'KARAKORAM RA.', 'Chota Nägpur Plateau', 'Central Bruhui Range'. These are the same
# features with the spelling and casing an Indian syllabus uses. Keyed on the source
# name so a source update that renames a region simply stops matching.
RANGE_NAMES = {
    'Arvalli Ra.': 'Aravalli Range',
    'Central Bruhui Range': 'Central Brahui Range',
    'Chota Nägpur Plateau': 'Chota Nagpur Plateau',
    'KARAKORAM RA.': 'Karakoram Range',
    'Kirthar Ra.': 'Kirthar Range',
    'Paropamisus Ra.': 'Paropamisus Range',
    'Salt Ra.': 'Salt Range',
    'Sulaiman Ra.': 'Sulaiman Range',
    'Siwalik Hills': 'Shivalik Hills',
    'DECCAN PLATEAU': 'Deccan Plateau',
    'EASTERN GHATS': 'Eastern Ghats',
    'HIMALAYAS': 'Himalayas',
    'HINDU KUSH': 'Hindu Kush',
    'KUNLUN MOUNTAINS': 'Kunlun Mountains',
    'PAMIRS': 'Pamir Mountains',
    'PLATEAU OF TIBET': 'Plateau of Tibet',
    'QUILIAN MOUNTAINS': 'Qilian Mountains',
    'SHAN PLATEAU': 'Shan Plateau',
    'TIAN SHAN': 'Tian Shan',
    'ALTUN MTS.': 'Altun Mountains',
    'WESTERN GHATS': 'Western Ghats',
    'YUNGUI PLATEAU': 'Yungui Plateau',
}


def range_name(raw):
    """Title-case a Natural Earth region name and expand its label shorthand."""
    if not raw:
        return 'Unnamed'
    if raw in RANGE_NAMES:
        return RANGE_NAMES[raw]
    words = []
    for w in raw.split():
        if w in ('Ra.', 'RA.', 'Mts.', 'MTS.', 'Mt.', 'MTS'):
            words.append('Range' if 'R' in w else 'Mountains')
        elif w.isupper() and len(w) > 2:
            words.append(w.title())
        else:
            words.append(w)
    return ' '.join(words)



def build_ranges(src, land, simplify=0.03):
    path = source(src, 'ne_10m_geography_regions_polys')
    with open(path) as fh:
        geo = json.load(fh)
    feats = []
    for f in geo['features']:
        p = f.get('properties') or {}
        if prop(p, 'featurecla') not in RANGE_CLASSES:
            continue
        geom = shape(f['geometry'])
        if not geom.intersects(WINDOW):
            continue
        clipped = keep_geom(geom, land, simplify)
        if not clipped:
            continue
        feats.append({
            'type': 'Feature',
            'properties': {
                'name': range_name(prop(p, 'name') or prop(p, 'label')),
                'kind': 'Plateau' if prop(p, 'featurecla') == 'Plateau' else 'Range',
                'rank': prop(p, 'scalerank'),
            },
            'geometry': clipped,
        })
    feats.sort(key=lambda f: (f['properties']['rank'] or 9))
    write('ranges.geojson', feats)


# --------------------------------------------------------------- glaciers
def build_glaciers(src, land, simplify=0.01):
    path = source(src, 'ne_10m_glaciated_areas')
    with open(path) as fh:
        geo = json.load(fh)
    feats = []
    for f in geo['features']:
        p = f.get('properties') or {}
        geom = shape(f['geometry'])
        if not geom.intersects(WINDOW):
            continue
        clipped = keep_geom(geom, land, simplify)
        if not clipped:
            continue
        feats.append({
            'type': 'Feature',
            'properties': {'name': prop(p, 'name') or 'Glaciated area'},
            'geometry': clipped,
        })
    write('glaciers.geojson', feats)


# ------------------------------------------------------------------ parks
def build_parks(src, land, simplify=0.006):
    path = os.path.join(src, 'GatiShakti_Wildlife_Sanctuaries_and_National_Parks.geojsonl')
    feats = []
    with open(path) as fh:
        for line in fh:
            line = line.strip()
            if not line:
                continue
            f = json.loads(line)
            p = f.get('properties') or {}
            if not f.get('geometry'):
                continue
            geom = geom_of(f)
            if geom is None or not geom.intersects(WINDOW):
                continue
            clipped = keep_geom(geom, land, simplify)
            if not clipped:
                continue
            try:
                area = round(float(p.get('area_sqkm') or 0), 1)
            except ValueError:
                area = None
            feats.append({
                'type': 'Feature',
                'properties': {
                    'name': p.get('name') or p.get('pa_name') or 'Protected area',
                    'state': p.get('state') or '',
                    'category': p.get('category') or p.get('category1') or '',
                    'area_km2': area,
                    'since': p.get('esta_year') or '',
                },
                'geometry': clipped,
            })
    feats.sort(key=lambda f: -(f['properties']['area_km2'] or 0))
    write('parks.geojson', feats)


# ----------------------------------------------------------------- ramsar
def build_ramsar(src, land, simplify=0.004):
    path = os.path.join(src, 'Bharatmaps_Parivesh_Ramsar_Wetlands.geojsonl')
    feats = []
    with open(path) as fh:
        for line in fh:
            line = line.strip()
            if not line:
                continue
            f = json.loads(line)
            p = f.get('properties') or {}
            if not f.get('geometry'):
                continue
            geom = geom_of(f)
            if geom is None:
                continue
            clipped = keep_geom(geom, land, simplify)
            if not clipped:
                clipped = keep_geom(geom, land.buffer(0.25), simplify)
            if not clipped:
                continue
            feats.append({
                'type': 'Feature',
                'properties': {
                    'name': p.get('name') or 'Ramsar site',
                    'state': p.get('state') or '',
                    'district': p.get('district') or '',
                },
                'geometry': clipped,
            })
    write('ramsar.geojson', feats)


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument('--src', default='/scratch/work/ne', help='directory holding the downloaded sources')
    ap.add_argument('--only', default='', help='comma-separated: highways,ranges,glaciers,parks,ramsar')
    ap.add_argument('--extent', default='india', choices=['india', 'subcontinent'],
                    help='clip for ranges and glaciers: India\u2019s outline (default) or the '
                         'subcontinent window. Highways, parks and Ramsar sites are always India.')
    args = ap.parse_args()
    os.makedirs(OUT, exist_ok=True)
    land = outline()
    want = set(x.strip() for x in args.only.split(',') if x.strip())
    steps = [
        ('highways', build_highways),
        ('ranges', build_ranges),
        ('glaciers', build_glaciers),
        ('parks', build_parks),
        ('ramsar', build_ramsar),
    ]
    for name, fn in steps:
        if want and name not in want:
            continue
        log('building %s…' % name)
        # only the two physical layers follow the extent: a highway or a Ramsar site
        # outside India is not part of this atlas's administrative data
        clip = SUBCONTINENT if (args.extent == 'subcontinent' and name in ('ranges', 'glaciers')) else land
        fn(args.src, clip)


if __name__ == '__main__':
    main()

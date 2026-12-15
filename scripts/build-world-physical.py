#!/usr/bin/env python3
"""Build the world physical layers and the subcontinent's lakes.

    python3 scripts/build-world-physical.py --src /path/to/downloads

Writes, into data/world/:

    rivers.geojson      major rivers of the world (Natural Earth 1:50m)
    lakes.geojson       the largest lakes of the world (Natural Earth 1:10m)
    peaks.geojson       summits with a published elevation (Natural Earth 1:10m)
    volcanoes.geojson   Holocene volcanoes (Smithsonian Global Volcanism Program)
    seas.geojson        oceans, seas, gulfs and bays (Natural Earth 1:10m)
    straits.geojson     straits, channels and sounds (Natural Earth 1:10m)
    deeps.geojson       ocean deeper than 7,000 m — the trench zones (Natural Earth 1:10m)

and, into data/themes/:

    lakes.geojson       lakes and reservoirs of the South Asian subcontinent

Sources and licences
--------------------
Natural Earth 1:10m and 1:50m, public domain (CC0): https://www.naturalearthdata.com/
    rivers:      ne_50m_rivers_lake_centerlines
    lakes:       ne_10m_lakes
    peaks:       ne_10m_geography_regions_elevation_points
    seas/straits: ne_10m_geography_marine_polys
    deeps:       ne_10m_bathymetry_D_7000 (everything deeper than 7,000 m)
Volcanoes: Smithsonian Institution, Global Volcanism Program, "Volcanoes of the World"
    (Holocene catalogue), via the snapshot in https://github.com/Jtrouern/Kazan
    (data/volcanoes.json, GVP snapshot of 3 May 2026).

A note on "trenches": Natural Earth names seas, gulfs, bays and straits, but it does
not name trenches. What it does carry is bathymetry, so this build ships the areas
deeper than 7,000 m as `deeps.geojson` — which is where the Mariana, Tonga, Kermadec,
Puerto Rico and Java trenches are — and calls the layer what it is rather than
labelling a depth contour as a named trench.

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
WORLD = os.path.join(HERE, 'data', 'world')
THEMES = os.path.join(HERE, 'data', 'themes')
STATES = os.path.join(HERE, 'data', 'india-states.geojson')

# the South Asian subcontinent, with Tibet and the Indus basin inside it
SUBCONTINENT = box(60.0, 5.0, 99.0, 40.0)
ND = 3


def log(msg):
    print(msg, file=sys.stderr)


def load(path):
    with open(path) as fh:
        return json.load(fh)


def round_coords(obj, nd=ND):
    if isinstance(obj, (int, float)):
        return round(obj, nd)
    if isinstance(obj, (list, tuple)):
        return [round_coords(v, nd) for v in obj]
    return obj


def write(path, features, meta=None):
    fc = {'type': 'FeatureCollection', 'features': features}
    if meta:
        fc['_meta'] = meta
    text = json.dumps(fc, separators=(',', ':'), ensure_ascii=False)
    with open(path, 'w', encoding='utf-8') as fh:
        fh.write(text)
    log('%-34s %5d features  %6.0f KB' % (os.path.basename(path), len(features), len(text) / 1024))


def clean_geom(geom, simplify=None):
    if geom is None or geom.is_empty:
        return None
    if not geom.is_valid:
        geom = make_valid(geom)
        if geom.geom_type not in ('Polygon', 'MultiPolygon', 'LineString', 'MultiLineString'):
            parts = [g for g in getattr(geom, 'geoms', [])
                     if g.geom_type in ('Polygon', 'MultiPolygon', 'LineString', 'MultiLineString')]
            if not parts:
                return None
            geom = unary_union(parts)
    if simplify:
        geom = geom.simplify(simplify, preserve_topology=True)
    if geom.is_empty:
        return None
    out = mapping(geom)
    out['coordinates'] = round_coords(out['coordinates'])
    return out


def name_of(props):
    for key in ('name_en', 'name', 'NAME_EN', 'NAME', 'label'):
        v = props.get(key)
        if isinstance(v, str) and v.strip():
            return v.strip()
    return ''


# --------------------------------------------------------------- world rivers
def build_world_rivers(src):
    geo = load(os.path.join(src, 'ne_50m_rivers_lake_centerlines.geojson'))
    feats = []
    for f in geo['features']:
        p = f['properties'] or {}
        name = name_of(p)
        if not name or not f.get('geometry'):
            continue
        rank = int(p.get('scalerank') or 0)
        if rank > 8:
            continue
        geom = clean_geom(shape(f['geometry']), 0.06)
        if not geom:
            continue
        feats.append({
            'type': 'Feature',
            'properties': {'name': name, 'rank': rank, 'kind': p.get('featurecla') or 'River'},
            'geometry': geom,
        })
    feats.sort(key=lambda f: (f['properties']['rank'], f['properties']['name']))
    write(os.path.join(WORLD, 'rivers.geojson'), feats, {
        'source': 'Natural Earth 1:50m rivers and lake centrelines (public domain, CC0)',
        'note': 'The world\u2019s major rivers at 1:50m, simplified for country-scale drawing.',
    })


# ---------------------------------------------------------------- world lakes
def build_world_lakes(src):
    geo = load(os.path.join(src, 'ne_10m_lakes.geojson'))
    rows = []
    for f in geo['features']:
        p = f['properties'] or {}
        name = name_of(p)
        if not name or not f.get('geometry'):
            continue
        try:
            g = shape(f['geometry'])
        except Exception:
            continue
        rows.append((g.area, name, int(p.get('scalerank') or 9), g))
    rows.sort(key=lambda r: -r[0])
    feats = []
    for area, name, rank, g in rows[:420]:
        geom = clean_geom(g, 0.03)
        if not geom:
            continue
        feats.append({
            'type': 'Feature',
            'properties': {'name': name, 'rank': rank},
            'geometry': geom,
        })
    write(os.path.join(WORLD, 'lakes.geojson'), feats, {
        'source': 'Natural Earth 1:10m lakes (public domain, CC0)',
        'note': 'The 420 largest named lakes, so a country-scale map is not a soup of dots.',
    })


# ---------------------------------------------------------------- world peaks
def build_world_peaks(src):
    geo = load(os.path.join(src, 'ne_10m_geography_regions_elevation_points.geojson'))
    feats = []
    for f in geo['features']:
        p = f['properties'] or {}
        name = name_of(p)
        elev = p.get('elevation')
        if not name or not isinstance(elev, (int, float)) or not f.get('geometry'):
            continue
        lon, lat = f['geometry']['coordinates'][:2]
        feats.append({
            'type': 'Feature',
            'properties': {'name': name, 'elev_m': int(elev), 'kind': p.get('featurecla') or 'Summit'},
            'geometry': {'type': 'Point', 'coordinates': [round(lon, 4), round(lat, 4)]},
        })
    feats.sort(key=lambda f: -f['properties']['elev_m'])
    write(os.path.join(WORLD, 'peaks.geojson'), feats, {
        'source': 'Natural Earth 1:10m geography regions elevation points (public domain, CC0)',
        'note': 'Named summits with a published elevation, from Everest down.',
    })


# ------------------------------------------------------------- world volcanoes
def build_world_volcanoes(src):
    rows = load(os.path.join(src, 'volcanoes.json'))
    feats = []
    for v in rows:
        name = (v.get('n') or '').strip()
        lat, lon = v.get('lat'), v.get('lon')
        if not name or not isinstance(lat, (int, float)) or not isinstance(lon, (int, float)):
            continue
        year = v.get('y')
        feats.append({
            'type': 'Feature',
            'properties': {
                'name': name,
                'country': v.get('c') or '',
                'type': v.get('t') or '',
                'elev_m': int(v['el']) if isinstance(v.get('el'), (int, float)) else None,
                'last_eruption': int(year) if isinstance(year, (int, float)) else None,
                'arc': v.get('sr') or '',
                'continent': v.get('ct') or '',
            },
            'geometry': {'type': 'Point', 'coordinates': [round(lon, 4), round(lat, 4)]},
        })
    feats.sort(key=lambda f: f['properties']['name'])
    write(os.path.join(WORLD, 'volcanoes.geojson'), feats, {
        'source': ('Smithsonian Institution, Global Volcanism Program, Volcanoes of the World '
                   '(Holocene catalogue, snapshot of 3 May 2026)'),
        'note': ('Every volcano the Smithsonian lists as active in the last 12,000 years. An entry in '
                 'this catalogue is not evidence of current activity.'),
    })


# -------------------------------------------------------- seas, gulfs and straits
def build_marine(src):
    geo = load(os.path.join(src, 'ne_10m_geography_marine_polys.geojson'))
    seas, straits = [], []
    for f in geo['features']:
        p = f['properties'] or {}
        name = name_of(p)
        kind = (p.get('featurecla') or '').lower()
        if not name or not f.get('geometry'):
            continue
        geom = clean_geom(shape(f['geometry']), 0.08)
        if not geom:
            continue
        rec = {
            'type': 'Feature',
            'properties': {'name': name.title() if name.isupper() else name, 'kind': kind},
            'geometry': geom,
        }
        if kind in ('ocean', 'sea', 'gulf', 'bay'):
            seas.append(rec)
        elif kind in ('strait', 'channel', 'sound'):
            straits.append(rec)
    for lst in (seas, straits):
        lst.sort(key=lambda f: f['properties']['name'])
    write(os.path.join(WORLD, 'seas.geojson'), seas, {
        'source': 'Natural Earth 1:10m marine polygons (public domain, CC0)',
        'note': 'Named oceans, seas, gulfs and bays. Not a maritime-boundary layer.',
    })
    write(os.path.join(WORLD, 'straits.geojson'), straits, {
        'source': 'Natural Earth 1:10m marine polygons (public domain, CC0)',
        'note': 'Named straits, channels and sounds \u2014 the chokepoints questions are asked about.',
    })


# ------------------------------------------------------------------ ocean deeps
def build_deeps(src):
    geo = load(os.path.join(src, 'ne_10m_bathymetry_D_7000.geojson'))
    feats = []
    for f in geo['features']:
        if not f.get('geometry'):
            continue
        geom = clean_geom(shape(f['geometry']), 0.05)
        if not geom:
            continue
        feats.append({
            'type': 'Feature',
            'properties': {'depth_m': 7000},
            'geometry': geom,
        })
    write(os.path.join(WORLD, 'deeps.geojson'), feats, {
        'source': 'Natural Earth 1:10m bathymetry, the 7,000 m band (public domain, CC0)',
        'note': ('Everything deeper than 7,000 m. This is where the Mariana, Tonga, Kermadec, '
                 'Puerto Rico and Java trenches lie; Natural Earth does not name trenches, so the '
                 'layer is labelled as a depth band, not as a list of trenches.'),
    })


# ------------------------------------------------------- subcontinent lakes
# name, latitude, longitude, state or country. These are the lakes a South Asia
# syllabus names, with their published locations; Natural Earth has none of them
# except Pangong Tso and Manasarovar.
CURATED_LAKES = [
    ('Wular Lake', 34.35, 74.55, 'Jammu and Kashmir'),
    ('Dal Lake', 34.12, 74.87, 'Jammu and Kashmir'),
    ('Manasbal Lake', 34.25, 74.68, 'Jammu and Kashmir'),
    ('Chilika Lake', 19.72, 85.32, 'Odisha'),
    ('Sambhar Salt Lake', 26.92, 75.08, 'Rajasthan'),
    ('Pushkar Lake', 26.49, 74.55, 'Rajasthan'),
    ('Pulicat Lake', 13.66, 80.15, 'Andhra Pradesh / Tamil Nadu'),
    ('Kolleru Lake', 16.63, 81.10, 'Andhra Pradesh'),
    ('Loktak Lake', 24.55, 93.80, 'Manipur'),
    ('Vembanad Lake', 9.60, 76.40, 'Kerala'),
    ('Ashtamudi Lake', 8.95, 76.60, 'Kerala'),
    ('Tso Moriri', 32.90, 78.30, 'Ladakh'),
    ('Nainital Lake', 29.39, 79.46, 'Uttarakhand'),
    ('Bhimtal Lake', 29.35, 79.57, 'Uttarakhand'),
    ('Renuka Lake', 30.61, 77.45, 'Himachal Pradesh'),
    ('Chandra Taal', 32.48, 77.62, 'Himachal Pradesh'),
    ('Gurudongmar Lake', 27.93, 88.71, 'Sikkim'),
    ('Tsomgo Lake', 27.37, 88.76, 'Sikkim'),
    ('Rara Lake', 29.53, 82.09, 'Nepal'),
    ('Phewa Lake', 28.21, 83.95, 'Nepal'),
    ('Tilicho Lake', 28.69, 83.86, 'Nepal'),
    ('Shey Phoksundo Lake', 29.19, 82.95, 'Nepal'),
    ('Bolgoda Lake', 6.75, 79.90, 'Sri Lanka'),
    ('Son Beel', 24.63, 92.42, 'Assam'),
]

def build_subcontinent_lakes(src):
    geo = load(os.path.join(src, 'ne_10m_lakes.geojson'))
    feats = []
    for f in geo['features']:
        p = f['properties'] or {}
        name = name_of(p)
        if not name or not f.get('geometry'):
            continue
        try:
            g = shape(f['geometry'])
        except Exception:
            continue
        # the window also reaches Thailand and western China; the lakes of South Asia
        # and Tibet sit west of 95E, so a lake beyond that is not this layer's subject
        c = g.centroid
        if not (60.0 <= c.x <= 95.0 and 5.0 <= c.y <= 38.5):
            continue
        clipped = clean_geom(g.intersection(SUBCONTINENT), 0.01)
        if not clipped:
            continue
        lon, lat = g.centroid.x, g.centroid.y
        feats.append({
            'type': 'Feature',
            'properties': {
                'name': name,
                'rank': int(p.get('scalerank') or 9),
                'state': p.get('admin') or '',
                'source': 'Natural Earth 1:10m lakes',
            },
            'geometry': clipped,
        })
    # Natural Earth carries only the largest water bodies, so the lakes a syllabus
    # actually asks about — Wular, Chilika, Sambhar, Loktak — are not in it. They are
    # added as points from published lake locations, flagged `approx`, and the popup
    # says the point marks the lake, not its shore.
    for name, lat, lon, state in CURATED_LAKES:
        feats.append({
            'type': 'Feature',
            'properties': {
                'name': name,
                'rank': 1,
                'state': state,
                'approx': True,
                'source': 'published lake location (point)',
            },
            'geometry': {'type': 'Point', 'coordinates': [round(lon, 4), round(lat, 4)]},
        })
    feats.sort(key=lambda f: f['properties']['name'])
    write(os.path.join(THEMES, 'lakes.geojson'), feats, {
        'source': 'Natural Earth 1:10m lakes, clipped to the subcontinent window (public domain, CC0)',
        'note': ('Named lakes of the subcontinent, Tibet included. Natural Earth carries only the '
                 'larger water bodies, so a small lake or a tank is not in it.'),
    })


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument('--src', default='/scratch/work/ne')
    ap.add_argument('--only', default='')
    args = ap.parse_args()
    os.makedirs(WORLD, exist_ok=True)
    os.makedirs(THEMES, exist_ok=True)
    want = set(x.strip() for x in args.only.split(',') if x.strip())
    steps = [
        ('rivers', lambda: build_world_rivers(args.src)),
        ('lakes', lambda: build_world_lakes(args.src)),
        ('peaks', lambda: build_world_peaks(args.src)),
        ('volcanoes', lambda: build_world_volcanoes(args.src)),
        ('marine', lambda: build_marine(args.src)),
        ('deeps', lambda: build_deeps(args.src)),
        ('subcontinent-lakes', lambda: build_subcontinent_lakes(args.src)),
    ]
    for name, fn in steps:
        if want and name not in want:
            continue
        log('building %s\u2026' % name)
        fn()


if __name__ == '__main__':
    main()

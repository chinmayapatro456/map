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

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(HERE, 'data', 'themes')
STATES = os.path.join(HERE, 'data', 'india-states.geojson')

WINDOW = box(66.0, 5.0, 98.5, 38.5)      # fast pre-filter for the global files
ND = 4                                    # ~11 m of precision, plenty here


def log(msg):
    print(msg, file=sys.stderr)


def outline():
    """India's national outline, unioned from the state boundary file."""
    with open(STATES) as fh:
        geo = json.load(fh)
    parts = [shape(f['geometry']) for f in geo['features'] if f['geometry']]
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

# Natural Earth's own labels are inconsistent: some are ALL CAPS, some keep the
# old colonial transliteration, some are abbreviated ("Ra."). These are the names
# NCERT and UPSC use, and they are the only names written to the file.
RANGE_RENAME = {
    'HIMALAYAS': 'Himalayas',
    'PLATEAU OF TIBET': 'Plateau of Tibet',
    # Natural Earth's 'Siwalik Hills' is left as it is: the spelling is in use in
    # NCERT too, and the existing quiz key rng:siwalik-hills depends on it.
    'HINDU KUSH': 'Hindu Kush',
    'KARAKORAM RA.': 'Karakoram Range',
    'DECCAN PLATEAU': 'Deccan Plateau',
    'WESTERN GHATS': 'Western Ghats',
    'EASTERN GHATS': 'Eastern Ghats',
    'Vindhya Range': 'Vindhya Range',
    'Chin Hills': 'Chin Hills',
    'Naga Hills': 'Naga Hills',
    'Southern Ghats': 'Southern Ghats',
    'Satpura Range': 'Satpura Range',
    'Salt Ra.': 'Salt Range',
    'Khasi Hills': 'Khasi Hills',
    'Arvalli Ra.': 'Aravalli Range',
    'Chota Nagpur Plateau': 'Chota Nagpur Plateau',
    'Chota N\u00e4gpur Plateau': 'Chota Nagpur Plateau',
    'Unnamed': 'Unnamed',
}

# Natural Earth 1:10m carries only 17 range and plateau polygons inside India, and
# none of the hill ranges UPSC asks about by name (Garo, Jaintia, Nilgiri, Palani,
# Maikal, Pir Panjal...). Those are added as point features at the position of the
# range recorded on Wikidata, so the label lands on the real hills and no coordinate
# is invented here. `source` keeps the Wikidata item for each one.
HILL_POINTS = [
    # name, kind, state(s), lat, lon, scalerank, wikidata item
    ('Garo Hills', 'Hills', 'Meghalaya', 25.5, 90.3333, 4, 'Q3036349'),
    ('Jaintia Hills', 'Hills', 'Meghalaya', 25.45, 92.2, 4, 'Q1920789'),
    ('Khasi Hills', 'Hills', 'Meghalaya', 25.5833, 91.6333, 4, 'Q3182012'),
    ('Patkai Bum', 'Range', 'Arunachal Pradesh, Nagaland', 27.0, 96.0, 4, 'Q26780822'),
    ('Mizo (Lushai) Hills', 'Hills', 'Mizoram', 23.1667, 92.8333, 4, 'Q3317337'),
    ('Mikir Hills', 'Hills', 'Assam (Karbi Anglong)', 26.1667, 93.5, 5, 'Q3313744'),
    ('Barail Range', 'Range', 'Assam, Nagaland, Manipur', 25.2744, 93.3478, 5, 'Q19742960'),
    ('Dafla Hills', 'Hills', 'Arunachal Pradesh', 27.3333, 93.4833, 5, 'Q26791172'),
    ('Abor Hills', 'Hills', 'Arunachal Pradesh', 28.4167, 94.6667, 5, 'Q3291847'),
    ('Mishmi Hills', 'Hills', 'Arunachal Pradesh', 28.3694, 95.8031, 5, 'Q6875597'),
    ('Tripura Hills', 'Hills', 'Tripura', 23.4167, 91.5833, 5, 'Q26778827'),
    ('Nilgiri Hills', 'Hills', 'Tamil Nadu, Kerala, Karnataka', 11.375, 76.7611, 3, 'Q10094'),
    ('Cardamom Hills', 'Hills', 'Kerala, Tamil Nadu', 9.75, 77.1667, 4, 'Q1729075'),
    ('Anaimalai Hills', 'Hills', 'Kerala, Tamil Nadu', 10.1711, 77.0633, 4, 'Q3519511'),
    ('Palani Hills', 'Hills', 'Tamil Nadu', 10.2, 77.5, 4, 'Q1501836'),
    ('Nallamala Hills', 'Hills', 'Andhra Pradesh, Telangana', 16.0133, 78.9721, 4, 'Q1579454'),
    ('Kolli Hills', 'Hills', 'Tamil Nadu', 11.2485, 78.3387, 5, 'Q3521516'),
    ('Sirumalai Hills', 'Hills', 'Tamil Nadu', 10.2, 78.0, 5, 'Q7530678'),
    ('Palkonda Hills', 'Hills', 'Andhra Pradesh', 14.3464, 78.6517, 5, 'Q15265187'),
    ('Shevaroy Hills', 'Hills', 'Tamil Nadu', 11.8333, 78.2667, 5, 'Q3523808'),
    ('Maikal Range', 'Range', 'Madhya Pradesh, Chhattisgarh', 22.5, 81.5, 4, 'Q6735630'),
    ('Mahadeo Hills', 'Hills', 'Madhya Pradesh', 22.36, 78.56, 4, 'Q36205'),
    ('Rajmahal Hills', 'Hills', 'Jharkhand', 25.0, 87.0, 5, 'Q3418009'),
    ('Ajanta Range', 'Range', 'Maharashtra', 20.5, 76.0, 5, 'Q21076553'),
    ('Pir Panjal Range', 'Range', 'Jammu & Kashmir, Ladakh, Himachal Pradesh', 33.8933, 74.4886, 3, 'Q2352081'),
    ('Zanskar Range', 'Range', 'Ladakh', 33.85, 77.15, 3, 'Q3310042'),
    ('Ladakh Range', 'Range', 'Ladakh', 33.3974, 78.4417, 3, 'Q2578947'),
    ('Dhauladhar Range', 'Range', 'Himachal Pradesh', 32.4861, 76.0972, 4, 'Q2629995'),
    ('Amarkantak Plateau', 'Plateau', 'Madhya Pradesh', 22.6751, 81.7596, 4, 'Q588826'),
]


def build_ranges(src, land, simplify=0.03):
    path = os.path.join(src, 'ne_10m_geography_regions_polys.json')
    with open(path) as fh:
        geo = json.load(fh)
    feats = []
    seen = set()
    for f in geo['features']:
        p = f.get('properties') or {}
        if p.get('featurecla') not in RANGE_CLASSES:
            continue
        geom = shape(f['geometry'])
        if not geom.intersects(WINDOW):
            continue
        clipped = keep_geom(geom, land, simplify)
        if not clipped:
            continue
        raw = (p.get('name') or 'Unnamed').strip()
        name = RANGE_RENAME.get(raw, raw)
        if name in seen:
            continue
        seen.add(name)
        feats.append({
            'type': 'Feature',
            'properties': {
                'name': name,
                'kind': 'Plateau' if p.get('featurecla') == 'Plateau' else 'Range',
                'rank': p.get('scalerank'),
                'geometry_kind': 'polygon',
                'source': 'Natural Earth 1:10m geography regions (public domain, CC0)',
            },
            'geometry': clipped,
        })

    for name, kind, state, lat, lon, rank, item in HILL_POINTS:
        if name in seen:
            continue
        seen.add(name)
        feats.append({
            'type': 'Feature',
            'properties': {
                'name': name,
                'kind': kind,
                'rank': rank,
                'state': state,
                'geometry_kind': 'point',
                'source': 'Wikidata %s (position of the range)' % item,
            },
            'geometry': {'type': 'Point', 'coordinates': [round(lon, 4), round(lat, 4)]},
        })

    feats.sort(key=lambda f: (f['properties']['rank'] or 9, f['properties']['name']))
    write('ranges.geojson', feats)


# --------------------------------------------------------------- glaciers
# Natural Earth draws the glaciated areas but names none of them: every one of the
# 131 polygons arrives labelled "Glaciated area", so hovering tells an aspirant
# nothing. The polygons are kept (they are the ice, drawn from the source) and the
# named glaciers below are attached to them by position, using the coordinate each
# glacier carries on Wikidata. A glacier whose point falls outside every polygon, or
# further than MATCH_DEG from one, is left unattached rather than guessed.
#
# name, range, state, river fed, lat, lon, wikidata item
NAMED_GLACIERS = [
    ('Siachen Glacier', 'Karakoram', 'Ladakh', 'Nubra -> Shyok -> Indus', 35.1986, 77.2014, 'Q333946'),
    ('Baltoro Glacier', 'Karakoram', 'Gilgit-Baltistan (PoK)', 'Shigar -> Indus', 35.7364, 76.3808, 'Q805806'),
    ('Biafo Glacier', 'Karakoram', 'Gilgit-Baltistan (PoK)', 'Shigar -> Indus', 35.6833, 75.9167, 'Q855226'),
    ('Hispar Glacier', 'Karakoram', 'Gilgit-Baltistan (PoK)', 'Hunza -> Indus', 36.0833, 75.2667, 'Q1567905'),
    ('Batura Glacier', 'Karakoram', 'Gilgit-Baltistan (PoK)', 'Hunza -> Indus', 36.5333, 74.65, 'Q3108372'),
    ('Gondogoro Glacier', 'Karakoram', 'Gilgit-Baltistan (PoK)', 'Shigar -> Indus', 35.5853, 76.3725, 'Q747978'),
    ('Sarpo Laggo Glacier', 'Karakoram', 'Gilgit-Baltistan (PoK)', 'Shaksgam', 35.8833, 76.25, 'Q3307471'),
    ('Rupal Glacier', 'Himalaya (Nanga Parbat)', 'Gilgit-Baltistan (PoK)', 'Astore -> Indus', 35.1433, 74.4144, 'Q3108349'),
    ('Gangotri Glacier', 'Garhwal Himalaya', 'Uttarakhand', 'Bhagirathi -> Ganga', 30.9833, 78.9833, 'Q691557'),
    ('Yamunotri Glacier', 'Garhwal Himalaya', 'Uttarakhand', 'Yamuna', 31.0167, 78.4125, 'Q976328'),
    ('Bandarpunch Glacier', 'Garhwal Himalaya', 'Uttarakhand', 'Yamuna', 30.9992, 78.5417, 'Q4854459'),
    ('Zemu Glacier', 'Sikkim Himalaya', 'Sikkim', 'Teesta', 27.75, 88.2667, 'Q2594853'),
    ('Milam Glacier', 'Kumaon Himalaya', 'Uttarakhand', 'Goriganga -> Ghaghara', 30.4833, 80.1, 'Q6850469'),
    ('Pindari Glacier', 'Kumaon Himalaya', 'Uttarakhand', 'Pindar -> Alaknanda', 30.3, 80.0167, 'Q3776662'),
    ('Kafni Glacier', 'Kumaon Himalaya', 'Uttarakhand', 'Kafni -> Pindar', 30.2181, 80.0556, 'Q6346149'),
    ('Chorabari Glacier', 'Garhwal Himalaya', 'Uttarakhand', 'Mandakini -> Alaknanda', 30.7575, 79.0575, 'Q5104935'),
    ('Kedarnath Glacier', 'Garhwal Himalaya', 'Uttarakhand', 'Mandakini -> Alaknanda', 30.8, 79.0667, 'Q6382545'),
    ('Satopanth Glacier', 'Garhwal Himalaya', 'Uttarakhand', 'Alaknanda (Saraswati)', 30.7534, 79.3642, 'Q7426366'),
    ('Bara Shigri Glacier', 'Pir Panjal', 'Himachal Pradesh', 'Chandra -> Chenab', 32.1856, 77.6744, 'Q4858051'),
    ('Chhota Shigri Glacier', 'Pir Panjal', 'Himachal Pradesh', 'Chandra -> Chenab', 32.25, 77.5167, 'Q24931563'),
    ('Drang-Drung Glacier', 'Zanskar', 'Ladakh', 'Doda -> Zanskar -> Indus', 33.7552, 76.301, 'Q3307729'),
    ('Kolahoi Glacier', 'Pir Panjal', 'Jammu & Kashmir', 'Lidder -> Jhelum', 34.1722, 75.3361, 'Q6427003'),
    ('Machoi Glacier', 'Pir Panjal', 'Jammu & Kashmir', 'Sind -> Jhelum', 34.225, 75.5667, 'Q6723826'),
    ('Thajiwas Glacier', 'Pir Panjal', 'Jammu & Kashmir', 'Sind -> Jhelum', 34.28, 75.28, 'Q88218135'),
]

MATCH_DEG = 0.45          # ~50 km; beyond this the glacier is not attached to a polygon


def build_glaciers(src, land, simplify=0.01):
    path = os.path.join(src, 'ne_10m_glaciated_areas.json')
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
            'properties': {
                'name': p.get('name') or 'Glaciated area',
                'kind': 'Icefield',
                'named': False,
                'source': 'Natural Earth 1:10m glaciated areas (public domain, CC0)',
            },
            'geometry': clipped,
        })

    # Attach the names one-to-one, closest pair first: a glacier sits inside the
    # polygon that holds it, and the greedy order stops a big polygon from being
    # claimed by a neighbour while its own glacier is left unnamed.
    from shapely.geometry import Point
    geoms = [shape(f['geometry']) for f in feats]
    pairs = []
    for gi, (name, rng, state, river, lat, lon, item) in enumerate(NAMED_GLACIERS):
        pt = Point(lon, lat)
        for i, g in enumerate(geoms):
            d = g.distance(pt)
            if d <= MATCH_DEG:
                pairs.append((d, gi, i))
    pairs.sort()
    used_g, taken = set(), set()
    attached = 0
    for d, gi, i in pairs:
        if gi in used_g or i in taken:
            continue
        used_g.add(gi)
        taken.add(i)
        name, rng, state, river, lat, lon, item = NAMED_GLACIERS[gi]
        feats[i]['properties'] = {
            'name': name,
            'kind': 'Glacier',
            'named': True,
            'range': rng,
            'state': state,
            'river_fed': river,
            'source': 'Wikidata %s (position of the glacier); outline from Natural Earth 1:10m' % item,
        }
        attached += 1
    for gi, (name, *_rest) in enumerate(NAMED_GLACIERS):
        if gi not in used_g:
            log('  glacier not attached (no free polygon within %.2f deg): %s' % (MATCH_DEG, name))
    log('  %d of %d named glaciers attached to a polygon' % (attached, len(NAMED_GLACIERS)))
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
        fn(args.src, land)


if __name__ == '__main__':
    main()

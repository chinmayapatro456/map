#!/usr/bin/env python3
"""Build the "below ground" overlays from NGDR (Geological Survey of India).

    python3 scripts/build-ngdr-layers.py --src /path/to/extracted/geojsonl

The five files this reads are the NGDR layers as redistributed by
ramSeraph/indian_land_features (CC0-1.0, release "mining"), one GeoJSON feature
per line:

    NGDR_Coalfields_Basinal_Area.geojsonl   62 coalfield areas
    NGDR_Coal_Blocks.geojsonl               1,060 coal blocks
    NGDR_Mineral_Deposits.geojsonl          476 mineral deposits
    NGDR_Hydrocarbon_Blocks.geojsonl        810 oil and gas blocks
    NGDR_Critical_Minerals.geojsonl         590 critical-mineral localities

Writes, into data/themes/:

    coalfields.geojson        coalfield areas, with the basin group and age
    coal-blocks.geojson       coal blocks, with coalfield, status and resources
    mineral-deposits.geojson  deposits, with metallogenic belt, commodity, grade
    hydrocarbon-blocks.geojson oil and gas blocks, with basin, operator, onland/offshore
    critical-minerals.geojson critical-mineral localities, with commodity and age

Sources and licences
--------------------
National Geoscience Data Repository (NGDR), Geological Survey of India, CC0-1.0,
via https://github.com/ramSeraph/indian_land_features (release "mining").
The redistributor asks for attribution to DataMeet and to the original government
source, and both are carried in data/meta/provenance.json.

Nothing here is a resource estimate of this atlas's own: `area` and `resources`
are the fields the source publishes, copied as they are.

Requires: shapely.
"""
import argparse
import json
import os
import sys

from shapely.geometry import shape, mapping
from shapely.ops import unary_union
from shapely.validation import make_valid

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(HERE, 'data', 'themes')
STATES = os.path.join(HERE, 'data', 'india-states.geojson')
ND = 3


def log(msg):
    print(msg, file=sys.stderr)


def load(path):
    with open(path) as fh:
        return json.load(fh)


def outline():
    geo = load(STATES)
    parts = []
    for f in geo['features']:
        if not f.get('geometry'):
            continue
        g = shape(f['geometry'])
        if not g.is_valid:
            g = make_valid(g)
        parts.append(g)
    return unary_union(parts)


def rows(path):
    with open(path) as fh:
        for line in fh:
            line = line.strip()
            if line:
                yield json.loads(line)


def round_coords(obj, nd=ND):
    if isinstance(obj, (int, float)):
        return round(obj, nd)
    if isinstance(obj, (list, tuple)):
        return [round_coords(v, nd) for v in obj]
    return obj


def write(name, features):
    path = os.path.join(OUT, name)
    fc = {'type': 'FeatureCollection', 'features': features}
    text = json.dumps(fc, separators=(',', ':'))
    with open(path, 'w') as fh:
        fh.write(text)
    log('%-28s %4d features  %6.0f KB' % (name, len(features), len(text) / 1024))


def num(v):
    try:
        return round(float(v), 3)
    except (TypeError, ValueError):
        return None


def text(v):
    if v is None:
        return ''
    s = str(v).strip()
    return '' if s in ('-', 'None', 'none', 'NA', 'N/A') else s


def polygon_of(feature, simplify):
    """Clean, simplify and round a polygon feature; None when it cannot be used."""
    geo = feature.get('geometry')
    if not geo:
        return None
    try:
        g = shape(geo)
    except Exception:
        return None
    if not g.is_valid:
        g = make_valid(g)
    # make_valid can hand back a GeometryCollection; only the polygonal parts of it
    # can be drawn as a coalfield or a block
    if g.geom_type not in ('Polygon', 'MultiPolygon'):
        parts = [p for p in getattr(g, 'geoms', []) if p.geom_type in ('Polygon', 'MultiPolygon')]
        if not parts:
            return None
        g = unary_union(parts)
    if g.is_empty:
        return None
    g = g.simplify(simplify, preserve_topology=True)
    if g.is_empty:
        return None
    out = mapping(g)
    out['coordinates'] = round_coords(out['coordinates'])
    return out


# ------------------------------------------------------------- coalfields
def build_coalfields(src):
    feats = []
    for f in rows(os.path.join(src, 'NGDR_Coalfields_Basinal_Area.geojsonl')):
        p = f.get('properties') or {}
        name = text(p.get('coalfiled')) or text(p.get('descriptn'))
        if not name:
            continue
        geom = polygon_of(f, 0.01)
        if not geom:
            continue
        feats.append({
            'type': 'Feature',
            'properties': {
                'name': name.title() if name.isupper() else name,
                'origin': text(p.get('origin')) or 'not stated',
                'area_km2': num(p.get('area')),
                'source': 'NGDR / GSI coalfield basinal areas',
            },
            'geometry': geom,
        })
    feats.sort(key=lambda f: -(f['properties']['area_km2'] or 0))
    write('coalfields.geojson', feats)


# ------------------------------------------------------------ coal blocks
def build_coal_blocks(src):
    feats = []
    for f in rows(os.path.join(src, 'NGDR_Coal_Blocks.geojsonl')):
        p = f.get('properties') or {}
        name = text(p.get('block_name'))
        if not name:
            continue
        geom = polygon_of(f, 0.004)
        if not geom:
            continue
        feats.append({
            'type': 'Feature',
            'properties': {
                'name': name.title() if name.isupper() else name,
                'coalfield': text(p.get('cf_name')),
                'category': text(p.get('category')),
                'status': text(p.get('status')),
                'area_km2': num(p.get('area')),
                'resources_mt': num(p.get('resources')),
                'company': text(p.get('company')),
                'source': 'NGDR / GSI coal blocks',
            },
            'geometry': geom,
        })
    feats.sort(key=lambda f: f['properties']['name'])
    write('coal-blocks.geojson', feats)


# -------------------------------------------------------- mineral deposits
# The source gives a chemical symbol or a short code per deposit; the legend and
# the popup want a name a reader recognises, so the common ones are mapped here
# and everything else keeps the source's own code.
COMMODITY = {
    'Fe': 'Iron ore', 'Mn': 'Manganese', 'Cu': 'Copper', 'Au': 'Gold',
    'Pb': 'Lead', 'Zn': 'Zinc', 'Pb-Zn': 'Lead-zinc', 'Cr': 'Chromite',
    'Al': 'Bauxite', 'Ni': 'Nickel', 'Co': 'Cobalt', 'Sn': 'Tin',
    'W': 'Tungsten', 'Mo': 'Molybdenum', 'Ag': 'Silver', 'PGE': 'Platinum group',
    'U': 'Uranium', 'Th': 'Thorium', 'Li': 'Lithium', 'Be': 'Beryllium',
    'REE': 'Rare earths', 'Diamond': 'Diamond', 'Graphite': 'Graphite',
    'Kyanite': 'Kyanite', 'Sillimanite': 'Sillimanite', 'Magnesite': 'Magnesite',
    'Barite': 'Barite', 'Gypsum': 'Gypsum', 'Phosphate': 'Phosphate',
    'Limestone': 'Limestone', 'Mica': 'Mica', 'Asbestos': 'Asbestos',
    'Chromite': 'Chromite', 'Bauxite': 'Bauxite', 'Iron': 'Iron ore',
    'Manganese': 'Manganese', 'Copper': 'Copper', 'Gold': 'Gold',
}


def commodity_label(raw):
    raw = text(raw)
    if not raw:
        return 'Not stated'
    first = raw.split(',')[0].split('/')[0].strip()
    return COMMODITY.get(first, COMMODITY.get(raw, raw))


def build_mineral_deposits(src):
    feats = []
    for f in rows(os.path.join(src, 'NGDR_Mineral_Deposits.geojsonl')):
        p = f.get('properties') or {}
        g = f.get('geometry') or {}
        if g.get('type') != 'Point':
            continue
        lon, lat = g['coordinates'][:2]
        feats.append({
            'type': 'Feature',
            'properties': {
                'name': text(p.get('locality')) or 'Unnamed locality',
                'commodity': commodity_label(p.get('mineral_or')),
                'code': text(p.get('mineral_or')),
                'belt': text(p.get('metallogen')),
                'state': text(p.get('state')).title(),
                'reserve': text(p.get('reserve')),
                'grade': text(p.get('grade')),
                'hostrock': text(p.get('hostrock')),
                'source': 'NGDR / GSI mineral deposits',
            },
            'geometry': {'type': 'Point', 'coordinates': [round(lon, 4), round(lat, 4)]},
        })
    feats.sort(key=lambda f: f['properties']['name'])
    write('mineral-deposits.geojson', feats)


# ------------------------------------------------------ hydrocarbon blocks
def build_hydrocarbon(src):
    """The source names its blocks in one of two columns: `block_name` for the
    auction rounds (NELP, OALP, HELP) and `blk_name` for the older nomination,
    PEL and PML blocks. Both are read, and a block that has neither is named by
    its basin rather than dropped — 627 of the 810 are in the second column."""
    feats = []
    for f in rows(os.path.join(src, 'NGDR_Hydrocarbon_Blocks.geojsonl')):
        p = f.get('properties') or {}
        name = text(p.get('block_name')) or text(p.get('blk_name'))
        basin = text(p.get('basin_name')) or text(p.get('basin'))
        if not name:
            name = (basin.title() + ' block') if basin else ''
        if not name:
            continue
        geom = polygon_of(f, 0.01)
        if not geom:
            continue
        feats.append({
            'type': 'Feature',
            'properties': {
                'name': name,
                'basin': basin.title(),
                'where': text(p.get('block_area')),
                'operator': text(p.get('operator')),
                'round': text(p.get('bid_round')) or text(p.get('layer')).replace('_', ' '),
                'licence': text(p.get('status')),
                'state': text(p.get('jurisdic_1')),
                'area_km2': num(p.get('area_geo')),
                'source': 'NGDR / DGH hydrocarbon blocks',
            },
            'geometry': geom,
        })
    feats.sort(key=lambda f: f['properties']['name'])
    write('hydrocarbon-blocks.geojson', feats)


# ------------------------------------------------------ critical minerals
def build_critical_minerals(src):
    feats = []
    for f in rows(os.path.join(src, 'NGDR_Critical_Minerals.geojsonl')):
        p = f.get('properties') or {}
        g = f.get('geometry') or {}
        if g.get('type') != 'Point':
            continue
        lon, lat = g['coordinates'][:2]
        feats.append({
            'type': 'Feature',
            'properties': {
                'name': text(p.get('locality')) or 'Unnamed locality',
                'commodity': commodity_label(p.get('commodity')),
                'state': text(p.get('state')).title(),
                'resource': text(p.get('resource')),
                'grade': text(p.get('grade')),
                'age': text(p.get('age')),
                'hostrock': text(p.get('host_rock')),
                'source': 'NGDR / GSI critical mineral occurrences',
            },
            'geometry': {'type': 'Point', 'coordinates': [round(lon, 4), round(lat, 4)]},
        })
    feats.sort(key=lambda f: f['properties']['name'])
    write('critical-minerals.geojson', feats)


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument('--src', default='/scratch/work/ngdr/x')
    ap.add_argument('--only', default='')
    args = ap.parse_args()
    os.makedirs(OUT, exist_ok=True)
    want = set(x.strip() for x in args.only.split(',') if x.strip())
    steps = [
        ('coalfields', lambda: build_coalfields(args.src)),
        ('coal-blocks', lambda: build_coal_blocks(args.src)),
        ('mineral-deposits', lambda: build_mineral_deposits(args.src)),
        ('hydrocarbon', lambda: build_hydrocarbon(args.src)),
        ('critical-minerals', lambda: build_critical_minerals(args.src)),
    ]
    for name, fn in steps:
        if want and name not in want:
            continue
        log('building %s…' % name)
        fn()


if __name__ == '__main__':
    main()

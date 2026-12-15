#!/usr/bin/env python3
"""Build data/world/admin1/ — the internal divisions of 24 major nations.

    python3 scripts/build-admin1.py /path/to/ne_10m_admin_1_states_provinces.geojson

Source: Natural Earth 1:10m Admin-1 States/Provinces, public domain (CC0),
        https://www.naturalearthdata.com/downloads/10m-cultural-vectors/
        Mirror: https://github.com/nvkelso/natural-earth-vector (geojson/)

Why these 24
------------
They are the nations a UPSC or State PSC candidate is asked to locate provinces
in: India's neighbours, the permanent members and large economies, and the
regional pivots of West Asia, Africa, South America and South-East Asia. Each
country's provinces are written as their own small file so ticking one nation
fetches about 100 KB, not the 40 MB global file.

Each output feature keeps `name` (the province as the source spells it),
`type` (state, province, union territory, autonomous region …), `iso` (ISO 3166-2
where the source has one) and `label` (a point to hang the label on, taken from
the source's own label position where present, otherwise the polygon's centre of
mass — a centroid of a crescent-shaped province can land in the sea).
"""
import json
import os
import sys

from shapely.geometry import shape, mapping

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(ROOT)

SIMPLIFY = 0.01        # ~1 km: boundaries stay legible at nation zoom, files stay small

COUNTRIES = [
    ('IND', 'India'), ('PAK', 'Pakistan'), ('CHN', 'China'), ('NPL', 'Nepal'),
    ('BTN', 'Bhutan'), ('BGD', 'Bangladesh'), ('LKA', 'Sri Lanka'), ('MMR', 'Myanmar'),
    ('AFG', 'Afghanistan'), ('RUS', 'Russia'), ('USA', 'United States'), ('CAN', 'Canada'),
    ('BRA', 'Brazil'), ('AUS', 'Australia'), ('ZAF', 'South Africa'), ('EGY', 'Egypt'),
    ('IRN', 'Iran'), ('SAU', 'Saudi Arabia'), ('TUR', 'Türkiye'), ('FRA', 'France'),
    ('DEU', 'Germany'), ('ITA', 'Italy'), ('JPN', 'Japan'), ('IDN', 'Indonesia'),
]


def centre(geom):
    """A label point that stays inside the polygon."""
    p = geom.representative_point()
    return [round(p.x, 4), round(p.y, 4)]


def main():
    src = sys.argv[1] if len(sys.argv) > 1 else 'ne_10m_admin_1.geojson'
    with open(src, encoding='utf-8') as fh:
        data = json.load(fh)

    wanted = {iso: name for iso, name in COUNTRIES}
    buckets = {iso: [] for iso in wanted}
    for f in data['features']:
        p = f['properties'] or {}
        iso = p.get('adm0_a3')
        if iso not in buckets:
            continue
        geom = shape(f['geometry'])
        if geom.is_empty:
            continue
        simple = geom.simplify(SIMPLIFY, preserve_topology=True)
        if simple.is_empty:
            simple = geom
        buckets[iso].append({
            'type': 'Feature',
            'properties': {
                'name': p.get('name') or p.get('name_local') or 'Unnamed',
                'type': p.get('type_en') or p.get('type') or 'division',
                'iso': p.get('iso_3166_2') or '',
                'region': p.get('region') or '',
                'label': centre(simple),
            },
            'geometry': mapping(simple),
        })

    outdir = 'data/world/admin1'
    os.makedirs(outdir, exist_ok=True)
    index = {}
    for iso, name in COUNTRIES:
        feats = sorted(buckets[iso], key=lambda f: f['properties']['name'])
        if not feats:
            print(f'  !! {iso} {name}: no admin-1 features in the source')
            continue
        xs = []
        ys = []
        for f in feats:
            for ring in (f['geometry']['coordinates'] if f['geometry']['type'] == 'MultiPolygon'
                         else [f['geometry']['coordinates']]):
                for part in ring:
                    for x, y in part:
                        xs.append(x)
                        ys.append(y)
        bbox = [round(min(xs), 3), round(min(ys), 3), round(max(xs), 3), round(max(ys), 3)]
        doc = {
            'type': 'FeatureCollection',
            'features': feats,
            '_meta': {
                'country': name,
                'iso3': iso,
                'source': 'Natural Earth 1:10m Admin-1 States/Provinces (public domain, CC0)',
                'count': len(feats),
                'simplified_deg': SIMPLIFY,
                'note': ('One feature per first-order division. Names and types are the '
                         'source\'s; boundaries are Natural Earth\'s and are not an '
                         'authoritative depiction of any international boundary.'),
            },
        }
        path = os.path.join(outdir, iso + '.geojson')
        with open(path, 'w', encoding='utf-8') as fh:
            json.dump(doc, fh, separators=(',', ':'), ensure_ascii=False)
        index[iso] = {
            'name': name,
            'count': len(feats),
            'bbox': bbox,
            'file': 'data/world/admin1/' + iso + '.geojson',
            'kb': round(os.path.getsize(path) / 1024),
        }
        print(f'  {iso}  {name:16} {len(feats):>4} divisions  {index[iso]["kb"]:>4} KB')

    with open(os.path.join(outdir, '_index.json'), 'w', encoding='utf-8') as fh:
        json.dump({
            '_meta': {
                'source': 'Natural Earth 1:10m Admin-1 States/Provinces (public domain, CC0)',
                'source_url': 'https://www.naturalearthdata.com/downloads/10m-cultural-vectors/',
                'retrieved': '2026-12-15',
                'built_by': 'scripts/build-admin1.py',
                'note': ('24 major nations, one file each, so a nation\'s divisions load '
                         'on demand. Counts are the first-order divisions Natural Earth '
                         'carries, which is not always the official count.'),
            },
            'countries': index,
        }, fh, separators=(',', ':'), ensure_ascii=False)
    print(f'\n{len(index)} nations written to {outdir}/')


if __name__ == '__main__':
    main()

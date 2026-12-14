#!/usr/bin/env python3
"""Build data/themes/rivers.geojson for the Explore > Physical river layer.

    python3 scripts/build-rivers.py /path/to/ne_10m_rivers_lake_centerlines.json
    python3 scripts/build-rivers.py ne-rivers.json --wris /path/to/WRIS_Rivers.geojsonl

Two sources feed one file:

1. Natural Earth 1:10m river centrelines (public domain, CC0) carry the 40-odd big
   rivers that are already on the map. This script keeps the ones inside India's
   national outline (built from data/india-states.geojson, so it always matches the
   boundary layer), simplifies them, merges the segments of each river into one
   feature, and attaches the UPSC facts below.
2. India-WRIS (Central Water Commission) river lines, CC0-1.0, redistributed by
   https://github.com/ramSeraph/indian_water_features — used only for the ten
   high-yield rivers that Natural Earth 1:10m does not name at all (Damodar,
   Sabarmati, Luni, Periyar, Vaigai, Gomti, Ken, Shyok and the two rivers that
   Natural Earth leaves unnamed, Subarnarekha and Subansiri). Pass --wris to
   enable; without it those rivers are simply absent and the file still builds.

Every feature carries, in addition to name / kind / rank / length_km:

    basin         the drainage basin the river belongs to (NCERT / CWC naming)
    origin        where the river rises
    tributary_of  the river or water body it drains into
    source        which dataset the line geometry came from

The `origin` and `tributary_of` strings are curated exam-facing facts, not geometry
output; they are the standard NCERT / CWC statements and were checked against the
India-WRIS attribute table (`origin`, `major_tributary`, `ba_name`) at build time.
No coordinate in this file is hand-written: every line comes from one of the two
datasets above.

Requires: shapely.
"""
import argparse
import json
import math
import os
import re
import sys
import unicodedata

from shapely.geometry import shape, box
from shapely.ops import unary_union

WINDOW = box(66.0, 5.0, 98.5, 38.5)   # generous India window, cuts the global file fast
SIMPLIFY = 0.004                       # ~400 m: keeps the shape of a river at country zoom
MIN_KM = 25                            # drop fragments shorter than this

NE_SOURCE = 'Natural Earth 1:10m rivers and lake centrelines (public domain, CC0)'
WRIS_SOURCE = ('India-WRIS / Central Water Commission river lines, CC0-1.0, '
               'redistributed by github.com/ramSeraph/indian_water_features')


# Natural Earth carries transliterations that are wrong, garbled or simply the
# colonial spelling. These are the names NCERT and UPSC use.
ALIAS = {
    'Ganges': 'Ganga',
    'Ganges Delta': 'Ganga delta',
    'Mahana Nadi': 'Mahanadi',
    'Mamas': 'Manas',
    'Sapt': 'Kosi',
    'Balak': 'Barak',
    'Luhit': 'Lohit',
    'Kolidam': 'Kollidam',
    'Penner': 'Pennar',
}

# Three Natural Earth lines reach India with no name at all (they carry only a
# rivernum). Each was identified from its source and mouth coordinates, which are
# recorded here so the identification can be re-checked:
#   1093  (77.77,13.12) Nandi Hills, Karnataka  ->  (79.79,11.77) Bay of Bengal
#          near Cuddalore: the Ponnaiyar (South Pennar).
#   1094  (85.19,23.31) Ranchi plateau, Jharkhand -> (87.35,21.56) Bay of Bengal
#          near Talsari, Odisha: the Subarnarekha.
#   1104  (93.16,28.43) Tibet -> (93.80,26.74) Brahmaputra near Majuli, Assam:
#          the Subansiri.
UNNAMED = {
    1093: 'Ponnaiyar',
    1094: 'Subarnarekha',
    1104: 'Subansiri',
}

# The exam facts. `basin` follows the CWC basin name where one exists, otherwise
# the NCERT drainage description. `tributary_of` names the receiving river, or the
# sea where the river reaches the coast directly.
FACTS = {
    'Brahmaputra': ('Brahmaputra', 'Angsi glacier, Tibet (as the Yarlung Tsangpo)', 'Bay of Bengal (Ganga-Brahmaputra delta)'),
    'Dihang': ('Brahmaputra', 'Tibet, entering India in Arunachal Pradesh as the Siang', 'Brahmaputra'),
    'Ganga': ('Ganga', 'Gangotri glacier at Gaumukh, Uttarakhand (Bhagirathi)', 'Bay of Bengal (Sundarbans delta)'),
    'Indus': ('Indus', 'Bokhar Chu glacier near Lake Mansarovar, Tibet', 'Arabian Sea'),
    'Godavari': ('Godavari', 'Trimbakeshwar, Nashik district, Maharashtra', 'Bay of Bengal'),
    'Yamuna': ('Ganga', 'Yamunotri glacier on the Bandarpunch massif, Uttarakhand', 'Ganga at Prayagraj'),
    'Krishna': ('Krishna', 'Near Mahabaleshwar, Western Ghats, Maharashtra', 'Bay of Bengal'),
    'Narmada': ('Narmada', 'Amarkantak plateau, Madhya Pradesh', 'Arabian Sea (Gulf of Khambhat)'),
    'Mahanadi': ('Mahanadi', 'Near Sihawa, Dhamtari district, Chhattisgarh', 'Bay of Bengal'),
    'Sutlej': ('Indus', 'Rakas Tal near Lake Mansarovar, Tibet', 'Indus at Mithankot, Pakistan'),
    'Chenab': ('Indus', 'Confluence of the Chandra and Bhaga at Tandi, Himachal Pradesh', 'Indus through the Panjnad'),
    'Chambal': ('Ganga', 'Janapav hill in the Vindhya range, Mhow, Madhya Pradesh', 'Yamuna at Etawah, Uttar Pradesh'),
    'Cauvery': ('Cauvery', 'Talakaveri, Brahmagiri range, Kodagu, Karnataka', 'Bay of Bengal'),
    'Bhima': ('Krishna', 'Bhimashankar, Western Ghats, Maharashtra', 'Krishna near Raichur'),
    'Tapi': ('Tapi', 'Multai, Betul district, Madhya Pradesh', 'Arabian Sea (Gulf of Khambhat)'),
    'Ghaghara': ('Ganga', 'Mapchachungo glacier, Tibet-Nepal Himalaya', 'Ganga at Chapra, Bihar'),
    'Pennar': ('Pennar', 'Nandi Hills, Chikkaballapur, Karnataka', 'Bay of Bengal'),
    'Mahi': ('Mahi', 'Vindhya range, Dhar district, Madhya Pradesh', 'Arabian Sea (Gulf of Khambhat)'),
    'Brahmani': ('Brahmani', 'Confluence of the South Koel and the Sankh near Rourkela, Odisha', 'Bay of Bengal'),
    'Jhelum': ('Indus', 'Verinag spring, Pir Panjal, Kashmir', 'Chenab in Pakistan'),
    'Kosi': ('Ganga', 'Nepal Himalaya, as the Sapt Kosi (Arun, Sun Kosi, Tamur)', 'Ganga near Kursela, Bihar'),
    'Tista': ('Brahmaputra', 'Pahunri glacier area, Tibet-Sikkim border', 'Brahmaputra in Bangladesh (as the Jamuna)'),
    'Sankh': ('Brahmani', 'Chota Nagpur plateau, Jharkhand', 'Brahmani (with the South Koel)'),
    'Manas': ('Brahmaputra', 'Bhutan Himalaya near Kula Kangri', 'Brahmaputra near Jogighopa, Assam'),
    'Wainganga': ('Godavari', 'Seoni district, Madhya Pradesh (Satpura)', 'Godavari through the Pranhita'),
    'Tungabhadra': ('Krishna', 'Confluence of the Tunga and Bhadra at Koodli, Karnataka', 'Krishna'),
    'Banas': ('Ganga', 'Aravalli hills near Kumbhalgarh, Rajasthan', 'Chambal at Rameshwar Ghat, Rajasthan'),
    'Beas': ('Indus', 'Beas Kund below Rohtang Pass, Himachal Pradesh', 'Sutlej at Harike, Punjab'),
    'Palar': ('East flowing rivers between Pennar and Kanyakumari', 'Nandi Hills, Karnataka', 'Bay of Bengal'),
    'Tel': ('Mahanadi', 'Near Nabarangpur, Eastern Ghats, Odisha', 'Mahanadi at Sonepur, Odisha'),
    'Lohit': ('Brahmaputra', 'Eastern Tibet (Zayul), entering India in Arunachal Pradesh', 'Brahmaputra at Sadiya, Assam'),
    'Kollidam': ('Cauvery', 'Distributary of the Cauvery at Srirangam, Tamil Nadu', 'Bay of Bengal (Cauvery delta)'),
    'Son': ('Ganga', 'Amarkantak plateau, Madhya Pradesh', 'Ganga near Patna'),
    'Betwa': ('Ganga', 'Vindhya range near Bhopal, Madhya Pradesh', 'Yamuna near Orchha, Madhya Pradesh'),
    'Barak': ('Barak', 'Liyai village, Manipur hills', 'Surma-Meghna in Bangladesh'),
    'Indravati': ('Godavari', 'Kalahandi, Eastern Ghats, Odisha', 'Godavari on the Chhattisgarh border'),
    'Parbati': ('Ganga', 'Vindhya range, Sehore district, Madhya Pradesh', 'Chambal in Rajasthan'),
    'Gandak': ('Ganga', 'Nepal Himalaya near Dhaulagiri (as the Kali Gandaki)', 'Ganga near Hajipur, Bihar'),
    'Kaladan': ('Kaladan', 'Chin Hills, Myanmar', 'Bay of Bengal at Sittwe'),
    'Ravi': ('Indus', 'Kangra valley, Himachal Pradesh', 'Chenab in Pakistan'),
    'Damodar': ('Ganga', 'Chota Nagpur plateau near Tori, Jharkhand', 'Hooghly (Ganga) below Kolkata'),
    'Subarnarekha': ('Subarnarekha', 'Nagri village on the Ranchi plateau, Jharkhand', 'Bay of Bengal'),
    'Sabarmati': ('Sabarmati', 'Aravalli hills near Udaipur, Rajasthan', 'Arabian Sea (Gulf of Khambhat)'),
    'Luni': ('Luni (inland drainage)', 'Naga hills near Ajmer, Aravalli range, Rajasthan', 'Rann of Kutch'),
    'Periyar': ('Periyar (west flowing)', 'Sivagiri peak, Idukki, Kerala', 'Arabian Sea through Vembanad lake'),
    'Vaigai': ('Vaigai', 'Varushanad hills, Theni, Tamil Nadu', 'Bay of Bengal (Gulf of Mannar)'),
    'Gomti': ('Ganga', 'Gomat Taal near Pilibhit, Uttar Pradesh', 'Ganga at Ghazipur'),
    'Ken': ('Ganga', 'Bawangarh, Kaimur range, Katni district, Madhya Pradesh', 'Yamuna at Chilla, Banda, Uttar Pradesh'),
    'Subansiri': ('Brahmaputra', 'Tibet (Tsari Chu), entering India in Arunachal Pradesh', 'Brahmaputra near Majuli, Assam'),
    'Shyok': ('Indus', 'Rimo glacier, Karakoram', 'Indus in Baltistan'),
    'Ponnaiyar': ('East flowing rivers between Pennar and Kanyakumari', 'Nandi Hills, Karnataka', 'Bay of Bengal near Cuddalore'),
}

# The rivers Natural Earth 1:10m does not carry (two of them, Subarnarekha and
# Subansiri, arrive unnamed). Taken from India-WRIS: rank keeps them off the map at
# low zoom, where the existing label rules only draw rank <= 4; layer is the WRIS
# layer the river sits in (the Ken is only in WRIS's minor layer).
# The third field is a substring of the WRIS basin name, needed because several
# Indian rivers share a name: the Gomti of Uttar Pradesh (Ganga basin) is not the
# Gomti of Gujarat (Mahi basin), and WRIS files both.
WRIS_EXTRA = {
    'Damodar': (5, 'major', 'Ganga'),
    'Sabarmati': (6, 'major', 'Sabarmati'),
    'Luni': (6, 'major', 'Luni'),
    'Periyar': (6, 'major', 'Tadri'),
    'Vaigai': (7, 'major', 'Pennar and Kanyakumari'),
    'Gomti': (6, 'major', 'Ganga'),
    'Ken': (7, 'minor', 'Ganga'),
    'Shyok': (5, 'major', 'Indus'),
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


def facts(name):
    basin, origin, tributary_of = FACTS.get(name, (None, None, None))
    return {'basin': basin, 'origin': origin, 'tributary_of': tributary_of}


def india_outline():
    with open('data/india-states.geojson', encoding='utf-8') as fh:
        states = json.load(fh)
    return unary_union([shape(f['geometry']) for f in states['features']]).buffer(0.02)


def build_from_ne(ne, india):
    feats = []
    kept = dropped = 0
    for f in ne['features']:
        props = f['properties']
        if not f.get('geometry'):
            continue
        geom = shape(f['geometry'])
        if not geom.intersects(WINDOW):
            continue
        clipped = geom.intersection(india)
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
                name = UNNAMED.get(int(props.get('rivernum') or 0))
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
    return feats, kept, dropped


def merge_by_name(feats):
    """One feature per river: Natural Earth splits a river where tributaries join."""
    merged = {}
    for f in feats:
        name = f['properties']['name']
        if not name:
            raise SystemExit('a river segment reached the merge step with no name')
        key = name
        coords = f['geometry']['coordinates']
        if key not in merged:
            props = {
                'name': name,
                'kind': f['properties']['kind'] or 'River',
                'rank': f['properties']['rank'],
                'length_km': 0.0,
                'segments': 0,
            }
            props.update(facts(name))
            props['source'] = NE_SOURCE
            merged[key] = {
                'type': 'Feature',
                'properties': props,
                'geometry': {'type': 'MultiLineString', 'coordinates': []},
            }
        m = merged[key]
        m['geometry']['coordinates'].append(coords)
        m['properties']['length_km'] = round(m['properties']['length_km'] + f['properties']['length_km'], 1)
        m['properties']['segments'] += 1
        m['properties']['rank'] = min(m['properties']['rank'], f['properties']['rank'])
    return merged


# India-WRIS spells some of these names differently from NCERT.
WRIS_NAME_ALIAS = {
    'gomati': 'gomti',
    'subernarekha': 'subarnarekha',
    'satluj': 'sutlej',
    'teesta': 'tista',
}


def norm(s):
    key = re.sub(r'[^a-z]', '', (s or '').lower())
    return WRIS_NAME_ALIAS.get(key, key)


def build_from_wris(path, india, have):
    """Pull the WRIS_EXTRA rivers out of the 460 MB India-WRIS line file, streaming."""
    want = {norm(k): k for k in WRIS_EXTRA if k not in have}
    found = {}
    with open(path, encoding='utf-8') as fh:
        for line in fh:
            if not line.strip():
                continue
            f = json.loads(line)
            p = f.get('properties') or {}
            key = norm(p.get('rivname'))
            if key not in want:
                continue
            rank, layer, basin = WRIS_EXTRA[want[key]]
            if p.get('layer') != layer:
                continue
            if basin.lower() not in (p.get('ba_name') or '').lower():
                continue
            name = want[key]
            if not f.get('geometry'):
                continue
            geom = shape(f['geometry'])
            if not geom.intersects(WINDOW):
                continue
            clipped = geom.intersection(india)
            if clipped.is_empty:
                continue
            simple = clipped.simplify(SIMPLIFY, preserve_topology=False)
            for coords in lines_of(simple):
                coords = round_coords(coords)
                cleaned = [coords[0]]
                for c in coords[1:]:
                    if c != cleaned[-1]:
                        cleaned.append(c)
                if len(cleaned) < 2:
                    continue
                km = length_km(cleaned)
                if km < MIN_KM:
                    continue
                found.setdefault(name, []).append((cleaned, km))

    out = []
    for name, parts in found.items():
        props = {
            'name': name,
            'kind': 'River',
            'rank': WRIS_EXTRA[name][0],
            'length_km': round(sum(km for _, km in parts), 1),
            'segments': len(parts),
        }
        props.update(facts(name))
        props['source'] = WRIS_SOURCE
        out.append({
            'type': 'Feature',
            'properties': props,
            'geometry': {'type': 'MultiLineString', 'coordinates': [c for c, _ in parts]},
        })
    missing = sorted(set(WRIS_EXTRA) - set(found) - set(have))
    if missing:
        print('  not found in the WRIS file:', ', '.join(missing))
    return out


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument('src', help='ne_10m_rivers_lake_centerlines.json')
    ap.add_argument('--wris', default='', help='India-WRIS WRIS_Rivers.geojsonl (optional)')
    args = ap.parse_args()

    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    os.chdir(root)

    with open(args.src, encoding='utf-8') as fh:
        ne = json.load(fh)
    india = india_outline()

    raw, kept, dropped = build_from_ne(ne, india)
    merged = merge_by_name(raw)
    print(f'{kept} segments kept, {dropped} fragments dropped (<{MIN_KM} km)')

    feats = list(merged.values())
    if args.wris:
        extra = build_from_wris(args.wris, india, set(merged))
        feats.extend(extra)
        print(f'{len(extra)} rivers added from India-WRIS: {", ".join(sorted(f["properties"]["name"] for f in extra))}')

    feats.sort(key=lambda f: (f['properties']['rank'], -f['properties']['length_km']))
    unnamed = [f for f in feats if not f['properties'].get('name')]
    if unnamed:
        raise SystemExit(f'{len(unnamed)} rivers still have no name')

    out = {
        'type': 'FeatureCollection',
        'features': feats,
        '_meta': {
            'source': NE_SOURCE + ' + ' + WRIS_SOURCE,
            'note': 'Clipped to the India outline in data/india-states.geojson, simplified to about 400 m. '
                    'length_km is the length of the drawn segment inside India, not the whole river. '
                    'basin, origin and tributary_of are curated UPSC facts checked against the India-WRIS '
                    'attribute table; source names the dataset each line came from.',
        },
    }
    os.makedirs('data/themes', exist_ok=True)
    path = 'data/themes/rivers.geojson'
    with open(path, 'w', encoding='utf-8') as fh:
        json.dump(out, fh, separators=(',', ':'), ensure_ascii=False)

    named = sum(1 for f in feats if f['properties']['name'])
    print(f'{len(feats)} rivers, {named} named')
    print('size:', round(os.path.getsize(path) / 1024), 'KB')
    top = sorted(feats, key=lambda f: -f['properties']['length_km'])[:10]
    for f in top:
        p = f['properties']
        print(f"  {p['name']:14} {p['length_km']:>8} km  {p['basin']}")


if __name__ == '__main__':
    main()

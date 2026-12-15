#!/usr/bin/env python3
"""Build the Sprint-2 Explore overlays from public open data.

    python3 scripts/build-parity-layers.py --src /path/to/natural-earth-geojson

Writes, into data/themes/:

    major-cities.geojson          top 100 Indian urban places (Natural Earth 1:10m)
    peaks.geojson                 summits in India with an elevation (Natural Earth
                                  1:10m + the published summit table cited below)
    physiography-zones.geojson    named plains, plateaus, deserts, deltas, coasts,
                                  valleys and wetlands (Natural Earth 1:10m)
    maritime-zones.geojson        seas, gulfs and straits around India (Natural
                                  Earth 1:10m)
    international-borders.geojson India's land borders with each neighbour, with the
                                  mapped length in km (derived here)
    coastline.geojson             India's coastline (Natural Earth 1:10m coastline,
                                  cut to this atlas's own outline)
    railways.geojson              the rail network (Natural Earth 1:10m railroads)
    airports.geojson              airports with an IATA or GPS code (Natural Earth 1:10m)
    urban-areas.geojson           built-up areas (Natural Earth 1:10m urban areas)

Sources and licences
--------------------
Natural Earth 1:10m, public domain (CC0): https://www.naturalearthdata.com/
    railroads, airports and urban areas come from the same 1:10m series and are
    built by the same script, so the whole Explore drawer follows one rule: a
    file on disk, a source, and a provenance record.
    Mirror used: https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/
Summit heights and coordinates: Wikipedia, "List of mountains in India"
    (table of the highest major summits, read 15 Dec 2026), which sources them to
    the Survey of India and the Himalayan Journal. Each feature carries `src`.
Borders and the outline: this repository's own data/india-states.geojson, so the
    line on the map is the same line the choropleth is drawn on.

Nothing here is authoritative for legal or survey use, and nothing is drawn by
hand: every geometry below comes from one of those files.
"""
import argparse
import json
import math
import os
import sys

from shapely.geometry import shape, mapping, box, Point
from shapely.ops import unary_union, linemerge
from shapely.validation import make_valid

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(HERE, 'data', 'themes')
STATES = os.path.join(HERE, 'data', 'india-states.geojson')
WORLD = os.path.join(HERE, 'data', 'world', 'countries.geojson')

WINDOW = box(66.0, 5.0, 98.5, 38.5)
# the South Asian subcontinent, with the Indus basin and Tibet inside it
SUBCONTINENT = box(60.0, 5.0, 99.0, 40.0)
ND = 4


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
    land = unary_union(parts)
    return land.buffer(0.02)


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
    log('%-30s %4d features  %6.0f KB' % (name, len(features), len(text) / 1024))


def keep_geom(geom, clip, simplify):
    if geom is None or geom.is_empty:
        return None
    if not geom.is_valid:
        geom = make_valid(geom)
    try:
        clipped = geom.intersection(clip)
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


def km_of(geom):
    """Length of a lon/lat geometry in km, summed segment by segment."""
    total = 0.0

    def walk(coords):
        nonlocal total
        if not coords:
            return
        if isinstance(coords[0], (int, float)):
            return
        if isinstance(coords[0][0], (int, float)):
            for a, b in zip(coords, coords[1:]):
                total += haversine(a, b)
            return
        for part in coords:
            walk(part)

    walk(mapping(geom)['coordinates'])
    return total


def haversine(a, b):
    lon1, lat1 = math.radians(a[0]), math.radians(a[1])
    lon2, lat2 = math.radians(b[0]), math.radians(b[1])
    dlon, dlat = lon2 - lon1, lat2 - lat1
    h = math.sin(dlat / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin(dlon / 2) ** 2
    return 2 * 6371.0088 * math.asin(math.sqrt(h))


# ------------------------------------------------------------ major cities
def build_cities(src, land, limit=100):
    geo = load(os.path.join(src, 'ne_10m_populated_places_simple.geojson'))
    rows = []
    for f in geo['features']:
        p = f['properties']
        if p.get('adm0name') != 'India':
            continue
        if not f.get('geometry'):
            continue
        lon, lat = f['geometry']['coordinates'][:2]
        pop = p.get('pop_max') or 0
        rows.append((pop, lon, lat, p))
    rows.sort(key=lambda r: -r[0])
    feats = []
    for pop, lon, lat, p in rows[:limit]:
        feats.append({
            'type': 'Feature',
            'properties': {
                'name': p.get('name') or p.get('nameascii') or 'City',
                'state': p.get('adm1name') or '',
                'pop': int(pop),
                'class': p.get('featurecla') or '',
                'capital': 'country' if p.get('adm0cap') else ('state' if 'capital' in (p.get('featurecla') or '').lower() else ''),
                'source': 'Natural Earth 1:10m populated places',
            },
            'geometry': {'type': 'Point', 'coordinates': [round(lon, 4), round(lat, 4)]},
        })
    write('major-cities.geojson', feats)


# ------------------------------------------------------------------ peaks
# Wikipedia, "List of mountains in India" — the table of highest major summits,
# read 15 Dec 2026. Rows whose coordinates the table itself gets wrong (Nanda Devi
# East is listed with Karakoram coordinates) are left out rather than corrected here.
WIKI_SUMMITS = [
    ('Kangchenjunga', 8586, 'Himalayas', 'Sikkim', 27.70250, 88.14667),
    ('Nanda Devi', 7816, 'Garhwal Himalaya', 'Uttarakhand', 30.37583, 79.97083),
    ('Kamet', 7756, 'Garhwal Himalaya', 'Uttarakhand', 30.92000, 79.59167),
    ('Saltoro Kangri', 7742, 'Saltoro Karakoram', 'Ladakh', 35.39917, 76.84806),
    ('Saser Kangri I', 7672, 'Saser Karakoram', 'Ladakh', 34.86667, 77.75250),
    ('Mamostong Kangri', 7516, 'Rimo Karakoram', 'Ladakh', 35.14194, 77.57750),
    ('Saser Kangri II E', 7513, 'Saser Karakoram', 'Ladakh', 34.80472, 77.80667),
    ('Saser Kangri III', 7495, 'Saser Karakoram', 'Ladakh', 34.84556, 77.78500),
    ('Teram Kangri I', 7462, 'Siachen Karakoram', 'Ladakh', 35.58000, 77.07833),
    ('Jongsong Peak', 7462, 'Kangchenjunga Himalaya', 'Sikkim', 27.88167, 88.13583),
    ('Kabru N', 7412, 'Kangchenjunga Himalaya', 'Sikkim', 27.63389, 88.11667),
    ('Ghent Kangri', 7401, 'Saltoro Karakoram', 'Ladakh', 35.51778, 76.80056),
    ('Rimo I', 7385, 'Rimo Karakoram', 'Ladakh', 35.35500, 77.36889),
    ('Teram Kangri III', 7382, 'Siachen Karakoram', 'Ladakh', 35.59972, 77.04806),
    ('Kirat Chuli', 7365, 'Kangchenjunga Himalaya', 'Sikkim', 27.79139, 88.19722),
    ('Mana Peak', 7272, 'Garhwal Himalaya', 'Uttarakhand', 30.88056, 79.61528),
    ('Apsarasas Kangri', 7245, 'Siachen Karakoram', 'Ladakh', 35.53861, 77.14861),
    ('Mukut Parbat', 7242, 'Garhwal Himalaya', 'Uttarakhand', 30.94917, 79.57000),
    ('Rimo III', 7233, 'Rimo Karakoram', 'Ladakh', 35.37528, 77.36167),
    ('Singhi Kangri', 7202, 'Siachen Karakoram', 'Ladakh', 35.59972, 76.98361),
    ('Hardeol', 7161, 'Kumaon Himalaya', 'Uttarakhand', 30.56700, 80.01700),
    ('Chaukhamba I', 7138, 'Garhwal Himalaya', 'Uttarakhand', 30.74806, 79.28861),
    ('Nun', 7135, 'Zanskar Himalaya', 'Ladakh', 33.98300, 76.01700),
    ('Pauhunri', 7128, 'Sikkim Himalaya', 'Sikkim', 27.95000, 88.85000),
    ('Pathibhara', 7123, 'Kangchenjunga Himalaya', 'Sikkim', 27.81700, 88.16700),
    ('Trisul I', 7120, 'Kumaon Himalaya', 'Uttarakhand', 30.31583, 79.77667),
    ('Satopanth', 7075, 'Garhwal Himalaya', 'Uttarakhand', 30.84583, 79.21333),
    ('Tirsuli', 7074, 'Garhwal Himalaya', 'Uttarakhand', 30.58300, 80.01700),
    ('Chong Kumdang Ri', 7071, 'Rimo Karakoram', 'Ladakh', 35.20000, 77.58300),
    ('Dunagiri', 7066, 'Garhwal Himalaya', 'Uttarakhand', 30.51528, 79.86556),
    ('Kangto', 7060, 'Assam Himalaya', 'Arunachal Pradesh', 27.86583, 92.53139),
    ('Nyegyi Kansang', 7047, 'Assam Himalaya', 'Arunachal Pradesh', 27.93300, 92.66700),
    ('Padmanabh', 7030, 'Rimo Karakoram', 'Ladakh', 35.43300, 77.18300),
    ('Shudu Tsenpa', 7024, 'Sikkim Himalaya', 'Sikkim', 27.93300, 88.86700),
    ('Chamshen Kangri', 7017, 'Saser Karakoram', 'Ladakh', 34.88300, 77.80000),
    ('Kedarnath Main', 6968, 'Garhwal Himalaya', 'Uttarakhand', 30.79722, 79.06750),
    ('Langpo', 6965, 'Sikkim Himalaya', 'Sikkim', 27.85361, 88.19639),
    ('Saraswati Parvat I', 6940, 'Garhwal Himalaya', 'Uttarakhand', 30.01700, 79.50000),
    ('Shahi Kangri', 6934, 'Central Tibetan Plateau', 'Ladakh', 35.16700, 77.83300),
]


def key_of(name):
    """One spelling per summit: Natural Earth writes Kanchenjunga, the table
    Kangchenjunga, and the two must not both be drawn."""
    k = ''.join(c for c in name.lower() if c.isalnum())
    return k.replace('kangchen', 'kanchen').replace('kanchenjunga', 'kanchenjunga')


def build_peaks(src, land, clip=None):
    clip = clip or land
    geo = load(os.path.join(src, 'ne_10m_geography_regions_elevation_points.geojson'))
    feats = []
    seen = set()
    for f in geo['features']:
        p = f['properties']
        name = (p.get('name') or '').strip()
        elev = p.get('elevation')
        if not name or not isinstance(elev, (int, float)):
            continue
        pt = shape(f['geometry'])
        if not clip.contains(pt):
            continue
        lon, lat = f['geometry']['coordinates'][:2]
        feats.append({
            'type': 'Feature',
            'properties': {
                'name': name,
                'elev_m': int(elev),
                'range': p.get('featurecla') or 'Summit',
                'state': '',
                'source': 'Natural Earth 1:10m elevation points',
            },
            'geometry': {'type': 'Point', 'coordinates': [round(lon, 4), round(lat, 4)]},
        })
        seen.add(key_of(name))
    for name, elev, rng, state, lat, lon in WIKI_SUMMITS:
        if key_of(name) in seen:
            continue
        feats.append({
            'type': 'Feature',
            'properties': {
                'name': name,
                'elev_m': elev,
                'range': rng,
                'state': state,
                'source': 'Wikipedia, List of mountains in India',
            },
            'geometry': {'type': 'Point', 'coordinates': [round(lon, 4), round(lat, 4)]},
        })
        seen.add(key_of(name))
    feats.sort(key=lambda f: -f['properties']['elev_m'])
    write('peaks.geojson', feats)


# --------------------------------------------------- physiography zones
PHYSIO_KINDS = {
    'Plain': 'plain',
    'Plateau': 'plateau',
    'Desert': 'desert',
    'Delta': 'delta',
    'Coast': 'coast',
    'Valley': 'valley',
    'Wetlands': 'wetland',
    'Pen/cape': 'peninsula',
}
# a continent polygon and a duplicated "PUNJAB" desert polygon are not zones
PHYSIO_SKIP = {
    'ASIA',                 # a continent polygon, not a zone
    'PUNJAB',               # a duplicated desert polygon that overlaps the Thar
    'INDIA',                # the country itself
    'INDOCHINA PENINSULA',  # outside India
    'PLATEAU OF TIBET',     # outside India
}
MIN_ZONE_AREA = 0.05        # deg2: drops slivers where a zone only clips a corner
# For the subcontinent extent the window also reaches Central Asia, Myanmar and the
# Malay peninsula; these are the zones that belong to South Asia, kept by name so a
# zone is never included because its bounding box happened to overlap.
PHYSIO_SUBCONTINENT = {
    'Chota Nägpur Plateau', 'Coromandel Coast', 'DECCAN PLATEAU', 'GANGES PLAIN',
    'Ganges Delta', 'Indus Delta', 'Kathiawar Pen.', 'Malabar Coast', 'Rigestan',
    'Sundarbans', 'THAR DESERT', 'Vale of Kashmir',
}


SUBCONTINENT_MODE = False


def build_physiography(src, land):
    geo = load(os.path.join(src, 'ne_10m_geography_regions_polys.geojson'))
    feats = []
    for f in geo['features']:
        p = f['properties']
        name = (p.get('NAME') or '').strip()
        kind = PHYSIO_KINDS.get(p.get('FEATURECLA'))
        if not name or not kind or name in PHYSIO_SKIP or not f.get('geometry'):
            continue
        if SUBCONTINENT_MODE and name not in PHYSIO_SUBCONTINENT:
            continue
        geom = shape(f['geometry'])
        if not geom.intersects(WINDOW):
            continue
        clipped = keep_geom(geom, land, 0.02)
        if not clipped:
            continue
        if abs(geom.intersection(land).area) < MIN_ZONE_AREA:
            continue
        feats.append({
            'type': 'Feature',
            'properties': {
                'name': name,
                'kind': kind,
                'source': 'Natural Earth 1:10m geography regions',
            },
            'geometry': clipped,
        })
    feats.sort(key=lambda f: f['properties']['name'])
    write('physiography-zones.geojson', feats)


# ------------------------------------------------------- maritime zones
MARINE_KEEP = {
    'Bay of Bengal', 'Arabian Sea', 'Andaman Sea', 'Laccadive Sea',
    'Gulf of Mannar', 'Gulf of Kutch', 'Gulf of Khambhät', 'Palk Strait',
    'INDIAN OCEAN', 'Strait of Malacca',
    # added for the subcontinent extent: the waters on its western flank
    'Gulf of Aden', 'Gulf of Oman', 'Persian Gulf', 'Red Sea',
}


MARINE_LABEL = {'Gulf of Khambhät': 'Gulf of Khambhat'}


def build_maritime(src, land, window=None):
    window = window or WINDOW
    geo = load(os.path.join(src, 'ne_10m_geography_marine_polys.geojson'))
    feats = []
    for f in geo['features']:
        p = f['properties']
        name = (p.get('name') or '').strip()
        if name not in MARINE_KEEP or not f.get('geometry'):
            continue
        geom = shape(f['geometry'])
        if not geom.intersects(window):
            continue
        clipped = keep_geom(geom, window, 0.02)
        if not clipped:
            continue
        feats.append({
            'type': 'Feature',
            'properties': {
                'name': MARINE_LABEL.get(name, name.title() if name.isupper() else name),
                'kind': p.get('featurecla') or 'sea',
                'source': 'Natural Earth 1:10m marine polygons',
            },
            'geometry': clipped,
        })
    feats.sort(key=lambda f: f['properties']['name'])
    write('maritime-zones.geojson', feats)



# --------------------------------------------------------------- railways
def build_railways(src, land):
    """Natural Earth 1:10m railroads, clipped to the atlas outline.

    The source carries no line names, so the layer is a network, not a list of
    trains: `electric` and `mult_track` are the two flags worth keeping, and the
    popup says what they mean rather than inventing a line name."""
    geo = load(os.path.join(src, 'ne_10m_railroads.geojson'))
    feats = []
    for f in geo['features']:
        if not f.get('geometry'):
            continue
        p = f['properties'] or {}
        try:
            geom = shape(f['geometry'])
        except Exception:
            continue
        if not geom.intersects(land):
            continue
        clipped = keep_geom(geom, land, 0.01)
        if not clipped:
            continue
        feats.append({
            'type': 'Feature',
            'properties': {
                'electric': int(p.get('electric') or 0),
                'mult_track': int(p.get('mult_track') or 0),
                'rank': p.get('scalerank') or 8,
                'source': 'Natural Earth 1:10m railroads',
            },
            'geometry': clipped,
        })
    write('railways.geojson', feats)


# --------------------------------------------------------------- airports
def build_airports(src, land):
    """Airports, with the codes that make them findable in the search box."""
    geo = load(os.path.join(src, 'ne_10m_airports.geojson'))
    feats = []
    for f in geo['features']:
        if not f.get('geometry'):
            continue
        p = f['properties'] or {}
        name = (p.get('name') or '').strip()
        if not name:
            continue
        pt = shape(f['geometry'])
        if not clip.contains(pt):
            continue
        lon, lat = f['geometry']['coordinates'][:2]
        feats.append({
            'type': 'Feature',
            'properties': {
                'name': name,
                'iata': (p.get('iata_code') or '').strip(),
                'icao': (p.get('gps_code') or '').strip(),
                'type': p.get('type') or '',
                'source': 'Natural Earth 1:10m airports',
            },
            'geometry': {'type': 'Point', 'coordinates': [round(lon, 4), round(lat, 4)]},
        })
    feats.sort(key=lambda f: f['properties']['name'])
    write('airports.geojson', feats)


# ------------------------------------------------------------ urban areas
def build_urban_areas(src, land):
    """Built-up area polygons, with the area the source publishes for each."""
    geo = load(os.path.join(src, 'ne_10m_urban_areas.geojson'))
    feats = []
    for f in geo['features']:
        if not f.get('geometry'):
            continue
        p = f['properties'] or {}
        try:
            geom = shape(f['geometry'])
        except Exception:
            continue
        if not geom.intersects(land):
            continue
        clipped = keep_geom(geom, land, 0.004)
        if not clipped:
            continue
        feats.append({
            'type': 'Feature',
            'properties': {
                'area_km2': round(float(p.get('area_sqkm') or 0), 1),
                'source': 'Natural Earth 1:10m urban areas',
            },
            'geometry': clipped,
        })
    feats.sort(key=lambda f: -(f['properties']['area_km2'] or 0))
    write('urban-areas.geojson', feats)


# -------------------------------------------------- international borders
def build_borders(land):
    """India's land border with each neighbour, cut from this atlas's own outline."""
    world = load(WORLD)
    by_iso = {}
    for f in world['features']:
        iso = (f['properties'] or {}).get('iso3')
        if iso and f.get('geometry'):
            by_iso[iso] = shape(f['geometry'])
    feats = []
    official = india_neighbours()
    for iso, geom in sorted(by_iso.items()):
        if iso not in official:
            continue
        if not geom.intersects(WINDOW):
            continue
        # the two datasets share no vertices, so the neighbour is buffered before
        # the shared line is cut out of India's boundary
        try:
            shared = land.boundary.intersection(geom.buffer(0.06))
        except Exception:
            continue
        if shared.is_empty:
            continue
        try:
            merged = linemerge(shared)
        except Exception:
            merged = shared
        clipped = keep_geom(merged, WINDOW, 0.01)
        if not clipped:
            continue
        # the mapped length comes from data/meta/borders.json, so the number in
        # the popup matches the one the study panel prints
        km = official[iso]['km']
        feats.append({
            'type': 'Feature',
            'properties': {
                'name': official[iso]['name'] + ' border',
                'iso3': iso,
                'neighbour': official[iso]['name'],
                'km': round(km, 1),
                'source': 'Derived from data/india-states.geojson and Natural Earth 1:50m countries',
            },
            'geometry': clipped,
        })
    feats.sort(key=lambda f: -f['properties']['km'])
    write('international-borders.geojson', feats)


def india_neighbours():
    path = os.path.join(HERE, 'data', 'meta', 'borders.json')
    b = load(path)
    rec = (b.get('countries') or {}).get('IND') or {}
    out = {}
    for n in rec.get('neighbours') or []:
        out[n['iso3']] = {'name': n['name'], 'km': n['km']}
    return out


def world_name(world, iso):
    for f in world['features']:
        if (f['properties'] or {}).get('iso3') == iso:
            return f['properties'].get('name')
    return None


# -------------------------------------------------------------- coastline
def build_coastline(src, land):
    geo = load(os.path.join(src, 'ne_10m_coastline.geojson'))
    band = land.buffer(0.06)
    feats = []
    for f in geo['features']:
        if not f.get('geometry'):
            continue
        geom = shape(f['geometry'])
        if not geom.intersects(band):
            continue
        clipped = keep_geom(geom, band, 0.008)
        if not clipped:
            continue
        feats.append({
            'type': 'Feature',
            'properties': {'source': 'Natural Earth 1:10m coastline'},
            'geometry': clipped,
        })
    write('coastline.geojson', feats)


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument('--src', default='/scratch/work/ne')
    ap.add_argument('--only', default='')
    ap.add_argument('--extent', default='india', choices=['india', 'subcontinent'],
                    help='clip for peaks, physiographic zones and maritime areas')
    args = ap.parse_args()
    os.makedirs(OUT, exist_ok=True)
    land = outline()
    # the subcontinent extent swaps India's outline for a window, so Everest, K2,
    # the Tibetan plateau and the Gulf of Aden are inside the same layer
    wide = SUBCONTINENT if args.extent == 'subcontinent' else land
    global SUBCONTINENT_MODE
    SUBCONTINENT_MODE = args.extent == 'subcontinent'
    want = set(x.strip() for x in args.only.split(',') if x.strip())
    steps = [
        ('cities', lambda: build_cities(args.src, land)),
        ('peaks', lambda: build_peaks(args.src, wide)),
        ('physiography', lambda: build_physiography(args.src, wide)),
        ('maritime', lambda: build_maritime(args.src, land, SUBCONTINENT if args.extent == 'subcontinent' else WINDOW)),
        ('borders', lambda: build_borders(land)),
        ('coastline', lambda: build_coastline(args.src, land)),
        ('railways', lambda: build_railways(args.src, land)),
        ('airports', lambda: build_airports(args.src, land)),
        ('urban', lambda: build_urban_areas(args.src, land)),
    ]
    for name, fn in steps:
        if want and name not in want:
            continue
        log('building %s…' % name)
        fn()


if __name__ == '__main__':
    main()

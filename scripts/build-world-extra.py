#!/usr/bin/env python3
"""Build the Phase 5 World-atlas layers.

    python3 scripts/build-world-extra.py

Writes, into data/world/:

    seas.geojson        seas, gulfs, bays and channels (Natural Earth 1:50m)
    straits.json        straits and chokepoints (points)
    deserts.geojson     major deserts (Natural Earth 1:50m)
    islands.geojson     island groups (Natural Earth 1:50m)
    plates.geojson      tectonic plate boundaries (Bird 2003, PB2002)
    volcanoes.json      volcanoes that recur in exam questions (points)
    currents.json       schematic ocean-current paths
    indicators.json     population, GDP per capita and life expectancy by iso3
    extra-meta.json     provenance for every layer above

Sources and licences
--------------------
Natural Earth 1:50m physical vectors — public domain (CC0).
    https://www.naturalearthdata.com/
    Files fetched from https://raw.githubusercontent.com/nvkelso/natural-earth-vector/
Plate boundaries: Peter Bird, "An updated digital model of plate boundaries",
    G3 4(3) 1027 (2003), PB2002, redistributed by Hugo Ahlenius / Nordpil under the
    Open Data Commons Attribution Licence (ODC-By 1.0).
    https://github.com/fraxen/tectonicplates
Coordinates for straits and volcanoes: Wikidata (CC0), with a Wikipedia fallback.
Indicators: World Bank Open Data, World Development Indicators, 2023 — CC BY 4.0.
    https://data.worldbank.org/

Ocean currents are drawn as schematic paths, not measured vectors: an atlas arrow
shows direction, not velocity. The layer says so in its own popup.
"""
import json
import os
import re
import sys

from shapely.geometry import shape, mapping, box
from shapely.ops import unary_union

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(HERE, 'data', 'world')
CACHE = os.path.join(HERE, 'data', '.cache')

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from wd import get, sparql, val, wiki_coords, wiki_field, wiki_tables  # noqa: E402

NE = ('https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/')
PLATES = ('https://raw.githubusercontent.com/fraxen/tectonicplates/master/'
          'GeoJSON/PB2002_boundaries.json')
WB = ('https://api.worldbank.org/v2/country/all/indicator/%s'
      '?format=json&date=2023&per_page=400')


def slug(text):
    return re.sub(r'[^a-z0-9]+', '-', text.lower()).strip('-')


def log(msg):
    print(msg, file=sys.stderr)


def load_ne(name):
    path = os.path.join(CACHE, name)
    if not os.path.exists(path):
        os.makedirs(CACHE, exist_ok=True)
        with open(path, 'w', encoding='utf-8') as fh:
            fh.write(get(NE + name, pause=0.2))
    with open(path, encoding='utf-8') as fh:
        return json.load(fh)


def round_coords(o, nd=3):
    if isinstance(o[0], (int, float)):
        return [round(o[0], nd), round(o[1], nd)]
    return [round_coords(x, nd) for x in o]


def write_json(name, obj):
    path = os.path.join(OUT, name)
    with open(path, 'w', encoding='utf-8') as fh:
        json.dump(obj, fh, separators=(',', ':'), ensure_ascii=False)
    kb = os.path.getsize(path) / 1024
    log('  wrote %-20s %6.0f KB' % (name, kb))
    return kb


def label_point(geom):
    """A stable label anchor: the centroid of the biggest polygon part."""
    parts = [geom] if geom.geom_type == 'Polygon' else list(geom.geoms)
    best = max(parts, key=lambda p: p.area)
    c = best.representative_point()
    return [round(c.x, 3), round(c.y, 3)]


# ------------------------------------------------------------------- the seas
SEAS = [
    'Bay of Bengal', 'Arabian Sea', 'Laccadive Sea', 'Andaman Sea', 'Red Sea',
    'Persian Gulf', 'Gulf of Oman', 'Gulf of Aden', 'Gulf of Kutch', 'Gulf of Mannar',
    'Gulf of Khambhat', 'Mediterranean Sea', 'Black Sea', 'Caspian Sea', 'Aegean Sea',
    'Adriatic Sea', 'Ionian Sea', 'Tyrrhenian Sea', 'Balearic Sea', 'Baltic Sea',
    'North Sea', 'Norwegian Sea', 'Barents Sea', 'Kara Sea', 'Laptev Sea',
    'White Sea', 'Caribbean Sea', 'Gulf of Mexico', 'Sargasso Sea', 'South China Sea',
    'East China Sea', 'Yellow Sea', 'Sea of Japan', 'Philippine Sea', 'Sulu Sea',
    'Celebes Sea', 'Banda Sea', 'Java Sea', 'Timor Sea', 'Arafura Sea', 'Coral Sea',
    'Tasman Sea', 'Bering Sea', 'Sea of Okhotsk', 'Beaufort Sea', 'Chukchi Sea',
    'Ross Sea', 'Weddell Sea', 'Scotia Sea', 'Gulf of Guinea', 'Gulf of Thailand',
    'Bay of Biscay', 'English Channel', 'Great Australian Bight', 'Hudson Bay',
    'Gulf of Alaska', 'Gulf of California', 'Gulf of Saint Lawrence', 'Bo Hai',
    'Gulf of Tonkin', 'Gulf of Carpentaria', 'Mozambique Channel',
    'Drake Passage', 'Bay of Fundy',
]

# Natural Earth spells a few differently; map our label -> its name.
SEA_ALIAS = {
    'Gulf of California': 'Golfo de California',
    'Gulf of Kutch': 'Gulf of Kutch',
}


def build_seas():
    raw = load_ne('ne_50m_geography_marine_polys.geojson')
    by_name = {}
    for f in raw['features']:
        p = f['properties']
        by_name.setdefault(p.get('name'), []).append(f)
    feats, missing = [], []
    for name in SEAS:
        src = by_name.get(SEA_ALIAS.get(name, name))
        if not src:
            missing.append(name)
            continue
        # several features can share a name (the Great Barrier Reef does); keep all
        for f in src:
            geom = shape(f['geometry'])
            if geom.is_empty:
                continue
            feats.append({
                'type': 'Feature',
                'properties': {
                    'id': slug(name),
                    'name': name,
                    'kind': f['properties'].get('featurecla') or 'sea',
                    'label': label_point(geom),
                },
                'geometry': {'type': geom.geom_type,
                             'coordinates': round_coords(mapping(geom)['coordinates'])},
            })
    if missing:
        log('  seas not in Natural Earth 1:50m: %s' % ', '.join(missing))
    return {'type': 'FeatureCollection', 'features': feats}, missing


# ---------------------------------------------------------------- the straits
# (map label, [candidate article / Wikidata labels], note)
STRAITS = [
    ('Strait of Hormuz', ['Strait of Hormuz'], 'Persian Gulf to the Gulf of Oman; about a fifth of world oil'),
    ('Strait of Malacca', ['Strait of Malacca'], 'Andaman Sea to the South China Sea; the busiest chokepoint in Asia'),
    ('Strait of Singapore', ['Strait of Singapore'], 'Southern end of the Malacca route'),
    ('Bab-el-Mandeb', ['Bab-el-Mandeb'], 'Red Sea to the Gulf of Aden'),
    ('Suez Canal', ['Suez Canal'], 'Mediterranean to the Red Sea; opened 1869'),
    ('Bosphorus', ['Bosphorus', 'Bosporus'], 'Black Sea to the Sea of Marmara'),
    ('Dardanelles', ['Dardanelles'], 'Sea of Marmara to the Aegean'),
    ('Strait of Gibraltar', ['Strait of Gibraltar'], 'Atlantic to the Mediterranean'),
    ('Strait of Dover', ['Strait of Dover'], 'North Sea to the English Channel'),
    ('Palk Strait', ['Palk Strait'], 'India and Sri Lanka'),
    ('Taiwan Strait', ['Taiwan Strait'], 'East China Sea to the South China Sea'),
    ('Korea Strait', ['Korea Strait'], 'Yellow Sea to the Sea of Japan'),
    ('Tsushima Strait', ['Tsushima Strait'], 'Western channel of the Korea Strait'),
    ('Bering Strait', ['Bering Strait'], 'Pacific to the Arctic; Asia and North America'),
    ('Cook Strait', ['Cook Strait'], 'Between the North and South Islands of New Zealand'),
    ('Bass Strait', ['Bass Strait'], 'Mainland Australia and Tasmania'),
    ('Torres Strait', ['Torres Strait'], 'Australia and New Guinea'),
    ('Lombok Strait', ['Lombok Strait'], 'Java Sea to the Indian Ocean; deep-water route'),
    ('Sunda Strait', ['Sunda Strait'], 'Java Sea to the Indian Ocean, between Java and Sumatra'),
    ('Makassar Strait', ['Makassar Strait'], 'Celebes Sea to the Java Sea'),
    ('Yucatan Channel', ['Yucatán Channel'], 'Caribbean to the Gulf of Mexico'),
    ('Panama Canal', ['Panama Canal'], 'Atlantic to the Pacific; opened 1914'),
    ('Strait of Otranto', ['Strait of Otranto'], 'Adriatic to the Ionian Sea'),
    ('Kerch Strait', ['Kerch Strait'], 'Sea of Azov to the Black Sea'),
    ('Strait of Magellan', ['Strait of Magellan'], 'Atlantic to the Pacific around South America'),
    ('Cape of Good Hope', ['Cape of Good Hope'], 'Not a strait: the cape that turns the Atlantic route'),
    ('Cape Horn', ['Cape Horn'], 'Not a strait: the southern headland of the Drake Passage'),
]


def build_straits():
    """Wikipedia article coordinates first: a strait's article title is unambiguous
    in a way that a bare Wikidata label is not (several places share the name
    "Bass Strait"). Wikidata fills any gap."""
    wiki = wiki_coords({s[0]: s[1] for s in STRAITS})
    labels = ' '.join('"%s"@en' % s[1][0] for s in STRAITS if s[0] not in wiki)
    pos = {}
    if labels:
        rows = sparql("""
SELECT ?item ?name ?coord WHERE {
  VALUES ?name { %s }
  ?item rdfs:label ?name ; wdt:P625 ?coord .
}""" % labels)
        for r in rows:
            pos[val(r, 'name')] = (coord_of(val(r, 'coord')), qid(val(r, 'item')))
    out, still = [], []
    for short, cands, note in STRAITS:
        entry = None
        if short in wiki:
            lon, lat, _title = wiki[short]
            entry = {'id': slug(short), 'name': short, 'note': note,
                     'lon': round(lon, 3), 'lat': round(lat, 3), 'src': 'wikipedia'}
        elif cands[0] in pos:
            (lon, lat), q = pos[cands[0]]
            entry = {'id': slug(short), 'name': short, 'note': note,
                     'lon': round(lon, 3), 'lat': round(lat, 3), 'wd': q}
        if not entry:
            still.append(short)
            continue
        out.append(entry)
    if still:
        log('  straits not resolved: %s' % ', '.join(still))
    out.sort(key=lambda e: e['name'])
    return out


def coord_of(wkt):
    m = re.match(r'Point\(([-\d.]+) ([-\d.]+)\)', wkt)
    if not m:
        raise ValueError('not a point: ' + wkt)
    return float(m.group(1)), float(m.group(2))


def qid(uri):
    return uri.rsplit('/', 1)[-1]


# --------------------------------------------------------------- the deserts
def build_deserts():
    raw = load_ne('ne_50m_geography_regions_polys.geojson')
    skip = {'PUNJAB'}
    feats = []
    for f in raw['features']:
        p = f['properties']
        if p.get('FEATURECLA') != 'Desert':
            continue
        name = (p.get('NAME') or '').strip()
        if not name or name in skip:
            continue
        geom = shape(f['geometry'])
        if geom.is_empty:
            continue
        feats.append({
            'type': 'Feature',
            'properties': {
                'id': slug(name),
                'name': name.title().replace(' Of ', ' of '),
                'label': label_point(geom),
            },
            'geometry': {'type': geom.geom_type,
                         'coordinates': round_coords(mapping(geom)['coordinates'])},
        })
    feats.sort(key=lambda f: f['properties']['name'])
    return {'type': 'FeatureCollection', 'features': feats}


# --------------------------------------------------------------- the islands
ISLANDS = [
    'ANDAMAN ISLANDS', 'NICOBAR ISLANDS',
    'HAWAIIAN ISLANDS', 'FIJI', 'MARSHALL ISLANDS', 'KIRIBATI', 'LINE ISLANDS',
    'CAROLINE ISLANDS', 'ALEUTIAN ISLANDS', 'KURIL ISLANDS', 'JAPAN',
    'MALAY ARCHIPELAGO', 'GREATER SUNDA ISLANDS', 'LESSER SUNDA ISLANDS',
    'PHILIPPINES', 'SULU ARCHIPELAGO', 'MOLUCCAS', 'BRITISH ISLES', 'AÇORES',
    'ISLAS CANARIAS', 'ILHAS DE CABO VERDE', 'MASCARENE ISLANDS', 'SEYCHELLES',
    'ARCHIPEL DES COMORES', 'BAHAMA ISLANDS', 'GREATER ANTILLES', 'LESSER ANTILLES',
    'ARCTIC ARCHIPELAGO', 'FRANZ JOSEF LAND', 'NEW ZEALAND', 'TONGA ISLANDS',
    'SOLOMON ISANDS', 'BISMARCK ARCHIPELAGO', 'FALKLAND IS.',
    'SVALBARD', 'NOVAYA ZEMLYA', 'POLYNESIA', 'MICRONESIA', 'MELANESIA',
    'RYÜKYÜ ISLANDS', 'SOUTH SHETLAND ISLANDS', 'SPRATLY ISLANDS', 'TAIWAN',
]


def build_islands():
    raw = load_ne('ne_50m_geography_regions_polys.geojson')
    feats, missing = [], []
    have = {}
    for f in raw['features']:
        p = f['properties']
        if p.get('FEATURECLA') in ('Island group', 'Island'):
            have.setdefault((p.get('NAME') or '').upper(), f)
    for name in ISLANDS:
        f = have.get(name.upper())
        if not f:
            missing.append(name)
            continue
        geom = shape(f['geometry'])
        if geom.is_empty:
            continue
        feats.append({
            'type': 'Feature',
            'properties': {
                'id': slug(name),
                'name': name.title().replace(' Of ', ' of '),
                'label': label_point(geom),
            },
            'geometry': {'type': geom.geom_type,
                         'coordinates': round_coords(mapping(geom)['coordinates'])},
        })
    if missing:
        log('  island groups not in Natural Earth: %s' % ', '.join(missing))
    feats.sort(key=lambda f: f['properties']['name'])
    return {'type': 'FeatureCollection', 'features': feats}, missing


# ---------------------------------------------------------------- the plates
def build_plates():
    raw = json.loads(get(PLATES, pause=0.2))
    feats = []
    for f in raw['features']:
        p = f['properties']
        geom = shape(f['geometry'])
        if geom.is_empty:
            continue
        simple = geom.simplify(0.08, preserve_topology=False)
        feats.append({
            'type': 'Feature',
            'properties': {
                'name': p.get('Name') or p.get('name') or '',
                'kind': p.get('Type') or p.get('type') or '',
            },
            'geometry': {'type': simple.geom_type,
                         'coordinates': round_coords(mapping(simple)['coordinates'])},
        })
    return {'type': 'FeatureCollection', 'features': feats}


# ------------------------------------------------------------- the volcanoes
# (map label, [candidate titles], country)
VOLCANOES = [
    ('Mount Etna', ['Mount Etna'], 'Italy'),
    ('Mount Vesuvius', ['Mount Vesuvius'], 'Italy'),
    ('Stromboli', ['Stromboli'], 'Italy'),
    ('Santorini', ['Santorini'], 'Greece'),
    ('Mount Fuji', ['Mount Fuji'], 'Japan'),
    ('Mount Aso', ['Mount Aso'], 'Japan'),
    ('Sakurajima', ['Sakurajima'], 'Japan'),
    ('Krakatoa', ['Krakatoa'], 'Indonesia'),
    ('Mount Merapi', ['Mount Merapi'], 'Indonesia'),
    ('Mount Tambora', ['Mount Tambora'], 'Indonesia'),
    ('Toba', ['Lake Toba', 'Toba caldera'], 'Indonesia'),
    ('Anak Krakatoa', ['Anak Krakatoa'], 'Indonesia'),
    ('Mayon', ['Mayon'], 'Philippines'),
    ('Mount Pinatubo', ['Mount Pinatubo'], 'Philippines'),
    ('Taal', ['Taal Volcano'], 'Philippines'),
    ('Mount St. Helens', ['Mount St. Helens'], 'United States'),
    ('Kilauea', ['Kīlauea', 'Kilauea'], 'United States'),
    ('Mauna Loa', ['Mauna Loa'], 'United States'),
    ('Mount Rainier', ['Mount Rainier'], 'United States'),
    ('Popocatepetl', ['Popocatépetl'], 'Mexico'),
    ('Cotopaxi', ['Cotopaxi'], 'Ecuador'),
    ('Chimborazo', ['Chimborazo'], 'Ecuador'),
    ('Mount Erebus', ['Mount Erebus'], 'Antarctica'),
    ('Mount Kilimanjaro', ['Kilimanjaro'], 'Tanzania'),
    ('Mount Kenya', ['Mount Kenya'], 'Kenya'),
    ('Nyiragongo', ['Mount Nyiragongo'], 'DR Congo'),
    ('Mount Cameroon', ['Mount Cameroon'], 'Cameroon'),
    ('Pico de Teide', ['Teide'], 'Spain'),
    ('Hekla', ['Hekla'], 'Iceland'),
    ('Eyjafjallajokull', ['Eyjafjallajökull'], 'Iceland'),
    ('Klyuchevskaya Sopka', ['Klyuchevskaya Sopka'], 'Russia'),
    ('Mount Elbrus', ['Mount Elbrus'], 'Russia'),
    ('Mount Damavand', ['Mount Damavand'], 'Iran'),
    ('Mount Ararat', ['Mount Ararat'], 'Turkey'),
    ('Nevado del Ruiz', ['Nevado del Ruiz'], 'Colombia'),
    ('Llaima', ['Llaima'], 'Chile'),
    ('Mount Ruapehu', ['Mount Ruapehu'], 'New Zealand'),
    ('Mount Yasur', ['Mount Yasur'], 'Vanuatu'),
    ('Ambrym', ['Ambrym'], 'Vanuatu'),
    ('Barren Island', ['Barren Island'], 'India'),
    ('Narcondam', ['Narcondam Island', 'Narcondam'], 'India'),
    ('Tamu Massif', ['Tamu Massif'], 'Pacific Ocean'),
]


def build_volcanoes():
    wiki = wiki_coords({v[0]: v[1] for v in VOLCANOES})
    elevs = wiki_field({k: wiki[k][2] for k in wiki},
                       r'\|\s*elevation[^=\n]*=\s*([\d,]+)')
    missing = [v for v in VOLCANOES if v[0] not in wiki]
    pos = {}
    if missing:
        labels = ' '.join('"%s"@en' % v[1][0] for v in missing)
        rows = sparql("""
SELECT ?item ?name ?coord ?elev WHERE {
  VALUES ?name { %s }
  ?item rdfs:label ?name ; wdt:P625 ?coord .
  OPTIONAL { ?item wdt:P2044 ?elev }
}""" % labels)
        for r in rows:
            nm = val(r, 'name')
            rec = pos.setdefault(nm, {'coord': coord_of(val(r, 'coord')),
                                      'elev': None, 'q': qid(val(r, 'item'))})
            if val(r, 'elev') and not rec['elev']:
                rec['elev'] = float(val(r, 'elev'))
    out, still = [], []
    for short, cands, country in VOLCANOES:
        entry = None
        if short in wiki:
            lon, lat, _title = wiki[short]
            entry = {'id': slug(short), 'name': short, 'country': country,
                     'lon': round(lon, 3), 'lat': round(lat, 3),
                     'elev_m': int(round(elevs[short])) if short in elevs else None,
                     'src': 'wikipedia'}
        elif cands[0] in pos:
            rec = pos[cands[0]]
            lon, lat = rec['coord']
            entry = {'id': slug(short), 'name': short, 'country': country,
                     'lon': round(lon, 3), 'lat': round(lat, 3),
                     'elev_m': int(round(rec['elev'])) if rec['elev'] else None,
                     'wd': rec['q']}
        if not entry:
            still.append(short)
            continue
        out.append(entry)
    if still:
        log('  volcanoes not resolved: %s' % ', '.join(still))
    out.sort(key=lambda e: e['name'])
    return out


# ---------------------------------------------------------------- the currents
# Schematic paths. Atlas arrows show where a current runs, not how fast.
CURRENTS = [
    ('Gulf Stream', 'warm', 'Florida to the North Atlantic Drift',
     [[-80, 25], [-76, 31], [-68, 37], [-55, 41], [-40, 45], [-25, 48]]),
    ('North Atlantic Drift', 'warm', 'Gulf Stream extension towards Europe',
     [[-25, 48], [-12, 53], [2, 58], [12, 64], [18, 70]]),
    ('Labrador Current', 'cold', 'Arctic water south past Newfoundland',
     [[-60, 63], [-57, 56], [-54, 49], [-51, 43]]),
    ('Canary Current', 'cold', 'Southward along the African coast',
     [[-12, 33], [-17, 27], [-21, 20], [-24, 13]]),
    ('North Equatorial Current (Atlantic)', 'warm', 'Westward between 10 and 20 N',
     [[-22, 14], [-40, 12], [-58, 12], [-68, 15]]),
    ('Brazil Current', 'warm', 'Southward along Brazil',
     [[-35, -8], [-40, -19], [-47, -28], [-52, -36]]),
    ('Benguela Current', 'cold', 'Northward along south-west Africa',
     [[14, -34], [10, -27], [5, -19], [0, -12]]),
    ('Agulhas Current', 'warm', 'Southward along the east coast of Africa',
     [[33, -26], [31, -30], [29, -34], [24, -37]]),
    ('Kuroshio', 'warm', 'North-east past Japan',
     [[124, 21], [130, 27], [137, 32], [143, 37], [150, 41]]),
    ('Oyashio', 'cold', 'Southward from the Bering Sea',
     [[165, 55], [158, 48], [152, 43], [147, 39]]),
    ('California Current', 'cold', 'Southward along western North America',
     [[-128, 47], [-126, 39], [-122, 30], [-116, 21]]),
    ('Humboldt (Peru) Current', 'cold', 'Northward along South America',
     [[-75, -40], [-77, -30], [-80, -18], [-84, -8]]),
    ('North Equatorial Current (Pacific)', 'warm', 'Westward between 8 and 20 N',
     [[-140, 13], [-165, 12], [170, 12], [145, 13]]),
    ('South Equatorial Current (Pacific)', 'warm', 'Westward south of the equator',
     [[-150, -6], [-175, -6], [165, -6], [150, -7]]),
    ('East Australian Current', 'warm', 'Southward along eastern Australia',
     [[153, -24], [153, -31], [150, -37], [147, -42]]),
    ('West Australian Current', 'cold', 'Northward along western Australia',
     [[113, -34], [111, -26], [109, -18], [107, -12]]),
    ('Somali Current', 'warm', 'Seasonal northward flow in the Arabian Sea',
     [[49, 0], [52, 6], [56, 11]]),
    ('Alaska Current', 'warm', 'Counter-clockwise in the Gulf of Alaska',
     [[-152, 56], [-142, 56], [-134, 54]]),
    ('Norwegian Current', 'warm', 'North-east into the Arctic',
     [[4, 62], [10, 67], [18, 71]]),
    ('Antarctic Circumpolar Current', 'cold', 'The ring that isolates Antarctica',
     [[0, -55], [60, -54], [120, -55], [180, -56], [-120, -55], [-60, -54], [0, -55]]),
]


def build_currents():
    out = []
    for name, kind, note, pts in CURRENTS:
        out.append({
            'name': name,
            'kind': kind,
            'note': note,
            'path': [[round(x, 1), round(y, 1)] for x, y in pts],
        })
    return out


# ------------------------------------------------------------- the indicators
INDICATORS = {
    'pop': 'SP.POP.TOTL',
    'gdp_pc': 'NY.GDP.PCAP.CD',
    'life': 'SP.DYN.LE00.IN',
}


def build_indicators():
    data = {}
    for key, code in INDICATORS.items():
        rows = json.loads(get(WB % code, pause=0.5))
        if len(rows) < 2 or not rows[1]:
            log('  indicator %s came back empty' % key)
            continue
        for r in rows[1]:
            iso3 = (r.get('countryiso3code') or '').strip()
            v = r.get('value')
            if not iso3 or len(iso3) != 3 or v is None:
                continue
            data.setdefault(iso3, {})[key] = round(v, 2)
    return data


def build_hdi():
    """HDI from the UNDP table as mirrored on Wikipedia. Kept separate and
    optional: if the page shape changes, the world panel simply loses HDI."""
    try:
        tables = wiki_tables('List_of_countries_by_Human_Development_Index')
    except Exception as e:  # noqa: BLE001
        log('  HDI table unavailable: %s' % e)
        return {}
    table = None
    for t in tables:
        flat = [' '.join(c) if isinstance(c, tuple) else str(c) for c in t.columns]
        if len(t) > 100 and any('HDI' in c for c in flat):
            table, cols = t, flat
            break
    if table is None:
        log('  HDI table not found')
        return {}
    name_col = next((c for c in cols if 'Country' in c), cols[0])
    val_col = next(c for c in cols if 'HDI' in c)
    ni, vi = cols.index(name_col), cols.index(val_col)
    out = {}
    for row in table.itertuples(index=False):
        name = re.sub(r'\[.*?\]', '', str(row[ni])).strip()
        raw = re.sub(r'\[.*?\]', '', str(row[vi])).strip()
        try:
            v = float(raw)
        except ValueError:
            continue
        if 0.2 < v < 1.0:
            out[name] = round(v, 3)
    return out


def hdi_by_iso3(hdi):
    """Fold the HDI names onto the iso3 codes the country geometry carries."""
    with open(os.path.join(OUT, 'countries.geojson'), encoding='utf-8') as fh:
        geo = json.load(fh)
    names = {f['properties']['iso3']: f['properties']['name'] for f in geo['features']}
    alias = {
        'United States': 'USA', 'United Kingdom': 'GBR', 'Russia': 'RUS',
        'South Korea': 'KOR', 'North Korea': 'PRK', 'Iran': 'IRN',
        'Vietnam': 'VNM', 'Laos': 'LAO', 'Syria': 'SYR', 'Bolivia': 'BOL',
        'Venezuela': 'VEN', 'Tanzania': 'TZA', 'Moldova': 'MDA',
        'Czechia': 'CZE', 'Turkey': 'TUR', 'Türkiye': 'TUR',
        'Ivory Coast': 'CIV', "Côte d'Ivoire": 'CIV', 'DR Congo': 'COD',
        'Republic of the Congo': 'COG', 'Congo': 'COG', 'Egypt': 'EGY',
        'Gambia': 'GMB', 'Bahamas': 'BHS', 'Cape Verde': 'CPV',
        'Cabo Verde': 'CPV', 'Swaziland': 'SWZ', 'Eswatini': 'SWZ',
        'East Timor': 'TLS', 'Timor-Leste': 'TLS', 'Brunei': 'BRN',
        'Myanmar': 'MMR', 'Burma': 'MMR', 'Kyrgyzstan': 'KGZ',
        'Slovakia': 'SVK', 'Macedonia': 'MKD', 'North Macedonia': 'MKD',
        'Bosnia and Herzegovina': 'BIH', 'Dominican Republic': 'DOM',
        'Central African Republic': 'CAF', 'South Sudan': 'SSD',
        'Sudan': 'SDN', 'Palestine': 'PSE', 'Sao Tome and Principe': 'STP',
        'São Tomé and Príncipe': 'STP', 'Mauritius': 'MUS',
        'Czech Republic': 'CZE', 'The Bahamas': 'BHS',
        'Saint Vincent and the Grenadines': 'VCT', 'Marshall Islands': 'MHL',
        'State of Palestine': 'PSE', 'Equatorial Guinea': 'GNQ',
        'Federated States of Micronesia': 'FSM', 'Solomon Islands': 'SLB',
        'The Gambia': 'GMB', 'Democratic Republic of the Congo': 'COD',
    }
    by_name = {v: k for k, v in names.items()}
    out, unmatched = {}, []
    for name, v in hdi.items():
        if name in alias:
            out[alias[name]] = v
            continue
        if name in by_name:
            out[by_name[name]] = v
            continue
        import difflib
        near = difflib.get_close_matches(name, list(by_name), n=1, cutoff=0.88)
        if near:
            out[by_name[near[0]]] = v
        else:
            unmatched.append(name)
    if unmatched:
        log('  HDI names with no country match (%d): %s'
            % (len(unmatched), ', '.join(unmatched[:12])))
    return out


def main():
    os.makedirs(OUT, exist_ok=True)
    log('Seas')
    seas, sea_missing = build_seas()
    log('Straits')
    straits = build_straits()
    log('Deserts')
    deserts = build_deserts()
    log('Islands')
    islands, isl_missing = build_islands()
    log('Plates')
    plates = build_plates()
    log('Volcanoes')
    volcanoes = build_volcanoes()
    log('Currents')
    currents = build_currents()
    log('Indicators')
    indicators = build_indicators()
    hdi = hdi_by_iso3(build_hdi())

    sizes = {}
    sizes['seas.geojson'] = write_json('seas.geojson', seas)
    sizes['deserts.geojson'] = write_json('deserts.geojson', deserts)
    sizes['islands.geojson'] = write_json('islands.geojson', islands)
    sizes['plates.geojson'] = write_json('plates.geojson', plates)
    sizes['straits.json'] = write_json('straits.json', straits)
    sizes['volcanoes.json'] = write_json('volcanoes.json', volcanoes)
    sizes['currents.json'] = write_json('currents.json', currents)
    sizes['indicators.json'] = write_json('indicators.json', indicators)

    meta = {
        'built': '2026-12-15',
        'layers': {
            'seas': {
                'label': 'Seas, gulfs & bays',
                'count': len(seas['features']),
                'source': 'Natural Earth 1:50m geography marine polygons',
                'source_url': 'https://www.naturalearthdata.com/',
                'licence': 'Public domain (CC0)',
                'note': 'Named marine areas only; the oceans themselves are not drawn.',
            },
            'straits': {
                'label': 'Straits & chokepoints',
                'count': len(straits),
                'source': 'Wikidata (CC0), with a Wikipedia fallback',
                'source_url': 'https://www.wikidata.org/',
                'as_of': 'December 2026',
                'licence': 'CC0 / CC BY-SA (coordinates)',
                'note': 'A curated set: the chokepoints that appear in questions on '
                        'world geography and Indian Ocean security.',
            },
            'deserts': {
                'label': 'Deserts',
                'count': len(deserts['features']),
                'source': 'Natural Earth 1:50m geography regions',
                'source_url': 'https://www.naturalearthdata.com/',
                'licence': 'Public domain (CC0)',
                'note': 'Every polygon Natural Earth classifies as a desert.',
            },
            'islands': {
                'label': 'Island groups',
                'count': len(islands['features']),
                'source': 'Natural Earth 1:50m geography regions',
                'source_url': 'https://www.naturalearthdata.com/',
                'licence': 'Public domain (CC0)',
                'note': 'The island groups that carry a name in the source, not every island.',
            },
            'plates': {
                'label': 'Plate boundaries',
                'count': len(plates['features']),
                'source': 'PB2002 — Bird, P. (2003), An updated digital model of plate '
                          'boundaries, G3 4(3) 1027',
                'source_url': 'https://github.com/fraxen/tectonicplates',
                'licence': 'ODC-By 1.0 (attribution: Peter Bird, Hugo Ahlenius / Nordpil)',
                'note': 'Simplified for world-scale drawing. Convergence and divergence '
                        'directions are in the source, not in this file.',
            },
            'volcanoes': {
                'label': 'Volcanoes',
                'count': len(volcanoes),
                'source': 'Wikidata (CC0), with a Wikipedia fallback',
                'source_url': 'https://www.wikidata.org/',
                'as_of': 'December 2026',
                'licence': 'CC0 / CC BY-SA (coordinates)',
                'note': 'The volcanoes named in exam questions, including India\'s two — '
                        'Barren Island and Narcondam.',
            },
            'currents': {
                'label': 'Ocean currents',
                'count': len(currents),
                'source': 'Schematic paths drawn for this atlas; direction follows the '
                          'standard atlas treatment of the major gyres',
                'source_url': 'https://www.naturalearthdata.com/',
                'licence': 'This atlas',
                'note': 'Schematic, not measured. An arrow shows where a current runs, '
                        'not its speed, width or seasonal variation.',
            },
            'indicators': {
                'label': 'World indicators',
                'count': len(indicators),
                'source': 'World Bank Open Data, World Development Indicators',
                'source_url': 'https://data.worldbank.org/',
                'as_of': '2023',
                'licence': 'CC BY 4.0',
                'note': 'Population, GDP per capita (current US$) and life expectancy at '
                        'birth. A country with no value is left blank, not filled.',
            },
            'hdi': {
                'label': 'Human Development Index',
                'count': len(hdi),
                'source': 'UNDP Human Development Report, HDI table',
                'source_url': 'https://hdr.undp.org/',
                'as_of': 'HDI for 2025, latest UNDP Human Development Report',
                'licence': 'UNDP data, quoted with attribution',
                'note': 'Secondary mirror of the UNDP table; if it is unavailable the '
                        'world panel drops HDI rather than guess.',
            },
        },
        'sizes_kb': {k: round(v) for k, v in sizes.items()},
    }
    if hdi:
        with open(os.path.join(OUT, 'hdi.json'), 'w', encoding='utf-8') as fh:
            json.dump(hdi, fh, indent=0, ensure_ascii=False, sort_keys=True)
        log('  wrote %-20s %6.0f KB' % ('hdi.json',
                                       os.path.getsize(os.path.join(OUT, 'hdi.json')) / 1024))
    write_json('extra-meta.json', meta)
    log('seas missing %d, islands missing %d' % (len(sea_missing), len(isl_missing)))


if __name__ == '__main__':
    main()

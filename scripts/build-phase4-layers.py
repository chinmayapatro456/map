#!/usr/bin/env python3
"""Build the Phase 4 thematic layers: UNESCO sites, passes, dams, reserves, ports.

    python3 scripts/build-phase4-layers.py

Writes, into data/themes/:

    unesco.geojson     UNESCO World Heritage properties in India (points)
    passes.geojson     mountain passes that recur in exam questions (points)
    dams.geojson       major dams (points)
    reserves.geojson   tiger reserves and biosphere reserves (points)
    ports.geojson      major ports and the largest non-major ones (points)

and data/meta/layers-phase4.json, the provenance block the layer notes read.

Sources
-------
The list of inscribed properties, their year of inscription and their category
come from the UNESCO World Heritage Centre's own State Party page for India
(https://whc.unesco.org/en/statesparties/in, read December 2026: 45 properties —
37 cultural, 7 natural, 1 mixed). Coordinates, elevations, heights and dates come
from Wikidata (CC0), which in turn cites Survey of India sheets, state PWD and
CWC records; each feature carries its Wikidata Q-id in `wd` so any number can be
traced back.

The passes, dams and ports are curated lists, not complete inventories: they are
the features that actually appear in UPSC and State PSC questions. A curated
point that can be checked beats a thousand that cannot.

Nothing here is authoritative for survey or legal use. Re-running the script is
the whole update; it needs shapely and network access to query.wikidata.org.
"""
import json
import os
import re
import sys
import time
import urllib.parse
import urllib.request

from shapely.geometry import shape, Point
from shapely.ops import unary_union
from shapely.prepared import prep

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(HERE, 'data', 'themes')
STATES = os.path.join(HERE, 'data', 'india-states.geojson')
META = os.path.join(HERE, 'data', 'meta', 'layers-phase4.json')

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from wd import sparql, val  # noqa: E402


def log(msg):
    print(msg, file=sys.stderr)


# ------------------------------------------------------- Wikipedia fallbacks
# Wikidata's exact labels are inconsistent for a few dozen features, and NTCA
# publishes its reserve list as a web table rather than a dataset. Both gaps are
# filled from Wikipedia's API: `prop=coordinates` for the point, `prop=revisions`
# for the infobox field. Every such feature is marked `src: "wikipedia"` in the
# GeoJSON so a reader can see which half came from where.
WIKI = 'https://en.wikipedia.org/w/api.php'
UA = 'bharat-map-atlas/1.0 (build script)'


CACHE = os.path.join(HERE, 'data', '.cache')


def _get(url, tries=5):
    """GET with an on-disk cache, so a re-run does not refetch and Wikipedia's
    API is not hammered (it answers 429 rather than apologising)."""
    key = re.sub(r'[^A-Za-z0-9]+', '_', url)[-160:]
    os.makedirs(CACHE, exist_ok=True)
    path = os.path.join(CACHE, key)
    if os.path.exists(path):
        with open(path, encoding='utf-8') as fh:
            return fh.read()
    req = urllib.request.Request(url, headers={'User-Agent': UA})
    for i in range(tries):
        try:
            with urllib.request.urlopen(req, timeout=60) as r:
                body = r.read().decode('utf-8')
            with open(path, 'w', encoding='utf-8') as fh:
                fh.write(body)
            time.sleep(1.2)
            return body
        except urllib.error.HTTPError as e:
            if e.code not in (429, 500, 503) or i == tries - 1:
                raise
            time.sleep(8 * (i + 1))
    raise SystemExit('gave up on ' + url)


def wiki_coords(titles):
    """titles: {key: [candidate article titles]}. Returns {key: (lon, lat, title)}."""
    out, pending = {}, {}
    for key, cands in titles.items():
        pending[key] = list(cands)
    while pending:
        batch = list(pending)[:40]
        query = '|'.join(pending[k][0] for k in batch)
        data = json.loads(_get(WIKI + '?action=query&format=json&redirects=1'
                               '&prop=coordinates&colimit=max&titles=' +
                               urllib.parse.quote(query)))
        pages = (data.get('query') or {}).get('pages', {})
        norm = {}
        for n in (data.get('query') or {}).get('normalized', []):
            norm[n['from']] = n['to']
        redir = {}
        for n in (data.get('query') or {}).get('redirects', []):
            redir[n['from']] = n['to']
        by_title = {}
        for pg in pages.values():
            if 'coordinates' in pg:
                c = pg['coordinates'][0]
                by_title[pg['title']] = (float(c['lon']), float(c['lat']), pg['title'])
        for key in batch:
            want = pending[key][0]
            for hop in (want, norm.get(want), redir.get(norm.get(want, want))):
                if hop and hop in by_title:
                    out[key] = by_title[hop]
                    break
            if key in out:
                pending.pop(key)
                continue
            pending[key].pop(0)
            if not pending[key]:
                pending.pop(key)
    return out


def wiki_field(titles, pattern):
    """titles: {key: article title}. Returns {key: float} for the first infobox
    match of `pattern` (a regex with one numeric group)."""
    out = {}
    keys = list(titles)
    for i in range(0, len(keys), 20):
        batch = keys[i:i + 20]
        query = '|'.join(titles[k] for k in batch)
        data = json.loads(_get(WIKI + '?action=query&format=json&redirects=1'
                               '&prop=revisions&rvslots=main&rvprop=content&titles=' +
                               urllib.parse.quote(query)))
        for pg in ((data.get('query') or {}).get('pages') or {}).values():
            txt = (((pg.get('revisions') or [{}])[0].get('slots') or {})
                   .get('main', {}).get('*', ''))
            m = re.search(pattern, txt, re.I)
            if not m:
                continue
            for key in batch:
                if titles[key].replace('_', ' ') == pg.get('title'):
                    try:
                        out[key] = float(m.group(1).replace(',', ''))
                    except ValueError:
                        pass
    return out


def wiki_tables(page):
    import io
    import pandas as pd
    html = _get('https://en.wikipedia.org/wiki/' + page)
    return pd.read_html(io.StringIO(html))


def dms(text):
    """'11°39′42″N 76°37′38″E / 11.66167°N 76.62722°E' -> (76.62722, 11.66167)."""
    dec = re.search(r'([\d.]+)°N ([\d.]+)°E', text)
    if dec:
        return float(dec.group(2)), float(dec.group(1))
    m = re.search(r"(\d+)°(\d+)′(\d+(?:\.\d+)?)″([NS])\s*(\d+)°(\d+)′(\d+(?:\.\d+)?)″([EW])", text)
    if not m:
        return None
    lat = int(m.group(1)) + int(m.group(2)) / 60 + float(m.group(3)) / 3600
    lon = int(m.group(5)) + int(m.group(6)) / 60 + float(m.group(7)) / 3600
    if m.group(4) == 'S':
        lat = -lat
    if m.group(8) == 'W':
        lon = -lon
    return lon, lat


# ----------------------------------------------------------------- states
class States:
    def __init__(self):
        with open(STATES, encoding='utf-8') as fh:
            geo = json.load(fh)
        self.parts = []
        for f in geo['features']:
            p = f['properties']
            g = shape(f['geometry'])
            self.parts.append((p['st_code'], p['st_nm'], g, prep(g)))
        self.land = unary_union([p[2] for p in self.parts])

    def at(self, lon, lat):
        """Return (st_code, state name) for a point, or the nearest state within
        ~55 km — coastal ports and border passes sit just outside the outline."""
        pt = Point(lon, lat)
        for code, name, _g, pg in self.parts:
            if pg.contains(pt):
                return code, name
        best = min(self.parts, key=lambda p: p[2].distance(pt))
        if best[2].distance(pt) < 0.5:
            return best[0], best[1]
        return None, None


STATES_ = None


def locate(lon, lat):
    return STATES_.at(lon, lat)


def coord_of(wkt):
    m = re.match(r'Point\(([-\d.]+) ([-\d.]+)\)', wkt)
    if not m:
        raise ValueError('not a point: ' + wkt)
    return float(m.group(1)), float(m.group(2))


def feat(lon, lat, props):
    return {
        'type': 'Feature',
        'properties': props,
        'geometry': {'type': 'Point', 'coordinates': [round(lon, 5), round(lat, 5)]},
    }


def qid(uri):
    return uri.rsplit('/', 1)[-1]


def year(datestr):
    return int(datestr[:4]) if datestr else None


# ------------------------------------------------------- 1. UNESCO properties
# (official UNESCO name, short map label, category, year(s) inscribed,
#  Wikidata Q-id, number of component sites)
UNESCO = [
    ('Agra Fort', 'Agra Fort', 'Cultural', 1983, 'Q171857', 1),
    ('Ajanta Caves', 'Ajanta Caves', 'Cultural', 1983, 'Q184427', 1),
    ('Ancient Buddhist Site of Sarnath', 'Sarnath', 'Cultural', 2026, 'Q324394', 1),
    ('Archaeological Site of Nalanda Mahavihara', 'Nalanda Mahavihara', 'Cultural', 2016, 'Q216243', 1),
    ('Buddhist Monuments at Sanchi', 'Sanchi', 'Cultural', 1989, 'Q181123', 1),
    ('Champaner-Pavagadh Archaeological Park', 'Champaner-Pavagadh', 'Cultural', 2004, 'Q844427', 1),
    ('Chhatrapati Shivaji Terminus', 'Chhatrapati Shivaji Terminus', 'Cultural', 2004, 'Q235884', 1),
    ('Churches and Convents of Goa', 'Churches & Convents of Goa', 'Cultural', 1986, 'Q15726428', 1),
    ('Dholavira: a Harappan City', 'Dholavira', 'Cultural', 2021, 'Q9468', 1),
    ('Elephanta Caves', 'Elephanta Caves', 'Cultural', 1987, 'Q649384', 1),
    ('Ellora Caves', 'Ellora Caves', 'Cultural', 1983, 'Q189616', 1),
    ('Fatehpur Sikri', 'Fatehpur Sikri', 'Cultural', 1986, 'Q179046', 1),
    ('Great Living Chola Temples', 'Great Living Chola Temples', 'Cultural', 1987, 'Q695229', 3),
    ('Group of Monuments at Hampi', 'Hampi', 'Cultural', 1986, 'Q26732', 1),
    ('Group of Monuments at Mahabalipuram', 'Mahabalipuram', 'Cultural', 1984, 'Q3522747', 1),
    ('Group of Monuments at Pattadakal', 'Pattadakal', 'Cultural', 1987, 'Q817250', 1),
    ('Hill Forts of Rajasthan', 'Hill Forts of Rajasthan', 'Cultural', 2013, 'Q10428494', 6),
    ('Historic City of Ahmadabad', 'Ahmadabad', 'Cultural', 2017, 'Q5472448', 1),
    ("Humayun's Tomb, Delhi", "Humayun's Tomb", 'Cultural', 1993, 'Q189648', 1),
    ('Jaipur City, Rajasthan', 'Jaipur', 'Cultural', 2019, 'Q66485', 1),
    ('Kakatiya Rudreshwara (Ramappa) Temple', 'Ramappa Temple', 'Cultural', 2021, 'Q3380656', 1),
    ('Khajuraho Group of Monuments', 'Khajuraho', 'Cultural', 1986, 'Q167298', 1),
    ('Mahabodhi Temple Complex at Bodh Gaya', 'Mahabodhi Temple, Bodh Gaya', 'Cultural', 2002, 'Q4513', 1),
    ('Maratha Military Landscapes of India', 'Maratha Military Landscapes', 'Cultural', 2025, 'Q134720951', 12),
    ('Moidams - the Mound-Burial System of the Ahom Dynasty', 'Moidams, Assam', 'Cultural', 2024, 'Q6735332', 1),
    ('Mountain Railways of India', 'Mountain Railways', 'Cultural', 1999, 'Q463874', 3),
    ('Qutb Minar and its Monuments, Delhi', 'Qutb Minar', 'Cultural', 1993, 'Q187635', 1),
    ("Rani-ki-Vav (the Queen's Stepwell) at Patan", 'Rani-ki-Vav, Patan', 'Cultural', 2014, 'Q7293002', 1),
    ('Red Fort Complex', 'Red Fort', 'Cultural', 2007, 'Q45957', 1),
    ('Rock Shelters of Bhimbetka', 'Bhimbetka', 'Cultural', 2003, 'Q331603', 1),
    ('Sacred Ensembles of the Hoysalas', 'Hoysala Ensembles', 'Cultural', 2023, 'Q66023123', 3),
    ('Santiniketan', 'Santiniketan', 'Cultural', 2023, 'Q1026431', 1),
    ('Sun Temple, Konarak', 'Konark Sun Temple', 'Cultural', 1984, 'Q752091', 1),
    ('Taj Mahal', 'Taj Mahal', 'Cultural', 1983, 'Q9141', 1),
    ('The Architectural Work of Le Corbusier', 'Le Corbusier, Chandigarh', 'Cultural', 2016, 'Q116451393', 1),
    ('The Jantar Mantar, Jaipur', 'Jantar Mantar, Jaipur', 'Cultural', 2010, 'Q508634', 1),
    ('Victorian Gothic and Art Deco Ensembles of Mumbai', 'Victorian Gothic & Art Deco, Mumbai', 'Cultural', 2018, 'Q16942531', 1),
    ('Great Himalayan National Park Conservation Area', 'Great Himalayan NP', 'Natural', 2014, 'Q1544213', 1),
    ('Kaziranga National Park', 'Kaziranga', 'Natural', 1985, 'Q192764', 1),
    ('Keoladeo National Park', 'Keoladeo', 'Natural', 1985, 'Q235878', 1),
    ('Manas Wildlife Sanctuary', 'Manas', 'Natural', 1985, 'Q506511', 1),
    ('Nanda Devi and Valley of Flowers National Parks', 'Nanda Devi & Valley of Flowers', 'Natural', 1988, 'Q15839097', 2),
    ('Sundarbans National Park', 'Sundarbans', 'Natural', 1987, 'Q532440', 1),
    ('Western Ghats', 'Western Ghats', 'Natural', 2012, 'Q4527', 39),
    ('Khangchendzonga National Park', 'Khangchendzonga', 'Mixed', 2016, 'Q2605019', 1),
]


def build_unesco():
    ids = ' '.join('wd:' + u[4] for u in UNESCO)
    rows = sparql("""
SELECT ?item ?coord WHERE {
  VALUES ?item { %s }
  ?item wdt:P625 ?coord .
}""" % ids)
    pos = {}
    for r in rows:
        pos[qid(val(r, 'item'))] = coord_of(val(r, 'coord'))
    feats, missing = [], []
    for name, short, cat, yr, q, comp in UNESCO:
        if q not in pos:
            missing.append(name)
            continue
        lon, lat = pos[q]
        code, state = locate(lon, lat)
        feats.append(feat(lon, lat, {
            'name': short,
            'property': name,
            'category': cat,
            'year': yr,
            'components': comp,
            'st_code': code,
            'state': state,
            'wd': q,
        }))
    if missing:
        log('  UNESCO: no coordinates for %d: %s' % (len(missing), ', '.join(missing)))
    feats.sort(key=lambda f: f['properties']['name'])
    return {'type': 'FeatureCollection', 'features': feats}, len(missing)


# -------------------------------------------------------------- 2. the passes
# (Wikidata label, map label, note, extra Wikipedia titles to try)
PASSES = [
    ('Zoji La', 'Zoji La', 'Srinagar–Leh road, over the Great Himalaya', []),
    ('Khardung La', 'Khardung La', 'Leh–Nubra valley road', []),
    ('Rohtang Pass', 'Rohtang Pass', 'Kullu–Lahaul road, over the Pir Panjal', []),
    ('Baralacha La', 'Baralacha La', 'Lahaul–Ladakh road (Manali–Leh)', ['Baralacha La Pass', 'Baralacha pass', 'Baralacha la']),
    ('Tanglang La', 'Tanglang La', 'Manali–Leh road, second-highest pass on it', ['Tanglang La Pass']),
    ('Chang La', 'Chang La', 'Leh–Pangong Tso road', []),
    ('Nathu La', 'Nathu La', 'Sikkim–Tibet trade route, reopened 2006', []),
    ('Jelep La', 'Jelep La', 'Old Sikkim–Tibet route through the Chumbi valley', []),
    ('Sela Pass', 'Sela Pass', 'Tawang–Dirang road, Arunachal Pradesh', []),
    ('Bomdi La', 'Bomdi La', 'East Kameng–Tawang road', []),
    ('Diphu Pass', 'Diphu Pass', 'Tri-junction of India, China and Myanmar', []),
    ('Shipki La', 'Shipki La', 'Kinnaur–Tibet route on the Satluj', []),
    ('Lipulekh Pass', 'Lipulekh', 'Kailash-Mansarovar route from Uttarakhand', ['Lipulekh']),
    ('Niti Pass', 'Niti Pass', 'Niti valley–Tibet route, Uttarakhand', []),
    ('Mana Pass', 'Mana Pass', 'Badrinath–Tibet route, Uttarakhand', []),
    ('Debsa Pass', 'Debsa Pass', 'Spiti–Kullu link, Himachal Pradesh', []),
    ('Kunzum Pass', 'Kunzum Pass', 'Kullu–Spiti road over the Kunzum range', []),
    ('Sach Pass', 'Sach Pass', 'Chamba–Pangi road, Himachal Pradesh', ['Sach pass', 'Sach Pass, Himachal Pradesh']),
    ('Karakoram Pass', 'Karakoram Pass', 'Old Leh–Yarkand caravan route', []),
    ('Banihal Pass', 'Banihal Pass', 'Jawahar tunnel, Jammu–Srinagar road', []),
    ('Pir Panjal Pass', 'Pir Panjal Pass', 'Mughal road, Rajouri–Shopian', []),
    ('Fotu La', 'Fotu La', 'Kargil–Leh road over the Zanskar range', []),
    ('Namika La', 'Namika La', 'Kargil–Leh road', []),
    ('Mulung La', 'Mulung La', 'Kargil–Leh road', []),
    ('Pangsau Pass', 'Pangsau Pass', 'Patkai route to Myanmar, Arunachal Pradesh', []),
    ('Chaukan Pass', 'Chaukan Pass', 'Naga Hills route to Myanmar', []),
    ('Thal Ghat', 'Thal Ghat', 'Mumbai–Nashik rail and road over the Western Ghats', ['Thal Ghat (railway)']),
    ('Bhor Ghat', 'Bhor Ghat', 'Mumbai–Pune rail and road over the Western Ghats', []),
    ('Palakkad Gap', 'Palakkad Gap', 'Kerala–Tamil Nadu road and rail corridor', []),
    ('Aralvaimozhi', 'Aralvaimozhi Gap', 'Southernmost pass in the Western Ghats', ['Aralvaimozhi Pass']),
    ('Asirgarh', 'Asirgarh', 'Historic Narmada–Tapti gateway, Burhanpur', ['Asirgarh Fort']),
    ('Haldighati', 'Haldighati', 'Aravalli pass between Rajsamand and Udaipur', ['Haldighati Pass']),
    ('Naku La', 'Naku La', 'Sikkim–Tibet pass north of the Muguthang valley', []),
    ('Bum La Pass', 'Bum La', 'Tawang–Tibet route', ['Bum La']),
]


def build_passes():
    labels = ' '.join('"%s"@en' % p[0] for p in PASSES)
    rows = sparql("""
SELECT ?item ?name ?coord ?elev WHERE {
  VALUES ?name { %s }
  ?item rdfs:label ?name ; wdt:P625 ?coord .
  OPTIONAL { ?item wdt:P2044 ?elev }
}""" % labels)
    best = {}
    for r in rows:
        nm = val(r, 'name')
        lon, lat = coord_of(val(r, 'coord'))
        elev = float(val(r, 'elev')) if val(r, 'elev') else None
        cur = best.get(nm)
        if cur is None or (elev and not cur[2]):
            best[nm] = (lon, lat, elev, qid(val(r, 'item')))
    missing = [p[0] for p in PASSES if p[0] not in best]
    wiki = {}
    if missing:
        wiki = wiki_coords({m: [m] + dict((p[0], p[3]) for p in PASSES).get(m, [])
                            for m in missing})
        elev = wiki_field({k: v[2] for k, v in wiki.items()},
                          r'\|\s*elevation[^=\n]*=\s*([\d,]+)')
        for k, (lon, lat, title) in wiki.items():
            best[k] = (lon, lat, elev.get(k), None)
    feats, still = [], []
    for label, short, note, _x in PASSES:
        rec = best.get(label)
        if not rec:
            still.append(label)
            continue
        lon, lat, e, q = rec
        code, state = locate(lon, lat)
        props = {
            'name': short,
            'elev_m': int(round(e)) if e else None,
            'note': note,
            'st_code': code,
            'state': state,
        }
        if q:
            props['wd'] = q
        else:
            props['src'] = 'wikipedia'
        feats.append(feat(lon, lat, props))
    if still:
        log('  passes: not resolved: %s' % ', '.join(still))
    feats.sort(key=lambda f: f['properties']['name'])
    return {'type': 'FeatureCollection', 'features': feats}, len(still)


# ---------------------------------------------------------------- 3. the dams
# (Wikidata label, map label, extra Wikipedia titles)
DAMS = [
    ('Tehri Dam', 'Tehri', []),
    ('Bhakra Dam', 'Bhakra (Govind Sagar)', []),
    ('Sardar Sarovar Dam', 'Sardar Sarovar', []),
    ('Nagarjuna Sagar Dam', 'Nagarjuna Sagar', []),
    ('Hirakud Dam', 'Hirakud', []),
    ('Rihand Dam', 'Rihand (Govind Ballabh Pant Sagar)', []),
    ('Koyna Dam', 'Koyna', []),
    ('Mettur Dam', 'Mettur (Stanley Reservoir)', []),
    ('Idukki Dam', 'Idukki', []),
    ('Pong Dam', 'Pong (Maharana Pratap Sagar)', []),
    ('Srisailam Dam', 'Srisailam', []),
    ('Tungabhadra Dam', 'Tungabhadra', []),
    ('Ukai Dam', 'Ukai', []),
    ('Mullaperiyar Dam', 'Mullaperiyar', []),
    ('Maithon Dam', 'Maithon', []),
    ('Panchet Dam', 'Panchet', []),
    ('Tilaiya Dam', 'Tilaiya', []),
    ('Konar Dam', 'Konar', []),
    ('Gandhi Sagar Dam', 'Gandhi Sagar', []),
    ('Rana Pratap Sagar Dam', 'Rana Pratap Sagar', []),
    ('Jawahar Sagar Dam', 'Jawahar Sagar', []),
    ('Indira Sagar Dam', 'Indira Sagar', ['Indirasagar Dam']),
    ('Omkareshwar Dam', 'Omkareshwar', []),
    ('Bansagar Dam', 'Bansagar', []),
    ('Bargi Dam', 'Bargi', []),
    ('Bhadra Dam', 'Bhadra', []),
    ('Kadana Dam', 'Kadana', []),
    ('Kakrapar Dam', 'Kakrapar', ['Kakrapar Dam Project']),
    ('Nizam Sagar Dam', 'Nizam Sagar', ['Nizam Sagar']),
    ('Sriram Sagar Dam', 'Sriram Sagar', []),
    ('Chamera Dam', 'Chamera', []),
    ('Dul Hasti Dam', 'Dul Hasti', ['Dul Hasti']),
    ('Salal Dam', 'Salal', ['Salal Hydroelectric Power Station']),
    ('Baglihar Dam', 'Baglihar', []),
    ('Uri Dam', 'Uri', ['Uri Hydroelectric Project']),
    ('Kishanganga Dam', 'Kishanganga', ['Kishanganga Hydroelectric Project']),
    ('Ranjit Sagar Dam', 'Ranjit Sagar (Thein)', []),
    ('Subansiri Lower Dam', 'Subansiri Lower', []),
    ('Koteshwar Dam', 'Koteshwar', []),
    ('Bhavanisagar Dam', 'Bhavanisagar', []),
    ('Supa Dam', 'Supa', []),
    ('Linganamakki Dam', 'Linganamakki', []),
    ('Almatti Dam', 'Almatti', []),
    ('Narayanpur Dam', 'Narayanpur', []),
    ('Somasila Dam', 'Somasila', []),
    ('Polavaram Dam', 'Polavaram', ['Polavaram Project']),
    ('Nathpa Jhakri Dam', 'Nathpa Jhakri', []),
    ('Pandoh Dam', 'Pandoh', []),
]


def build_dams():
    labels = ' '.join('"%s"@en' % d[0] for d in DAMS)
    rows = sparql("""
SELECT ?item ?name ?coord ?height ?opened ?bodyLabel WHERE {
  VALUES ?name { %s }
  ?item rdfs:label ?name ; wdt:P625 ?coord .
  OPTIONAL { ?item wdt:P2048 ?height }
  OPTIONAL { ?item wdt:P1619 ?opened }
  OPTIONAL { ?item wdt:P206 ?body }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "en". }
}""" % labels)
    best = {}
    for r in rows:
        nm = val(r, 'name')
        lon, lat = coord_of(val(r, 'coord'))
        rec = best.setdefault(nm, {'lon': lon, 'lat': lat, 'height': None,
                                   'opened': None, 'river': None,
                                   'q': qid(val(r, 'item')), 'src': 'wikidata'})
        if val(r, 'height') and not rec['height']:
            rec['height'] = float(val(r, 'height'))
        if val(r, 'opened') and not rec['opened']:
            rec['opened'] = year(val(r, 'opened'))
        if val(r, 'bodyLabel') and not rec['river']:
            rec['river'] = val(r, 'bodyLabel')
    missing = [d[0] for d in DAMS if d[0] not in best]
    if missing:
        extra = {d[0]: d[2] for d in DAMS}
        wiki = wiki_coords({m: [m] + extra.get(m, []) for m in missing})
        heights = wiki_field({k: v[2] for k, v in wiki.items()},
                             r'\|\s*height[^=\n]*=\s*([\d,.]+)')
        for k, (lon, lat, title) in wiki.items():
            best[k] = {'lon': lon, 'lat': lat, 'height': heights.get(k),
                       'opened': None, 'river': None, 'q': None,
                       'src': 'wikipedia'}
    feats, still = [], []
    for label, short, _x in DAMS:
        rec = best.get(label)
        if not rec:
            still.append(label)
            continue
        code, state = locate(rec['lon'], rec['lat'])
        props = {
            'name': short,
            'height_m': round(rec['height'], 1) if rec['height'] else None,
            'opened': rec['opened'],
            'river': rec['river'],
            'st_code': code,
            'state': state,
        }
        if rec['q']:
            props['wd'] = rec['q']
        else:
            props['src'] = 'wikipedia'
        feats.append(feat(rec['lon'], rec['lat'], props))
    if still:
        log('  dams: not resolved: %s' % ', '.join(still))
    feats.sort(key=lambda f: f['properties']['name'])
    return {'type': 'FeatureCollection', 'features': feats}, len(still)


# ------------------------------------------------------------- 4. the reserves
def build_reserves():
    """Tiger reserves from the NTCA list (58, mirrored in Wikipedia's table with
    coordinates); biosphere reserves from the MoEFCC/UNESCO list (18)."""
    feats = []

    tig = wiki_tables('Tiger_reserves_of_India')[1]
    tig.columns = [c[0] if isinstance(c, tuple) else c for c in tig.columns]
    for _, row in tig.iterrows():
        name = re.sub(r'\[.*?\]', '', str(row['Name'])).strip()
        state = re.sub(r'\[.*?\]', '', str(row['State'])).strip()
        loc = str(row['Location'])
        ll = dms(loc)
        if not ll:
            log('  tiger reserve without coordinates: %s' % name)
            continue
        lon, lat = ll
        code, st = locate(lon, lat)
        try:
            yr = int(str(row['Last notified'])[:4])
        except ValueError:
            yr = None
        feats.append(feat(lon, lat, {
            'name': name,
            'kind': 'Tiger reserve',
            'year': yr,
            'st_code': code or st_code_of(state),
            'state': st or state,
            'src': 'wikipedia',
        }))

    bio = wiki_tables('Biosphere_reserves_of_India')[2]
    bio.columns = [c[0] if isinstance(c, tuple) else c for c in bio.columns]
    names, years = {}, {}
    for _, row in bio.iterrows():
        name = re.sub(r'\[.*?\]', '', str(row['Name'])).strip()
        if not name or name.lower() == 'nan':
            continue
        names[name] = name
        try:
            years[name] = int(str(row['Year'])[:4])
        except ValueError:
            years[name] = None
    alias = {
        'Manas': ['Manas National Park', 'Manas Wildlife Sanctuary', 'Manas Biosphere Reserve'],
        'Simlipal': ['Simlipal National Park', 'Simlipal Biosphere Reserve'],
        'Panna': ['Panna National Park', 'Panna Tiger Reserve', 'Panna Biosphere Reserve'],
        'Cold Desert': ['Pin Valley National Park', 'Cold Desert Biosphere Reserve'],
        'Seshachalam Hills biosphere': ['Seshachalam Hills', 'Seshachalam Biosphere Reserve'],
        'Agasthyamalai Biosphere Reserve': ['Agasthyamala Biosphere Reserve',
                                            'Agasthyarkoodam', 'Agasthiyamalai'],
    }
    cands = {}
    for k in names:
        first = alias.get(k, [k if 'Biosphere' in k else k + ' Biosphere Reserve'])
        cands[k] = first + [k]
    coords = wiki_coords(cands)
    for name, (lon, lat, _t) in coords.items():
        code, st = locate(lon, lat)
        feats.append(feat(lon, lat, {
            'name': name.replace(' Biosphere Reserve', ''),
            'kind': 'Biosphere reserve',
            'year': years.get(name),
            'st_code': code,
            'state': st,
            'src': 'wikipedia',
        }))
    missing = [n for n in names if n not in coords]
    if missing:
        log('  biosphere reserves without coordinates: %s' % ', '.join(missing))
    feats.sort(key=lambda f: (f['properties']['kind'], f['properties']['name']))
    return {'type': 'FeatureCollection', 'features': feats}, len(missing)


def st_code_of(state_name):
    if not state_name or state_name == 'nan':
        return None
    want = state_name.lower().replace('&', 'and')
    for code, name, _g, _p in STATES_.parts:
        if name.lower().replace('&', 'and') == want:
            return code
    return None


# ---------------------------------------------------------------- 5. the ports
# (Wikidata label, map label, kind, coast, extra Wikipedia titles)
PORTS = [
    ('Kandla Port', 'Deendayal (Kandla)', 'Major', 'West', ['Deendayal Port', 'Kandla Port']),
    ('Mumbai Port Trust', 'Mumbai', 'Major', 'West', ['Mumbai Port', 'Port of Mumbai']),
    ('Jawaharlal Nehru Port', 'Jawaharlal Nehru (Nhava Sheva)', 'Major', 'West',
     ['Jawaharlal Nehru Port Trust']),
    ('Mormugao Port', 'Mormugao', 'Major', 'West', ['Mormugao Port Trust', 'Mormugao']),
    ('New Mangalore Port', 'New Mangalore', 'Major', 'West',
     ['New Mangalore Port Trust', 'Port of Mangalore', 'Panambur']),
    ('Cochin Port', 'Cochin', 'Major', 'West', ['Cochin Port Trust', 'Port of Kochi']),
    ('Chennai Port', 'Chennai', 'Major', 'East', ['Chennai Port Trust']),
    ('Kamarajar Port', 'Kamarajar (Ennore)', 'Major', 'East',
     ['Kamarajar Port Limited', 'Ennore Port']),
    ('V.O. Chidambaranar Port', 'V.O. Chidambaranar (Tuticorin)', 'Major', 'East',
     ['V. O. Chidambaranar Port', 'Tuticorin Port']),
    ('Visakhapatnam Port', 'Visakhapatnam', 'Major', 'East', ['Visakhapatnam Port Trust']),
    ('Paradip Port', 'Paradip', 'Major', 'East', ['Paradip Port Trust']),
    ('Syama Prasad Mookerjee Port', 'Kolkata (Syama Prasad Mookerjee)', 'Major', 'East',
     ['Syama Prasad Mookerjee Port Trust', 'Kolkata Port Trust', 'Port of Kolkata']),
    ('Haldia Dock Complex', 'Haldia', 'Major', 'East', ['Haldia Port', 'Haldia']),
    ('Mundra Port', 'Mundra', 'Non-major', 'West', ['Mundra Port']),
    ('Vizhinjam Port', 'Vizhinjam', 'Non-major', 'West', ['Vizhinjam']),
    ('Krishnapatnam Port', 'Krishnapatnam', 'Non-major', 'East', ['Krishnapatnam Port']),
    ('Dhamra Port', 'Dhamra', 'Non-major', 'East', ['Dhamra Port']),
    ('Vadhavan Port', 'Vadhavan', 'Non-major', 'West', ['Vadhavan', 'Vadhavan Port']),
]


def build_ports():
    labels = ' '.join('"%s"@en' % p[0] for p in PORTS)
    rows = sparql("""
SELECT ?item ?name ?coord WHERE {
  VALUES ?name { %s }
  ?item rdfs:label ?name ; wdt:P625 ?coord .
}""" % labels)
    best = {}
    for r in rows:
        best[val(r, 'name')] = (coord_of(val(r, 'coord')), qid(val(r, 'item')))
    missing = [p[0] for p in PORTS if p[0] not in best]
    if missing:
        extra = {p[0]: p[4] for p in PORTS}
        wiki = wiki_coords({m: [m] + extra.get(m, []) for m in missing})
        for k, (lon, lat, _t) in wiki.items():
            best[k] = ((lon, lat), None)
    feats, still = [], []
    for label, short, kind, coast, _x in PORTS:
        rec = best.get(label)
        if not rec:
            still.append(label)
            continue
        (lon, lat), q = rec
        code, state = locate(lon, lat)
        props = {
            'name': short,
            'kind': kind,
            'coast': coast,
            'st_code': code,
            'state': state,
        }
        if q:
            props['wd'] = q
        else:
            props['src'] = 'wikipedia'
        feats.append(feat(lon, lat, props))
    if still:
        log('  ports: not resolved: %s' % ', '.join(still))
    feats.sort(key=lambda f: f['properties']['name'])
    return {'type': 'FeatureCollection', 'features': feats}, len(still)


def write(name, geo):
    path = os.path.join(OUT, name)
    with open(path, 'w', encoding='utf-8') as fh:
        json.dump(geo, fh, separators=(',', ':'), ensure_ascii=False)
    kb = os.path.getsize(path) / 1024
    log('  wrote %-18s %3d features  %5.0f KB' % (name, len(geo['features']), kb))
    return kb


def main():
    global STATES_
    STATES_ = States()

    log('UNESCO World Heritage properties')
    unesco, u_missing = build_unesco()
    log('Mountain passes')
    passes, p_missing = build_passes()
    log('Dams')
    dams, d_missing = build_dams()
    log('Reserves')
    reserves, _ = build_reserves()
    log('Ports')
    ports, o_missing = build_ports()

    sizes = {
        'unesco.geojson': write('unesco.geojson', unesco),
        'passes.geojson': write('passes.geojson', passes),
        'dams.geojson': write('dams.geojson', dams),
        'reserves.geojson': write('reserves.geojson', reserves),
        'ports.geojson': write('ports.geojson', ports),
    }

    cats = {}
    for f in unesco['features']:
        c = f['properties']['category']
        cats[c] = cats.get(c, 0) + 1
    kinds = {}
    for f in reserves['features']:
        k = f['properties']['kind']
        kinds[k] = kinds.get(k, 0) + 1

    meta = {
        'built': '2026-12-15',
        'layers': {
            'unesco': {
                'label': 'UNESCO World Heritage sites',
                'count': len(unesco['features']),
                'categories': cats,
                'source': 'UNESCO World Heritage Centre, State Party page for India',
                'source_url': 'https://whc.unesco.org/en/statesparties/in',
                'as_of': 'December 2026 — 45 properties: 37 cultural, 7 natural, 1 mixed',
                'licence': 'UNESCO list: facts quoted with attribution; coordinates CC0 (Wikidata)',
                'note': 'One point per inscribed property, at its principal component. '
                        'Serial properties carry their component count in `components`.',
            },
            'passes': {
                'label': 'Mountain passes',
                'count': len(passes['features']),
                'source': 'Wikidata (CC0) and Wikipedia GeoData, which cite Survey of India '
                          'sheets and state PWD records',
                'source_url': 'https://www.wikidata.org/',
                'as_of': 'December 2026',
                'licence': 'CC0 / CC BY-SA (coordinates)',
                'note': 'A curated set of the passes that recur in exam questions, not a '
                        'complete inventory. A null elevation means the source records none.',
            },
            'dams': {
                'label': 'Major dams',
                'count': len(dams['features']),
                'source': 'Wikidata (CC0) and Wikipedia GeoData; heights trace to CWC and '
                          'state irrigation records',
                'source_url': 'https://www.wikidata.org/',
                'as_of': 'December 2026',
                'licence': 'CC0 / CC BY-SA (coordinates)',
                'note': 'Curated list of the dams named in exam questions. `height_m` is the '
                        'dam height, `opened` the date of official opening; null means the '
                        'source has no value, not zero.',
            },
            'reserves': {
                'label': 'Tiger & biosphere reserves',
                'count': len(reserves['features']),
                'kinds': kinds,
                'source': 'NTCA list of tiger reserves and the MoEFCC/UNESCO biosphere '
                          'reserve list, as tabulated on Wikipedia with coordinates',
                'source_url': 'https://ntca.gov.in/tiger-reserves/',
                'as_of': 'December 2026 — 58 tiger reserves, 18 biosphere reserves',
                'licence': 'CC BY-SA 4.0 (Wikipedia tables and coordinates)',
                'note': 'One point per reserve, at the coordinate the source gives for it '
                        '(usually the core area), so it marks the reserve, not its extent.',
            },
            'ports': {
                'label': 'Ports',
                'count': len(ports['features']),
                'source': 'The 13 major ports follow the Ministry of Ports, Shipping and '
                          'Waterways list; coordinates from Wikidata and Wikipedia GeoData',
                'source_url': 'https://shipmin.gov.in/',
                'as_of': 'December 2026',
                'licence': 'CC0 / CC BY-SA (coordinates)',
                'note': 'Major ports plus the largest non-major ones in operation.',
            },
        },
        'sizes_kb': {k: round(v) for k, v in sizes.items()},
    }
    with open(META, 'w', encoding='utf-8') as fh:
        json.dump(meta, fh, indent=1, ensure_ascii=False)
    log('wrote %s' % os.path.relpath(META, HERE))
    log('unresolved: unesco %d, passes %d, dams %d, ports %d'
        % (u_missing, p_missing, d_missing, o_missing))


if __name__ == '__main__':
    main()

#!/usr/bin/env python3
"""Build the World atlas data: country polygons, indicators and bloc membership.

    python3 scripts/build-world.py                 # fetches Natural Earth 1:50m
    python3 scripts/build-world.py --src ne50.geojson

Writes, into data/world/:

    countries.geojson   177-242 country polygons + population, GDP, income group
    blocs.json          12 geopolitical / economic groupings and their members
    meta.json           counts, years and sources for the World panel footer

Sources
-------
Country polygons and attributes: Natural Earth 1:50m Admin-0 Countries,
public domain (CC0), https://www.naturalearthdata.com/
    Mirror used by this script:
    https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/
Population and GDP in the Natural Earth attribute table are its own estimates
(POP_EST, GDP_MD, both 2019 vintage) — good enough for a world-scale choropleth,
not for citing a current figure.

Bloc membership is read from the groups' own published lists as of December 2026
(see the `source` field of each bloc in blocs.json). Membership changes; the
file is data, not code, so re-running this script after editing BLOCS below is
the whole update.

Requires: shapely.
"""
import argparse
import json
import os
import sys
import urllib.request
from datetime import date

from shapely.geometry import shape, mapping, MultiPolygon

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(HERE, 'data', 'world')
SRC_URL = ('https://raw.githubusercontent.com/nvkelso/natural-earth-vector/'
           'master/geojson/ne_50m_admin_0_countries.geojson')

TOLERANCE = 0.045          # degrees; ~5 km, right for a world-scale choropleth
MIN_PART = 0.012           # drop islands smaller than this (sq degrees)
KEEP_BIGGEST = True        # ...but never drop a country's largest polygon
ND = 3                     # ~110 m of precision

EU27 = ['AUT', 'BEL', 'BGR', 'HRV', 'CYP', 'CZE', 'DNK', 'EST', 'FIN', 'FRA',
        'DEU', 'GRC', 'HUN', 'IRL', 'ITA', 'LVA', 'LTU', 'LUX', 'MLT', 'NLD',
        'POL', 'PRT', 'ROU', 'SVK', 'SVN', 'ESP', 'SWE']

NATO32 = ['ALB', 'BEL', 'BGR', 'CAN', 'HRV', 'CZE', 'DNK', 'EST', 'FIN', 'FRA',
          'DEU', 'GRC', 'HUN', 'ISL', 'ITA', 'LVA', 'LTU', 'LUX', 'MNE', 'NLD',
          'MKD', 'NOR', 'POL', 'PRT', 'ROU', 'SVK', 'SVN', 'ESP', 'SWE', 'TUR',
          'GBR', 'USA']

BLOCS = [
    {
        'id': 'brics',
        'name': 'BRICS+',
        'full': 'BRICS and partner countries',
        'founded': '2009 (first summit, Yekaterinburg); the acronym dates from 2001',
        'hq': 'No secretariat — the New Development Bank sits in Shanghai',
        'india': 'Founding member. Chaired the group in 2016 and hosted the 2026 summit in New Delhi.',
        'members': ['BRA', 'RUS', 'IND', 'CHN', 'ZAF', 'EGY', 'ETH', 'IRN',
                    'SAU', 'ARE', 'IDN'],
        'partners': ['BLR', 'BOL', 'CUB', 'KAZ', 'MYS', 'NGA', 'THA', 'UGA',
                     'UZB', 'VNM'],
        'note': ('Saudi Arabia is counted as a full member by the 2026 chair, '
                 'though Riyadh has not always confirmed accession.'),
        'source': 'https://www.brics2026.gov.in/about-us/',
    },
    {
        'id': 'quad',
        'name': 'QUAD',
        'full': 'Quadrilateral Security Dialogue',
        'founded': '2007 (formed after the 2004 Indian Ocean tsunami); revived 2017',
        'hq': 'No secretariat, no treaty',
        'india': 'Member. The grouping is consultative: naval exercises (Malabar) are its most concrete output.',
        'members': ['IND', 'USA', 'JPN', 'AUS'],
        'note': 'Four-member Indo-Pacific grouping; no secretariat, no treaty.',
        'source': 'https://www.mea.gov.in/',
    },
    {
        'id': 'sco',
        'name': 'SCO',
        'full': 'Shanghai Cooperation Organisation',
        'founded': '2001 (from the Shanghai Five of 1996)',
        'hq': 'Secretariat in Beijing; Regional Anti-Terrorist Structure in Tashkent',
        'india': 'Joined with Pakistan in 2017. India has pressed for connectivity and counter-terrorism language.',
        'members': ['CHN', 'RUS', 'KAZ', 'KGZ', 'TJK', 'UZB', 'IND', 'PAK',
                    'IRN', 'BLR'],
        'partners': ['AFG', 'MNG'],
        'note': 'Ten member states; Afghanistan and Mongolia are observers.',
        'source': 'http://en.scoei.org.cn/gywm/shzz/',
    },
    {
        'id': 'bimstec',
        'name': 'BIMSTEC',
        'full': 'Bay of Bengal Initiative for Multi-Sectoral Technical and Economic Cooperation',
        'founded': '1997 (Bangkok Declaration, as BIST-EC)',
        'hq': 'Permanent secretariat in Dhaka, opened 2014',
        'india': "Member and the grouping's largest economy; India has pushed BIMSTEC as its Act East vehicle.",
        'members': ['IND', 'BGD', 'BTN', 'NPL', 'LKA', 'MMR', 'THA'],
        'note': 'Seven members around the Bay of Bengal; permanent secretariat in Dhaka.',
        'source': 'https://bimstec.org/',
    },
    {
        'id': 'asean',
        'name': 'ASEAN',
        'full': 'Association of Southeast Asian Nations',
        'founded': '1967 (Bangkok Declaration)',
        'hq': 'Secretariat in Jakarta',
        'india': 'Full dialogue partner since 1995, summit-level since 2002; the ASEAN-India FTA covers goods and services.',
        'members': ['BRN', 'KHM', 'IDN', 'LAO', 'MYS', 'PHL', 'SGP', 'THA',
                    'VNM', 'MMR'],
        'note': 'Ten members; Timor-Leste is an observer pending accession.',
        'source': 'https://asean.org/',
    },
    {
        'id': 'g7',
        'name': 'G7',
        'full': 'Group of Seven',
        'founded': '1975 (Rambouillet summit)',
        'hq': 'No secretariat; the presidency rotates annually',
        'india': 'Not a member. Invited as a guest at several summits, including the 2023 Hiroshima summit.',
        'members': ['USA', 'GBR', 'FRA', 'DEU', 'ITA', 'JPN', 'CAN'],
        'note': 'Seven members; the European Union attends as a full participant.',
        'source': 'https://www.g7uk.org/',
    },
    {
        'id': 'g20',
        'name': 'G20',
        'full': 'Group of Twenty',
        'founded': "1999 at finance-minister level; leaders' summit since 2008",
        'hq': 'No permanent secretariat; a rotating troika manages the agenda',
        'india': 'Member. Hosted the 2023 New Delhi summit, where the African Union was admitted.',
        'members': ['ARG', 'AUS', 'BRA', 'CAN', 'CHN', 'FRA', 'DEU', 'IND',
                    'IDN', 'ITA', 'JPN', 'MEX', 'RUS', 'SAU', 'ZAF', 'KOR',
                    'TUR', 'GBR', 'USA'],
        'note': ('Nineteen countries plus the African Union and the European '
                 'Union; Spain is a permanent guest.'),
        'source': 'https://g20.org/',
    },
    {
        'id': 'eu',
        'name': 'EU-27',
        'full': 'European Union',
        'founded': '1993 (Maastricht Treaty in force); the Communities date from 1951-57',
        'hq': 'Brussels (Commission), Strasbourg (Parliament), Luxembourg (Court)',
        'india': "Strategic partnership since 2004; the EU is one of India's largest trading partners.",
        'members': EU27,
        'note': '27 member states after the United Kingdom left in 2020.',
        'source': 'https://european-union.europa.eu/',
    },
    {
        'id': 'nato',
        'name': 'NATO',
        'full': 'North Atlantic Treaty Organization',
        'founded': '1949 (North Atlantic Treaty, Washington)',
        'hq': 'Brussels',
        'india': 'Not a member and not a partner; India works with NATO states bilaterally.',
        'members': NATO32,
        'note': '32 members after Finland (2023) and Sweden (2024) joined.',
        'source': 'https://www.nato.int/',
    },
    {
        'id': 'opecplus',
        'name': 'OPEC+',
        'full': 'OPEC and non-OPEC producing countries',
        'founded': 'OPEC 1960 (Baghdad); OPEC+ cooperation from 2016',
        'hq': 'OPEC secretariat in Vienna',
        'india': 'Not a member. India is the third-largest oil consumer and imports most of its crude.',
        'members': ['DZA', 'COG', 'GNQ', 'GAB', 'IRN', 'IRQ', 'KWT', 'LBY',
                    'NGA', 'SAU', 'VEN'],
        'partners': ['AZE', 'BHR', 'BRN', 'KAZ', 'MYS', 'MEX', 'OMN', 'RUS',
                     'SSD', 'SDN'],
        'note': ('11 OPEC members plus 10 non-OPEC producers. The UAE left both '
                 'OPEC and OPEC+ on 1 May 2026; Iran, Libya and Venezuela hold '
                 'no OPEC+ production target.'),
        'source': 'https://www.opec.org/',
    },
    {
        'id': 'mercosur',
        'name': 'Mercosur',
        'full': 'Southern Common Market',
        'founded': '1991 (Treaty of Asuncion)',
        'hq': 'Montevideo',
        'india': 'Preferential Trade Agreement in force since 2009, covering about 450 tariff lines.',
        'members': ['ARG', 'BRA', 'PRY', 'URY', 'BOL'],
        'note': ('Five states parties; Bolivia is in a four-year transition. '
                 'Venezuela is suspended.'),
        'source': 'https://www.mercosur.int/en/about-mercosur/countries',
    },
    {
        'id': 'au',
        'name': 'African Union',
        'full': 'African Union',
        'founded': '2002, replacing the OAU (1963)',
        'hq': 'Addis Ababa',
        'india': "Strategic partner; India backed the AU's permanent seat in the G20, granted in 2023.",
        'members': [],          # filled from the country list: every African state
        'note': ('Every African state in this geometry set, including Western '
                 'Sahara; Somaliland is not a member. The AU lists 55 members — '
                 'Seychelles is too small to draw at 1:50m.'),
        'source': 'https://au.int/en/member_states/countryprofiles2',
    },
]

INCOME = {
    '1. High income: OECD': 'High income (OECD)',
    '2. High income: nonOECD': 'High income (non-OECD)',
    '3. Upper middle income': 'Upper middle income',
    '4. Lower middle income': 'Lower middle income',
    '5. Low income': 'Low income',
}


def log(msg):
    print(msg, file=sys.stderr)


def load(src):
    if src:
        with open(src, encoding='utf-8') as fh:
            return json.load(fh)
    log('fetching ' + SRC_URL)
    with urllib.request.urlopen(SRC_URL, timeout=180) as res:
        return json.loads(res.read().decode('utf-8'))


def round_coords(obj):
    if isinstance(obj[0], (int, float)):
        return [round(obj[0], ND), round(obj[1], ND)]
    return [round_coords(o) for o in obj]


def simplify(geom):
    """Drop specks, simplify each part, keep a country's biggest polygon."""
    if geom is None or geom.is_empty:
        return None
    parts = list(geom.geoms) if geom.geom_type.startswith('Multi') else [geom]
    parts = [p for p in parts if not p.is_empty]
    if not parts:
        return None
    biggest = max(parts, key=lambda p: p.area)
    kept = []
    for p in parts:
        if KEEP_BIGGEST and p is biggest:
            kept.append(p.simplify(TOLERANCE, preserve_topology=True))
        elif p.area >= MIN_PART:
            q = p.simplify(TOLERANCE, preserve_topology=True)
            if not q.is_empty and q.area > 0:
                kept.append(q)
    if not kept:
        return None
    if len(kept) == 1:
        return kept[0]
    return MultiPolygon(kept)


def write_blocs(feats, codes):
    """Serialise the BLOCS table, dropping members the geometry set does not carry."""
    blocs = []
    for b in BLOCS:
        entry = dict(b)
        entry.setdefault('as_of', 'December 2026')
        if entry['id'] == 'au':
            entry['members'] = [f['properties']['iso3'] for f in feats
                                if f['properties']['continent'] == 'Africa'
                                and f['properties']['iso3'] != 'SOL']
        entry['members'] = [c for c in entry['members'] if c in codes]
        entry['partners'] = [c for c in entry.get('partners', []) if c in codes]
        missing = [c for c in b['members'] if c not in codes]
        if missing:
            log('  %-9s not in this geometry set: %s' % (b['id'], ', '.join(missing)))
        blocs.append(entry)
    with open(os.path.join(OUT, 'blocs.json'), 'w', encoding='utf-8') as fh:
        json.dump({'built': str(date.today()), 'as_of': 'December 2026',
                   'blocs': blocs}, fh, indent=1)
    log('wrote %d blocs' % len(blocs))
    return blocs


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--src', help='local Natural Earth countries GeoJSON')
    ap.add_argument('--blocs-only', action='store_true',
                    help='rebuild blocs.json from the BLOCS table, reusing the '
                         'country geometry already in data/world/countries.geojson')
    args = ap.parse_args()

    if args.blocs_only:
        with open(os.path.join(OUT, 'countries.geojson'), encoding='utf-8') as fh:
            raw = json.load(fh)
        codes = [f['properties']['iso3'] for f in raw['features']]
        write_blocs(raw['features'], codes)
        return

    raw = load(args.src)
    feats = []
    for f in raw['features']:
        p = f['properties']
        iso3 = p.get('ISO_A3')
        if not iso3 or iso3 == '-99':
            iso3 = p.get('ADM0_A3')
        if not iso3 or iso3 == '-99':
            continue
        if p.get('featurecla') not in ('Admin-0 country', 'Country'):
            continue
        geom = simplify(shape(f['geometry']))
        if geom is None:
            continue
        name = p.get('NAME') or p.get('NAME_EN') or iso3
        props = {
            'iso3': iso3,
            'name': name,
            'name_long': p.get('NAME_LONG') or name,
            'continent': p.get('CONTINENT') or '',
            'subregion': p.get('SUBREGION') or '',
            'region': p.get('REGION_UN') or '',
            'pop': p.get('POP_EST') if p.get('POP_EST', -99) > 0 else None,
            'pop_year': p.get('POP_YEAR') if p.get('POP_EST', -99) > 0 else None,
            'gdp_md': p.get('GDP_MD') if p.get('GDP_MD', -99) > 0 else None,
            'gdp_year': p.get('GDP_YEAR') if p.get('GDP_MD', -99) > 0 else None,
            'income': INCOME.get(p.get('INCOME_GRP') or '', None),
            'economy': p.get('ECONOMY') or '',
            'label_x': p.get('LABEL_X'),
            'label_y': p.get('LABEL_Y'),
            'sovereign': p.get('SOVEREIGNT') or name,
        }
        feats.append({
            'type': 'Feature',
            'properties': props,
            'geometry': {'type': geom.geom_type,
                         'coordinates': round_coords(mapping(geom)['coordinates'])},
        })

    feats.sort(key=lambda f: f['properties']['name'])
    codes = [f['properties']['iso3'] for f in feats]

    blocs = write_blocs(feats, codes)

    os.makedirs(OUT, exist_ok=True)
    countries = {'type': 'FeatureCollection', 'features': feats}
    with open(os.path.join(OUT, 'countries.geojson'), 'w', encoding='utf-8') as fh:
        json.dump(countries, fh, separators=(',', ':'))
    with open(os.path.join(OUT, 'blocs.json'), 'w', encoding='utf-8') as fh:
        json.dump({'built': str(date.today()), 'blocs': blocs}, fh, indent=1)
    meta = {
        'countries': len(feats),
        'blocs': len(blocs),
        'pop_year': sorted({f['properties']['pop_year'] for f in feats
                            if f['properties']['pop_year']}),
        'gdp_year': sorted({f['properties']['gdp_year'] for f in feats
                            if f['properties']['gdp_year']}),
        'source': 'Natural Earth 1:50m Admin-0 Countries (public domain)',
        'source_url': 'https://www.naturalearthdata.com/downloads/50m-cultural-vectors/',
        'built': str(date.today()),
    }
    with open(os.path.join(OUT, 'meta.json'), 'w', encoding='utf-8') as fh:
        json.dump(meta, fh, indent=1)

    size = os.path.getsize(os.path.join(OUT, 'countries.geojson'))
    log('wrote %d countries, %d blocs, %.2f MB' % (len(feats), len(blocs), size / 1e6))
    log('pop years %s, gdp years %s' % (meta['pop_year'], meta['gdp_year']))


if __name__ == '__main__':
    main()

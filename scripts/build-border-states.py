#!/usr/bin/env python3
"""Derive each state's land neighbours from the boundaries into states-notes.json.

    python3 scripts/build-border-states.py            # write
    python3 scripts/build-border-states.py --dry-run   # report only

Why this exists
---------------
The neighbours list is the one dossier field that must never be typed by hand: it
changes with every reorganisation, and a published audit of a comparable atlas
caught the failure mode — a landlocked state rendered as "Island / Coastal"
because its border array came back empty and the panel fell back to a default
string.

So the list is computed here from the same geometry the map draws, and the
computation is checked against data/meta/borders.json (which carries the shared
lengths). Two states are neighbours when their polygons touch within 0.004° —
about 450 m, the tolerance the border file itself was built with. A wider
tolerance invents borders across a narrow gap: at 1.1 km Haryana and Uttarakhand
start to "touch" where the Yamuna and a Himachal sliver actually separate them.

The panel prints one of three truthful things and never a generic fallback:

    Border states   Rajasthan, Uttar Pradesh, Chhattisgarh, Maharashtra, Gujarat   (5)
    Border states   None — island territory            (Andaman & Nicobar, Lakshadweep)
    Border states   Not recorded for this unit yet     (data missing, not "no border")
"""
import json
import os
import sys

from shapely.geometry import shape

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(ROOT)
DRY = '--dry-run' in sys.argv

# the tolerance data/meta/borders.json was built with (~450 m); at 0.01° the
# Haryana–Uttarakhand near-touch across the Yamuna is wrongly reported as a border
TOUCH = 0.004

ISLAND_UTS = {'35', '31'}      # Andaman & Nicobar Islands, Lakshadweep


def main():
    states = json.load(open('data/india-states.geojson', encoding='utf-8'))
    notes = json.load(open('data/notes/states-notes.json', encoding='utf-8'))
    borders = json.load(open('data/meta/borders.json', encoding='utf-8')).get('states', {})

    feats = []
    for f in states['features']:
        code = str(f['properties'].get('st_code'))
        name = f['properties'].get('st_nm')
        feats.append((code, name, shape(f['geometry']).buffer(TOUCH)))

    found = {}
    for code, name, geom in feats:
        found[code] = sorted(other for ocode, other, ogeom in feats
                             if ocode != code and geom.intersects(ogeom))

    # cross-check: the notes list and the border file must name the same states
    disagreements = []
    for code, name, _ in feats:
        shipped = sorted(n.get('name') for n in (borders.get(code) or {}).get('neighbours') or [])
        if shipped != found[code]:
            disagreements.append((name, shipped, found[code]))

    changed = 0
    for code, neighbours in found.items():
        rec = notes.get(code)
        if not isinstance(rec, dict):
            continue
        if rec.get('border_states') != neighbours:
            changed += 1
        rec['border_states'] = neighbours
        rec['border_count'] = len(neighbours)
        # island is a positive fact about the unit, not a catch-all default
        rec['island'] = bool(code in ISLAND_UTS and not neighbours)

    notes.setdefault('_meta', {})['border_note'] = (
        '`border_states` and `border_count` are computed from data/india-states.geojson by '
        'scripts/build-border-states.py: two units are neighbours when their polygons touch '
        'within about 450 m, the tolerance data/meta/borders.json uses for its shared '
        'lengths. `island` is true only for a territory with no land neighbour that lies '
        'off the mainland (Andaman & Nicobar, Lakshadweep); a unit with no recorded '
        'neighbours is reported as not recorded, never as "Island / Coastal".'
    )

    for code, name, _ in sorted(feats, key=lambda r: r[1]):
        n = found[code]
        print(f'  {name:34} {len(n):>2}  ' + (', '.join(n) if n else ('island' if code in ISLAND_UTS else '—')))

    if disagreements:
        print('\nBORDER FILE DISAGREES WITH THE GEOMETRY')
        for name, shipped, computed in disagreements:
            print(f'  {name}: borders.json {shipped} / geometry {computed}')
        print('  Fix data/meta/borders.json with scripts/build-borders.py before shipping.')

    if DRY:
        print(f'\n{changed} state notes would change; nothing written')
        return
    with open('data/notes/states-notes.json', 'w', encoding='utf-8') as fh:
        json.dump(notes, fh, separators=(',', ':'), ensure_ascii=False)
    print(f'\n{changed} state notes updated in data/notes/states-notes.json')
    if disagreements:
        sys.exit(1)


if __name__ == '__main__':
    main()

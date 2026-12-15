#!/usr/bin/env python3
"""Replace five broken boundary sets in data/raw/india-districts.geojson with the
polygons from udit-001/india-maps-data (MIT code / ODbL data).

    python3 scripts/patch-five-uts.py <dir-of-reference-geojson>

Input
-----
A directory holding the reference `geojson/states/*.geojson` files, one per
state/UT, each feature carrying `properties.district` and `properties.dt_code`.

Why
---
Five states/UTs in the build carried geometry that did not draw as a map:

  Goa         a phantom district "Kushavati" (dt_code 9139, minted) covered
              southern Goa and squeezed South Goa to a third of its area
  Puducherry  Mahe and Yanam were merged into the Puducherry polygon, so the
              UT had two districts and its view fitted 200 km of coast
  Lakshadweep stray parts at 71.9E/8.27N and up to 12.4N (off the archipelago)
              inflated the bounding box until every island was a few pixels
  Chandigarh  a 13-vertex outline, too coarse to read at city zoom
  DNH & DD    Daman and Diu drawn from very coarse rings

The reference polygons fix each of these. Everything else in the national file
is left exactly as it was, so the newer district splits this atlas carries
(Rajasthan 41, Ladakh 6, Madhya Pradesh 55 …) are not rolled back to 2011.

`scripts/build-data.py` must be run afterwards.
"""
import json
import os
import sys

from shapely.geometry import MultiPolygon, mapping, shape
from shapely.validation import make_valid

RAW = 'data/raw/india-districts.geojson'

# reference file slug -> st_nm as the atlas spells it
SWAP = {
    'goa': 'Goa',
    'puducherry': 'Puducherry',
    'lakshadweep': 'Lakshadweep',
    'chandigarh': 'Chandigarh',
    'dnh-and-dd': 'Dadra and Nagar Haveli and Daman and Diu',
}

MIN_PART_AREA = 1e-6  # deg^2 — drop slivers and zero-area rings


def clean(geom, slug):
    """One polygon, or a MultiPolygon with the degenerate parts removed."""
    if not geom.is_valid:
        geom = make_valid(geom)
    polys = list(geom.geoms) if geom.geom_type == 'MultiPolygon' else [geom]
    keep = []
    for p in polys:
        if p.geom_type != 'Polygon' or p.area < MIN_PART_AREA:
            continue
        # the reference DNH file carries a stray 0.00002 deg^2 speck at 19.46N,
        # 60 km south of the territory: not part of it, and it drags the
        # bounding box down the coast
        if slug == 'dnh-and-dd' and p.centroid.y < 19.9:
            continue
        keep.append(p)
    if not keep:
        raise SystemExit(f'{slug}: every part was dropped')
    return keep[0] if len(keep) == 1 else MultiPolygon(keep)


def main():
    if len(sys.argv) < 2:
        raise SystemExit(__doc__)
    ref_dir = sys.argv[1]

    with open(RAW, encoding='utf-8') as fh:
        raw = json.load(fh)

    replacements = {}
    for slug, st_nm in SWAP.items():
        path = os.path.join(ref_dir, slug + '.geojson')
        with open(path, encoding='utf-8') as fh:
            ref = json.load(fh)
        st_code = str(ref['features'][0]['properties']['st_code'])
        feats = []
        for f in ref['features']:
            feats.append({
                'type': 'Feature',
                'properties': {
                    'district': f['properties']['district'],
                    'dt_code': str(f['properties']['dt_code']),
                    'st_nm': st_nm,
                    'st_code': st_code,
                },
                'geometry': mapping(clean(shape(f['geometry']), slug)),
            })
        replacements[st_nm] = feats
        print(f'{st_nm}: {len(feats)} districts from the reference')

    out, placed = [], set()
    for f in raw['features']:
        st_nm = f['properties']['st_nm']
        if st_nm not in replacements:
            out.append(f)
            continue
        # the replacements take the place of the first feature of that state,
        # so the file keeps its existing order
        if st_nm not in placed:
            out.extend(replacements[st_nm])
            placed.add(st_nm)

    missing = set(replacements) - placed
    if missing:
        raise SystemExit(f'not in the national file: {sorted(missing)}')

    with open(RAW, 'w', encoding='utf-8') as fh:
        json.dump({'type': 'FeatureCollection', 'features': out}, fh,
                  separators=(',', ':'), ensure_ascii=False)
    print(f'wrote {RAW}: {len(raw["features"])} -> {len(out)} features')


if __name__ == '__main__':
    main()

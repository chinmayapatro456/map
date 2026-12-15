# Build 14 — the BharatMap Pro audit, applied to this atlas

The report *BharatMap Pro (v2.7.0) — Comprehensive Technical, Visual & Cartographic
Audit* (15 December 2026) is a live inspection of the reference site this atlas is
modelled on. Its Chapter 12.2 lists seven findings. Five of them describe defects a
copy of that platform would inherit, so each was checked against this repository and
fixed where it applied; one is a feature this atlas already ships; one is praise for
engineering the reference site got right.

| # | Finding in the report | State here |
|---|---|---|
| 1 | A state dossier rendered **Border States (0) — "Island / Coastal"** for Madhya Pradesh, because an empty border array fell through to a default string | **Fixed.** The list is now derived from the boundary file, cross-checked against `borders.json`, and the panel prints one of three truthful things — the neighbours, "No land border — island territory" (only for A&N and Lakshadweep), or "not recorded". MP shows 5: Uttar Pradesh, Rajasthan, Maharashtra, Chhattisgarh, Gujarat |
| 2 | Marketing copy **understated** the live inventory (40+ maps claimed, 84 shipped) | **Fixed.** The guide now states the real inventory, and `scripts/audit-counts.py` fails if any headline number in `index.html` or `README.md` drifts from the data |
| 3 | District and country counts **varied between surfaces** (760+ / 780+, 190+ / 253) | **Fixed.** 241 countries and territories, 787 districts, 17 blocs, 35 thematic maps and 62 layer switches, stated once and checked in both files |
| 4 | The **Keyboard shortcuts tab was empty** while the menu promised shortcuts | **Fixed.** The tab lists every binding the app wires: `/` `?` `B` `R` `M` `N` `U` `⇧U` `P` `Space` `+` `−` `0` `Esc` |
| 5 | **No standalone quiz or practice route** | **Already shipped.** Practice is a first-class mode with its own route (`#/practice`), 443 questions and a 0/1/3/7/14-day review ladder; the guide now points at it |
| 6 | The world drawer's **feature counter** (727) disagreed with the sum of its layer badges (3,031) | **Clarified.** No total is shown here, and the physical-world note now says each badge counts its own file — curated exam markers in the point layers, Natural Earth geometry in the river, lake and marine layers |
| 7 | Performance and UX engineering strengths | Nothing to change; noted for the record |

## What changed in this build

### Border states, derived and checked

`scripts/build-border-states.py` adds `border_states`, `border_count` and `island` to
every record in `data/notes/states-notes.json` from `data/india-states.geojson`. Two
units are neighbours when their polygons touch within 0.004° — about 450 m, the
tolerance `data/meta/borders.json` was built with. A looser tolerance is wrong: at
1.1 km Haryana and Uttarakhand start to "touch" across the Yamuna where Himachal
actually separates them, which is how a border list acquires a state that is not
there.

`scripts/audit-data.py` now fails if a unit has no derived list, if the derived list
disagrees with `borders.json`, or if `island` is set for anything but the two island
UTs. The dossier prints the count in the stat grid ("Border states 5") and the card
lists the neighbours with their shared lengths.

### Copy that matches the data

| Was | Now | Where |
|---|---|---|
| 242 countries | **241** countries and territories | `index.html` meta and guide, `README.md`, `app.js` placeholder and mode description, `i18n.js` (English and Hindi), `world.js`, `search.js`, `docs/DATA-AUDIT.md`, `docs/UPSC-ROADMAP-AUDIT.md` |
| twelve geopolitical blocs | **seventeen** (SAARC, I2U2, IORA, Arctic Council, MGC added in Build 13) | guide, `README.md`, `app.js` |
| 18 thematic maps / 18 topic maps | **35** (16 Maps+ · 17 Economy · 2 History) | `index.html` meta and guide, `README.md` |
| 35 layer switches | **62** | `README.md` |
| 19 thematic maps | **35** | `README.md` |
| — | the guide now names the inventory in one sentence | guide, Controls tab |

`scripts/audit-counts.py` gained a headline-inventory block: countries, geopolitical
blocs, thematic maps, layer switches, practice questions and heritage pins are read
from the data and compared with every statement in `index.html` and `README.md`
(numbers that are part of a dataset name, such as "1:50m Admin-0 Countries", are
excluded). 41 counts now match the data.

## Validation

    python3 scripts/build-border-states.py   # 36 units, no disagreement with borders.json
    python3 scripts/audit-data.py            # 15 checks, 0 failures
    python3 scripts/audit-counts.py          # 41 counts match the data
    node scripts/validate.mjs                # 15 checks, 0 errors

The dossier was opened at 1280×800 and 360×800: Madhya Pradesh shows Border states 5
with the five neighbours and their lengths, Andaman & Nicobar shows "Island" and "No
land border — island territory." The guide's Keyboard tab lists all fourteen bindings.

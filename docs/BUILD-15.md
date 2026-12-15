# Build 15 — the two capability gaps worth closing

The BharatMap Pro audit lists six capabilities this atlas did not have. Two of them
add real study value and are built here from public data; the other four are recorded
below with what each would actually take, so the next pass starts from a plan rather
than a wish.

## Built

### Internal divisions of 24 major nations — `data/world/admin1/`

Source: **Natural Earth 1:10m Admin-1 States/Provinces**, public domain (CC0), built
by `scripts/build-admin1.py`. One file per nation, so ticking Türkiye fetches 107 KB
and ticking Russia 801 KB — never the 40 MB global file.

| Nation | Divisions | Nation | Divisions | Nation | Divisions |
|---|---|---|---|---|---|
| India | 36 | China | 32 | Pakistan | 8 |
| Nepal | 14 | Bhutan | 20 | Bangladesh | 7 |
| Sri Lanka | 25 | Myanmar | 14 | Afghanistan | 34 |
| Russia | 86 | United States | 51 | Canada | 13 |
| Brazil | 27 | Australia | 11 | South Africa | 9 |
| Egypt | 27 | Iran | 31 | Saudi Arabia | 13 |
| Türkiye | 81 | France | 101 | Germany | 16 |
| Italy | 110 | Japan | 47 | Indonesia | 33 |

The drawer gains a **Major nations · divisions** group: pick a nation, its internal
boundaries are drawn and the map fits to it; hover a division for its name, type
(state, province, governorate, oblast, prefecture) and ISO 3166-2 code. Counts are
what Natural Earth carries, which is not always the official count, and the group's
info note says so.

### 25-era chronology — `data/history/eras.json`

Source: the standard textbook chronology (NCERT Class XI–XII dates, the dynastic
spans, and the statutes that redrew the map — States Reorganisation Act 1956, Andhra
Pradesh Reorganisation Act 2014, Jammu and Kashmir Reorganisation Act 2019), built by
`scripts/build-eras.py`.

History & Art gains a timeline bar: a collapsed pill (`‹ Indus Valley Civilisation ·
c. 3300–1300 BCE ›`), an expandable track with a **Play tour**, and an era dossier
carrying the span, capitals, zones, three exam insights, and how many pins in this
atlas belong to that era — choosing an era draws exactly those pins. The track
scrolls on its own, so walking 25 eras never shifts the map.

Eras: Indus Valley · Vedic · Mahajanapadas · Mauryan · Post-Mauryan · Kushans &
Shakas · Sangam · Gupta · Harsha · Pallavas & Chalukyas · Chola · Rajput kingdoms ·
Delhi Sultanate · Vijayanagara & Bahmani · Mughal · Maratha · European companies ·
Company rule · 1857 & Crown rule · Moderates · Gandhian mass movements · Freedom &
Partition · State formation · Liberalisation · Contemporary India.

Five eras carry pins (IVC 25, Mahajanapadas 40, Mauryan 31, Harsha 21, Mughal 9 — the
six collections in `data/history/sites.json`); the other twenty are the chronology
alone, and the dossier says so rather than pretending otherwise.

## Not built, and what each needs

| Report capability | Why it is not here | What it would take |
|---|---|---|
| 34 Explore layers | This atlas already exposes **62** layer switches — more than the reference site — so this is not a gap | — |
| 55 Economy maps | Each map needs a sourced state-wise table; the reference site's 55 come from ICAR/ISFR/GSI tables it does not publish as data | A per-indicator data acquisition pass: data.gov.in and the ministry yearbooks, one table per map, with vintage and licence recorded |
| 4K PNG export | The export draws a composed sheet (title, legend, scale bar, north arrow) at the map canvas size | A `pixelRatio` option on the map capture plus a larger composed canvas — a contained change to `export.js`, not a data question |
| 13 exam presets | Nine India presets ship; the report's eight world presets are layer bundles | Data: one `presets` block in `data/world/extra-meta.json` and a row of chips in the world drawer |
| 24 Admin-1 nations | **Built** (above) | — |
| 25-era timeline | **Built** (above) | — |

## Validation

    python3 scripts/build-admin1.py /path/ne_10m_admin_1_states_provinces.geojson   # 24 nations, 3.8 MB
    python3 scripts/build-eras.py                                                    # 25 eras
    python3 scripts/audit-data.py     # 15 checks, 0 failures
    python3 scripts/audit-counts.py   # 41 counts match the data
    node scripts/validate.mjs         # 15 checks, 0 errors

Both features were driven in a headless browser: the nation grid renders 24 chips with
their division counts, India draws 36 divisions and Türkiye 81 with labels and hover;
the timeline opens on the Indus Valley, the Play tour steps, and choosing the Mughal
era renders its dossier and draws the 9 Sikh-collection pins.

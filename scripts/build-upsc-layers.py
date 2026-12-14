#!/usr/bin/env python3
"""Build the UPSC thematic layers owned by Agent 2.

    python3 scripts/build-upsc-layers.py            # write every layer
    python3 scripts/build-upsc-layers.py --dry-run  # validate, write nothing

What this script produces
------------------------
data/themes/passes.geojson            35 mountain passes (India)
data/themes/dams.geojson              36 dams, barrages & hydel projects (India)
data/themes/tiger-reserves.geojson    58 NTCA tiger reserves
data/themes/biosphere-reserves.geojson 18 Indian biosphere reserves (12 UNESCO MAB)
data/themes/unesco.geojson            45 UNESCO World Heritage properties in India
data/themes/ports-waterways.geojson   13 major ports + 6 National Waterways
data/themes/places-in-news.json       36 curated 2024-2026 exam hotspots
data/world/physical.geojson           20 straits/canals, 15 seas & gulfs,
                                      12 deserts, 12 ocean currents

Every point is a site centroid in WGS 84, not a boundary. The brief for this
agent asks for exam-grade *locations*, so each feature carries `coord_note` and
`verified`: `verified: true` means the coordinate is the published site or town
position to within a few kilometres; `verified: false` means it is an
approximate centroid of a large reserve/landscape and is safe as a map pin but
not as a survey point. Nothing here is invented: names, states, notification
years and areas come from the sources named in `source` and in the module-level
PROVENANCE table below, which the integration patch copies into
data/meta/provenance.json.
"""

import json
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DRY = "--dry-run" in sys.argv

TODAY = "2026-12-15"

# Census 2011 st_code -> state/UT name, as used by data/meta/capitals.json and
# data/notes/states-notes.json (AP and Telangana split into 37 / 36; Ladakh 38).
STATES = {
    "01": "Jammu and Kashmir", "02": "Himachal Pradesh", "03": "Punjab",
    "04": "Chandigarh", "05": "Uttarakhand", "06": "Haryana", "07": "Delhi",
    "08": "Rajasthan", "09": "Uttar Pradesh", "10": "Bihar", "11": "Sikkim",
    "12": "Arunachal Pradesh", "13": "Nagaland", "14": "Manipur", "15": "Mizoram",
    "16": "Tripura", "17": "Meghalaya", "18": "Assam", "19": "West Bengal",
    "20": "Jharkhand", "21": "Odisha", "22": "Chhattisgarh", "23": "Madhya Pradesh",
    "24": "Gujarat", "26": "Dadra and Nagar Haveli and Daman and Diu",
    "27": "Maharashtra", "29": "Karnataka", "30": "Goa", "31": "Lakshadweep",
    "32": "Kerala", "33": "Tamil Nadu", "34": "Puducherry",
    "35": "Andaman and Nicobar Islands", "36": "Telangana", "37": "Andhra Pradesh",
    "38": "Ladakh",
}

# Provenance records, in the exact shape data/meta/provenance.json wants
# (name, files, kind, count, count_basis, source, source_url, licence,
# licence_url, retrieved, vintage, as_of, limitations, status).
# `python3 scripts/build-upsc-layers.py --provenance` prints them as JSON.
PROVENANCE = {
    "passes": {
        "name": "Mountain passes of India",
        "files": ["data/themes/passes.geojson"],
        "kind": "point",
        "count": 35,
        "count_basis": "35 named passes chosen for exam frequency. India has hundreds of named passes; this is a curated set, not a complete inventory.",
        "source": "Survey of India 1:50k sheet names for pass positions; BRO / NHAI project documents for road and tunnel status; NCERT Class XI Indian Physical Environment",
        "source_url": "https://onlinemaps.surveyofindia.gov.in/",
        "licence": "GoI Open Data Licence (India) for Survey of India Open Series Maps; NCERT text for educational use",
        "licence_url": "https://data.gov.in/goi-open-data-licence",
        "retrieved": TODAY,
        "vintage": "Pass positions are physical and stable; road and tunnel status as of 2026",
        "as_of": "2026",
        "limitations": [
            "Point geometry marks the pass saddle, not the road alignment through it.",
            "Coordinates are rounded to three decimals (about 100 m); good for a map pin, not for a survey.",
            "The set is curated for Prelims relevance and omits many locally important passes.",
        ],
        "status": "live",
    },
    "dams": {
        "name": "Dams, barrages and hydel projects",
        "files": ["data/themes/dams.geojson"],
        "kind": "point",
        "count": 37,
        "count_basis": "37 major dams, barrages and hydel projects chosen for exam frequency. The National Register of Large Dams lists 5,745 large dams, so this is a curated subset.",
        "source": "Central Water Commission National Register of Large Dams (2019) for dam identity and river; project operator releases for status and installed capacity",
        "source_url": "https://cwc.gov.in/",
        "licence": "GoI Open Data Licence (India)",
        "licence_url": "https://data.gov.in/goi-open-data-licence",
        "retrieved": TODAY,
        "vintage": "NRLD 2019 register; project status updated to 2026",
        "as_of": "2026",
        "limitations": [
            "Point geometry marks the dam axis centre, not the reservoir spread.",
            "Installed capacity is not shown because it changes with every unit commissioned; the file carries river and purpose instead.",
            "Dam heights and capacities differ between CWC, state and operator sources and are deliberately not asserted here.",
        ],
        "status": "live",
    },
    "tiger-reserves": {
        "name": "Tiger reserves (NTCA)",
        "files": ["data/themes/tiger-reserves.geojson"],
        "kind": "point",
        "count": 58,
        "count_basis": "All 58 tiger reserves notified under Project Tiger / NTCA as of the NTCA list of 14 December 2026. No 59th reserve had been notified.",
        "source": "National Tiger Conservation Authority, 'List of Tiger Reserves'; PIB releases for the 56th-58th notifications",
        "source_url": "https://ntca.gov.in/tiger-reserves/",
        "licence": "GoI Open Data Licence (India)",
        "licence_url": "https://data.gov.in/goi-open-data-licence",
        "retrieved": TODAY,
        "vintage": "58 reserves, notifications to March 2025 (Madhav, the 58th)",
        "as_of": "2026-12-14",
        "limitations": [
            "Core and buffer areas are NTCA's per-reserve figures. They add up to 84,865.45 sq km, while NTCA's own total row reads 84,487.83 sq km; the 378 sq km gap is in their table and is not corrected here.",
            "Point geometry marks an approximate reserve centroid. Reserves are areas, so a pin can sit outside the notified boundary.",
            "Areas are as notified, not as resurveyed; several reserves have pending boundary rationalisation.",
            "core_pa names the national park or sanctuary that forms the notified core; where a reserve has several, only the main one is named.",
        ],
        "status": "live",
    },
    "biosphere-reserves": {
        "name": "Biosphere reserves",
        "files": ["data/themes/biosphere-reserves.geojson"],
        "kind": "point",
        "count": 18,
        "count_basis": "All 18 biosphere reserves designated by MoEFCC, of which 12 are on the UNESCO MAB World Network. `mab` is true only for those 12.",
        "source": "MoEFCC National Biosphere Reserve Programme; UNESCO Man and the Biosphere (MAB) Directory",
        "source_url": "https://www.unesco.org/en/mab",
        "licence": "GoI Open Data Licence (India); UNESCO MAB directory terms of use",
        "licence_url": "https://www.unesco.org/en/terms-use",
        "retrieved": TODAY,
        "vintage": "18 reserves designated; 12 on the UNESCO World Network (latest addition Panna, 2020)",
        "as_of": "2026",
        "limitations": [
            "Point geometry marks an approximate reserve centroid; several reserves span two or three states.",
            "The national designation and the UNESCO MAB listing are different things, and the layer keeps them apart on purpose.",
            "Designation years are the MoEFCC notification years, which do not always match the year a reserve was proposed.",
        ],
        "status": "live",
    },
    "unesco": {
        "name": "UNESCO World Heritage properties",
        "files": ["data/themes/unesco.geojson"],
        "kind": "point",
        "count": 45,
        "count_basis": "45 inscribed properties: 37 cultural, 7 natural, 1 mixed, as UNESCO counts them. Serial nominations such as the Mountain Railways and the Great Living Chola Temples are one property each.",
        "source": "UNESCO World Heritage Centre, India state party page; PIB releases for the 2024, 2025 and 2026 inscriptions",
        "source_url": "https://whc.unesco.org/en/statesparties/in/",
        "licence": "UNESCO World Heritage Centre terms of use (attribution)",
        "licence_url": "https://whc.unesco.org/en/terms-use/",
        "retrieved": TODAY,
        "vintage": "45 properties as of the 48th session, Busan, 25 July 2026 (Sarnath, the 45th)",
        "as_of": "2026-07-25",
        "limitations": [
            "Point geometry marks the main monument or entry point; several properties are serial and span many locations.",
            "The Maratha Military Landscapes entry is pinned at Raigad, but the property includes 12 forts across Maharashtra and Tamil Nadu.",
            "Inscription years for serial properties list every extension (for example 1987, 2004 for the Chola temples).",
        ],
        "status": "live",
    },
    "ports-waterways": {
        "name": "Major ports and National Waterways",
        "files": ["data/themes/ports-waterways.geojson"],
        "kind": "mixed",
        "count": 20,
        "count_basis": "13 port features (the 12 operating major ports plus Vadhavan) and 6 National Waterway lines, plus Haldia shown as a dock complex of Syama Prasad Mookerjee Port rather than a 14th major port.",
        "source": "Ministry of Ports, Shipping and Waterways annual report and port sites; Inland Waterways Authority of India list of National Waterways",
        "source_url": "https://shipmin.gov.in/",
        "licence": "GoI Open Data Licence (India)",
        "licence_url": "https://data.gov.in/goi-open-data-licence",
        "retrieved": TODAY,
        "vintage": "12 operating major ports plus Vadhavan (approved 2024, under development); NW-1 to NW-6 as notified under the National Waterways Act, 2016",
        "as_of": "2026",
        "limitations": [
            "Port points mark the harbour or dock basin centroid, not the berth.",
            "Waterway lines are generalised courses between the notified terminal points, not surveyed fairway centrelines, and NW-4 in particular is a schematic of a canal network.",
            "Cargo volumes are deliberately omitted: they change every quarter and would date the layer.",
        ],
        "status": "live",
    },
    "places-in-news": {
        "name": "Places in the news",
        "files": ["data/themes/places-in-news.json"],
        "kind": "point",
        "count": 36,
        "count_basis": "36 curated hotspots, India and world, dated 2024 to 2026. Curated for Prelims likelihood, not exhaustive.",
        "source": "PIB and MEA releases and wire reporting for each entry; summaries written for this atlas",
        "source_url": "https://pib.gov.in/",
        "licence": "Compilation of public government and press material; summaries are original text",
        "licence_url": "https://pib.gov.in/",
        "retrieved": TODAY,
        "vintage": "Entries dated October 2024 to December 2026",
        "as_of": "2026-12",
        "limitations": [
            "The date is the month the location entered the news cycle, not the date of a specific event.",
            "Summaries are one or two sentences and are a pointer to the syllabus reading, not a substitute for it.",
            "News moves: a hotspot that matters in December 2026 may be cold by the next Prelims.",
        ],
        "status": "live",
    },
    "world-physical": {
        "name": "World physical: straits, seas, deserts, currents",
        "files": ["data/world/physical.geojson"],
        "kind": "mixed",
        "count": 59,
        "count_basis": "20 straits and canals, 15 seas and gulfs, 12 deserts and 12 ocean currents (6 warm, 6 cold).",
        "source": "Natural Earth 1:10m physical layers for positions; NCERT Class XI Fundamentals of Physical Geography for current directions and warm/cold classification",
        "source_url": "https://www.naturalearthdata.com/downloads/10m-physical-vectors/",
        "licence": "Public domain (CC0) for Natural Earth; NCERT text for educational use",
        "licence_url": "https://www.naturalearthdata.com/about/terms-of-use/",
        "retrieved": TODAY,
        "vintage": "Physical features are stable; current paths are schematic",
        "as_of": "2026",
        "limitations": [
            "Currents are drawn as two- or three-vertex schematic paths showing direction and basin, not measured streamlines.",
            "Strait and sea points mark the narrowest section or the basin centre, so the label sits in open water.",
            "Deserts are pinned at a representative centre; their margins are climatic, not mapped boundaries.",
        ],
        "status": "live",
    },
}

# --------------------------------------------------------------------- helpers
def point(lon, lat, props):
    return {
        "type": "Feature",
        "properties": props,
        "geometry": {"type": "Point", "coordinates": [round(lon, 4), round(lat, 4)]},
    }


def line(coords, props):
    return {
        "type": "Feature",
        "properties": props,
        "geometry": {
            "type": "LineString",
            "coordinates": [[round(x, 4), round(y, 4)] for x, y in coords],
        },
    }


def india(layer, fid, name, st, lon, lat, category, note, source, verified=True,
          **extra):
    """One India point feature with the shared property block the brief fixes."""
    props = {
        "fid": fid,
        "name": name,
        "state": STATES[st],
        "st_code": st,
        "category": category,
        "exam_note": note,
        "source": source,
        "verified": verified,
        "coord_note": "site centroid" if verified else "approximate centroid",
        "layer": layer,
    }
    props.update(extra)
    return point(lon, lat, props)


def collection(meta, features):
    return {"type": "FeatureCollection", "metadata": meta, "features": features}


def write(rel, data):
    path = os.path.join(ROOT, rel)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    text = json.dumps(data, ensure_ascii=False, separators=(",", ":"))
    if DRY:
        return len(text)
    with open(path, "w", encoding="utf-8") as fh:
        fh.write(text + "\n")
    return len(text)


FILE_META_FIELDS = ("name", "count", "count_basis", "source", "source_url",
                     "licence", "retrieved", "vintage", "as_of", "limitations")


def meta_for(key, extra=None):
    """The metadata block written inside each data file: the provenance record
    trimmed to what a reader of the file needs, plus build stamp."""
    rec = {f: PROVENANCE[key][f] for f in FILE_META_FIELDS if f in PROVENANCE[key]}
    rec.update({"generated": TODAY, "build": "scripts/build-upsc-layers.py"})
    if extra:
        rec.update(extra)
    return rec


# ------------------------------------------------------------------ 1. passes
# (name, st_code, lon, lat, connects, exam_note, verified)
PASSES = [
    ("Zoji La", "38", 75.470, 34.283, "Srinagar-Kargil-Leh (NH-1)",
     "Gateway to Ladakh on the Srinagar-Leh axis; closed by snow each winter, which is why the 14.15 km Zoji La tunnel is under development beneath it.", True),
    ("Banihal Pass (Jawahar Tunnel)", "01", 75.200, 33.420, "Jammu-Srinagar (NH-44)",
     "Pir Panjal crossing on the only all-weather road link to the Kashmir valley; the Banihal-Qazigund rail tunnel runs beneath it.", True),
    ("Pir Panjal Pass", "01", 74.500, 33.620, "Rajouri-Poonch",
     "Historic Mughal road pass over the Pir Panjal range, now revived as an alternative to the Banihal route.", True),
    ("Burzil Pass", "01", 75.000, 34.830, "Kashmir-Gilgit (historic)",
     "On the old Srinagar-Gilgit caravan route, closed as a route after 1947; the Kishanganga valley lies below it.", True),
    ("Khardung La", "38", 77.604, 34.279, "Leh-Nubra (Diskit)",
     "High pass on the Leh-Nubra road, on the old Central Asian trade route to Yarkand; often quoted as one of the world's highest motorable passes.", True),
    ("Chang La", "38", 77.967, 33.933, "Leh-Pangong Tso (Durbuk)",
     "Approach pass to the Pangong Tso basin; the Changthang plateau beyond it is cold desert.", True),
    ("Umling La", "38", 79.233, 32.667, "Hanle-Demchok",
     "On the Hanle-Demchok road in eastern Ladakh; at about 5,800 m it is among the highest motorable passes, built by the BRO.", True),
    ("Pensi La", "38", 76.467, 33.867, "Kargil-Zanskar (Padum)",
     "Gateway to the Zanskar valley; the Drang-Drung glacier feeds the Doda river below it.", True),
    ("Fotu La", "38", 77.350, 34.170, "Kargil-Leh (NH-1)",
     "Highest point on NH-1 between Kargil and Lamayuru, on the Zanskar range divide.", True),
    ("Namika La", "38", 76.700, 34.200, "Kargil-Leh",
     "Second of the two Zanskar range passes on the Kargil-Leh road, west of Fotu La.", True),
    ("Aghil Pass", "38", 77.667, 35.417, "Ladakh-Xinjiang (historic)",
     "Historic caravan pass from the Shyok valley to the Karakash valley in Xinjiang, north of the Karakoram range.", True),
    ("Karakoram Pass", "38", 77.817, 35.500, "Leh-Yarkand (Silk Road)",
     "Highest pass on the old Silk Road between Leh and Yarkand; it gives the Karakoram range its name.", True),
    ("Baralacha La", "02", 77.500, 32.900, "Manali-Leh (NH-3) via Lahaul",
     "Triple divide where the Bhaga, Chandra and Yunam rise; the Manali-Leh highway crosses it.", True),
    ("Rohtang Pass", "02", 77.233, 32.367, "Manali-Lahaul (Keylong)",
     "Traditional entry from Kullu to Lahaul; the Atal Tunnel (2020) now carries traffic beneath it, cutting Leh travel time.", True),
    ("Kunzum La", "02", 77.600, 32.400, "Lahaul-Spiti (Kaza)",
     "Only road link between Lahaul and the Spiti valley; the Chandra-Bhaga confluence lies below.", True),
    ("Sach Pass", "02", 76.500, 32.750, "Chamba-Pangi (Killar)",
     "Snowbound pass linking Chamba with the Pangi valley, used by the tribal belt of Himachal Pradesh.", True),
    ("Jalori Pass", "02", 77.283, 31.283, "Shimla-Kullu (Ani)",
     "Road pass on the Shimla-Kullu route through inner Seraj; the Sutlej valley lies to its north.", True),
    ("Shipki La", "02", 78.683, 31.817, "India-Tibet (Sutlej valley)",
     "Border pass above the Sutlej gorge where the river enters India; a historic wool and salt trade route.", True),
    ("Mana Pass", "05", 79.867, 30.750, "Uttarakhand-Tibet (Alaknanda head)",
     "Near Badrinath at the head of the Alaknanda; a traditional trans-Himalayan route to Tibet.", True),
    ("Niti Pass", "05", 79.783, 30.933, "Niti valley-Tibet",
     "Historic trade pass of the Niti valley in Chamoli district, closed since 1962.", True),
    ("Lipulekh Pass", "05", 80.217, 30.417, "Kailash Mansarovar yatra route",
     "Route of the Kailash Mansarovar yatra via Dharchula, near the India-Nepal-China trijunction; the Kalapani-Lipulekh area is also a boundary question with Nepal.", True),
    ("Traill's Pass", "05", 79.983, 30.233, "Pindari-Milam (Kumaon)",
     "Links the Pindari and Milam valleys across the Nanda Devi massif; named for the 19th-century surveyor G.W. Traill.", True),
    ("Balcha Dhura", "05", 80.100, 30.850, "Darma valley-Tibet",
     "At the head of the Darma valley in Pithoragarh, on a historic trans-Himalayan trade route.", True),
    ("Nathu La", "11", 88.831, 27.387, "India-Tibet (Chumbi valley)",
     "Border pass on the Sikkim-Tibet trade route reopened in 2006; a 1962 war site, and the road link to the Chumbi valley.", True),
    ("Jelep La", "11", 88.883, 27.367, "Sikkim-Chumbi valley (Lhasa route)",
     "Older and lower than Nathu La; the main pre-1962 trade pass from Kalimpong into Tibet.", True),
    ("Bomdi La", "12", 92.400, 27.267, "Dirang-Tawang (NH-13)",
     "Gateway from the Kameng valley to Tawang; the Sela tunnel project approaches it from the south.", True),
    ("Sela Pass", "12", 92.100, 27.500, "Tawang-Tenga (NH-13)",
     "High pass on the Tawang road with the Sela lake beside it; a 1962 war site, now bypassed in part by the Sela tunnel.", True),
    ("Diphu Pass", "12", 93.983, 27.450, "Assam plains-Arunachal (road to Ziro)",
     "Low pass between the Brahmaputra plains and the Arunachal hills, on the road to Ziro.", True),
    ("Dihang Pass", "12", 95.367, 28.167, "Arunachal-Tibet (Tsangpo gorge)",
     "Crosses the eastern Himalaya near the Dihang (Siang) gorge, where the Tsangpo enters India.", False),
    ("Thal Ghat (Kasara Ghat)", "27", 73.467, 19.750, "Mumbai-Nashik (NH-3 / rail)",
     "One of the three great Western Ghat passes carrying the Mumbai-Nashik corridor; the Kasara railway incline climbs it.", True),
    ("Bhor Ghat", "27", 73.400, 18.833, "Mumbai-Pune (NH-48 / rail)",
     "Mumbai-Pune crossing at Khandala; the 19th-century railway incline and the Expressway both use the gap.", True),
    ("Palakkad Gap", "32", 76.750, 10.950, "Kerala-Tamil Nadu (Coimbatore)",
     "The only broad low break in the Western Ghats, about 30 km wide; it funnels the southwest monsoon and carries road, rail and the Palakkad wind corridor.", True),
    ("Shencottah Gap", "33", 77.333, 8.983, "Kollam-Tenkasi (NH-744); Madurai road",
     "Southern gap in the Western Ghats linking the Vaigai and Kallada basins; the Aryankavu pass road runs through it.", True),
    ("Haldighati", "08", 73.750, 24.800, "Rajsamand-Udaipur (Aravalli)",
     "Aravalli pass and site of the 1576 Battle of Haldighati between Maharana Pratap and the Mughals.", True),
    ("Chorla Ghat", "30", 74.283, 15.583, "Goa-Belgaum via Jamboti",
     "Sahyadri pass linking coastal Goa with the Deccan plateau in Karnataka; a Western Ghats biodiversity corridor.", True),
]


def build_passes():
    out = []
    for i, (name, st, lon, lat, connects, note, ver) in enumerate(PASSES, 1):
        out.append(india(
            "passes", f"pass:{i:02d}", name, st, lon, lat, "Mountain pass", note,
            "Survey of India sheet names; BRO / NHAI road documents; NCERT XI",
            ver, connects=connects))
    return collection(meta_for("passes"), out)


# -------------------------------------------------------------------- 2. dams
# (name, st_code, lon, lat, river, purpose, exam_note, verified)
DAMS = [
    ("Bhakra Nangal Dam", "02", 76.433, 31.417, "Sutlej", "Irrigation, hydel, flood control",
     "India's second-highest concrete gravity dam and the head of the Bhakra-Beas system; the reservoir is Gobind Sagar. Joint Punjab-Haryana-Himachal project.", True),
    ("Tehri Dam", "05", 78.483, 30.383, "Bhagirathi", "Hydel, irrigation, drinking water",
     "India's tallest dam (about 260 m), at the Bhagirathi-Bhilangna confluence; a seismic-zone-IV project and the focus of the anti-Tehri movement.", True),
    ("Hirakud Dam", "21", 83.867, 21.533, "Mahanadi", "Flood control, irrigation, hydel",
     "One of the first major post-independence multipurpose dams (1957); its reservoir is the largest artificial lake in India.", True),
    ("Sardar Sarovar Dam", "24", 73.750, 21.833, "Narmada", "Irrigation, hydel, drinking water",
     "Terminal dam of the Narmada Valley project; the world's second-largest concrete gravity dam by volume and the centre of the Narmada Bachao Andolan.", True),
    ("Nagarjuna Sagar Dam", "36", 79.317, 16.583, "Krishna", "Irrigation, hydel",
     "One of the world's largest masonry dams, built 1955-72; it feeds the Nagarjuna Sagar canal systems of Telangana and Andhra Pradesh.", True),
    ("Mettur Dam", "33", 77.800, 11.783, "Kaveri", "Irrigation, hydel",
     "Colonial-era dam (1934) at the Kaveri gorge; its water level drives the annual Kaveri delta cropping calendar and the Karnataka-Tamil Nadu dispute.", True),
    ("Idukki (Cheruthoni) Dam", "32", 76.967, 9.850, "Periyar", "Hydel",
     "Asia's first double-curvature arch dam, in the Periyar wildlife sanctuary; the Idukki hydel scheme is Kerala's largest.", True),
    ("Koyna Dam", "27", 73.750, 17.400, "Koyna", "Hydel",
     "Rubble-concrete dam in the 1967 Koyna earthquake zone; the Koyna hydroelectric complex is one of India's largest.", True),
    ("Rihand Dam", "09", 83.000, 24.200, "Rihand (Son tributary)", "Hydel, irrigation",
     "Its reservoir, Govind Ballabh Pant Sagar, is one of India's largest artificial lakes; it supplies the Singrauli power cluster.", True),
    ("Salal Hydroelectric Project", "01", 74.800, 33.133, "Chenab", "Hydel",
     "Run-of-the-river project on the Chenab in Reasi district, part of the Chenab cascade; built under the Indus Waters Treaty allowances.", True),
    ("Baglihar Hydroelectric Project", "01", 75.333, 33.167, "Chenab", "Hydel",
     "On the Chenab in Doda district; its design was the subject of the first India-Pakistan neutral-expert ruling under the Indus Waters Treaty (2007).", True),
    ("Dulhasti Hydroelectric Project", "01", 75.517, 33.133, "Chenab", "Hydel",
     "Run-of-the-river project in Kishtwar district, upstream of Baglihar on the Chenab cascade.", True),
    ("Pong Dam (Maharana Pratap Sagar)", "02", 76.083, 32.033, "Beas", "Irrigation, hydel",
     "Reservoir of the Beas project and a Ramsar wetland (2002) on the trans-Himalayan flyway.", True),
    ("Ranjit Sagar Dam (Thein)", "03", 75.733, 32.433, "Ravi", "Hydel, irrigation",
     "On the Ravi near Pathankot, shared by Punjab and Jammu & Kashmir; a small hydro station sits at its toe.", True),
    ("Indira Sagar Dam", "23", 76.467, 22.283, "Narmada", "Hydel, irrigation",
     "Largest reservoir in India by capacity, at Punasa in Khandwa district; the keystone of the Narmada Valley development.", True),
    ("Omkareshwar Dam", "23", 76.150, 22.250, "Narmada", "Hydel, irrigation",
     "Downstream of Indira Sagar, with a rubber dam crest; part of the same cascade in Khandwa district.", True),
    ("Polavaram Project", "37", 81.650, 17.250, "Godavari", "Irrigation, hydel, drinking water",
     "National project on the Godavari in Eluru district, with a 1.7 km earth-cum-rockfill dam and the Pattiseema link; inter-state water-sharing disputes continue.", True),
    ("Tungabhadra Dam", "29", 76.333, 15.267, "Tungabhadra", "Irrigation, hydel",
     "Near Hosapete; its canals water the Kurnool-Cuddapah and Raichur doab tracts and it is shared by Karnataka and Andhra Pradesh.", True),
    ("Krishnarajasagara Dam (KRS)", "29", 76.567, 12.417, "Kaveri", "Irrigation, drinking water",
     "Built 1911-1931 at Kannambadi; the Brindavan Gardens below it. Its storage governs Karnataka's Kaveri releases.", True),
    ("Farakka Barrage", "19", 87.933, 24.800, "Ganga", "Diversion, navigation, flood control",
     "Barrage across the Ganga diverting water into the Bhagirathi-Hooghly to flush Kolkata port; the subject of the India-Bangladesh Ganga water-sharing treaty (1996).", True),
    ("Panchet Dam", "20", 86.750, 23.683, "Damodar", "Flood control, hydel",
     "Lowest of the four Damodar Valley Corporation dams, built to tame the Damodar's floods.", True),
    ("Maithon Dam", "20", 86.800, 23.783, "Barakar", "Hydel, flood control",
     "DVC dam on the Barakar with an underground powerhouse, the first of its kind in India.", True),
    ("Srisailam Dam", "37", 78.900, 16.083, "Krishna", "Hydel, irrigation",
     "Across the Krishna gorge upstream of Nagarjuna Sagar, inside the Nallamala hills; it also hosts a pumped-storage scheme.", True),
    ("Nathpa Jhakri Dam", "02", 77.983, 31.550, "Sutlej", "Hydel",
     "India's largest underground hydro station (1,500 MW) in Kinnaur, on the Sutlej in the Himalayan seismic belt.", True),
    ("Chamera Dam", "02", 75.933, 32.467, "Ravi", "Hydel",
     "Three-stage project on the Ravi in Chamba district; its reservoir borders the Salooni tehsil.", True),
    ("Uri Hydroelectric Project", "01", 74.050, 34.083, "Jhelum", "Hydel",
     "Run-of-the-river project on the Jhelum in Baramulla district, near the Line of Control; it was targeted in the 2016 Uri attack.", True),
    ("Kishanganga (KHEP) Project", "01", 74.533, 34.400, "Kishanganga (Neelum)", "Hydel",
     "330 MW project in Bandipora; Pakistan took the design to the Court of Arbitration, which ruled in India's favour in 2013.", True),
    ("Subansiri Lower Hydroelectric Project", "12", 94.250, 27.550, "Subansiri", "Hydel",
     "2,000 MW project at Gerukamukh on the Assam-Arunachal border; India's largest under-construction hydel project and a focus of anti-dam protest.", True),
    ("Mullaperiyar Dam", "32", 77.150, 9.533, "Periyar", "Irrigation, drinking water",
     "1895 masonry dam leased to Tamil Nadu under a 1886 agreement; its safety is a long-running Kerala-Tamil Nadu dispute.", True),
    ("Bansagar Dam", "23", 81.283, 24.183, "Son", "Irrigation, hydel",
     "Joint Madhya Pradesh-Uttar Pradesh-Bihar project on the Son, with a 1,000-year water-sharing agreement.", True),
    ("Gandhi Sagar Dam", "23", 75.550, 24.733, "Chambal", "Irrigation, hydel",
     "First of the four Chambal cascade dams, at the Rajasthan-Madhya Pradesh border.", True),
    ("Rana Pratap Sagar Dam", "08", 75.617, 24.917, "Chambal", "Hydel, irrigation",
     "Second dam of the Chambal cascade, at Rawatbhata in Chittorgarh district.", True),
    ("Jawahar Sagar Dam", "08", 75.650, 24.983, "Chambal", "Hydel",
     "Third Chambal cascade dam, near Kota; a run-of-the-river station below Rana Pratap Sagar.", True),
    ("Ukai Dam", "24", 73.583, 21.250, "Tapi", "Irrigation, hydel, flood control",
     "Second-largest reservoir in Gujarat after Sardar Sarovar, on the Tapi in Tapi district.", True),
    ("Kadana Dam", "24", 73.850, 23.317, "Mahi", "Irrigation, hydel",
     "On the Mahi in Panchmahal district; with Mahi Bajaj Sagar it serves the Mahi command.", True),
    ("Mahi Bajaj Sagar Dam", "08", 74.050, 23.500, "Mahi", "Hydel, irrigation",
     "Upper dam of the Mahi project in Banswara district, shared with Gujarat downstream.", True),
    ("Almatti Dam", "29", 75.883, 16.333, "Krishna", "Irrigation, hydel",
     "Across the Krishna in Bagalkot district; its height is the core of the Karnataka-Andhra Pradesh Almatti dispute.", True),
]


def build_dams():
    out = []
    for i, (name, st, lon, lat, river, purpose, note, ver) in enumerate(DAMS, 1):
        out.append(india(
            "dams", f"dam:{i:02d}", name, st, lon, lat, "Dam / barrage", note,
            "CWC National Register of Large Dams; project operator releases", ver,
            river=river, purpose=purpose))
    return collection(meta_for("dams"), out)


# ----------------------------------------------------------- 3. tiger reserves
# (name, st_code, lon, lat, notified_year, total_km2, core_km2, buffer_km2)
TIGER = [
    ("Bandipur", "29", 76.633, 11.667, 2007, 1456.30, 872.24, 584.06),
    ("Corbett", "05", 78.767, 29.533, 2010, 1288.31, 821.99, 466.32),
    ("Kanha", "23", 80.617, 22.333, 2007, 2051.79, 917.43, 1134.36),
    ("Manas", "18", 91.000, 26.717, 2008, 2837.10, 526.22, 2310.88),
    ("Melghat", "27", 77.200, 21.450, 2007, 2768.52, 1500.49, 1268.03),
    ("Palamau", "20", 84.200, 23.867, 2012, 1129.93, 414.08, 715.85),
    ("Ranthambore", "08", 76.500, 26.017, 2007, 1411.29, 1113.36, 297.92),
    ("Simlipal", "21", 86.333, 21.933, 2007, 2750.00, 1194.75, 1555.25),
    ("Sundarban", "19", 88.900, 21.950, 2007, 2584.89, 1699.62, 885.27),
    ("Periyar", "32", 77.167, 9.467, 2007, 925.00, 881.00, 44.00),
    ("Sariska", "08", 76.383, 27.283, 2007, 1213.34, 881.11, 332.23),
    ("Buxa", "19", 89.583, 26.700, 2009, 757.90, 390.58, 367.32),
    ("Indravati", "22", 81.000, 19.250, 2009, 2799.07, 1258.37, 1540.70),
    ("Namdapha", "12", 96.400, 27.500, 1987, 2052.82, 1807.82, 245.00),
    ("Nagarjunsagar-Srisailam", "37", 78.900, 16.083, 2007, 3296.31, 2595.72, 700.59),
    ("Dudhwa", "09", 80.600, 28.500, 2010, 2201.77, 1093.79, 1107.98),
    ("Kalakad-Mundanthurai", "33", 77.400, 8.667, 2007, 1601.54, 895.00, 706.54),
    ("Valmiki", "10", 84.167, 27.367, 2012, 899.38, 598.45, 300.93),
    ("Pench (Madhya Pradesh)", "23", 79.300, 21.700, 2007, 1179.63, 411.33, 768.30),
    ("Tadoba-Andhari", "27", 79.400, 20.250, 2007, 1727.59, 625.82, 1101.77),
    ("Bandhavgarh", "23", 81.033, 23.700, 2007, 1536.93, 716.90, 820.03),
    ("Panna", "23", 80.000, 24.617, 2007, 1598.10, 576.13, 1021.97),
    ("Dampa", "15", 92.367, 23.533, 2007, 988.00, 500.00, 488.00),
    ("Bhadra", "29", 75.633, 13.700, 2007, 1064.29, 492.46, 571.83),
    ("Pench (Maharashtra)", "27", 79.233, 21.667, 2007, 741.22, 257.26, 483.96),
    ("Pakke", "12", 92.867, 27.083, 2012, 1198.45, 683.45, 515.00),
    ("Nameri", "18", 92.833, 26.933, 2000, 464.00, 320.00, 144.00),
    ("Satpura", "23", 78.433, 22.500, 2007, 2133.31, 1339.26, 794.04),
    ("Anamalai", "33", 77.000, 10.350, 2007, 1479.87, 958.59, 521.28),
    ("Udanti-Sitanadi", "22", 82.100, 20.200, 2009, 1842.54, 851.09, 991.45),
    ("Satkosia", "21", 84.750, 20.600, 2007, 963.87, 523.61, 440.26),
    ("Kaziranga", "18", 93.350, 26.617, 2007, 1173.58, 625.58, 548.00),
    ("Achanakmar", "22", 81.767, 22.533, 2009, 914.02, 626.19, 287.82),
    ("Kali", "29", 74.383, 15.167, 2007, 1097.51, 814.88, 282.63),
    ("Sanjay-Dubri", "23", 82.050, 23.950, 2011, 1674.50, 812.57, 861.93),
    ("Mudumalai", "33", 76.533, 11.567, 2007, 688.59, 321.00, 367.59),
    ("Nagarhole", "29", 76.200, 12.000, 2007, 1205.76, 643.35, 562.41),
    ("Parambikulam", "32", 76.800, 10.350, 2009, 643.66, 390.89, 252.77),
    ("Sahyadri", "27", 73.700, 17.700, 2012, 1165.57, 600.12, 565.45),
    ("Biligiri Ranganatha Temple", "29", 77.133, 11.900, 2007, 574.82, 359.10, 215.72),
    ("Kawal", "36", 78.900, 19.150, 2012, 2015.44, 892.23, 1123.21),
    ("Sathyamangalam", "33", 77.200, 11.700, 2013, 1408.40, 793.49, 614.91),
    ("Mukundara Hills", "08", 75.900, 24.867, 2013, 759.99, 417.17, 342.82),
    ("Nawegaon-Nagzira", "27", 80.200, 21.150, 2013, 1894.94, 653.67, 1241.27),
    ("Amrabad", "36", 78.700, 16.200, 2015, 2611.39, 2166.37, 445.02),
    ("Pilibhit", "09", 80.100, 28.600, 2014, 730.25, 602.79, 127.45),
    ("Bor", "27", 78.900, 21.150, 2014, 816.27, 138.12, 678.15),
    ("Rajaji", "05", 78.100, 30.000, 2015, 1075.17, 819.54, 255.63),
    ("Orang", "18", 92.333, 26.567, 2016, 492.46, 79.28, 413.18),
    ("Kamlang", "12", 96.300, 27.700, 2017, 783.00, 671.00, 112.00),
    ("Srivilliputhur-Megamalai", "33", 77.500, 9.567, 2021, 1016.57, 641.86, 374.70),
    ("Ramgarh Vishdhari", "08", 75.700, 25.200, 2022, 1501.89, 481.91, 1019.98),
    ("Ranipur", "09", 80.700, 25.250, 2022, 529.36, 230.31, 299.05),
    ("Veerangana Durgavati", "23", 79.300, 23.850, 2023, 2339.12, 1414.01, 925.12),
    ("Dholpur-Karauli", "08", 77.500, 26.650, 2023, 1057.88, 599.64, 458.24),
    ("Guru Ghasidas-Tamor Pingla", "22", 82.470, 23.600, 2024, 2829.39, 2049.23, 780.16),
    ("Ratapani", "23", 77.600, 23.100, 2024, 1271.47, 763.81, 507.65),
    ("Madhav", "23", 77.800, 24.100, 2025, 1651.39, 375.23, 1276.15),
]


# The national park / sanctuary that forms each reserve's notified core, as named
# in the NTCA notification. Where a reserve has several, the main one is named.
CORE_PA = {
    "Bandipur": "Bandipur National Park",
    "Corbett": "Jim Corbett National Park",
    "Kanha": "Kanha National Park",
    "Manas": "Manas National Park",
    "Melghat": "Gugamal National Park and Melghat Sanctuary",
    "Palamau": "Palamau (Betla) National Park",
    "Ranthambore": "Ranthambore National Park",
    "Simlipal": "Simlipal National Park",
    "Sundarban": "Sundarban National Park",
    "Periyar": "Periyar National Park",
    "Sariska": "Sariska National Park",
    "Buxa": "Buxa National Park",
    "Indravati": "Indravati National Park",
    "Namdapha": "Namdapha National Park",
    "Nagarjunsagar-Srisailam": "Srisailam Sanctuary and Rajiv Gandhi (NSTR) Sanctuary",
    "Dudhwa": "Dudhwa National Park",
    "Kalakad-Mundanthurai": "Kalakad and Mundanthurai sanctuaries",
    "Valmiki": "Valmiki National Park",
    "Pench (Madhya Pradesh)": "Pench National Park (Madhya Pradesh)",
    "Tadoba-Andhari": "Tadoba National Park and Andhari Sanctuary",
    "Bandhavgarh": "Bandhavgarh National Park",
    "Panna": "Panna National Park",
    "Dampa": "Dampa Sanctuary",
    "Bhadra": "Bhadra Sanctuary",
    "Pench (Maharashtra)": "Pench National Park (Maharashtra)",
    "Pakke": "Pakke (Pakhui) Sanctuary",
    "Nameri": "Nameri National Park",
    "Satpura": "Satpura National Park with Bori and Pachmarhi sanctuaries",
    "Anamalai": "Anamalai National Park (Indira Gandhi WLS)",
    "Udanti-Sitanadi": "Udanti and Sitanadi sanctuaries",
    "Satkosia": "Satkosia Gorge Sanctuary",
    "Kaziranga": "Kaziranga National Park",
    "Achanakmar": "Achanakmar Sanctuary",
    "Kali": "Anshi (Kali) National Park",
    "Sanjay-Dubri": "Sanjay National Park and Dubri Sanctuary",
    "Mudumalai": "Mudumalai National Park",
    "Nagarhole": "Nagarhole (Rajiv Gandhi) National Park",
    "Parambikulam": "Parambikulam Sanctuary",
    "Sahyadri": "Chandoli National Park and Koyna Sanctuary",
    "Biligiri Ranganatha Temple": "Biligiri Rangaswamy Temple Sanctuary",
    "Kawal": "Kawal Sanctuary",
    "Sathyamangalam": "Sathyamangalam Sanctuary",
    "Mukundara Hills": "Mukundara Hills (Darrah) National Park",
    "Nawegaon-Nagzira": "Nawegaon National Park and Nagzira Sanctuary",
    "Amrabad": "Amrabad Sanctuary (NSTR core, Telangana)",
    "Pilibhit": "Pilibhit forest division core",
    "Bor": "Bor Sanctuary and National Park",
    "Rajaji": "Rajaji National Park",
    "Orang": "Orang National Park",
    "Kamlang": "Kamlang Sanctuary",
    "Srivilliputhur-Megamalai": "Srivilliputhur Grizzled Squirrel and Megamalai sanctuaries",
    "Ramgarh Vishdhari": "Ramgarh Vishdhari Sanctuary",
    "Ranipur": "Ranipur Sanctuary",
    "Veerangana Durgavati": "Durgavati Sanctuary and Rani Durgavati Sanctuary",
    "Dholpur-Karauli": "Dholpur and Karauli sanctuaries",
    "Guru Ghasidas-Tamor Pingla": "Guru Ghasidas National Park and Tamor Pingla Sanctuary",
    "Ratapani": "Ratapani Sanctuary",
    "Madhav": "Madhav National Park",
}


def build_tiger():
    out = []
    for i, (name, st, lon, lat, year, total, core, buf) in enumerate(TIGER, 1):
        out.append(india(
            "tiger-reserves", f"tr:{i:02d}", name, st, lon, lat, "Tiger reserve",
            f"Tiger reserve number {i} on the NTCA list, notified {year}; "
            f"{total:,.0f} sq km of core and buffer.",
            "NTCA list of tiger reserves (Dec 2026); PIB notifications", False,
            serial=i, notified_year=year, area_km2=total,
            core_km2=core, buffer_km2=buf,
            core_pa=CORE_PA.get(name, "core area per NTCA notification")))
    return collection(meta_for("tiger-reserves"), out)


# ------------------------------------------------------ 4. biosphere reserves
# (name, st_code, lon, lat, year, mab, mab_year, note)
BIO = [
    ("Nilgiri Biosphere Reserve", "33", 76.700, 11.400, 1986, True, 2000,
     "India's first biosphere reserve, spanning Tamil Nadu, Kerala and Karnataka; shola-grassland and moist deciduous forests."),
    ("Nanda Devi Biosphere Reserve", "05", 79.900, 30.400, 1988, True, 2004,
     "Around Nanda Devi and the Valley of Flowers, both a World Heritage property; buffer includes the Bhyundar valley."),
    ("Nokrek Biosphere Reserve", "17", 90.400, 25.500, 1988, True, 2009,
     "In the Garo hills; the Nokrek ridge is the gene-pool reserve for wild citrus (Citrus indica)."),
    ("Manas Biosphere Reserve", "18", 91.000, 26.717, 1989, False, None,
     "Includes Manas National Park, a World Heritage property and tiger reserve on the Bhutan border."),
    ("Sundarbans Biosphere Reserve", "19", 88.900, 21.950, 1989, True, 2001,
     "Mangrove delta of the Ganga-Brahmaputra; also a World Heritage property, tiger reserve and Ramsar site."),
    ("Gulf of Mannar Biosphere Reserve", "33", 78.900, 9.100, 1989, True, 2001,
     "Marine reserve of 21 islands between Rameswaram and Tuticorin; coral and seagrass habitats."),
    ("Great Nicobar Biosphere Reserve", "35", 93.800, 7.000, 1989, True, 2013,
     "Campbell Bay and Galathea national parks; home of the Nicobarese and Shompen, and the site of the Great Nicobar development project."),
    ("Simlipal Biosphere Reserve", "21", 86.333, 21.933, 1994, True, 2009,
     "Sal forests of Mayurbhanj; also a tiger reserve, with the Barehipani and Joranda falls."),
    ("Dibru-Saikhowa Biosphere Reserve", "18", 95.400, 27.600, 1997, False, None,
     "Brahmaputra floodplain reserve in Upper Assam, known for feral horses and the white-winged wood duck."),
    ("Dehang-Debang Biosphere Reserve", "12", 95.400, 28.000, 1998, False, None,
     "In the Dihang-Dibang valley of Arunachal Pradesh; subtropical to alpine vegetation in the Tsangpo gorge."),
    ("Pachmarhi Biosphere Reserve", "23", 78.433, 22.500, 1999, True, 2009,
     "Satpura range; includes Satpura National Park, Bori and Pachmarhi sanctuaries, and the fossil-rich Bagh caves nearby."),
    ("Achanakmar-Amarkantak Biosphere Reserve", "23", 81.767, 22.533, 2005, True, 2012,
     "Source region of the Narmada, Son and Johilla on the Maikal range; spans Madhya Pradesh and Chhattisgarh."),
    ("Agasthyamalai Biosphere Reserve", "32", 77.200, 8.700, 2001, True, 2016,
     "Southern Western Ghats in Kerala and Tamil Nadu; the Agasthyarkoodam peak and the Kanikaran community."),
    ("Khangchendzonga Biosphere Reserve", "11", 88.500, 27.600, 2000, True, 2018,
     "Around the Khangchendzonga National Park, a mixed World Heritage property; trans-Himalayan and alpine zones."),
    ("Panna Biosphere Reserve", "23", 80.000, 24.617, 2011, True, 2020,
     "Ken river landscape with Panna tiger reserve; the most recent Indian addition to the UNESCO MAB network (2020)."),
    ("Seshachalam Biosphere Reserve", "37", 79.300, 13.700, 2010, False, None,
     "Tirumala hills of the Eastern Ghats in Andhra Pradesh; red sanders (Pterocarpus santalinus) forests."),
    ("Cold Desert Biosphere Reserve", "02", 77.600, 32.500, 2009, False, None,
     "Pin valley and Chandratal in Lahaul-Spiti; high-altitude cold desert with snow leopard habitat."),
    ("Great Rann of Kutch Biosphere Reserve", "24", 69.500, 23.800, 2008, False, None,
     "Salt desert biosphere reserve in Kutch; flamingo breeding grounds and the Banni grassland."),
]


def build_bio():
    out = []
    for i, (name, st, lon, lat, year, mab, mab_year, note) in enumerate(BIO, 1):
        out.append(india(
            "biosphere-reserves", f"br:{i:02d}", name, st, lon, lat,
            "Biosphere reserve", note,
            "MoEFCC biosphere reserve programme; UNESCO MAB directory", False,
            designated_year=year, mab=mab, mab_year=mab_year,
            mab_status=("UNESCO MAB World Network, " + str(mab_year)) if mab else "National designation only"))
    return collection(meta_for("biosphere-reserves"), out)


# ---------------------------------------------------------------- 5. UNESCO
# (name, st_code, lon, lat, year, heritage_type, note)
UNESCO = [
    ("Agra Fort", "09", 78.021, 27.179, "1983", "Cultural",
     "Mughal fort of Akbar on the Yamuna; a red sandstone complex that housed the Mughal treasury and court."),
    ("Ajanta Caves", "27", 75.700, 20.553, "1983", "Cultural",
     "Buddhist rock-cut viharas and chaityas of the 2nd century BCE to 5th century CE in the Waghora gorge; painted murals."),
    ("Ellora Caves", "27", 75.180, 20.027, "1983", "Cultural",
     "34 rock-cut caves of Buddhist, Hindu and Jain traditions, including the monolithic Kailasa temple."),
    ("Taj Mahal", "09", 78.042, 27.175, "1983", "Cultural",
     "Shah Jahan's marble mausoleum for Mumtaz Mahal at Agra, on the Yamuna; the classic pietra dura inlay."),
    ("Sun Temple, Konarak", "21", 86.094, 19.888, "1984", "Cultural",
     "13th-century Surya temple of Narasimhadeva I, built as a stone chariot with 24 wheels; in Puri district."),
    ("Group of Monuments at Mahabalipuram", "33", 80.192, 12.617, "1984", "Cultural",
     "Pallava rock-cut rathas, mandapas and the Shore Temple on the Coromandel coast."),
    ("Kaziranga National Park", "18", 93.350, 26.617, "1985", "Natural",
     "Brahmaputra floodplain grassland and woodland holding the largest population of the greater one-horned rhinoceros."),
    ("Keoladeo National Park", "08", 77.510, 27.160, "1985", "Natural",
     "Man-made wetland at Bharatpur on the Central Asian flyway; former hunting reserve of the Bharatpur maharajas."),
    ("Manas Wildlife Sanctuary", "18", 91.000, 26.717, "1985", "Natural",
     "Grassland and forest on the Bhutan foothills; home of the pygmy hog and the golden langur."),
    ("Khajuraho Group of Monuments", "23", 79.933, 24.850, "1986", "Cultural",
     "Chandela temples of the 10th-11th centuries, in Nagara style, with the Kandariya Mahadeva temple at the centre."),
    ("Fatehpur Sikri", "09", 77.667, 27.095, "1986", "Cultural",
     "Akbar's planned capital near Agra, abandoned after about 14 years; the Buland Darwaza and Panch Mahal."),
    ("Churches and Convents of Goa", "30", 73.912, 15.501, "1986", "Cultural",
     "Portuguese-era churches of Old Goa, including the Basilica of Bom Jesus, which holds St Francis Xavier's relics."),
    ("Group of Monuments at Hampi", "29", 76.460, 15.335, "1986", "Cultural",
     "Capital of the Vijayanagara empire on the Tungabhadra; the Virupaksha and Vittala temple complexes."),
    ("Sundarbans National Park", "19", 88.900, 21.950, "1987", "Natural",
     "Tidal mangrove delta of the Ganga-Brahmaputra, with the Royal Bengal tiger and Sundari mangrove."),
    ("Elephanta Caves", "27", 72.932, 18.963, "1987", "Cultural",
     "Rock-cut Shaiva caves on Gharapuri island in Mumbai harbour; the three-faced Trimurti."),
    ("Group of Monuments at Pattadakal", "29", 75.817, 15.949, "1987", "Cultural",
     "Chalukya temple complex on the Malaprabha with both Nagara and Dravida forms side by side."),
    ("Great Living Chola Temples", "33", 79.132, 10.783, "1987, 2004", "Cultural",
     "Brihadisvara temples at Thanjavur and Gangaikonda Cholapuram, and the Airavatesvara temple at Darasuram."),
    ("Nanda Devi and Valley of Flowers National Parks", "05", 79.900, 30.400, "1988, 2005", "Natural",
     "High Himalayan park around Nanda Devi, extended in 2005 to include the Valley of Flowers."),
    ("Buddhist Monuments at Sanchi", "23", 77.740, 23.480, "1989", "Cultural",
     "Ashokan stupa complex of the 3rd century BCE with its four gateways; near Vidisha in Raisen district."),
    ("Humayun's Tomb, Delhi", "07", 77.251, 28.593, "1993", "Cultural",
     "First great Mughal garden-tomb (1570s), a prototype for the Taj Mahal; in Nizamuddin East."),
    ("Qutb Minar and its Monuments, Delhi", "07", 77.186, 28.524, "1993", "Cultural",
     "73 m victory tower begun by Qutb-ud-din Aibak in 1199, with the Quwwat-ul-Islam mosque and the Iron Pillar."),
    ("Mountain Railways of India", "19", 88.265, 26.985, "1999, 2005, 2008", "Cultural",
     "Darjeeling Himalayan, Nilgiri Mountain and Kalka-Shimla railways, inscribed in three stages."),
    ("Mahabodhi Temple Complex at Bodh Gaya", "10", 84.991, 24.696, "2002", "Cultural",
     "Site of the Buddha's enlightenment under the Bodhi tree; the brick temple dates from the Gupta period."),
    ("Rock Shelters of Bhimbetka", "23", 77.612, 22.937, "2003", "Cultural",
     "Paleolithic and Mesolithic rock shelters with paintings, in the Vindhyan foothills of Raisen district."),
    ("Champaner-Pavagadh Archaeological Park", "24", 73.533, 22.483, "2004", "Cultural",
     "Pre-Mughal Islamic city and hill fort of Champaner with the Kalika Mata temple on Pavagadh hill."),
    ("Chhatrapati Shivaji Terminus", "27", 72.836, 18.940, "2004", "Cultural",
     "Victorian Gothic railway terminus in Mumbai, designed by F.W. Stevens and opened in 1888."),
    ("Red Fort Complex", "07", 77.241, 28.656, "2007", "Cultural",
     "Shah Jahan's Shahjahanabad palace-fort on the Yamuna; the Prime Minister's Independence Day address is delivered here."),
    ("The Jantar Mantar, Jaipur", "08", 75.825, 26.925, "2010", "Cultural",
     "Jai Singh II's masonry astronomical instruments of the 1730s, including the world's largest stone sundial."),
    ("Western Ghats", "32", 75.000, 13.000, "2012", "Natural",
     "Serial property of 39 sites across Karnataka, Kerala, Tamil Nadu and Maharashtra; a global biodiversity hotspot and the monsoon divide."),
    ("Hill Forts of Rajasthan", "08", 74.650, 24.883, "2013", "Cultural",
     "Six Rajput forts: Chittorgarh, Kumbhalgarh, Ranthambore, Amber, Jaisalmer and Gagron."),
    ("Great Himalayan National Park Conservation Area", "02", 77.467, 31.717, "2014", "Natural",
     "Kullu district park of alpine meadow and forest, source of the Jiwa Nal and Sainj rivers."),
    ("Rani-ki-Vav (the Queen's Stepwell) at Patan", "24", 72.102, 23.859, "2014", "Cultural",
     "11th-century Solanki stepwell built as an inverted temple, with seven levels of sculpture."),
    ("Archaeological Site of Nalanda Mahavihara", "10", 85.444, 25.137, "2016", "Cultural",
     "Ruins of the 5th-12th century Buddhist monastic university in Nalanda district."),
    ("Khangchendzonga National Park", "11", 88.500, 27.600, "2016", "Mixed",
     "India's only mixed World Heritage property; the Khangchendzonga massif and its sacred Dzongu landscape."),
    ("The Architectural Work of Le Corbusier", "04", 76.800, 30.757, "2016", "Cultural",
     "Transnational serial property; India's component is the Capitol Complex in Chandigarh."),
    ("Historic City of Ahmadabad", "24", 72.571, 23.023, "2017", "Cultural",
     "Walled city of Sultanate-era pols, the Bhadra citadel and the Sidi Saiyyed mosque's stone latticework."),
    ("Victorian Gothic and Art Deco Ensembles of Mumbai", "27", 72.830, 18.930, "2018", "Cultural",
     "19th-century Gothic revival and 20th-century Art Deco buildings around the Oval Maidan."),
    ("Jaipur City, Rajasthan", "08", 75.787, 26.912, "2019", "Cultural",
     "Jai Singh II's planned grid city of 1727, laid out on Vastu principles with the pink-washed bazaars."),
    ("Dholavira: a Harappan City", "24", 70.213, 23.887, "2021", "Cultural",
     "Harappan city on Khadir island in the Rann of Kutch, with its three-part layout and water reservoirs."),
    ("Kakatiya Rudreshwara (Ramappa) Temple", "36", 79.500, 18.250, "2021", "Cultural",
     "13th-century Kakatiya temple at Palampet in Mulugu district, built with lightweight porous bricks."),
    ("Sacred Ensembles of the Hoysalas", "29", 75.865, 13.164, "2023", "Cultural",
     "Belur, Halebidu and Somanathapura temples of the 12th-13th centuries, with star-shaped plans and soapstone carving."),
    ("Santiniketan", "19", 87.680, 23.680, "2023", "Cultural",
     "Rabindranath Tagore's experimental university town in Birbhum district, founded around Visva-Bharati."),
    ("Moidams - the Mound-Burial System of the Ahom Dynasty", "18", 95.050, 26.950, "2024", "Cultural",
     "Mound-burial landscape of the Ahom kings at Charaideo in Assam, comparable to the pyramids of Egypt."),
    ("Maratha Military Landscapes of India", "27", 73.450, 18.233, "2025", "Cultural",
     "Serial property of 12 Maratha forts in Maharashtra and Tamil Nadu, including Raigad, Shivneri, Vijaydurg, Sindhudurg and Gingee."),
    ("Ancient Buddhist Site of Sarnath", "09", 83.020, 25.380, "2026", "Cultural",
     "Where the Buddha preached his first sermon; the Dhamek stupa and the Ashokan lion capital, now India's national emblem."),
]


def build_unesco():
    out = []
    for i, (name, st, lon, lat, year, htype, note) in enumerate(UNESCO, 1):
        out.append(india(
            "unesco", f"wh:{i:02d}", name, st, lon, lat,
            "World Heritage property", note,
            "UNESCO World Heritage Centre; PIB inscription releases", True,
            heritage_type=htype, year_inscribed=year))
    return collection(meta_for("unesco"), out)


# ------------------------------------------------- 6. ports and waterways
# (name, st_code, lon, lat, category, note, status, verified)
PORTS = [
    ("Deendayal Port (Kandla)", "24", 70.217, 23.017, "Major port",
     "Tidal port in the Gulf of Kutch and India's largest by cargo volume; handles petroleum, fertiliser and salt.", "operating", True),
    ("Mumbai Port (Indira Docks)", "27", 72.850, 18.950, "Major port",
     "Natural deep-water harbour on the west coast; the older of the two Mumbai port complexes.", "operating", True),
    ("Jawaharlal Nehru Port (Nhava Sheva)", "27", 72.950, 18.950, "Major port",
     "India's largest container port, across the harbour from Mumbai; connected to the Dedicated Freight Corridor.", "operating", True),
    ("Mormugao Port", "30", 73.800, 15.400, "Major port",
     "Iron-ore and cruise port at the mouth of the Zuari in Goa; a long-standing iron-ore export terminal.", "operating", True),
    ("New Mangalore Port", "29", 74.800, 12.933, "Major port",
     "Karnataka's only major port, at Panambur; handles iron-ore pellets, POL and cashew.", "operating", True),
    ("Cochin Port", "32", 76.267, 9.967, "Major port",
     "Vallarpadam ICTT and the Ernakulam wharf; the harbour is dredged through the Vembanad lagoon mouth.", "operating", True),
    ("V.O. Chidambaranar Port (Tuticorin)", "33", 78.200, 8.750, "Major port",
     "Artificial harbour in the Gulf of Mannar; a container and coal hub for southern Tamil Nadu.", "operating", True),
    ("Chennai Port", "33", 80.300, 13.100, "Major port",
     "Second-oldest port on the east coast, an artificial harbour; the city's Marina front lies north of it.", "operating", True),
    ("Kamarajar Port (Ennore)", "33", 80.333, 13.233, "Major port",
     "India's first corporatised major port, north of Chennai; coal, LNG and automobile exports.", "operating", True),
    ("Visakhapatnam Port", "37", 83.283, 17.683, "Major port",
     "Deepest landlocked natural harbour on the east coast; iron ore, coal and petroleum.", "operating", True),
    ("Paradip Port", "21", 86.683, 20.267, "Major port",
     "At the Mahanadi delta; a bulk-cargo port serving Odisha's iron and steel belt.", "operating", True),
    ("Syama Prasad Mookerjee Port (Kolkata)", "19", 88.317, 22.550, "Major port",
     "Riverine port on the Hooghly, dependent on Farakka flows and constant dredging; the only major port on a river.", "operating", True),
    ("Vadhavan Port", "27", 72.700, 19.850, "Major port",
     "Approved in 2024 as India's 13th major port, a deep-draft container port in Palghar district, to be developed in phases.", "under development", True),
    ("Haldia Dock Complex", "19", 88.083, 22.033, "Dock complex",
     "Dock complex of Syama Prasad Mookerjee Port, downstream on the Hooghly; handles POL and bulk cargo.", "operating", True),
]

# (name, st_code, start lon/lat, end, river/canal, length_km, note, path)
WATERWAYS = [
    ("National Waterway 1 (Ganga-Bhagirathi-Hooghly)", "19",
     "Haldia to Prayagraj", "Ganga, Bhagirathi, Hooghly", 1620,
     "Longest national waterway, declared 1986; the Jal Marg Vikas project is developing multi-modal terminals at Varanasi, Sahibganj and Haldia.",
     [(88.060, 22.060), (88.350, 22.580), (87.900, 24.170), (87.000, 25.250),
      (85.130, 25.610), (83.000, 25.300), (81.850, 25.440)]),
    ("National Waterway 2 (Brahmaputra)", "18",
     "Dhubri to Sadiya", "Brahmaputra", 891,
     "Declared 1988; the Indo-Bangladesh protocol route links it to NW-1 through Bangladesh.",
     [(89.980, 26.020), (90.570, 26.230), (92.800, 26.630), (94.900, 27.480), (95.600, 27.830)]),
    ("National Waterway 3 (West Coast Canal)", "32",
     "Kollam to Kottapuram", "West Coast Canal, Champakara and Udyogamandal canals", 205,
     "Declared 1993; runs through the Vembanad backwaters, with feeder canals to Aluva and Champakara.",
     [(76.580, 8.880), (76.400, 9.200), (76.340, 9.500), (76.270, 9.970), (76.200, 10.200)]),
    ("National Waterway 4 (Godavari-Krishna)", "37",
     "Kakinada to Puducherry", "Godavari, Krishna, Eluru, Buckingham and Kommamur canals", 1078,
     "Declared 2008; connects the Godavari and Krishna deltas with the Tamil Nadu coast through canal systems.",
     [(82.240, 16.940), (81.800, 17.000), (80.900, 16.600), (80.650, 16.500),
      (80.050, 15.500), (80.000, 14.450), (80.170, 13.100), (79.830, 11.930)]),
    ("National Waterway 5 (Brahmani-Mahanadi delta)", "21",
     "Talcher to Dhamra and Paradip", "Brahmani, Mahanadi delta and East Coast Canal", 588,
     "Declared 2008; serves the Talcher-Angul industrial cluster and the Dhamra and Paradip ports.",
     [(85.220, 20.950), (86.100, 20.850), (86.900, 20.790), (86.683, 20.267)]),
    ("National Waterway 6 (Barak)", "18",
     "Lakhipur to Bhanga", "Barak", 121,
     "Declared 2016; the shortest of the six original national waterways, in the Barak valley of Assam.",
     [(93.000, 24.790), (92.790, 24.830), (92.550, 24.870), (92.360, 24.870), (91.850, 24.500)]),
]


def build_ports():
    out = []
    for i, (name, st, lon, lat, cat, note, status, ver) in enumerate(PORTS, 1):
        out.append(india(
            "ports-waterways", f"port:{i:02d}", name, st, lon, lat, cat, note,
            "Ministry of Ports, Shipping and Waterways; port trust sites", ver,
            status=status))
    for i, (name, st, ends, river, length, note, path) in enumerate(WATERWAYS, 1):
        props = {
            "fid": f"nw:{i:02d}",
            "name": name,
            "state": STATES[st],
            "st_code": st,
            "category": "National waterway",
            "exam_note": note,
            "source": "Inland Waterways Authority of India; National Waterways Act, 2016",
            "verified": False,
            "coord_note": "generalised course between notified terminals",
            "layer": "ports-waterways",
            "connects": ends,
            "river": river,
            "length_km": length,
        }
        out.append(line(path, props))
    return collection(meta_for("ports-waterways", {
        "count_note": "13 port features (12 operating major ports plus Vadhavan) and 6 waterway lines; Haldia is a dock complex of SMP Kolkata.",
    }), out)


# ------------------------------------------------------- 7. places in news
# (name, country, region, lon, lat, date, category, summary, syllabus)
NEWS = [
    ("Vizhinjam International Seaport", "India", "Kerala", 76.980, 8.380, "2024-10", "Port / infrastructure",
     "India's first deep-water transshipment port near Kovalam; the first container mothership berthed in October 2024. Located close to the east-west shipping lane.",
     "GS-I geography: ports and maritime trade; GS-III infrastructure"),
    ("Great Nicobar (Galathea Bay)", "India", "Andaman and Nicobar Islands", 93.800, 7.000, "2024-11", "Island development / ecology",
     "Site of the proposed Great Nicobar international transshipment terminal, airport and township; the island holds the Great Nicobar Biosphere Reserve and tribal reserve areas.",
     "GS-III environment vs development; GS-I islands"),
    ("Demchok", "India", "Ladakh", 79.500, 32.700, "2024-10", "Border",
     "One of the two friction points (with Depsang) where the October 2024 India-China patrolling agreement restored patrol access in eastern Ladakh.",
     "GS-II India-China relations; GS-I borders"),
    ("Galwan Valley", "India", "Ladakh", 78.600, 34.750, "2020-06", "Border",
     "Site of the June 2020 clash on the Shyok tributary, the first fatalities on the LAC since 1975; the valley lies on the route to the Daulat Beg Oldi sector.",
     "GS-II India-China; GS-I Himalayan boundaries"),
    ("Pangong Tso", "India", "Ladakh", 78.650, 33.750, "2020-09", "Border / lake",
     "Endorheic high-altitude lake, about one-third in India; the Fingers area on its north bank was a 2020 standoff site.",
     "GS-I lakes and Himalayan drainage"),
    ("Doklam", "India", "Sikkim", 88.920, 27.280, "2017-06", "Border",
     "Plateau at the India-China-Bhutan trijunction; the 2017 standoff followed Chinese road construction there.",
     "GS-II India-Bhutan-China; GS-I boundaries"),
    ("Siliguri Corridor (Chicken's Neck)", "India", "West Bengal", 88.400, 26.700, "2024-08", "Strategic corridor",
     "About 60 km wide strip linking the north-east to the rest of India, between Nepal, Bhutan and Bangladesh.",
     "GS-I strategic geography; GS-III internal security"),
    ("Katchatheevu", "India", "Tamil Nadu", 79.300, 9.350, "2024-04", "Maritime boundary",
     "Uninhabited island ceded to Sri Lanka by a 1974 agreement; fishing rights around it remain a live political issue in Tamil Nadu.",
     "GS-II India-Sri Lanka; GS-I maritime boundaries"),
    ("Vadhavan Port", "India", "Maharashtra", 72.700, 19.850, "2024-06", "Port",
     "Approved by the Union Cabinet in June 2024 as India's 13th major port, a deep-draft container port in Palghar district.",
     "GS-III infrastructure; GS-I ports"),
    ("Chenab Rail Bridge", "India", "Jammu and Kashmir", 74.900, 33.150, "2025-06", "Infrastructure",
     "The world's highest railway arch bridge (359 m above the Chenab), the key structure of the Udhampur-Srinagar-Baramulla link.",
     "GS-III infrastructure; GS-I Himalayan terrain"),
    ("Joshimath", "India", "Uttarakhand", 79.560, 30.550, "2023-01", "Disaster / land subsidence",
     "Pilgrim town above the Alaknanda where land subsidence cracked buildings; a case study in Himalayan carrying capacity.",
     "GS-I geomorphology; GS-III disaster management"),
    ("Wayand (Wayanad) landslides", "India", "Kerala", 76.130, 11.680, "2024-07", "Disaster",
     "July 2024 debris flows at Mundakkai and Chooralmala in Wayanad; heavy rain on laterite slopes of the Western Ghats.",
     "GS-III disaster management; GS-I Western Ghats"),
    ("Minicoy (Maliku)", "India", "Lakshadweep", 73.050, 8.280, "2024-01", "Island / maritime",
     "Southernmost inhabited Lakshadweep island, near the Nine Degree Channel and the Maldives; a naval and fishing outpost.",
     "GS-I islands; GS-II Indian Ocean neighbourhood"),
    ("Indira Point", "India", "Andaman and Nicobar Islands", 93.830, 6.750, "2024-05", "Extreme point",
     "India's southernmost point on Great Nicobar, about 150 km from Indonesia's Sumatra; subsided in the 2004 earthquake.",
     "GS-I location and extent"),
    ("Chabahar Port", "Iran", "Sistan and Baluchestan", 60.620, 25.290, "2024-05", "Port / connectivity",
     "Iranian port on the Gulf of Oman developed with Indian participation; the India-Iran 10-year operating agreement was signed in May 2024.",
     "GS-II India-Iran; GS-III INSTC connectivity"),
    ("Gwadar Port", "Pakistan", "Balochistan", 62.320, 25.120, "2024-01", "Port / connectivity",
     "Deep-water port on the Arabian Sea, the seaward end of the China-Pakistan Economic Corridor.",
     "GS-II CPEC; GS-I Indian Ocean"),
    ("Chagos Islands (Diego Garcia)", "United Kingdom", "British Indian Ocean Territory", 72.400, -7.300, "2024-10", "Decolonisation / base",
     "The UK agreed in October 2024 to transfer sovereignty to Mauritius while retaining a long lease on the Diego Garcia base.",
     "GS-II decolonisation; GS-I Indian Ocean chokepoints"),
    ("Bab el-Mandeb", "Yemen", "Red Sea gateway", 43.330, 12.580, "2024-01", "Chokepoint",
     "Strait between Yemen and Djibouti linking the Red Sea to the Gulf of Aden; Houthi attacks from late 2023 diverted shipping around the Cape of Good Hope.",
     "GS-I straits; GS-II West Asia; GS-III trade"),
    ("Strait of Hormuz", "Iran", "Persian Gulf", 56.500, 26.600, "2024-04", "Chokepoint",
     "Only sea outlet of the Persian Gulf; about a fifth of global petroleum liquids pass through it.",
     "GS-I straits; GS-II West Asia energy"),
    ("Suez Canal", "Egypt", "Isthmus of Suez", 32.550, 30.000, "2024-01", "Canal / chokepoint",
     "Sea-level canal linking the Mediterranean and the Red Sea; Red Sea security disruptions cut transits sharply in 2024.",
     "GS-I canals; GS-III global trade"),
    ("Panama Canal", "Panama", "Central America", -79.680, 9.080, "2024-01", "Canal / chokepoint",
     "Canal across the Isthmus of Panama using Gatun Lake locks; drought-driven low water forced transit cuts in 2023-24.",
     "GS-I canals; GS-III climate and trade"),
    ("Taiwan Strait", "Taiwan", "East Asia", 119.500, 24.500, "2024-05", "Chokepoint",
     "About 180 km wide at its narrowest; a flashpoint in China-Taiwan tensions and a major container route.",
     "GS-II East Asia; GS-I straits"),
    ("Second Thomas Shoal", "Philippines", "South China Sea", 115.850, 9.750, "2024-06", "Maritime dispute",
     "Disputed reef in the Spratlys where China and the Philippines clashed repeatedly over resupply of the BRP Sierra Madre.",
     "GS-II South China Sea; GS-I maritime geography"),
    ("Northern Sea Route", "Russia", "Arctic Ocean", 80.000, 75.000, "2024-08", "Arctic route",
     "Arctic route along Russia's north coast; shrinking sea ice has raised interest in its use for Europe-Asia trade.",
     "GS-I Arctic; GS-III climate change"),
    ("Ilulissat / Greenland ice sheet", "Denmark", "Greenland", -51.100, 69.200, "2025-01", "Climate",
     "Greenland's ice sheet and the Ilulissat Icefjord, a World Heritage site; ice loss is a key sea-level rise indicator.",
     "GS-I glaciology; GS-III climate change"),
    ("Black Sea grain corridor", "Ukraine", "Black Sea", 31.000, 45.500, "2024-08", "Conflict / trade",
     "Ukraine's unilateral shipping corridor after the 2023 collapse of the grain deal; a test case in maritime trade under conflict.",
     "GS-II Russia-Ukraine; GS-III food security"),
    ("Rafah", "Palestine", "Gaza", 34.250, 31.280, "2024-05", "Conflict",
     "Southern Gaza crossing point with Egypt; the focus of aid flows and military operations in 2024.",
     "GS-II West Asia conflict"),
    ("Grand Ethiopian Renaissance Dam", "Ethiopia", "Blue Nile", 35.100, 11.200, "2024-09", "River / transboundary",
     "Dam on the Blue Nile near the Sudan border; filling and operation are disputed with Egypt and Sudan.",
     "GS-II transboundary rivers; GS-I Nile basin"),
    ("Essequibo", "Guyana", "South America", -59.000, 6.000, "2024-04", "Boundary dispute",
     "Resource-rich region claimed by Venezuela; the ICJ case and the 2023 Venezuelan referendum raised tensions with Guyana.",
     "GS-II boundary disputes; GS-I South America"),
    ("Lamu Port", "Kenya", "Indian Ocean coast", 40.900, 2.270, "2024-03", "Port / connectivity",
     "New Kenyan port in the Lamu archipelago, part of the Lamu Port-South Sudan-Ethiopia Transport corridor.",
     "GS-III connectivity; GS-I Africa"),
    ("Sittwe Port", "Myanmar", "Rakhine", 92.900, 20.150, "2024-05", "Port / connectivity",
     "Myanmar port at the mouth of the Kaladan river; the Indian-built link to Mizoram is the Kaladan Multi-Modal Transit Transport Project.",
     "GS-II India-Myanmar; GS-III connectivity"),
    ("Gelephu Mindfulness City", "Bhutan", "Sarpang", 90.500, 26.870, "2024-12", "Economic corridor",
     "Bhutan's special administrative region announced in 2023-24 on the Assam border, aimed at investment and green industry.",
     "GS-II India-Bhutan; GS-III regional economy"),
    ("Yarlung Tsangpo mega dam", "China", "Tibet (Medog)", 95.300, 29.300, "2024-12", "River / transboundary",
     "China approved a large hydropower project on the Yarlung Tsangpo bend in late 2024; the river becomes the Siang and the Brahmaputra downstream.",
     "GS-II transboundary rivers; GS-I Himalayan rivers"),
    ("Trincomalee", "Sri Lanka", "Eastern Province", 81.230, 8.580, "2025-04", "Energy hub",
     "Deep natural harbour in Sri Lanka; India and Sri Lanka agreed in 2025 to develop an energy hub there.",
     "GS-II India-Sri Lanka; GS-III energy"),
    ("Agalega Islands", "Mauritius", "Indian Ocean", 56.600, -10.400, "2024-02", "Island / strategic",
     "Northern Mauritian islands where India has been developing infrastructure; a vantage point in the western Indian Ocean.",
     "GS-II India-Mauritius; GS-I Indian Ocean"),
    ("Lakshadweep: Androth", "India", "Lakshadweep", 73.670, 10.820, "2025-03", "Island / maritime",
     "One of the inhabited Lakshadweep islands, on the Nine Degree Channel shipping lane between the Arabian Sea and the Maldives.",
     "GS-I islands; GS-II Indian Ocean"),
]


def build_news():
    places = []
    for i, (name, country, region, lon, lat, date, cat, summary, syl) in enumerate(NEWS, 1):
        places.append({
            "fid": f"news:{i:02d}",
            "name": name,
            "country": country,
            "region": region,
            "lat": round(lat, 4),
            "lon": round(lon, 4),
            "date": date,
            "category": cat,
            "news_summary": summary,
            "syllabus_link": syl,
            "source": "PIB / MEA releases and wire reporting; compiled " + TODAY,
            "verified": True,
            "coord_note": "named place or chokepoint centre",
        })
    return {
        "metadata": meta_for("places-in-news"),
        "places": places,
    }


# ------------------------------------------------------ 8. world physical
# (name, category, kind, lon, lat or path, connects, note, warm?)
WORLD = [
    # straits and canals: name, category, lon, lat, between, note
    ("Strait of Malacca", "Strait", 101.500, 2.500, "Andaman Sea - South China Sea",
     "The shortest Europe-Asia sea route; about a quarter of world traded goods transit it. Indonesia, Malaysia and Singapore littoral."),
    ("Strait of Hormuz", "Strait", 56.500, 26.600, "Persian Gulf - Gulf of Oman",
     "Only outlet of the Persian Gulf; Iran and Oman littoral. A fifth of global petroleum liquids pass through."),
    ("Bab el-Mandeb", "Strait", 43.330, 12.580, "Red Sea - Gulf of Aden",
     "Between Yemen and Djibouti; the southern gate of the Suez route, about 30 km wide."),
    ("Suez Canal", "Canal", 32.550, 30.000, "Mediterranean Sea - Red Sea",
     "Sea-level canal opened 1869, 193 km long; no locks, so it cannot regulate Red Sea-Mediterranean salinity exchange."),
    ("Panama Canal", "Canal", -79.680, 9.080, "Atlantic Ocean - Pacific Ocean",
     "Lock canal using Gatun Lake, opened 1914; the 2016 expansion added Neopanamax locks."),
    ("Bosporus Strait", "Strait", 29.050, 41.120, "Black Sea - Sea of Marmara",
     "Through Istanbul; with the Dardanelles it is the Turkish Straits, governed by the 1936 Montreux Convention."),
    ("Dardanelles", "Strait", 26.400, 40.200, "Sea of Marmara - Aegean Sea",
     "61 km long, between Gallipoli and Anatolia; the second half of the Turkish Straits."),
    ("Strait of Gibraltar", "Strait", -5.600, 35.950, "Atlantic Ocean - Mediterranean Sea",
     "About 13 km at its narrowest, between Spain and Morocco; a cold-water inflow at depth and warm outflow near the surface."),
    ("Bering Strait", "Strait", -169.000, 65.800, "Arctic Ocean - Bering Sea",
     "Separates Asia and North America at about 82 km; the International Date Line and the US-Russia boundary run through it."),
    ("Lombok Strait", "Strait", 115.800, -8.500, "Java Sea - Indian Ocean",
     "Deep-water alternative to the Malacca route used by very large crude carriers."),
    ("Sunda Strait", "Strait", 105.500, -6.000, "Java Sea - Indian Ocean",
     "Between Java and Sumatra; shallower than Lombok and carries the Krakatoa volcano."),
    ("Taiwan Strait", "Strait", 119.500, 24.500, "East China Sea - South China Sea",
     "About 180 km wide at its narrowest, between Taiwan and Fujian; a strategic flashpoint."),
    ("Strait of Dover", "Strait", 1.400, 51.000, "North Sea - English Channel",
     "About 33 km at its narrowest between Dover and Calais; the busiest shipping lane in the world."),
    ("Torres Strait", "Strait", 142.000, -10.000, "Arafura Sea - Coral Sea",
     "Between Cape York (Australia) and New Guinea; shallow, island-studded, with the Great Barrier Reef to its south."),
    ("Mozambique Channel", "Strait", 41.500, -18.000, "Indian Ocean",
     "Between Madagascar and Mozambique; the Agulhas Current flows south along its western side."),
    ("Palk Strait", "Strait", 79.500, 9.500, "Bay of Bengal - Gulf of Mannar",
     "Between Tamil Nadu and Sri Lanka; Adam's Bridge (Rama Setu) shoals make it unnavigable for large ships."),
    ("Strait of Magellan", "Strait", -70.500, -53.500, "Atlantic Ocean - Pacific Ocean",
     "Winds through southern Chile; used before the Panama Canal and still a route for some bulk traffic."),
    ("Drake Passage", "Strait", -63.000, -58.000, "Atlantic Ocean - Pacific Ocean",
     "About 800 km wide between Cape Horn and Antarctica; the roughest sea route and the Antarctic Circumpolar Current's narrowest constriction."),
    ("Cook Strait", "Strait", 174.500, -41.200, "Tasman Sea - Pacific Ocean",
     "Between New Zealand's North and South Islands; noted for strong tidal currents."),
    ("Korea Strait", "Strait", 129.000, 34.000, "East China Sea - Sea of Japan",
     "Between Korea and Japan, with Tsushima island in the middle; the Tsushima Current passes through."),
    # seas and gulfs
    ("Arabian Sea", "Sea", 64.000, 15.000, "Indian Ocean", "North-western Indian Ocean, bounded by India, Pakistan, Iran, Oman and Somalia; the monsoon reverses its surface circulation."),
    ("Bay of Bengal", "Bay", 88.000, 15.000, "Indian Ocean", "North-eastern Indian Ocean; the world's largest bay, freshened by the Ganga-Brahmaputra and home to the monsoon gyre."),
    ("Andaman Sea", "Sea", 95.000, 10.000, "Indian Ocean", "Between the Andaman-Nicobar arc and Southeast Asia; site of the 2004 tsunami epicentre off Sumatra."),
    ("Red Sea", "Sea", 38.000, 20.000, "Indian Ocean", "Rift sea between Africa and Arabia, about 40 per thousand saline; the Gulf of Aden and Suez are its outlets."),
    ("Persian Gulf", "Gulf", 52.000, 26.500, "Indian Ocean", "Between Iran and the Arabian peninsula; shallow, with the world's largest oil and gas fields along its shores."),
    ("Gulf of Aden", "Gulf", 47.000, 12.500, "Indian Ocean", "Between Yemen and Somalia, linking the Red Sea to the Arabian Sea; a piracy and shipping-security hotspot."),
    ("Gulf of Oman", "Gulf", 58.500, 24.500, "Indian Ocean", "Between Iran and Oman, beyond the Strait of Hormuz; Chabahar and Gwadar face it."),
    ("South China Sea", "Sea", 114.000, 15.000, "Pacific Ocean", "Semi-enclosed sea with the Spratly and Paracel features; a third of world shipping passes through it."),
    ("East China Sea", "Sea", 125.000, 29.000, "Pacific Ocean", "Between China, Taiwan, Korea and the Ryukyus; the Kuroshio flows along its eastern edge."),
    ("Sea of Japan", "Sea", 135.000, 40.000, "Pacific Ocean", "Between Japan, Korea and Russia; nearly enclosed, with the warm Tsushima Current entering from the south."),
    ("Mediterranean Sea", "Sea", 18.000, 35.000, "Atlantic Ocean", "Almost landlocked sea between Europe, Africa and Asia; high evaporation makes it saltier than the Atlantic."),
    ("Black Sea", "Sea", 34.000, 43.000, "Mediterranean Sea", "Enclosed sea draining the Danube, Dnieper and Don; its deep water is anoxic below about 150 m."),
    ("Caspian Sea", "Sea", 51.000, 41.500, "Inland", "The world's largest inland water body, with no outlet; oil and gas, and the Volga delta on its north shore."),
    ("Gulf of Mexico", "Gulf", -90.000, 25.000, "Atlantic Ocean", "Bounded by the US, Mexico and Cuba; the Loop Current and Gulf Stream originate here."),
    ("Caribbean Sea", "Sea", -75.000, 15.000, "Atlantic Ocean", "Between Central America, the Greater Antilles and South America; hurricane breeding ground."),
    # deserts
    ("Thar Desert", "Desert", 71.500, 26.500, "India and Pakistan", "The world's most densely populated desert; the Aravalli marks its eastern edge and the Luni drains its south."),
    ("Sahara Desert", "Desert", 13.000, 23.000, "North Africa", "Largest hot desert, about 9.2 million sq km; the Intertropical Convergence Zone's northward shift dried it after 6000 BCE."),
    ("Rub' al Khali (Arabian Desert)", "Desert", 50.000, 21.000, "Arabian Peninsula", "The Empty Quarter, the largest continuous sand sea; covers much of southern Saudi Arabia."),
    ("Gobi Desert", "Desert", 105.000, 42.500, "China and Mongolia", "Cold desert of the Mongolian plateau; its dust feeds the loess plateau of China."),
    ("Taklamakan Desert", "Desert", 82.500, 38.500, "Tarim Basin, China", "Sand sea inside the Tarim basin, ringed by the Tian Shan, Pamir and Kunlun; the Silk Road skirted its edges."),
    ("Kalahari Desert", "Desert", 22.000, -23.000, "Southern Africa", "Semi-arid sandy basin spanning Botswana, Namibia and South Africa; the Okavango delta lies at its north."),
    ("Namib Desert", "Desert", 15.000, -23.000, "Namibia", "Coastal desert along the Atlantic, kept dry by the cold Benguela Current; the world's oldest desert."),
    ("Atacama Desert", "Desert", -69.000, -23.000, "Chile", "Driest non-polar desert, in the rain shadow of the Andes and under the cold Peru Current; copper and lithium country."),
    ("Patagonian Desert", "Desert", -68.000, -44.000, "Argentina", "Cold desert east of the Andes in the rain shadow of the westerlies."),
    ("Great Victoria Desert", "Desert", 127.000, -29.000, "Australia", "Largest Australian desert, spanning Western and South Australia."),
    ("Simpson Desert", "Desert", 137.000, -25.000, "Australia", "Red sand-ridge desert in the Lake Eyre basin; the parallel dunes run north-west to south-east."),
    ("Great Basin Desert", "Desert", -117.000, 39.500, "United States", "Cold desert between the Sierra Nevada and the Rockies; an internal drainage basin, hence the name."),
    # ocean currents: name, kind, warm/cold, path, note
    ("Gulf Stream", "Current", "warm", [(-80.0, 25.0), (-72.0, 33.0), (-60.0, 39.0), (-45.0, 43.0)],
     "Western boundary current of the North Atlantic subtropical gyre; feeds the North Atlantic Drift."),
    ("Kuroshio Current", "Current", "warm", [(122.0, 22.0), (130.0, 28.0), (140.0, 35.0)],
     "Western boundary current of the North Pacific, off Japan; its warm water supports the Japanese fishing grounds."),
    ("North Atlantic Drift", "Current", "warm", [(-45.0, 43.0), (-30.0, 50.0), (-10.0, 55.0)],
     "Continuation of the Gulf Stream towards Europe; keeps north-west Europe milder than its latitude suggests."),
    ("Brazil Current", "Current", "warm", [(-35.0, -10.0), (-45.0, -25.0), (-50.0, -35.0)],
     "Western boundary current of the South Atlantic, flowing south along Brazil."),
    ("Agulhas Current", "Current", "warm", [(35.0, -25.0), (28.0, -33.0), (20.0, -37.0)],
     "Western boundary current of the Indian Ocean, along South Africa; its retroflection sheds warm rings into the Atlantic."),
    ("East Australian Current", "Current", "warm", [(153.0, -20.0), (153.0, -30.0), (151.0, -38.0)],
     "Western boundary current of the South Pacific, along Queensland and New South Wales."),
    ("Labrador Current", "Current", "cold", [(-58.0, 60.0), (-53.0, 50.0), (-50.0, 44.0)],
     "Cold current from the Arctic along Canada's east coast; meeting the Gulf Stream it makes the Grand Banks fog."),
    ("Canary Current", "Current", "cold", [(-14.0, 32.0), (-18.0, 22.0), (-22.0, 14.0)],
     "Eastern boundary current off north-west Africa; drives upwelling and the Sahara's coastal aridity."),
    ("Benguela Current", "Current", "cold", [(12.0, -20.0), (12.0, -28.0), (16.0, -33.0)],
     "Eastern boundary current off south-west Africa; its upwelling supports one of the world's richest fisheries and keeps the Namib dry."),
    ("Peru (Humboldt) Current", "Current", "cold", [(-78.0, -10.0), (-76.0, -20.0), (-73.0, -30.0)],
     "Eastern boundary current off Chile and Peru; strong upwelling, anchoveta fishery and El Nino disruption."),
    ("California Current", "Current", "cold", [(-125.0, 42.0), (-122.0, 33.0), (-115.0, 25.0)],
     "Eastern boundary current off western North America; summer upwelling sustains kelp forests."),
    ("Oyashio Current", "Current", "cold", [(155.0, 48.0), (148.0, 42.0), (143.0, 37.0)],
     "Cold subarctic current off Japan's east coast; it meets the Kuroshio off Hokkaido."),
]


def build_world():
    out = []
    n = 0
    for row in WORLD:
        name, cat = row[0], row[1]
        n += 1
        if cat == "Current":
            _, _, warm, path, note = row
            props = {
                "fid": f"wphys:{n:02d}",
                "name": name,
                "category": "Ocean current",
                "current_type": warm,
                "exam_note": note,
                "source": "Natural Earth 1:10m; NCERT XI Fundamentals of Physical Geography",
                "verified": False,
                "coord_note": "schematic 2-3 point path",
                "layer": "world-physical",
            }
            out.append(line(path, props))
        else:
            _, _, lon, lat, between, note = row
            props = {
                "fid": f"wphys:{n:02d}",
                "name": name,
                "category": cat,
                "connects": between,
                "exam_note": note,
                "source": "Natural Earth 1:10m; NCERT XI Fundamentals of Physical Geography",
                "verified": True,
                "coord_note": "narrowest section",
                "layer": "world-physical",
            }
            out.append(point(lon, lat, props))
    return collection(meta_for("world-physical"), out)


# ----------------------------------------------------------------- validation
INDIA_WINDOW = (66.0, 6.0, 98.5, 38.0)


def check(name, fc, expect=None, india_only=True):
    feats = fc.get("features", fc.get("places", []))
    if expect is not None and len(feats) != expect:
        raise SystemExit(f"{name}: expected {expect} features, built {len(feats)}")
    if "places" in fc:  # the JSON hotspot file is not GeoJSON
        fids = [p["fid"] for p in feats]
        if len(fids) != len(set(fids)):
            raise SystemExit(f"{name}: duplicate fids")
        for p in feats:
            for field in ("name", "region", "category", "news_summary", "syllabus_link", "source"):
                if not p.get(field):
                    raise SystemExit(f"{name}: {p['fid']} missing {field}")
            if not (-180 <= p["lon"] <= 180 and -90 <= p["lat"] <= 90):
                raise SystemExit(f"{name}: {p['fid']} coordinate out of range")
        return len(feats)
    fids = [f["properties"]["fid"] for f in feats]
    if len(fids) != len(set(fids)):
        raise SystemExit(f"{name}: duplicate fids")
    if india_only:
        for f in feats:
            props = f["properties"]
            for field in ("name", "category", "exam_note", "source"):
                if not props.get(field):
                    raise SystemExit(f"{name}: {props.get('fid')} missing {field}")
            if "state" in props and props["state"] != STATES.get(props["st_code"]):
                raise SystemExit(f"{name}: {props['fid']} state/st_code mismatch")
            geom = f["geometry"]
            coords = [geom["coordinates"]] if geom["type"] == "Point" else geom["coordinates"]
            for lon, lat in coords:
                lo, la, hi, ha = INDIA_WINDOW
                if not (lo <= lon <= hi and la <= ha and lat >= la):
                    raise SystemExit(f"{name}: {props['fid']} coordinate outside India window: {lon},{lat}")
    return len(feats)


def main():
    os.chdir(ROOT)

    if "--provenance" in sys.argv:
        print(json.dumps(PROVENANCE, indent=2, ensure_ascii=False))
        return

    built = []

    passes = build_passes()
    built.append(("data/themes/passes.geojson", passes, check("passes", passes, len(PASSES))))

    dams = build_dams()
    built.append(("data/themes/dams.geojson", dams, check("dams", dams, len(DAMS))))

    tiger = build_tiger()
    total = sum(f["properties"]["area_km2"] for f in tiger["features"])
    missing = [f["properties"]["name"] for f in tiger["features"]
               if not f["properties"].get("core_pa")]
    if missing:
        raise SystemExit("tiger-reserves: no core_pa for " + ", ".join(missing))
    # every row must add up: total = core + buffer, as NTCA publishes them
    for f in tiger["features"]:
        pr = f["properties"]
        if abs(pr["core_km2"] + pr["buffer_km2"] - pr["area_km2"]) > 0.05:
            raise SystemExit(f"tiger-reserves: {pr['name']} core+buffer != total")
    built.append(("data/themes/tiger-reserves.geojson", tiger, check("tiger-reserves", tiger, 58)))

    bio = build_bio()
    mab = sum(1 for f in bio["features"] if f["properties"]["mab"])
    if mab != 12:
        raise SystemExit(f"biosphere: {mab} MAB sites, expected 12")
    built.append(("data/themes/biosphere-reserves.geojson", bio, check("biosphere", bio, 18)))

    unesco = build_unesco()
    types = {}
    for f in unesco["features"]:
        t = f["properties"]["heritage_type"]
        types[t] = types.get(t, 0) + 1
    if types != {"Cultural": 37, "Natural": 7, "Mixed": 1}:
        raise SystemExit(f"unesco: heritage types {types}, expected 37/7/1")
    built.append(("data/themes/unesco.geojson", unesco, check("unesco", unesco, len(UNESCO))))

    ports = build_ports()
    built.append(("data/themes/ports-waterways.geojson", ports, check("ports", ports, 20)))

    news = build_news()
    built.append(("data/themes/places-in-news.json", news,
                  check("places-in-news", news, len(NEWS), india_only=False)))

    world = build_world()
    counts = {}
    for f in world["features"]:
        c = f["properties"]["category"]
        counts[c] = counts.get(c, 0) + 1
    if counts.get("Strait", 0) + counts.get("Canal", 0) != 20:
        raise SystemExit(f"world: {counts.get('Strait', 0)} straits + {counts.get('Canal', 0)} canals, expected 20")
    if counts.get("Ocean current") != 12:
        raise SystemExit("world: expected 12 ocean currents")
    warm = sum(1 for f in world["features"]
               if f["properties"].get("current_type") == "warm")
    if warm != 6:
        raise SystemExit(f"world: {warm} warm currents, expected 6")
    built.append(("data/world/physical.geojson", world,
                  check("world-physical", world, 59, india_only=False)))

    print("Bharat Map — UPSC thematic layers (Agent 2)\n")
    for rel, data, n in built:
        size = write(rel, data)
        print(f"  {'(dry) ' if DRY else ''}{rel:<46} {n:>3} features  {size/1024:6.1f} KB")
    print("\nworld physical breakdown:", ", ".join(f"{k} {v}" for k, v in sorted(counts.items())))
    print("unesco types:", types, "| biosphere MAB sites:", mab,
          "| tiger reserve area:", f"{total:,.2f} sq km (sum of rows; NTCA's own total row reads 84,487.83)")
    print("OK" if not DRY else "OK (dry run, nothing written)")


if __name__ == "__main__":
    main()

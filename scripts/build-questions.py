#!/usr/bin/env python3
"""Build data/meta/questions.json — the Phase 2 question bank.

    python3 scripts/build-questions.py

Design rules (docs/CONTENT-STYLE.md has the long version)
---------------------------------------------------------
* Every answer is a code, never a name: `st_code` for a state, `dt_code` for a
  district, `iso3` for a country, and a `fid` from data/meta/feature-ids.json for a
  river, range, park, Ramsar site or capital.
* Two kinds of question, marked by the `origin` field:
    "derived"  computed from the atlas's own layers — the district that contains a
               capital, the states a meridian actually crosses, the state a Ramsar
               site sits in. Nothing to get wrong: the geometry is the source.
    "curated"  written from a named primary source and recorded in `source`.
* No `pyq` field. Previous-year-question tagging requires an audit against the
  official upsc.gov.in papers, which has not been done, and a made-up question
  number would be worse than none. See SOURCES-NOTES.md.

The script is the build, so re-running it after a boundary rebuild re-derives the
district and state answers against the new geometry instead of silently keeping
stale ones.
"""
import glob
import json
import os
import re
import sys

from shapely.geometry import LineString, Point, shape

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(ROOT)


def load(rel):
    with open(rel, encoding="utf-8") as fh:
        return json.load(fh)


def slug(text):
    return re.sub(r"[^a-z0-9]+", "-", (text or "").strip().lower()).strip("-")


def norm(text):
    return re.sub(r"[^a-z0-9]+", "", (text or "").lower())


# ------------------------------------------------ practice-format helpers
# The three drill formats added for the Practice engine — order-sequence,
# pair-match and optional-drill — are all DERIVED from this atlas's own layers:
# the ordering, the pairs and the site lists are read from the geometry and the
# attributes, so re-running this script after a data fix re-derives them instead
# of keeping a stale answer.

# A capital renamed after this atlas's source data was captured. Only the display
# text changes: the answer stays a code, and the fid keeps its original slug.
CAPITAL_RENAMES = {
    "Port Blair": "Sri Vijaya Puram (formerly Port Blair)",
}


def display_name(name):
    return CAPITAL_RENAMES.get(name, name)


def midpoint(geom):
    """A representative point: the midpoint of a line, an interior point of a polygon."""
    g = shape(geom)
    if g.geom_type == "MultiLineString":
        g = max(g.geoms, key=lambda part: part.length)
    if g.geom_type in ("LineString", "LinearRing"):
        return g.interpolate(0.5, normalized=True)
    return g.representative_point()


def layer_points(rel, prefix, fids):
    """[{code, label, lon, lat, props}] for every named feature that has a fid."""
    geo = load(rel)
    out, seen = [], set()
    for feat in geo["features"]:
        props = feat["properties"]
        name = props.get("name")
        if not name:
            continue
        code = prefix + slug(name)
        if code not in fids or code in seen:
            continue
        pt = midpoint(feat["geometry"])
        seen.add(code)
        out.append({"code": code, "label": name, "lon": round(pt.x, 4),
                    "lat": round(pt.y, 4), "props": props})
    return out


def order_groups(items, axis, reverse, gap, n_groups, want=4):
    """Groups of `want` items, consecutive picks at least `gap` degrees apart on `axis`."""
    seq = sorted(items, key=lambda d: d[axis], reverse=reverse)
    groups, seen = [], set()
    for start in range(0, max(1, len(seq) - want + 1)):
        picked = []
        for it in seq[start:]:
            if picked and abs(it[axis] - picked[-1][axis]) < gap:
                continue
            picked.append(it)
            if len(picked) == want:
                break
        if len(picked) < want:
            continue
        key = tuple(sorted(p["code"] for p in picked))
        if key in seen:
            continue
        seen.add(key)
        groups.append(picked)
        if len(groups) >= n_groups:
            break
    return groups


# Optional Paper II drills: a region and the states that make it up. The sites
# inside each drill are still read from the layers — nothing is typed by hand.
DRILL_REGIONS = [
    ("Western Ghats", ["Kerala", "Karnataka", "Tamil Nadu", "Goa", "Maharashtra"]),
    ("Himalayan states", ["Jammu and Kashmir", "Ladakh", "Himachal Pradesh", "Uttarakhand", "Sikkim"]),
    ("North-East", ["Assam", "Arunachal Pradesh", "Manipur", "Meghalaya", "Mizoram",
                     "Nagaland", "Tripura", "Sikkim"]),
    ("east coast", ["West Bengal", "Odisha", "Andhra Pradesh", "Tamil Nadu", "Puducherry"]),
    ("west coast", ["Gujarat", "Maharashtra", "Goa", "Karnataka", "Kerala"]),
    ("central Indian plateau", ["Madhya Pradesh", "Chhattisgarh", "Jharkhand", "Odisha", "Maharashtra"]),
    ("Ganga plain", ["Uttar Pradesh", "Bihar", "West Bengal", "Uttarakhand", "Haryana", "Punjab"]),
    ("Thar and Kachchh", ["Rajasthan", "Gujarat"]),
]


# --------------------------------------------------------------- curated facts
# (st_code, date, act/source, explain)
STATEHOOD = [
    ("36", "2 June 2014", "Andhra Pradesh Reorganisation Act, 2014",
     "Telangana was carved out of Andhra Pradesh on 2 June 2014 and was the 29th state at the time. "
     "After the 2019 reorganisation India has 28 states and 8 union territories."),
    ("05", "9 November 2000", "Uttar Pradesh Reorganisation Act, 2000",
     "Uttarakhand (then Uttaranchal) was carved out of Uttar Pradesh."),
    ("22", "1 November 2000", "Madhya Pradesh Reorganisation Act, 2000",
     "Chhattisgarh was carved out of Madhya Pradesh."),
    ("20", "15 November 2000", "Bihar Reorganisation Act, 2000",
     "Jharkhand was carved out of Bihar."),
    ("30", "30 May 1987", "Goa, Daman and Diu Reorganisation Act, 1987",
     "Goa became a state; Daman and Diu stayed a union territory."),
    ("15", "20 February 1987", "State of Mizoram Act, 1986",
     "Mizoram became the 23rd state, on the same day as Arunachal Pradesh."),
    ("12", "20 February 1987", "State of Arunachal Pradesh Act, 1986",
     "Arunachal Pradesh became a state on the same day as Mizoram."),
    ("11", "16 May 1975", "Constitution (36th Amendment) Act, 1975",
     "Sikkim became the 22nd state after the 1975 referendum abolished the monarchy."),
    ("14", "21 January 1972", "North-Eastern Areas (Reorganisation) Act, 1971",
     "Manipur, Tripura and Meghalaya all became states on this day."),
    ("16", "21 January 1972", "North-Eastern Areas (Reorganisation) Act, 1971",
     "Tripura became a state, having been a union territory since 1956."),
    ("17", "21 January 1972", "North-Eastern Areas (Reorganisation) Act, 1971",
     "Meghalaya became a state, having been an autonomous state within Assam since 1970."),
    ("02", "25 January 1971", "State of Himachal Pradesh Act, 1970",
     "Himachal Pradesh became the 18th state, from a union territory."),
    ("06", "1 November 1966", "Punjab Reorganisation Act, 1966",
     "Haryana was carved out of Punjab on a linguistic basis."),
    ("13", "1 December 1963", "State of Nagaland Act, 1962",
     "Nagaland became the 16th state."),
    ("24", "1 May 1960", "Bombay Reorganisation Act, 1960",
     "Gujarat was carved out of Bombay State, dividing it on a language basis."),
    ("27", "1 May 1960", "Bombay Reorganisation Act, 1960",
     "Maharashtra was formed from Bombay State on the same day as Gujarat."),
    ("21", "1 April 1936", "Government of India Act, 1935",
     "Odisha became a separate province on Utkal Divas, the first state formed on a linguistic basis in British India."),
    ("01", "31 October 2019", "Jammu and Kashmir Reorganisation Act, 2019",
     "Jammu and Kashmir became a union territory with a legislature."),
    ("38", "31 October 2019", "Jammu and Kashmir Reorganisation Act, 2019",
     "Ladakh became a union territory without a legislature."),
    ("26", "26 January 2020", "Dadra and Nagar Haveli and Daman and Diu (Merger of Union Territories) Act, 2019",
     "The two western union territories were merged into one."),
    ("07", "1 February 1992", "Constitution (69th Amendment) Act, 1991",
     "Delhi became the National Capital Territory with a legislative assembly."),
    ("37", "1 October 1953", "Andhra State Act, 1953",
     "Andhra was the first state created on a linguistic basis; it became Andhra Pradesh in 1956."),
    ("32", "1 November 1956", "States Reorganisation Act, 1956",
     "Kerala was formed by merging Travancore-Cochin with Malabar district."),
    ("29", "1 November 1956", "States Reorganisation Act, 1956",
     "Mysore State was formed in 1956 and renamed Karnataka in 1973."),
    ("08", "30 March 1949", "Covenant of the United State of Rajasthan",
     "Rajasthan completed its integration in stages, the last on 30 March 1949."),
    ("33", "14 January 1969", "Madras State (Alteration of Name) Act, 1968",
     "Madras State was renamed Tamil Nadu; it had been formed in 1956."),
]

# Longest rivers of India, and the classic exam identifiers.
RIVER_FACTS = [
    ("riv:ganga", "Which river is the longest in India and is joined by the Yamuna at Prayagraj?",
     "The Ganga is India's longest river. The Yamuna meets it at Prayagraj (Allahabad).",
     "NCERT, India Physical Environment, ch. 3"),
    ("riv:godavari", "Which is the longest river of the peninsular plateau?",
     "The Godavari, the 'Dakshin Ganga', is the longest peninsular river.",
     "NCERT, India Physical Environment, ch. 3"),
    ("riv:brahmaputra", "Which river is known as the Tsangpo in Tibet and the Dihang where it enters India?",
     "The Brahmaputra rises as the Tsangpo, enters India as the Dihang and is called the Brahmaputra in Assam.",
     "NCERT, India Physical Environment, ch. 3"),
    ("riv:narmada", "Which major river flows west through a rift valley between the Vindhya and Satpura ranges?",
     "The Narmada flows west through the Narmada rift valley and drains into the Arabian Sea.",
     "NCERT, India Physical Environment, ch. 3"),
    ("riv:tapi", "Which peninsular river flows west through a rift valley south of the Narmada?",
     "The Tapi (Tapti) also flows west through a rift valley, into the Gulf of Khambhat.",
     "NCERT, India Physical Environment, ch. 3"),
    ("riv:cauvery", "Which river is called the 'Ganga of the South' and is disputed between Karnataka and Tamil Nadu?",
     "The Cauvery rises in Talakaveri in the Brahmagiri hills of Karnataka.",
     "NCERT, India Physical Environment, ch. 3"),
    ("riv:krishna", "Which river rises near Mahabaleshwar and is the second longest east-flowing peninsular river?",
     "The Krishna rises near Mahabaleshwar in the Western Ghats and drains into the Bay of Bengal.",
     "NCERT, India Physical Environment, ch. 3"),
    ("riv:indus", "Which river is joined by the Sutlej at Panjnad in Pakistan, after the five Punjab rivers unite?",
     "The Indus receives the combined Punjab rivers at Panjnad before reaching the Arabian Sea.",
     "NCERT, India Physical Environment, ch. 3"),
    ("riv:sutlej", "Which river enters India through the Shipki La pass?",
     "The Sutlej rises in Tibet and enters India through Shipki La in Himachal Pradesh.",
     "NCERT, India Physical Environment, ch. 3"),
    ("riv:beas", "Which river joins the Sutlej near Harike in Punjab?",
     "The Beas rises near Rohtang Pass and meets the Sutlej at Harike.",
     "NCERT, India Physical Environment, ch. 3"),
    ("riv:chenab", "Which river is formed by the union of the Chandra and Bhaga streams in Himachal Pradesh?",
     "The Chenab (Chandrabhaga) is formed from the Chandra and Bhaga and flows into Pakistan.",
     "NCERT, India Physical Environment, ch. 3"),
    ("riv:jhelum", "Which river flows through the Wular lake and the Kashmir valley?",
     "The Jhelum rises at Verinag and drains the Kashmir valley through Wular lake.",
     "NCERT, India Physical Environment, ch. 3"),
    ("riv:yamuna", "Which river rises from the Yamunotri glacier and is the longest tributary of the Ganga?",
     "The Yamuna is the Ganga's longest tributary; it joins at Prayagraj.",
     "NCERT, India Physical Environment, ch. 3"),
    ("riv:chambal", "Which tributary of the Yamuna is known for its badland ravines and the Gandhi Sagar dam?",
     "The Chambal drains the Malwa plateau and is known for its ravines.",
     "NCERT, India Physical Environment, ch. 3"),
    ("riv:betwa", "Which tributary of the Yamuna rises in the Vindhyas and passes Orchha and Jhansi?",
     "The Betwa rises in the Vindhyan range and joins the Yamuna in Uttar Pradesh.",
     "NCERT, India Physical Environment, ch. 3"),
    ("riv:son", "Which major southern tributary of the Ganga rises in the Amarkantak plateau?",
     "The Son rises near Amarkantak and joins the Ganga near Patna.",
     "NCERT, India Physical Environment, ch. 3"),
    ("riv:ghaghara", "Which tributary of the Ganga rises in Nepal and is called the Karnali there?",
     "The Ghaghara (Karnali) rises in Nepal and joins the Ganga in Uttar Pradesh.",
     "NCERT, India Physical Environment, ch. 3"),
    ("riv:gandak", "Which tributary of the Ganga rises in Nepal and is also called the Narayani?",
     "The Gandak (Narayani) rises in Nepal and joins the Ganga near Hajipur.",
     "NCERT, India Physical Environment, ch. 3"),
    ("riv:tista", "Which tributary of the Brahmaputra rises in the Chumbi valley near Sikkim?",
     "The Tista rises in the Chumbi valley and joins the Brahmaputra in Bangladesh.",
     "NCERT, India Physical Environment, ch. 3"),
    ("riv:brahmani", "Which river of Odisha is formed by the union of the Koel and Sankh?",
     "The Brahmani forms where the South Koel and the Sankh meet, and joins the Bay of Bengal.",
     "NCERT, India Physical Environment, ch. 3"),
    ("riv:wainganga", "Which tributary of the Godavari drains the Chota Nagpur and Nagpur region?",
     "The Wainganga is a major northern tributary of the Godavari.",
     "NCERT, India Physical Environment, ch. 3"),
    ("riv:indravati", "Which tributary of the Godavari rises in the Bastar region of Chhattisgarh?",
     "The Indravati rises in the Bastar plateau and joins the Godavari.",
     "NCERT, India Physical Environment, ch. 3"),
    ("riv:tungabhadra", "Which tributary of the Krishna is formed by the union of the Tunga and Bhadra?",
     "The Tungabhadra rises in the Western Ghats and joins the Krishna in Andhra Pradesh.",
     "NCERT, India Physical Environment, ch. 3"),
    ("riv:banas", "Which river of Rajasthan drains into the Chambal and is known for the Bisalpur dam?",
     "The Banas is a seasonal river of Rajasthan that joins the Chambal.",
     "NCERT, India Physical Environment, ch. 3"),
    ("riv:mahi", "Which west-flowing river rises in Madhya Pradesh and drains into the Gulf of Khambhat?",
     "The Mahi flows through Madhya Pradesh, Rajasthan and Gujarat.",
     "NCERT, India Physical Environment, ch. 3"),
]

RANGE_FACTS = [
    ("rng:himalayas", "Which mountain system is divided into the Trans-Himalaya, Greater, Lesser and Outer Himalaya?",
     "The Himalayas run in four parallel divisions; the Shiwaliks are the outermost.",
     "NCERT, India Physical Environment, ch. 2"),
    ("rng:deccan-plateau", "Which plateau is bounded by the Satpura, the Western Ghats and the Eastern Ghats?",
     "The Deccan plateau is the large triangular plateau between the two Ghats.",
     "NCERT, India Physical Environment, ch. 2"),
    ("rng:western-ghats", "Which range is a continuous escarpment along the western edge of the Deccan and includes Anamudi?",
     "The Western Ghats (Sahyadri) run continuously along the west coast; Anamudi is its highest peak.",
     "NCERT, India Physical Environment, ch. 2"),
    ("rng:eastern-ghats", "Which range is discontinuous and lies along the east coast, cut by the Godavari and Krishna?",
     "The Eastern Ghats are broken by the major east-flowing rivers.",
     "NCERT, India Physical Environment, ch. 2"),
    ("rng:vindhya-range", "Which range separates north India from the Deccan and forms the northern edge of the Narmada valley?",
     "The Vindhyas form the northern boundary of the peninsular plateau.",
     "NCERT, India Physical Environment, ch. 2"),
    ("rng:satpura-range", "Which range lies south of the Narmada valley and includes Dhupgarh?",
     "The Satpura range runs south of the Narmada, with Dhupgarh as its highest point.",
     "NCERT, India Physical Environment, ch. 2"),
    ("rng:arvalli-ra", "Which is the oldest fold mountain range in India, running through Rajasthan?",
     "The Aravalli is a relict Precambrian fold belt; Guru Shikhar is its highest point.",
     "NCERT, India Physical Environment, ch. 2"),
    ("rng:chota-n-gpur-plateau", "Which plateau, drained by the Damodar and Subarnarekha, holds India's main coal and iron belt?",
     "The Chota Nagpur plateau is the mineral core of eastern India.",
     "NCERT, India Physical Environment, ch. 2"),
    ("rng:khasi-hills", "Which hills of Meghalaya record the world's heaviest rainfall at Mawsynram?",
     "The Khasi hills receive the monsoon first and record the highest rainfall on earth.",
     "NCERT, India Physical Environment, ch. 2"),
    ("rng:naga-hills", "Which hills lie between the Brahmaputra valley and Myanmar and form the Patkai range?",
     "The Naga hills run along the Nagaland-Myanmar border and form the Patkai range.",
     "NCERT, India Physical Environment, ch. 2"),
    ("rng:siwalik-hills", "Which is the outermost and youngest range of the Himalayan system?",
     "The Shiwaliks are the southernmost Himalayan division, made of unconsolidated sediment.",
     "NCERT, India Physical Environment, ch. 2"),
    ("rng:karakoram-ra", "Which range holds K2 and the Siachen glacier?",
     "The Karakoram lies north of the western Himalaya and holds K2.",
     "NCERT, India Physical Environment, ch. 2"),
]

# Well-known parks, matched by name against data/themes/parks.geojson.
FAMOUS_PARKS = [
    "Kaziranga", "Gir", "Sundarban", "Jim Corbett", "Ranthambore", "Bandipur",
    "Periyar", "Kanha", "Bandhavgarh", "Satpura", "Nagarjuna Sagar", "Valley of Flowers",
    "Hemis", "Dachigam", "Manas", "Namdapha", "Palamau", "Betla", "Simlipal",
    "Bhitarkanika", "Nal Sarovar", "Velavadar", "Kachchh Desert", "Desert",
    "Nanda Devi", "Great Himalayan", "Keibul Lamjao", "Keoladeo", "Melghat",
    "Pench", "Tadoba", "Navegaon", "Bor", "Mudumalai", "Anamalai", "Mukurthi",
    "Silent Valley", "Eravikulam", "Rajaji", "Sariska", "Mukundra", "Kumbhalgarh",
    "Gorumara", "Neora Valley", "Jaldapara", "Dihang-Dibang", "Kanger",
    "Balpakram", "Intanki", "Dampa", "Kanha", "Saddle Peak", "Mahatma Gandhi",
    "Ranganathittu", "Bhadra", "Kudremukh", "Biligiri", "Nokrek", "Sessa Orchid",
    "Pulicat", "Point Calimere", "Vedanthangal", "Gulf of Mannar",
]

# Countries whose geography is settled and worth a map-click question.
WORLD_FACTS = [
    ("IDN", "Click the world's largest archipelago country.", "Indonesia spans over 17,000 islands."),
    ("TUR", "Click the country that straddles the Bosphorus and sits in both Europe and Asia.", "Türkiye spans the strait at Istanbul."),
    ("EGY", "Click the country whose Suez Canal links the Mediterranean and the Red Sea.", "Egypt controls the Suez Canal."),
    ("PAN", "Click the country whose canal links the Atlantic and the Pacific.", "Panama controls the Panama Canal."),
    ("IRN", "Click the country that controls the northern shore of the Strait of Hormuz.", "Iran lies north of Hormuz."),
    ("MYS", "Click the country on the Malay Peninsula beside the Strait of Malacca.", "Malaysia faces the Malacca Strait."),
    ("YEM", "Click the country on the Arabian side of Bab-el-Mandeb.", "Yemen faces the Bab-el-Mandeb strait."),
    ("GIB", None, None),
    ("NPL", "Click the landlocked Himalayan country that borders India on three sides.", "Nepal is landlocked between India and China."),
    ("BTN", "Click the country that measures its development by Gross National Happiness.", "Bhutan borders India on three sides."),
    ("MDV", "Click the country that is the world's lowest-lying nation by average elevation.", "The Maldives averages about 1.5 m above sea level."),
    ("LKA", "Click the island country separated from India by the Palk Strait.", "Sri Lanka lies across the Palk Strait and Gulf of Mannar."),
    ("RUS", "Click the country with the largest land area in the world.", "Russia covers about 17.1 million km²."),
    ("CHL", "Click the country that runs 4,300 km north-south along the Atacama desert.", "Chile is the world's longest north-south country."),
    ("ZAF", "Click the country with three capital cities.", "South Africa: Pretoria (executive), Cape Town (legislative), Bloemfontein (judicial)."),
    ("AUS", "Click the country that is both a continent and a country.", "Australia is the smallest continent and a single country."),
    ("CAN", "Click the country with the longest coastline in the world.", "Canada's coastline is the world's longest."),
    ("MNG", "Click the country with the lowest population density.", "Mongolia has the lowest population density of any country."),
    ("SGP", "Click the island city-state at the southern tip of the Malay Peninsula.", "Singapore sits at the southern end of the peninsula."),
    ("KOR", "Click the country whose eastern coast faces the Sea of Japan (East Sea).", "South Korea faces the Sea of Japan to its east."),
]


def main():
    states = load("data/india-states.geojson")
    st_by_name = {f["properties"]["st_nm"]: str(f["properties"]["st_code"]) for f in states["features"]}
    st_name = {v: k for k, v in st_by_name.items()}

    index = load("data/districts/_index.json")
    indicators = load("data/meta/indicators.json")
    capitals = load("data/meta/capitals.json")
    fids = load("data/meta/feature-ids.json")
    ramsar = load("data/themes/ramsar.geojson")
    parks = load("data/themes/parks.geojson")

    # district polygons, for the point-in-polygon questions
    districts = []
    for entry in index:
        geo = load(os.path.join("data", "districts", entry["file"]))
        for feat in geo["features"]:
            districts.append((shape(feat["geometry"]), feat["properties"]))
    print(f"  loaded {len(districts)} district polygons")

    def district_at(lon, lat):
        pt = Point(lon, lat)
        for geom, props in districts:
            if geom.contains(pt):
                return props
        return None

    qs = []
    counter = [0]

    def add(type_, question, answer_code, level, explain, tags, source, origin,
            choices=None, region=None, difficulty=1, exam=None, **extra):
        counter[0] += 1
        q = {
            "id": f"q{counter[0]:03d}",
            "type": type_,
            "question": question,
            "answer_code": answer_code,
            "level": level,
            "explain": explain,
            "tags": tags,
            "source": source,
            "origin": origin,
            "difficulty": difficulty,
            "exam": exam or ["upsc"],
        }
        if choices:
            q["choices"] = choices
        if region:
            q["region"] = region
        # practice-format fields: items/answer_order (order-sequence), pairs and
        # answer_index (pair-match), sites and model_key_points (optional-drill)
        q.update({k: v for k, v in extra.items() if v is not None})
        qs.append(q)

    # ---------------------------------------------------------- 1. statehood
    for st_code, date, act, explain in STATEHOOD:
        add("map-click", f"Click the state formed on {date}.", st_code, "state", explain,
            ["polity", "statehood"], act, "curated", difficulty=2)

    # ------------------------------------------------------- 2. capitals → state
    cap_first = {}
    for st_code, entries in capitals.items():
        if st_code == "_meta" or not entries:
            continue
        cap_first[st_code] = entries[0]
    for st_code, entry in sorted(cap_first.items(), key=lambda kv: int(kv[0])):
        add("map-click", f"Click the state or UT whose capital is {display_name(entry['name'])}.",
            st_code, "state",
            f"{display_name(entry['name'])} is the capital of {st_name.get(st_code, entry['state'])}.",
            ["polity", "capitals"], "Government of India state profiles", "derived", difficulty=1)

    # --------------------------------------------------- 3. name the capital
    for st_code, entry in sorted(cap_first.items(), key=lambda kv: int(kv[0])):
        fid = "cap:" + slug(entry["name"])
        if fid not in fids:
            continue
        add("name-it", f"Name the capital of {st_name.get(st_code, entry['state'])}.",
            fid, "capital",
            f"{display_name(entry['name'])} is the capital of {st_name.get(st_code, entry['state'])}.",
            ["polity", "capitals"], "Government of India state profiles", "derived", difficulty=1)

    # --------------------------------------- 4. the district a capital sits in
    district_qs = 0
    for st_code, entry in sorted(cap_first.items(), key=lambda kv: int(kv[0])):
        props = district_at(entry["lon"], entry["lat"])
        if not props:
            continue
        add("map-click",
            f"Click the district in which {display_name(entry['name'])}, the capital of {st_name.get(st_code, entry['state'])}, is located.",
            str(props["dt_code"]), "district",
            f"{display_name(entry['name'])} lies in {props['district']} district, {props['st_nm']}.",
            ["polity", "districts"], "Computed from this atlas's district boundaries", "derived", difficulty=2)
        district_qs += 1

    # ------------------------------------------------- 5. Ramsar sites by state
    seen_sites = set()
    ramsar_qs = 0
    for feat in ramsar["features"]:
        p = feat["properties"]
        name, st = p.get("name"), p.get("state")
        if not name or not st or name in seen_sites or st not in st_by_name:
            continue
        seen_sites.add(name)
        add("map-click", f"Click the state or UT in which the {name} Ramsar wetland lies.",
            st_by_name[st], "state",
            f"{name} is a Ramsar site in {st}.",
            ["ecology", "ramsar"], "Bharatmaps / Parivesh Ramsar layer (MoEFCC)", "derived", difficulty=2)
        ramsar_qs += 1

    # ------------------------------------------------------ 6. parks by state
    park_qs = 0
    used_parks = set()
    for want in FAMOUS_PARKS:
        for feat in parks["features"]:
            p = feat["properties"]
            name, st = p.get("name"), p.get("state")
            if not name or not st or name in used_parks:
                continue
            if want.lower() not in name.lower():
                continue
            if st not in st_by_name:
                continue
            used_parks.add(name)
            add("map-click", f"Click the state or UT in which {name} is located.",
                st_by_name[st], "state",
                f"{name} lies in {st}.",
                ["ecology", "protected-areas"], "MoEFCC protected areas via PM GatiShakti", "derived", difficulty=2)
            park_qs += 1
            break

    # ------------------------------------------------------------ 7. rivers
    for fid, question, explain, source in RIVER_FACTS:
        if fid not in fids:
            print(f"  skip river fact, no such fid: {fid}", file=sys.stderr)
            continue
        add("name-it", question, fid, "river", explain, ["drainage", "rivers"], source, "curated", difficulty=2)

    # ------------------------------------------------------------ 8. ranges
    for fid, question, explain, source in RANGE_FACTS:
        if fid not in fids:
            print(f"  skip range fact, no such fid: {fid}", file=sys.stderr)
            continue
        add("name-it", question, fid, "range", explain, ["physiography", "ranges"], source, "curated", difficulty=2)

    # --------------------------------- 9. Tropic of Cancer / standard meridian
    tropic = LineString([(60, 23.5), (100, 23.5)])
    ist = LineString([(82.5, 5), (82.5, 38)])
    tropic_states, ist_states = set(), set()
    for feat in states["features"]:
        geom = shape(feat["geometry"])
        code = str(feat["properties"]["st_code"])
        if geom.intersects(tropic):
            tropic_states.add(code)
        if geom.intersects(ist):
            ist_states.add(code)
    outside = sorted(c for c in st_by_name.values() if c not in tropic_states)
    ist_outside = sorted(c for c in st_by_name.values() if c not in ist_states)
    for i, code in enumerate(sorted(tropic_states)):
        wrong = [outside[(i * 3 + k) % len(outside)] for k in range(3)]
        add("identify-highlighted",
            "Which of these states does the Tropic of Cancer (23.5°N) actually pass through?",
            code, "state",
            f"The Tropic of Cancer (23.5°N) crosses {st_name.get(code)}. It crosses eight states: Gujarat, Rajasthan, Madhya Pradesh, Chhattisgarh, Jharkhand, West Bengal, Tripura and Mizoram.",
            ["physiography", "grids"], "Computed from this atlas's state boundaries at 23.5°N", "derived",
            choices=[code] + wrong, difficulty=2)
    for i, code in enumerate(sorted(ist_states)):
        wrong = [ist_outside[(i * 3 + k) % len(ist_outside)] for k in range(3)]
        add("identify-highlighted",
            "Which of these states does the 82.5°E meridian — the basis of Indian Standard Time — pass through?",
            code, "state",
            f"The 82.5°E meridian, on which Indian Standard Time is based, crosses {st_name.get(code)}.",
            ["physiography", "grids"], "Computed from this atlas's state boundaries at 82.5°E", "derived",
            difficulty=3, choices=[code] + wrong)

    # -------------------------------------------- 10. extremes from indicators
    by_area = sorted(indicators.items(), key=lambda kv: -kv[1]["area_km2"])
    by_dist = sorted(indicators.items(), key=lambda kv: -kv[1]["districts"])
    add("map-click", "Click the state with the largest area on this map.", by_area[0][0], "state",
        f"{st_name[by_area[0][0]]} is the largest state by mapped area; only Ladakh and Jammu & Kashmir as UTs come close.",
        ["polity", "area"], "Computed from this atlas's boundary file", "derived", difficulty=1)
    add("map-click", "Click the state with the most districts in this build.", by_dist[0][0], "state",
        f"{st_name[by_dist[0][0]]} has {by_dist[0][1]['districts']} districts, the most of any state here.",
        ["polity", "districts"], "Computed from this atlas's district files", "derived", difficulty=2)
    uts = {"04", "07", "26", "31", "34", "35", "38"}
    fewest_state = next(c for c, v in by_dist[::-1] if c not in uts)
    add("map-click", "Click the state with the fewest districts among the states (union territories do not count).",
        fewest_state, "state",
        f"{st_name[fewest_state]} has {indicators[fewest_state]['districts']} districts, the fewest of any state in this build.",
        ["polity", "districts"], "Computed from this atlas's district files", "derived", difficulty=3)

    # --------------------------------------------------------- 11. world
    for iso3, question, explain in WORLD_FACTS:
        if not question:
            continue
        add("map-click", question, iso3, "country", explain,
            ["world", "geography"], "Natural Earth 1:50m Admin-0 and standard world geography references",
            "curated", difficulty=2, exam=["upsc"])

    # ------------------------------------------------------- 12. region sets
    northeast = ["12", "13", "14", "15", "16", "17", "18"]
    coastal = ["24", "27", "29", "30", "32", "33", "37", "21", "19", "14"]
    for code in northeast:
        add("identify-highlighted", "This state is one of the eight North-Eastern states — which one is it?",
            code, "state",
            f"{st_name.get(code)} is one of the North-Eastern states (with Assam, Arunachal Pradesh, Manipur, Meghalaya, Mizoram, Nagaland and Tripura; Sikkim is counted separately as part of the North-East in most administrative lists).",
            ["polity", "regions"], "Computed from this atlas's state boundaries", "derived",
            region="northeast", difficulty=2, choices=[code, "09", "23", "08"])
    for code in coastal[:6]:
        add("identify-highlighted", "This state has a coastline on the mainland — which one is it?",
            code, "state",
            f"{st_name.get(code)} is a coastal state.",
            ["physiography", "coastline"], "Computed from this atlas's state boundaries", "derived",
            region="coast", difficulty=2, choices=[code, "23", "06", "20"])

    # ------------------------ 13. order-sequence drills (derived, N→S / E→W)
    river_pts = layer_points("data/themes/rivers.geojson", "riv:", fids)
    park_pts = layer_points("data/themes/parks.geojson", "park:", fids)
    ramsar_pts = layer_points("data/themes/ramsar.geojson", "ram:", fids)
    cap_pts = []
    cap_name_uses = {}
    for st_code, entry in cap_first.items():
        cap_name_uses[entry["name"]] = cap_name_uses.get(entry["name"], 0) + 1
    for st_code, entry in cap_first.items():
        fid = "cap:" + slug(entry["name"])
        if fid in fids and entry.get("lon") is not None:
            cap_pts.append({"code": fid, "label": display_name(entry["name"]),
                            "lon": entry["lon"], "lat": entry["lat"],
                            "props": {"state": st_name.get(st_code, entry.get("state")),
                                      "shared": cap_name_uses[entry["name"]] > 1}})

    # famous parks first: UPSC asks about the ones a candidate has heard of
    park_pts.sort(key=lambda d: (0 if any(w.lower() in d["label"].lower() for w in FAMOUS_PARKS) else 1,
                                 -(d["props"].get("area_km2") or 0)))

    def add_order(items, level, kind, axis, reverse, gap, n_groups, tags, source, basis):
        if axis == "lat":
            direction = "north to south" if reverse else "south to north"
            unit = "°N"
        else:
            direction = "east to west" if reverse else "west to east"
            unit = "°E"
        made = 0
        for gi, group in enumerate(order_groups(items, axis, reverse, gap, n_groups)):
            codes = [d["code"] for d in group]
            shown = group[gi % len(group):] + group[:gi % len(group)]
            listing = ", ".join(f"{d['label']} ({d[axis]:.1f}{unit})" for d in group)
            add("order-sequence",
                f"Arrange these four {kind} in order from {direction}.",
                codes[0], level,
                f"Reading {direction}, by {basis}: {listing}.",
                tags, source, "derived", difficulty=3,
                items=[{"code": d["code"], "label": d["label"]} for d in shown],
                answer_order=codes, direction=direction.replace(" ", "-"), axis=axis)
            made += 1
        return made

    order_qs = 0
    order_qs += add_order(river_pts, "river", "rivers", "lat", True, 1.6, 7,
                          ["drainage", "rivers"],
                          "Computed from this atlas's river geometry",
                          "the midpoint of each mapped river course")
    order_qs += add_order(river_pts, "river", "rivers", "lon", True, 1.6, 7,
                          ["drainage", "rivers"],
                          "Computed from this atlas's river geometry",
                          "the midpoint of each mapped river course")
    order_qs += add_order(park_pts, "park", "national parks and sanctuaries", "lat", True, 1.6, 8,
                          ["ecology", "protected-areas"],
                          "Computed from this atlas's protected-area geometry",
                          "the centre of each mapped protected area")
    order_qs += add_order(park_pts, "park", "national parks and sanctuaries", "lon", True, 1.6, 8,
                          ["ecology", "protected-areas"],
                          "Computed from this atlas's protected-area geometry",
                          "the centre of each mapped protected area")
    order_qs += add_order(cap_pts, "capital", "state capitals", "lat", True, 1.5, 7,
                          ["polity", "capitals"],
                          "Computed from this atlas's capital coordinates",
                          "each capital's mapped point")
    order_qs += add_order(ramsar_pts, "ramsar", "Ramsar wetlands", "lon", True, 1.6, 6,
                          ["ecology", "ramsar"],
                          "Computed from this atlas's Ramsar geometry",
                          "the centre of each mapped wetland")

    # ------------------------------ 14. pair-match (UPSC "how many pairs?")
    # Only pairs whose second half is a single, unambiguous value in the layer are
    # used: a capital belongs to exactly one state, and a Ramsar wetland sits in
    # one state. A protected area that straddles two states is left out, because
    # "wrong state" would then not be provably wrong.
    pair_qs = 0

    def add_pairs(items, value_key, header, level, tags, source, n_groups):
        cands = [d for d in items if d["props"].get(value_key)]
        used = set()
        cycle = [1, 2, 3, 2, 1, 3]
        pool = sorted(st_by_name)
        made = 0
        for start in range(len(cands) - 2):
            if made >= n_groups:
                break
            trio = cands[start:start + 3]
            if len(trio) < 3:
                break
            values = [d["props"][value_key] for d in trio]
            if len(set(values)) < 3:
                continue
            key = tuple(sorted(d["code"] for d in trio))
            if key in used:
                continue
            n_correct = cycle[made % len(cycle)]
            flags = [True] * n_correct + [False] * (3 - n_correct)
            shift = made % 3
            flags = flags[shift:] + flags[:shift]
            wrong_pool = [s for s in pool if s not in values]
            pairs, lines, why = [], [], []
            for j, d in enumerate(trio):
                true_value = d["props"][value_key]
                value = true_value if flags[j] else wrong_pool[j % len(wrong_pool)]
                pairs.append({"label": d["label"], "value": value,
                              "correct": flags[j], "code": d["code"]})
                lines.append(f"{j + 1}. {d['label']} — {value}")
                if flags[j]:
                    why.append(f"Pair {j + 1} is correctly matched: {d['label']} is in {true_value}.")
                else:
                    why.append(f"Pair {j + 1} is wrong: {d['label']} is in {true_value}, not {value}.")
            used.add(key)
            add("pair-match",
                f"Consider the following pairs ({header}):\n\n" + "\n".join(lines) +
                "\n\nHow many of the above pairs are correctly matched?",
                next(p["code"] for p in pairs if p["correct"]), level,
                " ".join(why), tags, source, "derived", difficulty=3,
                choices=["Only one", "Only two", "All three", "None"],
                pairs=pairs, answer_index={0: 3, 1: 0, 2: 1, 3: 2}[n_correct])
            made += 1
        return made

    pair_qs += add_pairs([d for d in cap_pts if not d["props"].get("shared")], "state",
                         "capital — state", "capital", ["polity", "capitals"],
                         "Government of India state profiles, computed against this atlas's capitals layer", 22)
    pair_qs += add_pairs(ramsar_pts, "state", "Ramsar wetland — state", "ramsar",
                         ["ecology", "ramsar"],
                         "Bharatmaps / Parivesh Ramsar layer (MoEFCC), computed from this atlas", 22)

    # ------------------- 15. optional-drill (Geography Optional Paper II)
    drill_qs = 0

    def add_drill(sites, where, theme, level, tags, source):
        nonlocal drill_qs
        sites = sites[:10]
        if len(sites) < 8:
            return 0
        lines = []
        key_points = []
        for i, d in enumerate(sites):
            p = d["props"]
            where_bits = [b for b in (p.get("district"), p.get("state")) if b]
            lines.append(f"{i + 1}. {d['label']}" + (f" ({', '.join(where_bits)})" if where_bits else ""))
            bits = [d["label"]]
            if isinstance(p.get("area_km2"), (int, float)):
                bits.append(f"{p['area_km2']:,.0f} km²")
            if p.get("category"):
                bits.append(p["category"])
            if p.get("since"):
                bits.append(f"notified {p['since']}")
            if where_bits:
                bits.append(", ".join(where_bits))
            key_points.append(bits[0] + (" — " + ", ".join(bits[1:]) if len(bits) > 1 else ""))
        add("optional-drill",
            f"Geography Optional Paper II drill. On a blind outline map, locate these {len(sites)} "
            f"{theme} {where}. Then write a 30-word note on any two of them.\n\n"
            + "\n".join(lines),
            sites[0]["code"], level,
            f"Ten sites, each with its state, and for protected areas its area and year of "
            f"notification, read from this atlas's own layer. Check your own note against the "
            f"model key points before you mark the drill done.",
            tags, source, "derived", difficulty=3,
            sites=[{"code": d["code"], "label": d["label"],
                    "state": d["props"].get("state")} for d in sites],
            model_key_points=key_points, notepad_words=30)
        drill_qs += 1
        return 1

    # One drill per state, ordered by how many sites that state holds. Framing the
    # drill by state keeps the claim to what the layer actually records: a park is
    # in a state, not in a physiographic region this build does not delineate.
    park_by_state = {}
    for d in park_pts:
        st = d["props"].get("state")
        if st:
            park_by_state.setdefault(st, []).append(d)
    for st, sites in sorted(park_by_state.items(), key=lambda kv: (-len(kv[1]), kv[0]))[:12]:
        add_drill(sites, f"in {st}", "protected areas", "park", ["ecology", "protected-areas"],
                  "MoEFCC protected areas via PM GatiShakti (CC0)")

    ramsar_by_state = {}
    for d in ramsar_pts:
        st = d["props"].get("state")
        if st:
            ramsar_by_state.setdefault(st, []).append(d)
    for st, sites in sorted(ramsar_by_state.items(), key=lambda kv: (-len(kv[1]), kv[0])):
        if drill_qs >= 16:
            break
        add_drill(sites, f"in {st}", "Ramsar wetlands", "ramsar", ["ecology", "ramsar"],
                  "Bharatmaps / Parivesh Ramsar layer (MoEFCC)")

    # ------------------------------------------------------------- write out
    payload = {
        "_meta": {
            "schema": "HOW-TO-EXTEND.md §7, plus optional exam, region, difficulty, choices, origin, and the "
                      "practice-format fields: items + answer_order + direction + axis (order-sequence), "
                      "pairs + answer_index (pair-match), sites + model_key_points + notepad_words (optional-drill)",
            "note": "Answers are codes: st_code, dt_code, iso3, or a fid from data/meta/feature-ids.json. "
                    "origin=derived means the answer was computed from this atlas's own layers; origin=curated "
                    "means it was written from the named source. No pyq field: see SOURCES-NOTES.md.",
            "generated": "2026-12-15",
            "count": len(qs),
        },
        "questions": qs,
    }
    with open("data/meta/questions.json", "w", encoding="utf-8") as fh:
        json.dump(payload, fh, indent=1, ensure_ascii=False)

    from collections import Counter
    levels = Counter(q["level"] for q in qs)
    types = Counter(q["type"] for q in qs)
    origins = Counter(q["origin"] for q in qs)
    print(f"  {len(qs)} questions")
    print("  by level:", dict(levels))
    print("  by type: ", dict(types))
    print("  by origin:", dict(origins))
    print(f"  district questions: {district_qs}, ramsar: {ramsar_qs}, parks: {park_qs}")
    print(f"  practice drills: order-sequence {order_qs}, pair-match {pair_qs}, optional-drill {drill_qs}")
    print(f"  tropic states: {sorted(tropic_states)}")
    print(f"  IST states: {sorted(ist_states)}")


if __name__ == "__main__":
    main()

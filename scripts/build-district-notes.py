#!/usr/bin/env python3
"""Build data/notes/districts-notes.json.

    python3 scripts/build-district-notes.py

Three inputs, in this order of trust
------------------------------------
1. **Derived from this atlas's own layers.** Which district polygon contains each
   state capital, each Ramsar site and each mapped park is a fact the geometry
   settles; nothing here can drift from the map the aspirant is looking at.
2. **Curated.** A hand-written table below, one line per district, each carrying the
   source it came from (UNESCO World Heritage List, the GI Registry, CWC dam
   register, NCERT). A curated entry whose district is not in this build is dropped
   with a warning rather than attached to a guess.
3. **Enrichment.** Parks are only named for districts that already have a note, so
   the file stays a set of study cards instead of 300 near-empty stubs.

Keyed by `dt_code`, which data/meta/district-codes.json holds stable across rebuilds.
"""
import glob
import json
import os
import re
import sys

from shapely.geometry import Point, shape

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(ROOT)

UNESCO = "UNESCO World Heritage List, whc.unesco.org"
GI = "Geographical Indications Registry, Chennai (ipindia.gov.in)"
CWC = "Central Water Commission, National Register of Large Dams"
NCERT = "NCERT, India Physical Environment"

# (state, district, [notes], source)
CURATED = [
    ("Uttar Pradesh", "Agra", [
        "Taj Mahal — UNESCO World Heritage, inscribed 1983.",
        "Agra Fort — UNESCO, 1983.",
        "Fatehpur Sikri, the Akbar-era capital, lies in this district — UNESCO, 1986.",
    ], UNESCO),
    ("Uttar Pradesh", "Varanasi", [
        "Banarasi (Banaras brocades and saris) carries a Geographical Indication.",
        "Sarnath, where the Buddha gave his first sermon, is 10 km from the city.",
        "The Ganga flows north here, which is why the ghats line the west bank.",
    ], GI),
    ("Uttar Pradesh", "Prayagraj", [
        "Confluence (sangam) of the Ganga, Yamuna and the mythical Saraswati.",
        "Kumbh Mela was inscribed on UNESCO's Intangible Cultural Heritage list in 2017.",
        "The 82.5°E standard meridian passes close to the city.",
    ], UNESCO),
    ("Uttar Pradesh", "Lucknow", [
        "Capital of Uttar Pradesh; the 82.5°E meridian passes through the district.",
        "Chikankari embroidery carries a Geographical Indication.",
    ], GI),
    ("Uttar Pradesh", "Sonbhadra", [
        "Rihand dam (Govind Ballabh Pant Sagar) — India's largest reservoir by capacity when built.",
        "The district borders Madhya Pradesh, Chhattisgarh and Jharkhand.",
    ], CWC),
    ("Uttar Pradesh", "Jhansi", [
        "Rani Lakshmibai's fort city on the Betwa, in the Bundelkhand upland.",
    ], NCERT),
    ("Uttar Pradesh", "Kushinagar", [
        "Mahaparinirvana site of the Buddha; a major Buddhist pilgrimage centre.",
    ], NCERT),
    ("Madhya Pradesh", "Raisen", [
        "Sanchi Stupa — UNESCO, 1989.",
        "Bhimbetka rock shelters — UNESCO, 2003.",
    ], UNESCO),
    ("Madhya Pradesh", "Chhatarpur", [
        "Khajuraho group of temples — UNESCO, 1986.",
    ], UNESCO),
    ("Madhya Pradesh", "Bhopal", [
        "Capital of Madhya Pradesh since 1956; the Upper Lake is one of India's oldest man-made lakes.",
    ], NCERT),
    ("Madhya Pradesh", "Khandwa", [
        "Indira Sagar dam on the Narmada, and Omkareshwar downstream — one of the twelve jyotirlingas.",
    ], CWC),
    ("Madhya Pradesh", "Mandsaur", [
        "Gandhi Sagar dam, the first major dam on the Chambal.",
    ], CWC),
    ("Madhya Pradesh", "Ashoknagar", [
        "Chanderi, in this district, gives its name to the Chanderi fabric GI.",
    ], GI),
    ("Madhya Pradesh", "Khargone", [
        "Maheshwari saree weaving carries a Geographical Indication.",
    ], GI),
    ("Rajasthan", "Jaipur", [
        "Jantar Mantar — UNESCO, 2010.",
        "Amber Fort is part of the Hill Forts of Rajasthan — UNESCO, 2013.",
        "The walled city of Jaipur — UNESCO, 2019.",
    ], UNESCO),
    ("Rajasthan", "Chittorgarh", [
        "Chittorgarh Fort — Hill Forts of Rajasthan, UNESCO 2013.",
        "Rana Pratap Sagar dam on the Chambal lies in the district.",
    ], UNESCO),
    ("Rajasthan", "Jaisalmer", [
        "Jaisalmer Fort — Hill Forts of Rajasthan, UNESCO 2013.",
        "The district is almost entirely Thar desert; the Indira Gandhi Canal ends here.",
    ], UNESCO),
    ("Rajasthan", "Rajsamand", [
        "Kumbhalgarh Fort — Hill Forts of Rajasthan, UNESCO 2013.",
    ], UNESCO),
    ("Rajasthan", "Sawai Madhopur", [
        "Ranthambore Fort — Hill Forts of Rajasthan, UNESCO 2013.",
        "Ranthambore National Park is one of the original Project Tiger reserves of 1973.",
    ], UNESCO),
    ("Rajasthan", "Bharatpur", [
        "Keoladeo National Park — UNESCO 1985 and a Ramsar site since 1981.",
        "The park is a man-made wetland at the confluence of the Gambhir and Banganga.",
    ], UNESCO),
    ("Rajasthan", "Bikaner", [
        "Bikaneri bhujia carries a Geographical Indication.",
    ], GI),
    ("Rajasthan", "Kota", [
        "Kota doria weaving carries a Geographical Indication.",
        "The Chambal is dammed at Kota barrage downstream of the city.",
    ], GI),
    ("Gujarat", "Ahmedabad", [
        "Historic City of Ahmedabad — UNESCO, 2017.",
        "Lothal, the Harappan dockyard, lies in Dholka taluka of this district.",
    ], UNESCO),
    ("Gujarat", "Patan", [
        "Rani ki Vav, a stepwell of the Solanki period — UNESCO, 2014.",
    ], UNESCO),
    ("Gujarat", "Panchmahal", [
        "Champaner-Pavagadh Archaeological Park — UNESCO, 2004.",
    ], UNESCO),
    ("Gujarat", "Kutch", [
        "Dholavira, a Harappan city on Khadir island — UNESCO, 2021.",
        "Kutch embroidery and Ajrakh block printing carry Geographical Indications.",
        "The Great Rann floods every monsoon and dries to a salt flat.",
    ], UNESCO),
    ("Maharashtra", "Mumbai City", [
        "Victorian Gothic and Art Deco Ensembles of Mumbai — UNESCO, 2018.",
        "Elephanta Caves, on Gharapuri island in Mumbai harbour — UNESCO, 1987.",
    ], UNESCO),
    ("Maharashtra", "Mumbai Suburban", [
        "Sanjay Gandhi National Park lies inside the city's suburban district.",
    ], NCERT),
    ("Maharashtra", "Chhatrapati Sambhajinagar", [
        "Ajanta Caves — UNESCO, 1983.",
        "Ellora Caves — UNESCO, 1983.",
        "The district was renamed from Aurangabad in 2023.",
    ], UNESCO),
    ("Maharashtra", "Ratnagiri", [
        "Alphonso (Hapus) mango carries a Geographical Indication.",
    ], GI),
    ("Maharashtra", "Nagpur", [
        "Nagpur orange carries a Geographical Indication.",
    ], GI),
    ("Maharashtra", "Kolhapur", [
        "Kolhapuri chappal carries a Geographical Indication.",
    ], GI),
    ("Maharashtra", "Satara", [
        "Koyna dam, which triggered the 1967 Koynanagar earthquake.",
    ], CWC),
    ("Karnataka", "Hassan", [
        "Belur and Halebidu, the Hoysala temple towns — UNESCO, 2023.",
    ], UNESCO),
    ("Karnataka", "Bagalkote", [
        "Pattadakal group of monuments — UNESCO, 1987.",
        "Badami, the early Chalukya capital, is in this district.",
    ], UNESCO),
    ("Karnataka", "Vijayanagara", [
        "Hampi, the Vijayanagara capital — UNESCO, 1986.",
        "The district was carved out of Ballari in 2021.",
    ], UNESCO),
    ("Karnataka", "Mysuru District", [
        "Mysore silk and Mysore sandalwood soap carry Geographical Indications.",
    ], GI),
    ("Karnataka", "Koppal", [
        "Tungabhadra dam, a joint Karnataka-Andhra Pradesh project.",
    ], CWC),
    ("Tamil Nadu", "Thanjavur", [
        "Brihadisvara (Big) Temple — UNESCO, 1987, the Chola 'Great Living Chola Temples'.",
        "Thanjavur painting carries a Geographical Indication.",
        "The Cauvery delta here is Tamil Nadu's rice bowl.",
    ], UNESCO),
    ("Tamil Nadu", "Ariyalur", [
        "Gangaikonda Cholapuram temple — part of the Great Living Chola Temples, UNESCO 1987.",
    ], UNESCO),
    ("Tamil Nadu", "Chengalpattu", [
        "Mahabalipuram (Mamallapuram) group of monuments — UNESCO, 1984.",
    ], UNESCO),
    ("Tamil Nadu", "Nilgiris", [
        "Nilgiri Mountain Railway — UNESCO, 2005.",
        "The Nilgiris are where the Western and Eastern Ghats meet.",
    ], UNESCO),
    ("Tamil Nadu", "Kanchipuram", [
        "Kanchipuram silk saree carries a Geographical Indication.",
    ], GI),
    ("Tamil Nadu", "Salem", [
        "Mettur dam across the Cauvery, built 1934.",
    ], CWC),
    ("Kerala", "Alappuzha", [
        "Coir and coir products carry a Geographical Indication.",
        "Vembanad lake, India's longest lake, borders the district.",
    ], GI),
    ("Kerala", "Idukki", [
        "Idukki arch dam, Asia's first arch dam, on the Periyar.",
    ], CWC),
    ("Kerala", "Pathanamthitta", [
        "Aranmula kannadi (metal mirror) carries a Geographical Indication.",
    ], GI),
    ("Odisha", "Puri", [
        "Sun Temple, Konark — UNESCO, 1984.",
        "The Jagannath temple and the annual Rath Yatra are here.",
    ], UNESCO),
    ("Odisha", "Khordha", [
        "Bhubaneswar, the state capital, and the Lingaraj temple.",
        "Chilika lake, India's largest brackish lagoon and a Ramsar site, touches the district.",
    ], NCERT),
    ("Odisha", "Kendrapara", [
        "Bhitarkanika mangroves — a Ramsar site and India's second-largest mangrove after the Sundarbans.",
    ], NCERT),
    ("Odisha", "Sambalpur", [
        "Hirakud dam on the Mahanadi, one of the first major post-independence dams.",
    ], CWC),
    ("Bihar", "Gaya", [
        "Mahabodhi Temple complex at Bodh Gaya — UNESCO, 2002.",
    ], UNESCO),
    ("Bihar", "Nalanda", [
        "Nalanda Mahavihara ruins — UNESCO, 2016.",
    ], UNESCO),
    ("Bihar", "Madhubani", [
        "Madhubani (Mithila) painting carries a Geographical Indication.",
    ], GI),
    ("West Bengal", "Darjeeling", [
        "Darjeeling Himalayan Railway — UNESCO, 1999.",
        "Darjeeling tea was India's first registered Geographical Indication, in 2004.",
    ], UNESCO),
    ("West Bengal", "Birbhum", [
        "Santiniketan — UNESCO, 2023.",
    ], UNESCO),
    ("West Bengal", "South 24 Parganas", [
        "Sundarbans National Park — UNESCO, 1987; the Sundarban wetland is a Ramsar site.",
        "The Ganga-Brahmaputra delta here is the world's largest delta.",
    ], UNESCO),
    ("West Bengal", "Murshidabad", [
        "Farakka barrage diverts Ganga water into the Bhagirathi-Hooghly.",
    ], CWC),
    ("Assam", "Golaghat", [
        "Kaziranga National Park — UNESCO, 1985; the world's largest one-horned rhinoceros population.",
    ], UNESCO),
    ("Assam", "Charaideo", [
        "Moidams of the Ahom dynasty — UNESCO, 2024.",
    ], UNESCO),
    ("Assam", "Kamrup Metropolitan", [
        "Guwahati, with Dispur as the seat of government, sits on the Brahmaputra.",
    ], NCERT),
    ("Punjab", "Amritsar", [
        "Golden Temple (Harmandir Sahib) and Jallianwala Bagh.",
        "The Radcliffe Line runs 30 km west of the city.",
    ], NCERT),
    ("Punjab", "Patiala", [
        "Phulkari embroidery carries a Geographical Indication.",
    ], GI),
    ("Himachal Pradesh", "Bilaspur", [
        "Bhakra dam, India's highest gravity dam, impounds the Govind Sagar.",
    ], CWC),
    ("Himachal Pradesh", "Kullu", [
        "Great Himalayan National Park — UNESCO, 2014.",
    ], UNESCO),
    ("Himachal Pradesh", "Shimla", [
        "Kalka-Shimla Railway — UNESCO, 2008.",
    ], UNESCO),
    ("Uttarakhand", "Chamoli", [
        "Nanda Devi and Valley of Flowers national parks — UNESCO, 1988 and 2005.",
        "The Alaknanda and Dhauliganga meet at Vishnuprayag in this district.",
    ], UNESCO),
    ("Uttarakhand", "Tehri Garhwal", [
        "Tehri dam on the Bhagirathi, India's tallest dam.",
    ], CWC),
    ("Telangana", "Mulugu", [
        "Ramappa (Rudreshwara) temple — UNESCO, 2021.",
    ], UNESCO),
    ("Telangana", "Nalgonda", [
        "Nagarjuna Sagar dam on the Krishna, one of the world's largest masonry dams.",
    ], CWC),
    ("Goa", "North Goa", [
        "Churches and Convents of Goa at Old Goa — UNESCO, 1986.",
        "Feni, the cashew and coconut spirit, carries a Geographical Indication.",
    ], UNESCO),
    ("Manipur", "Bishnupur district", [
        "Keibul Lamjao, the world's only floating national park, on Loktak lake.",
    ], NCERT),
    ("Sikkim", "Mangan", [
        "Khangchendzonga National Park — UNESCO, 2016, India's first 'mixed' site.",
    ], UNESCO),
    ("Ladakh", "Leh district", [
        "Pashmina (Changthangi) wool carries a Geographical Indication.",
        "Khardung La, on the Leh-Nubra road, is among the world's highest motorable passes.",
    ], GI),
]


def norm(name):
    s = (name or "").lower()
    s = re.sub(r"\s+district$", "", s)
    s = re.sub(r"[^a-z0-9]+", "", s)
    return s


def load(rel):
    with open(rel, encoding="utf-8") as fh:
        return json.load(fh)


def main():
    index = load("data/districts/_index.json")
    registry = load("data/meta/district-codes.json")
    capitals = load("data/meta/capitals.json")
    ramsar = load("data/themes/ramsar.geojson")
    parks = load("data/themes/parks.geojson")

    polys = []
    by_code = {}
    for entry in index:
        geo = load(os.path.join("data", "districts", entry["file"]))
        for feat in geo["features"]:
            geom = shape(feat["geometry"])
            props = feat["properties"]
            polys.append((geom, props))
            by_code[str(props["dt_code"])] = {
                "name": props["district"],
                "st_nm": props["st_nm"],
                "st_code": str(props["st_code"]),
            }
    print(f"  {len(polys)} district polygons, {len(by_code)} codes")

    def district_at(x, y):
        pt = Point(x, y)
        for geom, props in polys:
            if geom.contains(pt):
                return str(props["dt_code"])
        return None

    notes = {}   # dt_code -> {"notes": [...], "sources": set()}

    def add(code, text, source):
        rec = notes.setdefault(code, {"notes": [], "sources": set()})
        if text not in rec["notes"]:
            rec["notes"].append(text)
        rec["sources"].add(source)

    # 1. state capitals
    cap_hits = 0
    for st_code, entries in capitals.items():
        if st_code == "_meta":
            continue
        for entry in entries or []:
            code = district_at(entry["lon"], entry["lat"])
            if not code:
                continue
            st_nm = by_code[code]["st_nm"]
            label = entry["name"]
            kind = "summer capital" if "summer" in label.lower() else (
                "winter capital" if "winter" in label.lower() else "capital")
            add(code, f"{label} — {kind} of {st_nm}.", "Government of India state profiles")
            cap_hits += 1

    # 2. Ramsar sites
    ram_hits = 0
    seen = set()
    for feat in ramsar["features"]:
        p = feat["properties"]
        name = p.get("name")
        if not name or name in seen:
            continue
        seen.add(name)
        rp = shape(feat["geometry"]).representative_point()
        code = district_at(rp.x, rp.y)
        if not code:
            continue
        add(code, f"Ramsar site: {name} (wetland of international importance).", "Bharatmaps / Parivesh Ramsar layer")
        ram_hits += 1

    # 3. curated overlay
    curated_applied = 0
    dropped = []
    for st_nm, dname, lines, source in CURATED:
        target = None
        for code, rec in by_code.items():
            if norm(rec["st_nm"]) == norm(st_nm) and norm(rec["name"]) == norm(dname):
                target = code
                break
        if not target:
            dropped.append(f"{st_nm} / {dname}")
            continue
        for line in lines:
            add(target, line, source)
        curated_applied += 1

    # 4. enrichment: name the parks for districts that already carry a note
    park_hits = 0
    for feat in parks["features"]:
        p = feat["properties"]
        name = p.get("name")
        if not name:
            continue
        rp = shape(feat["geometry"]).representative_point()
        code = district_at(rp.x, rp.y)
        if not code or code not in notes:
            continue
        cat = p.get("category") or "Protected area"
        since = p.get("since")
        text = f"{cat}: {name}" + (f" (notified {since})." if since else ".")
        add(code, text, "MoEFCC protected areas via PM GatiShakti")
        park_hits += 1

    # write out
    out = {}
    for code in sorted(notes, key=lambda c: (by_code[c]["st_nm"], by_code[c]["name"])):
        rec = notes[code]
        out[code] = {
            "name": by_code[code]["name"],
            "st_nm": by_code[code]["st_nm"],
            "st_code": by_code[code]["st_code"],
            "notes": rec["notes"],
            "source": "; ".join(sorted(rec["sources"])),
        }
    out["_meta"] = {
        "keyed_by": "dt_code (see data/meta/district-codes.json)",
        "generated": "2026-12-15",
        "count": len(out),
        "note": "Derived facts (capital, Ramsar site, mapped park) come from this atlas's own "
                "layers; curated facts name their source. Districts without notes are omitted "
                "rather than shown empty.",
    }

    os.makedirs("data/notes", exist_ok=True)
    with open("data/notes/districts-notes.json", "w", encoding="utf-8") as fh:
        json.dump(out, fh, indent=1, ensure_ascii=False)

    print(f"  capital notes: {cap_hits}   ramsar notes: {ram_hits}   park notes: {park_hits}")
    print(f"  curated entries applied: {curated_applied}/{len(CURATED)}")
    if dropped:
        print(f"  dropped (district not in this build): {', '.join(dropped)}", file=sys.stderr)
    print(f"data/notes/districts-notes.json: {len(out) - 1} districts")


if __name__ == "__main__":
    main()

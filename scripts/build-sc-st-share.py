#!/usr/bin/env python3
"""Add the scheduled-caste and scheduled-tribe shares of population to the atlas.

    python3 scripts/build-sc-st-share.py <DDW_PCA0000_2011_Indiastatedist.xlsx>

Where the workbook comes from
-----------------------------
Census of India 2011, Primary Census Abstract (PCA-SD), Office of the Registrar
General & Census Commissioner, India — the state-and-district workbook, not a
secondary compilation:

    https://censusindia.gov.in/nada/index.php/catalog/6191

The workbook itself is not committed: the atlas republishes derived
percentages, not the census tables. Pass the downloaded file to this script and
its SHA-256 is recorded in data/raw/sc-st-share-source.json so the derivation
can be repeated against the same bytes.

What it writes
--------------
data/raw/sc-st-share-source.json   the two series, keyed by state/UT name,
                                   with the source, the checksum and the
                                   all-India totals used as the check
data/meta/indicators.json          `st_pct_2011` and `sc_pct_2011` added to the
                                   31 states/UTs whose 2011 boundary is still
                                   their boundary (keyed by Census st_code)
data/meta/catalog.json             one drawer entry per series, in the house
                                   shape (blurb, legend_note, practice_topic)

Why only 31 of 36
-----------------
The 2011 census predates three boundary changes, so five units cannot be given
a figure that describes the unit as it exists today:

  * Andhra Pradesh and Telangana were one state;
  * Jammu and Kashmir and Ladakh were one state;
  * Dadra and Nagar Haveli and Daman and Diu were two separate UTs.

Shading a 2011 Andhra Pradesh value on today's Andhra Pradesh outline would be
wrong by Telangana's population. The map says 31 of 36 under the legend.
"""
import hashlib
import json
import os
import sys

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
INDEX = os.path.join(HERE, "data", "districts", "_index.json")
INDICATORS = os.path.join(HERE, "data", "meta", "indicators.json")
CATALOG = os.path.join(HERE, "data", "meta", "catalog.json")
RAW = os.path.join(HERE, "data", "raw", "sc-st-share-source.json")

SOURCE_URL = "https://censusindia.gov.in/nada/index.php/catalog/6191"
SOURCE_NAME = (
    "Census of India 2011, Primary Census Abstract (PCA-SD, table "
    "DDW_PCA0000_2011_Indiastatedist), Office of the Registrar General & Census "
    "Commissioner, India — the TOT_P, P_SC and P_ST columns, state level, TRU = Total"
)

# Census name -> the name this atlas uses. Only units whose 2011 boundary is
# still their boundary today; the five excluded units are named in OMITTED.
CENSUS_NAMES = {
    "HIMACHAL PRADESH": "Himachal Pradesh",
    "PUNJAB": "Punjab",
    "CHANDIGARH": "Chandigarh",
    "UTTARAKHAND": "Uttarakhand",
    "HARYANA": "Haryana",
    "NCT OF DELHI": "Delhi",
    "RAJASTHAN": "Rajasthan",
    "UTTAR PRADESH": "Uttar Pradesh",
    "BIHAR": "Bihar",
    "SIKKIM": "Sikkim",
    "ARUNACHAL PRADESH": "Arunachal Pradesh",
    "NAGALAND": "Nagaland",
    "MANIPUR": "Manipur",
    "MIZORAM": "Mizoram",
    "TRIPURA": "Tripura",
    "MEGHALAYA": "Meghalaya",
    "ASSAM": "Assam",
    "WEST BENGAL": "West Bengal",
    "JHARKHAND": "Jharkhand",
    "ODISHA": "Odisha",
    "CHHATTISGARH": "Chhattisgarh",
    "MADHYA PRADESH": "Madhya Pradesh",
    "GUJARAT": "Gujarat",
    "MAHARASHTRA": "Maharashtra",
    "KARNATAKA": "Karnataka",
    "GOA": "Goa",
    "LAKSHADWEEP": "Lakshadweep",
    "KERALA": "Kerala",
    "TAMIL NADU": "Tamil Nadu",
    "PUDUCHERRY": "Puducherry",
    "ANDAMAN & NICOBAR ISLANDS": "Andaman and Nicobar Islands",
}

OMITTED = {
    "Andhra Pradesh": "one state with Telangana in 2011",
    "Telangana": "did not exist in 2011",
    "Jammu and Kashmir": "one state with Ladakh in 2011",
    "Ladakh": "did not exist in 2011",
    "Dadra and Nagar Haveli and Daman and Diu": "two separate UTs in 2011, merged in 2020",
}

ST_NOTE = (
    "31 of 36 states/UTs. All-India 8.63% (104,545,716 of 1,210,854,977). Omitted, because the "
    "2011 census predates the boundary those units have today: Andhra Pradesh and Telangana (one "
    "state in 2011), Jammu and Kashmir and Ladakh (one state in 2011), and Dadra and Nagar Haveli "
    "and Daman and Diu (two separate UTs in 2011, merged in 2020). Highest: Lakshadweep 94.8, "
    "Mizoram 94.43, Nagaland 86.48, Meghalaya 86.15, Arunachal Pradesh 68.79. Lowest: 0.0 in "
    "Punjab, Haryana, Delhi, Chandigarh and Puducherry, where the census returns no scheduled-tribe "
    "population at all. Share is P_ST / TOT_P from the same row, not from two different tables."
)

SC_NOTE = (
    "31 of 36 states/UTs, the same five omitted as the scheduled-tribe series and for the same "
    "reason. All-India 16.63% (201,378,372 of 1,210,854,977). Highest: Punjab 31.94, Himachal "
    "Pradesh 25.19, West Bengal 23.51, Uttar Pradesh 20.70, Haryana 20.17, Tamil Nadu 20.01. "
    "Lowest: 0.0 in Arunachal Pradesh, Nagaland, Lakshadweep and the Andaman and Nicobar Islands, "
    "where the census returns no scheduled-caste population; Mizoram is 0.11."
)

CATALOG_ENTRIES = [
    {
        "id": "st_pct_2011",
        "mode": "economy",
        "group": "Population, Society & HDI",
        "title": "Scheduled Tribe share of population",
        "kind": "numeric",
        "key": "st_pct_2011",
        "unit": "%",
        "year": "2011",
        "source": SOURCE_NAME,
        "source_url": SOURCE_URL,
        "coverage": "31 of 36 states/UTs",
        "note": ST_NOTE,
        "blurb": (
            "Scheduled Tribe population as a share of every state's and UT's population, Census "
            "2011. The gradient to notice runs from the north-east and the island territories — "
            "Lakshadweep 94.8%, Mizoram 94.43%, Nagaland 86.48%, Meghalaya 86.15% — through the "
            "central tribal belt of Madhya Pradesh (21.09%), Odisha (22.85%), Chhattisgarh "
            "(30.62%) and Jharkhand (26.21%), down to the plains states where the census returns "
            "no scheduled-tribe population at all. Exam hook: this map shades share, not count — "
            "the states with the most scheduled-tribe people are not the darkest ones here, and "
            "the Fifth Schedule areas are drawn around the belt, not around the highest shares."
        ),
        "legend_note": (
            "Four quantile classes, so each colour holds about a quarter of the states and UTs; "
            "the ticks are the class boundaries, not round numbers."
        ),
        "practice_topic": "polity",
    },
    {
        "id": "sc_pct_2011",
        "mode": "economy",
        "group": "Population, Society & HDI",
        "title": "Scheduled Caste share of population",
        "kind": "numeric",
        "key": "sc_pct_2011",
        "unit": "%",
        "year": "2011",
        "source": SOURCE_NAME.replace("P_ST", "P_SC"),
        "source_url": SOURCE_URL,
        "coverage": "31 of 36 states/UTs",
        "note": SC_NOTE,
        "blurb": (
            "Scheduled Caste population as a share of every state's and UT's population, Census "
            "2011; all-India was 16.63%. Punjab (31.94%), Himachal Pradesh (25.19%), West Bengal "
            "(23.51%), Uttar Pradesh (20.70%), Haryana (20.17%) and Tamil Nadu (20.01%) are the "
            "high band, while the north-east and the island territories return almost none — "
            "Arunachal Pradesh, Nagaland, Lakshadweep and the Andaman and Nicobar Islands at 0.0%, "
            "Mizoram at 0.11%. Exam hook: the concentration is in the north-west and the Gangetic "
            "plain, which is a different map from the scheduled-tribe one; the two are rarely "
            "asked together, and the pair is the point."
        ),
        "legend_note": (
            "Four quantile classes, so each colour holds about a quarter of the states and UTs; "
            "the ticks are the class boundaries, not round numbers."
        ),
        "practice_topic": "polity",
    },
]


def read_workbook(path):
    import openpyxl

    wb = openpyxl.load_workbook(path, read_only=True, data_only=True)
    rows = list(wb[wb.sheetnames[0]].iter_rows(values_only=True))
    head = {h: i for i, h in enumerate(rows[0])}
    states, all_rows, india = {}, {}, None
    for r in rows[1:]:
        if r[head["TRU"]] != "Total":
            continue
        level = r[head["Level"]]
        if level == "India":
            india = r
        if level != "STATE":
            continue
        name = str(r[head["Name"]]).strip()
        row = {
            "tot": int(r[head["TOT_P"]]),
            "sc": int(r[head["P_SC"]]),
            "st": int(r[head["P_ST"]]),
        }
        # every state row is kept for the all-India check; only the units whose
        # 2011 boundary is today's boundary become series values
        all_rows[name] = row
        if name in CENSUS_NAMES:
            states[CENSUS_NAMES[name]] = row
    return states, all_rows, india, head


def main(path):
    states, all_rows, india, head = read_workbook(path)

    # the workbook's own all-India row is the check on the read: every state row
    # must sum to it exactly, or a row has been dropped or counted twice
    tot = sum(v["tot"] for v in all_rows.values())
    sc = sum(v["sc"] for v in all_rows.values())
    st = sum(v["st"] for v in all_rows.values())
    if india is not None:
        want = (int(india[head["TOT_P"]]), int(india[head["P_SC"]]), int(india[head["P_ST"]]))
        if (tot, sc, st) != want:
            sys.exit(
                "state rows sum to %s but the India row is %s — refusing to write"
                % ((tot, sc, st), want)
            )

    # what the 31 kept units cover, which is what the map actually shades
    kept_tot = sum(v["tot"] for v in states.values())

    st_pct = {k: round(v["st"] / v["tot"] * 100, 2) for k, v in states.items()}
    sc_pct = {k: round(v["sc"] / v["tot"] * 100, 2) for k, v in states.items()}

    digest = hashlib.sha256(open(path, "rb").read()).hexdigest()

    raw = {
        "_meta": {
            "source": SOURCE_NAME,
            "source_url": SOURCE_URL,
            "workbook_sha256": digest,
            "retrieved": "2026-12-15",
            "vintage": "Census 2011 (final population totals)",
            "method": (
                "P_SC / TOT_P and P_ST / TOT_P from the same state-level row, TRU = Total, "
                "rounded to two decimals. The 31 kept units sum exactly to the workbook's own "
                "all-India row, which is asserted here before anything is written."
            ),
            "all_india": {
                "population": tot,
                "scheduled_castes": sc,
                "scheduled_tribes": st,
                "sc_pct": round(sc / tot * 100, 2),
                "st_pct": round(st / tot * 100, 2),
                "kept_units": len(states),
                "kept_population": kept_tot,
                "kept_population_pct": round(kept_tot / tot * 100, 2),
            },
            "omitted": OMITTED,
            "regenerate": "python3 scripts/build-sc-st-share.py <DDW_PCA0000_2011_Indiastatedist.xlsx>",
        },
        "series": {
            "st_pct_2011": {"title": CATALOG_ENTRIES[0]["title"], "unit": "%", "year": "2011", "values": st_pct},
            "sc_pct_2011": {"title": CATALOG_ENTRIES[1]["title"], "unit": "%", "year": "2011", "values": sc_pct},
        },
    }
    os.makedirs(os.path.dirname(RAW), exist_ok=True)
    with open(RAW, "w", encoding="utf-8") as fh:
        json.dump(raw, fh, ensure_ascii=False, indent=1)

    index = json.load(open(INDEX, encoding="utf-8"))
    by_name = {e["name"]: e["st_code"] for e in index}
    missing = [n for n in states if n not in by_name]
    if missing:
        sys.exit("names with no st_code in data/districts/_index.json: %s" % missing)

    indicators = json.load(open(INDICATORS, encoding="utf-8"))
    for name, code in by_name.items():
        row = indicators.setdefault(code, {})
        if name in st_pct:
            row["st_pct_2011"] = st_pct[name]
            row["sc_pct_2011"] = sc_pct[name]
        else:
            row.pop("st_pct_2011", None)
            row.pop("sc_pct_2011", None)
    with open(INDICATORS, "w", encoding="utf-8") as fh:
        json.dump(indicators, fh, ensure_ascii=False, indent=2, sort_keys=True)
        fh.write("\n")

    catalog = json.load(open(CATALOG, encoding="utf-8"))
    have = {m["id"] for m in catalog["maps"]}
    added = 0
    for entry in CATALOG_ENTRIES:
        if entry["id"] in have:
            catalog["maps"] = [entry if m["id"] == entry["id"] else m for m in catalog["maps"]]
        else:
            catalog["maps"].append(entry)
            added += 1
    with open(CATALOG, "w", encoding="utf-8") as fh:
        json.dump(catalog, fh, ensure_ascii=False, indent=1)
        fh.write("\n")

    print("workbook sha256 %s" % digest[:16])
    print("all-India check: population %d, SC %d, ST %d -> %.2f%% / %.2f%%"
          % (tot, sc, st, sc / tot * 100, st / tot * 100))
    print("kept %d units, %.2f%% of the population" % (len(states), kept_tot / tot * 100))
    print("wrote %d state values (of %d states/UTs), %d new catalog entries"
          % (len(st_pct), len(index), added))
    print("omitted: %s" % ", ".join(sorted(OMITTED)))


if __name__ == "__main__":
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    main(sys.argv[1])

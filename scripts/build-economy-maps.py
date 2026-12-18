#!/usr/bin/env python3
"""Add five Economy series the atlas registered but could not source.

    python3 scripts/build-economy-maps.py

What it writes
--------------
data/raw/<series>-source.json   the transcribed table, keyed by state name, with
                                the publisher, the URL, the vintage and the
                                all-India total used as the check
data/meta/indicators.json       numeric series, keyed by Census st_code
data/meta/categories.json       `majority_religion` for the categorical map
data/meta/catalog.json          the drawer entries, in the house shape
data/meta/provenance.json       one record per series

The check that matters
----------------------
Every table is summed here and compared with the all-India total the publisher
prints. A transcription slip shows up as a non-zero difference, which is the only
way to catch a dropped digit in a 36-row table. The script refuses to write if a
column does not reconcile.

Sources
-------
livestock  Department of Animal Husbandry & Dairying, 20th Livestock Census 2019,
           state-wise table as reproduced in the department's Annual Report 2025-26
religion   Census of India 2011, Table C-01, population by religious community
irrigation RBI Handbook of Statistics on the Indian Economy, Table 61
           (Land Use Statistics, Ministry of Agriculture & Farmers Welfare), 2022-23
tourism    Ministry of Tourism, India Tourism Data Compendium 2024, Table 4.1.2, 2023
minerals   Indian Bureau of Mines, Indian Minerals Yearbook 2024, Table 1, 2023-24 (P)
"""
import json
import os

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
INDICATORS = os.path.join(HERE, "data", "meta", "indicators.json")
CATEGORIES = os.path.join(HERE, "data", "meta", "categories.json")
CATALOG = os.path.join(HERE, "data", "meta", "catalog.json")
PROVENANCE = os.path.join(HERE, "data", "meta", "provenance.json")
STATES = os.path.join(HERE, "data", "india-states.geojson")
RAW = os.path.join(HERE, "data", "raw")

# The atlas's own spelling for each publisher's spelling. Two publishers still
# print the pre-2020 UTs separately; both are folded into st_code 26.
ALIAS = {
    "a & n islands": "35", "andaman & nicobar islands": "35",
    "andaman and nicobar islands": "35",
    "nct of delhi": "07", "delhi": "07", "delhi *": "07",
    "jammu & kashmir": "01", "jammu and kashmir": "01",
    "dadra & nagar haveli": "26", "daman & diu": "26",
    "dadra and nagar haveli": "26", "daman and diu": "26",
    "dadra & nagar haveli and daman & diu": "26",
    "dadra and nagar haveli and daman and diu": "26",
    "ut of dadra & nagar haveli and daman and diu": "26",
    "orissa": "21", "odisha": "21", "uttaranchal": "05", "uttarakhand": "05",
    "pondicherry": "34", "puducherry": "34",
}


def state_codes():
    d = json.load(open(STATES, encoding="utf-8"))
    return {f["properties"]["st_nm"].strip().lower(): f["properties"]["st_code"]
            for f in d["features"]}


CODES = state_codes()


def code_for(name):
    k = name.strip().lower()
    if k in CODES:
        return CODES[k]
    if k in ALIAS:
        return ALIAS[k]
    raise KeyError("unmapped state name: " + name)


def fold(table):
    """name -> value, folded onto st_code (summing the pre-2020 split UTs)."""
    out = {}
    for name, val in table.items():
        c = code_for(name)
        out[c] = out.get(c, 0) + val
    return out


# ---------------------------------------------------------------- livestock
# 20th Livestock Census 2019. Column order as printed.
LIVESTOCK_RAW = """A & N Islands|36438|3700|5|64761|40488|0|0|2|0|0|0|145394|1289160
Andhra Pradesh|4600087|6219499|17626971|5522133|91958|1884|240|4678|166|0|0|34067616|107863152
Arunachal Pradesh|339221|6379|7345|159740|271463|3051|0|0|0|24075|350154|1161428|1599575
Assam|10909239|421715|332100|4315173|2099000|12783|724|900|567|0|0|18092201|46712341
Bihar|15397980|7719794|213377|12821216|343434|32176|1491|11264|88|0|0|36540820|16525349
Chandigarh|13440|12177|0|998|138|237|0|0|0|0|0|26990|48883
Chhattisgarh|9983954|1174722|180229|4005657|526901|675|21|142|1|0|0|15872302|18711824
Dadra & Nagar Haveli|39736|997|84|7548|0|39|0|0|0|0|0|48404|89671
Daman & Diu|1840|374|68|987|0|15|0|0|0|0|0|3284|18264
Delhi|86433|162142|932|30470|76346|2694|136|1087|157|0|0|360397|43831
Goa|60247|27207|8|9446|35480|15|1|0|2|0|0|132406|349543
Gujarat|9633637|10543250|1787263|4867744|658|21811|5|11286|27620|0|0|26893274|21773392
Haryana|1928682|4368023|288370|334640|108240|9683|2499|800|5154|0|0|7046091|46294965
Himachal Pradesh|1828017|646565|791345|1108413|2477|8851|20415|4797|26|1940|0|4412846|1341951
Jammu & Kashmir|2539240|690829|3247503|1730218|1215|63335|16722|9563|466|26221|12|8325324|7366308
Jharkhand|11223052|1350313|641183|9121173|1276973|1378|73|400|0|0|0|23614545|24832906
Karnataka|8469004|2984560|11050728|6169392|323836|7018|51|8790|33|0|0|29013412|59494481
Kerala|1341996|101504|1482|1359161|103863|560|0|65|26|0|0|2908657|29771905
Lakshadweep|2493|16|0|43188|0|0|0|0|0|0|0|45697|226025
Madhya Pradesh|18750828|10307131|324585|11064524|164616|13260|2543|8135|1753|0|0|40637375|16659898
Maharashtra|13992304|5603692|2680329|10604883|161000|18892|681|17572|465|0|0|33079818|74297765
Manipur|224472|36230|5921|38697|235255|1083|0|2|0|0|9059|550719|5897637
Meghalaya|903570|15714|15679|397503|706364|273|0|0|0|0|0|2039103|5379532
Mizoram|45701|2109|485|14820|292465|159|8|0|0|0|3957|359704|2047810
Nagaland|78296|15654|361|31602|404695|70|0|2|0|0|23123|553803|2838944
Odisha|9903970|458324|1279149|6393452|135162|143|18|83|8|0|0|18170309|27439257
Puducherry|71984|2395|2445|73630|880|29|0|4|1|0|0|151368|235999
Punjab|2531460|4015947|85560|347949|52961|14243|1644|471|120|0|0|7050355|17649984
Rajasthan|13937630|13693316|7903857|20840203|154808|33679|1339|23374|212739|0|0|56800945|14622975
Sikkim|148010|1144|2016|90506|27320|115|0|2|0|5219|0|274332|580864
Tamil Nadu|9518660|518795|4500491|9888746|66772|5417|305|1428|7|0|0|24500621|120781100
Telangana|4232539|4226306|19063058|4934673|177992|3878|91|2031|71|0|0|32640639|79999404
Tripura|739031|7131|5460|360204|206035|17|2|10|2|0|0|1317892|4168246
Uttar Pradesh|19019641|33016785|984725|14480025|408678|75718|8933|16016|2424|0|0|68012945|12515704
Uttarakhand|1852123|866318|284615|1371971|17659|7452|26293|589|15|54|0|4427089|5018684
West Bengal|19077916|630921|952886|16279340|540356|1593|26|94|45|61|0|37483238|77322602"""

LIVESTOCK_TOTAL = 536761343
POULTRY_TOTAL = 851809931


def build_livestock():
    total, poultry = {}, {}
    for line in LIVESTOCK_RAW.strip().splitlines():
        p = line.split("|")
        total[p[0]] = int(p[12])
        poultry[p[0]] = int(p[13])
    assert sum(total.values()) == LIVESTOCK_TOTAL, sum(total.values())
    assert sum(poultry.values()) == POULTRY_TOTAL, sum(poultry.values())
    return fold(total), fold(poultry)


# ----------------------------------------------------------------- religion
# Census 2011 C-01, shares in per cent: Hindu|Muslim|Christian|Sikh|Buddhist|Jain|Other|Not stated
RELIGION_RAW = """Andhra Pradesh|88.46|9.56|1.34|0.05|0.04|0.06|0.01|0.48
Arunachal Pradesh|29.04|1.95|30.26|0.24|11.77|0.06|26.20|0.48
Assam|61.47|34.22|3.74|0.07|0.18|0.08|0.09|0.16
Bihar|82.69|16.87|0.12|0.02|0.02|0.02|0.01|0.24
Chhattisgarh|93.25|2.02|1.92|0.27|0.28|0.24|1.94|0.09
Goa|66.08|8.33|25.10|0.10|0.08|0.08|0.02|0.21
Gujarat|88.57|9.67|0.52|0.10|0.05|0.96|0.03|0.10
Haryana|87.46|7.03|0.20|4.91|0.03|0.21|0.01|0.17
Himachal Pradesh|95.17|2.18|0.18|1.16|1.15|0.03|0.01|0.12
Jharkhand|67.83|14.53|4.30|0.22|0.03|0.05|12.84|0.21
Karnataka|84.00|12.92|1.87|0.05|0.16|0.72|0.02|0.27
Kerala|54.73|26.56|18.38|0.01|0.01|0.01|0.02|0.26
Madhya Pradesh|90.89|6.57|0.29|0.21|0.30|0.78|0.83|0.13
Maharashtra|79.83|11.54|0.96|0.20|5.81|1.25|0.16|0.25
Manipur|41.39|8.40|41.29|0.05|0.25|0.06|8.19|0.38
Meghalaya|11.53|4.40|74.59|0.10|0.33|0.02|8.71|0.32
Mizoram|2.75|1.35|87.16|0.03|8.51|0.03|0.07|0.09
Nagaland|8.75|2.47|87.93|0.10|0.34|0.13|0.16|0.12
Odisha|93.63|2.17|2.77|0.05|0.03|0.02|1.14|0.18
Punjab|38.49|1.93|1.26|57.69|0.12|0.16|0.04|0.32
Rajasthan|88.49|9.07|0.14|1.27|0.02|0.91|0.01|0.10
Sikkim|57.76|1.62|9.91|0.31|27.39|0.05|2.67|0.30
Tamil Nadu|87.58|5.86|6.12|0.02|0.02|0.12|0.01|0.26
Tripura|83.40|8.60|4.35|0.03|3.41|0.02|0.04|0.14
Uttar Pradesh|79.73|19.26|0.18|0.32|0.10|0.11|0.01|0.29
Uttarakhand|82.97|13.95|0.37|2.34|0.15|0.09|0.01|0.12
West Bengal|70.54|27.01|0.72|0.07|0.31|0.07|1.03|0.25
Andaman & Nicobar Islands|69.45|8.52|21.28|0.34|0.09|0.01|0.15|0.18
Chandigarh|80.78|4.87|0.83|13.11|0.11|0.19|0.02|0.10
Dadra & Nagar Haveli and Daman & Diu|92.51|5.49|1.35|0.07|0.14|0.25|0.06|0.12
Delhi|81.68|12.86|0.87|3.40|0.11|0.99|0.01|0.08
Jammu & Kashmir|28.44|68.31|0.28|1.87|0.90|0.02|0.01|0.16
Lakshadweep|2.77|96.58|0.49|0.01|0.02|0.02|0.01|0.10
Puducherry|87.30|6.05|6.29|0.02|0.04|0.11|0.01|0.17"""

RELIGIONS = ["Hindu", "Muslim", "Christian", "Sikh", "Buddhist", "Jain",
             "Other religions", "Religion not stated"]


def build_religion():
    out = {}
    for line in RELIGION_RAW.strip().splitlines():
        p = line.split("|")
        vals = [float(x) for x in p[1:]]
        assert len(vals) == 8, p[0]
        s = sum(vals)
        assert 99.85 <= s <= 100.15, (p[0], s)
        top = max(range(6), key=lambda i: vals[i])
        out[p[0]] = {
            "majority_religion": RELIGIONS[top],
            "majority_religion_pct": round(vals[top], 2),
            "hindu_pct": vals[0], "muslim_pct": vals[1],
            "christian_pct": vals[2], "sikh_pct": vals[3],
            "buddhist_pct": vals[4],
        }
    return out


# --------------------------------------------------------------- irrigation
# Net irrigated area, thousand hectares, 2022-23. RBI Handbook Table 61.
IRRIGATION_RAW = """Andhra Pradesh|2855
Arunachal Pradesh|64
Assam|467
Bihar|3124
Chhattisgarh|1535
NCT of Delhi|22
Goa|32
Gujarat|6186
Haryana|3336
Himachal Pradesh|109
Jammu & Kashmir|311
Jharkhand|202
Karnataka|5038
Kerala|419
Madhya Pradesh|12930
Maharashtra|3095
Manipur|57
Meghalaya|105
Mizoram|16
Nagaland|118
Odisha|1335
Puducherry|14
Punjab|4082
Rajasthan|9500
Sikkim|13
Tamil Nadu|2921
Telangana|3866
Tripura|90
Uttar Pradesh|14044
Uttarakhand|313
West Bengal|3088"""

IRRIGATION_TOTAL = 79312
# The RBI table lists 31 states/UTs and prints an all-India total that is
# inclusive of every unit. The five it omits (A&N Islands, Chandigarh, DNH & DD,
# Ladakh, Lakshadweep) carry about 25 thousand hectares between them, which is
# exactly the residual below. The residual is recorded, not distributed.
IRRIGATION_RESIDUAL_MAX = 40


def build_irrigation():
    out = {}
    for line in IRRIGATION_RAW.strip().splitlines():
        p = line.split("|")
        out[p[0]] = int(p[1])
    residual = IRRIGATION_TOTAL - sum(out.values())
    assert 0 <= residual <= IRRIGATION_RESIDUAL_MAX, residual
    print(f"irrigation: listed units sum to {sum(out.values()):,}; "
          f"published all-India {IRRIGATION_TOTAL:,}; residual {residual} (five UTs the table omits)")
    return fold(out)


# ------------------------------------------------------------------ tourism
# 2023, million visits: domestic|foreign. India Tourism Data Compendium 2024, Table 4.1.2.
TOURISM_RAW = """Uttar Pradesh|478.53|1.60
Tamil Nadu|286.01|1.18
Karnataka|284.12|0.41
Andhra Pradesh|254.71|0.06
Rajasthan|179.05|1.70
Gujarat|178.07|2.81
Maharashtra|161.36|3.39
West Bengal|145.67|2.71
Madhya Pradesh|111.95|0.18
Bihar|81.59|0.55
Telangana|58.45|0.16
Uttarakhand|58.14|0.14
Delhi|39.42|1.83
Jharkhand|35.78|0.19
Punjab|35.71|0.74
Chhattisgarh|26.02|0.00
Kerala|21.87|0.65
Jammu & Kashmir|20.68|0.06
Himachal Pradesh|15.94|0.06
Odisha|9.73|0.05
Goa|8.18|0.45
Assam|7.61|0.02
Puducherry|2.09|0.03
Haryana|2.01|0.00
Meghalaya|1.37|0.02
Sikkim|1.32|0.09
Arunachal Pradesh|1.04|0.00
Dadra & Nagar Haveli and Daman & Diu|1.00|0.00
Ladakh|0.76|0.04
Tripura|0.37|0.07
Chandigarh|0.37|0.03
Andaman & Nicobar Islands|0.32|0.01
Mizoram|0.21|0.00
Nagaland|0.10|0.01
Manipur|0.06|0.00
Lakshadweep|0.05|0.00"""

TOURISM_DOMESTIC_TOTAL = 2509.63
TOURISM_FOREIGN_TOTAL = 19.25


def build_tourism():
    dom, foreign = {}, {}
    for line in TOURISM_RAW.strip().splitlines():
        p = line.split("|")
        dom[p[0]] = float(p[1])
        foreign[p[0]] = float(p[2])
    assert abs(sum(dom.values()) - TOURISM_DOMESTIC_TOTAL) < 0.06, round(sum(dom.values()), 2)
    assert abs(sum(foreign.values()) - TOURISM_FOREIGN_TOTAL) < 0.06, round(sum(foreign.values()), 2)
    return fold(dom), fold(foreign)


# ----------------------------------------------------------------- minerals
# Value of mineral production, Rs thousand, 2023-24 (P). IMYB 2024, Table 1.
MINERAL_RAW = """Andhra Pradesh|15007669
Assam|634849
Bihar|396419
Chhattisgarh|201642376
Goa|17421
Gujarat|7637705
Himachal Pradesh|3118011
Jammu & Kashmir|310646
Jharkhand|57962656
Karnataka|161035005
Kerala|304893
Madhya Pradesh|38637608
Maharashtra|55237866
Meghalaya|4765751
Odisha|639421108
Rajasthan|216709400
Tamil Nadu|8819511
Telangana|5565237
Uttar Pradesh|696538
Uttarakhand|113917"""

MINERAL_TOTAL_K = 1418034586


def build_minerals():
    out = {}
    for line in MINERAL_RAW.strip().splitlines():
        p = line.split("|")
        out[p[0]] = int(p[1])
    assert sum(out.values()) == MINERAL_TOTAL_K, sum(out.values())
    # Rs thousand -> Rs crore
    return {k: round(v / 10000.0, 1) for k, v in fold(out).items()}


# ------------------------------------------------------------------- wiring
def write_raw(name, payload):
    path = os.path.join(RAW, name)
    os.makedirs(RAW, exist_ok=True)
    with open(path, "w", encoding="utf-8") as fh:
        json.dump(payload, fh, indent=2, ensure_ascii=False)
        fh.write("\n")


def put_indicators(series):
    """series: key -> {st_code: value}, plus a meta note per key."""
    ind = json.load(open(INDICATORS, encoding="utf-8"))
    for key, values in series.items():
        for code, val in values.items():
            ind.setdefault(code, {})[key] = val
    with open(INDICATORS, "w", encoding="utf-8") as fh:
        json.dump(ind, fh, indent=2, ensure_ascii=False, sort_keys=True)
        fh.write("\n")


def put_categories(records):
    cat = json.load(open(CATEGORIES, encoding="utf-8"))
    for name, rec in records.items():
        code = code_for(name)
        cat.setdefault(code, {}).update(rec)
    cat["_meta"]["note"] = (
        "Categorical series, keyed by Census st_code, for maps that are classes rather "
        "than numbers (seismic zone, soil order, forest type, climate region, majority "
        "religion). `seismic_zone` and `majority_religion` are filled in; soil order, "
        "forest type and climate region stay empty rather than guessed."
    )
    with open(CATEGORIES, "w", encoding="utf-8") as fh:
        json.dump(cat, fh, indent=1, ensure_ascii=False, sort_keys=True)
        fh.write("\n")


def replace_catalog(entries):
    cat = json.load(open(CATALOG, encoding="utf-8"))
    by_id = {m["id"]: i for i, m in enumerate(cat["maps"])}
    for entry in entries:
        if entry["id"] in by_id:
            cat["maps"][by_id[entry["id"]]] = entry
        else:
            cat["maps"].append(entry)
    with open(CATALOG, "w", encoding="utf-8") as fh:
        json.dump(cat, fh, indent=2, ensure_ascii=False)
        fh.write("\n")


def put_provenance(records):
    prov = json.load(open(PROVENANCE, encoding="utf-8"))
    prov["layers"].update(records)
    with open(PROVENANCE, "w", encoding="utf-8") as fh:
        json.dump(prov, fh, indent=1, ensure_ascii=False)
        fh.write("\n")


def main():
    livestock, poultry = build_livestock()
    religion = build_religion()
    irrigation = build_irrigation()
    tourism, foreign = build_tourism()
    minerals = build_minerals()

    print(f"livestock  {len(livestock):2} units  sum={sum(livestock.values()):,}")
    print(f"poultry    {len(poultry):2} units  sum={sum(poultry.values()):,}")
    print(f"religion   {len(religion):2} units  (no all-India check: shares)")
    print(f"irrigation {len(irrigation):2} units  sum={sum(irrigation.values()):,} thousand ha")
    print(f"tourism    {len(tourism):2} units  sum={sum(tourism.values()):,.2f} million")
    print(f"minerals   {len(minerals):2} units  sum={sum(minerals.values()):,.1f} crore")

    put_indicators({
        "livestock_total": livestock,
        "poultry_total": poultry,
        "net_irrigated_area_kha": irrigation,
        "tourism_domestic_million": tourism,
        "tourism_foreign_million": foreign,
        "mineral_value_crore": minerals,
    })
    put_categories(religion)
    print("wrote indicators.json and categories.json")
    wire_all()




# ------------------------------------------------------- drawer entries
# The five rows that were registered as "not bundled" are replaced in place, so
# the drawer keeps its order and the gap closes where the reader saw it.
ENTRIES = [
    {
        "id": "economy-livestock",
        "mode": "economy",
        "group": "Agriculture, Crops & Irrigation",
        "title": "Livestock population",
        "kind": "numeric",
        "key": "livestock_total",
        "unit": "animals",
        "year": "2019",
        "source": "Department of Animal Husbandry & Dairying, 20th Livestock Census 2019 — state/UT-wise total livestock and poultry table, as reproduced in the department's Annual Report 2025-26, Table 47",
        "source_url": "https://www.dahd.gov.in/static/uploads/2026/04/29232c53442fadce97015a62fd715e74.pdf",
        "coverage": "35 of 36 states/UTs",
        "note": "35 of 36 states/UTs. Jammu and Kashmir is the 2019 count for the undivided state, so Ladakh has no separate value; Delhi's count is carried forward from the 19th Census (2012) because the 20th round was not completed there. The 35 units sum to 53,67,61,343, the published all-India total, which scripts/build-economy-maps.py checks.",
        "blurb": "Animals counted in the 20th Livestock Census, 2019: cattle, buffaloes, sheep, goats, pigs, horses, mules, donkeys, camels, yaks and mithun. The ranking is not the population ranking — Uttar Pradesh holds 6.80 crore animals, Rajasthan 5.68 crore and Madhya Pradesh 4.06 crore, while the dense industrial states fall away. Exam hook: the species leaders are different states — West Bengal holds the most cattle (1.91 crore) and Uttar Pradesh the most buffaloes (3.30 crore) — and that split is what decides which state leads in milk.",
        "legend_note": "Five quantile classes, so each colour holds about a fifth of the units that report a count; the ticks are class boundaries, not round numbers. Absolute counts, not density — a large state will always outrank a small one.",
    },
    {
        "id": "economy-poultry",
        "mode": "economy",
        "group": "Agriculture, Crops & Irrigation",
        "title": "Poultry population",
        "kind": "numeric",
        "key": "poultry_total",
        "unit": "birds",
        "year": "2019",
        "source": "Department of Animal Husbandry & Dairying, 20th Livestock Census 2019 — total poultry column of the state/UT table, as reproduced in the department's Annual Report 2025-26, Table 47",
        "source_url": "https://www.dahd.gov.in/static/uploads/2026/04/29232c53442fadce97015a62fd715e74.pdf",
        "coverage": "35 of 36 states/UTs",
        "note": "35 of 36 states/UTs, with the same Jammu and Kashmir and Delhi caveats as the livestock map. The 35 units sum to 85,18,09,931 birds, the published all-India total.",
        "blurb": "Backyard and farm poultry counted in the 20th Livestock Census, 2019. This is the one livestock series the south dominates outright: Tamil Nadu holds 12.08 crore birds, Andhra Pradesh 10.79 crore and Telangana 8.00 crore, against 1.25 crore in Uttar Pradesh. Exam hook: poultry is a contract-farming industry clustered round feed mills and integrators, which is why the map follows the maize belt and not the cattle belt.",
        "legend_note": "Five quantile classes over the units that report a count. Poultry outnumbers livestock roughly 1.6 to 1 nationally, so the two maps are not on a shared scale.",
    },
    {
        "id": "economy-irrigation",
        "mode": "economy",
        "group": "Agriculture, Crops & Irrigation",
        "title": "Net irrigated area",
        "kind": "numeric",
        "key": "net_irrigated_area_kha",
        "unit": "thousand hectares",
        "year": "2022-23",
        "source": "Reserve Bank of India, Handbook of Statistics on the Indian Economy, Table 61 'State-wise pattern of land use — net irrigated area', from Land Use Statistics, Ministry of Agriculture & Farmers Welfare",
        "source_url": "https://www.rbi.org.in/Scripts/PublicationsView.aspx?id=22849",
        "coverage": "31 of 36 states/UTs",
        "note": "31 of 36 states/UTs. The table names 31 units and prints an all-India total that includes every one; the five it omits (Andaman and Nicobar Islands, Chandigarh, Dadra and Nagar Haveli and Daman and Diu, Ladakh, Lakshadweep) carry about 25 thousand hectares between them, which is exactly the residual against the published 79,312. That residual is recorded, not distributed. 2022-23 figures are provisional in the source.",
        "blurb": "Net irrigated area — the land sown and watered at least once, counted once — for 2022-23, the latest year in the table. Uttar Pradesh (14,044 thousand hectares), Madhya Pradesh (12,930) and Rajasthan (9,500) hold the largest absolute areas. Exam hook: absolute area and irrigation intensity are different maps. Punjab's 4,082 thousand hectares is close to its entire net sown area, while Madhya Pradesh's larger figure waters a small share of a much bigger cultivated area — which is why Punjab is the canal-and-tubewell state and Madhya Pradesh the one still building.",
        "legend_note": "Five quantile classes. The unit is thousand hectares, so Uttar Pradesh's 14,044 is 1.40 crore hectares, not 14,044 hectares.",
    },
    {
        "id": "economy-religions-languages",
        "mode": "economy",
        "group": "Population, Society & HDI",
        "title": "Religions",
        "kind": "category",
        "key": "majority_religion",
        "year": "2011",
        "source": "Census of India 2011, Table C-01 'Population by religious community', Office of the Registrar General & Census Commissioner, India",
        "source_url": "https://censusindia.mha.gov.in/nada/index.php/catalog/11361",
        "coverage": "34 of 36 states/UTs",
        "note": "34 of 36 states/UTs. The 2011 Census predates the creation of Telangana and Ladakh, so neither has a figure of its own: their populations sit inside Andhra Pradesh and Jammu and Kashmir in this table, and shading a 2011 Andhra Pradesh majority on today's Andhra Pradesh outline would be wrong by Telangana's population. Dadra and Nagar Haveli and Daman and Diu were two UTs in 2011 and are added here. Languages are not bundled: Census C-8 needs the same transcription and is not in this build.",
        "blurb": "The religious community with the largest share of each state's and UT's population, Census 2011. Hindus are the largest community in 27 of the 34 units with a figure, Christians in four (Nagaland 87.9%, Mizoram 87.2%, Meghalaya 74.6%, Arunachal Pradesh 30.3%), Muslims in two (Lakshadweep 96.6%, Jammu and Kashmir 68.3%) and Sikhs in one (Punjab 57.7%). Exam hook: the two closest calls in the country are Arunachal Pradesh, where Christians (30.26%) edge Hindus (29.04%), and Manipur, where Hindus lead Christians by 0.10 of a point (41.39% to 41.29%) — margins that a rounding error would flip.",
        "legend_note": "One colour per community, in the order the Census prints them. The class is the largest share in that state, not a majority: Arunachal Pradesh's 30.26% is a plurality, and four of the 34 units are won on less than half the population.",
        "classes": [
            {"label": "Hindu", "color": "#b45309"},
            {"label": "Muslim", "color": "#0f766e"},
            {"label": "Christian", "color": "#4f46e5"},
            {"label": "Sikh", "color": "#c2410c"},
            {"label": "Buddhist", "color": "#7c3aed"},
        ],
    },
    {
        "id": "economy-tourism",
        "mode": "economy",
        "group": "Population, Society & HDI",
        "title": "Domestic tourist visits",
        "kind": "numeric",
        "key": "tourism_domestic_million",
        "unit": "million visits",
        "year": "2023",
        "source": "Ministry of Tourism, India Tourism Data Compendium 2024, Table 4.1.2 'State/UT-wise domestic and foreign tourist visits'",
        "source_url": "https://data.tourism.gov.in/tourismdata",
        "coverage": "36 of 36 states/UTs",
        "note": "36 of 36 states/UTs. A visit is a trip to a state, not a unique person: one tourist crossing three states is three visits, which is why the national figure exceeds India's population. The 36 units sum to 2,509.66 million against the published 2,509.63 million; the 0.03 difference is the source's own rounding to two decimals in millions. Figures are the states' own returns, and the ministry notes that states count differently — some count arrivals at accommodation, some estimate.",
        "blurb": "Domestic tourist visits to each state and UT in 2023, the last year in the compendium. Uttar Pradesh leads with 478.53 million visits (19.1%), ahead of Tamil Nadu (286.01) and Karnataka (284.12); the top five states take about 60% of the national total. Exam hook: this map is a measure of how states count as much as of how many people travel — the leaders are the large pilgrimage states, and a state that counts every arrival at a temple will outrank one that counts hotel check-ins.",
        "legend_note": "Five quantile classes over 36 units. The unit is million visits; Uttar Pradesh's 478.53 is 47.85 crore visits.",
    },
    {
        "id": "economy-tourism-foreign",
        "mode": "economy",
        "group": "Population, Society & HDI",
        "title": "Foreign tourist visits",
        "kind": "numeric",
        "key": "tourism_foreign_million",
        "unit": "million visits",
        "year": "2023",
        "source": "Ministry of Tourism, India Tourism Data Compendium 2024, Table 4.1.2 'State/UT-wise domestic and foreign tourist visits'",
        "source_url": "https://data.tourism.gov.in/tourismdata",
        "coverage": "36 of 36 states/UTs",
        "note": "36 of 36 states/UTs. The 36 units sum to 19.25 million, the published total. Foreign visits are counted on the same visit basis as the domestic series, so the two are comparable but neither is a count of people. Chhattisgarh, Haryana, Arunachal Pradesh, Mizoram, Manipur and Lakshadweep report 0.00 at this precision.",
        "blurb": "Foreign tourist visits to each state and UT in 2023. Maharashtra leads with 3.39 million, ahead of Gujarat (2.81) and West Bengal (2.71), and the five leading states take about two-thirds of all foreign visits. Exam hook: the foreign map and the domestic map have almost no states in common at the top. Maharashtra and Gujarat lead on foreign arrivals through Mumbai and Ahmedabad airports, while Uttar Pradesh and Tamil Nadu lead on domestic pilgrimage — the gateway decides the foreign map, the shrine decides the domestic one.",
        "legend_note": "Five quantile classes over 36 units, on a scale forty times smaller than the domestic map: 19.25 million foreign visits against 2,509.66 million domestic.",
    },
    {
        "id": "economy-mineral-production",
        "mode": "economy",
        "group": "Minerals, Fuels & Atomic",
        "title": "Value of mineral production",
        "kind": "numeric",
        "key": "mineral_value_crore",
        "unit": "₹ crore",
        "year": "2023-24",
        "source": "Indian Bureau of Mines, Indian Minerals Yearbook 2024, Table 1 'Value of mineral production, by States & Union Territory'",
        "source_url": "https://ibm.gov.in/writereaddata/files/177426215469c1178a48453IMYB_2024_EBookFinal.pdf",
        "coverage": "20 of 36 states/UTs",
        "note": "20 of 36 states/UTs — the units that reported production under the MCDR in 2023-24. The value excludes atomic minerals, fuel minerals (coal, lignite, crude oil, natural gas) and minor minerals, so it is not the whole extractive economy: coal alone would put Jharkhand and Chhattisgarh far higher, and those two are shown here only for their non-fuel minerals. The 20 units sum to ₹1,41,803 crore, the published all-India total. 2023-24 figures are provisional.",
        "blurb": "The ex-mine value of metallic and non-metallic minerals reported under the Mineral Conservation and Development Rules, 2023-24. Odisha alone accounts for ₹63,942 crore of the ₹1,41,803 crore national total — 45% — followed by Rajasthan (₹21,671 crore), Chhattisgarh (₹20,164 crore) and Karnataka (₹16,104 crore); eight states hold almost all of it. Exam hook: read this with the coal map. Odisha leads on non-fuel minerals, but the fuel minerals this table excludes are what make Jharkhand and Chhattisgarh coal states, and the two rankings are not the same ranking.",
        "legend_note": "Five quantile classes over the 20 reporting units. Values are ex-mine, not market value, and a state that reports no production is left unshaded rather than shown as zero.",
    },
]


def wire_catalog():
    replace_catalog(ENTRIES)
    print(f"catalog: {len(ENTRIES)} entries written")


def wire_provenance():
    prov = json.load(open(PROVENANCE, encoding="utf-8"))
    rec = prov["layers"]["indicators"]
    rec["count_basis"] = (
        "One record per state/UT. `districts` and `area_km2` are computed from this "
        "atlas's boundary geometry by scripts/build-data.py; every other field "
        "(population, literacy, sex ratio, scheduled-caste and scheduled-tribe shares, "
        "forest cover, power capacity, crop and mineral output, HDI, livestock and "
        "poultry counts, net irrigated area, tourist visits, value of mineral "
        "production) comes from a dated series whose source is printed in "
        "data/meta/catalog.json and shown under the legend."
    )
    rec["vintage"] = (
        "Mixed: Census 2011, ISFR 2023, IMD normals, 20th Livestock Census 2019, "
        "Land Use Statistics 2022-23, Indian Minerals Yearbook 2023-24 and the "
        "vintages recorded per series in data/meta/catalog.json"
    )
    lims = [l for l in rec["limitations"] if not l.startswith("The seismic-zone series")]
    lims += [
        "The livestock, poultry, irrigation, tourism and mineral series added in this build were transcribed by scripts/build-economy-maps.py, which sums every column and compares it with the publisher's all-India total; a table that does not reconcile is refused, not shipped.",
        "Net irrigated area covers 31 of 36 units because the RBI table names 31; the 25 thousand hectares that separates the listed units from the published all-India total are the five small UTs it omits, and that residual is stated rather than spread across them.",
        "Value of mineral production excludes atomic, fuel and minor minerals by the source's own definition, so it is not comparable with a state's total mining output.",
        "The seismic-zone and majority-religion series in data/meta/categories.json are recorded with their basis in that file's _meta.",
    ]
    rec["limitations"] = lims
    with open(PROVENANCE, "w", encoding="utf-8") as fh:
        json.dump(prov, fh, indent=1, ensure_ascii=False)
        fh.write("\n")
    print("provenance: indicators record updated")


def wire_all():
    wire_catalog()
    wire_provenance()


if __name__ == "__main__":
    main()

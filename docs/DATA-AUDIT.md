# Data audit — Bharat Map

**Phase 3** of the roadmap. Date: 15 December 2026.
Every figure the atlas displays was traced to a primary source, and every disagreement
with a secondary source is recorded rather than smoothed over.

Run `python3 scripts/audit-data.py` and `python3 scripts/audit-counts.py` to re-check
the structural half of this document automatically.

---

## 1. Summary of what changed

| Item | Before | After | Basis |
|---|---|---|---|
| District boundaries | 724 districts, Census-2011-era, Andhra Pradesh still at 13 | **788 districts**, 2026 boundary set | Rebuilt from an OSM-derived, GoI-aligned source; see §2 |
| District vintage label | none | badge in the layer panel, plus per-layer provenance | §2 |
| "36 National Highways" | wrong: the file held 8,105 road segments | relabelled "8,105 mapped road segments" | §3.2 |
| "99 Ramsar wetlands" | bare count | "99 mapped of 103 designated (15 Oct 2026)" | §3.3 |
| "615 national parks & sanctuaries" | presented as the national total | "615 mapped of 683 in MoEFCC's 2024-25 count" | §3.4 |
| Provenance | one long footer line | `data/meta/provenance.json` + a Data & sources modal | §4 |
| District id collisions | 11 codes used twice, one code `0` | 788 unique codes, registry in `data/meta/district-codes.json` | §2.3 |

---

## 2. Boundary vintage audit

### 2.1 What the old data was

The previous build's district file carried `year: "2011_c"` on every feature and
matched the Census-2011 district list: Andhra Pradesh had 13 districts, Telangana 33.
Because Telangana had been updated and Andhra Pradesh had not, the file was **mixed
vintage** — worse than uniformly old, because no single label was true.

### 2.2 What replaced it, and why

The source is `vardhan-maps` 0.21.0 (npm), 788 districts across 36 states/UTs, derived
from OpenStreetMap with editorial patches toward the Government of India depiction
(the package documents J&K including PoK, Ladakh including Gilgit-Baltistan and Aksai
Chin). Licence: MIT for the code, **ODbL 1.0 for the data**, which requires the
"© OpenStreetMap contributors" credit now carried in the footer.

`scripts/rebuild-boundaries.py` merges the per-state files, assigns codes, repairs
invalid rings (one A&N ring was self-touching and broke the dissolve), and
`scripts/build-data.py` regenerates the per-state files, state outlines, index, search
index and indicators.

### 2.3 District ids

The source carries names only, so `dt_code` is assigned here:

* **607** districts kept the code they already had (name matched within the state);
* **180** were minted from `9000` upwards, alphabetically within the state;
* the previous build had **11 colliding codes** (two districts sharing one code, plus a
  `0` placeholder) — those are re-minted, not inherited.

`data/meta/district-codes.json` is now the registry. District notes, quiz answers and
deep links key on it.

### 2.4 District counts against the Local Government Directory

Primary source: **Local Government Directory (lgdirectory.gov.in)**, maintained by the
Ministry of Panchayati Raj with the Office of the Registrar General of India (MHA);
"Data last updated on 13 Dec 2026". LGD reports **36 states/UTs and 790 districts**.

| State/UT | LGD | Atlas | Verdict |
|---|---|---|---|
| **Total** | **790** | **788** | 2 short, itemised below |
| Andhra Pradesh | 28 | 28 | match (was 13 before the rebuild) |
| Arunachal Pradesh | 27 | 27 | match |
| Assam | 35 | 35 | match |
| Bihar | 38 | 38 | match |
| Chhattisgarh | 33 | 33 | match |
| Delhi | 13 | 13 | match |
| Goa | 2 | 2 | match (the phantom `Kushavati` district was removed on 2026-12-15) |
| Gujarat | 34 | 34 | match |
| **Haryana** | **23** | **22** | **1 missing** |
| Himachal Pradesh | 12 | 12 | match |
| Jammu & Kashmir | 20 | 20 | match |
| Jharkhand | 24 | 24 | match |
| Karnataka | 31 | 31 | match |
| Kerala | 14 | 14 | match |
| **Ladakh** | **8** | **6** | **2 missing: Nubra, Changthang** |
| Madhya Pradesh | 55 | 55 | match |
| Maharashtra | 36 | 36 | match |
| Manipur | 16 | 16 | match |
| Meghalaya | 12 | 12 | match |
| Mizoram | 11 | 11 | match |
| Nagaland | 17 | 17 | match |
| Odisha | 30 | 30 | match |
| Puducherry | 4 | 4 | match (four separate polygons since 2026-12-15: Puducherry, Karaikal, Mahe, Yanam) |
| Punjab | 23 | 23 | match |
| Rajasthan | 41 | 41 | match |
| Sikkim | 6 | 6 | match |
| Tamil Nadu | 38 | 38 | match |
| Telangana | 33 | 33 | match |
| Tripura | 8 | 8 | match |
| Uttar Pradesh | 75 | 75 | match |
| Uttarakhand | 13 | 13 | match |
| West Bengal | 23 | 23 | match |
| Andaman & Nicobar | 3 | 3 | match |
| Chandigarh | 1 | 1 | match |
| DNH & Daman-Diu | 3 | 3 | match |
| Lakshadweep | 1 | 1 | match |

**Disagreement logged.** Wikipedia's *List of districts in India* states 802 districts
as of 9 December 2025, counting Mahe and Yanam and the temporary Maha Kumbh Mela
district while excluding the Itanagar Capital Complex. This atlas follows LGD (790),
because LGD is the Government of India's own directory and is what other government
systems key on. Both numbers are defensible; the atlas quotes LGD and says so.

**The gap is displayed, not hidden.** The layer panel carries the badge
`Districts: 788 mapped · LGD listed 790 on 13 Dec 2026`.

---

## 3. Headline counts

### 3.1 States and union territories

36 = 28 states + 8 UTs, post-2020 (Dadra & Nagar Haveli and Daman & Diu merged on
26 Jan 2020) and post-2019 (Jammu & Kashmir and Ladakh became UTs on 31 Oct 2019).
Matches LGD (36) and the MHA's own J&K/Ladakh pages. **Verified.**

### 3.2 "36 National Highways" — wrong, removed

The file behind the layer holds **8,105 road segments** from the MoRTH layer published
through PM GatiShakti. India's numbered NH network runs to several hundred numbers and
over 1.4 lakh km; 36 was never a highway count. The panel now reads
"8,105 mapped road segments — not a count of numbered highways", and `audit-counts.py`
fails the build if a panel number and its file disagree again.

### 3.3 Ramsar wetlands: 99 mapped, 103 designated

Primary source: **PIB backgrounder "Ramsar Sites in India", 25 October 2026** and the
MoEFCC Ramsar list. India had **103 sites on 15 October 2026**, covering about
13.87 lakh hectares across 28 states/UTs — first in Asia, third in the world.

The atlas layer holds 99. The four designations after that snapshot:

| # | Site | State/UT | Designated |
|---|---|---|---|
| 100 | Surha Tal (Jai Prakash Narayan Bird Sanctuary) | Uttar Pradesh | June 2026 |
| 101 | Glaw Lake | Arunachal Pradesh | August 2026 |
| 102 | Sauj Jheel | Uttar Pradesh | 15 Oct 2026 |
| 103 | Sukhna Wetland | Chandigarh | 15 Oct 2026 |

**Not fixed, labelled.** Adding polygons without a verifiable boundary source would
break the atlas's own "no source, no layer" rule, so the layer keeps 99 and the UI
states the gap.

### 3.4 National parks and sanctuaries: 615 mapped, 683 counted

Primary sources:

* **MoEFCC Annual Report 2024-25**: 683 national parks and sanctuaries declared under
  the Wild Life (Protection) Act, 1972; 1,022 protected areas in all, 5.43% of the
  country's area.
* **Wildlife Institute of India / MoEFCC PA database (February 2025)**: 106 national
  parks, 44,853.09 km²; oldest is Corbett, notified 1936.
* **PIB, 3 March 2025** (WII National Wildlife Database, as on 27 Nov 2023): 106
  national parks + 573 wildlife sanctuaries + 115 conservation reserves + 220
  community reserves = 1,014.
* **PIB, 5 February 2026**: protected areas up from 981 (2020) to 1,134 (2025);
  58 tiger reserves; 33 elephant reserves.

The layer holds 615 polygons, so about 68 counted parks and sanctuaries have no polygon
here, and conservation/community reserves are excluded entirely. The panel now says
"615 mapped of the 683 in the ministry's 2024-25 count".

### 3.5 Capitals: 42 records for 36 entities

Six entities have two capitals recorded separately: Jammu & Kashmir (Srinagar summer,
Jammu winter), Himachal Pradesh (Shimla, Dharamshala), Uttarakhand (Dehradun,
Gairsain), Maharashtra (Mumbai, Nagpur), DNH & Daman-Diu (Daman, Silvassa), Ladakh
(Leh, Kargil). The panel tag therefore reads "36 states" rather than a bare 36, and
`audit-counts.py` checks the row against the file.

### 3.6 Tropic of Cancer and the standard meridian — computed, not asserted

Both are computed from the boundary geometry by `scripts/build-questions.py`, so they
cannot drift from the map:

* **23.5°N crosses 8 states**: Gujarat, Rajasthan, Madhya Pradesh, Chhattisgarh,
  Jharkhand, West Bengal, Tripura, Mizoram.
* **82.5°E crosses 5 states**: Uttar Pradesh, Madhya Pradesh, Chhattisgarh, Odisha,
  Andhra Pradesh.

### 3.7 World atlas: 241 countries and territories

Natural Earth 1:50m Admin-0 includes dependencies and territories, so 241 ≠ the 193 UN
member states. Population and GDP are Natural Earth's own 2019 estimates (POP_EST,
GDP_MD), which the World panel states. **Verified against the file; the file's own
provenance is Natural Earth, not the World Bank.**

---

## 4. Provenance

`data/meta/provenance.json` now carries, per layer: source, source URL, licence,
licence URL, retrieval date, vintage, `as_of` date, the basis of the count, and known
limitations. It is surfaced in a **Data & sources** modal (every row plus the
limitations), and the footer keeps only the short attribution that ODbL requires.

`audit-data.py` fails if a live layer lacks a source, licence, retrieval date or
vintage, if a `files` path does not exist, or if a declared `count` disagrees with the
file on disk.

### Licence position after the boundary change

The boundary data is **ODbL 1.0**. ODbL's share-alike applies to an adapted database,
not to a rendered map image, but the attribution is unconditional: the footer and the
modal both carry "© OpenStreetMap contributors" with a link. The repository's own code
stays MIT; the boundary data was never covered by it.

### Border depiction

Unchanged in substance and now stated in one place: the boundaries are OSM-derived
with GoI-aligned patches applied upstream, redrawn at render time by `bharatmap` 0.2.0,
and they are **not** an authoritative depiction. The Survey of India publishes that.
The atlas does not claim otherwise anywhere in the UI.

---

## 5. Facts checked — the checklist

Each row was checked against the named source. "Computed" means the value is derived
from this atlas's own geometry, so the source is the file itself.

| # | Fact | Atlas value | Source | Result |
|---|---|---|---|---|
| 1 | States + UTs | 36 | LGD (13 Dec 2026) | match |
| 2 | Total districts | 788 | LGD: 790 | 2 short, itemised §2.4 |
| 3 | Andhra Pradesh districts | 28 | LGD | match |
| 4 | Arunachal Pradesh districts | 27 | LGD | match |
| 5 | Assam districts | 35 | LGD | match |
| 6 | Bihar districts | 38 | LGD | match |
| 7 | Chhattisgarh districts | 33 | LGD | match |
| 8 | Delhi districts | 13 | LGD | match |
| 9 | Goa districts | 3 | LGD | match |
| 10 | Gujarat districts | 34 | LGD | match |
| 11 | Haryana districts | 22 | LGD: 23 | 1 short |
| 12 | Himachal Pradesh districts | 12 | LGD | match |
| 13 | Jammu & Kashmir districts | 20 | LGD; MHA J&K page | match |
| 14 | Jharkhand districts | 24 | LGD | match |
| 15 | Karnataka districts | 31 | LGD | match |
| 16 | Kerala districts | 14 | LGD | match |
| 17 | Ladakh districts | 6 | LGD: 8 (Leh, Kargil, Nubra, Changthang, Drass, Sham, Zanskar, Sankoo) | 2 short |
| 18 | Madhya Pradesh districts | 55 | LGD | match |
| 19 | Maharashtra districts | 36 | LGD | match |
| 20 | Manipur districts | 16 | LGD | match |
| 21 | Meghalaya districts | 12 | LGD | match |
| 22 | Mizoram districts | 11 | LGD | match |
| 23 | Nagaland districts | 17 | LGD | match |
| 24 | Odisha districts | 30 | LGD | match |
| 25 | Puducherry districts | 4 | LGD | match |
| 26 | Punjab districts | 23 | LGD | match |
| 27 | Rajasthan districts | 41 | LGD | match |
| 28 | Sikkim districts | 6 | LGD | match |
| 29 | Tamil Nadu districts | 38 | LGD | match |
| 30 | Telangana districts | 33 | LGD | match |
| 31 | Tripura districts | 8 | LGD | match |
| 32 | Uttar Pradesh districts | 75 | LGD | match |
| 33 | Uttarakhand districts | 13 | LGD | match |
| 34 | West Bengal districts | 23 | LGD | match |
| 35 | A&N, Chandigarh, DNH-DD, Lakshadweep | 3, 1, 3, 1 | LGD | match |
| 36 | Ramsar sites | 99 mapped | PIB 25 Oct 2026: 103 | 4 behind, listed §3.3 |
| 37 | National parks (official) | not claimed | WII/MoEFCC Feb 2025: 106 | atlas ships no NP-only count |
| 38 | National parks + sanctuaries (official) | 615 mapped | MoEFCC AR 2024-25: 683 | 68 without polygons |
| 39 | Total protected areas (official) | not claimed | PIB 5 Feb 2026: 1,134 (2025) | atlas excludes CRs/community reserves |
| 40 | Tiger reserves (official) | not claimed | PIB 5 Feb 2026: 58 | no tiger-reserve layer yet |
| 41 | National highways | 8,105 segments | MoRTH via PM GatiShakti | "36" label removed |
| 42 | Capital records | 42 | GoI state profiles | 6 entities with two capitals |
| 43 | Tropic of Cancer states | 8 | Computed at 23.5°N | matches the standard list |
| 44 | 82.5°E meridian states | 5 | Computed at 82.5°E | matches the standard list |
| 45 | World countries | 241 | Natural Earth 1:50m | includes dependencies, not 193 |
| 46 | World population/GDP vintage | 2019 | Natural Earth POP_EST/GDP_MD | dated in the UI |
| 47 | Geopolitical blocs | 12 | each bloc's own list, Dec 2026 | per-bloc source URL in the file |
| 48 | Rivers in layer | 43 features | Natural Earth 1:10m | major rivers only |
| 49 | Ranges & plateaus | 17 | Natural Earth 1:10m, curated | location aid only |
| 50 | Glaciated polygons | 131 | Natural Earth 1:10m | not a glacier inventory |
| 51 | District codes unique | 788/788 | computed | 11 old collisions re-minted |
| 52 | GeoJSON size budget | < 2 MB per file | computed | largest state file 137 KB |
| 53 | Geometry validity | all rings repaired | computed | 1 invalid ring fixed in A&N |

---

## 6. What this audit did **not** settle

* **Survey of India boundary.** No SoI boundary file was used or compared against; the
  atlas keeps its "not authoritative" position rather than pretending to a survey-grade
  comparison it cannot perform here.
* **Haryana's 23rd district and Ladakh's Nubra/Changthang.** Named, not drawn. Drawing
  them from a non-official source would trade one error for another.
* **Official UPSC question numbers.** Not audited — see `SOURCES-NOTES.md`.
* **Ramsar site boundaries.** The layer carries the source's mapped wetland polygons,
  not the Ramsar site boundary; the count gap is stated instead.

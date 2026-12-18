# SOURCES-NOTES.md — what was verified, what was not, and where sources disagree

Companion to `docs/DATA-AUDIT.md`. This file is the honest ledger: the places where the
atlas's numbers disagree with a secondary source, the checks that were deliberately
skipped, and the reason for each.

---

## 1. PYQ (previous-year question) tags — **not done, on purpose**

**Required by the roadmap (Phase 2):** tag map-based UPSC Prelims questions 2013–2025
with `pyq: {year, paper, qno}`, sourced **only** from the official question papers on
`upsc.gov.in`, and log any disagreement with coaching sites or Wikipedia.

**Status:** the field does not exist anywhere in `data/meta/questions.json`, and
`scripts/audit-data.py` **fails the build** if a question carries one.

**Why:**

1. Verifying 300+ question numbers means opening the official PDF for each year and
   matching each question by text. That is a multi-day reading task and it cannot be
   approximated: a question number is either the official one or it is wrong.
2. A plausible-looking but wrong `pyq` tag is worse than no tag. An aspirant uses it to
   decide what to revise; a false tag sends them to the wrong part of the paper, and it
   discredits the rest of the bank.
3. The questions that *are* shipped are still exam-shaped — they test the same map
   skills the Prelims tests (locate the state, name the feature, discriminate between
   similar options). They are simply not claimed to be past questions.

**To do it properly:** download each year's Prelims GS Paper-I PDF from
`upsc.gov.in` → "Examination" → "Question Papers", extract the map-based questions
(usually 5–10 per year), record `year`, `paper` (`"GS-1"`) and the question number as
printed, and add the tag plus a `source` URL pointing at the PDF. Add the row to
`docs/DATA-AUDIT.md` §5 as it is verified. Then relax the audit rule.

---

## 2. Where the atlas disagrees with a secondary source

### 2.1 Number of districts in India

| Source | Figure | As of |
|---|---|---|
| **Local Government Directory** (lgdirectory.gov.in) — *used* | **790** | 13 Dec 2026 |
| Wikipedia, *List of districts in India* | 802 | 9 Dec 2025 |
| News/coaching aggregators | "about 800" | 2026 |

Wikipedia's 802 counts Mahe and Yanam (Census, not administrative, districts) and the
temporary Maha Kumbh Mela district, and excludes the Itanagar Capital Complex. LGD is
the Government of India's own directory and is what other government systems key on, so
the atlas follows LGD and says so in the UI badge.

The atlas's own boundary set holds **788** — Haryana is 1 short and Ladakh 2 short
(Nubra, Changthang). Both are named in `docs/DATA-AUDIT.md` §2.4 rather than papered
over with a rounded figure.

### 2.2 Ramsar sites

| Source | Figure | As of |
|---|---|---|
| **PIB backgrounder, 25 Oct 2026** — *used* | **103** | 15 Oct 2026 |
| MoEFCC list | 103 | 21 Apr 2026 (99 at that date) |
| Atlas layer | 99 | snapshot |

Coaching sites in circulation still say 101, 98 or 91. The PIB backgrounder of
25 October 2026 is the primary source and gives 103, with the four post-snapshot
designations named (Surha Tal, Glaw Lake, Sauj Jheel, Sukhna Wetland). The atlas shows
"99 mapped of 103 designated" rather than silently presenting 99 as the national count.

### 2.3 Protected areas

| Source | Figure | As of |
|---|---|---|
| **MoEFCC Annual Report 2024-25** — *used for the comparison* | **683** national parks + sanctuaries | 2024-25 |
| WII / MoEFCC PA database | 106 national parks + 573 sanctuaries = 679 | Feb 2025 |
| WII National Wildlife Database (via PIB 3 Mar 2025) | 1,014 PAs total (106 NP + 573 WLS + 115 CR + 220 CoR) | 27 Nov 2023 |
| PIB, 5 Feb 2026 | 1,134 PAs; 58 tiger reserves; 33 elephant reserves | 2025 |
| Atlas layer | 615 polygons | snapshot |

These four official figures are not in conflict — they count different things on
different dates. The atlas quotes the 2024-25 ministry count (683) as the comparison for
its 615 polygons, and makes no claim about national parks alone.

### 2.4 National Highways

The roadmap review flagged a "36 National Highways" label. The label was stale: the
layer behind it holds **8,105 road segments**. India's numbered NH network runs to
several hundred numbers. The atlas now says "8,105 mapped road segments" and makes no
claim about how many national highways exist, because the layer cannot support one.

---

### 2.5 Net irrigated area: a residual that is stated, not spread

| Source | Figure | As of |
|---|---|---|
| **Land Use Statistics via RBI Handbook, Table 61** — *used* | **79,312** thousand ha | 2022-23 |
| Sum of the 31 units the same table lists | 79,287 | 2022-23 |
| **Residual** | **25** | five UTs the table omits |

The table names 31 states and UTs and prints an all-India total that is inclusive
of every unit. The five it omits — Andaman and Nicobar Islands, Chandigarh, Dadra
and Nagar Haveli and Daman and Diu, Ladakh, Lakshadweep — carry about 25 thousand
hectares between them. The atlas records the residual in the map's note instead of
distributing it across the five, because a distributed figure would be invented
data wearing a real source's name. The map says "31 of 36" under the legend.

### 2.6 Tourist visits: 0.03 million of rounding, and what a "visit" is

The 36 state rows of the India Tourism Data Compendium 2024 sum to 2,509.66
million domestic visits against a published 2,509.63 million. The difference is
the source's own rounding to two decimals in millions, not a transcription error,
and it is inside the published figure's precision.

More important than the 0.03: a **visit is a trip to a state, not a person**. One
traveller crossing three states is three visits, which is why the national total
exceeds India's population, and why this series must not be quoted as "tourists".
The ministry also notes that states count differently — some count arrivals at
registered accommodation, some estimate — so the map is partly a map of counting
practice. The blurb says so.

### 2.7 The Köppen vector file that was rejected

A public repository (GFA-DIU/BEAT-ALCBT, Apache-2.0 code) redistributes a
vectorised Beck et al. (2018) Köppen–Geiger set under CC BY 4.0, which is the
right licence and the right upstream. Measured against this atlas's own state
polygons, its 16 India polygons cover **45% of India's area** and put **18% of
their own area outside the country**. Shipping it would have replaced an honest
grey row with a map that is half blank and partly in the wrong place, so it was
rejected and the schematic layer already in the repository was wired to the drawer
instead, badged UNVERIFIED. The measurement is reproducible: intersect the file
with `data/india-states.geojson`.

## 3. Licence notes and obligations

| Layer | Licence | Obligation carried in the UI |
|---|---|---|
| Boundaries (states, districts) | **ODbL 1.0**, data derived from OpenStreetMap | "© OpenStreetMap contributors" in the footer and the Data & sources modal; share-alike applies to an adapted *database*, not to a rendered map |
| Basemap | ODbL 1.0 (OSM via OpenFreeMap/OpenMapTiles) | same attribution line |
| Border correction | Apache-2.0 code, ODbL data (`bharatmap` 0.2.0) | named in the footer |
| Highways, parks | CC0-1.0 (PM GatiShakti, MoRTH/MoEFCC) | credited; no condition |
| Rivers, ranges, glaciers, world | Public domain (Natural Earth) | credited; no condition |
| Ramsar layer | CC0-1.0 (Bharatmaps/Parivesh) | credited |
| Relief | AWS Terrain Tiles open data | credited |
| Notes, questions | Authored for this atlas, MIT with the repository | none |

**Unresolved:** the previous boundary source (`udit-001/india-maps-data`) carried no
licence file at all. That is one reason the boundary layer was rebuilt onto a source
with an explicit licence and a written attribution requirement.

---

## 4. Checks that were not performed

| Check | Why not |
|---|---|
| Survey of India boundary comparison | No SoI vector boundary was available in this environment; the atlas keeps its "not authoritative" position instead of implying a survey-grade comparison |
| Live interaction with `bharatmap.ai.studio` | The reference site is a JavaScript app and returned only metadata; features borrowed from it are structural (practice mode, state packs), not copied |
| Rendering on real phones | Desktop Chromium at a 380 px viewport only; iOS Safari and low-end Android behaviour is unverified |
| PYQ verification | §1 |
| Ramsar site boundary accuracy | The layer carries the source's mapped wetland polygons, not the official site boundary |

---

## 5. Adding to this file

When you check a new figure against a primary source:

1. add the row to `docs/DATA-AUDIT.md` §5 with the source and the result;
2. if a secondary source disagrees, add it here with both numbers and the reason for the
   choice;
3. if the figure is displayed, make `scripts/audit-counts.py` check it.

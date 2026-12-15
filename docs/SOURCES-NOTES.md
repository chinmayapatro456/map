# Sources notes — Phase 1 and Phase 6

The roadmap's ground rule: **verify against primary sources, and write down every
discrepancy.** This file is that log for the two phases built on 15 December 2026.
Phase 3 owns the data audit proper; anything here that touches an existing layer is
flagged for it rather than fixed silently.

## Question bank — `data/meta/questions.seed.json`

Every question carries a `source` field. The set used, and why:

| Topic | Source used | Note |
|---|---|---|
| Statehood dates | The Reorganisation Acts themselves — Bihar (2000), Madhya Pradesh (2000), Uttar Pradesh (2000), Andhra Pradesh (2014), Jammu & Kashmir (2019), DNH–DD Merger (2019) | Acts, not summaries. The order 26 Chhattisgarh → 27 Uttarakhand → 28 Jharkhand → 29 Telangana is the one in the Acts' own commencement dates. |
| Area, population, literacy | Census of India 2011 | A decade and a half old. Used only for facts that have not changed (Rajasthan is still the largest state; Lakshadweep is still the smallest UT). |
| Physiography, drainage, rift valleys | NCERT, *India Physical Environment* (Class XI) | The standard the exam follows. Where NCERT and a coaching note disagree, NCERT wins. |
| Dams and barrages | Central Water Commission, National Register of Large Dams | Bhakra on the Sutlej, Nagarjuna Sagar on the Krishna, Farakka on the Ganga. |
| Protected areas | MoEFCC / Wildlife Institute of India records, as already carried in this atlas | The park *names* are taken from `data/themes/parks.geojson` itself, which is why they read "Kaziranga National Park Core" rather than "Kaziranga National Park". |
| Wetlands | Ramsar Sites Information Service (rsis.ramsar.org) | Chilika as India's first Ramsar site (1981) and Keoladeo as both Ramsar and World Heritage. |
| Country facts | Natural Earth 1:50m attributes, as carried in this atlas | Plus the Ministry of Home Affairs border-length figure for the Bangladesh border. |
| Peaks | Survey of India topographical data (Doddabetta, ~2,637 m) | The height is the widely used figure; the *state* is the point of the question. |

### Deliberate omissions

* **No `pyq` field anywhere.** The roadmap says to verify previous-year questions
  against the official UPSC papers before tagging them, and that is Phase 2's job.
  A guessed PYQ tag is worse than none.
* **No district questions**, even though the engine supports the level. The
  district file is Census-2011 vintage — see below.
* **No highway questions**, even though the level exists: the layer's attributes
  (name, km, state) do not identify a highway unambiguously enough for a
  one-answer question.

## Discrepancies found while writing the questions

These are **not fixed here** — they belong to Phase 3 (data audit) — but they are
recorded so nobody ships a wrong number.

1. **Ramsar count.** The drawer still says *"Ramsar wetlands 99"*. PIB's own
   backgrounder of 25 October 2026 puts India's tally at **103** sites (from 26 in
   2014), after Sukhna Wetland (Chandigarh) and Sauj Jheel (Mainpuri) were added on
   15 October 2026. The atlas ships 99 polygons. Either the count gets relabelled
   "99 mapped, of 103 designated as of Oct 2026" or the geometry is rebuilt.
   Source: `pib.gov.in` PRID 2328132 and 2324120.
2. **Tiger reserves.** NTCA's list shows **58** tiger reserves as of 14 December
   2026 (Madhav, in Madhya Pradesh, is the 58th). The atlas has no tiger-reserve
   layer; that is Phase 4. Recorded here because the news pin cites the number.
3. **District vintage.** `data/districts/*.geojson` carries `dt_code` values in the
   Census-2011 style and `_index.json` counts 724 districts. Current district counts
   are higher and several states have reorganised heavily. No district question is
   shipped until Phase 3 labels or rebuilds this.
4. **"36 National Highways."** The layer is 8,105 MoRTH segments; the drawer's
   "36" reads as a count of segments, not of numbered highways. Phase 3's relabel.
5. **Park naming.** Natural Earth and the MoEFCC extract use different spellings
   ("Kaziranga National Park Core", "Dibang  Wildlife Sanctuary" with a double
   space, "Gangotari National Park"). The question bank matches the file exactly so
   that `answer_code` resolves; the *display* name a student sees is the same
   string, which is worth cleaning up in Phase 3.

## News pins — `data/news/pins.json`

Seven pins, each read on the page it cites on 15 December 2026:

| Pin | Source page |
|---|---|
| Chhari-Dhand and Patna Bird Sanctuary added to the Ramsar list | PIB, 31 Jan 2026 (PRID 2221114) |
| Surha Tal becomes India's 100th Ramsar site | PIB backgrounder, 25 Oct 2026 (PRID 2328132) |
| Glaw Lake, Arunachal Pradesh's first Ramsar site (101st) | same backgrounder |
| Sukhna Wetland, Chandigarh's first (102nd) | PIB, 15 Oct 2026 (PRID 2324120) |
| Sauj Jheel, the 103rd | same release |
| India's 58 tiger reserves | ntca.gov.in/tiger-reserves/ (list dated 14 Dec 2026) |

Two things worth knowing when reading them:

* **Designation date ≠ announcement date.** Ramsar enters a site on its own list
  months before India announces it — Surha Tal was designated on 19 January 2026
  and announced on 5 June 2026. The pins carry the *announcement* date, because
  that is the date on the PIB page, and the fact text says "announced" where it
  matters.
* **Secondary sites disagreed with each other** on the 99th site's date (21 April
  in the MoEFCC list, 22 April in the press). No pin depends on that date, so
  nothing was added for it.

## What was NOT verified

Being explicit, because the roadmap asks for it:

* **No device test.** The 380 px layout is CSS written to the existing mobile
  breakpoints; nothing was run on a phone, an Android emulator or an iPhone.
* **No print test on paper.** The A4 sheet is sized in CSS; it was not printed.
* **No UPSC paper was opened.** Nothing in either phase claims to be a
  previous-year question, precisely so that this is not a problem yet.
* **The world question facts** (Russia's area, Bangladesh's border length) are
  standard figures carried by the data and the MHA; no independent re-derivation
  was done.
* **`data/themes/rivers.geojson` names** come from Natural Earth and include
  truncations ("Sapt", "Mamas", "Mahana Nadi", "Kolidam") and three unnamed
  features. Questions were written only for the clean names.

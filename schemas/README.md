# JSON Schemas

The contract for every data file. `npm run validate` compiles each schema and validates the
matching file; a file that belongs to a phase not yet merged is reported as *pending*, not
as an error, so `main` stays green while the phases land.

| Schema | File | Phase | Required? |
|---|---|---|---|
| `states-notes.schema.json` | `data/notes/states-notes.json` | — | yes |
| `capitals.schema.json` | `data/meta/capitals.json` | — | yes |
| `indicators.schema.json` | `data/meta/indicators.json` | — | yes |
| `districts-index.schema.json` | `data/districts/_index.json` | — | yes |
| `search-index.schema.json` | `data/meta/search-index.json` | — | yes |
| `blocs.schema.json` | `data/world/blocs.json` | — | yes |
| `questions.schema.json` | `data/meta/questions.json` | 2 | when present |
| `provenance.schema.json` | `data/meta/provenance.json` | 3 | when present |
| `news-pins.schema.json` | `data/news/pins.json` | 6 | when present |

Draft 2020-12. Two deliberate choices:

- **Questions allow unknown fields.** The quiz engine (Phase 1) must ignore fields it does
  not know, and the question bank (Phase 2) must not drop the required ones. Both halves of
  that agreement are tested.
- **Notes require only `name`.** `docs/HOW-TO-EXTEND.md` promises that a missing field
  simply does not render. Completeness — all seven fields, at least three `exam_notes` — is
  enforced by `npm run validate:strict` instead, so a half-written entry is a build warning
  rather than a schema error.

GeoJSON has no JSON Schema: its invariants (2 MB budget, WGS 84, closed rings, no new
self-intersections, no feature without a name) live in `scripts/validate.mjs`.

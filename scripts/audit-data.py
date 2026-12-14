#!/usr/bin/env python3
"""Validate the atlas data. Exit code 0 = everything consistent.

    python3 scripts/audit-data.py            # full report
    python3 scripts/audit-data.py --quiet    # failures only

What it checks
--------------
boundaries   one st_code per state/UT, one globally unique dt_code per district,
             per-state counts matching the files, coordinates inside the India
             window, GeoJSON under the 2 MB budget
notes        every st_code has a complete study-notes record; every district-notes
             key resolves to a district that exists in this build
questions    unique ids, required fields, a resolvable answer_code, and no answer
             keyed on a name instead of a code
provenance   every live layer has a source, licence, retrieval date and vintage, and
             its declared `count` matches the file on disk
derived      the search index covers every state and district

This is the check that has to fail loudly when a future edit breaks a key, because a
broken key does not throw — it silently shows the wrong notes for a district.
"""
import glob
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
QUIET = "--quiet" in sys.argv

fails, warns, passes = [], [], []


def ok(msg):
    passes.append(msg)
    if not QUIET:
        print(f"  ok    {msg}")


def fail(msg):
    fails.append(msg)
    print(f"  FAIL  {msg}")


def warn(msg):
    warns.append(msg)
    if not QUIET:
        print(f"  warn  {msg}")


def load(rel, default=None):
    path = os.path.join(ROOT, rel)
    if not os.path.exists(path):
        return default
    with open(path, encoding="utf-8") as fh:
        return json.load(fh)


def walk_coords(c, out):
    if isinstance(c, (int, float)):
        return
    if c and isinstance(c[0], (int, float)):
        out.append(c)
        return
    for part in c:
        walk_coords(part, out)


def main():
    os.chdir(ROOT)

    # ---------------------------------------------------------------- boundaries
    states = load("data/india-states.geojson")
    index = load("data/districts/_index.json", [])
    notes = load("data/notes/states-notes.json", {})
    indicators = load("data/meta/indicators.json", {})
    registry = load("data/meta/district-codes.json", {})

    if not states or len(states.get("features", [])) != 36:
        fail(f"india-states.geojson should hold 36 state/UT features, found {len(states.get('features', []) if states else 0)}")
    else:
        ok("india-states.geojson holds 36 state/UT features")

    st_codes = [str(f["properties"].get("st_code", "")) for f in states["features"]]
    if len(set(st_codes)) != len(st_codes):
        fail("duplicate st_code in india-states.geojson")
    else:
        ok("st_code unique across the 36 states/UTs")

    if set(st_codes) != set(indicators):
        fail(f"indicators.json st_codes differ from boundaries: {sorted(set(st_codes) ^ set(indicators))}")
    else:
        ok("every st_code has an indicators record")

    # district files
    total_districts = 0
    all_codes = {}
    for entry in index:
        path = os.path.join("data", "districts", entry["file"])
        if not os.path.exists(path):
            fail(f"missing district file {entry['file']}")
            continue
        size_mb = os.path.getsize(path) / 1e6
        if size_mb > 2:
            fail(f"{entry['file']} is {size_mb:.1f} MB, over the 2 MB budget")
        geo = load(path)
        feats = geo.get("features", [])
        total_districts += len(feats)
        if len(feats) != entry["districts"]:
            fail(f"{entry['file']}: _index says {entry['districts']} districts, file has {len(feats)}")
        for f in feats:
            p = f["properties"]
            code = str(p.get("dt_code", ""))
            name = p.get("district")
            if not code or code == "0":
                fail(f"{entry['file']}: district {name!r} has no dt_code")
                continue
            if code in all_codes:
                fail(f"dt_code {code} used twice: {all_codes[code]!r} and {name!r}")
            all_codes[code] = name
            if str(p.get("st_code", "")) != entry["st_code"]:
                fail(f"{entry['file']}: {name!r} carries st_code {p.get('st_code')!r}, expected {entry['st_code']!r}")
            coords = []
            walk_coords(f["geometry"]["coordinates"], coords)
            for lon, lat in coords:
                if not (66.0 <= lon <= 98.5 and 5.0 <= lat <= 38.5):
                    fail(f"{name!r} has a coordinate outside the India window: {lon},{lat}")
                    break
    ok(f"{total_districts} districts in {len(index)} files, all keys unique")
    if registry and set(registry) != set(all_codes):
        fail(f"district-codes.json registry ({len(registry)}) differs from the district files ({len(all_codes)})")
    elif registry:
        ok("district-codes.json registry matches the district files")

    if os.path.getsize("data/india-states.geojson") / 1e6 > 2:
        fail("india-states.geojson is over the 2 MB budget")

    # --------------------------------------------------------------------- notes
    required = ("name", "capital", "zone", "drainage", "forest", "exam_notes", "heritage_sites")
    missing = []
    thin = []
    for code in sorted(indicators):
        rec = notes.get(code)
        if not rec:
            missing.append(code)
            continue
        gaps = [k for k in required if not rec.get(k)]
        if gaps:
            missing.append(f"{code}({','.join(gaps)})")
        elif len(rec.get("exam_notes") or []) < 3:
            thin.append(f"{code}:{len(rec['exam_notes'])}")
    if missing:
        fail(f"states-notes.json incomplete for: {', '.join(missing)}")
    else:
        ok("states-notes.json complete for all 36 states/UTs (7 fields, >=3 exam notes)")
    if thin:
        warn(f"states with fewer than 3 exam_notes: {', '.join(thin)}")

    for code, rec in notes.items():
        if code == "_meta":
            continue
        if rec.get("name") != next((e["name"] for e in index if e["st_code"] == code), None):
            warn(f"notes name for {code} ({rec.get('name')!r}) differs from the boundary name")

    # district notes
    dnotes = load("data/notes/districts-notes.json")
    if dnotes:
        dnotes = {k: v for k, v in dnotes.items() if k != "_meta"}
        unknown = [k for k in dnotes if k not in all_codes]
        if unknown:
            fail(f"districts-notes.json has {len(unknown)} keys that are not districts in this build: {unknown[:5]}")
        else:
            ok(f"districts-notes.json: {len(dnotes)} notes, every key resolves to a district")
        for code, rec in dnotes.items():
            if not rec.get("notes"):
                fail(f"district note {code} has no notes")
            if not rec.get("source"):
                warn(f"district note {code} carries no source")
    else:
        warn("data/notes/districts-notes.json not present")

    # ----------------------------------------------------------------- questions
    questions = load("data/meta/questions.json")
    feature_ids = load("data/meta/feature-ids.json", {})
    iso3 = {f["properties"].get("iso3") for f in (load("data/world/countries.geojson", {}) or {}).get("features", [])}
    if questions:
        qs = questions.get("questions", questions) if isinstance(questions, dict) else questions
        seen = set()
        bad = []
        types = {"map-click", "identify-highlighted", "name-it", "locate-in-region",
                 "order-sequence", "pair-match", "optional-drill"}
        for q in qs:
            qid = q.get("id")
            if not qid:
                bad.append("question without an id")
                continue
            if qid in seen:
                bad.append(f"duplicate question id {qid}")
            seen.add(qid)
            for field in ("type", "question", "answer_code", "level", "explain", "tags", "source"):
                if not q.get(field):
                    bad.append(f"{qid}: missing {field}")
            if q.get("type") and q["type"] not in types:
                bad.append(f"{qid}: unknown type {q['type']!r}")
            code = str(q.get("answer_code") or "")
            if code:
                resolvable = (
                    code in all_codes
                    or code in set(st_codes)
                    or code in iso3
                    or code in feature_ids
                    or re.fullmatch(r"[A-Z]{3}", code) is not None
                )
                if not resolvable:
                    bad.append(f"{qid}: answer_code {code!r} does not resolve to a state, district, country or feature id")
            if q.get("pyq"):
                bad.append(f"{qid}: carries a pyq tag — PYQ links must be verified against upsc.gov.in first")
            # the practice formats carry their answer in a structured field as well
            # as in answer_code; check the structure, not only the code
            if q.get("type") == "order-sequence":
                codes = [i.get("code") for i in q.get("items") or []]
                order = q.get("answer_order") or []
                if len(codes) < 3:
                    bad.append(f"{qid}: order-sequence needs at least 3 items")
                elif sorted(order) != sorted(codes):
                    bad.append(f"{qid}: answer_order is not a permutation of its items")
                elif q.get("answer_code") not in order:
                    bad.append(f"{qid}: answer_code is not one of its own answer_order codes")
            if q.get("type") == "pair-match":
                pairs = q.get("pairs") or []
                idx = q.get("answer_index")
                choices = q.get("choices") or []
                if len(pairs) < 3:
                    bad.append(f"{qid}: pair-match needs 3 pairs")
                if len(choices) != 4:
                    bad.append(f"{qid}: pair-match needs the four UPSC choices")
                if not isinstance(idx, int) or not 0 <= idx < len(choices):
                    bad.append(f"{qid}: answer_index {idx!r} is not one of its choices")
                else:
                    n_correct = sum(1 for p in pairs if p.get("correct"))
                    expect = {0: 3, 1: 0, 2: 1, 3: 2}[n_correct]
                    if idx != expect:
                        bad.append(f"{qid}: answer_index {idx} does not match {n_correct} correct pairs")
                if any(p.get("code") not in feature_ids for p in pairs):
                    bad.append(f"{qid}: a pair carries a code that is not in feature-ids.json")
            if q.get("type") == "optional-drill":
                sites = q.get("sites") or []
                if len(sites) < 8:
                    bad.append(f"{qid}: optional-drill needs at least 8 sites, has {len(sites)}")
                if not q.get("model_key_points"):
                    bad.append(f"{qid}: optional-drill has no model_key_points")
                if any(s.get("code") not in feature_ids for s in sites):
                    bad.append(f"{qid}: a drill site carries a code that is not in feature-ids.json")
        if bad:
            for b in bad[:25]:
                fail(b)
            if len(bad) > 25:
                fail(f"... and {len(bad) - 25} more question problems")
        else:
            ok(f"{len(qs)} questions: ids unique, required fields present, every answer_code resolves, no name-keyed answers")
    else:
        warn("data/meta/questions.json not present")

    # ---------------------------------------------------------------- provenance
    prov = load("data/meta/provenance.json")
    if not prov:
        fail("data/meta/provenance.json missing")
    else:
        layers = prov.get("layers", {})
        live = {k: v for k, v in layers.items() if v.get("status") == "live"}
        for key, rec in layers.items():
            if rec.get("status") == "live":
                for field in ("source", "source_url", "licence", "retrieved", "vintage"):
                    if not rec.get(field):
                        fail(f"provenance[{key}] has no {field}")
            for rel in rec.get("files") or []:
                if "*" in rel:
                    continue
                if not os.path.exists(rel):
                    fail(f"provenance[{key}] points at a missing file: {rel}")
        ok(f"provenance.json: {len(live)} live layers, each with source, licence, retrieval date and vintage")

        # declared counts vs the files on disk
        checks = [
            ("boundaries-states", "data/india-states.geojson", lambda d: len(d["features"])),
            ("rivers", "data/themes/rivers.geojson", lambda d: len(d["features"])),
            ("ranges", "data/themes/ranges.geojson", lambda d: len(d["features"])),
            ("glaciers", "data/themes/glaciers.geojson", lambda d: len(d["features"])),
            ("highways", "data/themes/highways.geojson", lambda d: len(d["features"])),
            ("parks", "data/themes/parks.geojson", lambda d: len(d["features"])),
            ("ramsar", "data/themes/ramsar.geojson", lambda d: len(d["features"])),
            ("world-countries", "data/world/countries.geojson", lambda d: len(d["features"])),
        ]
        for key, path, counter in checks:
            rec = layers.get(key) or {}
            if rec.get("count") is None or not os.path.exists(path):
                continue
            actual = counter(load(path))
            if actual != rec["count"]:
                fail(f"provenance[{key}].count says {rec['count']}, file holds {actual}")
        ok("provenance counts match the feature counts on disk")

        drec = layers.get("boundaries-districts") or {}
        if drec.get("count") not in (None, total_districts):
            fail(f"provenance[boundaries-districts].count says {drec['count']}, files hold {total_districts}")

    # ------------------------------------------------------------------- derived
    search = load("data/meta/search-index.json", [])
    if len(search) != 36 + total_districts:
        fail(f"search-index.json holds {len(search)} entries, expected {36 + total_districts} (36 states + {total_districts} districts)")
    else:
        ok(f"search-index.json covers all {36 + total_districts} states and districts")

    # -------------------------------------------------------------------- report
    print()
    print(f"{len(passes)} checks passed, {len(warns)} warnings, {len(fails)} failures")
    if fails:
        print("\nFAILURES")
        for f in fails:
            print("  -", f)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())

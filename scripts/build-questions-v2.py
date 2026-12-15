#!/usr/bin/env python3
"""Build the second question bank: ordering and pair-counting drills.

    python3 scripts/build-questions-v2.py            # append / refresh the generated ids
    python3 scripts/build-questions-v2.py --dry-run  # report what would change

Everything here is derived from data the atlas already ships, so no fact is typed by
hand and no answer can drift from the layer it is asked about:

    ordering  four capitals, put in order north→south or west→east, using the
              latitudes and longitudes in data/meta/capitals.json
    pairs     four state–capital / park–state / wetland–state pairs, some correct and
              some deliberately mismatched, with the count of correct pairs taken from
              the data itself (capitals.json, parks.geojson, ramsar.geojson)

The ids are regenerated on every run (q338 onwards), so the bank is reproducible and a
re-run never duplicates a question.
"""
import json
import os
import random
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(ROOT)
DRY = '--dry-run' in sys.argv
FIRST_ID = 338          # 337 questions already ship; the generated ones start here
SEED = 20261215         # fixed, so the same bank comes out of every run

CAP = json.load(open('data/meta/capitals.json', encoding='utf-8'))
PARKS = json.load(open('data/themes/parks.geojson', encoding='utf-8'))['features']
RAMSAR = json.load(open('data/themes/ramsar.geojson', encoding='utf-8'))['features']
UNESCO = json.load(open('data/themes/unesco.geojson', encoding='utf-8'))['features']
FIDS = json.load(open('data/meta/feature-ids.json', encoding='utf-8'))

ST_BY_NAME = {}
for code, val in CAP.items():
    if code == '_meta':
        continue
    for e in (val if isinstance(val, list) else [val]):
        ST_BY_NAME.setdefault(e['state'], code)

CAPITALS = []           # (cap id, capital name, state, st_code, lat, lon)
for code, val in CAP.items():
    if code == '_meta':
        continue
    for e in (val if isinstance(val, list) else [val]):
        fid = 'cap:' + slugify(e['name']) if False else None
        CAPITALS.append((e['name'], e['state'], code, e['lat'], e['lon']))
CAPITALS.sort(key=lambda r: r[0])


def slugify(name):
    import re
    return re.sub(r'[^a-z0-9]+', '-', name.lower()).strip('-')


def cap_id(name):
    """The fid build-feature-ids.py assigned to a capital label."""
    want = 'cap:' + slugify(name)
    if want in FIDS:
        return want
    # duplicate labels get a numeric suffix; take the first
    for k in FIDS:
        if k.startswith(want):
            return k
    return None


def park_id(name):
    want = 'park:' + slugify(name)
    if want in FIDS:
        return want
    for k in FIDS:
        if k.startswith(want):
            return k
    return None


def ram_id(name):
    want = 'ram:' + slugify(name)
    if want in FIDS:
        return want
    for k in FIDS:
        if k.startswith(want):
            return k
    return None


rng = random.Random(SEED)
out = []


def add(q):
    q['id'] = 'q%03d' % (FIRST_ID + len(out))
    out.append(q)


# --------------------------------------------------------------- ordering
def order_questions():
    pool = [(n, st, code, lat, lon, cap_id(n)) for (n, st, code, lat, lon) in CAPITALS]
    pool = [p for p in pool if p[5]]
    rng.shuffle(pool)
    made = 0
    i = 0
    while i + 4 <= len(pool) and made < 24:
        group = pool[i:i + 4]
        i += 3
        names = [g[0] for g in group]
        ids = [g[5] for g in group]
        states = {g[1] for g in group}
        if len(states) < 4:
            continue
        for direction in ('north to south', 'west to east'):
            key = (lambda g: -g[3]) if direction == 'north to south' else (lambda g: g[4])
            seq = sorted(group, key=key)
            if direction == 'north to south':
                vals = [g[3] for g in seq]
            else:
                vals = [g[4] for g in seq]
            if min(abs(a - b) for x, a in enumerate(vals) for b in vals[x + 1:]) < 0.5:
                continue        # too close to call without a ruler: skip the set
            answer = [g[5] for g in seq]
            options = [{'code': g[5], 'label': g[0]} for g in group]
            rng.shuffle(options)
            order_names = ', '.join(g[0] for g in seq)
            add({
                'type': 'order',
                'question': 'Arrange these capitals from ' + direction + '.',
                'hint': 'Tap the names in the order asked for, first at the top.',
                'level': 'capital',
                'answer_code': answer[0],
                'answer_order': answer,
                'options': options,
                'explain': ('From ' + direction + ': ' + order_names + '. '
                            'Latitude decides a north–south order and longitude a west–east one, '
                            'which is why the two answers to the same four names differ.'),
                'tags': ['capitals', 'ordering'],
                'source': 'data/meta/capitals.json — Government of India state profiles, city-centre coordinates',
                'region': seq[0][2],
            })
            made += 1


# ------------------------------------------------------------------ pairs
def pairs_question(level, answer_code, pairs, explain, tags, source, region):
    add({
        'type': 'pairs',
        'question': 'How many of these pairs are correctly matched?',
        'level': level,
        'answer_code': answer_code,
        'answer_count': sum(1 for p in pairs if p['ok']),
        'pairs': pairs,
        'explain': explain,
        'tags': tags,
        'source': source,
        'region': region,
    })



def borrow(shown, states, wrong_idx, rng):
    """Give each wrong pair another state's capital, never the same one twice.
    Returns False when the set cannot be filled without a repeat."""
    donors = [states[k] for k in range(4) if k not in wrong_idx]
    rng.shuffle(donors)
    used = set()
    for k in sorted(wrong_idx):
        pick = next((d for d in donors if d != states[k] and d not in used), None)
        if pick is None:
            return False
        shown[k] = pick
        used.add(pick)
    return True


def capital_pairs(n_want=40):
    made = 0
    states = list(ST_BY_NAME.items())          # (state name, st_code)
    rng.shuffle(states)
    i = 0
    while i + 4 <= len(states) and made < n_want:
        group = states[i:i + 4]
        i += 4
        real = []
        for state, code in group:
            caps = CAP[code]
            caps = caps if isinstance(caps, list) else [caps]
            real.append((state, caps[0]['name'], cap_id(caps[0]['name'])))
        if any(r[2] is None for r in real):
            continue
        names = [r[1] for r in real]
        # 2 or 3 pairs right, the rest get a different state's capital
        n_right = rng.choice([2, 3])
        wrong_idx = list(range(4))
        rng.shuffle(wrong_idx)
        wrong_idx = set(wrong_idx[:4 - n_right])
        shown = names[:]
        if wrong_idx and not borrow(shown, names, wrong_idx, rng):
            continue
        pairs = []
        for k, (state, cap, fid) in enumerate(real):
            # the pair is keyed on the state's st_code: that is what the state level
            # resolves, and it keeps the answer checkable without a name match
            pairs.append({'code': group[k][1], 'label': state + ' – ' + shown[k],
                          'ok': shown[k] == cap})
        if all(p['ok'] for p in pairs):
            continue
        right = '; '.join(s + ' – ' + c for s, c, _ in real if True)
        wrong = '; '.join(real[k][0] + ' – ' + real[k][1] for k in sorted(wrong_idx))
        explain = ('The capitals are ' + right + '. '
                   + (('Wrong above: ' + wrong + '. ') if wrong else '')
                   + 'The count is what the examiner asks for, so match every pair before you answer.')
        pairs_question('state', group[0][1], pairs, explain,
                       ['capitals', 'pairs'],
                       'data/meta/capitals.json — Government of India state profiles',
                       group[0][1])
        made += 1


def park_pairs(n_want=40):
    rows = []
    for f in PARKS:
        p = f['properties']
        fid = park_id(p['name'])
        st = p.get('state')
        if not fid or not st or st not in ST_BY_NAME:
            continue
        rows.append((p['name'], st, fid, ST_BY_NAME[st]))
    rng.shuffle(rows)
    made = 0
    i = 0
    while i + 4 <= len(rows) and made < n_want:
        group = rows[i:i + 4]
        i += 3
        if len({g[1] for g in group}) < 3:
            continue
        n_right = rng.choice([2, 3])
        idx = list(range(4))
        rng.shuffle(idx)
        wrong_idx = set(idx[:4 - n_right])
        states = [g[1] for g in group]
        shown = states[:]
        if not borrow(shown, states, wrong_idx, rng):
            continue

        pairs = [{'code': g[2], 'label': g[0] + ' – ' + shown[k], 'ok': shown[k] == g[1]}
                 for k, g in enumerate(group)]
        if all(p['ok'] for p in pairs):
            continue
        explain = ('Right: ' + '; '.join(g[0] + ' – ' + g[1] for g in group) + '. '
                   + ('Wrong above: ' + '; '.join(group[k][0] + ' – ' + group[k][1]
                                                  for k in sorted(wrong_idx)) + '. ' if wrong_idx else '')
                   + 'The park and sanctuary layer carries the state each one was notified in.')
        pairs_question('park', group[0][2], pairs, explain,
                       ['parks', 'pairs'],
                       'data/themes/parks.geojson — MoEFCC national parks and sanctuaries',
                       group[0][3])
        made += 1


def ram_pairs(n_want=30):
    rows = []
    for f in RAMSAR:
        p = f['properties']
        fid = ram_id(p['name'])
        st = p.get('state')
        if not fid or not st or st not in ST_BY_NAME:
            continue
        rows.append((p['name'], st, fid, ST_BY_NAME[st]))
    rng.shuffle(rows)
    made = 0
    i = 0
    while i + 4 <= len(rows) and made < n_want:
        group = rows[i:i + 4]
        i += 3
        if len({g[1] for g in group}) < 3:
            continue
        n_right = rng.choice([2, 3])
        idx = list(range(4))
        rng.shuffle(idx)
        wrong_idx = set(idx[:4 - n_right])
        states = [g[1] for g in group]
        shown = states[:]
        if not borrow(shown, states, wrong_idx, rng):
            continue

        pairs = [{'code': g[2], 'label': g[0] + ' – ' + shown[k], 'ok': shown[k] == g[1]}
                 for k, g in enumerate(group)]
        if all(p['ok'] for p in pairs):
            continue
        explain = ('Right: ' + '; '.join(g[0] + ' – ' + g[1] for g in group) + '. '
                   + ('Wrong above: ' + '; '.join(group[k][0] + ' – ' + group[k][1]
                                                  for k in sorted(wrong_idx)) + '. ' if wrong_idx else '')
                   + 'The Ramsar layer carries the state each wetland was designated in.')
        pairs_question('ramsar', group[0][2], pairs, explain,
                       ['wetlands', 'pairs'],
                       'data/themes/ramsar.geojson — Ramsar Sites Information Service',
                       group[0][3])
        made += 1



def unesco_pairs(n_want=25):
    rows = []
    for f in UNESCO:
        p = f['properties']
        st, code = p.get('state'), p.get('st_code')
        if not st or not code or st not in ST_BY_NAME:
            continue
        rows.append((p['name'], st, code, ST_BY_NAME[st]))
    rng.shuffle(rows)
    made = 0
    i = 0
    while i + 4 <= len(rows) and made < n_want:
        group = rows[i:i + 4]
        i += 3
        if len({g[1] for g in group}) < 3:
            continue
        n_right = rng.choice([2, 3])
        idx = list(range(4))
        rng.shuffle(idx)
        wrong_idx = set(idx[:4 - n_right])
        states = [g[1] for g in group]
        shown = states[:]
        if not borrow(shown, states, wrong_idx, rng):
            continue

        pairs = [{'code': g[2], 'label': g[0] + ' – ' + shown[k], 'ok': shown[k] == g[1]}
                 for k, g in enumerate(group)]
        if all(p['ok'] for p in pairs):
            continue
        explain = ('Right: ' + '; '.join(g[0] + ' – ' + g[1] for g in group) + '. '
                   + ('Wrong above: ' + '; '.join(group[k][0] + ' – ' + group[k][1]
                                                  for k in sorted(wrong_idx)) + '. ' if wrong_idx else '')
                   + 'The UNESCO layer carries the state each property was inscribed in.')
        pairs_question('state', group[0][2], pairs, explain,
                       ['heritage', 'pairs'],
                       'data/themes/unesco.geojson — UNESCO World Heritage List',
                       group[0][3])
        made += 1


order_questions()
capital_pairs()
park_pairs()
ram_pairs()
unesco_pairs()

# --------------------------------------------------------------- write back
doc = json.load(open('data/meta/questions.json', encoding='utf-8'))
old = [q for q in doc['questions'] if int(q['id'][1:]) < FIRST_ID]
doc['questions'] = old + out
meta = doc.setdefault('_meta', {})
meta['generated_ordering_and_pairs'] = (
    'ids from q%03d are generated by scripts/build-questions-v2.py from the shipped data; '
    'a re-run replaces them' % FIRST_ID)
meta['count'] = len(doc['questions'])
if DRY:
    print('would write', len(doc['questions']), 'questions (', len(out), 'generated )')
else:
    with open('data/meta/questions.json', 'w', encoding='utf-8') as fh:
        json.dump(doc, fh, separators=(',', ':'), ensure_ascii=False)
    print('questions.json:', len(doc['questions']), 'total —', len(out), 'generated')
    kinds = {}
    for q in out:
        kinds[q['type']] = kinds.get(q['type'], 0) + 1
    print('  ', kinds)

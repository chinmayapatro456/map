/* progress.js — what the atlas remembers about a reader.
 *
 * Three small stores, all in localStorage, all namespaced so a future change
 * can migrate rather than guess:
 *
 *   bm-attempts-v1   one record per question: tries, right, wrong, last seen,
 *                    and the day it is next due under a 1 / 3 / 7-day ladder
 *   bm-sessions-v1   the last few finished drill sessions, for the summary
 *   bm-seen-<mode>   the build date the reader last opened that mode, which is
 *                    what the "New" dot on a mode tab reads
 *
 * Nothing here talks to a server: a study site should not need an account, and
 * a wrong answer is nobody's business but the reader's.
 */

const ATTEMPTS = 'bm-attempts-v1';
const SESSIONS = 'bm-sessions-v1';
const LADDER = [1, 3, 7, 21]; /* days after each successive correct answer */

function read(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const v = JSON.parse(raw);
    return v === null || v === undefined ? fallback : v;
  } catch (err) {
    return fallback;
  }
}

function write(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch (err) {
    /* private mode, or the quota is full: the drill still works, it just
       forgets. Never let storage break a session. */
    return false;
  }
}

export const today = () => new Date().toISOString().slice(0, 10);

function addDays(dateStr, n) {
  const d = new Date(dateStr + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/* ------------------------------------------------------------- attempts */
export function allAttempts() {
  return read(ATTEMPTS, {});
}

export function attemptFor(qid) {
  return allAttempts()[qid] || null;
}

/* Record one answer. `topic` is the first tag, so accuracy can be shown per
   topic without a second lookup. */
export function record(qid, correct, meta = {}) {
  const all = allAttempts();
  const prev = all[qid] || { tries: 0, right: 0, wrong: 0, streak: 0, due: null };
  const streak = correct ? (prev.streak || 0) + 1 : 0;
  const step = LADDER[Math.min(streak, LADDER.length - 1)];
  const next = {
    tries: (prev.tries || 0) + 1,
    right: (prev.right || 0) + (correct ? 1 : 0),
    wrong: (prev.wrong || 0) + (correct ? 0 : 1),
    streak,
    last: today(),
    due: correct ? addDays(today(), step) : today(),
    topic: meta.topic || prev.topic || '',
  };
  all[qid] = next;
  write(ATTEMPTS, all);
  return next;
}

/* ------------------------------------------------------------- accuracy */
export function stats(questions = []) {
  const all = allAttempts();
  const byId = new Map(questions.map((q) => [q.id, q]));
  const out = {
    answered: 0,
    right: 0,
    wrong: 0,
    accuracy: null,
    byTopic: {},
    dueNow: 0,
    dueSoon: 0,
  };
  const t = today();
  Object.keys(all).forEach((qid) => {
    const a = all[qid];
    const q = byId.get(qid);
    const topic = (q && q.tags && q.tags[0]) || a.topic || 'other';
    out.answered += 1;
    out.right += a.right || 0;
    out.wrong += a.wrong || 0;
    if (a.due && a.due <= t) out.dueNow += 1;
    else if (a.due && a.due <= addDays(t, 3)) out.dueSoon += 1;
    const row = (out.byTopic[topic] = out.byTopic[topic] || { right: 0, wrong: 0 });
    row.right += a.right || 0;
    row.wrong += a.wrong || 0;
  });
  const total = out.right + out.wrong;
  out.accuracy = total ? out.right / total : null;
  return out;
}

/* Questions the ladder says are due, worst first: the revision queue. */
export function dueQuestions(questions) {
  const all = allAttempts();
  const t = today();
  return questions
    .filter((q) => {
      const a = all[q.id];
      return a && a.due && a.due <= t;
    })
    .sort((a, b) => {
      const x = all[a.id];
      const y = all[b.id];
      /* most wrong first, then longest overdue */
      const wr = (y.wrong || 0) - (x.wrong || 0);
      if (wr) return wr;
      return String(x.due).localeCompare(String(y.due));
    });
}

export function resetAll() {
  write(ATTEMPTS, {});
  write(SESSIONS, []);
}

/* ------------------------------------------------------------- sessions */
export function saveSession(session) {
  const list = read(SESSIONS, []);
  list.unshift(session);
  write(SESSIONS, list.slice(0, 10));
}

export function recentSessions() {
  return read(SESSIONS, []);
}

/* ---------------------------------------------------------- seen markers */
/* Which build date did this reader last open this mode? The "New" dot on a
   mode tab compares that with the build date in config.js. */
export function markSeen(mode, buildDate) {
  try {
    localStorage.setItem('bm-seen-' + mode, buildDate);
  } catch (err) {
    /* nothing to do: the dot simply stays */
  }
}

export function seenOn(mode) {
  try {
    return localStorage.getItem('bm-seen-' + mode);
  } catch (err) {
    return null;
  }
}

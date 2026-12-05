/**
 * The weekly check that To Apply postings are still open.
 *
 * Input: the saved result of a tracker query whose one row holds the To Apply rows as JSON in "j".
 * It opens rows older than 30 days, least recently checked first, at most `max` per run, and
 * reports { due, checked, closed: [{url, company, role, posting, why}], open, unknown, suspicious }.
 * A posting counts as closed only on a 404 or 410 from its board, or a page that says it is
 * closed; anything else is "unknown" and left alone. State lives in <data>/sweep.json, so each
 * row comes round about every three weeks. It never writes to the tracker.
 */

import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { boardOf } from './links.mjs';
import { readJson, writeJson } from './store.mjs';

const DAY = 864e5;
/** Boards whose own API says whether one posting is still up. */
const BY_API = new Set(['greenhouse', 'lever', 'ashby', 'workday', 'eightfold']);

/**
 * 'closed' | 'open' | 'unknown', with the reason.
 * @param {string} posting
 * @param {import('./boards/index.mjs').Boards} boards
 * @returns {Promise<{state: 'open'} | {state: 'closed'|'unknown', why: string}>}
 */
export async function postingState(posting, boards) {
  const b = boardOf(posting);
  try {
    if (b && BY_API.has(b.kind)) {
      const detail = boards.boards[b.kind]?.detail;
      if (!detail) throw new Error(`no ${b.kind} reader that opens one posting`);
      const d = await detail({ ...b, url: posting });
      return d && (d.title || d.desc) ? { state: 'open' } : { state: 'unknown', why: 'board answered without the posting' };
    }
    const d = await boards.pageDetail(posting);
    return d.guess ? { state: 'unknown', why: 'page has no job data' } : { state: 'open' };
  } catch (e) {
    if (e?.status === 404 || e?.status === 410) return { state: 'closed', why: e.status === 410 ? 'page says the posting is closed or expired' : `${b?.kind ?? 'page'} returned 404` };
    return { state: 'unknown', why: String(e?.message ?? e).slice(0, 80) };
  }
}

/**
 * @typedef {{url: string, Posting?: string, Posted?: string, Added?: string, Company?: string, Role?: string}} SweepRow
 */

/**
 * The rows to open this run: older than 30 days, not checked in 3 weeks, least recently checked first.
 * @param {SweepRow[]} rows
 * @param {Record<string, string>} checked row url → day last checked
 * @param {{max?: number, now?: number}} [opts]
 * @returns {(SweepRow & {Posting: string})[]}
 */
export function pick(rows, checked, { max = 150, now = Date.now() } = {}) {
  const age = (/** @type {SweepRow} */ r) => Date.parse(r.Posted ?? r.Added ?? '') || now;
  return /** @type {(SweepRow & {Posting: string})[]} */ (rows
    .filter((r) => r.Posting && now - age(r) >= 30 * DAY && !(checked[r.url] && now - Date.parse(checked[r.url]) < 21 * DAY))
    .sort((a, b) => (Date.parse(checked[a.url] ?? '1970-01-01') - Date.parse(checked[b.url] ?? '1970-01-01')) || age(a) - age(b))
    .slice(0, max));
}

/**
 * @param {{file: string, dataDir: string, max: number, force: boolean, boards: import('./boards/index.mjs').Boards, clock?: () => number}} o
 * @returns {Promise<object>} what to print
 */
export async function sweep({ file, dataDir, max, force, boards, clock = Date.now }) {
  const stateFile = join(dataDir, 'sweep.json');
  const state = readJson(stateFile, { lastRun: null, checked: {} });
  const now = clock();
  if (!force && state.lastRun && now - Date.parse(state.lastRun) < 6 * DAY) return { due: false, lastRun: state.lastRun };
  const saved = JSON.parse(readFileSync(file, 'utf8'));
  const rows = JSON.parse(saved.results?.[0]?.j ?? '[]');
  const todo = pick(rows, state.checked, { max, now });
  /** @type {{due: boolean, rows: number, checked: number, closed: object[], open: number, unknown: number, unknownWhy: Record<string, number>, suspicious: boolean}} */
  const out = { due: true, rows: rows.length, checked: 0, closed: [], open: 0, unknown: 0, unknownWhy: {}, suspicious: false };
  const today = new Date(now).toLocaleDateString('en-CA');
  await Promise.all(Array.from({ length: 6 }, async () => {
    for (let r = todo.shift(); r; r = todo.shift()) {
      const s = await postingState(r.Posting, boards);
      out.checked++;
      if (s.state === 'closed') out.closed.push({ url: r.url, company: r.Company, role: r.Role, posting: r.Posting, why: s.why });
      else if (s.state === 'open') out.open++;
      else { out.unknown++; out.unknownWhy[s.why] = (out.unknownWhy[s.why] ?? 0) + 1; }
      if (s.state !== 'unknown') state.checked[r.url] = today;
    }
  }));
  // Many closures at once more likely means a site is blocking us than that the jobs all closed.
  out.suspicious = out.checked >= 20 && out.closed.length / out.checked > 0.5;
  for (const [k, v] of Object.entries(state.checked)) if (now - Date.parse(/** @type {string} */ (v)) > 120 * DAY) delete state.checked[k];
  if (!out.suspicious) { state.lastRun = new Date(now).toISOString(); mkdirSync(dirname(stateFile), { recursive: true }); writeJson(stateFile, state, { newline: true }); }
  return out;
}

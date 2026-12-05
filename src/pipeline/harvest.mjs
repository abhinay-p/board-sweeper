/**
 * Reading the chosen boards. A board that fails is counted and the run goes on.
 * Progress is logged every 200 boards and every 15 seconds, with what is still
 * waiting per kind, so a run held up by one throttled family says so.
 */

import { HttpError } from '../http.mjs';
import { postingKey } from '../links.mjs';
import { CAREER_OPS_KINDS } from '../boards/index.mjs';

/** The request family a kind of board uses, when it is not the kind's own name. */
const familyOf = (/** @type {string} */ kind) => (kind === 'amazon' ? 'page' : CAREER_OPS_KINDS.includes(kind) ? 'library' : kind);

export const HEARTBEAT_MS = 15_000;

/**
 * @typedef {import('../types.mjs').Job & {kind: string, board: string, company: string, key: string}} HarvestedJob
 * @typedef {{jobs: HarvestedJob[], stats: Record<string, import('../types.mjs').BoardStats>}} Harvest
 */

/**
 * @param {import('../types.mjs').BoardEntry[]} picked updated in place: lastTry, fails, error, ...
 * @param {{since: string, readers: Record<string, import('../types.mjs').BoardReader>, http: import('../http.mjs').Http, log: import('../types.mjs').Logger, clock: () => number}} ctx
 * @returns {Promise<Harvest>}
 */
export async function readBoards(picked, { since, readers, http, log, clock }) {
  /** @type {HarvestedJob[]} */
  const out = [];
  /** @type {Record<string, import('../types.mjs').BoardStats>} */
  const stats = {};
  let done = 0;
  /** @type {Map<string, number>} boards not finished yet, per kind */
  const open = new Map();
  for (const e of picked) open.set(e.kind, (open.get(e.kind) ?? 0) + 1);
  const progress = () => {
    const waiting = [...open].filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k}:${n}`).join(',');
    const busiest = [...open].filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1])[0]?.[0];
    const fam = busiest ? http.snapshot()[familyOf(busiest)] : undefined;
    log.info('boards.progress', { done, total: picked.length, waiting: waiting || undefined, gap_ms: fam?.gap_ms, throttled: fam?.throttled });
  };
  const stop = log.every(HEARTBEAT_MS, progress);
  try {
    await Promise.all(picked.map(async (e) => {
      const s = (stats[e.kind] ??= { read: 0, failed: 0, empty: 0, internships: 0, errors: {} });
      e.lastTry = clock();
      try {
        const jobs = await readers[e.kind].list(e.board, { since, company: e.company });
        e.fails = 0; e.lastOk = clock(); e.count = jobs.length; e.empty = jobs.length ? 0 : (e.empty ?? 0) + 1; delete e.error;
        s.read += 1; s.internships += jobs.length; if (!jobs.length) s.empty += 1;
        for (const j of jobs) out.push({ ...j, kind: e.kind, board: e.board, company: e.company || j.company || e.board, key: postingKey(j.url) ?? `${e.kind}:${j.id}` });
      } catch (err) {
        const why = err instanceof HttpError ? `HTTP ${err.status}` : err.name === 'TimeoutError' ? 'timeout' : String(err.message).slice(0, 60);
        if (!(err instanceof HttpError && err.status === 429)) e.fails += 1;
        e.error = why; s.failed += 1; s.errors[why] = (s.errors[why] ?? 0) + 1;
      }
      done += 1; open.set(e.kind, (open.get(e.kind) ?? 1) - 1);
      if (done % 200 === 0) progress();
    }));
  } finally { stop(); }
  log.info('boards.done', { read: done, http: http.snapshot() });
  return { jobs: out, stats };
}

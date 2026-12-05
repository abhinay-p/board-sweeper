/** Eightfold boards (*.eightfold.ai), written "<host>/<domain>", searched for "intern" and "co-op" in the US. */

import { HttpError } from '../http.mjs';
import { iso, plain, uniq } from '../text.mjs';

/** Eightfold refreshes postedTs while a job stays open; creationTs does not move. */
const firstDay = (/** @type {any} */ j) => [iso(j.postedTs), iso(j.creationTs)].filter(Boolean).sort()[0] ?? null;
/** A day known to be before since; a missing day never is, so an undated job keeps the search going. */
const before = (/** @type {string|null} */ d, /** @type {string} */ since) => d !== null && d < since;

/** @param {import('./index.mjs').BoardDeps} deps @returns {import('../types.mjs').BoardReader} */
export function eightfold({ http, isIntern }) {
  return {
    async list(id, { since } = {}) {
      const [host, domain] = id.split('/'); const out = new Map();
      for (const query of ['intern', 'co-op']) {
        let count = 1;
        for (let start = 0; start < Math.min(count, 400); start += 10) {
          const d = (await http.getJson('eightfold', `https://${host}/api/pcsx/search?domain=${domain}&query=${query}&location=United%20States&start=${start}&sort_by=timestamp`)).data;
          count = d.count ?? 0;
          for (const j of d.positions ?? []) out.set(j.id, j);
          if (!d.positions?.length || (since && d.positions.every((/** @type {any} */ j) => before(firstDay(j), since) && before(iso(j.postedTs), since)))) break;
        }
      }
      return [...out.values()].filter((j) => isIntern(j.name)).map((j) => ({ id: String(j.id), req: String(j.displayJobId ?? ''), title: j.name.trim(), url: `https://${host}${j.positionUrl}`, locations: uniq(j.standardizedLocations?.length ? j.standardizedLocations : j.locations), posted: firstDay(j), department: j.department }));
    },
    async detail(j) {
      const [host, domain] = j.board.split('/');
      const d = (await http.getJson('eightfold', `https://${host}/api/pcsx/position_details?position_id=${j.id}&domain=${domain}&hl=en`)).data;
      if (!d?.jobDescription) throw new HttpError(404, j.url);
      return { title: d.name, posted: firstDay(d), locations: uniq(d.standardizedLocations ?? d.locations ?? []), desc: plain(d.jobDescription) };
    },
  };
}

/** Amazon's own job site (amazon.jobs), searched for US internships, newest first, up to 300. */

import { HttpError } from '../http.mjs';
import { iso, plain, uniq } from '../text.mjs';

/** @param {import('./index.mjs').BoardDeps} deps @returns {import('../types.mjs').BoardReader} */
export function amazon({ http, isIntern }) {
  /** @type {import('../types.mjs').BoardReader} */
  const self = {
    async list() {
      /** @type {any[]} */
      const out = [];
      for (let offset = 0; offset < 300; offset += 100) {
        const d = await http.getJson('page', `https://www.amazon.jobs/en/search.json?base_query=intern&normalized_country_code%5B%5D=USA&sort=recent&result_limit=100&offset=${offset}`);
        out.push(...(d.jobs ?? []));
        if (!d.jobs?.length || out.length >= d.hits) break;
      }
      return out.filter((j) => isIntern(j.title)).map((j) => ({ id: j.id_icims, title: j.title.trim(), url: `https://www.amazon.jobs${j.job_path}`, locations: uniq([j.normalized_location ?? j.location]), posted: iso(j.posted_date), desc: plain([j.description, j.basic_qualifications, j.preferred_qualifications].join('<br>')) }));
    },
    async detail(j) { const f = (await self.list('amazon')).find((x) => x.id === j.id); if (!f) throw new HttpError(404, j.url); return f; },
  };
  return self;
}

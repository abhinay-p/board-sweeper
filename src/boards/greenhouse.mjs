/** Greenhouse boards (boards-api.greenhouse.io). */

import { iso, plain, uniq } from '../text.mjs';

const gh = (/** @type {string} */ b) => `https://boards-api.greenhouse.io/v1/boards/${b}`;

/** @param {import('./index.mjs').BoardDeps} deps @returns {import('../types.mjs').BoardReader} */
export function greenhouse({ http, isIntern }) {
  return {
    async list(b) {
      const d = await http.getJson('greenhouse', `${gh(b)}/jobs`);
      return d.jobs.filter((/** @type {any} */ j) => isIntern(j.title)).map((/** @type {any} */ j) => ({ id: String(j.id), company: j.company_name, title: j.title.trim(), url: j.absolute_url, locations: uniq([j.location?.name ?? '']).flatMap((l) => l.split(/;|\s\|\s/)), posted: iso(j.first_published) }));
    },
    async detail(j) {
      const d = await http.getJson('greenhouse', `${gh(j.board)}/jobs/${j.id}`);
      return { title: d.title?.trim(), company: d.company_name, posted: iso(d.first_published), locations: uniq([d.location?.name, ...(d.offices ?? []).map((/** @type {any} */ o) => o.location ?? o.name)]), desc: plain(d.content), url: d.absolute_url };
    },
  };
}

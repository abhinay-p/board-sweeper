/** Ashby boards (api.ashbyhq.com posting API). Opening one posting re-reads its board. */

import { HttpError } from '../http.mjs';
import { iso, placed, plain, uniq } from '../text.mjs';

/** @param {import('./index.mjs').BoardDeps} deps @returns {import('../types.mjs').BoardReader} */
export function ashby({ http, isIntern }) {
  /** @type {import('../types.mjs').BoardReader} */
  const self = {
    async list(b) {
      const d = await http.getJson('ashby', `https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(b)}`);
      return d.jobs.filter((/** @type {any} */ j) => j.isListed !== false && (isIntern(j.title) || j.employmentType === 'Intern')).map((/** @type {any} */ j) => ({ id: j.id, title: j.title.trim(), url: j.jobUrl, locations: uniq([placed([j.address?.postalAddress?.addressLocality, j.address?.postalAddress?.addressRegion].filter(Boolean).join(', ') || j.location, j.address?.postalAddress?.addressCountry), ...(j.secondaryLocations ?? []).map((/** @type {any} */ l) => placed([l.address?.addressLocality, l.address?.addressRegion].filter(Boolean).join(', ') || l.location, l.address?.addressCountry))]), posted: iso(j.publishedAt), department: j.department, desc: j.descriptionPlain ?? plain(j.descriptionHtml) }));
    },
    async detail(j) {
      const found = (await self.list(j.board)).find((x) => x.id === j.id);
      if (!found) throw new HttpError(404, j.url);
      return found;
    },
  };
  return self;
}

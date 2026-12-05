/**
 * Workday boards, written "<host>/<tenant>/<site>". Read with curl (see http.mjs),
 * through the site's own intern facet when it has one, else by text search.
 */

import { iso, placed, plain, uniq, workdayDate } from '../text.mjs';

const wdBase = (/** @type {string} */ id) => {
  const [host, tenant, site] = id.split('/');
  return { api: `https://${host}/wday/cxs/${tenant}/${site}`, site, page: host.includes('myworkdaysite') ? `https://${host}/recruiting/${tenant}/${site}` : `https://${host}/${site}` };
};

/** @param {import('./index.mjs').BoardDeps} deps @returns {import('../types.mjs').BoardReader} */
export function workday({ http, isIntern, year, clock }) {
  return {
    async list(id, { since } = {}) {
      const { api, page } = wdBase(id);
      const post = (/** @type {object} */ body) => http.getJson('workday', `${api}/jobs`, { method: 'POST', body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } });
      const first = await post({ appliedFacets: {}, limit: 20, offset: 0, searchText: 'intern' });
      // The site's own "intern" worker type beats text search, which mostly
      // returns full-time jobs that mention interns.
      /** @type {(fs: any[]) => any[]} */
      const flat = (fs) => fs.flatMap((f) => [f, ...flat((f.values ?? []).filter((/** @type {any} */ v) => v.facetParameter))]);
      const facets = flat(first.facets ?? []);
      const pick = (/** @type {string} */ param, /** @type {RegExp} */ re) => (facets.find((f) => f.facetParameter === param)?.values ?? []).filter((/** @type {any} */ v) => re.test(v.descriptor ?? ''));
      /** @type {Record<string, string[]>|null} */
      let applied = null;
      for (const [param, re] of /** @type {[string, RegExp][]} */ ([['workerSubType', /intern|co-?op|student|trainee/i], ['jobFamilyGroup', /^(intern|student|early career|university|co-?op)/i], ['jobFamily', /intern|student|co-?op/i]])) {
        // Some sites keep an intern type for other countries only.
        const ids = pick(param, re).filter((/** @type {any} */ v) => !/global|non-us|outside/i.test(v.descriptor));
        if (ids.length) { applied = { [param]: ids.map((/** @type {any} */ v) => v.id) }; break; }
      }
      const out = new Map(); const add = (/** @type {any[]|undefined} */ list) => { for (const j of list ?? []) if (j.externalPath) out.set(j.externalPath, j); };
      add(first.jobPostings);
      const walk = async (/** @type {any} */ body, /** @type {any} */ page1, /** @type {number} */ total, /** @type {number} */ max) => {
        let d = page1;
        for (let offset = 0; ;) {
          add(d.jobPostings);
          // Without a search text a site lists newest first, so stop once past the window.
          if (!body.searchText && since && d.jobPostings.every((/** @type {any} */ j) => { const p = workdayDate(j.postedOn, new Date(clock())); return p && p < since; })) return;
          offset += 20;
          if (offset >= Math.min(total, max)) return;
          d = await post({ ...body, offset });
          if (!d.jobPostings?.length) return;
        }
      };
      if (applied) {
        const body = { appliedFacets: applied, limit: 20, searchText: '' };
        const d = await post({ ...body, offset: 0 });
        await walk(body, d, d.total ?? 0, 300);
      } else {
        // Sites without an intern type: the year narrows the search to real internships.
        await walk({ appliedFacets: {}, limit: 20, searchText: 'intern' }, first, first.total ?? 0, 60);
        if ((first.total ?? 0) > 60) {
          if (!year) throw new Error('searching a Workday board needs the profile year; pass year to makeBoards');
          const body = { appliedFacets: {}, limit: 20, searchText: `${year} intern` };
          const d = await post({ ...body, offset: 0 });
          await walk(body, d, d.total ?? 0, 120);
        }
      }
      return [...out.values()].filter((j) => isIntern(j.title ?? '')).map((j) => ({ id: j.bulletFields?.[0] ?? j.externalPath.split('_').pop(), title: j.title.trim(), url: `${page}${j.externalPath}`, path: j.externalPath, locations: uniq([/^\d+ locations?$/i.test(j.locationsText ?? '') ? decodeURIComponent(j.externalPath.split('/')[2] ?? '').replace(/-/g, ' ') : j.locationsText]), posted: workdayDate(j.postedOn, new Date(clock())), approx: /\+/.test(j.postedOn ?? ''), olderThan: /30\+/.test(j.postedOn ?? '') ? new Date(clock() - 30 * 864e5).toLocaleDateString('en-CA') : null, multi: /^\d+ locations?$/i.test(j.locationsText ?? '') }));
    },
    async detail(j) {
      const { api } = wdBase(j.board);
      const path = j.path ?? `/job/${new URL(j.url).pathname.split('/job/')[1]}`;
      const d = (await http.getJson('workday', `${api}${path}`)).jobPostingInfo;
      return { id: d.jobReqId, title: d.title?.trim(), posted: iso(d.startDate), locations: uniq([d.location, ...(d.additionalLocations ?? [])].map((l) => (l ? placed(l, d.country?.descriptor) : l))), desc: plain(d.jobDescription), url: d.externalUrl };
    },
  };
}

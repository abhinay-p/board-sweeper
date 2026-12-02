/** SmartRecruiters boards (api.smartrecruiters.com), searched for "intern", up to 300 postings. */

import { HttpError } from '../http.mjs';
import { iso, placed, plain, uniq } from '../text.mjs';

/** @param {import('./index.mjs').BoardDeps} deps @returns {import('../types.mjs').BoardReader} */
export function smartrecruiters({ http, isIntern }) {
  return {
    async list(b) {
      /** @type {any[]} */
      const out = [];
      for (let offset = 0; offset < 300; offset += 100) {
        const d = await http.getJson('smartrecruiters', `https://api.smartrecruiters.com/v1/companies/${b}/postings?q=intern&limit=100&offset=${offset}`);
        out.push(...d.content);
        if (out.length >= d.totalFound || !d.content.length) break;
      }
      return out.filter((j) => isIntern(j.name) || /intern/i.test(j.typeOfEmployment?.label ?? '')).map((j) => ({ id: String(j.id), company: j.company?.name, title: j.name.trim(), url: `https://jobs.smartrecruiters.com/${b}/${j.id}`, locations: uniq([placed([j.location?.city, j.location?.region].filter(Boolean).join(', '), (j.location?.country ?? '').toUpperCase())]), posted: iso(j.releasedDate), department: j.department?.label }));
    },
    async detail(j) {
      const d = await http.getJson('smartrecruiters', `https://api.smartrecruiters.com/v1/companies/${j.board}/postings/${j.id}`);
      if (d.active === false) throw new HttpError(404, j.url);
      return { title: d.name, posted: iso(d.releasedDate), desc: Object.values(d.jobAd?.sections ?? {}).map((/** @type {any} */ s) => `${s.title}\n${plain(s.text)}`).join('\n') };
    },
  };
}

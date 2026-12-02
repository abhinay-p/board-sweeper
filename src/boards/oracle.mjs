/** Oracle Recruiting Cloud boards, written "<host>/<site number>". */

import { HttpError } from '../http.mjs';
import { iso, placed, plain, uniq } from '../text.mjs';

/** @param {import('./index.mjs').BoardDeps} deps @returns {import('../types.mjs').BoardReader} */
export function oracle({ http, isIntern }) {
  return {
    async list(id) {
      const [host, site] = id.split('/');
      const d = await http.getJson('oracle', `https://${host}/hcmRestApi/resources/latest/recruitingCEJobRequisitions?onlyData=true&expand=requisitionList.secondaryLocations&finder=findReqs;siteNumber=${site},facetsList=LOCATIONS,limit=100,keyword=%22intern%22,sortBy=POSTING_DATES_DESC`);
      const reqs = d.items?.[0]?.requisitionList ?? [];
      return reqs.filter((/** @type {any} */ j) => isIntern(j.Title)).map((/** @type {any} */ j) => ({ id: String(j.Id), title: j.Title.trim(), url: `https://${host}/hcmUI/CandidateExperience/en/sites/${site}/job/${j.Id}`, locations: uniq([j.PrimaryLocation, ...(j.secondaryLocations ?? []).map((/** @type {any} */ l) => l.Name)]).map((l) => placed(l, j.PrimaryLocationCountry)), posted: iso(`${j.PostedDate}T12:00:00`) }));
    },
    async detail(j) {
      const [host, site] = j.board.split('/');
      const d = (await http.getJson('oracle', `https://${host}/hcmRestApi/resources/latest/recruitingCEJobRequisitionDetails?expand=all&onlyData=true&finder=ById;Id=%22${j.id}%22,siteNumber=${site}`)).items?.[0];
      if (!d) throw new HttpError(404, j.url);
      return { title: d.Title, posted: iso(d.ExternalPostedStartDate), locations: uniq([d.PrimaryLocation, ...(d.secondaryLocations ?? []).map((/** @type {any} */ l) => l.Name)]), desc: plain([d.ShortDescriptionStr, d.ExternalDescriptionStr, d.ExternalResponsibilitiesStr, d.ExternalQualificationsStr, d.CorporateDescriptionStr].filter(Boolean).join('<br>')) };
    },
  };
}

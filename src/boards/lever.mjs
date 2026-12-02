/** Lever boards (api.lever.co, or api.eu.lever.co for boards written "eu:<id>"). Opening one posting re-reads its board. */

import { HttpError } from '../http.mjs';
import { iso, placed, plain, uniq } from '../text.mjs';

/** @param {import('./index.mjs').BoardDeps} deps @returns {import('../types.mjs').BoardReader} */
export function lever({ http, isIntern }) {
  /** @type {import('../types.mjs').BoardReader} */
  const self = {
    async list(b) {
      const eu = b.startsWith('eu:'); const id = eu ? b.slice(3) : b;
      const d = await http.getJson('lever', `https://api.${eu ? 'eu.' : ''}lever.co/v0/postings/${id}?mode=json`);
      return d.filter((/** @type {any} */ j) => isIntern(j.text) || /intern/i.test(j.categories?.commitment ?? '')).map((/** @type {any} */ j) => ({ id: j.id, title: j.text.trim(), url: j.hostedUrl, locations: uniq([...(j.categories?.allLocations ?? [j.categories?.location])].map((l) => (l ? placed(l, j.country) : l))), posted: iso(j.createdAt), department: j.categories?.team, desc: [j.descriptionPlain, ...(j.lists ?? []).map((/** @type {any} */ l) => `${l.text}\n${plain(l.content)}`), j.additionalPlain].filter(Boolean).join('\n') }));
    },
    async detail(j) {
      const found = (await self.list(j.board)).find((x) => x.id === j.id);
      if (!found) throw new HttpError(404, j.url);
      return found;
    },
  };
  return self;
}

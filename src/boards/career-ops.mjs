/**
 * Boards read through Career Ops' provider modules (https://github.com/career-ops-hq/career-ops,
 * MIT): iCIMS, UltiPro, Rippling, Workable, Pinpoint, JazzHR, BambooHR, Jibe and Breezy.
 * They are loaded from a Career Ops checkout named by CAREER_OPS_DIR; without one
 * these kinds are left out of the run.
 */

import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { iso, plain, uniq } from '../text.mjs';

/** @type {Record<string, (id: string) => string>} */
const CAREERS_URL = { icims: (id) => `https://${id}.icims.com/jobs/search?ss=1`, ultipro: (id) => { const [h, dom, t, b] = id.split('/'); return `https://${h}.ultipro.${dom}/${t}/JobBoard/${b}`; }, rippling: (id) => `https://ats.rippling.com/${id}/jobs`, workable: (id) => `https://apply.workable.com/${id}/`, pinpoint: (id) => `https://${id}.pinpointhq.com`, jazzhr: (id) => `https://${id}.applytojob.com/apply`, bamboohr: (id) => `https://${id}.bamboohr.com/careers`, jibeapply: (id) => `https://${id}.jibeapply.com/jobs?keywords=intern`, breezy: (id) => `https://${id}.breezy.hr` };

/** Kinds whose list comes from Career Ops. A failed API read of these is not retried as a page. */
export const CAREER_OPS_KINDS = Object.freeze(Object.keys(CAREERS_URL));

/**
 * @param {import('./index.mjs').BoardDeps & {careerOpsDir: string, pageDetail: (url: string) => Promise<import('../types.mjs').Detail>}} deps
 * @returns {Record<string, import('../types.mjs').BoardReader>}
 */
export function careerOpsBoards({ http, isIntern, careerOpsDir, pageDetail }) {
  const load = (/** @type {string} */ rel) => import(pathToFileURL(join(careerOpsDir, rel)).href);
  /** @type {Record<string, import('../types.mjs').BoardReader>} */
  const boards = {};
  for (const kind of CAREER_OPS_KINDS) {
    boards[kind] = {
      async list(id, { company } = {}) {
        const [{ default: p }, { makeHttpCtx }] = await Promise.all([load(`providers/${kind}.mjs`), load('providers/_http.mjs')]);
        const jobs = await http.slot('library', () => p.fetch({ name: company ?? id, careers_url: CAREERS_URL[kind](id), provider: kind }, { ...makeHttpCtx(), maxPages: 8 }));
        return jobs.filter((/** @type {any} */ j) => isIntern(j.title)).map((/** @type {any} */ j) => ({ id: j.url, title: j.title.trim(), url: j.url, locations: uniq(String(j.location ?? '').split(/;|\s\|\s/)), posted: iso(j.postedAt), desc: j.description ? plain(j.description) : undefined }));
      },
      detail: (j) => pageDetail(j.url),
    };
  }
  // iCIMS boards are searched for "intern" and read at most five pages deep, instead of
  // walking every page of the whole board through the Career Ops reader.
  boards.icims = {
    async list(id, { company } = {}) {
      const { parseIcimsSearchPage } = await load('providers/icims.mjs');
      const origin = `https://${id}.icims.com`; const out = new Map();
      for (let pr = 0; pr < 5; pr++) {
        const { text } = await http.getText('library', `${origin}/jobs/search?ss=1&searchKeyword=intern&pr=${pr}&in_iframe=1`, { tries: 2 });
        const jobs = parseIcimsSearchPage(text, origin, company ?? id);
        const before = out.size;
        for (const j of jobs) out.set(j.url, j);
        if (jobs.length < 20 || out.size === before) break;
      }
      return [...out.values()].filter((j) => isIntern(j.title)).map((j) => ({ id: j.url, title: j.title.trim(), url: j.url, locations: uniq(String(j.location ?? '').split(/;|\s\|\s/)), posted: null }));
    },
    detail: (j) => pageDetail(j.url),
  };
  return boards;
}

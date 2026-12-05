/** Every kind of job board the sweeper can read, wired to one Http instance. */

import { amazon } from './amazon.mjs';
import { ashby } from './ashby.mjs';
import { CAREER_OPS_KINDS, careerOpsBoards } from './career-ops.mjs';
import { eightfold } from './eightfold.mjs';
import { greenhouse } from './greenhouse.mjs';
import { lever } from './lever.mjs';
import { oracle } from './oracle.mjs';
import { pageDetail, resolveLink } from './page.mjs';
import { smartrecruiters } from './smartrecruiters.mjs';
import { workday } from './workday.mjs';

/**
 * @typedef {object} BoardDeps
 * @property {import('../http.mjs').Http} http
 * @property {(title: string) => boolean} isIntern
 * @property {number} [year] the internship year, used in Workday searches; not needed to open postings
 * @property {() => number} clock
 */

export { CAREER_OPS_KINDS };

/**
 * @param {BoardDeps & {careerOpsDir?: string|null}} deps
 */
export function makeBoards({ careerOpsDir, ...deps }) {
  const page = (/** @type {string} */ url) => pageDetail(deps.http, url, deps.clock);
  /** @type {Record<string, import('../types.mjs').BoardReader>} */
  const boards = {
    greenhouse: greenhouse(deps), ashby: ashby(deps), lever: lever(deps), smartrecruiters: smartrecruiters(deps),
    workday: workday(deps), oracle: oracle(deps), eightfold: eightfold(deps), amazon: amazon(deps),
    ...(careerOpsDir ? careerOpsBoards({ ...deps, careerOpsDir, pageDetail: page }) : {}),
  };
  return { boards, pageDetail: page, resolveLink: (/** @type {string} */ url) => resolveLink(deps.http, url) };
}

/** @typedef {ReturnType<typeof makeBoards>} Boards */

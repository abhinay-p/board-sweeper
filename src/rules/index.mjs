/**
 * The rules for one profile: the generic text rules with the profile's year,
 * graduation and policy bound in. This is the only place a profile reaches the rules.
 */

import { country, inCalifornia, inNewYorkState, inNycArea, inSocal } from './places.mjs';
import { deadlineDay, eligibility, gradWindow } from './eligibility.mjs';
import { companyKey, titleKey } from './names.mjs';
import { isEarlyTerm, termOf } from './terms.mjs';
import { isIntern, titleReject } from './titles.mjs';
import { makeByPriority } from './order.mjs';
import * as vocab from './vocab.mjs';

/**
 * The engine's half of the rules version stored in seen.json. Raise it when a change
 * here changes any verdict; the next run then opens every posting again.
 */
export const ENGINE_RULES_VERSION = '1';

const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
/** @type {import('../types.mjs').Prior} */
const NO_PRIOR = { areas: [], hardware: null };

/**
 * @param {import('../types.mjs').Profile} profile
 */
export function makeRules(profile) {
  const { year } = profile;
  const grad = profile.graduation.year * 12 + profile.graduation.month - 1;
  const gradLabel = `${MONTH_NAMES[profile.graduation.month - 1]} ${profile.graduation.year}`;
  const aliases = profile.companyAliases ?? [];
  /** @type {import('../types.mjs').RuleLib} */
  const lib = {
    year, vocab, isIntern, titleKey, country, inCalifornia, inNewYorkState, inNycArea, inSocal,
    companyKey: (name) => companyKey(name, aliases),
    isEarlyTerm: (term) => isEarlyTerm(term, year),
  };
  return {
    ...lib,
    /** The value stored in seen.json; earlier verdicts are kept only while it is unchanged. */
    version: `${ENGINE_RULES_VERSION}.${profile.rulesVersion}`,
    legacyVersions: profile.legacyRulesHashes ?? [],
    /** @param {string} title */
    titleReject: (title) => titleReject(title, year),
    /** @param {string} title @param {string} [desc] */
    termOf: (title, desc) => termOf(title, desc, year),
    /** @param {string} desc */
    eligibility: (desc) => eligibility(desc, grad, gradLabel),
    gradWindow,
    deadlineDay,
    byPriority: makeByPriority(lib.isEarlyTerm),
    /** @param {import('../types.mjs').RoleInput} role @param {import('../types.mjs').Prior} [prior] */
    classify: (role, prior = NO_PRIOR) => profile.classify(role, prior, lib),
    /** @param {string} company */
    exclude: (company) => profile.exclude?.(company, lib) ?? null,
    /** @param {import('../types.mjs').RoleInput} role @param {import('../types.mjs').Lane} lane */
    screen: (role, lane) => profile.screen?.(role, lane, lib) ?? null,
    /** @param {import('../types.mjs').ReviewInput} role @param {{lane: import('../types.mjs').Lane, prior: import('../types.mjs').Prior}} ctx */
    review: (role, ctx) => profile.review?.(role, ctx, lib) ?? {},
    /** @param {{term: string|null, lane: string}} role */
    uncapped: (role) => profile.uncapped?.(role, lib) ?? false,
    caps: profile.caps,
    engineeringAreas: profile.engineeringAreas,
  };
}

/** @typedef {ReturnType<typeof makeRules>} Rules */

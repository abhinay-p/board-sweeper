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

/**
 * Internship years the year patterns can judge. Each pattern must see the years around the
 * target to tell "another year" from "this year": terms.mjs reads 2024-2029 and titles.mjs
 * 2023-2029. Widen those patterns (and raise ENGINE_RULES_VERSION) before allowing later years.
 */
export const SUPPORTED_YEARS = Object.freeze({ min: 2025, max: 2028 });
/** Graduation years eligibility.mjs can read in a posting (2025-2032). */
export const SUPPORTED_GRADUATION = Object.freeze({ min: 2025, max: 2032 });

const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/**
 * A short, stable fingerprint of text (32-bit FNV-1a), so the rules version changes when a
 * profile's aliases do. Not for security.
 * @param {string} s
 */
const fingerprint = (s) => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); } return (h >>> 0).toString(16).padStart(8, '0'); };

/**
 * Why makeRules cannot use a profile, or null. The CLI checks profiles more fully
 * (src/profile.mjs); this guards every other caller, such as tests and scripts.
 * @param {any} p
 * @returns {string|null}
 */
function unusable(p) {
  if (typeof p?.rulesVersion !== 'string' || !p.rulesVersion) return 'profile.rulesVersion must be a non-empty string, e.g. "1"';
  if (!Number.isInteger(p.year) || p.year < SUPPORTED_YEARS.min || p.year > SUPPORTED_YEARS.max) return `profile.year must be a whole year from ${SUPPORTED_YEARS.min} to ${SUPPORTED_YEARS.max} (got ${JSON.stringify(p.year)}); later years need the year patterns in src/rules/terms.mjs and titles.mjs widened first`;
  const g = p.graduation;
  if (!Number.isInteger(g?.year) || g.year < SUPPORTED_GRADUATION.min || g.year > SUPPORTED_GRADUATION.max || !Number.isInteger(g?.month) || g.month < 1 || g.month > 12) return `profile.graduation must be {year, month} with year ${SUPPORTED_GRADUATION.min}-${SUPPORTED_GRADUATION.max} and month 1-12, e.g. {year: 2028, month: 5} (got ${JSON.stringify(g)})`;
  if (typeof p.classify !== 'function') return 'profile.classify must be a function: (role, prior, lib) => {lane, areas, why}';
  if (p.companyAliases !== undefined && (!Array.isArray(p.companyAliases) || p.companyAliases.some((/** @type {any} */ a) => !(a?.[0] instanceof RegExp) || /[gy]/.test(a[0].flags) || typeof a[1] !== 'string'))) return 'profile.companyAliases must be [RegExp, "key"] pairs, and the patterns must not use the g or y flag';
  return null;
}

/**
 * @param {import('../types.mjs').Profile} profile
 */
export function makeRules(profile) {
  const problem = unusable(profile);
  if (problem) throw new TypeError(problem);
  const { year } = profile;
  const grad = profile.graduation.year * 12 + profile.graduation.month - 1;
  const gradLabel = `${MONTH_NAMES[profile.graduation.month - 1]} ${profile.graduation.year}`;
  const aliases = profile.companyAliases ?? [];
  /** @type {import('../types.mjs').RuleLib} */
  const lib = Object.freeze({
    year, vocab, isIntern, titleKey, country, inCalifornia, inNewYorkState, inNycArea, inSocal,
    companyKey: (/** @type {string|null|undefined} */ name) => companyKey(name, aliases),
    isEarlyTerm: (/** @type {string|null|undefined} */ term) => isEarlyTerm(term, year),
  });
  return Object.freeze({
    ...lib,
    /**
     * The value stored in seen.json; earlier verdicts are kept only while it is unchanged. It covers
     * the engine, the profile's own rulesVersion, and the profile values that change verdicts by
     * themselves: year, graduation and aliases.
     */
    version: `${ENGINE_RULES_VERSION}.${profile.rulesVersion}.${year}.${profile.graduation.year}-${profile.graduation.month}.${fingerprint(aliases.map(([re, key]) => `${re.source}/${re.flags}>${key}`).join('|'))}`,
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
    classify: (role, prior = { areas: [], hardware: null }) => profile.classify(role, prior, lib),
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
  });
}

/** @typedef {ReturnType<typeof makeRules>} Rules */

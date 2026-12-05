/**
 * Loading a profile file and checking it before a run, so a mistake is reported
 * with what to change instead of surfacing later as a wrong verdict.
 */

import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { LIST_FORMATS } from './lists.mjs';
import { readJson } from './store.mjs';
import { ConfigError } from './errors.mjs';

export { ConfigError };

/**
 * @param {string} file
 * @returns {Promise<{profile: import('./types.mjs').Profile, seeds: {kind: string, board: string, company?: string}[]}>}
 */
export async function loadProfile(file) {
  if (!existsSync(file)) throw new ConfigError(`No profile at ${file}. Copy examples/profile.mjs there and edit it, or point --profile (or SWEEPER_PROFILE) at your profile file.`);
  const mod = await import(pathToFileURL(file).href);
  const profile = mod.default;
  const problems = check(profile);
  if (problems.length) throw new ConfigError(`${file} needs fixing:\n${problems.map((p) => `  - ${p}`).join('\n')}\nexamples/profile.mjs shows every field.`);
  const seedsFile = resolve(dirname(file), profile.seedsFile);
  if (!existsSync(seedsFile)) throw new ConfigError(`The profile's seedsFile ${seedsFile} does not exist. Create it with [] or a list of {"kind", "board", "company"} entries, or fix seedsFile in ${file}.`);
  return { profile, seeds: readJson(seedsFile, []) };
}

/**
 * Every problem with a profile, worded as the fix.
 * @param {any} p
 * @returns {string[]}
 */
export function check(p) {
  if (!p || typeof p !== 'object') return ['export the profile as the default export: export default { ... }'];
  const out = [];
  const fn = (/** @type {string} */ k, /** @type {boolean} */ required) => { if (required ? typeof p[k] !== 'function' : p[k] !== undefined && typeof p[k] !== 'function') out.push(`${k} must be a function${required ? '' : ' or left out'}`); };
  if (typeof p.rulesVersion !== 'string' || !p.rulesVersion) out.push('rulesVersion must be a non-empty string, e.g. "1"; change it whenever your classify/screen/review change');
  if (!Number.isInteger(p.year) || p.year < 2020 || p.year > 2100) out.push(`year must be the internship year as a number, e.g. 2027 (got ${JSON.stringify(p.year)})`);
  if (!Number.isInteger(p.graduation?.year) || !Number.isInteger(p.graduation?.month) || p.graduation.month < 1 || p.graduation.month > 12) out.push(`graduation must be {year, month} with month 1-12, e.g. {year: 2028, month: 5} for May 2028 (got ${JSON.stringify(p.graduation)})`);
  if (!p.lists || typeof p.lists !== 'object') out.push(`lists must map a list format (${LIST_FORMATS.join(', ')}) to its listings.json URL`);
  else for (const k of Object.keys(p.lists)) if (!LIST_FORMATS.includes(k)) out.push(`lists.${k} is not a format the sweeper reads; use one of ${LIST_FORMATS.join(', ')} (the name says how the file is read)`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(p.linksSince ?? '')) out.push(`linksSince must be a day written YYYY-MM-DD (got ${JSON.stringify(p.linksSince)})`);
  if (typeof p.seedsFile !== 'string') out.push('seedsFile must be a path to a JSON list of boards, relative to the profile file, e.g. "./seeds.json"');
  if (!p.caps || typeof p.caps !== 'object' || Object.values(p.caps).some((v) => !Number.isInteger(v) || v < 0)) out.push('caps must map each lane to a whole number of roles per run, e.g. {hardware: 40}');
  if (p.boardLanes !== undefined && (!Array.isArray(p.boardLanes) || p.boardLanes.some((/** @type {unknown} */ l) => typeof l !== 'string'))) out.push('boardLanes must be a list of lane names, e.g. ["hardware"]');
  if (!Array.isArray(p.engineeringAreas)) out.push('engineeringAreas must be a list of area names, e.g. ["Hardware/Test"]');
  if (p.companyAliases !== undefined && (!Array.isArray(p.companyAliases) || p.companyAliases.some((/** @type {unknown} */ a) => !Array.isArray(a) || !(a[0] instanceof RegExp) || typeof a[1] !== 'string'))) out.push('companyAliases must be a list of [RegExp, "key"] pairs');
  if (p.legacyRulesHashes !== undefined && (!Array.isArray(p.legacyRulesHashes) || p.legacyRulesHashes.some((/** @type {unknown} */ h) => typeof h !== 'string'))) out.push('legacyRulesHashes must be a list of strings');
  fn('classify', true); fn('exclude', false); fn('screen', false); fn('review', false); fn('uncapped', false);
  return out;
}

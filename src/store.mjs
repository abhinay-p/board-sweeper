/**
 * The sweeper's files in its data directory. Formats are unchanged from the
 * original finder, so an existing data directory keeps working:
 *
 *   boards.json    every known board and how its last read went
 *   seen.json      verdicts from earlier runs: {rules, postings, links}
 *   declined.json  postings a person ruled out: {key: {why, on}}
 *   sweep.json     the closed-posting sweep's state: {lastRun, checked}
 *   run.json       the last run's result
 *   cache/         harvest.json, details.json, list-*.json, list-etags.json
 */

import { existsSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { ConfigError } from './errors.mjs';

/**
 * @template T
 * @param {string} file
 * @param {T} fallback returned when the file does not exist
 * @returns {any}
 */
export function readJson(file, fallback) {
  if (!existsSync(file)) return fallback;
  const text = readFileSync(file, 'utf8');
  try { return JSON.parse(text); } catch (e) {
    throw new ConfigError(`${file} is not valid JSON (${/** @type {Error} */ (e).message}). If a run was interrupted while writing it, restore it from a backup, or move it aside to start that file fresh.`, { cause: e });
  }
}

/**
 * Write JSON through a temporary file, so a crash never leaves half a file.
 * @param {string} file
 * @param {unknown} data
 * @param {{newline?: boolean}} [opts] end the file with a newline (sweep.json always has)
 */
export function writeJson(file, data, { newline = false } = {}) {
  writeText(file, `${JSON.stringify(data, null, 1)}${newline ? '\n' : ''}`);
}

/**
 * Write text through a temporary file with a name of its own, so a crash never leaves half a
 * file and two runs on one directory never share a temporary file. A failed write removes it.
 * @param {string} file
 * @param {string} text
 */
export function writeText(file, text) {
  const tmp = `${file}.${process.pid}.${Math.random().toString(36).slice(2, 8)}.tmp`;
  try { writeFileSync(tmp, text); renameSync(tmp, file); } catch (e) { rmSync(tmp, { force: true }); throw e; }
}

/**
 * @typedef {object} SeenPosting
 * @property {string} title
 * @property {number} firstSeen @property {number} lastSeen @property {number} checked epoch ms
 * @property {string} [rejected] @property {boolean} [dup] @property {object} [kept]
 * @property {string|null} [posted] @property {string|null} [quote]
 *
 * @typedef {{rules: string, postings: Record<string, SeenPosting>, links: Record<string, string>}} Seen
 */

/**
 * Earlier verdicts, kept while they were made by the same rules. A file written by
 * one of `legacy` (rules this version replaced without changing any verdict) is
 * adopted as this version's.
 * @param {string} file
 * @param {string} version
 * @param {string[]} legacy
 * @param {import('./types.mjs').Logger} log
 * @returns {Seen}
 */
export function loadSeen(file, version, legacy, log) {
  const s = readJson(file, null);
  if (s && (s.rules === version || legacy.includes(s.rules))) {
    if (s.rules !== version) log.info('seen.adopted', { from: s.rules, to: version, postings: Object.keys(s.postings).length });
    return { ...s, rules: version, postings: s.postings ?? {}, links: s.links ?? {} };
  }
  if (s) log.warn('seen.reset', { was: s.rules, now: version, hint: 'rules changed, so every posting is opened again this run' });
  return { rules: version, postings: {}, links: {} };
}

/** Save verdicts, dropping postings no run has seen for 30 days. */
export function saveSeen(/** @type {string} */ file, /** @type {Seen} */ seen, /** @type {number} */ now) {
  const cut = now - 30 * 864e5;
  for (const [k, v] of Object.entries(seen.postings)) if (v.lastSeen < cut) delete seen.postings[k];
  writeJson(file, seen);
}

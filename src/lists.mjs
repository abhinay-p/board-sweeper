/**
 * Public internship lists. Each is downloaded only when it changed since the
 * last run (ETag) and reused within ten minutes. A list that fails is reported
 * and its saved copy used, so one list never stops a run.
 */

import { existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { readJson, writeJson, writeText } from './store.mjs';
import { day } from './text.mjs';

/** Short links that say nothing about a posting until followed. */
export const SHORT_LINK = 'go.vansh.nyc';

/** The list formats the sweeper reads, by the name a profile gives them. */
export const LIST_FORMATS = Object.freeze(['simplify', 'vansh', 'roleinbox']);

/**
 * @typedef {object} Lead A posting a list names.
 * @property {string} source @property {string} company @property {string} title @property {string} url
 * @property {string[]} locations @property {string} posted @property {boolean} active
 * @property {string} [category] @property {string[]} [terms] @property {string[]} [degrees]
 */

/** @param {string} url @param {string} file @param {string} metaFile */
async function fetchList(url, file, metaFile) {
  // A saved copy or etag file that cannot be read is ignored, so the next full answer replaces it.
  const readable = (/** @type {string} */ f) => { try { readJson(f, null); return true; } catch { return false; } };
  const meta = readable(metaFile) ? readJson(metaFile, {}) : {}; const saved = existsSync(file) && readable(file);
  const res = await fetch(url, { headers: saved && meta[url] ? { 'If-None-Match': meta[url] } : {}, signal: AbortSignal.timeout(120_000) });
  if (res.status === 304 && saved) return readJson(file, null);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const text = await res.text();
  const data = JSON.parse(text); // before saving, so a bad answer never replaces a good copy
  if (!Array.isArray(data) && !Array.isArray(data?.rows)) throw new Error('the answer is not a list of postings');
  writeText(file, text);
  if (res.headers.get('etag')) { meta[url] = res.headers.get('etag'); writeJson(metaFile, meta); }
  return data;
}

/**
 * @param {string} cacheDir
 * @param {boolean} cached reuse saved copies whatever their age
 * @param {Record<string, string>} lists name → URL, read in this order
 * @param {() => number} clock
 * @returns {Promise<{leads: Lead[], errors: Record<string, string>}>}
 */
export async function readLists(cacheDir, cached, lists, clock) {
  /** @type {Record<string, any>} */
  const out = {};
  for (const [name, url] of Object.entries(lists)) {
    const f = join(cacheDir, `list-${name}.json`);
    try {
      if (existsSync(f) && (cached || clock() - statSync(f).mtimeMs < 10 * 60_000)) { out[name] = readJson(f, null); continue; }
      try { out[name] = await fetchList(url, f, join(cacheDir, 'list-etags.json')); } catch (e) { out[name] = { error: /** @type {Error} */ (e).message, rows: readJson(f, []) }; }
    } catch (e) {
      // A saved copy that cannot be read: report it, read nothing from this list, go on.
      out[name] = { error: `saved copy cannot be read (${/** @type {Error} */ (e).message.includes('not valid JSON') ? 'is not valid JSON' : 'error'})`, rows: [] };
    }
  }
  const rows = (/** @type {string} */ n) => (Array.isArray(out[n]) ? out[n] : out[n]?.rows ?? []);
  /** @type {Lead[]} */
  const leads = [];
  for (const n of ['simplify', 'vansh']) for (const x of rows(n)) leads.push({ source: n, company: x.company_name, title: x.title, url: x.url, locations: x.locations ?? [], posted: day(x.date_posted * 1000), active: x.active !== false && x.is_visible !== false, category: x.category, terms: x.terms ?? [x.season], degrees: x.degrees });
  for (const x of rows('roleinbox')) leads.push({ source: 'roleinbox', company: x.company, title: x.title, url: x.url, locations: String(x.location ?? '').split(/;|\s\|\s/), posted: x.posted, active: true });
  return { leads, errors: Object.fromEntries(Object.entries(out).filter(([, v]) => v?.error).map(([k, v]) => [k, v.error])) };
}

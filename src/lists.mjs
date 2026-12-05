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
export const LIST_FORMATS = Object.freeze(['simplify', 'vansh', 'roleinbox', 'notify', 'spacejobs']);

const MONTH_DAY = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
/**
 * "Nov 30" as the latest such day not after now.
 * @param {string} s @param {number} now epoch ms
 */
export const monthDay = (s, now) => {
  const m = /^([a-z]{3})[a-z]*\.? (\d{1,2})$/i.exec(String(s).trim());
  if (!m) return null;
  const month = /** @type {Record<string, number>} */ (MONTH_DAY)[m[1].toLowerCase()];
  if (month === undefined) return null;
  const t = new Date(now); const date = Number(m[2]);
  // The latest such day not after tomorrow (a list in another time zone may be a day ahead),
  // looking at next year too, so "Jan 1" read late on Dec 31 is the coming day.
  const latest = t.getTime() + 864e5;
  const d = [t.getFullYear() + 1, t.getFullYear(), t.getFullYear() - 1].map((y) => new Date(y, month, date)).find((c) => c.getTime() <= latest);
  return d && d.getMonth() === month && d.getDate() === date ? day(d) : null; // "Nov 31" is no day
};

/**
 * Rows of a Markdown table list: | **Company** | Role | Location | ... with "↳" for the company above.
 * @param {string} text
 * @param {(cells: string[]) => string|null} posted which cell holds the date, and how to read it
 * @returns {{company: string, title: string, location: string, url: string, posted: string|null}[]}
 */
export function tableRows(text, posted) {
  /** @type {{company: string, title: string, location: string, url: string, posted: string|null}[]} */
  const out = []; let company = '';
  const LINK = /\]\((https?:\/\/[^)\s]+)\)(?![^[]*\])/g; // a link not wrapped in another link
  for (const line of String(text).split('\n')) {
    if (!line.startsWith('| ') || /^\|\s*(Company|-{3})/.test(line)) continue;
    // "\|" is a pipe inside a cell, not a column break.
    const cells = line.split(/(?<!\\)\|/).slice(1, -1).map((c) => c.trim().replace(/\\\|/g, '|'));
    // The Apply column (the fourth) holds the posting; a row without a link there is closed or locked.
    const url = cells[3]?.match(LINK)?.[0].slice(2, -1);
    if (!url || cells.length < 4) continue;
    company = cells[0] === '↳' ? company : cells[0].replace(/\*\*|\[|\]\([^)]*\)/g, '').trim();
    out.push({ company, title: cells[1], location: cells[2], url, posted: posted(cells) });
  }
  return out;
}

/**
 * Lists that are not already a JSON array of listings, turned into rows when downloaded
 * (and saved as those rows).
 * @type {Record<string, (text: string, now: number) => any[]>}
 */
export const PARSE = {
  notify: (text, now) => { const rows = tableRows(text, (c) => monthDay(c[4], now)); if (!rows.length) throw new Error('no table rows with a link found'); return rows; },
  spacejobs: (text) => { const d = JSON.parse(text); if (!Array.isArray(d?.internships)) throw new Error('no "internships" list in the answer'); return d.internships.filter((/** @type {any} */ r) => r.in_us !== false).map((/** @type {any} */ r) => ({ company: r.company, title: r.title, location: r.location, url: r.url, posted: r.posted, term: r.term })); },
};

/**
 * @typedef {object} Lead A posting a list names.
 * @property {string} source @property {string} company @property {string} title @property {string} url
 * @property {string[]} locations @property {string} posted @property {boolean} active
 * @property {string} [category] @property {string[]} [terms] @property {string[]} [degrees]
 */

/** @param {string} url @param {string} file @param {string} metaFile @param {(text: string) => any} parse */
async function fetchList(url, file, metaFile, parse) {
  // A saved copy or etag file that cannot be read is ignored, so the next full answer replaces it.
  const readable = (/** @type {string} */ f) => { try { readJson(f, null); return true; } catch { return false; } };
  const meta = readable(metaFile) ? readJson(metaFile, {}) : {}; const saved = existsSync(file) && readable(file);
  const res = await fetch(url, { headers: saved && meta[url] ? { 'If-None-Match': meta[url] } : {}, signal: AbortSignal.timeout(120_000) });
  if (res.status === 304 && saved) return readJson(file, null);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const text = await res.text();
  const data = parse(text); // before saving, so a bad answer never replaces a good copy
  if (!Array.isArray(data) && !Array.isArray(data?.rows)) throw new Error('the answer is not a list of postings');
  if (parse !== JSON.parse && !data.length && saved && readJson(file, [])?.length) throw new Error('the answer has no postings, so the saved copy is kept');
  writeText(file, parse === JSON.parse ? text : JSON.stringify(data));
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
      try { out[name] = await fetchList(url, f, join(cacheDir, 'list-etags.json'), PARSE[name] ? (text) => PARSE[name](text, clock()) : JSON.parse); } catch (e) { out[name] = { error: /** @type {Error} */ (e).message, rows: readJson(f, []) }; }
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
  for (const n of Object.keys(PARSE)) for (const x of rows(n)) leads.push({ source: n, company: x.company, title: x.title, url: x.url, locations: String(x.location ?? '').split(/;|\s\|\s/), posted: x.posted, active: true, terms: x.term ? [x.term] : undefined });
  return { leads, errors: Object.fromEntries(Object.entries(out).filter(([, v]) => v?.error).map(([k, v]) => [k, v.error])) };
}

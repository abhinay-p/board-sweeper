/**
 * The applications a person already tracks, so the sweeper never offers one twice.
 *
 * Two inputs are read:
 *   - a side file {rows: {<id>: Row}} (Career Ops' data/notion-import.json is one), the default;
 *   - with --export, a saved Notion query result whose one row holds the table as JSON in "j",
 *     or a plain array of Notion-style rows ({Company, Role, Status, Added, Posting, ...}).
 */

import { readFileSync } from 'node:fs';
import { postingKey } from './links.mjs';
import { existsSync } from 'node:fs';
import { ConfigError } from './errors.mjs';
import { readJson } from './store.mjs';
import { localDay } from './text.mjs';

/**
 * @typedef {object} Row
 * @property {string} company @property {string} role @property {string} status
 * @property {string} added @property {string|null} [applied] @property {string|null} [posting]
 * @property {string|null} [term] @property {string|null} [notes] @property {string[]} [area]
 * @property {string} [notionUrl] @property {string|null} [source] @property {string|null} [lastUpdate]
 * @property {string|null} [posted] @property {string|null} [location]
 *
 * @typedef {{rows: Row[], keys: Map<string, Row>, byCompany: Map<string, Row[]>}} Tracker
 */

const STATUSES = new Set(['To Apply', 'Applied', 'Heard Back', 'Online Assessment', 'Recruiter Screen', 'Technical Interview', 'Final Round', 'Offer', 'Rejected', 'Withdrawn']);
const day = (/** @type {unknown} */ v) => (v ? String(v).slice(0, 10) : null);

/**
 * One Notion-style row as a tracker Row. Adapted from Career Ops' notion-rows.mjs
 * (MIT, Copyright (c) 2026 Santiago Fernández de Valderrama).
 * @param {any} r
 */
function normalizeRow(r) {
  let area = r.Area;
  if (typeof area === 'string') { try { area = JSON.parse(area); } catch { area = [area]; } }
  const text = (/** @type {unknown} */ v) => (v === null || v === undefined || v === '' ? null : String(v));
  return {
    notionUrl: r.url, company: text(r.Company) ?? '', role: text(r.Role) ?? '', status: text(r.Status) ?? '',
    source: text(r.Source), added: text(r.Added ?? r.createdTime) ?? '', applied: day(r.Applied), lastUpdate: day(r.LastUpdate),
    posted: day(r.Posted), posting: text(r.Posting), area: Array.isArray(area) ? area : [], term: text(r.Term),
    location: text(r.Location), notes: text(r.Notes),
  };
}

/**
 * Rows out of a parsed export: a plain array, or a saved query result whose rows hold the table in "j".
 * Rows missing a status, role, company or added date are skipped.
 * @param {unknown} json
 * @returns {Row[]}
 */
export function readExport(json) {
  /** @type {any[]} */
  const raw = [];
  if (Array.isArray(json)) raw.push(...json);
  else for (const r of /** @type {any} */ (json)?.results ?? []) {
    if (typeof r.j !== 'string') throw new Error('not a tracker export: expected one result row with the rows as a JSON string in "j". Pass the file the export query saved, unmodified.');
    raw.push(...JSON.parse(r.j));
  }
  const byUrl = new Map(raw.map((r) => [r.url, normalizeRow(r)]));
  return [...byUrl.values()].filter((r) => r.notionUrl && STATUSES.has(r.status) && r.role && r.company && r.added);
}

/**
 * @param {{trackerFile?: string|null, exportFile?: string|null, asOf?: string|null}} where
 * @param {(name: string|null|undefined) => string} companyKey
 * @returns {Tracker}
 */
export function loadTracker({ trackerFile, exportFile, asOf }, companyKey) {
  /** @type {Row[]} */
  let rows;
  if (exportFile) {
    if (!existsSync(exportFile)) throw new ConfigError(`The export file ${exportFile} does not exist. Fix --export, or leave it out to use the tracker file.`);
    let json; try { json = JSON.parse(readFileSync(exportFile, 'utf8')); } catch (e) { throw new ConfigError(`${exportFile} is not valid JSON (${/** @type {Error} */ (e).message}). Pass the file the export query saved, unmodified.`, { cause: e }); }
    try { rows = readExport(json); } catch (e) { throw new ConfigError(`${exportFile}: ${/** @type {Error} */ (e).message}`, { cause: e }); }
  }
  else if (trackerFile) {
    if (!existsSync(trackerFile)) throw new ConfigError(`The tracker file ${trackerFile} does not exist. Fix --tracker or SWEEPER_TRACKER, or leave both unset to run with no tracker.`);
    const t = readJson(trackerFile, null);
    if (!t || typeof t.rows !== 'object' || t.rows === null) throw new ConfigError(`${trackerFile} has no "rows" object. A tracker file looks like {"rows": {"<id>": {"company", "role", "status", "added", ...}}}; for a saved query export use --export instead.`);
    rows = Object.values(t.rows);
  } else rows = [];
  if (asOf) rows = rows.filter((r) => localDay(r.added) < asOf);
  /** @type {Map<string, Row>} */
  const keys = new Map(); /** @type {Map<string, Row[]>} */ const byCompany = new Map();
  for (const r of rows) {
    const k = r.posting && postingKey(r.posting);
    if (k) keys.set(k, r);
    const c = companyKey(r.company);
    if (!byCompany.has(c)) byCompany.set(c, []);
    byCompany.get(c).push(r);
  }
  return { rows, keys, byCompany };
}

/**
 * What the tracker says about a company: its usual areas, and whether it makes hardware.
 * @param {Tracker} tracker
 * @param {string} company
 * @param {boolean|null} boardStats whether its board's internships look like hardware, null when unknown
 * @param {{companyKey: (n: string) => string, engineeringAreas: string[]}} rules
 * @returns {import('./types.mjs').Prior}
 */
export function priorFor(tracker, company, boardStats, { companyKey, engineeringAreas: ENG }) {
  // The area tags of each of its tracked roles that has any.
  const rows = (tracker.byCompany.get(companyKey(company)) ?? []).map((r) => r.area ?? []).filter((area) => area.length);
  if (!rows.length) return { areas: [], hardware: boardStats ?? null };
  const n = (/** @type {string} */ a) => rows.filter((area) => area.includes(a)).length / rows.length;
  const eng = rows.filter((area) => area.some((a) => ENG.includes(a))).length / rows.length;
  return { areas: ENG.filter((a) => n(a) >= 0.5), hardware: eng >= 0.34 ? true : rows.some((area) => area.includes('Marketing')) ? false : boardStats ?? false };
}

/** A requisition number in a title: five or more digits, or letters then digits. Never a year. */
const REQ = /\b(?:(?:R|JR|REQ)[-_ ]?\d{4,}|\d{5,})(?:-\d+)?\b/gi;

/**
 * One title written two ways: equal, or one contains the other and both have three or more words.
 * @param {string} a @param {string} b
 */
export const sameTitle = (a, b) => a === b || (a.split(' ').length >= 3 && b.split(' ').length >= 3 && (a.includes(b) || b.includes(a)));

/**
 * The tracker row a posting already has (dup), or a near match worth a look (similar).
 * @param {Tracker} tracker
 * @param {{key: string, company: string, title: string, kind?: string, req?: string, id?: string, term?: string|null, posted?: string|null}} p
 * @param {{companyKey: (n: string) => string, titleKey: (t: string) => string}} keys
 * @returns {{dup?: Row, similar?: Row|null}}
 */
export function inTracker(tracker, p, { companyKey, titleKey }) {
  const byKey = tracker.keys.get(p.key);
  if (byKey) return { dup: byKey };
  const rows = tracker.byCompany.get(companyKey(p.company)) ?? [];
  const ids = [p.req, /^(workday|oracle|icims|eightfold)$/.test(p.kind ?? '') ? p.id : null].filter((x) => x && /\d{4,}/.test(x)).map((x) => String(x).toLowerCase());
  const key = titleKey(p.title);
  /** @type {Row|null} */
  let similar = null;
  for (const r of rows) {
    const text = `${r.role} ${r.notes ?? ''} ${r.posting ?? ''}`.toLowerCase();
    if (ids.some((id) => new RegExp(`(?<![a-z0-9])${id.replace(/[^a-z0-9-]/g, '')}(?![0-9])`).test(text))) return { dup: r };
    if (!sameTitle(titleKey(r.role), key) || (r.term && p.term && r.term !== p.term)) continue;
    const own = r.posting && postingKey(r.posting);
    const rowIds = String(r.role).match(REQ) ?? [];
    // Same title with a different link or number is another posting. A row with
    // neither came from an email, so it stands for this one unless it is older.
    if (own || rowIds.length) { similar ??= r; continue; }
    const when = r.applied ?? localDay(r.added);
    if (!p.posted || p.posted <= when) return { dup: r };
    similar ??= r;
  }
  return { similar };
}

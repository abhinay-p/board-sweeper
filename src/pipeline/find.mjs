/**
 * One run: read lists and boards, judge every posting, and return what a person
 * can apply to, in order and within the profile's caps. It writes only the
 * sweeper's own files (boards.json, seen.json, caches), never a tracker.
 */

import { existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { CAREER_OPS_KINDS } from '../boards/index.mjs';
import { boardOf, mergeInventory, postingKey } from '../links.mjs';
import { PARSE, SHORT_LINK, readLists } from '../lists.mjs';
import { loadSeen, readJson, saveSeen, writeJson } from '../store.mjs';
import { loadTracker } from '../tracker.mjs';
import { silentLog } from '../log.mjs';
import { CHEAP, chooseBoards } from './choose.mjs';
import { HEARTBEAT_MS, readBoards } from './harvest.mjs';
import { judgeOpened, screenListed } from './judge.mjs';

/** Engineering words in internship titles, to guess whether an unknown company makes hardware from its board. */
const HARDWARE_TITLE = /\b(hardware|mechanical|electrical|electronics|manufactur|embedded|firmware|robot|avionics|propulsion|test engineer|aerospace|fpga|asic|semiconductor|process engineer|photonic|optical|silicon|chip|packaging|thermal|design verification|analog|rf\b|power electronics|battery|vehicle|spacecraft|satellite)/i;

/**
 * @typedef {object} FindOptions
 * @property {import('../config.mjs').Paths} paths
 * @property {import('../types.mjs').Profile} profile
 * @property {{kind: string, board: string, company?: string}[]} seeds
 * @property {import('../rules/index.mjs').Rules} rules
 * @property {import('../boards/index.mjs').Boards} boards
 * @property {import('../http.mjs').Http} http
 * @property {string} since first posting day to keep, YYYY-MM-DD
 * @property {string|null} [until] last posting day to keep
 * @property {string|null} [asOf] ignore tracker rows added on or after this day
 * @property {string|null} [exportFile] a saved tracker export to use instead of paths.trackerFile
 * @property {boolean} [cached] reuse the last harvest and saved lists, and cache opened postings
 * @property {string[]|null} [only] board kinds to read
 * @property {boolean} [allBoards] read every board of weight 2 or more, not this run's rotation
 * @property {boolean} [allSamples] keep every rejected posting as a sample, not 400 per reason
 * @property {import('../types.mjs').Logger} [log]
 * @property {() => number} clock epoch ms now; passed in so a run can be replayed at a fixed moment
 */

/**
 * @param {FindOptions} o
 * @returns {Promise<import('../types.mjs').RunResult>}
 */
export async function find({ paths, profile, seeds, rules, boards, http, since, until = null, asOf = null, exportFile = null, cached = false, only = null, allBoards = false, allSamples = false, log = silentLog, clock }) {
  const dir = paths.dataDir; const cache = join(dir, 'cache');
  mkdirSync(cache, { recursive: true });
  const seenFile = join(dir, 'seen.json'); const seen = loadSeen(seenFile, rules.version, rules.legacyVersions, log); const nowMs = clock();
  const tracker = loadTracker({ trackerFile: paths.trackerFile, exportFile, asOf }, rules.companyKey);
  if (!exportFile && !paths.trackerFile) log.warn('tracker.none', { hint: 'no --tracker or SWEEPER_TRACKER, so nothing is recognised as already tracked' });
  const declined = readJson(join(dir, 'declined.json'), {});
  const { leads, errors: listErrors } = await readLists(cache, cached, profile.lists, clock);

  // Every link that was ever a real posting names a board worth reading.
  const trackerCos = new Set(tracker.rows.map((r) => rules.companyKey(r.company)));
  /** @type {{link: string, company?: string, weight: number}[]} */
  const links = [];
  // A table list has no category, so the profile's own classify says whether a link is to a board worth reading every run.
  const boardLead = (/** @type {import('../lists.mjs').Lead} */ l) => {
    if (!PARSE[l.source] || !profile.boardLanes?.length) return false;
    try { const { lane } = rules.classify({ title: l.title ?? '', company: l.company ?? '', locations: l.locations ?? [], term: `Summer ${rules.year}` }); return lane !== null && profile.boardLanes.includes(lane); } catch (e) { log.warn('board-lead.failed', { url: l.url, error: String(e?.message ?? e) }); return false; }
  };
  for (const l of leads) if (l.posted >= profile.linksSince && l.url && !l.url.includes(SHORT_LINK)) links.push({ link: l.url, company: l.source === 'roleinbox' ? undefined : l.company, weight: l.category === 'Hardware' || boardLead(l) ? 2 : trackerCos.has(rules.companyKey(l.company)) ? 2 : 1 });
  for (const r of tracker.rows) if (r.posting) links.push({ link: r.posting, company: r.company, weight: 2.5 });
  const invFile = join(dir, 'boards.json');
  const inv = mergeInventory(readJson(invFile, {}), links, seeds);
  const unread = paths.careerOpsDir ? 0 : Object.values(inv).filter((e) => CAREER_OPS_KINDS.includes(e.kind)).length;
  if (unread && !cached) log.warn('boards.skipped', { boards: unread, hint: 'iCIMS, UltiPro, Rippling and six more kinds need Career Ops providers: set CAREER_OPS_DIR to a Career Ops checkout to read them' });

  /** @type {import('./harvest.mjs').Harvest} */
  let harvest;
  const harvestFile = join(cache, 'harvest.json');
  if (cached && existsSync(harvestFile)) harvest = readJson(harvestFile, null);
  else {
    const picked = allBoards ? Object.values(inv).filter((e) => boards.boards[e.kind] && (CHEAP.has(e.kind) || e.weight >= 2)) : chooseBoards(inv, only, boards.boards, clock());
    log.info('boards.start', { known: Object.keys(inv).length, reading: picked.length });
    harvest = await readBoards(picked, { since, readers: boards.boards, http, log, clock });
    writeJson(harvestFile, harvest); writeJson(invFile, inv);
  }

  // One entry per posting. A board's own data beats a list's.
  /** @type {Map<string, import('./judge.mjs').Posting>} */
  const all = new Map();
  for (const j of harvest.jobs) all.set(j.key, { ...j, sources: [j.kind] });
  const seenTitles = new Set(harvest.jobs.map((j) => `${rules.companyKey(j.company)}|${rules.titleKey(j.title)}`));
  for (const l of leads) {
    if (!l.active || !l.url || l.posted < since) continue;
    if (l.url.includes(SHORT_LINK) && seenTitles.has(`${rules.companyKey(l.company)}|${rules.titleKey(l.title)}`)) continue;
    const key = postingKey(l.url);
    if (key === null) continue; // not a link at all
    const hit = all.get(key);
    if (hit) { if (!hit.sources.includes(l.source)) hit.sources.push(l.source); if (l.source !== 'roleinbox' && hit.kind === 'greenhouse') hit.listCompany ??= l.company; continue; }
    const b = boardOf(l.url);
    all.set(key, { key, company: l.company, title: l.title, url: l.url, locations: l.locations, listPosted: l.posted, posted: null, sources: [l.source], kind: b?.kind, board: b?.board, id: b?.id, listTerms: l.terms });
  }

  // Share of a board's internships that are engineering, for companies the tracker does not know.
  /** @type {Map<string, string[]>} */
  const byCo = new Map();
  for (const j of harvest.jobs) { const k = rules.companyKey(j.company); const titles = byCo.get(k); if (titles) titles.push(j.title); else byCo.set(k, [j.title]); }
  const boardHardware = (/** @type {string} */ company) => {
    const t = byCo.get(rules.companyKey(company)) ?? [];
    if (t.length < 3) return null;
    const hw = t.filter((x) => HARDWARE_TITLE.test(x)).length / t.length;
    return hw >= 0.25 ? true : hw === 0 ? false : null;
  };

  /** @type {Record<string, number>} */
  const rejected = {};
  /** @type {Record<string, unknown[][]>} */
  const samples = {};
  const reject = (/** @type {string} */ why, /** @type {any} */ p) => { const k = why.replace(/: .*/, ''); rejected[k] = (rejected[k] ?? 0) + 1; (samples[k] ??= []).length < (allSamples ? 1e6 : 400) && samples[k].push([p.company, p.title, p.posted ?? p.listPosted ?? null, p.url, why, p.quote]); };
  const ctx = { rules, tracker, declined, seen, since, until, nowMs, boardHardware, reject };
  /** A posting whose profile hooks throw is reported and left out; the rest of the run goes on. */
  const broken = (/** @type {any} */ p, /** @type {any} */ e) => { log.warn('posting.failed', { key: p.key, url: p.url, error: String(e?.stack ?? e).split('\n').slice(0, 2).join(' | ') }); reject('could not be judged, a bug (see the log)', p); };
  const stage1 = [...all.values()].filter((p) => { try { return screenListed(p, ctx); } catch (e) { broken(p, e); return false; } });
  log.info('postings', { seen: all.size, to_open: stage1.length });

  // Short links say nothing about the posting, so follow them first.
  for (const p of stage1.filter((x) => x.url.includes(SHORT_LINK))) {
    p.url = seen.links[p.url] ?? (seen.links[p.url] = await boards.resolveLink(p.url)); p.key = postingKey(p.url) ?? p.key; const b = boardOf(p.url); Object.assign(p, { kind: b?.kind, board: b?.board, id: b?.id });
    if (tracker.keys.has(p.key) || (all.has(p.key) && all.get(p.key) !== p)) p.skip = true;
  }

  const detailFile = join(cache, 'details.json'); const details = cached ? readJson(detailFile, {}) : {};
  /** @type {import('../types.mjs').Kept[]} */
  const out = []; const counts = { opened: 0, reused: 0 };
  const todo = stage1.filter((p) => !p.skip);
  const stop = log.every(HEARTBEAT_MS, () => log.info('postings.progress', { opened: counts.opened, reused: counts.reused, of: todo.length, http: http.snapshot() }));
  const judge = {
    ...ctx, harvestHasJobs: harvest.jobs.length > 0, details, out, counts,
    open: (/** @type {import('./judge.mjs').Posting} */ p) => { const detail = p.kind ? boards.boards[p.kind]?.detail : undefined; return detail && p.board ? detail(/** @type {any} */ (p)) : boards.pageDetail(p.url); },
    pageDetail: boards.pageDetail,
    onOpened: (/** @type {number} */ n) => { if (n % 100 === 0) log.info('postings.opened', { opened: n, of: todo.length }); },
  };
  try {
    // One posting that breaks the judging code is reported and left out; the rest of the run goes on.
    await Promise.all(todo.map((p) => judgeOpened(p, judge).catch((e) => broken(p, e))));
  } finally { stop(); }
  if (cached && counts.opened) writeJson(detailFile, details);
  if (!cached) saveSeen(seenFile, seen, clock());
  log.info('postings.done', { reused: counts.reused, opened: counts.opened });

  // Use the tracker's spelling of a company, and drop the same posting seen twice.
  /** @type {Map<string, string>} */
  const spelling = new Map(); for (const r of tracker.rows) { const k = rules.companyKey(r.company); if (!spelling.has(k)) spelling.set(k, r.company); }
  /** @type {Map<string, import('../types.mjs').Kept>} */
  const uniq = new Map();
  for (const c of out) {
    const k = rules.companyKey(c.company);
    c.company = spelling.get(k) ?? c.listCompany ?? c.company; delete c.listCompany;
    c.role = c.req && !c.title.includes(c.req) ? `${c.title} (${c.req})` : c.title;
    const same = `${k}|${rules.titleKey(c.title)}|${c.term}|${c.location}|${c.req}`;
    const o = uniq.get(same); if (o) o.sources = [...new Set([...o.sources, ...c.sources])]; else uniq.set(same, c);
  }
  const found = [...uniq.values()].sort(rules.byPriority);

  /** @type {Record<string, number>} */
  const used = {}; const now = []; const later = [];
  for (const c of found) {
    let free = false;
    try { free = rules.uncapped(c); } catch (e) { log.warn('uncapped.failed', { key: c.key, error: String(e?.message ?? e), counted: true }); }
    if (!free) { used[c.lane] = (used[c.lane] ?? 0) + 1; if (used[c.lane] > (rules.caps[c.lane] ?? 10)) { later.push(c); continue; } }
    now.push(c);
  }
  return { ranAt: new Date(clock()).toISOString(), since, until: until ?? null, boards: { known: Object.keys(inv).length, ...Object.fromEntries(Object.entries(harvest.stats)) }, listErrors, postings: all.size, rejected, found, ready: now.filter((c) => !c.hard), check: now.filter((c) => c.hard), later: later.length, samples };
}

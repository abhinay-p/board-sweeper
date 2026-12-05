/**
 * Judging postings, in two stages:
 *   screenListed: what the listing alone says (title, date, place, lane, tracker), before opening;
 *   judgeOpened:  what the opened posting says (dates, place, requirements), reusing earlier verdicts.
 * The checks run in a fixed order and the first that fails gives the reason, so
 * the counts the report prints under "Left out" mean the same thing every run.
 */

import { HttpError } from '../http.mjs';
import { CAREER_OPS_KINDS } from '../boards/index.mjs';
import { inTracker, priorFor } from '../tracker.mjs';
import { about, day, tidyLocation } from '../text.mjs';

/** A board posting that is still listed is still live, so its verdict is reused for this many days. */
export const SEEN_DAYS = 7;

/**
 * @typedef {object} Posting One posting, merged from boards and lists.
 * @property {string} key @property {string} company @property {string} title @property {string} url
 * @property {string[]} [locations] @property {string|null} [posted] @property {string} [listPosted] @property {string|null} [olderThan]
 * @property {string[]} sources @property {string} [kind] @property {string} [board] @property {string} [id] @property {string} [req]
 * @property {string[]} [listTerms] @property {string} [desc] @property {boolean} [approx] @property {boolean} [multi] @property {string} [path]
 * @property {string} [listCompany] @property {string|null} [term] @property {import('../types.mjs').Prior} [prior]
 * @property {import('../tracker.mjs').Row|null} [similar] @property {boolean} [skip] @property {string} [quote]
 *
 * @typedef {object} JudgeContext
 * @property {import('../rules/index.mjs').Rules} rules
 * @property {import('../tracker.mjs').Tracker} tracker
 * @property {Record<string, unknown>} declined
 * @property {import('../store.mjs').Seen} seen
 * @property {string} since
 * @property {string|null|undefined} until
 * @property {number} nowMs
 * @property {(company: string) => boolean|null} boardHardware
 * @property {(why: string, p: any) => void} reject counts a reason and keeps a sample
 */

/**
 * Stage one. Returns true when the posting is worth opening; otherwise it has been rejected.
 * @param {Posting} p updated in place: term, prior, similar
 * @param {JudgeContext} ctx
 */
export function screenListed(p, { rules, tracker, declined, seen, since, until, boardHardware, reject }) {
  if (!rules.isIntern(p.title)) { reject('not an internship title', p); return false; }
  const excluded = rules.exclude(p.company); if (excluded) { reject(excluded, p); return false; }
  // A dateless posting is as old as the first run that saw it.
  const first = seen.postings[p.key]?.firstSeen;
  const when = p.posted ?? p.listPosted ?? p.olderThan ?? (first ? day(first) : null);
  if (when && (when < since || (until && when > until))) { reject('outside the date window', p); return false; }
  const tr = rules.titleReject(p.title); if (tr) { reject(`title: ${tr}`, p); return false; }
  const term = rules.termOf(p.title); if (term.stale) { reject('another term', p); return false; }
  p.term = term.term;
  if (rules.country(p.locations ?? []) === 'abroad') { reject('not in the US', p); return false; }
  if (declined[p.key]) { reject('declined before', p); return false; }
  p.prior = priorFor(tracker, p.company, boardHardware(p.company), rules);
  // A role with no term yet is classified as a Spring one, the most permissive, until its description says otherwise.
  const role = { title: p.title, company: p.company, locations: p.locations ?? [], term: p.term ?? `Spring ${rules.year}` };
  const lane = rules.classify(role, p.prior);
  if (!lane.lane) { reject(`out of scope: ${lane.why}`, p); return false; }
  const screened = rules.screen({ ...role, term: p.term }, lane); if (screened) { reject(screened, p); return false; }
  const known = inTracker(tracker, p, rules);
  if (known.dup) { reject('already in the tracker', p); return false; }
  p.similar = known.similar;
  return true;
}

/** @param {import('../tracker.mjs').Row} r */
const similarCheck = (r) => `same title as a tracked role (${r.status}${r.applied ? ` ${r.applied}` : ''})`;

/**
 * Stage two: open the posting (or reuse an earlier verdict) and judge it. Keeps it by pushing to `out`.
 * @param {Posting} p
 * @param {JudgeContext & {
 *   harvestHasJobs: boolean,
 *   details: Record<string, import('../types.mjs').Detail>,
 *   open: (p: Posting) => Promise<import('../types.mjs').Detail>,
 *   pageDetail: (url: string) => Promise<import('../types.mjs').Detail>,
 *   out: import('../types.mjs').Kept[],
 *   counts: {opened: number, reused: number},
 *   onOpened: (n: number) => void,
 * }} ctx
 */
export async function judgeOpened(p, ctx) {
  const { rules, tracker, seen, since, until, nowMs, reject, details, out, counts } = ctx;
  const mem = seen.postings[p.key];
  const onBoard = Boolean(p.kind && ctx.harvestHasJobs && p.sources.includes(p.kind));
  const fresh = mem && mem.title === p.title && nowMs - mem.checked < (onBoard ? SEEN_DAYS : 1) * 864e5;
  if (mem) mem.lastSeen = nowMs;
  if (fresh && mem.dup) { counts.reused += 1; reject('already in the tracker', { ...p, posted: mem.posted ?? p.posted }); return; }
  if (fresh && mem.rejected) { counts.reused += 1; reject(mem.rejected, { ...p, posted: mem.posted ?? p.posted, quote: mem.quote }); return; }
  if (fresh && mem.kept) {
    counts.reused += 1;
    const k = { .../** @type {import('../types.mjs').Kept} */ (mem.kept), sources: p.sources, listCompany: p.listCompany };
    const known = inTracker(tracker, { ...p, ...k, title: k.title, posted: k.posted, term: k.term }, rules);
    if (known.dup) { reject('already in the tracker', { ...p, posted: k.posted }); return; }
    k.checks = k.checks.filter((x) => !x.startsWith('same title'));
    if (known.similar) k.checks.push(similarCheck(known.similar));
    out.push(k); return;
  }
  // Remember how this posting is judged below.
  const note = (/** @type {object} */ result) => { seen.postings[p.key] = { title: p.title, firstSeen: mem?.firstSeen ?? nowMs, lastSeen: nowMs, checked: nowMs, ...result }; };
  const rejectOnce = (/** @type {string} */ why, /** @type {any} */ x) => { note({ rejected: why, posted: x.posted ?? null, quote: x.quote ?? null }); reject(why, x); };
  let d = details[p.key];
  if (!d) {
    try { d = p.desc && p.posted && p.kind && p.kind !== 'lever-page' ? { desc: p.desc } : await ctx.open(p); } catch (e) {
      if (!(e instanceof HttpError)) d = { error: e.name === 'TimeoutError' ? 'timeout' : String(e.message).slice(0, 80) };
      else if ([404, 410].includes(e.status)) d = { closed: true };
      else d = { error: `HTTP ${e.status}` };
      // A board API can miss a posting its page still shows.
      if (d.error && p.kind && !CAREER_OPS_KINDS.includes(p.kind)) { try { d = await ctx.pageDetail(p.url); } catch { /* keep the first error */ } }
    }
    details[p.key] = d; counts.opened += 1; ctx.onOpened(counts.opened);
  }
  if (d.closed) { rejectOnce('closed', p); return; }
  const c = { ...p, title: p.title || d.title || '', locations: d.locations?.length ? [...new Set([...(p.multi || !p.locations?.length ? d.locations : p.locations)])] : p.locations ?? [], desc: d.desc ?? p.desc ?? '', posted: d.posted && (!p.posted || p.approx || p.kind === 'workday' || d.posted < p.posted) ? d.posted : p.posted ?? d.posted ?? null, dateFrom: '' };
  if (rules.country(c.locations) === 'unknown' && d.locations?.length) c.locations = d.locations;
  c.dateFrom = c.posted ? 'posting' : 'list'; c.posted ??= p.listPosted ?? null;
  if (c.posted && (c.posted < since || (until && c.posted > until))) { rejectOnce('outside the date window', c); return; }
  const t = rules.termOf(c.title, c.desc);
  c.term = t.term ?? c.listTerms?.find((x) => new RegExp(`^(Spring|Winter|Summer|Fall) ${rules.year}$`).test(x ?? '')) ?? null;
  const where = rules.country(c.locations);
  if (where === 'abroad') { rejectOnce('not in the US', c); return; }
  const prior = p.prior ?? { areas: [], hardware: null }; // stage one always sets it
  const lane = rules.classify({ title: c.title, company: c.company, locations: c.locations, term: c.term }, prior);
  if (!lane.lane) { rejectOnce(`out of scope: ${lane.why}`, c); return; }
  const e = d.error ? { verdict: 'unclear', why: `could not open it (${d.error})`, quote: '', notes: [] } : rules.eligibility(c.desc);
  if (e.verdict === 'no') { rejectOnce(`not open to you: ${e.why}`, { ...c, quote: e.quote }); return; }
  const known = inTracker(tracker, c, rules);
  if (known.dup) { note({ dup: true, posted: c.posted ?? null }); reject('already in the tracker', c); return; }
  /** @type {string[]} */
  const checks = [];
  if (e.verdict === 'unclear') checks.push(e.why);
  if (where === 'unknown') checks.push('location does not say it is in the US');
  if (c.dateFrom === 'list') checks.push('posted date is from the list');
  if (!c.posted) checks.push('no posted date');
  if (/\b(university|college|school district)\b/i.test(c.company) && !/\b(laborator|applied physics)/i.test(c.company)) checks.push('employer is a university, may be for its own students');
  if (d.guess && e.verdict === 'yes' && e.why.startsWith('no degree')) checks.push('page text could not be read cleanly');
  const review = rules.review({ title: c.title, company: c.company, desc: c.desc, lane: lane.lane }, { lane, prior });
  if (review.reject) { rejectOnce(review.reject, c); return; }
  checks.push(...(review.checks ?? []));
  if (known.similar) checks.push(similarCheck(known.similar));
  /** @type {import('../types.mjs').Kept} */
  const kept = { key: c.key, company: c.company, title: c.title, req: /^(workday|eightfold|oracle)$/.test(c.kind ?? '') ? String(c.req ?? c.id ?? '') : '', term: c.term, posted: c.posted, posting: c.url, location: c.locations.map(tidyLocation).filter(Boolean).slice(0, 4).join('; '), lane: lane.lane, area: lane.areas, verdict: /** @type {'yes'|'unclear'} */ (e.verdict), why: e.why, quote: e.quote, notes: e.notes, about: about(c.desc), sources: c.sources, checks, hard: checks.filter((x) => !x.startsWith('posted date') && !x.startsWith('same title')).length > 0, listCompany: c.listCompany };
  note({ kept: { ...kept, checks: kept.checks.filter((x) => !x.startsWith('same title')) }, posted: kept.posted });
  out.push(kept);
}

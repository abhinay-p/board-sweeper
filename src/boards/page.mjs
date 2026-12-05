/** Any posting page: its JobPosting data when it has some, else its text. Also short-link resolving. */

import { HttpError, UA } from '../http.mjs';
import { iso, placed, plain, uniq } from '../text.mjs';

/**
 * @param {import('../http.mjs').Http} http
 * @param {string} url
 * @param {() => number} [clock] epoch ms now
 * @returns {Promise<import('../types.mjs').Detail>}
 */
export async function pageDetail(http, url, clock = Date.now) {
  const { text, url: final } = await http.getText('page', /icims\.com/.test(url) && !/in_iframe/.test(url) ? `${url}${url.includes('?') ? '&' : '?'}in_iframe=1` : url, { tries: 2 });
  for (const m of text.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    let data; try { data = JSON.parse(m[1].trim()); } catch { continue; }
    const job = [data, ...(Array.isArray(data) ? data : []), ...(data['@graph'] ?? [])].find((x) => x?.['@type'] === 'JobPosting' || x?.['@type']?.includes?.('JobPosting'));
    if (!job) continue;
    const locs = [job.jobLocation].flat().filter(Boolean).map((l) => { const a = l.address ?? {}; const c = typeof a.addressCountry === 'object' ? a.addressCountry?.name : a.addressCountry; return typeof a === 'string' ? a : placed([a.addressLocality, a.addressRegion].filter(Boolean).join(', '), c); });
    if (job.validThrough && new Date(job.validThrough) < new Date(clock())) throw new HttpError(410, url);
    return { title: plain(job.title), company: job.hiringOrganization?.name, posted: iso(job.datePosted), locations: uniq(locs), desc: plain(job.description), url: final };
  }
  const body = plain(text);
  if (/\b(no longer (?:available|accepting|open|active)|position (?:has been|is) (?:filled|closed)|job (?:has expired|is closed|not found|you are looking for)|page not found|posting (?:has )?(?:closed|expired))\b/i.test(body.slice(0, 6000))) throw new HttpError(410, url);
  // Some UltiPro pages carry the posting in a script.
  const up = text.match(/CandidateOpportunityDetail\((\{[\s\S]*?\})\);/);
  if (up) { try { const d = JSON.parse(up[1]); return { title: d.Title, posted: iso(d.PostedDate), locations: uniq((d.Locations ?? []).map((/** @type {any} */ l) => placed([l.Address?.City, l.Address?.State?.Code].filter(Boolean).join(', '), l.Address?.Country?.Code))), desc: plain(d.Description), url: final }; } catch { /* fall through to the page text */ } }
  return { desc: body, url: final, guess: true };
}

/**
 * Follow a short link to the posting it stands for, without loading the page.
 * Any failure gives back the link unchanged.
 * @param {import('../http.mjs').Http} http
 * @param {string} url
 * @returns {Promise<string>}
 */
export async function resolveLink(http, url) {
  try {
    const res = await http.slot('list', () => fetch(url, { method: 'HEAD', redirect: 'manual', headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(15_000) }));
    const to = res.headers.get('location');
    return to && /^https?:\/\//i.test(to) ? to : url;
  } catch { return url; }
}

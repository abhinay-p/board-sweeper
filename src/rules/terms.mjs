/**
 * Which term (Spring, Summer, Fall, Winter of the target year) a posting is for.
 */

const SEASON = '(?:winter|spring|summer|fall|autumn)';
const SEASONS = `${SEASON}(?:\\s*(?:\\/|,|&|and|or|-|–|to)\\s*${SEASON})*`;
const TERM_A = new RegExp(`\\b(${SEASONS})\\s*(?:semester|term|season|quarter|session|internships?|interns?|co-?ops?|program|cohort)?\\s*(?:of\\s*|[-–(:]\\s*)?['’]?((?:20)?2[4-9])\\b`, 'gi');
const TERM_B = new RegExp(`\\b(20(?:2[4-9]))\\s*(?:[-–:/]\\s*)?(?:[a-z&]+\\s){0,2}?(${SEASONS})\\b`, 'gi');
/** @type {Record<string, number>} */
export const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
const MONTH = '(jan|feb|mar|apr|may|jun|jul|aug|sept?|oct|nov|dec)[a-z]*\\.?';
const SPAN = new RegExp(`\\b${MONTH}(?:\\s+\\d{1,2}(?:st|nd|rd|th)?)?,?(?:\\s+(20\\d\\d))?\\s*(?:-|–|—|to|through|thru|until|and)\\s*${MONTH}`, 'gi');

/**
 * Every term a text names.
 * @param {string} text
 * @returns {{season: string, year: number}[]}
 */
function termsIn(text) {
  /** @type {{season: string, year: number}[]} */
  const out = [];
  const add = (/** @type {string} */ seasons, /** @type {string} */ year) => { for (const s of seasons.toLowerCase().match(new RegExp(SEASON, 'g')) ?? []) out.push({ season: s === 'autumn' ? 'fall' : s, year: Number(String(year).slice(-2)) + 2000 }); };
  for (const m of text.matchAll(TERM_A)) add(m[1], m[2]);
  for (const m of text.matchAll(TERM_B)) add(m[2], m[1]);
  return out;
}

/**
 * The term a posting is for. The title decides; the description only fills in
 * what the title leaves out. Spring or winter/spring is "Spring <year>".
 *
 * @param {string} title
 * @param {string|undefined} desc
 * @param {number} target the internship year being searched for
 * @returns {{term: string|null, stale: boolean}} stale: the title names only terms that are over or too late
 */
export function termOf(title, desc, target) {
  for (const [text, isTitle] of /** @type {[string|undefined, boolean][]} */ ([[title, true], [desc, false]])) {
    if (!text) continue;
    let found = termsIn(text);
    if (!isTitle) {
      // Descriptions mention other years in passing, so only target-year terms count.
      found = found.filter((t) => t.year === target);
      for (const m of text.matchAll(SPAN)) {
        if (m[2] && m[2] !== String(target)) continue;
        const [a, b] = [MONTHS[m[1].slice(0, 3).toLowerCase()], MONTHS[m[3].slice(0, 3).toLowerCase()]];
        if (a === 1 && b >= 3 && b <= 8) found.push({ season: 'spring', year: target });
        else if ((a === 5 || a === 6) && b >= 7 && b <= 9) found.push({ season: 'summer', year: target });
      }
    } else if (!found.length) {
      const bare = text.toLowerCase().match(new RegExp(`\\b${SEASON}\\b`, 'g'));
      if (bare) found = bare.map((s) => ({ season: s === 'autumn' ? 'fall' : s, year: target }));
      if (/\bjan(?:uary)?\b.{0,24}\b(?:start|may|june|july|aug)/i.test(text)) found.push({ season: 'spring', year: target });
    }
    if (!found.length) continue;
    const ok = found.filter((t) => t.year === target);
    if (!ok.length) return { term: null, stale: isTitle };
    const has = (/** @type {string} */ s) => ok.some((t) => t.season === s);
    const term = has('spring') ? `Spring ${target}` : has('winter') ? `Winter ${target}` : has('summer') ? `Summer ${target}` : `Fall ${target}`;
    return { term, stale: false };
  }
  return { term: null, stale: false };
}

/**
 * Spring and Winter terms start in January, when fewer students are free, so they come first.
 * @param {string|null|undefined} term
 * @param {number} target
 */
export const isEarlyTerm = (term, target) => term === `Spring ${target}` || term === `Winter ${target}`;

/**
 * Whether a posting's requirements let a bachelor's student with a given
 * graduation month apply, read from the description's sentences.
 */

import { MONTHS } from './terms.mjs';

/** @type {Record<string, number>} */
const SEASON_MONTH = { winter: 1, spring: 5, summer: 7, fall: 12, autumn: 12 };
const WHEN = `(?:(?:(jan|feb|mar|apr|may|jun|jul|aug|sept?|oct|nov|dec)[a-z]*\\.?|(winter|spring|summer|fall|autumn))\\s*(?:of\\s*)?,?\\s*)?(20(?:2[5-9]|3[0-2]))`;
/** A month count (year * 12 + month - 1) for a month or season and year; a bare year is January, or December when it ends a range. */
const when = (/** @type {string|undefined} */ m, /** @type {string|undefined} */ s, /** @type {string|number} */ y, /** @type {boolean} */ end) => Number(y) * 12 + ((m ? MONTHS[m.slice(0, 3).toLowerCase()] : s ? SEASON_MONTH[s.toLowerCase()] : end ? 12 : 1) - 1);
const GRAD_WORD = /(\bgraduat(?:e|es|ed|ing|ion)\b(?!\s+(?:student|school|degree|level|program|intern|engineer|research|studies|work|certificate|coursework|education))|degree (?:completion|conferral)|class of|complet\w+ (?:your|their|a|the) (?:degree|bachelor)|expected to (?:complete|finish)|\bgrad(?:uation)? (?:date|year|window))/i;
const BETWEEN = new RegExp(`${WHEN}\\s*(?:-|–|—|to|and|through|thru|until|or)\\s*${WHEN}`, 'i');

/** @param {string} text */
const sentences = (text) => text.replace(/[ \t]+/g, ' ').split(/(?<=[.;!?])\s+|\s*[•●▪◦·]\s*|\s*\n\s*/).filter((s) => s.length > 3);

/**
 * The graduation window a sentence sets, as [from, to] month counts, or null.
 * @param {string} s
 * @returns {[number, number]|null}
 */
export function gradWindow(s) {
  // "Spring 2027 graduates are not eligible" says nothing about later years.
  if (/graduates? (?:are|is) (?:also |not )?eligible|who graduated|have graduated|recent(?:ly)? graduat/i.test(s)) return null;
  const g = s.match(GRAD_WORD);
  if (!g) return null;
  // The date has to sit beside the graduation word, not elsewhere in the sentence.
  const at = g.index ?? 0;
  const around = s.slice(Math.max(0, at - 24), at + 130);
  const negated = /\bnot\s+(?:be\s+)?graduat\w*\s+(?:before|prior to|until|earlier than)/i.test(s);
  const b = around.match(BETWEEN);
  if (b) return [when(b[1], b[2], b[3], false), when(b[4], b[5], b[6], true)];
  const one = around.match(new RegExp(`(between|after|no earlier than|not before|on or after|later than|beyond|before|by|no later than|prior to|on or before|through|until|in|of|is|:|,|date|summer|as of)?\\s*${WHEN}(\\s*,?\\s*(?:or (?:later|after|beyond|earlier|before|sooner)|and (?:later|beyond)|onwards?|\\+))?`, 'i'));
  if (!one) return null;
  const [, word = '', m, sn, y, plus] = one;
  const w = word.toLowerCase();
  if (negated) return [when(m, sn, y, false), 9999 * 12];
  const later = /no later than|on or before|before|^by$|prior to|through|until/.test(w) || /earlier|before|sooner/i.test(plus ?? '');
  const after = !later && (/after|no earlier|not before|later than|beyond/.test(w) || plus);
  if (after) return [when(m, sn, y, false), 9999 * 12];
  if (later) return [0, when(m, sn, y, true)];
  // A bare list of years: "graduating in 2027 or 2028".
  const years = [...around.matchAll(/\b(20(?:2[5-9]|3[0-2]))\b/g)].map((x) => Number(x[1]));
  return [when(m, sn, Math.min(...years), false), Math.max(when(m, sn, y, true), Math.max(...years) * 12 + 11)];
}

const UNDERGRAD = /\b(bachelor|undergrad|b\.?\s?s\.?\b|b\.?\s?a\.?\b|b\.?eng|bsee|bsme|bs\/ms|associate['’]?s? degree|college (?:student|sophomore|junior|senior)|sophomore|junior|senior standing|4[- ]year|four[- ]year|university student|accredited (?:college|university))/i;
const GRADONLY = /\b(master['’]?s?|ph\.?\s?d|doctoral|doctorate|mba|m\.s\.|graduate (?:degree|program|student|level)|advanced degree)\b/i;

/**
 * @typedef {object} Eligibility
 * @property {'yes'|'no'|'unclear'} verdict
 * @property {string} why
 * @property {string} quote the sentence the verdict rests on
 * @property {string[]} notes citizenship, clearance, GPA and deadline notes
 */

/**
 * Whether a bachelor's student graduating in month `grad` can apply.
 * @param {string} desc the posting's text
 * @param {number} grad graduation as a month count (year * 12 + month - 1)
 * @param {string} gradLabel graduation as words, e.g. "May 2028", for the reason text
 * @returns {Eligibility}
 */
export function eligibility(desc, grad, gradLabel) {
  const text = String(desc ?? '');
  /** @type {string[]} */
  const notes = [];
  if (text.length < 200) return { verdict: 'unclear', why: 'requirements could not be read', quote: '', notes };
  const ss = sentences(text);
  const no = (/** @type {string} */ why, /** @type {string} */ s) => /** @type {Eligibility} */ ({ verdict: 'no', why, quote: s.trim().slice(0, 220), notes });
  /** @type {boolean|null} */
  let fits = null; let gradQuote = '';
  let under = false;
  /** @type {[string, string]|null} */
  let soft = null;
  for (const s of ss) {
    if (s.length > 900) continue;
    const must = !/\b(prefer|preferred|bonus|nice to have|plus\b|ideal(?:ly)?)\b/i.test(s);
    if (UNDERGRAD.test(s)) under = true;
    const w = gradWindow(s);
    if (w && !/\b(high school|founded|since|established)\b/i.test(s)) {
      if (grad < w[0] || grad > w[1]) { if (must) { fits ??= false; gradQuote ||= s; } }
      else { fits = true; gradQuote = s; }
    }
    if (must && /\b(must|required|requires?|requirement|minimum|basic qualification|eligib\w+|currently|pursuing|enrolled|working toward|seeking)\b/i.test(s)) {
      if (/\b(recent(?:ly)? graduat\w+|already graduated|completed (?:a|their|your) (?:bachelor|undergraduate)|bachelor['’]?s degree (?:completed|conferred|required prior))/i.test(s) && !/current|pursuing|enrolled|student|studying|or recent|and recent|eligible|also welcome/i.test(s)) return no('needs a finished degree', s);
      if (GRADONLY.test(s) && !UNDERGRAD.test(s) && /\b(pursuing|enrolled|working toward|candidate for|student in|degree in|currently in)\b/i.test(s) && !/\b(or (?:higher|equivalent)|any degree)\b/i.test(s)) soft ??= ['graduate students only', s];
      if (/\b(rising|current|incoming)\s+(sophomore|freshman|first[- ]year)s?\b/i.test(s) && !/\b(junior|senior)/i.test(s)) return no('underclassmen only', s);
      if (/\b(active|current)\b[^.]{0,30}\b(secret|top secret|ts\/sci|security) clearance\b/i.test(s) && /\b(must (?:have|possess|hold)|required|requires)\b/i.test(s) && !/\b(obtain|ability|eligib|able to|interest in|may|after day 1|prior to start|preferred)/i.test(s)) return no('needs an active clearance', s);
      if (/\b(only (?:open|available) to|must be (?:a student|enrolled) at|exclusively for)\b[^.]{0,60}\b(university|college|students)\b/i.test(s) && !/\b(accredited|a university|an? (?:accredited )?college|united states|u\.s\.)\b/i.test(s)) soft ??= ['may be limited to one school', s];
    }
  }
  const flat = text.replace(/\s+/g, ' ');
  if (/u\.?s\.? (?:citizen|person)|united states citizen|itar\b|export control/i.test(flat)) notes.push('US person or citizen');
  if (/(?:obtain|eligib\w+ for|ability to (?:get|hold))[^.]{0,40}clearance/i.test(flat)) notes.push('must be able to get a clearance');
  const gpa = flat.match(/(?:gpa|grade point average)[^.]{0,40}?\b([23]\.\d{1,2})/i) ?? flat.match(/\b([23]\.\d{1,2})\s*(?:\/\s*4(?:\.0)?\s*)?(?:cumulative |minimum |overall )?gpa/i);
  if (gpa) notes.push(`GPA ${gpa[1]}`);
  const due = flat.match(/(?:application (?:window|deadline)|apply by|applications? (?:close|due|accepted through)|deadline(?: to apply)?)[^.]{0,60}?((?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.? \d{1,2}(?:st|nd|rd|th)?,? ?(?:20\d\d)?|\d{1,2}\/\d{1,2}\/20\d\d)/i);
  // As a date when it can be read, so a tracker can fill a Deadline field from it.
  if (due) notes.push(`deadline ${deadlineDay(due[1].trim()) ?? due[1].trim()}`);

  if (fits === false) return no(`graduation window excludes ${gradLabel}`, gradQuote);
  if (soft && !(fits === true) && !under) return no(soft[0], soft[1]);
  if (fits === true) return { verdict: 'yes', why: 'graduation window fits', quote: gradQuote.trim().slice(0, 220), notes };
  if (soft) return { verdict: 'unclear', why: soft[0], quote: soft[1].trim().slice(0, 220), notes };
  const q = ss.find((s) => UNDERGRAD.test(s) && s.length < 500);
  if (under) return { verdict: 'yes', why: 'open to bachelor’s students', quote: (q ?? '').trim().slice(0, 220), notes };
  const stu = ss.find((s) => /\b(student|enrolled|pursuing|degree|university|college)\b/i.test(s) && s.length < 400);
  if (stu) return { verdict: GRADONLY.test(text) && !under ? 'unclear' : 'yes', why: GRADONLY.test(text) ? 'names graduate degrees but no bachelor’s' : 'open to students', quote: stu.trim().slice(0, 220), notes };
  return { verdict: 'yes', why: 'no degree or graduation limit stated', quote: '', notes };
}

/**
 * A deadline as a posting writes it ("Jan 15, 2027", "March 3", "2/1/2027") as YYYY-MM-DD, or null.
 * Without a year it is the next such date from `today`.
 * @param {string} raw
 * @param {Date} [today]
 * @returns {string|null}
 */
export function deadlineDay(raw, today = new Date()) {
  let y; let mo; let d;
  const slash = raw.match(/^(\d{1,2})\/(\d{1,2})\/(20\d\d)$/);
  if (slash) [mo, d, y] = slash.slice(1).map(Number);
  else {
    const m = raw.match(/^([a-z]{3})[a-z]*\.? (\d{1,2})(?:st|nd|rd|th)?,? ?(20\d\d)?$/i);
    if (!m || !MONTHS[m[1].toLowerCase()]) return null;
    [mo, d] = [MONTHS[m[1].toLowerCase()], Number(m[2])];
    y = m[3] ? Number(m[3]) : today.getFullYear() + (new Date(today.getFullYear(), mo - 1, d) < new Date(today.getFullYear(), today.getMonth(), today.getDate()) ? 1 : 0);
  }
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

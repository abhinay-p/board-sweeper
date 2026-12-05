/**
 * Turning what boards return (HTML, timestamps, location strings) into plain values.
 */

/** @type {Record<string, string>} */
const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', ndash: '–', mdash: '—', bull: '•', hellip: '…', middot: '·' };
/** @param {string} s */
const unescape = (s) => s.replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, e) => (e[0] === '#' ? String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : NAMED[e.toLowerCase()] ?? m));

/**
 * HTML to text, with list items and blocks on their own lines.
 * @param {unknown} html
 */
export function plain(html) {
  let s = String(html ?? '');
  if (/&lt;\/?(p|div|li|ul|strong|h\d|br|span)\b/i.test(s)) s = unescape(s);
  s = s.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ').replace(/<(?:li)\b[^>]*>/gi, '\n• ').replace(/<\/(?:p|div|li|ul|ol|h\d|tr|section)>|<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, ' ');
  return unescape(unescape(s)).replace(/[ \t\u00a0]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{2,}/g, '\n').trim();
}

/**
 * A timestamp (ISO text, or epoch seconds or ms) as its Pacific-time day, or null.
 * @param {unknown} v
 * @returns {string|null}
 */
export const iso = (v) => { if (v === null || v === undefined || v === '') return null; const d = new Date(typeof v === 'number' && v < 1e12 ? v * 1000 : /** @type {string|number} */ (v)); return Number.isNaN(d.getTime()) ? null : d.toLocaleDateString('en-CA', { timeZone: 'America/Los_Angeles' }); };

/**
 * A location with its country spelled out, so a two-letter code is never read as a state.
 * @param {string|undefined} loc
 * @param {string|undefined} country
 */
export const placed = (loc, country) => { if (!country) return loc; const us = /^(us|usa|united states.*)$/i.test(country); return us ? (/\b(usa?|united states)\b/i.test(loc ?? '') ? loc : `${loc}, United States`) : `${loc} (${country}, outside the US)`; };

/** @param {unknown[]} a @returns {string[]} */
export const uniq = (a) => [...new Set(a.map((x) => String(x ?? '').trim()).filter(Boolean))];

/**
 * Workday only says "Posted 5 Days Ago".
 * @param {string|undefined} label
 * @param {Date} [today]
 * @returns {string|null}
 */
export function workdayDate(label, today = new Date()) {
  const l = label ?? '';
  const m = /today/i.test(l) ? 0 : /yesterday/i.test(l) ? 1 : Number(l.match(/(\d+)\+? day/i)?.[1] ?? NaN);
  return Number.isNaN(m) ? null : new Date(today.getTime() - m * 864e5).toLocaleDateString('en-CA');
}

/**
 * A location as a person writes it: "USA-CA-El Segundo" becomes "El Segundo, CA".
 * @param {string|null|undefined} l
 */
export const tidyLocation = (l) => String(l ?? '').replace(/^USA?[-\s]+([A-Z]{2})[-\s]+(.+?)(?:\s*[-~].*)?$/, (m, st, city) => `${city.replace(/\b([A-Z])([A-Z]+)\b/g, (/** @type {string} */ _, /** @type {string} */ a, /** @type {string} */ b) => a + b.toLowerCase())}, ${st}`).replace(/^United States[-\s–]+([A-Za-z ]+)-(.+)$/, '$2, $1').replace(/^USA? ([A-Za-z .]+, [A-Z]{2}).*$/, '$1').replace(/,? ?(?:United States(?: of America)?|USA|US)$/i, '').replace(/ \([A-Z]{2}, outside the US\)/, '').replace(/\s+/g, ' ').trim() || String(l ?? '').trim();

/**
 * The sentence of a description that says what the intern will do.
 * @param {string|undefined} desc
 */
export const about = (desc) => { const s = String(desc ?? '').replace(/\s+/g, ' ').match(/[^.!?]*\b(?:you will|you['’]ll|responsib\w+|as an? [^.]{0,40}intern|this (?:role|internship|position)|the intern)\b[^.!?]*[.!?]/i)?.[0] ?? ''; return s.trim().slice(0, 260); };

/**
 * A moment as its local calendar day, YYYY-MM-DD.
 * @param {number|Date} ms
 */
export const day = (ms) => new Date(ms).toLocaleDateString('en-CA');

/**
 * A timestamp written "2026-11-30 18:04:00Z" or ISO, as its local calendar day.
 * @param {unknown} v
 */
export const localDay = (v) => day(new Date(String(v).replace(' ', 'T')));

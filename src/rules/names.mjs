/**
 * Keys that make two spellings of one company, or of one job title, compare equal.
 */

const SUFFIX = /\b(inc|incorporated|llc|ltd|corp|corporation|company|co|plc|gmbh|holdings?|the|usa|us)\b/g;

/**
 * @param {string|null|undefined} name
 * @param {[RegExp, string][]} aliases checked first, against the lower-cased name: [pattern, key].
 *   Patterns must not use the g or y flag, which would make test() remember where it stopped.
 * @returns {string}
 */
export function companyKey(name, aliases) {
  let k = String(name ?? '').toLowerCase().replace(/&amp;/g, '&');
  for (const [re, to] of aliases) if (re.test(k)) return to;
  k = k.replace(/[^a-z0-9& ]+/g, ' ').replace(SUFFIX, ' ').replace(/\b(technologies|technology|industries|group|labs?|robotics|aerospace|space|systems|motors|energy|power|semiconductors?|electronics)\b$/g, ' ').replace(/\s+/g, '');
  return k || String(name ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '');
}

const TITLE_NOISE = /\b(intern(?:ship)?s?|co-?ops?|coop|summer|spring|winter|fall|autumn|20\d\d|onsite|on-site|hybrid|remote|paid|program|undergrad(?:uate)?|student|the|and|of|for|a|an|in|at|req|r?\d{4,}\w*)\b/g;

/** @param {string|null|undefined} title */
export const titleKey = (title) => String(title ?? '').toLowerCase().replace(/&amp;/g, '&').replace(/\([^)]*\)/g, ' ').replace(/[^a-z0-9+#]+/g, ' ').replace(TITLE_NOISE, ' ').replace(/\s+/g, ' ').trim();

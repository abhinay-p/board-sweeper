/**
 * The order roles are printed in: Spring and Winter first, then newest posted,
 * then company and title so ties always come out the same way.
 * @param {(term: string|null|undefined) => boolean} isEarlyTerm
 * @returns {(a: {term?: string|null, posted?: string|null, company: string|null, title?: string, role?: string}, b: {term?: string|null, posted?: string|null, company: string|null, title?: string, role?: string}) => number}
 */
export const makeByPriority = (isEarlyTerm) => (a, b) => {
  const t = (/** @type {{term?: string|null}} */ x) => (isEarlyTerm(x.term) ? 0 : 1);
  return t(a) - t(b) || String(b.posted ?? '').localeCompare(String(a.posted ?? '')) || String(a.company).localeCompare(String(b.company)) || String(a.title ?? a.role).localeCompare(String(b.title ?? b.role));
};

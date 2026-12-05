/** Which boards a run reads. */

/** Boards read every run by weight, and how many of the lighter ones per run, oldest read first. */
export const ROTATE = Object.freeze({ workday: 60, oracle: 15, icims: 10, ultipro: 10, rippling: 20, workable: 8, jazzhr: 15, bamboohr: 10, jibeapply: 5 });
/** Kinds cheap enough to read every board of, every run. */
export const CHEAP = new Set(['greenhouse', 'ashby', 'lever', 'smartrecruiters', 'eightfold', 'amazon']);

/**
 * @param {Record<string, import('../types.mjs').BoardEntry>} inv
 * @param {string[]|null} only kinds to read, or null for all
 * @param {Record<string, unknown>} readers kinds this run can read
 * @param {number} now epoch ms
 * @returns {import('../types.mjs').BoardEntry[]}
 */
export function chooseBoards(inv, only, readers, now) {
  /** @type {import('../types.mjs').BoardEntry[]} */
  const picked = [];
  /** @type {Map<string, import('../types.mjs').BoardEntry[]>} */
  const groups = new Map();
  for (const e of Object.values(inv)) { if (only && !only.includes(e.kind)) continue; const group = groups.get(e.kind); if (group) group.push(e); else groups.set(e.kind, [e]); }
  for (const [kind, list] of groups) {
    if (!readers[kind]) continue;
    // A board that keeps failing is tried once a week.
    const due = list.filter((e) => (e.fails < 3 || now - (e.lastTry ?? 0) > 7 * 864e5) && !((e.empty ?? 0) >= 3 && now - (e.lastTry ?? 0) < 20 * 36e5));
    if (CHEAP.has(kind)) { picked.push(...due); continue; }
    const top = due.filter((e) => e.weight >= 2.5); const rest = due.filter((e) => e.weight < 2.5 && (kind === 'workday' || kind === 'oracle' || kind === 'icims' ? e.weight >= 2 : e.weight >= 1)).sort((a, b) => b.weight - a.weight || (a.lastTry ?? 0) - (b.lastTry ?? 0));
    rest.sort((a, b) => (a.lastTry ?? 0) - (b.lastTry ?? 0) || b.weight - a.weight);
    picked.push(...top, ...rest.slice(0, /** @type {Record<string, number>} */ (ROTATE)[kind] ?? 10));
  }
  return picked;
}

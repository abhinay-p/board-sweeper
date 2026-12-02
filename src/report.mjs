/**
 * The report a run prints on stdout. Its format is a contract: the sync reads
 * these lines, so the wording and the " | " separated fields must not change.
 */

/**
 * One role, as a READY or CHECK line:
 * term | posted | company | role | location | areas | why | check: ... | notes | link | key
 * @param {import('./types.mjs').Kept} c
 */
export const roleLine = (c) => `${c.term ?? 'no term'} | ${c.posted ?? '?'} | ${c.company} | ${c.role} | ${c.location} | ${c.area.join(', ')} | ${c.verdict === 'yes' ? c.why : `CHECK ${c.why}`}${c.checks.length ? ` | check: ${c.checks.join('; ')}` : ''}${c.notes.length ? ` | ${c.notes.join('; ')}` : ''} | ${c.posting} | key ${c.key}`;

/**
 * The whole report, as lines.
 * @param {import('./types.mjs').RunResult} r
 * @returns {string[]}
 */
export function reportLines(r) {
  const lines = [`Since ${r.since}: ${r.postings} internship postings seen, ${r.found.length} new ones you can apply to (${r.ready.length} ready, ${r.check.length} to check, ${r.later} over this run's caps)`];
  for (const [k, v] of Object.entries(r.boards)) {
    if (k === 'known') continue;
    const s = /** @type {import('./types.mjs').BoardStats} */ (v);
    lines.push(`  ${k}: ${s.read} boards read, ${s.failed} failed${s.failed ? ` (${Object.entries(s.errors).map(([e, n]) => `${e} x${n}`).join(', ')})` : ''}, ${s.empty} with no internships, ${s.internships} internships`);
  }
  for (const [k, e] of Object.entries(r.listErrors)) lines.push(`  list ${k} failed: ${e}`);
  lines.push(`Left out: ${Object.entries(r.rejected).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n}`).join(', ')}`);
  lines.push('\nREADY'); for (const c of r.ready) lines.push(roleLine(c));
  lines.push('\nCHECK'); for (const c of r.check) lines.push(roleLine(c));
  return lines;
}

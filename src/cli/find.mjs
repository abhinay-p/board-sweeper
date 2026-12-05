/**
 * The find command. Stdout gets the report and nothing else; progress goes to stderr.
 *
 *   find.mjs                       postings from the last 14 days
 *   find.mjs --since 2026-11-11    from a day
 *   find.mjs --decline KEY "why"   never offer a posting again
 */

import { existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { makeBoards } from '../boards/index.mjs';
import { resolvePaths } from '../config.mjs';
import { ConfigError } from '../errors.mjs';
import { createHttp } from '../http.mjs';
import { createLog } from '../log.mjs';
import { find } from '../pipeline/find.mjs';
import { loadProfile } from '../profile.mjs';
import { reportLines } from '../report.mjs';
import { makeRules } from '../rules/index.mjs';
import { readJson, writeJson } from '../store.mjs';
import { day } from '../text.mjs';
import { checkDay, parseFlags } from './args.mjs';

const PATH_FLAGS = ['--data', '--profile', '--tracker', '--career-ops'];
export const USAGE = `usage: find.mjs [--since YYYY-MM-DD | --days N] [--until YYYY-MM-DD] [--only kind,kind] [--all-boards]
                [--cached] [--as-of YYYY-MM-DD] [--export FILE] [--out FILE]
                [--data DIR] [--profile FILE] [--tracker FILE] [--career-ops DIR]
       find.mjs --decline KEY "reason"
Exit status: 0 done, 1 an unexpected error (the stack is on stderr), 2 a setup problem (the message says what to fix).
SWEEPER_ALL_SAMPLES=1 keeps every left-out posting in run.json's samples, not 400 per reason.
Testing: --cached reuses the last harvest and saved lists (postings missing from cache/details.json
are still fetched), --as-of ignores tracker rows added on or after a day, --export reads a saved
tracker export, and --out writes the result somewhere other than <data>/run.json.`;

/**
 * @param {string[]} argv
 * @param {{env?: NodeJS.ProcessEnv, out?: (s: string) => void, err?: (s: string) => void}} [io]
 * @returns {Promise<number>} exit status
 */
export async function run(argv, { env = process.env, out = (s) => { process.stdout.write(s); }, err = (s) => { process.stderr.write(s); } } = {}) {
  try {
    if (argv[0] === '--decline') {
      const { flags, positional } = parseFlags(argv.slice(1), { value: PATH_FLAGS, bool: [], usage: USAGE });
      const [key, why = ''] = positional;
      if (!key) throw new ConfigError(`--decline needs the posting's key, as printed after "key" on its READY or CHECK line.\n${USAGE}`);
      const { dataDir } = resolvePaths(flags, env); mkdirSync(dataDir, { recursive: true });
      const f = join(dataDir, 'declined.json'); const d = readJson(f, {});
      d[key] = { why, on: day(Date.now()) }; writeJson(f, d); out(`declined ${key}\n`);
      return 0;
    }
    const { flags, bools, positional } = parseFlags(argv, { value: ['--since', '--days', '--until', '--as-of', '--export', '--only', '--out', ...PATH_FLAGS], bool: ['--cached', '--all-boards', '--help'], usage: USAGE });
    if (bools.has('--help')) { out(`${USAGE}\n`); return 0; }
    const outFile = flags['--out']?.trim() || null;
    if (positional.length) throw new ConfigError(`Unexpected argument ${positional[0]}${/^\d{4}-\d{2}-\d{2}$/.test(positional[0]) ? `: did you mean --since ${positional[0]}?` : '.'}\n${USAGE}`);
    if (outFile && !existsSync(dirname(outFile))) throw new ConfigError(`The folder for --out (${dirname(outFile)}) does not exist. Create it first, so the run's result is not lost at the end.`);
    const days = flags['--days'] === undefined ? 14 : Number(flags['--days']);
    if (!Number.isFinite(days) || days < 0) throw new ConfigError(`--days must be a number of days, e.g. 14 (got "${flags['--days']}").`);
    const since = checkDay(flags['--since'], '--since') ?? day(Date.now() - days * 864e5);
    const paths = resolvePaths(flags, env); mkdirSync(paths.dataDir, { recursive: true });
    const { profile, seeds } = await loadProfile(paths.profileFile);
    const log = createLog({ write: err });
    const rules = makeRules(profile);
    const http = createHttp({ log });
    const boards = makeBoards({ http, isIntern: rules.isIntern, year: profile.year, clock: Date.now, careerOpsDir: paths.careerOpsDir });
    const onlyFlag = flags['--only']; const only = onlyFlag === undefined || onlyFlag === null ? null : onlyFlag.split(',').map((k) => k.trim()).filter(Boolean);
    if (only && !only.length) throw new ConfigError(`--only needs at least one board kind, e.g. --only greenhouse,lever.\n${USAGE}`);
    const unknown = only?.filter((k) => !boards.boards[k]) ?? [];
    if (unknown.length) throw new ConfigError(`--only names board kinds this run cannot read: ${unknown.join(', ')}. Known: ${Object.keys(boards.boards).join(', ')}${paths.careerOpsDir ? '' : ' (set CAREER_OPS_DIR for nine more)'}.`);
    const r = await find({
      paths, profile, seeds, rules, boards, http, log, since, clock: Date.now,
      until: checkDay(flags['--until'], '--until'), asOf: checkDay(flags['--as-of'], '--as-of'), exportFile: flags['--export'] ?? null,
      cached: bools.has('--cached'), only, allBoards: bools.has('--all-boards'),
      allSamples: Boolean(env.SWEEPER_ALL_SAMPLES ?? env.FINDER_ALL_SAMPLES),
    });
    writeJson(outFile ?? join(paths.dataDir, 'run.json'), r);
    for (const line of reportLines(r)) out(`${line}\n`);
    return 0;
  } catch (e) {
    if (e instanceof ConfigError) { err(`${e.message}\n`); return 2; }
    err(`${e?.stack ?? e}\n`); return 1;
  }
}

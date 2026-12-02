/**
 * The find command. Stdout gets the report and nothing else; progress goes to stderr.
 *
 *   find.mjs                       postings from the last 14 days
 *   find.mjs --since 2026-11-11    from a day
 *   find.mjs --decline KEY "why"   never offer a posting again
 */

import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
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
    const { flags, bools } = parseFlags(argv, { value: ['--since', '--days', '--until', '--as-of', '--export', '--only', '--out', ...PATH_FLAGS], bool: ['--cached', '--all-boards', '--help'], usage: USAGE });
    if (bools.has('--help')) { out(`${USAGE}\n`); return 0; }
    const days = flags['--days'] === undefined ? 14 : Number(flags['--days']);
    if (!Number.isFinite(days) || days < 0) throw new ConfigError(`--days must be a number of days, e.g. 14 (got "${flags['--days']}").`);
    const since = checkDay(flags['--since'], '--since') ?? day(Date.now() - days * 864e5);
    const paths = resolvePaths(flags, env); mkdirSync(paths.dataDir, { recursive: true });
    const { profile, seeds } = await loadProfile(paths.profileFile);
    const log = createLog({ write: err });
    const rules = makeRules(profile);
    const http = createHttp({ log });
    const boards = makeBoards({ http, isIntern: rules.isIntern, year: profile.year, clock: Date.now, careerOpsDir: paths.careerOpsDir });
    const r = await find({
      paths, profile, seeds, rules, boards, http, log, since, clock: Date.now,
      until: checkDay(flags['--until'], '--until'), asOf: checkDay(flags['--as-of'], '--as-of'), exportFile: flags['--export'] ?? null,
      cached: bools.has('--cached'), only: flags['--only']?.split(',') ?? null, allBoards: bools.has('--all-boards'),
      allSamples: Boolean(env.SWEEPER_ALL_SAMPLES ?? env.FINDER_ALL_SAMPLES),
    });
    writeJson(flags['--out'] ?? join(paths.dataDir, 'run.json'), r);
    for (const line of reportLines(r)) out(`${line}\n`);
    return 0;
  } catch (e) {
    if (e instanceof ConfigError) { err(`${e.message}\n`); return 2; }
    err(`${e?.stack ?? e}\n`); return 1;
  }
}

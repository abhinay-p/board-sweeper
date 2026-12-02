/**
 * The sweep command: which To Apply postings have closed. Prints JSON on stdout.
 *
 *   sweep.mjs <saved query result> [--max 150] [--force]
 */

import { makeBoards } from '../boards/index.mjs';
import { resolvePaths } from '../config.mjs';
import { ConfigError } from '../errors.mjs';
import { createHttp } from '../http.mjs';
import { isIntern } from '../rules/titles.mjs';
import { sweep } from '../sweep.mjs';
import { parseFlags } from './args.mjs';

export const USAGE = 'usage: sweep.mjs <saved sweep query result> [--max 150] [--force] [--data DIR] [--career-ops DIR]';

/**
 * @param {string[]} argv
 * @param {{env?: NodeJS.ProcessEnv, out?: (s: string) => void, err?: (s: string) => void}} [io]
 * @returns {Promise<number>} exit status
 */
export async function run(argv, { env = process.env, out = (s) => { process.stdout.write(s); }, err = (s) => { process.stderr.write(s); } } = {}) {
  try {
    const { flags, bools, positional } = parseFlags(argv, { value: ['--max', '--data', '--career-ops'], bool: ['--force'], usage: USAGE });
    const file = positional[0];
    if (!file) { err(`${USAGE}\n`); return 2; }
    const max = Number(flags['--max'] ?? 150);
    if (!Number.isInteger(max) || max < 1) throw new ConfigError(`--max must be a whole number of rows, e.g. 150 (got "${flags['--max']}").`);
    const paths = resolvePaths(flags, env);
    const boards = makeBoards({ http: createHttp(), isIntern, clock: Date.now, careerOpsDir: paths.careerOpsDir });
    const r = await sweep({ file, dataDir: paths.dataDir, max, force: bools.has('--force'), boards });
    out(`${r.due ? JSON.stringify(r, null, 1) : JSON.stringify(r)}\n`);
    return 0;
  } catch (e) {
    if (e instanceof ConfigError) { err(`${e.message}\n`); return 2; }
    err(`${e?.stack ?? e}\n`); return 1;
  }
}

/**
 * Where a run reads and writes. Each path comes from a flag, else an environment
 * variable, else a default inside the checkout:
 *
 *   --data DIR         SWEEPER_DATA      data/          boards, verdicts, caches, run.json
 *   --profile FILE     SWEEPER_PROFILE   profile.mjs    who is searching and what they want
 *   --tracker FILE     SWEEPER_TRACKER   (none)         applications already tracked
 *   --career-ops DIR   CAREER_OPS_DIR    (none)         a Career Ops checkout, for nine more board kinds
 */

import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ConfigError } from './errors.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));

/**
 * @typedef {{dataDir: string, profileFile: string, trackerFile: string|null, careerOpsDir: string|null}} Paths
 */

/**
 * @param {Record<string, string|null>} flags
 * @param {NodeJS.ProcessEnv} env
 * @returns {Paths}
 */
export function resolvePaths(flags, env) {
  // An empty value counts as unset, so --data "" never means the current directory.
  const pick = (/** @type {string} */ flag, /** @type {string} */ name) => flags[flag]?.trim() || env[name]?.trim() || null;
  const careerOpsDir = pick('--career-ops', 'CAREER_OPS_DIR');
  if (careerOpsDir && !existsSync(resolve(careerOpsDir, 'providers', '_http.mjs'))) throw new ConfigError(`${careerOpsDir} is not a Career Ops checkout (no providers/_http.mjs). Point CAREER_OPS_DIR at the folder you cloned https://github.com/career-ops-hq/career-ops into, or unset it to skip those board kinds.`);
  const tracker = pick('--tracker', 'SWEEPER_TRACKER');
  return {
    dataDir: resolve(pick('--data', 'SWEEPER_DATA') ?? resolve(ROOT, 'data')),
    profileFile: resolve(pick('--profile', 'SWEEPER_PROFILE') ?? resolve(ROOT, 'profile.mjs')),
    trackerFile: tracker ? resolve(tracker) : null,
    careerOpsDir: careerOpsDir ? resolve(careerOpsDir) : null,
  };
}

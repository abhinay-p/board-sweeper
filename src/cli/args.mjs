/** Flag parsing shared by the commands. A flag the command doesn't know is an error, not ignored. */

import { ConfigError } from '../errors.mjs';

/**
 * @param {string[]} argv
 * @param {{value: string[], bool: string[], usage: string}} spec value flags take the next argument
 * @returns {{flags: Record<string, string|null>, bools: Set<string>, positional: string[]}}
 */
export function parseFlags(argv, { value, bool, usage }) {
  /** @type {Record<string, string|null>} */
  const flags = {}; const bools = new Set(); /** @type {string[]} */ const positional = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (value.includes(a)) {
      if (i + 1 >= argv.length) throw new ConfigError(`${a} needs a value.\n${usage}`);
      const v = argv[++i];
      if (v.startsWith('--')) throw new ConfigError(`${a} needs a value, but got the flag ${v}.\n${usage}`);
      flags[a] ??= v; // the first occurrence wins, as it always has
    } else if (bool.includes(a)) bools.add(a);
    else if (a.startsWith('--')) throw new ConfigError(`Unknown flag ${a}.\n${usage}`);
    else positional.push(a);
  }
  return { flags, bools, positional };
}

/** @param {string|null|undefined} v @param {string} flag */
export function checkDay(v, flag) {
  if (v != null && !/^\d{4}-\d{2}-\d{2}$/.test(v)) throw new ConfigError(`${flag} must be a day written YYYY-MM-DD, e.g. 2026-11-17 (got "${v}").`);
  return v ?? null;
}

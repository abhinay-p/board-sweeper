/** Running the sweeper on the synthetic fixture: offline, at a fixed moment, on a fresh copy. */

import { cpSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeBoards } from '../src/boards/index.mjs';
import { createHttp } from '../src/http.mjs';
import { silentLog } from '../src/log.mjs';
import { find } from '../src/pipeline/find.mjs';
import { loadProfile } from '../src/profile.mjs';
import { makeRules } from '../src/rules/index.mjs';

export const FIXTURE = fileURLToPath(new URL('./fixtures/data', import.meta.url));
export const EXAMPLE_PROFILE = fileURLToPath(new URL('../examples/profile.mjs', import.meta.url));
/** 2026-12-01 12:00 Pacific. */
export const NOW = Date.parse('2026-12-01T20:00:00Z');

/** Http for tests: Workday's curl is pointed at a binary that does not exist, so no request can leave the machine. */
export const offlineHttp = () => createHttp({ curl: '/nonexistent/curl-is-disabled-in-tests' });

/** A fresh copy of the fixture data directory. */
export const fixtureCopy = () => { const dir = mkdtempSync(join(tmpdir(), 'sweeper-test-')); cpSync(FIXTURE, dir, { recursive: true }); return dir; };

/**
 * Replace fetch for the length of fn, recording every URL asked for. The stub fails
 * every request, so a test can both forbid the network and see what a run tried.
 * @template T
 * @param {() => Promise<T>} fn
 * @returns {Promise<{result: T, fetched: string[]}>}
 */
export async function withNoNetwork(fn) {
  const real = globalThis.fetch; /** @type {string[]} */ const fetched = [];
  globalThis.fetch = /** @type {typeof fetch} */ (async (url) => { fetched.push(String(url)); throw new TypeError('fetch failed: tests run offline'); });
  try { return { result: await fn(), fetched }; } finally { globalThis.fetch = real; }
}

/**
 * Run find() on a copy of the fixture with the example profile.
 * @param {Partial<import('../src/pipeline/find.mjs').FindOptions> & {dataDir?: string}} [over]
 */
export async function runFixture(over = {}) {
  const { profile, seeds } = await loadProfile(EXAMPLE_PROFILE);
  const rules = makeRules(profile);
  const http = offlineHttp();
  const boards = makeBoards({ http, isIntern: rules.isIntern, year: profile.year, clock: () => NOW });
  const dataDir = over.dataDir ?? fixtureCopy();
  const paths = { dataDir, profileFile: EXAMPLE_PROFILE, trackerFile: join(dataDir, 'tracker.json'), careerOpsDir: null };
  return find({ paths, profile, seeds, rules, boards, http, log: silentLog, since: '2026-11-01', asOf: '2026-12-01', cached: true, clock: () => NOW, ...over });
}

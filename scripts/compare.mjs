#!/usr/bin/env node
/**
 * Run two commands on separate fresh copies of one data snapshot, offline and at
 * one frozen moment, and check they print the same report and write the same
 * run.json (ranAt aside). Used to show a restructure changed no output.
 *
 *   node scripts/compare.mjs --snapshot DIR --now EPOCH_MS --a 'CMD' --b 'CMD' [--keep DIR]
 *
 * In each command {root} is that run's copy of the snapshot and {out} its run.json path. Both
 * are substituted already quoted for the shell: write them bare, never inside quotes.
 * Exits 0 when both match, 1 with the first difference when they don't.
 *
 * The commands run through sh -c, so only pass commands you would run yourself. Under the
 * frozen clock the per-family spacing never catches up, so a run that has to open many
 * postings offline gets slower with each one: compare on data whose verdicts are saved.
 */

import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const argv = process.argv.slice(2);
const flag = (/** @type {string} */ n) => { const i = argv.indexOf(n); return i === -1 ? null : argv[i + 1]; };
const given = ['--snapshot', '--now', '--a', '--b'].map(flag);
if (given.some((v) => !v)) { console.error('usage: compare.mjs --snapshot DIR --now EPOCH_MS --a CMD --b CMD [--keep DIR]'); process.exit(2); }
const [snapshot, now, a, b] = /** @type {string[]} */ (given);
const work = flag('--keep') ?? mkdtempSync(join(tmpdir(), 'sweeper-compare-'));
mkdirSync(work, { recursive: true });
const here = fileURLToPath(new URL('.', import.meta.url));
/** A path as one shell word. */
const quote = (/** @type {string} */ s) => `'${s.replaceAll("'", "'\\''")}'`;

/** @param {string} name @param {string} cmd */
function runOne(name, cmd) {
  const root = join(work, name, 'root'); const out = join(work, name, 'run.json');
  cpSync(snapshot, root, { recursive: true });
  const env = { ...process.env, TZ: 'America/Los_Angeles', SWEEPER_FROZEN_NOW: now, NODE_OPTIONS: `--import=${JSON.stringify(join(here, 'offline.mjs'))}`, PATH: `${join(here, 'offline-bin')}:${process.env.PATH}` };
  const started = Date.now();
  let stdout; let stderr;
  try { stdout = execFileSync('sh', ['-c', cmd.replaceAll('{root}', quote(root)).replaceAll('{out}', quote(out))], { env, encoding: 'utf8', maxBuffer: 1e9, stdio: ['ignore', 'pipe', 'pipe'] }); } catch (e) { stdout = e.stdout ?? ''; stderr = e.stderr ?? ''; console.error(`${name} exited ${e.status}:\n${stderr.slice(-2000)}`); process.exit(1); }
  writeFileSync(join(work, name, 'stdout.txt'), stdout);
  const run = JSON.parse(readFileSync(out, 'utf8')); delete run.ranAt;
  return { stdout, run: JSON.stringify(run, null, 1), ms: Date.now() - started };
}

const A = runOne('a', a); const B = runOne('b', b);
writeFileSync(join(work, 'a', 'run.normalized.json'), A.run); writeFileSync(join(work, 'b', 'run.normalized.json'), B.run);
const firstDiff = (/** @type {string} */ x, /** @type {string} */ y) => { const xs = x.split('\n'); const ys = y.split('\n'); const i = xs.findIndex((l, k) => l !== ys[k]); return i === -1 && xs.length === ys.length ? null : `line ${i + 1}:\n  a: ${xs[i] ?? '(end)'}\n  b: ${ys[i] ?? '(end)'}`; };
const so = firstDiff(A.stdout, B.stdout); const rj = firstDiff(A.run, B.run);
console.log(`stdout: ${A.stdout.split('\n').length - 1} lines (a) vs ${B.stdout.split('\n').length - 1} (b): ${so ? `DIFFERENT at ${so}` : 'identical'}`);
console.log(`run.json without ranAt: ${A.run.length} bytes (a) vs ${B.run.length} (b): ${rj ? `DIFFERENT at ${rj}` : 'identical'}`);
console.log(`time: a ${A.ms} ms, b ${B.ms} ms; outputs kept in ${work}`);
process.exit(so || rj ? 1 : 0);

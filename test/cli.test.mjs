// The two commands as the sync runs them: what goes to stdout, stderr and the exit status.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { run as find } from '../src/cli/find.mjs';
import { run as sweep } from '../src/cli/sweep.mjs';
import { EXAMPLE_PROFILE, fixtureCopy, withNoNetwork } from './helpers.mjs';

async function cli(/** @type {typeof find} */ cmd, /** @type {string[]} */ argv, /** @type {NodeJS.ProcessEnv} */ env = {}) {
  let out = ''; let err = '';
  const code = await cmd(argv, { env, out: (s) => { out += s; }, err: (s) => { err += s; } });
  return { code, out, err };
}

test('an unknown or mistyped flag stops the run and shows the usage', async () => {
  const r = await cli(find, ['--sinse', '2026-11-01']);
  assert.equal(r.code, 2); assert.equal(r.out, '');
  assert.match(r.err, /Unknown flag --sinse/); assert.match(r.err, /usage: find\.mjs/);
  assert.match((await cli(find, ['--since', '11/01/2026'])).err, /--since must be a day written YYYY-MM-DD/);
  assert.match((await cli(find, ['--since'])).err, /--since needs a value/);
});

test('a missing profile says where it looked and how to make one', async () => {
  const r = await cli(find, ['--cached', '--data', fixtureCopy(), '--profile', '/nonexistent/profile.mjs']);
  assert.equal(r.code, 2);
  assert.match(r.err, /No profile at \/nonexistent\/profile\.mjs\. Copy examples\/profile\.mjs/);
});

test('--out "" counts as unset: the result goes to the data directory', async () => {
  const dir = fixtureCopy();
  const { result: r } = await withNoNetwork(() => cli(find, ['--cached', '--since', '2026-11-01', '--as-of', '2026-12-01', '--data', dir, '--profile', EXAMPLE_PROFILE, '--tracker', join(dir, 'tracker.json'), '--out', '']));
  assert.equal(r.code, 0, r.err);
  assert.equal(JSON.parse(readFileSync(join(dir, 'run.json'), 'utf8')).since, '2026-11-01');
});

test('a cached run prints only the report on stdout', async () => {
  const dir = fixtureCopy();
  const { result: r, fetched } = await withNoNetwork(() => cli(find, ['--cached', '--since', '2026-11-01', '--as-of', '2026-12-01', '--data', dir, '--profile', EXAMPLE_PROFILE, '--tracker', join(dir, 'tracker.json'), '--out', join(dir, 'out.json')]));
  assert.deepEqual(fetched, []);
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /^Since 2026-11-01: \d+ internship postings seen/);
  assert.match(r.out, /\nREADY\n[^]*\nCHECK\n/);
  assert.ok(!/^\d\d:\d\d:\d\d /m.test(r.out), 'no log lines on stdout');
  assert.match(r.err, /^\d\d:\d\d:\d\d info postings /m, 'progress on stderr');
  assert.equal(JSON.parse(readFileSync(join(dir, 'out.json'), 'utf8')).since, '2026-11-01');
});

test('--decline remembers a posting, and saying it twice is harmless', async () => {
  const dir = fixtureCopy();
  for (let i = 0; i < 2; i++) assert.deepEqual(await cli(find, ['--decline', 'gh:123', 'not for me', '--data', dir]), { code: 0, out: 'declined gh:123\n', err: '' });
  const d = JSON.parse(readFileSync(join(dir, 'declined.json'), 'utf8'));
  assert.equal(d['gh:123'].why, 'not for me');
  assert.match((await cli(find, ['--decline'])).err, /--decline needs the posting's key/);
});

test('the sweep runs about once a week and says when it last ran', async () => {
  const dir = fixtureCopy();
  writeFileSync(join(dir, 'sweep.json'), JSON.stringify({ lastRun: new Date().toISOString(), checked: {} }));
  const r = await cli(sweep, [join(dir, 'unused.json'), '--data', dir]);
  assert.equal(r.code, 0);
  assert.equal(JSON.parse(r.out).due, false);
  assert.equal(r.out.split('\n').length, 2, 'one compact line, as before');
  assert.equal((await cli(sweep, [])).code, 2);
});

test('mistakes that used to pass silently now stop with the fix', async () => {
  const base = ['--data', fixtureCopy(), '--profile', EXAMPLE_PROFILE];
  assert.match((await cli(find, ['--export', '--cached'])).err, /--export needs a value, but got the flag --cached/);
  assert.match((await cli(find, ['2026-11-01', ...base])).err, /Unexpected argument 2026-11-01: did you mean --since/);
  assert.match((await cli(find, ['--only', 'greenhose', ...base])).err, /cannot read: greenhose\. Known: greenhouse/);
  assert.match((await cli(find, ['--out', '/nonexistent/dir/run.json', ...base])).err, /The folder for --out/);
  assert.match((await cli(find, ['--tracker', '/nonexistent/tracker.json', '--cached', ...base])).err, /does not exist/);
  const missingExport = await cli(find, ['--export', '/nonexistent/export.json', '--cached', ...base]);
  assert.equal(missingExport.code, 2); assert.match(missingExport.err, /The export file .* does not exist/);
  assert.match((await cli(find, ['--only', '', ...base])).err, /--only needs at least one board kind/);
  assert.match((await cli(find, ['nonsense', ...base])).err, /Unexpected argument nonsense\./);
});

test('the sweep reports closed postings as indented JSON when it is due', async () => {
  const { sweep: runSweep } = await import('../src/sweep.mjs');
  const { HttpError } = await import('../src/http.mjs');
  const dir = fixtureCopy(); const old = '2026-09-01';
  const rows = [{ url: 'n1', Posting: 'https://job-boards.greenhouse.io/acme/jobs/1', Posted: old, Company: 'Acme', Role: 'A' }, { url: 'n2', Posting: 'https://job-boards.greenhouse.io/acme/jobs/2', Posted: old, Company: 'Acme', Role: 'B' }, { url: 'n3', Posting: 'https://example.com/jobs/3', Posted: old, Company: 'Initech', Role: 'C' }];
  writeFileSync(join(dir, 'q.json'), JSON.stringify({ results: [{ j: JSON.stringify(rows) }] }));
  const boards = /** @type {any} */ ({ boards: { greenhouse: { detail: async (/** @type {any} */ j) => { if (j.id === '1') throw new HttpError(404, j.url); return { title: 'B' }; } } }, pageDetail: async () => ({ desc: 'text', guess: true }) });
  const r = /** @type {any} */ (await runSweep({ file: join(dir, 'q.json'), dataDir: dir, max: 150, force: false, boards, clock: () => Date.parse('2026-12-01T12:00:00Z') }));
  assert.equal(r.due, true); assert.equal(r.checked, 3); assert.equal(r.open, 1); assert.equal(r.unknown, 1);
  assert.deepEqual(r.closed.map((/** @type {any} */ c) => c.url), ['n1']);
  const state = JSON.parse(readFileSync(join(dir, 'sweep.json'), 'utf8'));
  assert.deepEqual(Object.keys(state.checked).sort(), ['n1', 'n2'], 'an unknown result is checked again next time');
});

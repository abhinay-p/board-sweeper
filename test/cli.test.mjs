// The two commands as the sync runs them: what goes to stdout, stderr and the exit status.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { run as find } from '../src/cli/find.mjs';
import { run as sweep } from '../src/cli/sweep.mjs';
import { EXAMPLE_PROFILE, fixtureCopy } from './helpers.mjs';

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

test('a cached run prints only the report on stdout', async () => {
  const dir = fixtureCopy();
  const r = await cli(find, ['--cached', '--since', '2026-11-01', '--as-of', '2026-12-01', '--data', dir, '--profile', EXAMPLE_PROFILE, '--tracker', join(dir, 'tracker.json'), '--out', join(dir, 'out.json')]);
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

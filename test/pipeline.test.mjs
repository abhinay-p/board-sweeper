// The whole run, offline, on the synthetic fixture.
import assert from 'node:assert/strict';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { reportLines } from '../src/report.mjs';
import { makeBoards } from '../src/boards/index.mjs';
import { loadProfile } from '../src/profile.mjs';
import { ENGINE_RULES_VERSION, makeRules } from '../src/rules/index.mjs';
import { EXAMPLE_PROFILE, NOW, fixtureCopy, offlineHttp, runFixture, withNoNetwork } from './helpers.mjs';

const GOLDEN = new URL('./fixtures/expected-report.txt', import.meta.url);

test('the report matches the reviewed one, without touching the network', async () => {
  const { result, fetched } = await withNoNetwork(() => runFixture());
  assert.deepEqual(fetched, [], 'a cached run opened nothing over the network');
  const report = `${reportLines(result).join('\n')}\n`;
  if (process.env.UPDATE_GOLDEN) writeFileSync(GOLDEN, report);
  assert.equal(report, readFileSync(GOLDEN, 'utf8'), `The report changed. If the change is intended: raise ENGINE_RULES_VERSION (now ${ENGINE_RULES_VERSION}) in src/rules/index.mjs when a verdict changed (the next live run then opens every posting again), then run UPDATE_GOLDEN=1 npm test and review the diff of test/fixtures/expected-report.txt.`);
});

test('every kept role has the eleven fields the sync reads, in order', async () => {
  const { result } = await withNoNetwork(() => runFixture());
  const lines = reportLines(result).filter((l) => / \| key /.test(l));
  assert.ok(lines.length >= 3);
  for (const l of lines) {
    const f = l.split(' | ');
    assert.match(f[0], /^(Spring|Summer|Fall|Winter) 2027$|^no term$/, l);
    assert.match(f[1], /^\d{4}-\d{2}-\d{2}$|^\?$/, l);
    assert.match(f.at(-2), /^https:\/\//, l);
    assert.match(f.at(-1), /^key \S+$/, l);
  }
});

test('the same data gives the same result twice', async () => {
  const a = await withNoNetwork(() => runFixture()); const b = await withNoNetwork(() => runFixture());
  assert.deepEqual(a.result, b.result);
});

test('reasons are counted under the names the report prints', async () => {
  const { result } = await withNoNetwork(() => runFixture());
  for (const k of ['not an internship title', 'title', 'another term', 'not in the US', 'declined before', 'out of scope', 'already in the tracker', 'outside the date window', 'closed', 'not open to you']) assert.ok(result.rejected[k] >= 1, `expected a posting left out as "${k}": ${JSON.stringify(result.rejected)}`);
});

test('caps hold roles back for the next run, but never Spring or Winter ones', async () => {
  const { result } = await withNoNetwork(() => runFixture());
  const { profile } = await loadProfile(EXAMPLE_PROFILE);
  const { result: capped } = await withNoNetwork(() => runFixture({ rules: makeRules({ ...profile, caps: { hardware: 0, software: 0 } }) }));
  const early = (/** @type {{term: string|null}} */ c) => c.term === 'Spring 2027' || c.term === 'Winter 2027';
  assert.ok(result.found.some((c) => !early(c)) && result.found.some(early), 'the fixture has both kinds');
  assert.equal(capped.later, result.found.filter((c) => !early(c)).length);
  assert.ok([...capped.ready, ...capped.check].every(early));
});

test('a board that fails is counted and remembered, and the run goes on', async () => {
  const dir = fixtureCopy();
  rmSync(join(dir, 'cache/harvest.json')); // so the boards are read, not replayed
  const http = offlineHttp();
  const boards = makeBoards({ http, isIntern: () => true, year: 2027, clock: () => NOW });
  boards.boards.greenhouse = { list: async () => { throw new Error('board exploded'); } };
  boards.boards.lever = { list: async () => [] };
  boards.boards.workday = { list: async () => [] };
  const { result, fetched } = await withNoNetwork(() => runFixture({ dataDir: dir, boards, http, only: ['greenhouse', 'lever'] }));
  assert.deepEqual(fetched, []);
  const stats = /** @type {Record<string, import('../src/types.mjs').BoardStats>} */ (/** @type {unknown} */ (result.boards));
  assert.equal(stats.greenhouse.failed, 1);
  assert.deepEqual(stats.greenhouse.errors, { 'board exploded': 1 });
  assert.equal(stats.lever.read, 1);
  const inv = JSON.parse(readFileSync(join(dir, 'boards.json'), 'utf8'));
  assert.equal(inv['greenhouse|acmerockets'].fails, 1, 'a board that keeps failing is then tried once a week');
  assert.ok(result.found.some((c) => c.company === 'Globex'), 'postings from the lists were still judged');
});

test('one posting that breaks the judging code is left out and reported, not fatal', async () => {
  const { profile } = await loadProfile(EXAMPLE_PROFILE);
  const base = makeRules(profile);
  const rules = { ...base, review: (/** @type {any} */ role, /** @type {any} */ ctx) => { if (role.company === 'Globex') throw new TypeError('a bug in review'); return base.review(role, ctx); } };
  /** @type {[string, any][]} */ const warned = [];
  const log = { info() {}, warn: (/** @type {string} */ e, /** @type {any} */ f) => { warned.push([e, f]); }, every: () => () => {} };
  const { result } = await withNoNetwork(() => runFixture({ rules, log }));
  const failed = warned.filter(([e]) => e === 'posting.failed');
  assert.equal(failed.length, 1);
  assert.match(failed[0][1].error, /a bug in review/);
  assert.equal(result.rejected['could not be judged, a bug (see the log)'], 1);
  assert.ok(!result.found.some((c) => c.company === 'Globex'));
  assert.equal(result.found.length, 4, 'every other posting was judged as before');
});

// The whole run, offline, on the synthetic fixture.
import assert from 'node:assert/strict';
import { readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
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

test('each role line has the fields the sync reads, in order', async () => {
  const { result } = await withNoNetwork(() => runFixture());
  const kept = [...result.ready, ...result.check];
  const lines = reportLines(result).filter((l) => / \| key /.test(l));
  assert.equal(lines.length, kept.length);
  lines.forEach((l, i) => {
    const c = kept[i]; const f = l.split(' | ');
    const expected = [c.term ?? 'no term', c.posted ?? '?', c.company, c.role, c.location, c.area.join(', '), c.verdict === 'yes' ? c.why : `CHECK ${c.why}`, ...(c.checks.length ? [`check: ${c.checks.join('; ')}`] : []), ...(c.notes.length ? [c.notes.join('; ')] : []), c.posting, `key ${c.key}`];
    assert.deepEqual(f, expected, l);
    assert.ok(f.length >= 9 && f.length <= 11);
  });
  assert.ok(lines.some((l) => l.includes(' | check: ')) && lines.some((l) => l.includes('deadline ')), 'the fixture covers the optional fields');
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
  assert.equal(stats.lever.failed, 0, 'other kinds were read as usual');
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
  const { result: clean } = await withNoNetwork(() => runFixture());
  assert.equal(result.found.length, clean.found.length - 1, 'every other posting was judged as before');
});

for (const hook of ['classify', 'screen', 'exclude']) {
  test(`a ${hook} hook that throws for one posting is reported, not fatal`, async () => {
    const { profile } = await loadProfile(EXAMPLE_PROFILE);
    const base = makeRules(profile);
    const bad = (/** @type {any} */ x) => x?.company === 'Globex' || x === 'Globex';
    const rules = { ...base, [hook]: (/** @type {any[]} */ ...a) => { if (bad(a[0])) throw new TypeError(`a bug in ${hook}`); return /** @type {any} */ (base)[hook](...a); } };
    /** @type {string[]} */ const warned = [];
    const log = { info() {}, warn: (/** @type {string} */ e) => { warned.push(e); }, every: () => () => {} };
    const { result } = await withNoNetwork(() => runFixture({ rules, log }));
    assert.deepEqual(warned, ['posting.failed']);
    assert.equal(result.rejected['could not be judged, a bug (see the log)'], 1);
    const { result: clean } = await withNoNetwork(() => runFixture());
    assert.equal(result.found.length, clean.found.length - 1);
  });
}

test('an uncapped hook that throws counts the role against its cap', async () => {
  const { profile } = await loadProfile(EXAMPLE_PROFILE);
  // With every cap at 0, a role is shown only if uncapped() frees it; a throwing hook must free nothing.
  const rules = { ...makeRules({ ...profile, caps: { hardware: 0, software: 0 } }), uncapped: () => { throw new Error('bug'); } };
  /** @type {string[]} */ const warned = [];
  const log = { info() {}, warn: (/** @type {string} */ e) => { warned.push(e); }, every: () => () => {} };
  const { result } = await withNoNetwork(() => runFixture({ rules, log }));
  assert.ok(result.found.length > 0);
  assert.equal(result.later, result.found.length, 'every role was counted against its cap');
  assert.equal(result.ready.length + result.check.length, 0);
  assert.equal(warned.filter((e) => e === 'uncapped.failed').length, result.found.length);
});

test('a corrupt saved list is reported as that list failing; the run goes on', async () => {
  const dir = fixtureCopy();
  writeFileSync(join(dir, 'cache/list-simplify.json'), '<html>not json');
  const { result, fetched } = await withNoNetwork(() => runFixture({ dataDir: dir }));
  assert.deepEqual(fetched, []);
  assert.match(result.listErrors.simplify, /is not valid JSON/);
  assert.ok(!result.found.some((c) => c.company === 'Globex'), 'nothing read from the broken list');
  assert.ok(result.found.length >= 3);
});

test('a bad answer from a list never replaces its good saved copy', async () => {
  const dir = fixtureCopy(); const f = join(dir, 'cache/list-simplify.json'); const before = readFileSync(f, 'utf8');
  utimesSync(f, new Date(NOW - 864e5), new Date(NOW - 864e5)); // a day old at NOW, so it is fetched again
  const real = globalThis.fetch;
  globalThis.fetch = /** @type {typeof fetch} */ (async (url) => (String(url).includes('githubusercontent') ? new Response('<html>maintenance</html>', { status: 200 }) : new Response('', { status: 404 })));
  try {
    const result = await runFixture({ dataDir: dir, cached: false, only: [], clock: () => NOW });
    assert.match(result.listErrors.simplify, /JSON/);
  } finally { globalThis.fetch = real; }
  assert.equal(readFileSync(f, 'utf8'), before);
});

test('earlier verdicts are reused within their window and reopened after it', async () => {
  const dir = fixtureCopy(); const day = 864e5;
  const seen = JSON.parse(readFileSync(join(dir, 'seen.json'), 'utf8'));
  const mem = (/** @type {string} */ title, /** @type {number} */ age, /** @type {object} */ v) => ({ title, firstSeen: NOW - 20 * day, lastSeen: NOW - age, checked: NOW - age, ...v });
  // On a board: reused for 7 days. Known only from a list: for 1 day.
  seen.postings['gh:9000001'] = mem('Propulsion Test Engineering Intern (Summer 2027)', 6 * day, { rejected: 'out of scope: remembered', posted: '2026-11-20' });
  seen.postings['gh:9000012'] = mem('Hardware Engineering Intern', 8 * day, { rejected: 'out of scope: stale memory', posted: '2026-11-27' });
  seen.postings['lever:aaaa-1111'] = mem('Robotics Software Intern - Winter 2027', 2 * day, { dup: true, posted: '2026-11-28' });
  seen.postings['ashby:1234-abcd'] = mem('Embedded Systems Intern', 2 * day, { rejected: 'out of scope: list memory', posted: '2026-11-27' });
  seen.postings['url:initech.example.com/careers/42'] = mem('Hardware Intern', day / 2, { kept: { key: 'url:initech.example.com/careers/42', company: 'Initech', title: 'Hardware Intern', req: '', term: null, posted: '2026-11-29', posting: 'https://initech.example.com/careers/42', location: 'Denver, CO', lane: 'hardware', area: ['Hardware'], verdict: 'yes', why: 'remembered', quote: '', notes: [], about: '', sources: [], checks: [], hard: false }, posted: '2026-11-29' });
  writeFileSync(join(dir, 'seen.json'), JSON.stringify(seen));
  const { result } = await withNoNetwork(() => runFixture({ dataDir: dir }));
  const samples = Object.values(result.samples).flat().map((s) => s[4]);
  assert.ok(samples.includes('out of scope: remembered'), 'a 6-day-old board verdict is reused');
  assert.ok(!samples.includes('out of scope: stale memory'), 'an 8-day-old board verdict is not');
  assert.ok(samples.includes('already in the tracker') && !result.found.some((c) => c.key === 'lever:aaaa-1111'), 'a remembered duplicate stays out');
  assert.ok(!samples.includes('out of scope: list memory') && result.found.some((c) => c.company === 'Globex'), 'a 2-day-old list-only verdict is reopened');
  assert.equal(result.found.find((c) => c.company === 'Initech')?.why, 'remembered', 'a fresh kept verdict is reused as it was');
});

test('a saved list that cannot be read is fetched whole again and replaced; a non-list answer is not saved', async () => {
  const dir = fixtureCopy(); const f = join(dir, 'cache/list-simplify.json'); const good = readFileSync(f, 'utf8');
  writeFileSync(f, '<html>truncated'); utimesSync(f, new Date(NOW - 864e5), new Date(NOW - 864e5));
  writeFileSync(join(dir, 'cache/list-etags.json'), JSON.stringify({ 'https://raw.githubusercontent.com/SimplifyJobs/Summer2027-Internships/dev/.github/scripts/listings.json': 'W/"x"' }));
  const real = globalThis.fetch; /** @type {(string|null)[]} */ const sentTags = [];
  globalThis.fetch = /** @type {typeof fetch} */ (async (url, init) => {
    if (!String(url).includes('SimplifyJobs')) return new Response('', { status: 404 });
    const tag = /** @type {any} */ (init?.headers)?.['If-None-Match'] ?? null; sentTags.push(tag);
    return tag ? new Response(null, { status: 304 }) : new Response(good, { status: 200 });
  });
  try {
    const r1 = await runFixture({ dataDir: dir, cached: false, only: [] });
    assert.deepEqual(sentTags, [null], 'no etag is sent for an unreadable copy');
    assert.equal(r1.listErrors.simplify, undefined);
    assert.equal(readFileSync(f, 'utf8'), good, 'the full answer replaced the broken copy');
    globalThis.fetch = /** @type {typeof fetch} */ (async (url) => (String(url).includes('SimplifyJobs') ? new Response('{"message":"rate limited"}', { status: 200 }) : new Response('', { status: 404 })));
    utimesSync(f, new Date(NOW - 864e5), new Date(NOW - 864e5));
    const r2 = await runFixture({ dataDir: dir, cached: false, only: [] });
    assert.match(r2.listErrors.simplify, /not a list of postings/);
    assert.equal(readFileSync(f, 'utf8'), good, 'a non-list answer never replaces the copy');
  } finally { globalThis.fetch = real; }
});

/** Whether a run saw a company's posting at all, kept or left out. @param {any} r @param {string} company */
const saw = (r, company) => r.found.some((/** @type {any} */ c) => c.company === company) || Object.values(r.samples).flat().some((/** @type {any} */ x) => x[0] === company);

test('a table list that answers with no postings keeps its saved copy, and a 304 reuses the saved rows', async () => {
  const dir = fixtureCopy(); const f = join(dir, 'cache/list-notify.json'); const good = readFileSync(f, 'utf8');
  utimesSync(f, new Date(NOW - 864e5), new Date(NOW - 864e5));
  const real = globalThis.fetch;
  globalThis.fetch = /** @type {typeof fetch} */ (async (url) => (String(url).includes('notify-careers') ? new Response('<html>moved</html>', { status: 200, headers: { etag: 'W/"bad"' } }) : new Response('', { status: 404 })));
  try {
    const r = await runFixture({ dataDir: dir, cached: false, only: [] });
    assert.match(r.listErrors.notify, /no table rows/);
    assert.equal(readFileSync(f, 'utf8'), good);
    assert.ok(saw(r, 'Vandelay Industries'), 'the saved rows were still used');
    writeFileSync(join(dir, 'cache/list-etags.json'), JSON.stringify({ 'https://raw.githubusercontent.com/notify-careers/summer-2027-engineering-internships-us/main/README.md': 'W/"ok"' }));
    utimesSync(f, new Date(NOW - 864e5), new Date(NOW - 864e5));
    globalThis.fetch = /** @type {typeof fetch} */ (async (url) => (String(url).includes('notify-careers') ? new Response(null, { status: 304 }) : new Response('', { status: 404 })));
    const r2 = await runFixture({ dataDir: dir, cached: false, only: [] });
    assert.equal(r2.listErrors.notify, undefined);
    assert.ok(saw(r2, 'Vandelay Industries'));
  } finally { globalThis.fetch = real; }
});

test('boardLanes makes a table-listed company board one to read every run', async () => {
  const { profile } = await loadProfile(EXAMPLE_PROFILE);
  const weight = async (/** @type {string[]} */ lanes) => {
    const dir = fixtureCopy(); rmSync(join(dir, 'cache/harvest.json'));
    const p = { ...profile, boardLanes: lanes };
    const http = offlineHttp(); const boards = makeBoards({ http, isIntern: () => true, year: 2027, clock: () => NOW });
    for (const k of Object.keys(boards.boards)) boards.boards[k] = { list: async () => [] };
    await withNoNetwork(() => runFixture({ dataDir: dir, profile: p, rules: makeRules(p), boards, http, cached: false }));
    return JSON.parse(readFileSync(join(dir, 'boards.json'), 'utf8'))['lever|vandelay'].weight;
  };
  assert.equal(await weight(['hardware']), 2);
  assert.equal(await weight([]), 1);
});

test('a profile that lists neither new list gets the same report as before they existed', async () => {
  const { profile } = await loadProfile(EXAMPLE_PROFILE);
  const lists = Object.fromEntries(Object.entries(profile.lists).filter(([k]) => !['notify', 'spacejobs'].includes(k)));
  const p = { ...profile, lists, boardLanes: undefined };
  const { result } = await withNoNetwork(() => runFixture({ profile: p, rules: makeRules(p) }));
  const { result: full } = await withNoNetwork(() => runFixture());
  assert.deepEqual(result.found.map((c) => c.key), full.found.filter((c) => !['Vandelay Industries', 'Kessler Orbital'].includes(c.company)).map((c) => c.key));
});

test('a JSON list that answers with no postings keeps a saved copy that has some', async () => {
  const dir = fixtureCopy(); const f = join(dir, 'cache/list-spacejobs.json'); const good = readFileSync(f, 'utf8');
  utimesSync(f, new Date(NOW - 864e5), new Date(NOW - 864e5));
  const real = globalThis.fetch;
  globalThis.fetch = /** @type {typeof fetch} */ (async (url) => (String(url).includes('spacejobsnow') ? new Response('{"internships":[{"company":"A","in_us":false}]}', { status: 200 }) : new Response('', { status: 404 })));
  try {
    const r = await runFixture({ dataDir: dir, cached: false, only: [] });
    assert.match(r.listErrors.spacejobs, /no postings, so the saved copy is kept/);
    assert.equal(readFileSync(f, 'utf8'), good);
  } finally { globalThis.fetch = real; }
});

test('a classify that throws while weighing a list link is logged', async () => {
  const { profile } = await loadProfile(EXAMPLE_PROFILE);
  const p = { ...profile, classify: () => { throw new Error('bug'); } };
  /** @type {string[]} */ const warned = [];
  const log = { info() {}, warn: (/** @type {string} */ e) => { warned.push(e); }, every: () => () => {} };
  await withNoNetwork(() => runFixture({ profile: p, rules: makeRules(p), log }));
  assert.ok(warned.includes('board-lead.failed'));
});

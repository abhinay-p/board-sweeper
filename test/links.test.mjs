import assert from 'node:assert/strict';
import test from 'node:test';
import { boardOf, mergeInventory, postingKey } from '../src/links.mjs';

test('one posting has one key, whatever link it came from', () => {
  const same = (/** @type {string} */ a, /** @type {string} */ b) => assert.equal(postingKey(a), postingKey(b));
  same('https://boards.greenhouse.io/acme/jobs/123456?gh_src=x', 'https://job-boards.greenhouse.io/acme/jobs/123456');
  same('https://acme.com/careers?gh_jid=123456', 'https://job-boards.greenhouse.io/acme/jobs/123456');
  same('https://jobs.ashbyhq.com/acme/0c88b508-432d-442d-aa5f-486e08aaf5a7/application', 'https://jobs.ashbyhq.com/acme/0c88b508-432d-442d-aa5f-486e08aaf5a7');
  same('https://acme.wd1.myworkdayjobs.com/en-US/Ext/job/Austin-TX/Intern_R123456', 'https://acme.wd1.myworkdayjobs.com/Ext/job/Austin-TX/Intern_R123456-1');
  same('https://example.com/careers/42?utm_source=x', 'https://www.example.com/careers/42/apply');
  assert.notEqual(postingKey('https://job-boards.greenhouse.io/acme/jobs/1'), postingKey('https://job-boards.greenhouse.io/acme/jobs/2'));
  assert.equal(postingKey('not a url'), null);
});

test('boards are named from their links', () => {
  assert.deepEqual(boardOf('https://acme.wd1.myworkdayjobs.com/en-US/Ext/job/Austin-TX/Intern_R123456'), { kind: 'workday', board: 'acme.wd1.myworkdayjobs.com/acme/Ext', id: 'R123456' });
  assert.deepEqual(boardOf('https://jobs.eu.lever.co/acme/abc'), { kind: 'lever', board: 'eu:acme', id: 'abc' });
  assert.equal(boardOf('https://example.com/careers/42'), null);
});

test('the inventory keeps the highest weight a board was ever given', () => {
  const inv = mergeInventory({}, [{ link: 'https://job-boards.greenhouse.io/acme/jobs/1', company: 'Acme', weight: 1 }, { link: 'https://job-boards.greenhouse.io/acme/jobs/2', weight: 2.5 }], [{ kind: 'lever', board: 'globex', company: 'Globex' }]);
  assert.equal(inv['greenhouse|acme'].weight, 2.5);
  assert.equal(inv['greenhouse|acme'].company, 'Acme');
  assert.equal(inv['lever|globex'].weight, 3, 'seeds are read every run');
  mergeInventory(inv, [{ link: 'https://job-boards.greenhouse.io/acme/jobs/3', weight: 1 }], []);
  assert.equal(inv['greenhouse|acme'].weight, 2.5);
});

test('table lists: rows, "↳" for the company above, dates as days not after now', async () => {
  const { PARSE, monthDay } = await import('../src/lists.mjs');
  const md = ['| Company | Role | Location | Apply | Date |', '| --- | --- | --- | --- | --- |', '| **[Acme](https://acme.example)** | Test Intern | Austin, TX | [Apply](https://job-boards.greenhouse.io/acme/jobs/1) | Nov 30 |', '| ↳ | Thermal Intern | Austin, TX | [Apply](https://job-boards.greenhouse.io/acme/jobs/2) | Dec 3 |', '| Globex | No link | Austin, TX | closed | Nov 1 |'].join('\n');
  const now = Date.parse('2026-12-01T20:00:00Z');
  assert.deepEqual(PARSE.notify(md, now), [
    { company: 'Acme', title: 'Test Intern', location: 'Austin, TX', url: 'https://job-boards.greenhouse.io/acme/jobs/1', posted: '2026-11-30' },
    { company: 'Acme', title: 'Thermal Intern', location: 'Austin, TX', url: 'https://job-boards.greenhouse.io/acme/jobs/2', posted: '2025-12-03' },
  ]);
  assert.equal(monthDay('soon', now), null);
  assert.deepEqual(PARSE.spacejobs(JSON.stringify({ internships: [{ company: 'A', title: 'T', location: 'L', url: 'u', posted: 'p', term: 'Summer 2027' }, { company: 'B', in_us: false }] }), now).map((r) => r.company), ['A']);
});

test('table cells may hold escaped pipes, and the posting link is the Apply column\'s', async () => {
  const { tableRows } = await import('../src/lists.mjs');
  const rows = tableRows(['| Acme | Test \\| Validation Intern | Austin, TX | [Apply](https://job-boards.greenhouse.io/acme/jobs/1) | Nov 30 | [Notify](https://notify.example/x) |'].join('\n'), (c) => c[4]);
  assert.deepEqual(rows, [{ company: 'Acme', title: 'Test | Validation Intern', location: 'Austin, TX', url: 'https://job-boards.greenhouse.io/acme/jobs/1', posted: 'Nov 30' }]);
  const closed = ['| Acme | T [docs](https://docs.example/d) | Austin, TX | Closed | Nov 30 |', '| Acme | T | Austin, TX | 🔒 | Nov 30 | [Notify](https://n.example/x) |'].join('\n');
  assert.deepEqual(tableRows(closed, (c) => c[4]), [], 'a row without an Apply link is skipped, whatever else it links to');
});

test('list dates: impossible days are none, and a day just ahead of the clock is not last year', async () => {
  const { monthDay, PARSE } = await import('../src/lists.mjs');
  const now = Date.parse('2026-12-01T20:00:00Z');
  assert.equal(monthDay('Nov 31', now), null);
  assert.equal(monthDay('Feb 29', now), null);
  assert.equal(monthDay('Dec 2', now), '2026-12-02');
  assert.equal(monthDay('Dec 9', now), '2025-12-09');
  assert.equal(monthDay('Jan 1', new Date(2026, 11, 31, 23, 30).getTime()), '2027-01-01', 'read late on Dec 31, Jan 1 is the coming day');
  assert.equal(monthDay('Jan 5', new Date(2026, 11, 31, 23, 30).getTime()), '2026-01-05');
  assert.equal(monthDay('Dec 31', new Date(2027, 0, 1, 8).getTime()), '2026-12-31');
  assert.throws(() => PARSE.notify('<html>moved</html>', now), /no table rows/);
  assert.throws(() => PARSE.spacejobs('{"error":"x"}', now), /no "internships" list/);
  assert.equal(PARSE.spacejobs(JSON.stringify({ internships: [{ company: 'A', term: 'Spring 2027' }] }), now)[0].term, 'Spring 2027');
});

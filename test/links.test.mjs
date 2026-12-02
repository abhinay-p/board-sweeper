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

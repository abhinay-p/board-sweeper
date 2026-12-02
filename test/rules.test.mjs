// The generic rules, with the example profile's year (2027) and graduation (May 2028).
import assert from 'node:assert/strict';
import test from 'node:test';
import profile from '../examples/profile.mjs';
import { makeRules } from '../src/rules/index.mjs';

const rules = makeRules(profile);
const pad = ' Work with a great team on hardware. '.repeat(8);

test('graduation windows are judged against the profile, May 2028 here', () => {
  for (const t of ['Must graduate between December 2027 and June 2028.', 'Graduating in 2028.', 'Pursuing a BS; graduating May 2028 or later.']) assert.equal(rules.eligibility(pad + t).verdict, 'yes', t);
  for (const t of ['Must graduate by January 2028.', 'Expected graduation date between December 2026 and June 2027.']) assert.equal(rules.eligibility(pad + t).verdict, 'no', t);
  assert.equal(rules.eligibility(`${pad}Must graduate by January 2028.`).why, 'graduation window excludes May 2028', 'the reason names the profile’s month');
  assert.equal(makeRules({ ...profile, graduation: { year: 2028, month: 1 } }).eligibility(`${pad}Must graduate by January 2028.`).verdict, 'yes', 'another profile, another verdict');
});

test('terms follow the profile’s year', () => {
  assert.equal(rules.termOf('Winter/Spring 2027 Intern').term, 'Spring 2027');
  assert.equal(rules.termOf('Summer Intern', 'Runs June 2027 through August 2027.').term, 'Summer 2027');
  assert.equal(rules.termOf('Fall 2026 Co-op').stale, true);
  const next = makeRules({ ...profile, year: 2028 });
  assert.equal(next.termOf('Spring 2028 Co-op').term, 'Spring 2028');
  assert.equal(next.termOf('Spring 2027 Co-op').stale, true);
  assert.equal(next.titleReject('2027 Summer Intern'), 'for 2027');
  assert.equal(rules.titleReject('2027 Summer Intern'), null);
});

test('titles, places and names', () => {
  assert.equal(rules.isIntern('Director, Internal Communications'), false);
  assert.equal(rules.titleReject('PhD Research Intern'), 'PhD');
  assert.equal(rules.country(['Paris, TX']), 'us');
  assert.equal(rules.country(['Toronto, ON, Canada']), 'abroad');
  assert.equal(rules.country(['Remote']), 'unknown');
  assert.equal(rules.companyKey('Alphabet Inc.'), 'google', 'profile aliases apply');
  assert.equal(rules.companyKey('Acme Rockets, Inc.'), rules.companyKey('Acme Rockets'));
  assert.equal(rules.titleKey('2027 Electrical Engineering Intern (R10260307)'), 'electrical engineering');
});

test('deadlines without a year are the next such day', () => {
  assert.equal(rules.deadlineDay('March 3', new Date('2026-12-01T12:00:00')), '2027-03-03');
  assert.equal(rules.deadlineDay('Dec 15', new Date('2026-12-01T12:00:00')), '2026-12-15');
  assert.equal(rules.deadlineDay('2/1/2027'), '2027-02-01');
  assert.equal(rules.deadlineDay('soon'), null);
});

test('order: Spring and Winter first, then newest, then company and title', () => {
  const r = [['Summer 2027', '2026-11-24', 'b'], ['Spring 2027', '2026-11-12', 'a'], [null, '2026-11-25', 'c'], ['Winter 2027', '2026-11-20', 'd'], ['Summer 2027', '2026-11-24', 'a']].map(([term, posted, company], i) => ({ term, posted, company, title: String(i) }));
  assert.deepEqual(r.sort(rules.byPriority).map((x) => x.title), ['3', '1', '2', '4', '0']);
});

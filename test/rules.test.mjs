// The generic rules, with the example profile's year (2027) and graduation (May 2028).
import assert from 'node:assert/strict';
import test from 'node:test';
import profile from '../examples/profile.mjs';
import { makeRules } from '../src/rules/index.mjs';

const rules = makeRules(profile);
const pad = ' Work with a great team on hardware. '.repeat(8);

test('graduation windows are judged against the profile, May 2028 here', () => {
  for (const t of ['Must graduate between December 2027 and June 2028.', 'Graduating in 2028.', 'Pursuing a BS; graduating May 2028 or later.']) assert.deepEqual([rules.eligibility(pad + t).verdict, rules.eligibility(pad + t).why], ['yes', 'graduation window fits'], t);
  assert.equal(rules.eligibility(pad).why, 'no degree or graduation limit stated', 'with no window the reason says so, so the cases above really read one');
  for (const t of ['Must graduate by January 2028.', 'Expected graduation date between December 2026 and June 2027.']) assert.equal(rules.eligibility(pad + t).verdict, 'no', t);
  assert.equal(rules.eligibility(`${pad}Must graduate by January 2028.`).why, 'graduation window excludes May 2028', 'the reason names the profile’s month');
  assert.equal(makeRules({ ...profile, graduation: { year: 2028, month: 1 } }).eligibility(`${pad}Must graduate by January 2028.`).why, 'graduation window fits', 'another profile, another verdict');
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

test('a profile without the optional hooks gets neutral defaults', () => {
  // Only what makeRules needs; the CLI's profile check asks for the rest.
  const bare = makeRules(/** @type {any} */ ({ rulesVersion: '1', year: 2027, graduation: { year: 2028, month: 5 }, classify: () => ({ lane: null, areas: [], why: '' }) }));
  assert.equal(bare.exclude('Acme'), null);
  assert.equal(bare.screen({ title: 't', company: 'c', locations: [], term: null }, { lane: 'x', areas: [], why: '' }), null);
  assert.deepEqual(bare.review({ title: 't', company: 'c', desc: '', lane: 'x' }, { lane: { lane: 'x', areas: [], why: '' }, prior: { areas: [], hardware: null } }), {});
  assert.equal(bare.uncapped({ term: 'Spring 2027', lane: 'x' }), false);
  assert.deepEqual(bare.legacyVersions, []);
});

test('the default prior is fresh on every call, so one profile cannot change another', () => {
  const pushing = makeRules({ ...profile, classify: (_r, prior) => { prior.areas.push('X'); return { lane: null, areas: [...prior.areas], why: '' }; } });
  const role = { title: 'Intern', company: 'Acme', locations: [], term: null };
  pushing.classify(role); pushing.classify(role);
  assert.deepEqual(makeRules({ ...profile, classify: (_r, prior) => ({ lane: null, areas: prior.areas, why: '' }) }).classify(role).areas, []);
  assert.ok(Object.isFrozen(rules) && Object.isFrozen(rules.vocab.R), 'shared pieces cannot be reassigned');
});

test('the rules version changes with every input that changes verdicts', () => {
  const v = (/** @type {object} */ over) => makeRules({ ...profile, ...over }).version;
  const base = v({});
  for (const over of [{ rulesVersion: 'example-2' }, { year: 2028 }, { graduation: { year: 2028, month: 6 } }, { companyAliases: [[/^initech\b/, 'initrode']] }]) assert.notEqual(v(over), base, JSON.stringify(over));
  assert.equal(v({ caps: { hardware: 1 } }), base, 'caps decide how many are shown, not verdicts');
});

test('a profile the rules cannot use is refused with the fix', () => {
  assert.throws(() => makeRules({ ...profile, year: 2031 }), /year must be a whole year from 2025 to 2028.*widened first/);
  assert.throws(() => makeRules({ ...profile, graduation: { year: 2028, month: 13 } }), /month 1-12/);
  assert.throws(() => makeRules({ ...profile, graduation: /** @type {any} */ (undefined) }), /graduation must be/);
  assert.throws(() => makeRules({ ...profile, rulesVersion: /** @type {any} */ (undefined) }), /rulesVersion must be a non-empty string/);
  assert.throws(() => makeRules({ ...profile, classify: /** @type {any} */ (undefined) }), /classify must be a function/);
  assert.throws(() => makeRules({ ...profile, companyAliases: [[/acme/g, 'acme']] }), /must not use the g or y flag/);
});

test('the example caps Spring and Winter software, but never Spring and Winter hardware', () => {
  assert.equal(rules.uncapped({ term: 'Spring 2027', lane: 'hardware' }), true);
  assert.equal(rules.uncapped({ term: 'Spring 2027', lane: 'software' }), false);
  assert.equal(rules.uncapped({ term: 'Summer 2027', lane: 'hardware' }), false);
});

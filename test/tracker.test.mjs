import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { companyKey, titleKey } from '../src/rules/names.mjs';
import { inTracker, loadTracker, readExport, sameTitle } from '../src/tracker.mjs';
import { fixtureCopy } from './helpers.mjs';

const keys = { companyKey: (/** @type {string} */ n) => companyKey(n, []), titleKey };

test('a posting the tracker has is a duplicate, by link, requisition or an emailed title', () => {
  const rows = [
    { company: 'Acme Rockets', role: 'Systems Engineer Intern (19620)', status: 'Applied', applied: '2026-10-20', added: '2026-10-21 10:00:00Z', posting: null, term: null, notes: null },
    { company: 'Globex', role: 'Test Engineering Intern Summer 2027', status: 'Applied', applied: '2026-11-15', added: '2026-11-15 20:00:00Z', posting: null, term: 'Summer 2027', notes: null },
  ];
  const tracker = { rows, keys: new Map(), byCompany: new Map(rows.map((r) => [keys.companyKey(r.company), [r]])) };
  const p = (/** @type {any} */ o) => inTracker(tracker, { kind: 'greenhouse', key: 'x', posted: '2026-11-12', term: null, ...o }, keys);
  assert.ok(p({ company: 'Acme Rockets', title: 'Systems Engineer - Intern', kind: 'eightfold', req: '19620' }).dup, 'same requisition');
  assert.ok(!p({ company: 'Acme Rockets', title: 'Systems Engineer - Intern', kind: 'eightfold', req: '28125' }).dup, 'another requisition');
  assert.ok(p({ company: 'Globex Inc', title: 'Test Engineering Intern Summer 2027', term: 'Summer 2027' }).dup, 'applied by email after it was posted');
  assert.ok(p({ company: 'Globex', title: 'Test Engineering Intern Summer 2027', term: 'Summer 2027', posted: '2026-11-24' }).similar, 'posted again later');
});

test('one title written two ways is one role, but short titles are not guessed', () => {
  assert.ok(sameTitle(titleKey("Robotics Engineering Intern: Systems & Applications (Winter '27, January start)"), titleKey("Robotics Engineering Intern: Systems & Applications - Winter '27 - January Start")));
  assert.ok(!sameTitle(titleKey('Electrical Intern'), titleKey('Electrical Intern - Power')));
});

test('exports are read from a saved query result or a plain array, and incomplete rows skipped', () => {
  const rows = [{ url: 'n1', Company: 'Acme', Role: 'Intern', Status: 'Applied', Added: '2026-11-01T00:00:00Z', Area: '["Hardware"]' }, { url: 'n2', Company: 'Acme', Role: '', Status: 'Applied', Added: '2026-11-01' }, { url: 'n3', Company: 'Acme', Role: 'X', Status: 'Maybe', Added: '2026-11-01' }];
  assert.deepEqual(readExport({ results: [{ j: JSON.stringify(rows) }] }).map((r) => r.notionUrl), ['n1']);
  assert.deepEqual(readExport(rows)[0].area, ['Hardware']);
  assert.throws(() => readExport({ results: [{ notj: 1 }] }), /Pass the file the export query saved/);
});

test('--as-of hides rows added on or after the day', () => {
  const dir = fixtureCopy(); const f = join(dir, 'tracker.json');
  assert.equal(loadTracker({ trackerFile: f, asOf: '2026-12-01' }, keys.companyKey).rows.length, 1);
  assert.equal(loadTracker({ trackerFile: f }, keys.companyKey).rows.length, 2);
  assert.equal(loadTracker({}, keys.companyKey).rows.length, 0, 'no tracker named: nothing is tracked');
});

test('a tracker file that is named but missing or shapeless stops the run with the fix', () => {
  const dir = fixtureCopy();
  assert.throws(() => loadTracker({ trackerFile: join(dir, 'missing.json') }, keys.companyKey), /does not exist\. Fix --tracker or SWEEPER_TRACKER/);
  writeFileSync(join(dir, 'flat.json'), '[]');
  assert.throws(() => loadTracker({ trackerFile: join(dir, 'flat.json') }, keys.companyKey), /has no "rows" object/);
});

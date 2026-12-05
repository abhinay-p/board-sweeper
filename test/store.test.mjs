import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { silentLog } from '../src/log.mjs';
import { loadSeen, readJson, saveSeen, writeJson, writeText } from '../src/store.mjs';
import { fixtureCopy } from './helpers.mjs';

const seenFile = (/** @type {object} */ data) => { const f = join(fixtureCopy(), 'seen.json'); writeFileSync(f, JSON.stringify(data)); return f; };
const posting = { title: 'T', firstSeen: 1, lastSeen: Date.parse('2026-11-30'), checked: 1, rejected: 'closed' };

test('verdicts made by the same rules are kept', () => {
  assert.equal(Object.keys(loadSeen(seenFile({ rules: '1.a', postings: { k: posting }, links: {} }), '1.a', [], silentLog).postings).length, 1);
});

test('verdicts from a replaced rules version the profile vouches for are adopted, not thrown away', () => {
  /** @type {string[]} */ const events = [];
  const log = { info: (/** @type {string} */ e) => { events.push(e); }, warn: (/** @type {string} */ e) => { events.push(e); }, every: () => () => {} };
  const s = loadSeen(seenFile({ rules: '998ae01c06fd', postings: { k: posting }, links: { a: 'b' } }), '1.a', ['998ae01c06fd'], log);
  assert.equal(s.rules, '1.a');
  assert.deepEqual(Object.keys(s.postings), ['k']);
  assert.deepEqual(s.links, { a: 'b' });
  assert.deepEqual(events, ['seen.adopted']);
});

test('verdicts from other rules are dropped, and the log says why', () => {
  /** @type {string[]} */ const events = [];
  const log = { info: (/** @type {string} */ e) => { events.push(e); }, warn: (/** @type {string} */ e) => { events.push(e); }, every: () => () => {} };
  const s = loadSeen(seenFile({ rules: '0.old', postings: { k: posting }, links: {} }), '1.a', ['998ae01c06fd'], log);
  assert.deepEqual(s.postings, {});
  assert.deepEqual(events, ['seen.reset']);
});

test('saving drops postings no run has seen for 30 days', () => {
  const f = seenFile({}); const now = Date.parse('2026-12-31');
  saveSeen(f, { rules: '1.a', postings: { old: posting, fresh: { ...posting, lastSeen: now } }, links: {} }, now);
  assert.deepEqual(Object.keys(JSON.parse(readFileSync(f, 'utf8')).postings), ['fresh']);
});

test('a broken data file says which file and what to do', () => {
  const f = seenFile({}); writeFileSync(f, '{"rules": ');
  assert.throws(() => readJson(f, null), (e) => e instanceof Error && e.message.startsWith(f) && /move it aside/.test(e.message));
});

test('files are written whole, and sweep.json keeps its trailing newline', () => {
  const dir = fixtureCopy();
  writeJson(join(dir, 'a.json'), { x: 1 }); writeJson(join(dir, 'b.json'), { x: 1 }, { newline: true });
  assert.equal(readFileSync(join(dir, 'a.json'), 'utf8'), '{\n "x": 1\n}');
  assert.equal(readFileSync(join(dir, 'b.json'), 'utf8'), '{\n "x": 1\n}\n');
});

test('a write that fails leaves no temporary file behind', () => {
  const dir = fixtureCopy(); mkdirSync(join(dir, 'taken'));
  assert.throws(() => writeText(join(dir, 'taken'), 'x'));
  assert.deepEqual(readdirSync(dir).filter((f) => f.endsWith('.tmp')), []);
});

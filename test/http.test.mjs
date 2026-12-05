// Requests against a local server: the throttle's limits and the retry rules.
import assert from 'node:assert/strict';
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:http';
import test from 'node:test';
import { HttpError, createHttp } from '../src/http.mjs';

/** A server whose route says what to answer; Retry-After keeps retry waits short. */
async function serve() {
  const hits = new Map(); let active = 0; let most = 0;
  const server = createServer(async (req, res) => {
    const path = req.url ?? ''; hits.set(path, (hits.get(path) ?? 0) + 1);
    active += 1; most = Math.max(most, active);
    await new Promise((r) => setTimeout(r, path.startsWith('/slow') ? 30 : 0));
    active -= 1;
    const n = hits.get(path);
    const status = path.startsWith('/404') ? 404 : path.startsWith('/500') ? 500 : path.startsWith('/429once') && n === 1 ? 429 : 200;
    res.writeHead(status, { 'Content-Type': 'application/json', 'Retry-After': '0.01' }).end(JSON.stringify({ path, n }));
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', () => r(undefined)));
  const { port } = /** @type {import('node:net').AddressInfo} */ (server.address());
  return { url: (/** @type {string} */ p) => `http://127.0.0.1:${port}${p}`, hits, most: () => most, close: () => server.close() };
}

test('a family never has more requests running than its limit', async () => {
  const s = await serve();
  try {
    const http = createHttp({ limits: { t: [2, 0] } });
    const all = await Promise.all(Array.from({ length: 8 }, (_, i) => http.getJson('t', s.url(`/slow/${i}`))));
    assert.equal(all.length, 8);
    assert.equal(s.most(), 2, 'exactly the limit at once: never more, and not serialised to one');
  } finally { s.close(); }
});

test('"too many requests" is retried, widens the family\'s gap and says so once', async () => {
  const s = await serve();
  try {
    /** @type {[string, any][]} */ const warned = [];
    const http = createHttp({ limits: { t: [2, 0] }, log: { info() {}, warn: (e, f) => { warned.push([e, f]); }, every: () => () => {} } });
    assert.deepEqual(await http.getJson('t', s.url('/429once')), { path: '/429once', n: 2 });
    assert.equal(http.snapshot().t.gap_ms, 500);
    assert.equal(http.snapshot().t.throttled, 1);
    assert.deepEqual(warned.map(([e, f]) => [e, f.family, f.gap_ms]), [['http.throttled', 't', 500]]);
  } finally { s.close(); }
});

test('a 404 is not retried; a 500 is, up to the tries allowed; both end in HttpError', async () => {
  const s = await serve();
  try {
    const http = createHttp({ limits: { t: [2, 0] } });
    await assert.rejects(http.getJson('t', s.url('/404')), (e) => e instanceof HttpError && e.status === 404);
    assert.equal(s.hits.get('/404'), 1);
    await assert.rejects(http.getJson('t', s.url('/500'), { tries: 2 }), (e) => e instanceof HttpError && e.status === 500);
    assert.equal(s.hits.get('/500'), 2);
    assert.equal(http.snapshot().t.failed, 2);
  } finally { s.close(); }
});

test('Workday requests go through curl, and a missing curl is an error, not a hang', async () => {
  const http = createHttp({ curl: '/nonexistent/curl' });
  await assert.rejects(http.getJson('workday', 'https://example.invalid/', { tries: 1 }), /curl:/);
});

test('requests in a family start at least its gap apart', async () => {
  const http = createHttp({ limits: { t: [4, 40] } });
  /** @type {number[]} */ const starts = [];
  await Promise.all(Array.from({ length: 5 }, (_, i) => http.slot('t', async () => { starts.push(Date.now()); return i; })));
  // A lower bound only: a busy machine makes gaps longer, never shorter.
  for (let i = 1; i < starts.length; i++) assert.ok(starts[i] - starts[i - 1] >= 35, `gap ${starts[i] - starts[i - 1]} ms`);
});

test('Workday requests go through curl and its answer is read as JSON', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'sweeper-curl-')); const bin = join(dir, 'curl');
  writeFileSync(bin, ['#!/bin/sh', 'echo "$*" > "$0.args"', 'printf \'%s\\n200\' \'{"jobPostings":[]}\''].join('\n')); chmodSync(bin, 0o755);
  const http = createHttp({ curl: bin });
  const d = await http.getJson('workday', 'https://acme.wd1.myworkdayjobs.com/wday/cxs/acme/Ext/jobs', { method: 'POST', body: '{"limit":20}', tries: 1 });
  assert.deepEqual(d, { jobPostings: [] });
  const args = readFileSync(`${bin}.args`, 'utf8');
  assert.match(args, /-X POST/); assert.match(args, /-- https:\/\/acme/);
  rmSync(dir, { recursive: true, force: true });
});

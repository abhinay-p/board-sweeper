// Requests against a local server: the throttle's limits and the retry rules.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import test from 'node:test';
import { HttpError, createHttp } from '../src/http.mjs';

/** A server whose route says what to answer; Retry-After keeps retry waits short. */
async function serve() {
  const hits = new Map(); let active = 0; let most = 0;
  const server = createServer(async (req, res) => {
    const path = req.url; hits.set(path, (hits.get(path) ?? 0) + 1);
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
    assert.ok(s.most() <= 2, `at most 2 at once, saw ${s.most()}`);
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

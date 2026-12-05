/**
 * Requests to job sites, spaced per family of host so one slow or strict family
 * never holds up the others. Every request here is a read (GET, or a Workday
 * search POST), so retrying one is always safe.
 */

import { execFile } from 'node:child_process';

export const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36';

/** Per family: [requests at once, milliseconds between request starts]. */
export const LIMITS = Object.freeze({ greenhouse: [10, 0], ashby: [6, 60], lever: [6, 60], workday: [2, 500], smartrecruiters: [4, 100], oracle: [4, 150], eightfold: [2, 400], library: [5, 100], list: [4, 0], page: [6, 100] });
/** Each "429 Too Many Requests" adds this much to a family's gap for the rest of the run, up to SLOW_MAX_MS. */
export const SLOW_STEP_MS = 500;
export const SLOW_MAX_MS = 3000;

export class HttpError extends Error {
  /** @param {number} status @param {string} url */
  constructor(status, url) { super(`HTTP ${status}`); this.status = status; this.url = url; }
}

const sleep = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));

/**
 * @typedef {object} RequestOptions
 * @property {string} [method]
 * @property {string} [body]
 * @property {Record<string, string>} [headers]
 * @property {number} [timeout] ms
 * @property {number} [tries]
 * @property {'follow'|'manual'|'error'} [redirect]
 */

/**
 * @param {{log?: import('./types.mjs').Logger, limits?: Record<string, readonly number[]>, curl?: string}} [opts]
 *   curl: the curl binary Workday requests use
 */
export function createHttp({ log, limits = LIMITS, curl: curlBin = 'curl' } = {}) {
  /** @type {Map<string, {active: number, queue: (() => void)[], last: number, slow: number, done: number, failed: number, throttled: number}>} */
  const gates = new Map();
  const gate = (/** @type {string} */ family) => {
    let g = gates.get(family);
    if (!g) { g = { active: 0, queue: [], last: 0, slow: 0, done: 0, failed: 0, throttled: 0 }; gates.set(family, g); }
    return g;
  };

  /**
   * Run fn when the family has a free slot and its gap since the last start has passed.
   * @template T
   * @param {string} family
   * @param {() => Promise<T>} fn
   * @returns {Promise<T>}
   */
  async function slot(family, fn) {
    const g = gate(family); const [max, base] = limits[family] ?? [4, 100]; const gap = base + g.slow;
    if (g.active >= max) await new Promise((r) => g.queue.push(/** @type {() => void} */ (r)));
    g.active += 1;
    try {
      const wait = g.last + gap - Date.now();
      g.last = Math.max(Date.now(), g.last + gap);
      if (wait > 0) await sleep(wait);
      return await fn();
    } finally { g.active -= 1; g.queue.shift()?.(); }
  }

  /** Workday rate-limits Node's HTTP/1.1 client to nothing; plain curl is served normally. */
  const curl = (/** @type {string} */ url, /** @type {{method?: string, body?: string, timeout: number}} */ { method, body, timeout }) => new Promise((resolve, reject) => {
    const args = ['-sS', '--compressed', '-m', String(Math.round(timeout / 1000)), '-w', '\n%{http_code}', '-H', 'Accept: application/json'];
    if (method === 'POST') args.push('-X', 'POST', '-H', 'Content-Type: application/json', '--data-raw', body ?? '');
    execFile(curlBin, [...args, '--', url], { maxBuffer: 2e7, windowsHide: true }, (err, stdout) => {
      if (err && !stdout) return reject(new Error(`curl: ${String(err.message).split('\n').pop()}`));
      const at = stdout.lastIndexOf('\n'); const status = Number(stdout.slice(at + 1));
      if (status !== 200) return reject(new HttpError(status, url));
      try { return resolve(JSON.parse(stdout.slice(0, at))); } catch { return reject(new Error('not JSON')); }
    });
  });

  /**
   * @param {string} family
   * @param {string} url
   * @param {RequestOptions & {text?: boolean}} [opts]
   * @returns {Promise<any>}
   */
  async function request(family, url, { method = 'GET', body, headers = {}, text = false, timeout = 30_000, tries = 3, redirect = 'follow' } = {}) {
    const g = gate(family);
    for (let i = 1; ; i++) {
      let wait = 0;
      try {
        const out = await slot(family, async () => {
          if (family === 'workday') return curl(url, { method, body, timeout });
          const res = await fetch(url, { method, body, redirect, headers: { 'User-Agent': UA, Accept: text ? 'text/html,*/*' : 'application/json', ...headers }, signal: AbortSignal.timeout(timeout) });
          if (!res.ok) { wait = Number(res.headers.get('retry-after')) * 1000 || 0; throw new HttpError(res.status, url); }
          return text ? { text: await res.text(), url: res.url } : await res.json();
        });
        g.done += 1;
        return out;
      } catch (e) {
        // A site that says "too many requests" slows the whole family for the rest of the run.
        if (e instanceof HttpError && e.status === 429) {
          g.throttled += 1;
          const before = g.slow; g.slow = Math.min(SLOW_MAX_MS, g.slow + SLOW_STEP_MS);
          if (g.slow !== before) log?.warn('http.throttled', { family, gap_ms: (limits[family]?.[1] ?? 100) + g.slow, host: hostOf(url) });
        }
        const retry = e instanceof HttpError ? e.status === 429 || e.status >= 500 : true;
        if (!retry || i >= tries) { g.failed += 1; throw e; }
        await sleep(Math.min(wait || (e.status === 429 ? 6000 : 1500) * 2 ** (i - 1), 30_000));
      }
    }
  }

  /** Per family: requests running and waiting, the current gap, and totals so far. */
  const snapshot = () => Object.fromEntries([...gates].map(([family, g]) => [family, { active: g.active, waiting: g.queue.length, gap_ms: (limits[family]?.[1] ?? 100) + g.slow, done: g.done, failed: g.failed, throttled: g.throttled }]));

  return {
    slot,
    /** @param {string} family @param {string} url @param {RequestOptions} [opts] */
    getJson: (family, url, opts) => request(family, url, opts),
    /** @param {string} family @param {string} url @param {RequestOptions} [opts] @returns {Promise<{text: string, url: string}>} */
    getText: (family, url, opts) => request(family, url, { ...opts, text: true }),
    snapshot,
  };
}

/** @typedef {ReturnType<typeof createHttp>} Http */

const hostOf = (/** @type {string} */ url) => { try { return new URL(url).host; } catch { return url.slice(0, 60); } };

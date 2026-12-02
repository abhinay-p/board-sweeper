/**
 * Structured progress lines on stderr, one event per line:
 *
 *   23:04:12 info boards.progress done=1400 total=1464 waiting=workday:62 slowest=workday gap_ms=3500
 *
 * Stdout carries only the report the sync reads, so nothing here may write to it.
 */

/** @param {unknown} v */
const fmt = (v) => {
  if (v === null || v === undefined) return '-';
  if (typeof v === 'object') return JSON.stringify(v);
  const s = String(v);
  return /[\s="]/.test(s) || s === '' ? JSON.stringify(s) : s;
};

/**
 * @param {{write?: (line: string) => void, clock?: () => number}} [opts]
 * @returns {import('./types.mjs').Logger}
 */
export function createLog({ write = (line) => { process.stderr.write(line); }, clock = Date.now } = {}) {
  const line = (/** @type {string} */ level, /** @type {string} */ event, /** @type {Record<string, unknown>} */ fields = {}) => {
    const t = new Date(clock()).toTimeString().slice(0, 8);
    const kv = Object.entries(fields).filter(([, v]) => v !== undefined).map(([k, v]) => `${k}=${fmt(v)}`);
    write(`${[t, level, event, ...kv].join(' ')}\n`);
  };
  return {
    info: (event, fields) => line('info', event, fields),
    warn: (event, fields) => line('warn', event, fields),
    every(everyMs, fn) {
      const id = setInterval(fn, everyMs);
      id.unref();
      return () => clearInterval(id);
    },
  };
}

/** A logger that drops everything, for tests and library use. @type {import('./types.mjs').Logger} */
export const silentLog = { info() {}, warn() {}, every: () => () => {} };

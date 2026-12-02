/**
 * Preload for offline, repeatable runs: node --import ./scripts/offline.mjs ...
 *
 * SWEEPER_FROZEN_NOW (epoch ms) freezes Date.now() and new Date(). fetch() always
 * fails the same way, so any posting a run would open comes out identically in
 * every run instead of depending on what a site answers today.
 */

const frozen = Number(process.env.SWEEPER_FROZEN_NOW);
if (frozen) {
  const Real = Date;
  class FrozenDate extends Real {
    /** @param {any[]} a */
    constructor(...a) { if (a.length === 0) super(frozen); else super(.../** @type {[any]} */ (a)); }
    static now() { return frozen; }
  }
  globalThis.Date = /** @type {DateConstructor} */ (/** @type {unknown} */ (FrozenDate));
}
globalThis.fetch = /** @type {typeof fetch} */ (async (url) => { throw new TypeError(`fetch failed: offline run (${String(url).slice(0, 60)})`); });

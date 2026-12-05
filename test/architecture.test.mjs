// Module boundaries. Each failure message says how to fix the code, not just what is wrong.
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
/** @returns {string[]} */
const files = (/** @type {string} */ dir) => (!existsSync(join(ROOT, dir)) ? [] : readdirSync(join(ROOT, dir), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(dir, e.name)) : e.name.endsWith('.mjs') ? [join(dir, e.name)] : [])));
const SRC = files('src');
/** Static imports of a file, as paths from the repo root. JSDoc import() types are not imports. */
const SPEC = /^\s*(?:import|export)\s[^'"]*?from\s+(['"])([^'"]+)\1|^\s*import\s+(['"])([^'"]+)\3|\bimport\(\s*(['"])([^'"]+)\5\s*\)/gm;
/** JSDoc blocks hold import() types, which are not imports. */
const code = (/** @type {string} */ f) => readFileSync(join(ROOT, f), 'utf8').replace(/\/\*\*[\s\S]*?\*\//g, '');
const importsOf = (/** @type {string} */ f) => [...code(f).matchAll(SPEC)].map((m) => m[2] ?? m[4] ?? m[6]).map((s) => (s.startsWith('.') ? relative(ROOT, resolve(dirname(join(ROOT, f)), s)) : s));

test('these checks see the code they guard', () => {
  assert.ok(SRC.length > 0 && SRC.some((f) => f.startsWith('src/rules/')), 'no source files found: the boundary tests below would pass vacuously');
  assert.ok(importsOf('src/rules/index.mjs').includes('src/rules/vocab.mjs'), 'the import scanner misses a plain import');
});

test('rules are pure: they import only other rules', () => {
  for (const f of SRC.filter((x) => x.startsWith('src/rules/'))) for (const i of importsOf(f)) assert.ok(i.startsWith('src/rules/'), `${f} imports ${i}. Rules must stay pure functions over text so every verdict can be tested and quoted: pass the value in from the caller (src/pipeline) instead of importing it.`);
});

test('board readers know nothing of the run around them', () => {
  const allowed = ['src/http.mjs', 'src/text.mjs', 'node:path', 'node:url'];
  for (const f of SRC.filter((x) => x.startsWith('src/boards/'))) for (const i of importsOf(f)) assert.ok(i.startsWith('src/boards/') || allowed.includes(i), `${f} imports ${i}. A board reader only turns one site's answers into Jobs and Details; give it what it needs through BoardDeps (src/boards/index.mjs) so any reader can be replaced on its own.`);
});

test('only the commands parse flags or print, and nothing imports a command', () => {
  for (const f of SRC) for (const i of importsOf(f)) assert.ok(!i.startsWith('src/cli/') || f.startsWith('src/cli/'), `${f} imports ${i}. Commands sit on top: move what both need into a module under src/ and import that from the command.`);
  for (const f of [...SRC, ...files('bin')]) for (const i of importsOf(f)) assert.ok(!i.startsWith('..') && !i.startsWith('/'), `${f} imports ${i}, outside the repository. Load optional outside code (like Career Ops providers) through a configured path, as src/boards/career-ops.mjs does.`);
});

test('every module says what it is for', () => {
  for (const f of SRC) assert.match(readFileSync(join(ROOT, f), 'utf8'), /^\/\*\*/, `${f} has no header comment. Start it with a /** ... */ block saying what the module is for and what it reads or writes.`);
});

import js from '@eslint/js';
import globals from 'globals';

// Each project rule below guards a mistake this code has made or can easily make; its
// message says how to fix it, so whoever hits it (person or tool) knows what to do.
const CONSOLE = 'Outside src/cli/, write nothing to the console: stdout is the report other tools parse (src/report.mjs), and progress goes through the logger from src/log.mjs.';
const STDOUT = { object: 'process', property: 'stdout', message: CONSOLE };
const CLOCK = 'Use the clock passed in (clock() or nowMs) so tests and offline comparisons can freeze time.';
const PURE = 'Rules must stay pure functions over text, so every verdict can be tested and quoted. Read files in src/store.mjs or src/profile.mjs and pass the values in.';

export default [
  { ignores: ['node_modules/'] },
  js.configs.recommended,
  {
    languageOptions: { ecmaVersion: 2024, sourceType: 'module', globals: globals.node },
    rules: { 'no-unused-vars': ['error', { argsIgnorePattern: '^_', caughtErrors: 'none' }] },
  },
  {
    files: ['src/**/*.mjs'],
    ignores: ['src/cli/**'],
    rules: {
      'no-restricted-globals': ['error', { name: 'console', message: CONSOLE }],
      'no-restricted-properties': ['error', STDOUT],
    },
  },
  {
    // Repeats the src/** list: a later block's options replace an earlier block's for the same rule.
    files: ['src/pipeline/**/*.mjs'],
    rules: {
      'no-restricted-properties': ['error', STDOUT, { object: 'Date', property: 'now', message: CLOCK }, { object: 'performance', property: 'now', message: CLOCK }],
      'no-restricted-syntax': ['error', { selector: "NewExpression[callee.name='Date'][arguments.length=0]", message: CLOCK }],
    },
  },
  {
    files: ['src/rules/**/*.mjs'],
    rules: { 'no-restricted-imports': ['error', { patterns: [{ group: ['node:*', 'fs', 'fs/*', 'path', 'os', 'net', 'http', 'https', 'child_process', '../*'], message: PURE }] }] },
  },
];

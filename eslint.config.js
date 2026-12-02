import js from '@eslint/js';
import globals from 'globals';

// Each project rule below guards a mistake this code has made or can easily make; its
// message says how to fix it, so whoever hits it (person or tool) knows what to do.
const STDOUT = 'Stdout is the report other tools parse (src/report.mjs). Log progress with the logger from src/log.mjs instead; only src/cli/ may write to stdout.';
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
      'no-console': 'off',
      'no-restricted-properties': ['error',
        ...['log', 'info', 'warn', 'error', 'debug'].map((property) => ({ object: 'console', property, message: STDOUT })),
        { object: 'process', property: 'stdout', message: STDOUT }],
    },
  },
  {
    files: ['src/pipeline/**/*.mjs'],
    rules: {
      'no-restricted-properties': ['error',
        ...['log', 'info', 'warn', 'error', 'debug'].map((property) => ({ object: 'console', property, message: STDOUT })),
        { object: 'process', property: 'stdout', message: STDOUT },
        { object: 'Date', property: 'now', message: CLOCK }],
    },
  },
  {
    files: ['src/rules/**/*.mjs'],
    rules: { 'no-restricted-imports': ['error', { patterns: [{ group: ['node:*', 'fs', 'path', 'http', 'https', 'child_process', '../*'], message: PURE }] }] },
  },
];

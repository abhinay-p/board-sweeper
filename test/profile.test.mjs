// Profiles: loading one, and describing what is wrong with one as the fixes to make.
import assert from 'node:assert/strict';
import test from 'node:test';
import { check, loadProfile } from '../src/profile.mjs';
import { EXAMPLE_PROFILE } from './helpers.mjs';

const { profile, seeds } = await loadProfile(EXAMPLE_PROFILE);

test('the example profile loads, with its seeds', () => {
  assert.equal(profile.year, 2027);
  assert.deepEqual(seeds, []);
});

test('a profile with mistakes is described as the fixes to make', () => {
  assert.deepEqual(check(profile), []);
  const problems = check({ ...profile, graduation: { year: 2028, month: 13 }, lists: { indeed: 'x' }, classify: undefined, linksSince: 'July' });
  assert.equal(problems.length, 4);
  assert.match(problems.join('\n'), /month 1-12/);
  assert.match(problems.join('\n'), /lists\.indeed is not a format/);
  assert.match(problems.join('\n'), /classify must be a function/);
  assert.match(problems.join('\n'), /YYYY-MM-DD/);
});

// Turning board answers into plain values.
import assert from 'node:assert/strict';
import test from 'node:test';
import { about, iso, placed, plain, tidyLocation, uniq, workdayDate } from '../src/text.mjs';

test('HTML becomes text with one line per block or list item', () => {
  assert.equal(plain('&lt;p&gt;R&amp;amp;D&lt;/p&gt;&lt;li&gt;One&lt;/li&gt;'), 'R&D\n• One');
  assert.equal(plain('<p>A</p><script>x()</script><ul><li>B</li><li>C</li></ul>'), 'A\n• B\n• C');
  assert.equal(plain(null), '');
});

test('runs of spaces, tabs and no-break spaces collapse to one space', () => {
  assert.equal(plain('a\u00a0\u00a0b'), 'a b');
  assert.equal(plain('a &nbsp;\t b'), 'a b');
});

test('timestamps become Pacific-time days, whatever their form', () => {
  assert.equal(iso('2026-11-30T07:30:00Z'), '2026-11-29');
  assert.equal(iso(Date.parse('2026-11-30T20:00:00Z') / 1000), '2026-11-30');
  assert.equal(iso(Date.parse('2026-11-30T20:00:00Z')), '2026-11-30');
  assert.equal(iso(''), null);
  assert.equal(iso('not a date'), null);
});

test('Workday ages become days', () => {
  const today = new Date('2026-11-25T12:00:00');
  assert.equal(workdayDate('Posted Today', today), '2026-11-25');
  assert.equal(workdayDate('Posted Yesterday', today), '2026-11-24');
  assert.equal(workdayDate('Posted 30+ Days Ago', today), '2026-10-26');
  assert.equal(workdayDate('Posted recently', today), null);
});

test('locations say their country, and read the way people write them', () => {
  assert.equal(placed('Austin, TX', 'US'), 'Austin, TX, United States');
  assert.equal(placed('Toronto, ON', 'CA'), 'Toronto, ON (CA, outside the US)');
  assert.equal(placed('Austin', undefined), 'Austin');
  assert.equal(tidyLocation('USA-CA-EL SEGUNDO'), 'El Segundo, CA');
  assert.equal(tidyLocation('Austin, TX, United States'), 'Austin, TX');
  assert.deepEqual(uniq([' a', 'a', '', null, 'b']), ['a', 'b']);
});

test('the sentence about what the intern does is picked out', () => {
  assert.equal(about('We are hiring. You will test engines on the stand. Apply now.'), 'You will test engines on the stand.');
  assert.equal(about('Nothing relevant here.'), '');
});

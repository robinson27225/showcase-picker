import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addDays, addMonths, diffDays, formatDate, formatRange, nextWeekday, normalizeDate, parseWeekOfFeature, serialToISO, weekdayOf,
} from '../js/dates.js';

test('normalizeDate: yyyymmdd as a number or as text', () => {
  assert.equal(normalizeDate(20220208), '2022-02-08');
  assert.equal(normalizeDate('20220208'), '2022-02-08');
  assert.equal(normalizeDate(20261231), '2026-12-31');
});

test('normalizeDate: a date serial, as a number, as text, or with a time of day', () => {
  assert.equal(normalizeDate(44600), '2022-02-08'); // the same day as 20220208
  assert.equal(normalizeDate('44600'), '2022-02-08');
  assert.equal(normalizeDate(44600.75), '2022-02-08');
  assert.equal(serialToISO(46367), '2026-12-11');
});

test('normalizeDate: a yyyymmdd number and the serial for the same day agree', () => {
  assert.equal(normalizeDate(20261211), normalizeDate(46367));
  assert.equal(normalizeDate(20250729), normalizeDate(45867));
});

test('normalizeDate: ISO text, m/d/yyyy, and a weekday in front', () => {
  assert.equal(normalizeDate('2022-04-03'), '2022-04-03');
  assert.equal(normalizeDate('2026-12-08T09:00:00Z'), '2026-12-08');
  assert.equal(normalizeDate('12/11/2026'), '2026-12-11');
  assert.equal(normalizeDate('2/4/2031'), '2031-02-04');
  assert.equal(normalizeDate('Fri 12/11/2026'), '2026-12-11');
  assert.equal(normalizeDate('Friday, 1/1/2027'), '2027-01-01');
  assert.equal(normalizeDate(new Date(2026, 11, 11)), '2026-12-11');
});

test('normalizeDate: blanks, words, impossible days, and counts are not dates', () => {
  for (const v of [null, undefined, '', '   ', 'soon', '(open)', 'banana', 20260231, '2026-02-30', '13/45/2026', 6, 1547, 375424, '3,167', NaN]) {
    assert.equal(normalizeDate(v), null, `expected null for ${String(v)}`);
  }
});

test('addDays, diffDays, weekdayOf', () => {
  assert.equal(addDays('2026-12-30', 3), '2027-01-02');
  assert.equal(addDays('2028-02-28', 1), '2028-02-29');
  assert.equal(diffDays('2026-12-11', '2026-12-03'), 8);
  assert.equal(diffDays('2026-12-03', '2026-12-11'), -8);
  assert.equal(weekdayOf('2026-12-03'), 4); // Thursday
  assert.equal(weekdayOf('2026-12-11'), 5); // Friday
});

test('addMonths: cuts the day back to the end of a shorter month and crosses years', () => {
  assert.equal(addMonths('2027-03-31', -1), '2027-02-28');
  assert.equal(addMonths('2028-02-29', 12), '2029-02-28');
  assert.equal(addMonths('2026-12-11', -12), '2025-12-11');
  assert.equal(addMonths('2026-12-11', 12), '2027-12-11');
  assert.equal(addMonths('2026-01-15', -2), '2025-11-15');
});

test('nextWeekday: today counts when it is that day', () => {
  assert.equal(nextWeekday('2026-12-03', 4), '2026-12-03');
  assert.equal(nextWeekday('2026-12-03', 2), '2026-12-08');
  assert.equal(nextWeekday('2026-12-03', 5), '2026-12-04');
  assert.equal(nextWeekday('2026-12-06', 2), '2026-12-08'); // from a Sunday
});

test('formatDate and formatRange', () => {
  assert.equal(formatDate('2026-12-10'), 'Thu 10 Dec 2026');
  assert.equal(formatRange('2026-12-07', '2026-12-13'), '7 to 13 Dec 2026');
  assert.equal(formatRange('2026-11-30', '2026-12-06'), '30 Nov to 6 Dec 2026');
  assert.equal(formatRange('2026-12-28', '2027-01-03'), '28 Dec 2026 to 3 Jan 2027');
});

test('parseWeekOfFeature reads the shapes typed into Abby\'s schedule', () => {
  const p = (t) => parseWeekOfFeature(t);
  assert.deepEqual(p('2026 Dec 07-13'), { start: '2026-12-07', end: '2026-12-13', precision: 'week' });
  assert.deepEqual(p('2026 Nov 30-Dec 6'), { start: '2026-11-30', end: '2026-12-06', precision: 'week' });
  assert.deepEqual(p('2026 Dec 28-2027 Jan 3'), { start: '2026-12-28', end: '2027-01-03', precision: 'week' });
  assert.deepEqual(p('2027 Jan-18-24'), { start: '2027-01-18', end: '2027-01-24', precision: 'week' });
  assert.deepEqual(p('2027 Jan 4-10'), { start: '2027-01-04', end: '2027-01-10', precision: 'week' });
  assert.deepEqual(p('2027 Feb 10'), { start: '2027-02-10', end: '2027-02-10', precision: 'day' });
  assert.deepEqual(p('2027 April '), { start: '2027-04-01', end: '2027-04-30', precision: 'month' });
  assert.deepEqual(p('2027 May'), { start: '2027-05-01', end: '2027-05-31', precision: 'month' });
  assert.deepEqual(p('2027 May 5-May 10'), { start: '2027-05-05', end: '2027-05-10', precision: 'week' });
  assert.deepEqual(p('2028 Feb 21-29'), { start: '2028-02-21', end: '2028-02-29', precision: 'week' });
});

test('parseWeekOfFeature: no usable week gives null, never a guess', () => {
  assert.equal(parseWeekOfFeature(''), null);
  assert.equal(parseWeekOfFeature(null), null);
  assert.equal(parseWeekOfFeature('April 25'), null); // no year
  assert.equal(parseWeekOfFeature('2027'), null); // no month
  assert.equal(parseWeekOfFeature('2027 Feb 30'), null); // not a day
  assert.equal(parseWeekOfFeature('2027 Jan 20-10'), null); // ends before it starts
});

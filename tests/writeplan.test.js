import test from 'node:test';
import assert from 'node:assert/strict';
import { colLetter, localToUtcIso, planCemetery, planKey, planOns, planOps, planProject, serialOf } from '../js/writeplan.js';

// The zone's offset from UTC in minutes at a moment, the same job Utilities.formatDate does inside Apps Script.
const offsetOf = (zone) => (ms) => {
  const part = new Intl.DateTimeFormat('en-US', { timeZone: zone, timeZoneName: 'longOffset' }).formatToParts(new Date(ms)).find((p) => p.type === 'timeZoneName').value;
  const m = /GMT([+-])(\d\d):(\d\d)/.exec(part);
  return m ? (m[1] === '-' ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3])) : 0;
};
const denver = offsetOf('America/Denver');

test('colLetter and serialOf', () => {
  assert.deepEqual([0, 2, 25, 26, 27].map(colLetter), ['A', 'C', 'Z', 'AA', 'AB']);
  assert.equal(serialOf('2026-12-03'), 46359); // the Post Week of Bloggers in the sheet
  assert.equal(serialOf('2026-12-11'), 46367); // the first Cemetery Showcase Friday in the sheet
  assert.equal(serialOf('2026-12-10'), 46366);
});

test('localToUtcIso: 9 AM Mountain is 16:00 UTC in winter and 15:00 UTC in summer, also across a clock change', () => {
  assert.equal(localToUtcIso('2026-12-09', 9, denver), '2026-12-09T16:00:00.000Z');
  assert.equal(localToUtcIso('2026-07-08', 9, denver), '2026-07-08T15:00:00.000Z');
  assert.equal(localToUtcIso('2027-03-14', 9, denver), '2027-03-14T15:00:00.000Z'); // the Sunday the clocks go forward
  assert.equal(localToUtcIso('2026-11-01', 9, denver), '2026-11-01T16:00:00.000Z'); // the Sunday they go back
});

const onsTable = [['ONS', 'Date of Post', '', 'Link'], ['Canterbury', '2026-11-17'], ['Dew', '2026-12-08'], ['Reilly', '2026-12-15'], ['Van_Orden', '2026-12-22']];

test('planOns: writes the surname (with underscores) into column A of the Tuesday row', () => {
  const plan = planOns({ table: onsTable, iso: '2026-12-08', name: 'Van Orden', profileSurnames: new Set(['dew', 'van orden']) });
  assert.equal(plan.ok, true);
  assert.deepEqual(plan.changes, [{
    type: 'sheet', sheet: 'ONS Showcase', cell: 'A3', label: 'ONS Showcase, Tue 8 Dec 2026: surname', from: 'Dew', to: 'Van_Orden', value: 'Van_Orden',
  }]);
  assert.deepEqual(plan.notes, []);
});

test('planOns: refuses a date that is not a Tuesday, a missing row, and says when nothing changes', () => {
  assert.match(planOns({ table: onsTable, iso: '2026-12-09', name: 'Dew' }).error, /not a Tuesday/);
  assert.match(planOns({ table: onsTable, iso: '2027-06-01', name: 'Dew' }).error, /no row for Tue 1 Jun 2027/);
  assert.match(planOns({ table: [['x', 'y']], iso: '2026-12-08', name: 'Dew' }).error, /column "ONS" was not found/);
  assert.match(planOns({ table: onsTable, iso: '2026-12-08', name: '  ' }).error, /Type the surname/);
  const same = planOns({ table: onsTable, iso: '2026-12-08', name: 'dew' });
  assert.equal(same.ok, true);
  assert.deepEqual(same.changes, []);
});

test('planOns: warns when the surname is not on ONS Profiles', () => {
  const plan = planOns({ table: onsTable, iso: '2026-12-15', name: 'Zzyzx', profileSurnames: new Set(['dew']) });
  assert.equal(plan.changes.length, 1);
  assert.match(plan.notes[0], /Zzyzx is not on the ONS Profiles tab/);
});

const cemTable = [
  ['Post date (Fri)', 'Region (rotation)', 'Cemetery category name', 'Category link', 'Profiles', 'Theme match?', 'Status', 'Notes'],
  ['Fri 12/11/2026', 'North America, Cemeteries', 'Mount Pleasant Cemetery, Toronto, Ontario', 'https://x', '3,167', '', 'Proposed', ''],
  ['Fri 12/18/2026', 'Europe, Cemeteries', 'Belfast City Cemetery, Belfast, Antrim', 'https://y', '2,120', '', 'Proposed', ''],
];

test('planCemetery: writes the name and the count, and leaves the link, Status and Notes alone', () => {
  const plan = planCemetery({ table: cemTable, iso: '2026-12-11', name: 'Fairmount Cemetery, Denver, Colorado', profiles: 1200 });
  assert.equal(plan.ok, true);
  assert.deepEqual(plan.changes.map((c) => [c.cell, c.from, c.to, c.value]), [
    ['C2', 'Mount Pleasant Cemetery, Toronto, Ontario', 'Fairmount Cemetery, Denver, Colorado', 'Fairmount Cemetery, Denver, Colorado'],
    ['E2', '3,167', '1,200', 1200],
  ]);
  assert.ok(plan.changes.every((c) => !/^[DGH]\d/.test(c.cell)));
});

test('planCemetery: an unknown count clears the old one, the same pick changes nothing, and a Thursday is refused', () => {
  const unknown = planCemetery({ table: cemTable, iso: '2026-12-18', name: 'Some Cemetery' });
  assert.deepEqual(unknown.changes.map((c) => [c.cell, c.value]), [['C3', 'Some Cemetery'], ['E3', '']]);
  assert.match(unknown.notes.join(' '), /old count is cleared/);
  const same = planCemetery({ table: cemTable, iso: '2026-12-11', name: 'Mount Pleasant Cemetery, Toronto, Ontario', profiles: '3,167' });
  assert.deepEqual(same.changes, []);
  assert.match(planCemetery({ table: cemTable, iso: '2026-12-10', name: 'X' }).error, /not a Friday/);
  assert.match(planCemetery({ table: cemTable, iso: '2027-01-01', name: 'X' }).error, /no row for/);
});

const projTable = [
  ['Type', 'Project', 'Post Week', 'Image', '', 'Members', 'Year Started'],
  ['Functional', 'Bloggers', '12/3/2026', '', '', '133', '2017'],
  ['Geographic', 'Portugal', '12/10/2026', '', '', '90', '2010'],
  ['Geographic', 'Puritan_Great_Migration', '12/17/2026', '', '', '50', '2010'],
  ['Geographic', 'Ireland', '1/1/2020', '', '', '400', '2009'],
];

test('planProject: the project gets the Thursday as a date serial, found by name whatever the spaces or underscores', () => {
  const plan = planProject({ table: projTable, iso: '2026-12-31', name: 'Puritan Great Migration' });
  assert.equal(plan.ok, true);
  assert.deepEqual(plan.changes, [{
    type: 'sheet', sheet: 'Project Showcase', cell: 'C4', label: 'Project Showcase: Puritan Great Migration, Post Week', from: '12/17/2026', to: '12/31/2026', value: serialOf('2026-12-31'),
  }]);
  assert.match(plan.notes[0], /last featured/);
});

test('planProject: refuses when another project already holds that Thursday, or the project is not listed', () => {
  const clash = planProject({ table: projTable, iso: '2026-12-10', name: 'Ireland' });
  assert.equal(clash.ok, false);
  assert.match(clash.error, /Portugal already has Thu 10 Dec 2026/);
  assert.match(planProject({ table: projTable, iso: '2026-12-31', name: 'Atlantis' }).error, /not on the Project Showcase tab/);
  assert.match(planProject({ table: projTable, iso: '2026-12-30', name: 'Ireland' }).error, /not a Thursday/);
  const same = planProject({ table: projTable, iso: '2026-12-10', name: 'Portugal' });
  assert.deepEqual(same.changes, []);
});

const places = [
  { id: 'c1', name: 'Porto, Norte', status: 'next-up', due: null },
  { id: 'c2', name: 'Perth, Ontario', status: 'next-up', due: '2026-12-09' },
  { id: 'c3', name: 'Dunedin', status: 'done', due: '2026-12-02' },
  { id: 'c4', name: 'Kilmarnock', status: 'next-up', due: '2026-12-16' },
];
const ops = (extra) => planOps({ places, iso: '2026-12-09', name: 'Porto, Norte', offsetMinutesAt: denver, ...extra });

test('planOps: sets the due date to 9 AM Mountain on the Wednesday, and stops when another card already holds it', () => {
  const plan = ops();
  assert.equal(plan.ok, true);
  assert.deepEqual(plan.changes, [{
    type: 'trello', cardId: 'c1', label: 'Trello card "Porto, Norte": due date', from: '(none)', to: 'Wed 9 Dec 2026, 9:00 AM', due: '2026-12-09T16:00:00.000Z',
  }]);
  assert.equal(plan.conflicts.length, 1);
  assert.equal(plan.conflicts[0].replaceable, true);
  assert.match(plan.conflicts[0].message, /Perth, Ontario already has Wed 9 Dec 2026/);
});

test('planOps: replacing clears the other next-up card, never a done card, and unknown cards are refused', () => {
  const plan = ops({ replaceOther: true });
  assert.equal(plan.conflicts.length, 0);
  assert.deepEqual(plan.changes.map((c) => [c.cardId, c.due]), [['c1', '2026-12-09T16:00:00.000Z'], ['c2', null]]);
  const doneClash = planOps({ places, iso: '2026-12-02', name: 'Porto, Norte', offsetMinutesAt: denver });
  assert.match(doneClash.error, /Dunedin was already featured on Wed 2 Dec 2026/);
  assert.match(planOps({ places, iso: '2026-12-23', name: 'Dunedin', offsetMinutesAt: denver }).error, /already been featured/);
  assert.match(planOps({ places, iso: '2026-12-23', name: 'Atlantis', offsetMinutesAt: denver }).error, /no Trello card for Atlantis/);
  assert.match(planOps({ places: [{ id: null, name: 'Porto, Norte', status: 'next-up', due: null }], iso: '2026-12-23', name: 'Porto, Norte', offsetMinutesAt: denver }).error, /no Trello id/);
  assert.match(planOps({ places, iso: '2026-12-10', name: 'Porto, Norte', offsetMinutesAt: denver }).error, /not a Wednesday/);
});

test('planOps: a card that already has the date changes nothing, and a card id wins over the name', () => {
  const same = planOps({ places, iso: '2026-12-16', name: 'Kilmarnock', offsetMinutesAt: denver });
  assert.deepEqual(same.changes, []);
  const byId = planOps({ places, iso: '2026-12-23', name: 'whatever the page typed', cardId: 'c1', offsetMinutesAt: denver });
  assert.equal(byId.changes[0].cardId, 'c1');
});

test('planKey changes when anything about the planned writes changes', () => {
  const a = planKey(ops({ replaceOther: true }).changes);
  assert.equal(a, planKey(ops({ replaceOther: true }).changes));
  assert.notEqual(a, planKey(planOps({ places, iso: '2026-12-23', name: 'Porto, Norte', offsetMinutesAt: denver }).changes));
});

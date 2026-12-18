import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  placeholderBlock, placeholderNames, placesNamedIn, projectsNamedIn, projectStatus, rankCandidates, rankProjects, regionFor, scheduleFor,
  studyDates, themeMatches, usedWithin, weeksSince,
} from '../js/model.js';
import { VERSION, RELEASED, PLACEHOLDERS } from '../js/config.js';

const schedule = [
  { date: '2026-12-11', region: 'North America', name: 'Mount Pleasant Cemetery, Toronto, Ontario', profiles: 3167, url: 'https://www.wikitree.com/wiki/Category:Mount_Pleasant_Cemetery,_Toronto,_Ontario' },
  { date: '2026-12-18', region: 'Europe', name: 'Belfast City Cemetery, Belfast, Antrim', profiles: 2120 },
  { date: '2027-01-01', region: 'North America', name: 'Salt Lake City Cemetery, Salt Lake City, Utah', profiles: 7151 },
  { date: '2027-02-05', region: 'North America', name: '', profiles: null },
  { date: '2025-12-11', region: 'North America', name: 'Old Post Cemetery, Somewhere', profiles: 900 },
  { date: '2025-12-12', region: 'North America', name: 'Just Inside Cemetery, Somewhere', profiles: 900 },
];

test('usedWithin: the 12 months run both ways from the date, edges are not blocked, the planned row itself is ignored', () => {
  const target = '2026-12-11';
  // Exactly twelve months back is outside the window; one day inside it is blocked.
  assert.equal(usedWithin('Old Post Cemetery, Somewhere', schedule, target), null);
  assert.equal(usedWithin('Just Inside Cemetery, Somewhere', schedule, target).date, '2025-12-12');
  // A post already scheduled for next month would repeat inside the year too.
  assert.equal(usedWithin('Salt Lake City Cemetery, Salt Lake City, Utah', schedule, target).date, '2027-01-01');
  // The row for the date being decided is the one being decided, so it does not block itself.
  assert.equal(usedWithin('Mount Pleasant Cemetery, Toronto, Ontario', schedule, target), null);
  // Spelling differences in case and spaces do not hide a repeat.
  assert.ok(usedWithin('  belfast city cemetery,  belfast, antrim ', schedule, '2027-06-01'));
  // Far enough away is fine.
  assert.equal(usedWithin('Belfast City Cemetery, Belfast, Antrim', schedule, '2027-12-31'), null);
  assert.equal(usedWithin('Belfast City Cemetery, Belfast, Antrim', schedule, '2027-12-18'), null); // exactly 12 months after 2026-12-18
  assert.ok(usedWithin('Belfast City Cemetery, Belfast, Antrim', schedule, '2027-12-17')); // one day short of 12 months
});

test('usedWithin: a different window length works, and the blank rows of the schedule never match', () => {
  assert.equal(usedWithin('Belfast City Cemetery, Belfast, Antrim', schedule, '2027-06-01', 3), null);
  assert.equal(usedWithin('', schedule, '2027-02-05'), null);
});

test('rankCandidates: eligible first, most profiles first, with the reason for each one left out', () => {
  const candidates = [
    { region: 'North America', name: 'Small Cemetery, A', profiles: 24 },
    { region: 'North America', name: 'Salt Lake City Cemetery, Salt Lake City, Utah', profiles: 7151 },
    { region: 'North America', name: 'Big Cemetery, B', profiles: 43028 },
    { region: 'North America', name: 'Middle Cemetery, C', profiles: 3000 },
    { region: 'North America', name: 'Exactly Enough Cemetery, D', profiles: 25 },
    { region: 'Europe', name: 'Elsewhere Cemetery, E', profiles: 99999 },
    { region: 'North America', name: 'Uncounted Cemetery, F', profiles: null },
  ];
  const ranked = rankCandidates({ candidates, schedule, region: 'north america', targetISO: '2026-12-11' });
  assert.deepEqual(ranked.map((c) => c.name), [
    'Big Cemetery, B', 'Middle Cemetery, C', 'Exactly Enough Cemetery, D', // eligible, most profiles first
    'Salt Lake City Cemetery, Salt Lake City, Utah', // on the schedule for 1 Jan 2027
    'Small Cemetery, A', 'Uncounted Cemetery, F', // too few profiles, or no count
  ]);
  const by = (n) => ranked.find((c) => c.name === n);
  assert.equal(by('Big Cemetery, B').eligible, true);
  assert.equal(by('Exactly Enough Cemetery, D').eligible, true);
  assert.equal(by('Small Cemetery, A').reason, 'Fewer than 25 profiles');
  assert.equal(by('Uncounted Cemetery, F').reason, 'Fewer than 25 profiles');
  assert.equal(by('Salt Lake City Cemetery, Salt Lake City, Utah').reason, 'On the schedule for 2027-01-01');
  assert.equal(by('Salt Lake City Cemetery, Salt Lake City, Utah').usedOn, '2027-01-01');
});

test('rankCandidates: with no region, every region is ranked together', () => {
  const ranked = rankCandidates({
    candidates: [{ region: 'Europe', name: 'A', profiles: 100 }, { region: 'Asia', name: 'B', profiles: 200 }],
    schedule: [], region: '', targetISO: '2026-12-11',
  });
  assert.deepEqual(ranked.map((c) => c.name), ['B', 'A']);
});

test('regionFor: the sheet row first, then the rotation carried on from 11 Dec 2026', () => {
  const rows = [{ date: '2026-12-11', region: 'North America' }, { date: '2027-01-01', region: 'Oceania' }];
  assert.equal(regionFor(rows, '2026-12-11'), 'North America');
  assert.equal(regionFor(rows, '2027-01-01'), 'Oceania'); // the sheet row wins over the rotation
  assert.equal(regionFor([], '2026-12-18'), 'Europe');
  assert.equal(regionFor([], '2026-12-25'), 'Oceania');
  assert.equal(regionFor([], '2027-01-29'), 'South America'); // step 8
  assert.equal(regionFor([], '2027-02-05'), 'North America'); // back to step 1
  assert.equal(regionFor([], '2026-12-04'), ''); // before the first showcase
  assert.equal(scheduleFor(rows, '2027-01-01').region, 'Oceania');
  assert.equal(scheduleFor(rows, '2027-01-02'), null);
});

const weeks = [
  { start: '2026-12-07', end: '2026-12-13', precision: 'week', theme: 'Mysterious Ancestors', sponsor: '' },
  { start: '2026-12-10', end: '2026-12-10', precision: 'day', theme: 'One day', sponsor: '' },
  { start: '2026-12-01', end: '2026-12-31', precision: 'month', theme: 'A month', sponsor: '' },
  { start: '2026-12-14', end: '2026-12-20', precision: 'week', theme: 'Crossing', sponsor: 'the New England Colonies (Province of Massachusetts Bay)' },
];

test('themeMatches: every row that holds the date, a named week before a day before a month', () => {
  assert.deepEqual(themeMatches(weeks, '2026-12-10').map((r) => r.theme), ['Mysterious Ancestors', 'One day', 'A month']);
  assert.deepEqual(themeMatches(weeks, '2026-12-25').map((r) => r.theme), ['A month']);
  assert.deepEqual(themeMatches(weeks, '2027-03-01'), []);
  assert.deepEqual(themeMatches(undefined, '2026-12-10'), []);
});

const projects = [
  { name: 'England', display: 'England' },
  { name: 'Notables', display: 'Notables' },
  { name: 'Scotland', display: 'Scotland' },
  { name: 'New_Zealand', display: 'New Zealand' },
  { name: 'Jewish_Roots', display: 'Jewish Roots' },
  { name: 'Global', display: 'Global' },
];

test('projectsNamedIn: whole names in the sponsor or theme, and not the England in "New England"', () => {
  const names = (row) => projectsNamedIn(row, projects).map((m) => `${m.project.name}:${m.field}`);
  assert.deepEqual(names({ sponsor: 'Notables or England?', theme: 'Christmas Week: Dickens' }), ['England:sponsor', 'Notables:sponsor']);
  assert.deepEqual(names({ sponsor: 'Jewish Roots', theme: 'Jewish Notables' }), ['Notables:theme', 'Jewish_Roots:sponsor']);
  assert.deepEqual(names({ sponsor: 'the New England Colonies (Province of New Hampshire)', theme: '' }), []);
  assert.deepEqual(names({ sponsor: 'England and New England', theme: '' }), ['England:sponsor']);
  assert.deepEqual(names({ sponsor: '', theme: 'Scotland' }), ['Scotland:theme']);
  assert.deepEqual(names({ sponsor: 'New Zealand', theme: '' }), ['New_Zealand:sponsor']);
  assert.deepEqual(names({ sponsor: 'Englandish', theme: 'Globally' }), []);
  assert.deepEqual(names(null), []);
});

test('projectStatus, weeksSince and the default order for choosing a project', () => {
  const today = '2026-12-03';
  const list = [
    { display: 'Scheduled One', lastFeatured: '2026-12-24', members: 300 },
    { display: 'Featured Recently', lastFeatured: '2026-11-26', members: 500 },
    { display: 'Featured Long Ago', lastFeatured: '2022-01-30', members: 10 },
    { display: 'Never Small', lastFeatured: null, members: 9 },
    { display: 'Never Big', lastFeatured: null, members: 1877 },
    { display: 'Never Unknown', lastFeatured: null, members: null },
    { display: 'Featured Today', lastFeatured: '2026-12-03', members: 133 },
  ];
  assert.equal(projectStatus(list[0], today), 'scheduled');
  assert.equal(projectStatus(list[1], today), 'featured');
  assert.equal(projectStatus(list[6], today), 'featured'); // today counts as already featured
  assert.equal(projectStatus(list[3], today), 'never');
  assert.deepEqual(rankProjects(list, today).map((p) => p.display), [
    'Never Big', 'Never Small', 'Never Unknown', 'Featured Long Ago', 'Featured Recently', 'Featured Today', 'Scheduled One',
  ]);
  assert.equal(weeksSince('2026-12-03', today), 0);
  assert.equal(weeksSince('2026-11-26', today), 1);
  assert.equal(weeksSince('2022-01-30', today), 252);
});

test('studyDates: the latest date up to today and the earliest after it', () => {
  const dates = ['2022-02-08', '2025-07-29', '2026-12-08', '2031-02-04'];
  assert.deepEqual(studyDates(dates, '2026-12-03'), { last: '2025-07-29', next: '2026-12-08' });
  assert.deepEqual(studyDates(dates, '2026-12-08'), { last: '2026-12-08', next: '2031-02-04' }); // posted today counts as posted
  assert.deepEqual(studyDates([], '2026-12-03'), { last: null, next: null });
  assert.deepEqual(studyDates(['2022-02-08'], '2026-12-03'), { last: '2022-02-08', next: null });
});

test('placeholder blocks use the names the Social Scheduler templates ask for, in the template\'s order', () => {
  assert.equal(
    placeholderBlock('cemeteries', { name: 'Mount Pleasant Cemetery, Toronto, Ontario', profiles: 3167, url: 'https://www.wikitree.com/wiki/Category:Mount_Pleasant_Cemetery,_Toronto,_Ontario' }),
    'CEMETERY: Mount Pleasant Cemetery, Toronto, Ontario\nN: 3,167\nCATEGORY URL: https://www.wikitree.com/wiki/Category:Mount_Pleasant_Cemetery,_Toronto,_Ontario',
  );
  assert.equal(
    placeholderBlock('projects', { name: 'WikiTree_Apps', image: { kind: 'file', value: 'DBAZ-66.png' }, url: 'https://www.wikitree.com/wiki/Project:WikiTree_Apps' }),
    'project name: WikiTree_Apps\nimage: DBAZ-66.png\nlink: https://www.wikitree.com/wiki/Project:WikiTree_Apps',
  );
  assert.equal(
    placeholderBlock('projects', { name: 'Italy', image: { kind: 'none', value: '' }, url: 'https://www.wikitree.com/wiki/Project:Italy' }),
    'project name: Italy\nimage: \nlink: https://www.wikitree.com/wiki/Project:Italy',
  );
  assert.equal(placeholderBlock('ons', { surname: 'Van Orden' }), 'surname: Van Orden');
  assert.equal(
    placeholderBlock('ops', { name: 'Elmina, Ghana', link: 'https://www.wikitree.com/wiki/Space:Elmina,_Ghana_One_Place_Study' }),
    'place: Elmina, Ghana\nimage: \nlink: https://www.wikitree.com/wiki/Space:Elmina,_Ghana_One_Place_Study',
  );
  assert.equal(placeholderBlock('cemeteries', { name: 'X', profiles: null, url: 'u' }), 'CEMETERY: X\nN: \nCATEGORY URL: u');
  for (const kind of Object.keys(PLACEHOLDERS)) assert.ok(placeholderNames(kind).length > 0);
  assert.deepEqual(placeholderNames('cemeteries'), ['CEMETERY', 'N', 'CATEGORY URL']);
  assert.equal(placeholderBlock('nothing', {}), '');
});

test('the version in js/config.js matches package.json and the changelog', () => {
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  assert.equal(VERSION, pkg.version);
  const changelog = readFileSync(new URL('../CHANGELOG.md', import.meta.url), 'utf8');
  assert.ok(changelog.includes(`## ${VERSION} (${RELEASED})`) || changelog.includes('## Not yet released'));
});

test('placesNamedIn: a study matches when its name, or the part before the comma, is in the theme, sponsor, or question', () => {
  const places = [
    { name: 'Elmina, Ghana' },
    { name: 'Hermitage Castle, Roxburghshire' },
    { name: 'Monroe' },
    { name: 'Otis' },
    { name: 'Ayr' },
    { name: 'Edinburgh Castle, Edinburgh, Midlothian' },
  ];
  const named = (row) => placesNamedIn(row, places).map((m) => `${m.place.name}:${m.field}`);
  assert.deepEqual(named({ theme: 'Slave forts of Elmina', sponsor: '', qotw: '' }), ['Elmina, Ghana:theme']);
  assert.deepEqual(named({ theme: '', sponsor: '', qotw: 'Have you visited Edinburgh Castle?' }), ['Edinburgh Castle, Edinburgh, Midlothian:qotw']);
  assert.deepEqual(named({ theme: 'Monroe doctrine', sponsor: '', qotw: '' }), ['Monroe:theme']);
  assert.deepEqual(named({ theme: 'Ayr and Otis', sponsor: '', qotw: '' }), ['Otis:theme']); // Ayr has under 4 letters, so it is skipped
  assert.deepEqual(named({ theme: 'Hermitage', sponsor: '', qotw: '' }), []); // part of a name only, not the whole name or its first part
  assert.deepEqual(named({ theme: 'Missing and Mysterious Ancestors, feat. Agatha Christie', sponsor: '', qotw: '' }), []);
  assert.deepEqual(named(null), []);
});

import { cemeteryDates } from '../js/model.js';

test('cemeteryDates: when a cemetery was the showcase and when it is next, from the schedule rows that name it', () => {
  const schedule = [
    { date: '2026-12-11', name: 'Mount Pleasant Cemetery, Toronto, Ontario' },
    { date: '2026-12-18', name: 'Pioneer Cemetery, Mason County, West Virginia' },
    { date: '2027-06-11', name: 'mount pleasant cemetery, toronto, ontario' },
    { date: '2026-12-25', name: '' },
  ];
  assert.deepEqual(cemeteryDates('Mount Pleasant Cemetery, Toronto, Ontario', schedule, '2026-12-17'), { last: '2026-12-11', next: '2027-06-11' });
  assert.deepEqual(cemeteryDates('Pioneer Cemetery, Mason County, West Virginia', schedule, '2026-12-17'), { last: null, next: '2026-12-18' });
  assert.deepEqual(cemeteryDates('Pioneer Cemetery, Mason County, West Virginia', schedule, '2026-12-18'), { last: '2026-12-18', next: null });
  assert.deepEqual(cemeteryDates('Somewhere Else', schedule, '2026-12-17'), { last: null, next: null });
});

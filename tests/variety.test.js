import test from 'node:test';
import assert from 'node:assert/strict';
import { planningMonday } from '../js/dates.js';
import { continentOf, placeFromLink } from '../js/regions.js';
import { buildOps } from '../js/build.js';
import { opsHistory, plannedFor, suggestOps } from '../js/model.js';

test('planningMonday: the week rolls over on Thursday (planned on Thursday for the following week)', () => {
  // Week of Mon 7 Dec 2026: Monday to Wednesday are still in it, Thursday to Sunday already plan the next one.
  assert.equal(planningMonday('2026-12-07'), '2026-12-07'); // Mon
  assert.equal(planningMonday('2026-12-08'), '2026-12-07'); // Tue
  assert.equal(planningMonday('2026-12-09'), '2026-12-07'); // Wed
  assert.equal(planningMonday('2026-12-03'), '2026-12-07'); // Thu 3 Dec plans the week of 7 Dec
  assert.equal(planningMonday('2026-12-04'), '2026-12-07'); // Fri
  assert.equal(planningMonday('2026-12-05'), '2026-12-07'); // Sat
  assert.equal(planningMonday('2026-12-06'), '2026-12-07'); // Sun
  assert.equal(planningMonday('2026-12-10'), '2026-12-14'); // Thu 10 Dec plans the week of 14 Dec
  assert.equal(planningMonday('2026-12-31'), '2027-01-04'); // across the new year
});

test('placeFromLink reads the place out of a Space page link', () => {
  assert.equal(placeFromLink('https://www.wikitree.com/wiki/Space:Perth%2C_Ontario_One_Place_Study'), 'Perth, Ontario');
  assert.equal(placeFromLink('https://www.wikitree.com/wiki/Space:Le_Pr%C3%AAcheur,_Martinique_One_Place_Study'), 'Le Prêcheur, Martinique');
  assert.equal(placeFromLink('https://example.com/x'), '');
  assert.equal(placeFromLink(''), '');
});

test('continentOf looks at the end of the place first, and says "" when it does not know', () => {
  assert.equal(continentOf('Perth, Ontario'), 'North America');
  assert.equal(continentOf('Kilmarnock, Ayrshire'), 'Europe');
  assert.equal(continentOf('Honokaʻa, Hawaiʻi'), 'North America');
  assert.equal(continentOf('Bluff, Southland'), 'Oceania');
  assert.equal(continentOf('Elmina, Ghana'), 'Africa');
  assert.equal(continentOf('Évora, Alentejo'), 'Europe');
  assert.equal(continentOf('Some Farm'), '');
  assert.equal(continentOf('', 'Rowley, Massachusetts'), 'North America'); // first text empty, second used
});

test('buildOps takes cards as names or as objects, prefers the card link, and keeps due dates and continents', () => {
  const out = buildOps({
    lists: {
      nextUp: {
        name: '#OnePlaceWednesday',
        complete: true,
        cards: [
          'This list is for the automation rule that selects the Social Media Showcase study',
          { name: 'Perth', link: 'https://www.wikitree.com/wiki/Space:Perth%2C_Ontario_One_Place_Study' },
          { name: 'Aas Farm', continent: 'Europe', due: '2026-12-16' },
          'Nowhereville',
        ],
      },
      done: { name: 'Social Media Showcase', complete: true, cards: [{ name: 'Bluff, Southland', due: '2026-12-02T09:00:00Z' }, 'Plain Old Name'] },
    },
  });
  const by = Object.fromEntries(out.places.map((p) => [p.name, p]));
  assert.equal(by.Perth.link, 'https://www.wikitree.com/wiki/Space:Perth%2C_Ontario_One_Place_Study');
  assert.equal(by.Perth.linkFrom, 'card');
  assert.equal(by.Perth.continent, 'North America');
  assert.equal(by['Aas Farm'].continent, 'Europe'); // set on the card
  assert.equal(by['Aas Farm'].due, '2026-12-16');
  assert.equal(by['Aas Farm'].linkFrom, 'name');
  assert.equal(by['Aas Farm'].link, 'https://www.wikitree.com/wiki/Space:Aas_Farm_One_Place_Study');
  assert.equal(by['Bluff, Southland'].due, '2026-12-02');
  assert.equal(by['Bluff, Southland'].continent, 'Oceania');
  assert.equal(by['Plain Old Name'].due, null);
  assert.equal(out.places.length, 5); // three next-up and two done; the explanation card is skipped
  // A next-up card with no known continent is reported; a done card is not.
  assert.deepEqual(out.warnings.map((w) => w.message.split(':')[0]), ['Nowhereville']);
});

const place = (name, status, continent, due = null, position = 1) => ({ name, status, continent, due, position });

test('opsHistory: gap to the nearest other date, forward or back, and never-used continents', () => {
  const places = [
    place('A', 'done', 'North America', '2026-12-02'),
    place('B', 'done', 'Europe', '2026-11-04'),
    place('C', 'next-up', 'Europe', '2026-12-30'), // already picked for a later Wednesday
    place('D', 'done', 'Asia', '2026-12-09'), // the date being planned: ignored
  ];
  const h = Object.fromEntries(opsHistory(places, '2026-12-09').map((r) => [r.continent, r]));
  assert.equal(h['North America'].gapDays, 7);
  assert.equal(h['North America'].last, '2026-12-02');
  assert.equal(h.Europe.gapDays, 21); // 4 Nov is 35 days back, 30 Dec is 21 days ahead
  assert.equal(h.Europe.next, '2026-12-30');
  assert.equal(h.Asia.gapDays, Infinity);
  assert.equal(h.Asia.total, 0);
  assert.equal(h['North America'].recent, 1);
});

test('suggestOps picks the continent that has gone longest, among those with a study waiting', () => {
  const places = [
    place('Done NA', 'done', 'North America', '2026-12-02'),
    place('Done EU', 'done', 'Europe', '2026-11-18'),
    place('Waiting NA', 'next-up', 'North America', null, 1),
    place('Waiting EU 1', 'next-up', 'Europe', null, 2),
    place('Waiting EU 2', 'next-up', 'Europe', null, 3),
    place('Waiting unknown', 'next-up', '', null, 4),
  ];
  const s = suggestOps(places, '2026-12-09');
  // Oceania, Africa, Asia and South America have never been used but have nothing waiting, so Europe (3 weeks) beats NA (1 week).
  assert.equal(s.continent, 'Europe');
  assert.equal(s.place.name, 'Waiting EU 1'); // the first one on the Trello list
  assert.equal(s.unknown, 1);
  assert.equal(s.ranking[0].gapDays, Infinity);
});

test('suggestOps leaves out a study already picked for a later Wednesday, and says so when nothing can be suggested', () => {
  const picked = [place('Picked', 'next-up', 'Europe', '2026-12-16', 1)];
  assert.equal(suggestOps(picked, '2026-12-09').place, null);
  assert.equal(suggestOps([], '2026-12-09').continent, null);
});

test('plannedFor finds the card whose due date is the Wednesday', () => {
  const places = [place('X', 'next-up', 'Europe', '2026-12-09'), place('Y', 'done', 'Europe', '2026-12-02')];
  assert.equal(plannedFor(places, '2026-12-09').name, 'X');
  assert.equal(plannedFor(places, '2026-12-16'), null);
});

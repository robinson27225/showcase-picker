import test from 'node:test';
import assert from 'node:assert/strict';
import { spaceLinkFrom, trelloRaw } from '../js/trello.js';
import { buildOps } from '../js/build.js';

test('spaceLinkFrom: plain, Markdown, trailing punctuation, and place names that end in a bracket', () => {
  assert.equal(spaceLinkFrom('See https://www.wikitree.com/wiki/Space:Perth,_Ontario_One_Place_Study for more.'), 'https://www.wikitree.com/wiki/Space:Perth,_Ontario_One_Place_Study');
  assert.equal(spaceLinkFrom('[the study](https://www.wikitree.com/wiki/Space:Perth,_Ontario_One_Place_Study)'), 'https://www.wikitree.com/wiki/Space:Perth,_Ontario_One_Place_Study');
  assert.equal(spaceLinkFrom('https://www.wikitree.com/wiki/Space:Milton_(Township),_Ontario_One_Place_Study'), 'https://www.wikitree.com/wiki/Space:Milton_(Township),_Ontario_One_Place_Study');
  assert.equal(spaceLinkFrom('([Milton](https://www.wikitree.com/wiki/Space:Milton_(Township)))'), 'https://www.wikitree.com/wiki/Space:Milton_(Township)');
  assert.equal(spaceLinkFrom('http://www.wikitree.com/wiki/Space:Dew.'), 'https://www.wikitree.com/wiki/Space:Dew');
  assert.equal(spaceLinkFrom('no link here, only https://example.com/x'), '');
  assert.equal(spaceLinkFrom(undefined), '');
});

const lists = [{ id: 'L1', name: '#OnePlaceWednesday' }, { id: 'L2', name: 'Social Media Showcase' }, { id: 'L3', name: 'Studies' }];
const cards = [
  { id: 'a2', name: 'Porto, Norte', due: null, desc: 'https://www.wikitree.com/wiki/Space:Porto%2C_Portugal_One_Place_Study', idList: 'L1', pos: 20 },
  { id: 'a1', name: 'This list is for the automation rule that selects the Social Media Showcase study', due: null, desc: '', idList: 'L1', pos: 10 },
  { id: 'b1', name: 'Dunedin', due: '2026-12-02T16:00:00.000Z', desc: 'https://www.wikitree.com/wiki/Space:Dunedin,_Otago_One_Place_Study', idList: 'L2', pos: 5 },
  { id: 'x1', name: 'Not either list', due: null, desc: '', idList: 'L3', pos: 1 },
];
const localDate = (utc) => utc.slice(0, 10); // the real one converts to Mountain time inside Apps Script

test('trelloRaw: reads the two lists in card order, with ids, local due dates and Space links', () => {
  const raw = trelloRaw({ boardLists: lists, boardCards: cards, names: { nextUp: '#OnePlaceWednesday', done: 'Social Media Showcase' }, localDate });
  assert.deepEqual(raw.lists.nextUp.cards.map((c) => c.id), ['a1', 'a2']);
  assert.deepEqual(raw.lists.done.cards, [{ id: 'b1', name: 'Dunedin', due: '2026-12-02', link: 'https://www.wikitree.com/wiki/Space:Dunedin,_Otago_One_Place_Study' }]);
  assert.equal(raw.lists.nextUp.complete, true);
});

test('trelloRaw feeds buildOps: the explanation card is skipped, ids and due dates carry through', () => {
  const raw = trelloRaw({ boardLists: lists, boardCards: cards, names: { nextUp: '#OnePlaceWednesday', done: 'Social Media Showcase' }, localDate });
  const { places, warnings } = buildOps(raw);
  assert.deepEqual(places.map((p) => [p.id, p.name, p.status, p.due]), [['a2', 'Porto, Norte', 'next-up', null], ['b1', 'Dunedin', 'done', '2026-12-02']]);
  assert.equal(places[0].continent, 'Europe');
  assert.deepEqual(warnings, []);
});

test('trelloRaw: a list that is not on the board is left out, so buildOps can say so', () => {
  const raw = trelloRaw({ boardLists: [lists[0]], boardCards: cards, names: { nextUp: '#OnePlaceWednesday', done: 'Social Media Showcase' }, localDate });
  assert.equal(raw.lists.done, undefined);
  assert.match(buildOps(raw).warnings[0].message, /done list is missing/);
});

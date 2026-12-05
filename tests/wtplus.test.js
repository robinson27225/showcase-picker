import test from 'node:test';
import assert from 'node:assert/strict';
import { countryOf, lookupFacts, parseCsv, plusQuery, summarizeProfiles } from '../js/wtplus.js';
import { g2gPost, listPhrase } from '../js/g2g.js';

const CSV = [
  'Id;Name;Birth Date Txt;Birth Location',
  '1;"A";1612-03-04;"Kilbarchan, Renfrewshire, Scotland"',
  '2;"B ""the elder"";\nline two";1850;"Toronto, Ontario, Canada"',
  '3;"C";abt 1790;"Glasgow, Scotland"',
  '4;"D";;"Boston, Massachusetts, USA"',
  '5;"E";1901-01-01;',
].join('\n');

test('plusQuery: a surname at birth for studies, a location for places, no stray quotes or commas', () => {
  assert.equal(plusQuery('ons', 'MacFarlane'), 'LastNameAtBirth="MacFarlane"');
  assert.equal(plusQuery('ops', 'Tataraimaka, Taranaki'), 'Location="Tataraimaka Taranaki"');
  assert.equal(plusQuery('ons', 'Mac"Farlane'), 'LastNameAtBirth="MacFarlane"');
  assert.equal(plusQuery('ons', '  '), '');
});

test('parseCsv handles semicolons, quotes, doubled quotes, and line breaks inside quotes', () => {
  const rows = parseCsv(CSV);
  assert.equal(rows.length, 6);
  assert.deepEqual(rows[2], ['2', 'B "the elder";\nline two', '1850', 'Toronto, Ontario, Canada']);
});

test('countryOf takes the last part and tidies USA and UK', () => {
  assert.equal(countryOf('Kilbarchan, Renfrewshire, Scotland'), 'Scotland');
  assert.equal(countryOf('Boston, Massachusetts, USA'), 'United States');
  assert.equal(countryOf('London, UK'), 'United Kingdom');
  assert.equal(countryOf(''), '');
});

test('summarizeProfiles returns only totals: count, earliest year, top countries', () => {
  const s = summarizeProfiles(CSV);
  assert.equal(s.ok, true);
  assert.equal(s.count, 5);
  assert.equal(s.earliest, 1612);
  assert.equal(s.latest, 1901);
  assert.deepEqual(s.countries, ['Scotland', 'Canada', 'United States']);
  assert.equal(summarizeProfiles('a;b\n1;2').ok, false);
});

const json = (found) => ({ ok: true, json: async () => ({ response: { found } }) });
const text = (body) => ({ ok: true, text: async () => body });

test('lookupFacts: asks for the count first, then the table, one at a time', async () => {
  const urls = [];
  const r = await lookupFacts('ons', 'MacFarlane', async (url) => { urls.push(url); return url.includes('.json') ? json(5) : text(CSV); });
  assert.deepEqual(r, { ok: true, found: 5, earliest: 1612, countries: ['Scotland', 'Canada', 'United States'], partial: false });
  assert.equal(urls.length, 2);
  assert.ok(urls[0].includes('/ShowcasePicker.json') && urls[0].includes(encodeURIComponent('LastNameAtBirth="MacFarlane"')));
  assert.ok(urls[1].includes('.csv'));
});

test('lookupFacts: none found, too many, and failures are plain results, never exceptions', async () => {
  assert.deepEqual(await lookupFacts('ops', 'Nowhere', async () => json(0)), { ok: true, found: 0, earliest: null, countries: [], partial: false });
  const big = await lookupFacts('ops', 'London', async (u) => { assert.ok(u.includes('.json')); return json(90000); });
  assert.equal(big.partial, true);
  assert.equal(big.found, 90000);
  for (const fetchFn of [async () => { throw new Error('offline'); }, async () => ({ ok: false, status: 429 }), async () => ({ ok: true, json: async () => ({}) })]) {
    const r = await lookupFacts('ons', 'X', fetchFn);
    assert.equal(r.ok, false);
    assert.match(r.error, /WikiTree\+ did not answer/);
  }
  const bad = await lookupFacts('ons', 'X', async (u) => (u.includes('.json') ? json(3) : text('a;b\n1;2')));
  assert.equal(bad.ok, false);
  assert.equal((await lookupFacts('ons', '', async () => assert.fail('no request without a name'))).ok, false);
});

test('listPhrase uses the serial comma and "the" where a country needs it', () => {
  assert.equal(listPhrase(['Scotland']), 'Scotland');
  assert.equal(listPhrase(['Scotland', 'Canada']), 'Scotland and Canada');
  assert.equal(listPhrase(['Canada', 'Scotland', 'United States']), 'Canada, Scotland, and the United States');
});

test('ONS post: leaders and facts appear only when given, and bad IDs are reported', () => {
  const plain = g2gPost('ons', { name: 'MacFarlane', profiles: '2287' });
  assert.ok(!plain.body.includes('led by') && !plain.body.includes('earliest'));
  const full = g2gPost('ons', { name: 'MacFarlane', profiles: '2287', leaders: 'Robinson-27225, Peasley-222', earliest: '1502', countries: 'Scotland, Canada, United States' });
  assert.match(full.body, /This study is led by \[Robinson-27225\]\(https:\/\/www\.wikitree\.com\/wiki\/Robinson-27225\) and \[Peasley-222\]/);
  assert.match(full.body, /The earliest MacFarlane birth on WikiTree is from 1502\. Common birthplaces include Scotland, Canada, and the United States\./);
  const bad = g2gPost('ons', { name: 'MacFarlane', leaders: 'Azure', earliest: '15th century' });
  assert.ok(!bad.body.includes('led by') && !bad.body.includes('earliest'));
  assert.ok(bad.notes.some((n) => n.includes('"Azure" is not a WikiTree ID')));
  assert.ok(bad.notes.some((n) => n.includes('earliest birth year should be four digits')));
});

test('OPS post: start date, leaders, and place facts', () => {
  const plain = g2gPost('ops', { name: 'Tataraimaka, Taranaki' });
  assert.ok(!plain.body.includes('led by') && !plain.body.includes('profiles with a birth'));
  const full = g2gPost('ops', { name: 'Tataraimaka, Taranaki', profiles: '430', earliest: '1840', started: 'Mar 2021', leaders: 'Robinson-27225' });
  assert.match(full.body, /started on WikiTree in Mar 2021/);
  assert.match(full.body, /led by \[Robinson-27225\]/);
  assert.match(full.body, /WikiTree has almost 450 profiles with a birth, death, or marriage in Tataraimaka, Taranaki, with births going back to 1840\./);
  assert.match(g2gPost('ops', { name: 'X', earliest: '1840' }).body, /Births on WikiTree in X go back to 1840\./);
});

test('the study intro sentence stays when there is no start date (ONS, OPS, and the project join line)', () => {
  assert.match(g2gPost('ons', { name: 'MacFarlane' }).body, /is this week's \[One Name Study\]\(.*\) showcase on WikiTree, the free family tree/);
  assert.match(g2gPost('ops', { name: 'Perth, Ontario' }).body, /showcase on WikiTree, the free family tree/);
  assert.match(g2gPost('projects', { name: 'Cemeterist', display: 'Cemeterist' }).body, /to see how to join\./);
});

test('summarizeProfiles names England or Scotland instead of the overlapping United Kingdom', () => {
  const csv = 'Birth Date Txt;Birth Location\n1800;"X, UK"\n1801;"Y, UK"\n1802;"Z, Scotland"\n1803;"W, Canada"';
  assert.deepEqual(summarizeProfiles(csv).countries, ['Canada', 'Scotland']);
});

import { lookupCoordinators, parseCoordinators } from '../js/wtplus.js';

const PAGE = '<div>Coordinator: <a href="/wiki/Dew-255">Melissa (Dew) Daniel</a> <button class="btn">contact Melissa</button></div><div>Top: <a href="/wiki/Other-1">Other</a></div>';

test('parseCoordinators reads the ID and name after "Coordinator:" and nothing after it', () => {
  assert.deepEqual(parseCoordinators(PAGE), [{ id: 'Dew-255', name: 'Melissa (Dew) Daniel' }]);
  assert.deepEqual(parseCoordinators('<p>Coordinators: <a href="https://www.wikitree.com/wiki/A-1">A</a> and <a href="/wiki/B-2">B</a></p>').map((c) => c.id), ['A-1', 'B-2']);
  assert.deepEqual(parseCoordinators('<p>No coordinator here</p>'), []);
  assert.deepEqual(parseCoordinators(''), []);
});

test('lookupCoordinators asks for the upper-case surname page and never throws', async () => {
  const urls = [];
  const ok = await lookupCoordinators('Dew', async (u) => { urls.push(u); return { ok: true, text: async () => PAGE }; });
  assert.deepEqual(ok, { ok: true, coordinators: [{ id: 'Dew-255', name: 'Melissa (Dew) Daniel' }] });
  assert.deepEqual(urls, ['https://www.wikitree.com/genealogy/DEW']);
  assert.equal((await lookupCoordinators('Mac Farlane', async (u) => { urls.push(u); return { ok: true, text: async () => '' }; })).coordinators.length, 0);
  assert.ok(urls[1].endsWith('/MAC_FARLANE'));
  for (const f of [async () => { throw new Error('x'); }, async () => ({ ok: false, status: 404 })]) assert.equal((await lookupCoordinators('Dew', f)).ok, false);
  assert.equal((await lookupCoordinators('', async () => assert.fail('no request'))).ok, false);
});

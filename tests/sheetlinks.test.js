import test from 'node:test';
import assert from 'node:assert/strict';
import { fetchSheetRow, findSheetRow } from '../js/sheetlinks.js';
import { parseCsv } from '../js/csv.js';

const CSH = [
  '"Post date (Fri)","Region","Cemetery category name","Category link","Profiles","Notes","Facebook link","X link","Mastodon link","Bluesky link","LinkedIn link","Instagram link","Threads link","TikTok link","Reddit link","YouTube link","Links updated"',
  '"Fri 12/4/2026","Europe","Old Cemetery, Somewhere","","10","","","","","","","","","","","",""',
  '"Fri 12/11/2026","North America","Mount Pleasant Cemetery, Toronto, Ontario","","3,167","","https://www.facebook.com/WikiTreeOfficial/posts/999","n/a","","https://bsky.app/profile/x/post/1","","","","https://www.tiktok.com/@x/video/1","","https://youtu.be/abc","2026-12-11 08:15 ET"',
].join('\n');

test('parseCsv can read comma-separated text with quoted commas and line breaks', () => {
  assert.deepEqual(parseCsv('a,"b, c","d\ne"\n1,2,3', ','), [['a', 'b, c', 'd\ne'], ['1', '2', '3']]);
});

test('findSheetRow: the row for the date, links by header, only real web addresses, the name, and when it was updated', () => {
  const r = findSheetRow('cemeteries', CSH, '2026-12-11');
  assert.equal(r.ok, true);
  assert.equal(r.found, true);
  assert.equal(r.name, 'Mount Pleasant Cemetery, Toronto, Ontario');
  assert.deepEqual(r.links, { facebook: 'https://www.facebook.com/WikiTreeOfficial/posts/999', bluesky: 'https://bsky.app/profile/x/post/1', youtube: 'https://youtu.be/abc' });
  assert.equal(r.updated, '2026-12-11 08:15 ET');
});

test('findSheetRow: no row for the date, and a missing date column, are plain results', () => {
  assert.deepEqual(findSheetRow('cemeteries', CSH, '2026-12-18'), { ok: true, found: false, tab: 'Cemetery Showcase', links: {}, extra: {}, name: '' });
  const bad = findSheetRow('ons', CSH, '2026-12-11');
  assert.equal(bad.ok, false);
  assert.match(bad.error, /no "Date of Post" column/);
  assert.equal(findSheetRow('weddings', CSH, '2026-12-11').ok, false);
});

test('findSheetRow understands each tab\'s date style: yyyymmdd (ONS, OPS), m/d/yyyy (Projects), Fri m/d/yyyy (Cemeteries)', () => {
  const ons = 'ONS,Date of Post,Facebook link\nPeasley,20261208,https://f.example/1\nRosling,20261215,';
  assert.equal(findSheetRow('ons', ons, '2026-12-08').name, 'Peasley');
  assert.equal(findSheetRow('ons', ons, '2026-12-08').links.facebook, 'https://f.example/1');
  const ops = 'Study,Date of Post,Study Space page\nPerth Ontario,20261209,Space:X';
  assert.equal(findSheetRow('ops', ops, '2026-12-09').name, 'Perth Ontario');
  const psh = 'Type,Project,Post Week,X link\nFunctional,Bloggers,12/10/2026,https://x.example/2';
  assert.equal(findSheetRow('projects', psh, '2026-12-10').links.x, 'https://x.example/2');
});

test('fetchSheetRow asks for the right tab and never throws', async () => {
  const urls = [];
  const r = await fetchSheetRow('cemeteries', '2026-12-11', async (u) => { urls.push(u); return { ok: true, text: async () => CSH }; });
  assert.equal(r.found, true);
  assert.ok(urls[0].includes('/gviz/tq?') && urls[0].includes('sheet=Cemetery%20Showcase') && urls[0].includes('out:csv'));
  for (const f of [async () => { throw new Error('offline'); }, async () => ({ ok: false, status: 403 })]) {
    const bad = await fetchSheetRow('ons', '2026-12-08', f);
    assert.equal(bad.ok, false);
    assert.match(bad.error, /Anyone with the link can view/);
  }
});

import { showcaseDate } from '../js/dates.js';

test('showcaseDate: each showcase is shown from the day before its post day to the day after, for that week', () => {
  // The week of Mon 7 Dec 2026: Tue 8 (ONS), Wed 9 (OPS), Thu 10 (PSH), Fri 11 (CSH).
  const days = { mon: '2026-12-07', tue: '2026-12-08', wed: '2026-12-09', thu: '2026-12-10', fri: '2026-12-11', sat: '2026-12-12' };
  for (const d of ['mon', 'tue', 'wed']) assert.equal(showcaseDate(days[d], 2), '2026-12-08', `ONS on ${d}`);
  for (const d of ['tue', 'wed', 'thu']) assert.equal(showcaseDate(days[d], 3), '2026-12-09', `OPS on ${d}`);
  for (const d of ['wed', 'thu', 'fri']) assert.equal(showcaseDate(days[d], 4), '2026-12-10', `PSH on ${d}`);
  for (const d of ['thu', 'fri', 'sat']) assert.equal(showcaseDate(days[d], 5), '2026-12-11', `CSH on ${d}`);
});

test('showcaseDate: outside its window a showcase shows the week being planned (the coming one)', () => {
  assert.equal(showcaseDate('2026-12-10', 2), '2026-12-15', 'ONS on Thursday: next Tuesday');
  assert.equal(showcaseDate('2026-12-13', 2), '2026-12-15', 'ONS on Sunday: next Tuesday');
  assert.equal(showcaseDate('2026-12-12', 4), '2026-12-17', 'PSH on Saturday: next Thursday');
  assert.equal(showcaseDate('2026-12-14', 3), '2026-12-16', 'OPS on the next Monday: that Wednesday');
  assert.equal(showcaseDate('2026-12-06', 5), '2026-12-11', 'CSH on the Sunday before: the coming Friday');
  assert.equal(showcaseDate('2026-12-09', 5), '2026-12-11', 'CSH on Wednesday: the coming Friday');
});

test('findSheetRow: a project row also gives the alt text, the page\'s join sentence, and the G2G tag', () => {
  const PSH = [
    '"Project","Post Week","Image","Facebook link","Alt text","Join line","G2G tag"',
    '"Portugal","12/10/2026","AZPL.png","","A cork oak tree on a gold circle","Answer our [G2G welcome post](https://www.wikitree.com/g2g/2111837) to join the Portugal project and get a badge.","portugal"',
    '"Texas","12/17/2026","x.png","","","",""',
  ].join('\n');
  const r = findSheetRow('projects', PSH, '2026-12-10');
  assert.deepEqual(r.extra, { imageAlt: 'A cork oak tree on a gold circle', joinLine: 'Answer our [G2G welcome post](https://www.wikitree.com/g2g/2111837) to join the Portugal project and get a badge.', tags: 'portugal' });
  assert.deepEqual(findSheetRow('projects', PSH, '2026-12-17').extra, {}, 'empty cells give nothing');
  assert.deepEqual(findSheetRow('cemeteries', CSH, '2026-12-11').extra, {}, 'only the project tab has these columns');
});

import { fetchJoinLinks, findJoinLinks, g2gPostLink } from '../js/sheetlinks.js';

test('g2gPostLink: a link or a post number, as the standard address; nothing else', () => {
  const want = 'https://www.wikitree.com/g2g/1518087';
  for (const v of ['1518087', ' https://www.wikitree.com/g2g/1518087 ', 'http://wikitree.com/g2g/1518087', 'www.wikitree.com/g2g/1518087/join-the-project', `${want}?show=1`]) assert.equal(g2gPostLink(v), want, v);
  for (const v of ['', 'soon', 'https://example.com/g2g/1518087', 'https://www.wikitree.com/wiki/Project:Cemeterist', '12', '1518087 old']) assert.equal(g2gPostLink(v), '', v);
});

test('findJoinLinks: rows by showcase (CSH is the cemeteries), empty and PSH rows ignored, a bad cell reported', () => {
  const csv = '"Showcase","Join post link","Notes"\n"ONS","2222222",""\n"OPS","soon",""\n"CSH","https://www.wikitree.com/g2g/3333333",""\n"PSH","","on the other tab"';
  assert.deepEqual(findJoinLinks(csv), { ok: true, links: { ons: 'https://www.wikitree.com/g2g/2222222', cemeteries: 'https://www.wikitree.com/g2g/3333333' }, bad: { ops: 'soon' } });
});

test('findJoinLinks: another tab (what Google sends for a missing one) is refused, and a failed read is a plain result', async () => {
  assert.equal(findJoinLinks('"Type","Project","Post Week"\n"Functional","Bloggers","12/3/2026"').ok, false);
  const urls = [];
  await fetchJoinLinks(async (u) => { urls.push(u); return { ok: true, text: async () => '"Showcase","Join post link"' }; });
  assert.ok(urls[0].includes('sheet=G2G%20Join%20Posts'));
  const bad = await fetchJoinLinks(async () => { throw new Error('offline'); });
  assert.equal(bad.ok, false);
});

test('findSheetRow reads the showcase\'s own G2G post number from the "G2G post" column, as a bare number', () => {
  const ons = 'ONS,Date of Post,G2G post\nDew,20261208,https://www.wikitree.com/g2g/2171234/dew\nReilly,20261215,"2,171,235"\nRosling,20261222,';
  assert.equal(findSheetRow('ons', ons, '2026-12-08').g2g, '2171234');
  assert.equal(findSheetRow('ons', ons, '2026-12-15').g2g, '2171235');
  assert.equal(findSheetRow('ons', ons, '2026-12-22').g2g, '');
  assert.equal(findSheetRow('ons', 'ONS,Date of Post\nDew,20261208', '2026-12-08').g2g, '', 'a tab without the column has none');
});

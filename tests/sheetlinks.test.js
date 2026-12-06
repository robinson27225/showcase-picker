import test from 'node:test';
import assert from 'node:assert/strict';
import { fetchSheetRow, findSheetRow } from '../js/sheetlinks.js';
import { parseCsv } from '../js/wtplus.js';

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
  assert.deepEqual(findSheetRow('cemeteries', CSH, '2026-12-18'), { ok: true, found: false, tab: 'Cemetery Showcase', links: {}, name: '' });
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

import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { spacePageFromLink, wikiPageFromUrl, wikiRow, wikiRows } from '../js/model.js';
import { WIKI_ROW_CELLS } from '../js/config.js';

const lines = (row) => row.text.split('\n');
const subject = (row) => lines(row)[2];

test('a row is "|-", the Day, the subject, then nine platform cells and the last cell', () => {
  const row = wikiRow('ons', { surname: 'Dew' }, '2026-12-08');
  const l = lines(row);
  assert.equal(l.length, 13);
  assert.deepEqual(l.slice(0, 2), ['|-', '|Tue']);
  assert.deepEqual(l.slice(3), WIKI_ROW_CELLS);
  assert.equal(l[3 + 7], '|', 'the TikTok cell is empty');
  assert.equal(l[12], '|[https://www.youtube.com/post// Link]<br>{{G2GLink|}}');
  assert.deepEqual(row.warnings, []);
  assert.doesNotMatch(row.text, /＠/, 'plain @ signs, as in the templates file');
});

// The templates file lives outside this repository (Azure's drafts folder), so this check runs only where it exists.
const TEMPLATES = join(homedir(), 'code/docs/social media posts page/social post page markup templates 20261204.txt');
test('the placeholder cells equal the ones in the templates file for all four showcases', { skip: !existsSync(TEMPLATES) && 'templates file not on this computer' }, () => {
  const file = readFileSync(TEMPLATES, 'utf8').split('\n');
  const rowAfter = (marker) => {
    const i = file.findIndex((line) => line.startsWith(marker));
    assert.ok(i >= 0, marker);
    return file.slice(i + 1, i + 11);
  };
  for (const marker of ['!{{Tag Link|One_Name_Studies}}', '!{{Tag Link|One_Place_Studies}}', '|{{Tag Link|Projects}}', '!{{Tag Link|Cemeteries}}']) {
    assert.deepEqual(rowAfter(marker), WIKI_ROW_CELLS, marker);
  }
});

test('ONS: the Space name takes underscores, the shown name keeps its spaces, accents, and apostrophes', () => {
  assert.equal(subject(wikiRow('ons', { surname: 'Van Orden' }, '2026-12-08')), "!{{Tag Link|One_Name_Studies}}<br>'''[[Space:Van_Orden_Name_Study|Van Orden]]'''<br>[[Image:AZPL-31.png|125px]]");
  assert.match(subject(wikiRow('ons', { surname: "O'Brien" }, '2026-12-08')), /\[\[Space:O'Brien_Name_Study\|O'Brien\]\]/);
  assert.match(subject(wikiRow('ons', { surname: 'Müller' }, '2026-12-08')), /\[\[Space:Müller_Name_Study\|Müller\]\]/);
  assert.match(subject(wikiRow('ons', { surname: 'Van_Orden' }, '2026-12-08')), /\|Van Orden\]\]/, 'an underscored name from the sheet is shown with a space');
});

test('OPS: the page name is read from the Space link, decoded, and the name is the page without "One Place Study"', () => {
  const row = wikiRow('ops', { name: 'Tataraimaka', link: 'https://www.wikitree.com/wiki/Space:Tataraimaka%2C_Taranaki_One_Place_Study' }, '2026-12-09');
  assert.equal(lines(row)[1], '|Wed');
  assert.equal(subject(row), "!{{Tag Link|One_Place_Studies}}<br>'''[[Space:Tataraimaka, Taranaki One Place Study|Tataraimaka, Taranaki]]'''<br>[[Image:OPS_Images-4.png|150px]]");
  assert.match(subject(wikiRow('ops', { name: 'Le Prêcheur', link: 'https://www.wikitree.com/wiki/Space:Le_Pr%C3%AAcheur,_Martinique_One_Place_Study' }, '2026-12-09')), /\[\[Space:Le Prêcheur, Martinique One Place Study\|Le Prêcheur, Martinique\]\]/);
  assert.match(subject(wikiRow('ops', { name: "Land's End", link: "https://www.wikitree.com/wiki/Space:Land's_End,_Cornwall_One_Place_Study" }, '2026-12-09')), /\[\[Space:Land's End, Cornwall One Place Study\|Land's End, Cornwall\]\]/);
  assert.match(subject(wikiRow('ops', { name: 'Milton', link: 'https://www.wikitree.com/wiki/Space:Milton_(Township),_Ontario_One_Place_Study' }, '2026-12-09')), /\[\[Space:Milton \(Township\), Ontario One Place Study\|Milton \(Township\), Ontario\]\]/);
});

test('OPS: a card name that is only the town gets the full place name from the link; with no Space link the name is used', () => {
  assert.match(subject(wikiRow('ops', { name: 'West Chiltington', link: 'https://www.wikitree.com/wiki/Space:West_Chiltington,_Sussex_One_Place_Study' }, '2026-12-09')), /\|West Chiltington, Sussex\]\]/);
  const row = wikiRow('ops', { name: 'Porto, Norte', link: '' }, '2026-12-09');
  assert.match(subject(row), /\[\[Space:Porto, Norte One Place Study\|Porto, Norte\]\]/);
});

test('PSH: the leading cell is "|" not "!", the page comes from the url (Project: or Help:), and the image file is used', () => {
  const mayflower = wikiRow('projects', { name: 'Mayflower', display: 'Mayflower', url: 'https://www.wikitree.com/wiki/Project:Mayflower', image: { kind: 'file', value: 'ABGE-137.jpg' } }, '2026-12-10');
  assert.equal(lines(mayflower)[1], '|Thu');
  assert.equal(subject(mayflower), "|{{Tag Link|Projects}}<br>'''[[Project:Mayflower|Mayflower]]'''<br>[[Image:ABGE-137.jpg|125px]]");
  assert.deepEqual(mayflower.warnings, []);
  const bloggers = wikiRow('projects', { name: 'Bloggers', display: 'Bloggers', url: 'https://www.wikitree.com/wiki/Help:Bloggers', image: { kind: 'file', value: 'Bloggers Team-1.png' } }, '2026-12-10');
  assert.equal(subject(bloggers), "|{{Tag Link|Projects}}<br>'''[[Help:Bloggers|Bloggers]]'''<br>[[Image:Bloggers Team-1.png|125px]]");
  const puritan = wikiRow('projects', { name: 'Puritan_Great_Migration', display: 'Puritan Great Migration', url: 'https://www.wikitree.com/wiki/Project:Puritan_Great_Migration', image: { kind: 'file', value: 'PGM-1.png' } }, '2026-12-10');
  assert.match(subject(puritan), /\[\[Project:Puritan_Great_Migration\|Puritan Great Migration\]\]/);
});

test('PSH: a missing, odd, or template image still copies, with the placeholder image and a warning to show', () => {
  const base = { name: 'Portugal', display: 'Portugal', url: 'https://www.wikitree.com/wiki/Project:Portugal' };
  const none = wikiRow('projects', { ...base, image: { kind: 'none', value: '' } }, '2026-12-10');
  assert.match(subject(none), /\[\[Image:FIFW-x\.png\|125px\]\]/);
  assert.match(none.warnings[0], /Portugal: no image file name on the Project Showcase tab/);
  const odd = wikiRow('projects', { ...base, image: { kind: 'odd', value: '88' } }, '2026-12-10');
  assert.match(odd.warnings[0], /the Image cell holds "88"/);
  assert.equal(wikiRow('projects', { ...base, image: { kind: 'template', value: '{{Image|x}}' } }, '2026-12-10').warnings.length, 1);
  assert.equal(wikiRow('projects', base, '2026-12-10').warnings.length, 1, 'no image field at all');
});

test('PSH: a project with no url gets the standard Project: page, and a typed-in custom project works', () => {
  assert.match(subject(wikiRow('projects', { name: 'Ireland', image: { kind: 'none', value: '' } }, '2026-12-10')), /\[\[Project:Ireland\|Ireland\]\]/);
  assert.match(subject(wikiRow('projects', { name: 'Puritan Great Migration', url: 'https://www.wikitree.com/wiki/Project:Puritan_Great_Migration', image: { kind: 'file', value: 'x.png' } }, '2026-12-10')), /\|Puritan Great Migration\]\]/);
});

test('CSH: commas, accents, and apostrophes; the category takes underscores and the shown name does not', () => {
  const row = wikiRow('cemeteries', { name: "St. Mary's Cemetery, Côte-des-Neiges, Montréal, Québec" }, '2026-12-11');
  assert.equal(lines(row)[1], '|Fri');
  assert.equal(subject(row), "!{{Tag Link|Cemeteries}}<br>'''[[:Category:St._Mary's_Cemetery,_Côte-des-Neiges,_Montréal,_Québec|St. Mary's Cemetery, Côte-des-Neiges, Montréal, Québec]]'''<br>[[Image:FIFW-35.png|100px]]");
  assert.equal(lines(row).length, 13);
  assert.equal(lines(row)[0], '|-', 'no row color');
  assert.equal(subject(wikiRow('cemeteries', { name: 'Mount Pleasant Cemetery, Toronto, Ontario' }, '2026-12-11')), "!{{Tag Link|Cemeteries}}<br>'''[[:Category:Mount_Pleasant_Cemetery,_Toronto,_Ontario|Mount Pleasant Cemetery, Toronto, Ontario]]'''<br>[[Image:FIFW-35.png|100px]]");
});

test('names that would break wiki markup get a warning, and an empty name or date is reported', () => {
  assert.match(wikiRow('ons', { surname: 'A|B' }, '2026-12-08').warnings[0], /can break wiki markup/);
  assert.match(wikiRow('cemeteries', { name: 'Bad [name]' }, '2026-12-11').warnings[0], /can break wiki markup/);
  assert.ok(wikiRow('ons', { surname: '' }, '2026-12-08').warnings.includes('The name is empty.'));
  assert.match(wikiRow('ons', { surname: 'Dew' }, '').warnings[0], /date is missing/);
  assert.match(wikiRow('weddings', {}, '2026-12-08').warnings[0], /no wiki row/);
});

test('spacePageFromLink and wikiPageFromUrl', () => {
  assert.equal(spacePageFromLink('https://www.wikitree.com/wiki/Space:Perth%2C_Ontario_One_Place_Study'), 'Perth, Ontario One Place Study');
  assert.equal(spacePageFromLink('https://www.wikitree.com/wiki/Space:Bad%ZZ_One_Place_Study'), 'Bad%ZZ One Place Study', 'a broken escape does not throw');
  assert.equal(spacePageFromLink('https://example.com/x'), '');
  assert.equal(spacePageFromLink(''), '');
  assert.equal(wikiPageFromUrl('https://www.wikitree.com/wiki/Help:Bloggers'), 'Help:Bloggers');
  assert.equal(wikiPageFromUrl('https://www.wikitree.com/wiki/Project:Puritan_Great_Migration?x=1'), 'Project:Puritan_Great_Migration');
  assert.equal(wikiPageFromUrl(''), '');
});

test('wikiRows: the picks come out in day order, Tuesday to Friday, whatever order they were given', () => {
  const out = wikiRows([
    { kind: 'cemeteries', iso: '2026-12-11', item: { name: 'Belfast City Cemetery, Belfast, Antrim' } },
    { kind: 'ons', iso: '2026-12-08', item: { surname: 'Dew' } },
    { kind: 'projects', iso: '2026-12-10', item: { name: 'Portugal', url: 'https://www.wikitree.com/wiki/Project:Portugal', image: { kind: 'none', value: '' } } },
    { kind: 'ops', iso: '2026-12-09', item: { name: 'Porto, Norte', link: 'https://www.wikitree.com/wiki/Space:Porto%2C_Portugal_One_Place_Study' } },
  ]);
  assert.deepEqual(out.rows.map((r) => r.kind), ['ons', 'ops', 'projects', 'cemeteries']);
  assert.deepEqual(out.text.split('\n').filter((l) => /^\|(Tue|Wed|Thu|Fri)$/.test(l)), ['|Tue', '|Wed', '|Thu', '|Fri']);
  assert.equal(out.text.split('\n').filter((l) => l === '|-').length, 4);
  assert.equal(out.warnings.length, 1, 'the project has no image');
  assert.equal(wikiRows([]).text, '');
});

test('G2G post number: it fills {{G2GLink|}} in the last cell, and the other cells are unchanged', () => {
  const plain = wikiRow('ons', { surname: 'Dew' }, '2026-12-08');
  const row = wikiRow('ons', { surname: 'Dew' }, '2026-12-08', '2171234');
  assert.equal(lines(row).at(-1), '|[https://www.youtube.com/post// Link]<br>{{G2GLink|2171234}}');
  assert.deepEqual(lines(row).slice(0, -1), lines(plain).slice(0, -1));
  assert.deepEqual(row.warnings, []);
});

test('G2G post number: none saved yet warns and leaves the cell empty; an unreadable sheet says so; not asked says nothing', () => {
  const none = wikiRow('ops', { name: 'Porto, Norte' }, '2026-12-09', '');
  assert.equal(lines(none).at(-1), '|[https://www.youtube.com/post// Link]<br>{{G2GLink|}}');
  assert.match(none.warnings.join(' '), /no G2G post number is saved on the OPS Showcase tab for Wed 9 Dec 2026/);
  assert.match(wikiRow('ons', { surname: 'Dew' }, '2026-12-08', null).warnings.join(' '), /could not be read/);
  assert.deepEqual(wikiRow('ons', { surname: 'Dew' }, '2026-12-08', undefined).warnings, []);
});

test('G2G post number: wikiRows passes each entry\'s number to its own row', () => {
  const out = wikiRows([{ kind: 'ops', iso: '2026-12-09', item: { name: 'Porto, Norte' }, g2g: '2000002' }, { kind: 'ons', iso: '2026-12-08', item: { surname: 'Dew' }, g2g: '2000001' }]);
  assert.deepEqual(out.rows.map((r) => [r.kind, r.text.split('\n').at(-1).match(/G2GLink\|(\d*)/)[1]]), [['ons', '2000001'], ['ops', '2000002']]);
});

test('the sheet links fill the cells the way the Social Scheduler writes them', () => {
  const links = {
    facebook: 'https://www.facebook.com/1770475545082372/posts/1863996489063610',
    x: 'https://x.com/WikiTreers/status/2135358574624657447',
    mastodon: 'https://genealysis.social/@wikitree/117830069419509475',
    bluesky: 'https://bsky.app/profile/wikitree.bsky.social/post/3n5b423x5tu2w',
    linkedin: 'https://www.linkedin.com/feed/update/urn:li:share:7541124524654891008/',
    instagram: 'https://www.instagram.com/reel/DhQGuCZuQPp/',
    threads: 'https://www.threads.com/@wikitreers/post/DhQGpysG-Ee',
    tiktok: 'https://www.tiktok.com/@wikitreers/video/7722111189462813965',
    reddit: 'https://www.reddit.com/r/wikitree/comments/1yqznww/onenametuesday_showcase_england/',
    youtube: 'https://www.youtube.com/watch?v=ubNxWO0dlpw',
  };
  const row = wikiRow('ons', { surname: 'England' }, '2026-12-22', '2123220', links);
  assert.deepEqual(row.warnings, []);
  assert.deepEqual(row.text.split('\n').slice(3), [
    '|[https://www.facebook.com/1770475545082372/posts/1863996489063610/ Link]',
    '|[https://twitter.com/WikiTreers/status/2135358574624657447/ Link]',
    '|[https://genealysis.social/@wikitree/117830069419509475/ Link]',
    '|[https://bsky.app/profile/wikitree.bsky.social/post/3n5b423x5tu2w/ Link]',
    '|[https://www.linkedin.com/feed/update/urn:li:share:7541124524654891008/ Link]',
    '|[https://www.instagram.com/reel/DhQGuCZuQPp/ Link]',
    '|[https://www.threads.com/@wikitreers/post/DhQGpysG-Ee/ Link]',
    '|[https://www.tiktok.com/@wikitreers/video/7722111189462813965/ Link]',
    '|[https://www.reddit.com/r/wikitree/comments/1yqznww/ Link]',
    '|{{YouTube|ubNxWO0dlpw}}<br>{{G2GLink|2123220}}',
  ]);
  const some = wikiRow('ons', { surname: 'England' }, '2026-12-22', '', { facebook: links.facebook, youtube: 'https://www.youtube.com/post/abc' });
  assert.ok(some.text.includes('|[https://www.youtube.com/post/abc/ Link]<br>{{G2GLink|}}'));
  assert.ok(some.text.includes(WIKI_ROW_CELLS[1]), 'a platform with no link keeps the blank cell');
  assert.ok(some.warnings.some((w) => /no X, Mastodon/.test(w)), some.warnings.join(' '));
});

test('links and the G2G number are left out when the sheet has a different study on that date', () => {
  const links = { facebook: 'https://www.facebook.com/x/posts/1' };
  const row = wikiRow('ons', { surname: 'Ricchiuto' }, '2026-12-22', '2123220', links, 'England');
  assert.ok(!row.text.includes('2123220') && !row.text.includes('/posts/1'));
  assert.ok(row.warnings.some((w) => /has England on/.test(w)), row.warnings.join(' '));
  assert.equal(row.warnings.length, 1);
  for (const [name, sheetName] of [['Van Orden', 'Van_Orden'], ['England', 'england']]) {
    assert.ok(wikiRow('ons', { surname: name }, '2026-12-22', '5', links, sheetName).text.includes('{{G2GLink|5}}'), sheetName);
  }
  assert.ok(wikiRow('projects', { name: 'US Black Heritage', display: 'USBH' }, '2026-12-24', '5', links, 'US Black Heritage').text.includes('{{G2GLink|5}}'));
  assert.ok(wikiRow('ops', { name: 'West Chiltington', link: '' }, '2026-12-23', '5', links, 'West Chiltington, Sussex').text.includes('{{G2GLink|5}}'));
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { md5 } from '../js/md5.js';
import { parse, toHtml, toPlain } from '../js/richtext.js';
import { SHOWCASES, SOCIAL } from '../js/g2gtemplates.js';
import { applyPicks, countPhrase, fillTemplate, g2gPost, imageUrl, pageFromUrl, wikiUrl } from '../js/g2g.js';
import { g2gFields, g2gLink } from '../js/model.js';
import { bundleG2g } from '../tools/bundle.mjs';

test('md5 matches Node for short, long, and accented text', () => {
  for (const text of ['', 'a', 'Steve_s_Tools-50.png', `Ünï cödé ★ ${'x'.repeat(200)}`]) {
    assert.equal(md5(text), createHash('md5').update(text).digest('hex'));
  }
});

test('image addresses match the three real ones Azure gave', () => {
  assert.equal(imageUrl('Steve_s_Tools-50.png'), 'https://www.wikitree.com/photo.php/8/83/Steve_s_Tools-50.png');
  assert.equal(imageUrl('OPS_Images-4.png'), 'https://www.wikitree.com/photo.php/5/52/OPS_Images-4.png');
  assert.equal(imageUrl('Cemeterist_Project-1.png'), 'https://www.wikitree.com/photo.php/c/cc/Cemeterist_Project-1.png');
  assert.equal(imageUrl('PFWC-48.png'), 'https://www.wikitree.com/photo.php/c/c5/PFWC-48.png', 'the picture on the live Tataraimaka post');
  assert.equal(imageUrl('Image:Steve s Tools-50.png'), imageUrl('Steve_s_Tools-50.png'), 'a prefix and spaces are tolerated');
  assert.equal(imageUrl('https://example.com/x.png'), 'https://example.com/x.png');
  assert.equal(imageUrl('88'), '');
  assert.equal(imageUrl(''), '');
});

test('countPhrase says almost, more than, or the exact small number', () => {
  assert.equal(countPhrase(2287), 'almost 2.3k');
  assert.equal(countPhrase('2,340'), 'more than 2.3k');
  assert.equal(countPhrase(1500), '1.5k');
  assert.equal(countPhrase(1480), 'almost 1.5k');
  assert.equal(countPhrase(12460), 'almost 12.5k');
  assert.equal(countPhrase(12400), '12.4k');
  assert.equal(countPhrase(430), 'almost 450');
  assert.equal(countPhrase(57), '57');
  assert.equal(countPhrase(''), '');
  assert.equal(countPhrase('none'), '');
  assert.equal(countPhrase(0), '');
});

test('fillTemplate: an empty optional blank leaves out its own words (and its line if nothing else is on it); required blanks show in brackets and are reported', () => {
  const out = fillTemplate('One {{a}}\nTwo {{b?}}\n{{b?}}\nThree {{c}}', { a: 'x', b: '', c: undefined });
  assert.equal(out.text, 'One x\nTwo\nThree [C]');
  assert.deepEqual(out.missing, ['c']);
  assert.equal(fillTemplate('{{a?}} and {{a}}', { a: 'z' }).text, 'z and z');
});

test('wikiUrl and pageFromUrl handle commas, accents, apostrophes, and brackets', () => {
  assert.equal(wikiUrl('Space:Tataraimaka, Taranaki One Place Study'), 'https://www.wikitree.com/wiki/Space:Tataraimaka,_Taranaki_One_Place_Study');
  assert.equal(wikiUrl('Space:Milton (Township), Ontario One Place Study'), 'https://www.wikitree.com/wiki/Space:Milton_%28Township%29,_Ontario_One_Place_Study');
  assert.equal(pageFromUrl('https://www.wikitree.com/wiki/Space:Perth%2C_Ontario_One_Place_Study'), 'Space:Perth,_Ontario_One_Place_Study');
  assert.equal(pageFromUrl('https://www.wikitree.com/wiki/Space:Milton_%28Township%29,_Ontario'), 'Space:Milton_(Township),_Ontario');
  assert.equal(pageFromUrl('https://example.com/wiki/X'), '');
});

test('ONS post: title, fields, tags, body, and the real project and join links', () => {
  const p = g2gPost('ons', { name: 'MacFarlane', profiles: '2287', started: 'Oct 2018' });
  assert.equal(p.ok, true);
  assert.equal(p.title, 'MacFarlane One Name Study Showcase: #OneNameTuesday');
  assert.equal(p.titleLength, 51);
  assert.equal(p.profileField, 'Space:MacFarlane_Name_Study');
  assert.deepEqual(p.tags, ['one_name_studies', 'social_media', 'wikitree_love', 'cousin_bait', 'macfarlane']);
  assert.equal(p.image.url, 'https://www.wikitree.com/photo.php/8/83/Steve_s_Tools-50.png');
  assert.match(p.body, /^## MacFarlane One Name Study Showcase\n!\[Graphic for the MacFarlane One Name Study showcase\]\(https:\/\/www\.wikitree\.com\/photo\.php\/8\/83\/Steve_s_Tools-50\.png\)/);
  assert.match(p.body, /is this week's \[One Name Study\]\(https:\/\/www\.wikitree\.com\/wiki\/Project:One_Name_Study\) showcase on WikiTree\./);
  assert.match(p.body, /This study was started on WikiTree in Oct 2018\./);
  assert.match(p.body, /There are currently almost 2\.3k \[MacFarlane profiles\]\(https:\/\/www\.wikitree\.com\/genealogy\/MACFARLANE\) on WikiTree!/);
  assert.match(p.body, /\[project join post\]\(https:\/\/www\.wikitree\.com\/g2g\/1518087\)/);
  assert.match(p.body, /\[#OneNameTuesday\]\(https:\/\/twitter\.com\/hashtag\/OneNameTuesday\)/);
});

test('ONS post without optional facts leaves them out and says so', () => {
  const p = g2gPost('ons', { name: 'Van Orden' });
  assert.doesNotMatch(p.body, /started on WikiTree|There are currently|\{\{|\[PROFILES/);
  assert.match(p.body, /Browse the \[Van Orden profiles\]\(https:\/\/www\.wikitree\.com\/genealogy\/VAN_ORDEN\)/);
  assert.equal(p.profileField, 'Space:Van_Orden_Name_Study');
  assert.ok(p.tags.includes('van_orden'));
  assert.ok(p.notes.some((n) => /No profile count/.test(n)));
});

test('OPS post: the Space page, tags, default image, long titles fall back to the short form', () => {
  const p = g2gPost('ops', { name: 'Tataraimaka, Taranaki', tags: 'New Zealand, North Island' });
  assert.equal(p.profileField, 'Space:Tataraimaka,_Taranaki_One_Place_Study');
  assert.equal(p.image.url, 'https://www.wikitree.com/photo.php/5/52/OPS_Images-4.png');
  assert.ok(p.tags.includes('new_zealand') && p.tags.includes('north_island') && p.tags.includes('one_place_studies'));
  assert.deepEqual(g2gPost('ops', { name: 'X', tags: 'new_zealand england' }).tags.slice(-2), ['new_zealand', 'england']);
  assert.equal(p.title, 'Tataraimaka, Taranaki One Place Study Showcase');
  assert.ok(p.notes.some((n) => /shortened to leave off the #OnePlaceWednesday/.test(n)));
  assert.match(p.body, /\[project join post\]\(https:\/\/www\.wikitree\.com\/g2g\/1686589\)/);
  assert.doesNotMatch(p.body, /\[Reddit\]/, 'only the One Name Studies post lists Reddit');
  const short = g2gPost('ops', { name: 'Perth, Ontario' });
  assert.equal(short.title, 'Perth, Ontario One Place Study Showcase: #OnePlaceWednesday');
  assert.ok(short.titleLength <= 60);
});

test('OPS post uses the leader\'s own picture, link, and description', () => {
  const p = g2gPost('ops', { name: 'Milton (Township), Ontario', link: 'https://www.wikitree.com/wiki/Space:Milton_(Township),_Ontario_One_Place_Study', image: 'PFWC-48.png', imageAlt: 'A weatherboard hall', about: 'A farming district.' });
  assert.match(p.body, /!\[A weatherboard hall\]\(https:\/\/www\.wikitree\.com\/photo\.php\/c\/c5\/PFWC-48\.png\)/);
  assert.match(p.body, /Space:Milton_%28Township%29,_Ontario_One_Place_Study\)/, 'brackets in an address cannot end a link early');
  assert.equal(p.profileField, 'Space:Milton_(Township),_Ontario_One_Place_Study');
  assert.match(p.body, /^A farming district\.$/m);
  assert.equal(parse(p.body).filter((b) => b.type === 'img').length, 1);
});

test('Project post: display name, project page, join post, and no invented description', () => {
  const p = g2gPost('projects', { name: 'Puritan_Great_Migration', display: 'Puritan Great Migration', image: 'PGM-1.png', join: 'https://www.wikitree.com/g2g/123456' });
  assert.equal(p.title, 'Puritan Great Migration Project Showcase: Join Us on WikiTree'.length > 60 ? 'Puritan Great Migration Project Showcase' : 'Puritan Great Migration Project Showcase: Join Us on WikiTree');
  assert.equal(p.profileField, '', 'G2G does not accept a project page in the ID/URL box');
  assert.ok(p.notes.some((n) => n.includes('Leave the WikiTree ID/URL box empty')));
  assert.match(p.body, /\[Puritan Great Migration Project\]\(https:\/\/www\.wikitree\.com\/wiki\/Project:Puritan_Great_Migration\)/);
  assert.match(p.body, /Say hello in the project's \[G2G welcome post\]\(https:\/\/www\.wikitree\.com\/g2g\/123456\)\./);
  assert.doesNotMatch(p.body, /\{\{/);
  const bare = g2gPost('projects', { name: 'Mayflower' });
  assert.doesNotMatch(bare.body, /Say hello/);
  assert.doesNotMatch(bare.body, /^!\[/m, 'no picture line when there is no image file name');
  assert.ok(bare.notes.some((n) => /No picture/.test(n)));
  assert.ok(bare.notes.some((n) => /No G2G join/.test(n)));
});

test('Cemetery post: focused on the category, uses the Cemeterist image, project, and welcome post', () => {
  const p = g2gPost('cemeteries', { name: 'Nightingale_Cemetery,_Godalming,_Surrey', profiles: '1480', tags: 'england' });
  assert.equal(p.title, 'Cemetery Showcase: Nightingale Cemetery, Godalming, Surrey');
  assert.equal(p.profileField, '', 'G2G does not accept a category in the ID/URL box, and no Space page was given');
  assert.ok(p.notes.some((n) => n.includes('Leave the WikiTree ID/URL box empty')));
  assert.equal(p.image.url, 'https://www.wikitree.com/photo.php/c/cc/Cemeterist_Project-1.png');
  assert.match(p.body, /features the \[Nightingale Cemetery, Godalming, Surrey\]\(https:\/\/www\.wikitree\.com\/wiki\/Category:Nightingale_Cemetery,_Godalming,_Surrey\) category/);
  assert.match(p.body, /\[Cemeterist Project\]\(https:\/\/www\.wikitree\.com\/wiki\/Project:Cemeterist\)/);
  assert.match(p.body, /There are currently almost 1\.5k profiles in this cemetery category\./);
  assert.match(p.body, /\[project welcome post\]\(https:\/\/www\.wikitree\.com\/g2g\/1966915\)/);
  assert.doesNotMatch(p.body, /Space:/, 'a showcase, not a spotlight: no free-space page');
  assert.ok(p.tags.includes('cemeteries') && p.tags.includes('england'));
  assert.ok(g2gPost('cemeteries', { name: 'A Cemetery' }).notes.some((n) => /location tag/.test(n)));
});

test('post links: given ones are used, missing ones fall back to the account page and are reported', () => {
  const some = g2gPost('ops', { name: 'Perth, Ontario', social: { x: 'https://x.com/WikiTreers/status/1', mastodon: 'not a link' } });
  assert.match(some.body, /\[X\/Twitter\]\(https:\/\/x\.com\/WikiTreers\/status\/1\)/);
  assert.match(some.body, /\[Mastodon\]\(https:\/\/genealysis\.social\/@wikitree\)/);
  assert.ok(some.notes.some((n) => /Mastodon link is not a web address/.test(n)));
  assert.ok(some.notes.some((n) => /No link to this week's post on Mastodon/.test(n) && !/X\/Twitter/.test(n)));
  const all = Object.fromEntries(SOCIAL.map((s) => [s.key, `https://example.com/${s.key}`]));
  const full = g2gPost('ons', { name: 'Dew', social: all });
  assert.ok(!full.notes.some((n) => /No link/.test(n)));
  assert.match(full.body, /and \[YouTube\]\(https:\/\/example\.com\/youtube\)\./, 'serial comma before the last link');
});

test('the posts follow the house rules: no em dashes, no holidays, no Zoom links, www links, no leftover blanks', () => {
  const samples = [
    g2gPost('ons', { name: 'MacFarlane', profiles: '2287', started: 'Oct 2018' }),
    g2gPost('ops', { name: 'Tataraimaka, Taranaki' }),
    g2gPost('projects', { name: 'Mayflower', image: 'ABGE-137.jpg' }),
    g2gPost('cemeteries', { name: 'Belfast City Cemetery, Belfast, Antrim', profiles: '3100' }),
  ];
  for (const p of samples) {
    const text = `${p.title}\n${p.body}`;
    assert.doesNotMatch(text, /—|–/, 'no dashes');
    assert.doesNotMatch(text, /zoom\.us|christmas|easter|thanksgiving|halloween/i);
    assert.doesNotMatch(text, /\{\{|\}\}|\[[A-Z_]{3,}\]/, 'no blanks left over');
    for (const m of text.matchAll(/https?:\/\/(?:[a-z]+\.)?wikitree\.com/g)) assert.equal(m[0].includes('www.'), true, m[0]);
    // G2G readers are members already, so no post explains what WikiTree is (Azure, 5 December 2026).
    assert.doesNotMatch(p.body, /free family tree/);
    assert.ok(p.titleLength <= 62, p.title);
  }
});

test('every template has the blanks its builder fills (no template is left with a required blank)', () => {
  for (const kind of Object.keys(SHOWCASES)) {
    const p = g2gPost(kind, { name: 'Test Name', image: 'Test-1.png' });
    assert.equal(p.ok, true, `${kind}: ${p.notes[0]}`);
  }
  assert.equal(g2gPost('ons', {}).ok, false);
  assert.match(g2gPost('ons', {}).notes[0], /Type the name first/);
  assert.equal(g2gPost('weddings', { name: 'x' }).ok, false);
});

test('richtext: headings, a picture, links, and bullets become G2G-ready HTML and a plain-text fallback', () => {
  const source = '## A heading\n![A picture](https://www.wikitree.com/photo.php/8/83/x.png)\nSee [the page](https://www.wikitree.com/wiki/Help:X) & more <b>.\n* one\n* two\n\nBare https://www.wikitree.com/g2g/1.';
  const html = toHtml(source);
  assert.match(html, /<h2 style="text-align:center">A heading<\/h2>/);
  assert.match(html, /<p style="text-align:center"><img src="https:\/\/www\.wikitree\.com\/photo\.php\/8\/83\/x\.png" alt="A picture"><\/p>/);
  assert.match(html, /<a href="https:\/\/www\.wikitree\.com\/wiki\/Help:X">the page<\/a> &amp; more &lt;b&gt;\./);
  assert.match(html, /<ul><li>one<\/li><li>two<\/li><\/ul>/);
  assert.match(html, /<a href="https:\/\/www\.wikitree\.com\/g2g\/1">https:\/\/www\.wikitree\.com\/g2g\/1<\/a>\./);
  const plain = toPlain(source);
  assert.match(plain, /\[Picture: A picture\] https:\/\/www\.wikitree\.com\/photo\.php\/8\/83\/x\.png/);
  assert.match(plain, /the page \(https:\/\/www\.wikitree\.com\/wiki\/Help:X\)/);
  assert.doesNotMatch(html, /<script|onerror/i);
  assert.match(toHtml('![a" onerror="x](https://x.test/a.png)'), /alt="a&quot; onerror=&quot;x"/, 'quotes in a description cannot break out of the attribute');
});

test('g2gLink carries a pick to the G2G page', () => {
  assert.equal(g2gLink('ons', { surname: 'Van Orden', profiles: 812 }), 'g2g.html?kind=ons&name=Van+Orden&profiles=812');
  assert.equal(g2gLink('ops', { name: 'Perth, Ontario', link: 'https://www.wikitree.com/wiki/Space:Perth,_Ontario_One_Place_Study' }), 'g2g.html?kind=ops&name=Perth%2C+Ontario&link=https%3A%2F%2Fwww.wikitree.com%2Fwiki%2FSpace%3APerth%2C_Ontario_One_Place_Study');
  const project = g2gLink('projects', { name: 'Puritan_Great_Migration', display: 'Puritan Great Migration', url: 'https://www.wikitree.com/wiki/Project:Puritan_Great_Migration', image: { kind: 'file', value: 'PGM-1.png' } });
  assert.match(project, /name=Puritan_Great_Migration&display=Puritan\+Great\+Migration&link=.*&image=PGM-1\.png$/);
  assert.doesNotMatch(g2gLink('projects', { name: 'Mayflower', display: 'Mayflower', image: { kind: 'none', value: '' } }), /display|image/);
  assert.match(g2gLink('cemeteries', { name: 'Belfast City Cemetery, Belfast, Antrim', profiles: 3100 }), /^g2g\.html\?kind=cemeteries&name=Belfast\+City\+Cemetery%2C\+Belfast%2C\+Antrim&profiles=3100$/);
  assert.equal(g2gLink('ons', {}), '');
  assert.equal(g2gLink('weddings', { name: 'x' }), '');
});

test('js/g2g.bundle.js is up to date, and g2g.html loads it as an ordinary script', () => {
  assert.equal(readFileSync(new URL('../js/g2g.bundle.js', import.meta.url), 'utf8'), bundleG2g());
  const html = readFileSync(new URL('../g2g.html', import.meta.url), 'utf8');
  assert.match(html, /<script src="js\/g2g\.bundle\.js" defer><\/script>/);
  assert.doesNotMatch(html, /type="module"/);
  assert.doesNotMatch(html, /token|secret|password/i);
});

test('g2gFields gives the facts a pick carries, and nothing for an unnamed pick', () => {
  assert.deepEqual(g2gFields('ons', { surname: 'Dew', profiles: 12 }), { name: 'Dew', profiles: '12' });
  assert.deepEqual(g2gFields('projects', { name: 'Mayflower', display: 'Mayflower', url: 'https://www.wikitree.com/wiki/Project:Mayflower', image: { kind: 'none', value: '' } }), { name: 'Mayflower', link: 'https://www.wikitree.com/wiki/Project:Mayflower' });
  assert.deepEqual(g2gFields('ons', {}), {});
  assert.deepEqual(g2gFields('weddings', { name: 'x' }), {});
});

test('applyPicks: the week\'s picks fill the forms once, then the leader\'s edits are kept', () => {
  const dates = { ons: '2026-12-08', ops: '2026-12-09', projects: '2026-12-10', cemeteries: '2026-12-11' };
  const chosen = {
    ons: { '2026-12-08': { id: 'MacFarlane', title: 'MacFarlane', g2g: { name: 'MacFarlane', profiles: '2287' } } },
    ops: { '2026-12-02': { id: 'Old Place', title: 'Old Place' } },
    projects: { '2026-12-10': { id: 'Puritan_Great_Migration', title: 'Puritan Great Migration' } },
    cemeteries: { '2026-12-11': { id: 'custom:Belfast City Cemetery, Belfast, Antrim', title: 'Belfast City Cemetery, Belfast, Antrim', custom: true, g2g: { name: 'Belfast City Cemetery, Belfast, Antrim', profiles: '3100' } } },
  };
  const first = applyPicks({}, chosen, dates);
  assert.equal(first.values.ons.name, 'MacFarlane');
  assert.equal(first.values.ons.profiles, '2287');
  assert.equal(first.values.ons.pickKey, '2026-12-08|MacFarlane');
  assert.deepEqual(first.values.ops, { social: {} }, 'a pick for another week is not used');
  assert.equal(first.values.projects.name, 'Puritan_Great_Migration', 'an older pick with no saved facts still fills the name');
  assert.equal(first.values.projects.display, 'Puritan Great Migration');
  assert.equal(first.values.cemeteries.name, 'Belfast City Cemetery, Belfast, Antrim');
  assert.deepEqual(Object.keys(first.picks), ['ons', 'projects', 'cemeteries']);
  // The leader edits the ONS form, and the next visit keeps the edit.
  const edited = { ...first.values, ons: { ...first.values.ons, started: 'Oct 2018', profiles: '2300' } };
  const again = applyPicks(edited, chosen, dates);
  assert.equal(again.values.ons.started, 'Oct 2018');
  assert.equal(again.values.ons.profiles, '2300');
  // A different pick for the same day replaces the form.
  chosen.ons['2026-12-08'] = { id: 'Dew', title: 'Dew', g2g: { name: 'Dew' } };
  assert.deepEqual(applyPicks(edited, chosen, dates).values.ons, { social: {}, name: 'Dew', pickKey: '2026-12-08|Dew' });
  assert.deepEqual(applyPicks({}, {}, dates).picks, {});
});

test('tags have no special characters: accents become plain letters, spaces and hyphens become underscores', () => {
  const p = g2gPost('cemeteries', { name: 'A Cemetery', tags: "Côte d'Ivoire, Guinea-Bissau, new_zealand", surnames: "Müller, O'Brien" });
  assert.deepEqual(p.tags.slice(3), ['cote_divoire', 'guinea_bissau', 'new_zealand', 'muller', 'obrien']);
  assert.ok(p.tags.every((t) => /^[a-z0-9_]+$/.test(t)));
  assert.equal(g2gPost('ons', { name: 'Peña-Smith' }).tags.at(-1), 'pena_smith');
});

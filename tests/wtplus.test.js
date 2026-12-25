import test from 'node:test';
import assert from 'node:assert/strict';
import { countryOf, lookupFacts, plusQuery, summarizeProfiles } from '../js/wtplus.js';
import { parseCsv } from '../js/csv.js';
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
  assert.deepEqual(r, { ok: true, found: 5, earliest: 1612, countries: ['Scotland', 'Canada', 'United States'], places: ['Scotland', 'Ontario'], surnames: [], partial: false });
  assert.equal(urls.length, 2);
  assert.match(urls[1], /MaxProfiles=30000&PageSize=30000/, 'WikiTree+ sends only 5,000 rows unless both sizes are given');
  assert.ok(urls[0].includes('/ShowcasePicker.json') && urls[0].includes(encodeURIComponent('LastNameAtBirth="MacFarlane"')));
  assert.ok(urls[1].includes('.csv'));
});

test('lookupFacts: none found, too many, and failures are plain results, never exceptions', async () => {
  assert.deepEqual(await lookupFacts('ops', 'Nowhere', async () => json(0)), { ok: true, found: 0, earliest: null, countries: [], places: [], surnames: [], partial: false });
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
  assert.match(g2gPost('ons', { name: 'MacFarlane' }).body, /is this week's \[One Name Study\]\(.*\) showcase on WikiTree\./);
  assert.match(g2gPost('ops', { name: 'Perth, Ontario' }).body, /showcase on WikiTree\./);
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
  assert.deepEqual(urls, ['https://www.wikitree.com/genealogy/DEW?appId=ShowcasePicker']);
  assert.equal((await lookupCoordinators('Mac Farlane', async (u) => { urls.push(u); return { ok: true, text: async () => '' }; })).coordinators.length, 0);
  assert.ok(urls[1].endsWith('/MAC_FARLANE?appId=ShowcasePicker'));
  for (const f of [async () => { throw new Error('x'); }, async () => ({ ok: false, status: 404 }), async () => ({ ok: true, status: 202, text: async () => '' })]) assert.equal((await lookupCoordinators('Dew', f)).ok, false);
  assert.equal((await lookupCoordinators('', async () => assert.fail('no request'))).ok, false);
});

import { categoryKey, lookupCategory } from '../js/wtplus.js';

test('categoryKey compares names however they are spelled', () => {
  assert.equal(categoryKey('Fairmont Cemetery, Raton, New Mexico'), categoryKey('Category:Fairmont_Cemetery,_Raton,_New_Mexico'));
});

const catFetch = (rows, links) => async (url) => ({ ok: true, json: async () => ({ response: { categories: url.includes('Details=Cemetery-L') ? links : rows } }) });

test('lookupCategory: the exact category gives its profile count and Space page', async () => {
  const rows = [{ Name: 'Other_Cemetery,_Raton,_New_Mexico', 'Profiles Num': 9 }, { Name: 'Fairmont_Cemetery,_Raton,_New_Mexico', 'Profiles Num': 3094, 'SubCategories Num': 0 }];
  const links = [{ Name: 'Fairmont_Cemetery,_Raton,_New_Mexico', spacepage: 'Fairmont_Cemetery_Raton_NM_USA' }];
  const r = await lookupCategory('Fairmont Cemetery, Raton, New Mexico', catFetch(rows, links));
  assert.deepEqual(r, { ok: true, found: true, profiles: 3094, subcategories: 0, spacePage: 'Space:Fairmont_Cemetery_Raton_NM_USA' });
  const none = await lookupCategory('Fairmont Cemetery, Raton, New Mexico', catFetch(rows, [{ Name: 'Fairmont_Cemetery,_Raton,_New_Mexico', spacepage: '' }]));
  assert.equal(none.spacePage, '');
});

test('lookupCategory: a name nobody has, and failures, are plain results', async () => {
  assert.equal((await lookupCategory('Nowhere Cemetery', catFetch([], []))).found, false);
  assert.equal((await lookupCategory('X', async () => { throw new Error('offline'); })).ok, false);
  assert.equal((await lookupCategory('X', async () => ({ ok: true, json: async () => ({}) }))).ok, false);
  assert.equal((await lookupCategory('', async () => assert.fail('no request'))).ok, false);
});

test('Cemetery post: the Space page is linked when given, in any of the three spellings, and a non-Space page is refused', () => {
  const base = { name: 'Fairmont Cemetery, Raton, New Mexico' };
  assert.ok(!g2gPost('cemeteries', base).body.includes('Space page'));
  assert.equal(g2gPost('cemeteries', base).profileField, '');
  for (const sp of ['Space:Fairmont_Cemetery_Raton_NM_USA', 'Fairmont Cemetery Raton NM USA', 'https://www.wikitree.com/wiki/Space:Fairmont%20Cemetery%20Raton%20NM%20USA']) {
    assert.match(g2gPost('cemeteries', { ...base, spacePage: sp }).body, /The cemetery also has its own \[Space page\]\(https:\/\/www\.wikitree\.com\/wiki\/Space:Fairmont_Cemetery_Raton_NM_USA\)\./, sp);
  }
  assert.equal(g2gPost('cemeteries', { ...base, spacePage: 'Fairmont Cemetery Raton NM USA' }).profileField, 'Space:Fairmont_Cemetery_Raton_NM_USA', 'the Space page goes in the ID/URL box');
  const bad = g2gPost('cemeteries', { ...base, spacePage: 'Category:Something' });
  assert.equal(bad.profileField, '');
  assert.ok(!bad.body.includes('Space page'));
  assert.ok(bad.notes.some((n) => n.includes('is not a Space page')));
});

import { currentSurname, lookupCategorySurnames, topSurnames } from '../js/wtplus.js';
import { joinList, surnamesLine } from '../js/g2g.js';

test('currentSurname takes the name on the stone, not the birth name, and skips placeholders', () => {
  assert.equal(currentSurname('Mary Ann Jones (Smith)', 'Smith-1'), 'Jones');
  assert.equal(currentSurname('John Henry Moore Jr.'), 'Moore');
  assert.equal(currentSurname('William Davis, Sr'), 'Davis');
  assert.equal(currentSurname('George Brown III'), 'Brown');
  assert.equal(currentSurname('Maria Trujillo'), 'Trujillo');
  assert.equal(currentSurname('Baby Unknown'), '');
  assert.equal(currentSurname('Anna Anonymous'), '');
  assert.equal(currentSurname('Madonna'), '', 'one word is no surname');
  assert.equal(currentSurname(''), '');
});

const NAMES_CSV = (names) => ['"WikiTree ID";"FullName";"Birth Date Txt"', ...names.map((n, i) => `"${(/\(([^)]*)\)/.exec(n) || [0, n.split(' ').pop()])[1]}-${i}";"${n}";""`)].join('\n');

test('topSurnames: most profiles first, ties alphabetical, capped at five, placeholders left out', () => {
  const names = ['A Smith', 'B Smith', 'C Smith', 'D Martinez (Smith)', 'E Martinez', 'F Moore', 'G Moore', 'H Davis', 'I Adams', 'J Unknown', 'K Unknown', 'L Unknown', 'M Unknown', 'N Zane'];
  const r = topSurnames(NAMES_CSV(names));
  assert.equal(r.ok, true);
  assert.deepEqual(r.surnames, [
    { surname: 'Smith', count: 3 }, { surname: 'Martinez', count: 2 }, { surname: 'Moore', count: 2 }, { surname: 'Adams', count: 1 }, { surname: 'Davis', count: 1 },
  ]);
  assert.equal(topSurnames('"Something";"Else"\n"a";"b"').ok, false, 'a table without FullName is a plain failure');
});

test('lookupCategorySurnames: count first, then the table, one at a time; only surnames and counts come back', async () => {
  const urls = [];
  let open = 0;
  const fetchFn = async (url) => {
    assert.equal(open, 0, 'never two requests at once');
    open++;
    urls.push(url);
    await new Promise((r) => setTimeout(r, 1));
    open--;
    return url.includes('.json?')
      ? { ok: true, json: async () => ({ response: { found: 4 } }) }
      : { ok: true, text: async () => NAMES_CSV(['A Smith', 'B Smith', 'C Jones', 'D Unknown']) };
  };
  const r = await lookupCategorySurnames('Category: Fairmont Cemetery, Raton, New Mexico', fetchFn);
  assert.deepEqual(r, { ok: true, surnames: [{ surname: 'Smith', count: 2 }, { surname: 'Jones', count: 1 }], found: 4, partial: false });
  assert.equal(urls.length, 2);
  assert.ok(urls.every((u) => u.includes('/ShowcasePicker.')), 'the stable AppID');
  assert.ok(decodeURIComponent(urls[0]).includes('CategoryFull="Fairmont_Cemetery,_Raton,_New_Mexico"'));
});

test('lookupCategorySurnames: none, too many, and failures leave the list empty and never throw', async () => {
  const found = (n) => async () => ({ ok: true, json: async () => ({ response: { found: n } }) });
  assert.deepEqual(await lookupCategorySurnames('A Cemetery', found(0)), { ok: true, surnames: [], found: 0, partial: false });
  const big = await lookupCategorySurnames('A Cemetery', found(90000));
  assert.equal(big.partial, true);
  assert.deepEqual(big.surnames, []);
  assert.equal((await lookupCategorySurnames('A Cemetery', async () => { throw new Error('offline'); })).ok, false);
  assert.equal((await lookupCategorySurnames('A Cemetery', async () => ({ ok: false }))).ok, false);
  assert.equal((await lookupCategorySurnames('A Cemetery', async () => ({ ok: true, json: async () => ({}) }))).ok, false);
  assert.equal((await lookupCategorySurnames('  ', found(1))).ok, false);
});

test('surnamesLine: one surname reads "the X family", several use the serial comma, empty gives nothing', () => {
  assert.equal(surnamesLine('Smith'), 'Families buried here include the Smith family.');
  assert.equal(surnamesLine('Smith, Martinez'), 'Families buried here include Smith and Martinez.');
  assert.equal(surnamesLine('Smith, Martinez, Moore, Davis, Trujillo'), 'Families buried here include Smith, Martinez, Moore, Davis, and Trujillo.');
  assert.equal(surnamesLine(' Smith ,, smith, Jones '), 'Families buried here include Smith and Jones.', 'blanks and repeats are dropped');
  assert.equal(surnamesLine(''), '');
  assert.equal(joinList(['a', 'b', 'c']), 'a, b, and c');
});

test('Cemetery post: the surname line follows the profiles sentence, the first two surnames become tags, and no line when empty', () => {
  const base = { name: 'Fairmont Cemetery, Raton, New Mexico', profiles: '3093' };
  const p = g2gPost('cemeteries', { ...base, surnames: 'Smith, Martinez, Moore, Davis, Trujillo' });
  assert.match(p.body, /profiles in this cemetery category\. Families buried here include Smith, Martinez, Moore, Davis, and Trujillo\. Are you related/);
  assert.ok(p.tags.includes('smith') && p.tags.includes('martinez'));
  assert.ok(!p.tags.includes('moore'), 'only the first two surnames are tags');
  const none = g2gPost('cemeteries', base);
  assert.doesNotMatch(none.body, /Families buried here/);
  assert.doesNotMatch(none.body, / {2}/, 'no double spaces when the line is left out');
  assert.match(none.body, /cemetery category\. Are you related/);
  assert.ok(!none.tags.includes('smith'));
  for (const kind of ['ons', 'ops', 'projects']) assert.doesNotMatch(g2gPost(kind, { name: 'Smith', surnames: 'Smith' }).body, /Families buried here/, kind);
});

test('no G2G post carries the ambassadors tag', () => {
  for (const kind of ['ons', 'ops', 'projects', 'cemeteries']) assert.ok(!g2gPost(kind, { name: 'Smith' }).tags.includes('ambassadors'), kind);
});

import { locationTag, lookupCemeteryPlaces } from '../js/wtplus.js';

test('locationTag: the most specific place with a geographical project, else the country', () => {
  const t = (places) => locationTag(places);
  assert.deepEqual(t(['Raton, New Mexico', 'Colfax County, New Mexico', 'New Mexico', 'United States']), { tag: 'united_states', project: 'United States' }, 'a state with no project gets the United States');
  assert.deepEqual(t(['Bellville, Texas', 'Austin County, Texas', 'Texas', 'United States']), { tag: 'texas', project: 'Texas' });
  assert.deepEqual(t(['Savannah, Georgia', 'Chatham County, Georgia', 'Georgia', 'United States']), { tag: 'georgia', project: 'Georgia' });
  assert.deepEqual(t(['Montréal, Québec', 'Québec', 'Canada', 'North America']), { tag: 'quebecois', project: 'Québécois' }, 'accents do not matter');
  assert.deepEqual(t(['Toronto, Ontario', 'Ontario', 'Canada']), { tag: 'canada', project: 'Canada' });
  assert.deepEqual(t(['Godalming, Surrey', 'Surrey', 'England', 'Europe']), { tag: 'england', project: 'England' });
  assert.deepEqual(t(['Cardiff', 'Wales', 'Europe']), { tag: 'wales_project', project: 'Wales' }, "the project's own tag, not the place name");
  assert.deepEqual(t(['Oslo, Norway', 'Norway', 'Europe']), { tag: 'nordic', project: 'Nordic' });
  assert.deepEqual(t(['City of Buenos Aires, Argentina', 'Argentina', 'South America']), { tag: 'latin_america', project: 'Latin America' });
  assert.deepEqual(t(['Ixelles, Brussels', 'Brussels', 'Belgium', 'Europe']), { tag: 'belgium', project: '' }, 'no project: the country');
  assert.deepEqual(t(['Tbilisi', 'Georgia', 'Asia']), { tag: 'georgia', project: '' }, 'the country Georgia is not the US state project');
  assert.deepEqual(t(['Sri Lanka']), { tag: 'sri_lanka', project: '' });
  assert.equal(t([]), null);
});

test('lookupCemeteryPlaces: reads the exact category, drops the ", Cemeteries" endings, and never throws', async () => {
  const urls = [];
  const answer = { response: { categories: [
    { category: 'Fairmont Cemetery, Raton, New Mexico, USA' },
    { category: 'Fairmont Cemetery, Raton, New Mexico', location: 'Raton, New Mexico', locationParent: 'Colfax County, New Mexico', parent: 'Colfax County, New Mexico, Cemeteries', gParent: 'New Mexico, Cemeteries', ggParent: 'United States, Cemeteries' },
  ] } };
  const r = await lookupCemeteryPlaces('Category:Fairmont_Cemetery,_Raton,_New_Mexico', async (url) => { urls.push(url); return { ok: true, json: async () => answer }; });
  assert.deepEqual(r, { ok: true, places: ['Raton, New Mexico', 'Colfax County, New Mexico', 'Colfax County, New Mexico', 'New Mexico', 'United States'] });
  assert.equal(urls.length, 1);
  assert.match(urls[0], /WTCatCIBSearch\/ShowcasePicker\.json\?Query=Fairmont%20Cemetery%2C%20Raton%2C%20New%20Mexico&cib=cemetery$/);
  assert.deepEqual(await lookupCemeteryPlaces('Nowhere', async () => ({ ok: true, json: async () => ({ response: { categories: [] } }) })), { ok: true, places: [] });
  assert.equal((await lookupCemeteryPlaces('X', async () => { throw new Error('offline'); })).ok, false);
  assert.equal((await lookupCemeteryPlaces('X', async () => ({ ok: false }))).ok, false);
  assert.equal((await lookupCemeteryPlaces(' ', async () => ({ ok: true }))).ok, false);
});

test('Cemetery post tags: cemeteries, social_media, wikitree_love, the location, then two surnames', () => {
  const p = g2gPost('cemeteries', { name: 'Fairmont Cemetery, Raton, New Mexico', tags: 'united_states', surnames: 'Smith, Martinez, Moore' });
  assert.deepEqual(p.tags, ['cemeteries', 'social_media', 'wikitree_love', 'united_states', 'smith', 'martinez']);
  assert.ok(!p.notes.some((n) => /location tag/.test(n)));
});

test('a country tag with no project has no special characters', () => {
  assert.deepEqual(locationTag(['Abidjan', "Côte d'Ivoire", 'Africa']), { tag: 'cote_divoire', project: '' });
  assert.deepEqual(locationTag(['Bissau', 'Guinea-Bissau', 'Africa']), { tag: 'guinea_bissau', project: '' });
});

// ------------------------------------------------------------------------------------------ study start and study places
import { createdLabel, redirectTarget, lookupStudyPlaces, lookupStudyStart, olderStudyPages, studyPlaces, variantPages } from '../js/wtplus.js';

test('createdLabel turns the API stamp into a month and year', () => {
  assert.deepEqual(createdLabel('20190805200701'), { iso: '2019-08-05', label: 'Aug 2019' });
  assert.equal(createdLabel('20201231000000').label, 'Dec 2020');
  assert.equal(createdLabel(''), null);
  assert.equal(createdLabel('20191305000000'), null);
});

test('olderStudyPages and variantPages name the other pages a study may have had', () => {
  const bio = '[[Space:Peasley_Name_Study|x]] [[Space:Paisley_Name_Study|Paisley]] [[Space:Peasley_One_Name_Study|older]] [[Space:Peasley_DNA_Project]] [[Space:Clan_Paisley]]';
  assert.deepEqual(olderStudyPages(bio, 'Peasley', 'Space:Peasley_Name_Study'), ['Space:Peasley_One_Name_Study']);
  assert.deepEqual(variantPages('ops', '122-124 Columbia Heights, Brooklyn, New York').others.slice(-2), ['Space:122-124_Columbia_Heights,_Brooklyn_One_Place_Study', 'Space:122-124_Columbia_Heights_One_Place_Study']);
  assert.equal(redirectTarget('#REDIRECT [[Space:New_name]]'), 'Space:New_name');
  assert.equal(redirectTarget('A page about #REDIRECT'), '');
  assert.deepEqual(variantPages('ons', 'Van Orden'), { own: 'Space:Van_Orden_Name_Study', others: ['Space:Van_Orden_One_Name_Study', 'Space:Van_Orden_One-Name_Study', 'Space:Van_Orden_Surname_Study'] });
  assert.equal(variantPages('ops', 'Chatham Islands').own, 'Space:Chatham_Islands_One_Place_Study');
});

const apiFake = (pages) => async (url) => {
  assert.equal(new URL(url).searchParams.get('fields'), '*', 'the page text only comes with fields=*');
  const key = decodeURIComponent(new URL(url).searchParams.get('key'));
  const p = pages[key];
  return { ok: true, json: async () => [p ? { page_name: key, profile: p, status: 0 } : { page_name: key, status: 'Invalid Space:Profile name' }] };
};

test('lookupStudyStart: the creation month of the Space page; the earliest of an older page wins', async () => {
  const only = await lookupStudyStart('ons', 'Peasley', '', apiFake({ 'Space:Peasley_Name_Study': { Created: '20190805200701', Categories: ['Peasley_Name_Study', 'One_Name_Studies'], bio: '' } }));
  assert.equal(only.started, 'Aug 2019');
  assert.equal(only.from, 'Space:Peasley_Name_Study');
  assert.equal(only.category, 'Peasley Name Study');
  const merged = await lookupStudyStart('ons', 'Peasley', '', apiFake({
    'Space:Peasley_Name_Study': { Created: '20190805200701', Categories: [], bio: 'See [[Space:Peasley_One_Name_Study]].' },
    'Space:Peasley_One_Name_Study': { Created: '20160217213433', Categories: [], bio: '#REDIRECT [[Space:Peasley_Name_Study]]' },
  }));
  assert.equal(merged.started, 'Feb 2016');
  assert.equal(merged.from, 'Space:Peasley_One_Name_Study');
  assert.deepEqual(merged.checked.map((c) => c.page), ['Space:Peasley_Name_Study', 'Space:Peasley_One_Name_Study']);
  // A similarly named page that is its own study (it does not redirect here) is never counted.
  const separate = await lookupStudyStart('ons', 'Peasley', '', apiFake({
    'Space:Peasley_Name_Study': { Created: '20190805200701', Categories: [], bio: '[[Space:Peasley_One_Name_Study]]' },
    'Space:Peasley_One_Name_Study': { Created: '20100101000000', Categories: [], bio: 'A different page.' },
  }));
  assert.equal(separate.started, 'Aug 2019');
});

test('lookupStudyStart: a renamed place study (Columbia Heights) takes the date of the page that redirects to it', async () => {
  const pages = {
    'Space:122-124_Columbia_Heights,_Brooklyn,_New_York_One_Place_Study': { Created: '20220706180745', Categories: ['122-124_Columbia_Heights,_Brooklyn,_New_York_One_Place_Study', 'One_Place_Studies'], bio: '' },
    'Space:122-124_Columbia_Heights_One_Place_Study': { Created: '20211206180525', Categories: [], bio: '#REDIRECT [[Space:122-124_Columbia_Heights,_Brooklyn,_New_York_One_Place_Study]]' },
  };
  const r = await lookupStudyStart('ops', '122-124 Columbia Heights, Brooklyn, New York', 'Space:122-124_Columbia_Heights,_Brooklyn,_New_York_One_Place_Study', apiFake(pages));
  assert.equal(r.started, 'Dec 2021');
  assert.equal(r.startedIso, '2021-12-06');
  assert.equal(r.from, 'Space:122-124_Columbia_Heights_One_Place_Study');
  assert.equal(r.category, '122-124 Columbia Heights, Brooklyn, New York One Place Study');
  // Given the old address (a redirect), the study's page is where it points, and the old date still wins.
  const old = await lookupStudyStart('ops', '122-124 Columbia Heights', 'Space:122-124_Columbia_Heights_One_Place_Study', apiFake(pages));
  assert.equal(old.started, 'Dec 2021');
  assert.equal(old.category, '122-124 Columbia Heights, Brooklyn, New York One Place Study');
  // The same shortened name that is not a redirect to this page (another study entirely) is not used.
  pages['Space:122-124_Columbia_Heights_One_Place_Study'].bio = 'Another place.';
  assert.equal((await lookupStudyStart('ops', '122-124 Columbia Heights, Brooklyn, New York', '', apiFake(pages))).started, 'Jul 2022');
});

test('lookupStudyStart: a place study gets its category; no page and a failed call are plain results', async () => {
  const ops = await lookupStudyStart('ops', 'Chatham Islands', '', apiFake({ 'Space:Chatham_Islands_One_Place_Study': { Created: '20200121051448', Categories: ['Chatham_Islands,_New_Zealand', 'Chatham_Islands_One_Place_Study', 'One_Place_Studies'], bio: '' } }));
  assert.equal(ops.started, 'Jan 2020');
  assert.equal(ops.category, 'Chatham Islands One Place Study');
  const typed = await lookupStudyStart('ops', 'Porto, Norte', 'Space:Porto,_Norte_One_Place_Study', apiFake({ 'Space:Porto,_Norte_One_Place_Study': { Created: '20210301000000', Categories: [], bio: '' } }));
  assert.equal(typed.started, 'Mar 2021', 'the typed page is used, not a name made up from the place');
  assert.deepEqual(await lookupStudyStart('ons', 'Nobody', '', apiFake({})), { ok: true, found: false, checked: [], error: '' });
  const down = await lookupStudyStart('ons', 'Peasley', '', async () => { throw new Error('offline'); });
  assert.equal(down.ok, false);
  assert.match(down.error, /did not answer/);
});

test('studyPlaces and lookupStudyPlaces read the parents of a place study category', async () => {
  assert.deepEqual(studyPlaces('Community, Place Studies;Chatham Islands, New Zealand;New Zealand, Place Studies'), ['Chatham Islands, New Zealand', 'New Zealand']);
  const fetchFn = async () => ({ ok: true, json: async () => ({ response: { categories: [{ category: 'Chatham Islands One Place Study', parent: 'Community, Place Studies;Chatham Islands, New Zealand;New Zealand, Place Studies' }] } }) });
  const r = await lookupStudyPlaces('Chatham Islands One Place Study', fetchFn);
  assert.deepEqual(r, { ok: true, places: ['Chatham Islands, New Zealand', 'New Zealand'] });
  assert.equal(locationTag(r.places).tag, 'new_zealand');
  assert.equal((await lookupStudyPlaces('Nothing One Place Study', async () => ({ ok: true, json: async () => ({ response: { categories: [] } }) }))).places.length, 0);
  assert.equal((await lookupStudyPlaces('X One Place Study', async () => { throw new Error('x'); })).ok, false);
});

import { regionOf } from '../js/wtplus.js';

test('regionOf gives the US, Canadian, or Australian state of a birth, and otherwise the country', () => {
  assert.equal(regionOf('Natick, Middlesex, Massachusetts, United States'), 'Massachusetts');
  assert.equal(regionOf('New York, USA'), 'New York');
  assert.equal(regionOf('Toronto, Ontario, Canada'), 'Ontario');
  assert.equal(regionOf('Ballarat, Victoria, Australia'), 'Victoria');
  assert.equal(regionOf('Mullaloughter, County Cavan, Ireland'), 'Ireland');
  assert.equal(regionOf('United States'), 'United States');
  assert.equal(regionOf('Atlanta, Georgia'), 'Georgia', 'the last part is taken as the country');
  assert.equal(regionOf(''), '');
  assert.equal(regionOf('Boston, Massachusetts'), 'Massachusetts');
  assert.equal(countryOf('Boston, Massachusetts'), 'United States');
  assert.equal(regionOf('Salem, Massachusetts Bay Colony'), 'Massachusetts');
  assert.equal(regionOf('Colony of Virginia'), 'Virginia');
  assert.equal(countryOf('Napoli, Two Sicilies'), 'Italy');
  assert.equal(countryOf('Roma, Italia'), 'Italy');
  assert.equal(countryOf('Abruzzo, Kingdom of Naples'), 'Italy');
  assert.equal(regionOf('Point Pleasant, Virginia USA'), 'Virginia');
  assert.equal(countryOf('United States'), 'United States');
});

test('the tag places are the top two countries, each narrowed to its most common state where there is one', () => {
  const rows = ['Cavan, Ireland', 'Cork, Ireland', 'Dublin, Ireland', 'Sydney, New South Wales, Australia', 'Albany, New York, USA', 'Utica, New York, USA', 'Boston, Massachusetts, USA'];
  const s = summarizeProfiles(['Birth Date Txt;Birth Location', ...rows.map((r) => `1900;"${r}"`)].join('\n'));
  assert.deepEqual(s.countries, ['Ireland', 'United States', 'Australia']);
  assert.deepEqual(s.places, ['Ireland', 'New York']);
});

test('lookupStudyStart reports the study page managers without project accounts, and a Needs Coordinator mark', async () => {
  const api = (profile) => async () => ({ ok: true, json: async () => [{ page_name: 'Space:X_Name_Study', profile: { Created: '20200101000000', ...profile } }] });
  const led = await lookupStudyStart('ons', 'X', '', api({ TrustedList: [{ Name: 'WikiTree-95', IsManager: 1 }, { Name: 'Tilley-856', IsManager: 1 }, { Name: 'Brewer-1847', IsManager: 0 }] }));
  assert.deepEqual(led.managers, ['Tilley-856']);
  assert.equal(led.needsCoordinator, false);
  const open = await lookupStudyStart('ons', 'X', '', api({ Categories: ['One_Name_Studies_Project,_Needs_Coordinator'], TrustedList: [] }));
  assert.equal(open.needsCoordinator, true);
  assert.deepEqual(open.managers, []);
});

test('locationTag knows a "Town, State" place is in the United States, so a colony category is not the tag', () => {
  const places = ['Colonial Forts', 'Point Pleasant, West Virginia', 'Virginia', 'Thirteen Colonies', 'Virginia Colony'];
  assert.deepEqual(locationTag(places), { tag: 'virginia', project: 'Virginia' });
  assert.deepEqual(locationTag(['Fort Randolph, Virginia']), { tag: 'virginia', project: 'Virginia' });
  assert.deepEqual(locationTag(['Erie, Pennsylvania', 'Pennsylvania Colony']), { tag: 'united_states', project: 'United States' });
  assert.deepEqual(locationTag(['Tbilisi, Georgia']), { tag: 'tbilisi', project: '' }, 'Georgia alone is not taken as the US state');
});

test('currentSurname: letters after a name and royal titles are not surnames (names as WikiTree+ sends them)', () => {
  const cases = [
    ['William 1st Duke of Newcastle upon Tyne Cavendish KG KB PC', 'Cavendish-6', 'Cavendish'],
    ['Thomas Richardson MP', 'Richardson-993', 'Richardson'],
    ['Brian Duppa DD, KG', 'Duppa-5', 'Duppa'],
    ['Allen Apsley M.P.', 'Apsley-19', 'Apsley'],
    ['John of England (Plantagenet)', 'Plantagenet-222', 'Plantagenet'],
    ['Henry Henry IV King of England of England (Lancaster) KG aka Plantagenet', 'Lancaster-434', 'Lancaster'],
    ['Elizabeth Caroline of Great Britain (Hannover)', 'Hannover-53', 'Hannover'],
    ['Margaret Countess of Lennox Stuart (Douglas)', 'Douglas-65', 'Stuart'],
    ['George Earl of Douglas Douglas KT', 'Douglas-9', 'Douglas'],
    ['Edward of Woodstock', 'Woodstock-1', ''],
    ['Edward George Lytton 1st Baron Lytton Bulwer-Lytton PC', 'Bulwer-Lytton-14', 'Bulwer-Lytton'],
    ['Anna Van Orden', 'Van_Orden-3', 'Van Orden'],
    ['John (Jack) Smith', 'Smith-4', 'Smith'],
    ['Mary (Polly) Jones (Brown)', 'Brown-2', 'Jones'],
  ];
  for (const [name, id, want] of cases) assert.equal(currentSurname(name, id), want, name);
});

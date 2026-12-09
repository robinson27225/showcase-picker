import test from 'node:test';
import assert from 'node:assert/strict';
import { buildCemeteries, buildOns, buildOps, buildProjects, buildThemes, classifyImage, isFreeSpace, parseCount, regionName } from '../js/build.js';

test('parseCount reads counts with or without thousands separators', () => {
  assert.equal(parseCount('3,167'), 3167);
  assert.equal(parseCount('2938'), 2938);
  assert.equal(parseCount(55), 55);
  assert.equal(parseCount(''), null);
  assert.equal(parseCount('n/a'), null);
  assert.equal(parseCount(undefined), null);
});

test('ONS: dates typed as yyyymmdd numbers, serials, ISO and m/d/yyyy for one surname become one clean list', () => {
  const profiles = [
    ['Surname', 'Profiles on WikiTree', 'Last posted', 'Next scheduled'],
    ['Peasley', '659', '2/8/2022', ''],
    ['Van Orden', '475', '', '1/12/2027'],
  ];
  const showcase = [
    ['ONS', 'Date of Post'],
    ['Peasley', 20220208], // the same day written as a number
    ['Peasley', 44600], // and as a date serial
    ['Peasley', '2022-02-08'],
    ['Peasley', '20290417'],
    ['Van_Orden', 46399], // underscore spelling joins the space spelling
    ['Nobody', ''], // a surname with no date and no profile row says nothing, so it is left out
    ['Newname', '2027-02-02'], // on the schedule but missing from ONS Profiles
  ];
  const { studies, warnings } = buildOns(profiles, showcase);
  const peasley = studies.find((s) => s.surname === 'Peasley');
  assert.deepEqual(peasley.dates, ['2022-02-08', '2029-04-17']);
  assert.equal(peasley.profiles, 659);
  const van = studies.find((s) => s.surname === 'Van Orden');
  assert.equal(studies.filter((s) => /van/i.test(s.surname)).length, 1);
  assert.deepEqual(van.dates, ['2027-01-12']); // the profile tab's text date and the showcase serial are one day
  assert.equal(van.url, 'https://www.wikitree.com/genealogy/Van_Orden');
  assert.equal(studies.find((s) => s.surname === 'Nobody'), undefined);
  assert.equal(studies.find((s) => s.surname === 'Newname').profiles, null);
  assert.ok(warnings.some((w) => /Newname has no profile count/.test(w.message)));
});

test('ONS: text that is not a date is reported, not guessed', () => {
  const { studies, warnings } = buildOns(
    [['Surname', 'Profiles on WikiTree', 'Last posted', 'Next scheduled'], ['Kemp', '14,283', 'sometime', '']],
    [],
  );
  assert.deepEqual(studies[0].dates, []);
  assert.ok(warnings.some((w) => /"sometime" is not a date/.test(w.message)));
});

test('ONS: a study with 0 profiles that is on the schedule is flagged', () => {
  const { warnings } = buildOns([['Surname', 'Profiles on WikiTree', 'Last posted', 'Next scheduled'], ['Levitansky', '0', '', '8/8/2028']]);
  assert.ok(warnings.some((w) => /Levitansky has 0 profiles but has dates/.test(w.message)));
});

test('Projects: image cells, links, counts, duplicates, and the Thursday slots', () => {
  const showcase = [
    ['Type', 'Project', 'Post Week', 'Image', '', 'Members', 'Year Started'],
    ['Functional', 'Bloggers', '12/3/2026', '', 'https://www.wikitree.com/wiki/Help:Bloggers', '133', '2017'],
    ['Geographical', 'Portugal', '12/10/2026', '88', '', '50', '2018'],
    ['Geographical', 'Kentucky', '4/30/2026', '{{US Flag|Kentucky}}'],
    ['Topical', 'New_Zealand', '7/9/2026', 'FIFW-31.png', '', '147', '2014'],
    ['Topical', 'New Zealand', '1/1/2020'],
    ['Topical', 'Societies', '', '', '', '6', '2016'],
  ];
  const upcoming = [
    ['Thursday (PSH)', 'PSH pick'],
    ['12/10/2026', 'Portugal'],
    ['12/31/2026', '(open)'],
    ['4/26/2026', '(open)'], // a Sunday, so a typo
    ['when?', 'x'],
  ];
  const { projects, slots, warnings } = buildProjects(showcase, upcoming);
  assert.equal(projects.length, 5); // the duplicate New Zealand is left out
  const by = (n) => projects.find((p) => p.name === n);
  assert.equal(by('Bloggers').url, 'https://www.wikitree.com/wiki/Help:Bloggers');
  assert.equal(by('Portugal').url, 'https://www.wikitree.com/wiki/Project:Portugal');
  assert.equal(by('Portugal').image.kind, 'odd');
  assert.equal(by('Kentucky').image.kind, 'template');
  assert.equal(by('New_Zealand').image.value, 'FIFW-31.png');
  assert.equal(by('New_Zealand').display, 'New Zealand');
  assert.equal(by('Bloggers').members, 133);
  assert.equal(by('Kentucky').members, null);
  assert.equal(by('Societies').lastFeatured, null);
  assert.equal(by('Bloggers').lastFeatured, '2026-12-03');
  assert.deepEqual(slots, [{ date: '2026-12-10', pick: 'Portugal', open: false }, { date: '2026-12-31', pick: '', open: true }]);
  const messages = warnings.map((w) => w.message).join('\n');
  assert.match(messages, /Portugal: the Image cell holds "88"/);
  assert.match(messages, /New Zealand is listed more than once/);
  assert.match(messages, /4\/26\/2026 is not a Thursday/);
  assert.match(messages, /"when\?" in the Thursday \(PSH\) column is not a date/);
});

test('classifyImage', () => {
  assert.deepEqual(classifyImage(''), { kind: 'none', value: '' });
  assert.equal(classifyImage('DBAZ-66.png').kind, 'file');
  assert.equal(classifyImage('Template_Image-4.jpg').kind, 'file');
  assert.equal(classifyImage('{{US Flag|Texas}}').kind, 'template');
  assert.equal(classifyImage('88').kind, 'odd');
});

test('Cemeteries: schedule dates with a weekday in front, counts, links, and the candidate list', () => {
  const showcase = [
    ['Post date (Fri)', 'Region (rotation)', 'Cemetery category name', 'Category link', 'Profiles', 'Theme match?', 'Status', 'Notes'],
    ['Fri 12/11/2026', 'North America, Cemeteries', 'Mount Pleasant Cemetery, Toronto, Ontario', 'https://www.wikitree.com/wiki/Category:Mount_Pleasant_Cemetery,_Toronto,_Ontario', '3,167', '', 'Proposed', ''],
    ['Fri 2/5/2027', 'North America, Cemeteries'],
    ['Sat 2/6/2027', 'Europe, Cemeteries'], // not a Friday
    ['', 'Europe, Cemeteries'], // no date: skipped
  ];
  const candidates = [
    ['Region', 'Cemetery category name (paste into Cemetery Showcase column C)', 'Profiles (as of 3 Dec 2026)', 'Category link'],
    ['Oceania', 'Lutwyche Cemetery, Kedron, Queensland', '2938'],
    ['Europe', "St Hieritha's Church Burial Ground, Chittlehampton, Devon", '1,885', ''],
    ['Europe', "st hieritha's church burial ground, chittlehampton, devon", '1,885'], // the same one again
    ['Asia', 'Hong Kong Cemetery, Hong Kong', ''],
  ];
  const { schedule, candidates: out, warnings } = buildCemeteries(showcase, candidates);
  assert.equal(schedule.length, 3);
  assert.equal(schedule[0].date, '2026-12-11');
  assert.equal(schedule[0].region, 'North America');
  assert.equal(schedule[0].profiles, 3167);
  assert.equal(out.length, 3);
  assert.equal(out[0].profiles, 2938);
  assert.equal(out[0].url, 'https://www.wikitree.com/wiki/Category:Lutwyche_Cemetery,_Kedron,_Queensland');
  assert.equal(out[1].url, "https://www.wikitree.com/wiki/Category:St_Hieritha's_Church_Burial_Ground,_Chittlehampton,_Devon");
  const messages = warnings.map((w) => w.message).join('\n');
  assert.match(messages, /Sat 2\/6\/2027 is not a Friday/);
  assert.match(messages, /is listed more than once/);
  assert.match(messages, /Hong Kong Cemetery, Hong Kong has no profile count/);
});

test('regionName drops the ", Cemeteries" ending', () => {
  assert.equal(regionName('North America, Cemeteries'), 'North America');
  assert.equal(regionName('Europe'), 'Europe');
});

test("Abby's schedule: rows get a date range; rows with no readable week are reported", () => {
  const { rows, warnings } = buildThemes([
    ['December 9, 2026', '2026 Dec 07-13', 'Missing and Mysterious Ancestors, feat. Agatha Christie'],
    ['December 23, 2026', '2026 Dec 21-27', 'Christmas Week: Dickens', 'Notables or England?', 'A question'],
    ['April 25', '', 'DNA Notables', 'DNA Day'],
    ['', '', '', ''],
  ]);
  assert.equal(rows.length, 2);
  assert.deepEqual([rows[1].start, rows[1].end, rows[1].precision], ['2026-12-21', '2026-12-27', 'week']);
  assert.equal(rows[1].sponsor, 'Notables or England?');
  assert.equal(rows[1].qotw, 'A question');
  assert.equal(warnings.length, 1);
  assert.match(warnings[0].message, /DNA Notables/);
});

test('Trello: the explanation card is not a study, duplicates and partial lists are reported', () => {
  const { places, warnings, lists } = buildOps({
    lists: {
      nextUp: { name: '#OnePlaceWednesday', complete: false, cards: ['This list is for the automation rule that selects the Social Media Showcase study from the list Studies', '1 Kingdom Way', 'Elmina, Ghana'] },
      done: { name: 'Social Media Showcase', complete: true, cards: ['Africatown', 'elmina, ghana'] },
    },
  });
  assert.deepEqual(places.map((p) => [p.name, p.status, p.position]), [['1 Kingdom Way', 'next-up', 1], ['Elmina, Ghana', 'next-up', 2], ['Africatown', 'done', 1]]);
  assert.equal(places[1].link, 'https://www.wikitree.com/wiki/Space:Elmina,_Ghana_One_Place_Study');
  assert.equal(lists.nextUp.complete, false);
  assert.equal(lists.done.complete, true);
  const messages = warnings.map((w) => w.message).join('\n');
  assert.match(messages, /Only the first 3 cards of "#OnePlaceWednesday"/);
  assert.match(messages, /elmina, ghana is on both lists/);
});

test('A moved or renamed column is reported instead of silently reading the wrong cells', () => {
  const { projects, warnings } = buildProjects([['Type', 'Project', 'When', 'Image'], ['Topical', 'Popes', '4/27/2023', '']]);
  assert.equal(projects[0].lastFeatured, null);
  assert.ok(warnings.some((w) => /The column "Post Week" was not found/.test(w.message)));
});

test('free space pages and retired projects are flagged, not dropped', () => {
  const table = [
    ['Type', 'Project', 'Post Week', 'Image', '', 'Members', 'Free space', 'Retired'],
    ['Topical', 'Popes', '4/27/2023', '', 'https://www.wikitree.com/wiki/Space:Popes', '', 'Yes', ''],
    ['Topical', 'China', '', 'Flags_of_Asia-7.png', 'https://www.wikitree.com/wiki/Space:China', '', '', ''], // caught by the link alone
    ['Topical', 'US_Southern_Colonies', '5/8/2022', '', 'https://www.wikitree.com/wiki/Project:US_Southern_Colonies', '', '', 'Yes'],
    ['Topical', 'Titanic', '3/9/2023', '', 'https://www.wikitree.com/wiki/Project:Titanic', '', '', ''],
    ['Functional', 'Bloggers', '', '', 'https://www.wikitree.com/wiki/Help:Bloggers', '133', '', ''],
  ];
  const out = buildProjects(table);
  const by = (n) => out.projects.find((p) => p.name === n);
  assert.equal(out.projects.length, 5); // all still listed: one may be the week's feature
  assert.deepEqual(out.projects.filter((p) => p.freeSpace).map((p) => p.name), ['Popes', 'China']);
  assert.deepEqual(out.projects.filter((p) => p.retired).map((p) => p.name), ['US_Southern_Colonies']);
  assert.equal(by('Titanic').freeSpace, false);
  assert.equal(by('Titanic').retired, false);
  assert.equal(by('Bloggers').freeSpace, false); // a Help: page is not a Space: page
  assert.equal(out.warnings.some((w) => /free space|retired/i.test(w.message)), false);
  // Neither column is needed: the links alone decide free space, and nothing is retired.
  const noCol = buildProjects([['Type', 'Project', 'Post Week', 'Image'], ['Topical', 'Titanic', '', '', 'https://www.wikitree.com/wiki/Project:Titanic'], ['Topical', 'Time_Team', '', '', 'https://www.wikitree.com/wiki/Space:Time_Team']]);
  assert.deepEqual(noCol.projects.map((p) => [p.name, p.freeSpace, p.retired]), [['Titanic', false, false], ['Time_Team', true, false]]);
  assert.equal(noCol.warnings.some((w) => /free space|retired/i.test(w.message)), false);
  assert.equal(isFreeSpace('yes', ''), true);
  assert.equal(isFreeSpace('', 'https://www.wikitree.com/wiki/Space:Time_Team'), true);
  assert.equal(isFreeSpace('', 'https://www.wikitree.com/wiki/Project:Time_Team'), false);
});

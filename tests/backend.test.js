// Runs the real Apps Script file (apps-script/ShowcasePicker.gs) inside a sandbox whose Google services are stand-ins (see
// tests/helpers/gas-sandbox.js). This proves the logic and the wiring. It cannot prove that Google or Trello accept the
// calls: that needs a real deployment.

import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { scriptBundle } from '../tools/script-bundle.mjs';
import { SECRETS, fixtureTabs, sandbox } from './helpers/gas-sandbox.js';

test('apps-script/ShowcasePicker.gs is up to date with js/ and handlers.gs (run "npm run script" if this fails)', () => {
  assert.equal(readFileSync(new URL('../apps-script/ShowcasePicker.gs', import.meta.url), 'utf8'), scriptBundle());
});

const code = SECRETS.HOST_CODE;

test('the code: missing and wrong codes are refused, and eight wrong ones lock everyone out for a while', () => {
  const s = sandbox();
  assert.equal(s.post({ action: 'data' }).badCode, true);
  assert.equal(s.post({ action: 'data', code: 'nope' }).ok, false);
  assert.equal(s.calls.fetch, 0, 'nothing is read before the code is checked');
  for (let i = 0; i < 6; i++) s.post({ action: 'ping', code: 'nope' });
  assert.equal(s.post({ action: 'ping', code }).locked, true);
});

test('the code: a right code works and clears the count of wrong ones', () => {
  const s = sandbox();
  for (let i = 0; i < 5; i++) s.post({ action: 'ping', code: 'nope' });
  assert.equal(s.post({ action: 'ping', code }).ok, true);
  for (let i = 0; i < 5; i++) s.post({ action: 'ping', code: 'nope' });
  assert.equal(s.post({ action: 'ping', code }).ok, true);
});

test('no code set in the script: says so instead of letting anyone in', () => {
  const s = sandbox({ props: { TRELLO_KEY: 'k', TRELLO_TOKEN: 't' } });
  const r = s.post({ action: 'data', code: '' });
  assert.equal(r.ok, false);
  assert.match(r.error, /HOST_CODE/);
});

test('data: built from the sheets and the board, cached in pieces under 100 KB, and refresh reads again', () => {
  const s = sandbox();
  const first = s.post({ action: 'data', code });
  assert.equal(first.ok, true);
  assert.equal(first.cached, false);
  assert.deepEqual(Object.keys(first.data).sort(), ['cemeteries', 'generatedAt', 'live', 'ons', 'ops', 'projects', 'themes']);
  assert.deepEqual(first.data.ops.places.map((p) => [p.id, p.name, p.status, p.due]), [
    ['a2', 'Porto, Norte', 'next-up', null], ['a3', 'Perth, Ontario', 'next-up', '2026-12-16'], ['a4', 'Kilmarnock, Ayrshire', 'next-up', null], ['b1', 'Dunedin', 'done', '2026-12-02'],
  ]);
  assert.equal(first.data.ops.places[0].link, 'https://www.wikitree.com/wiki/Space:Porto%2C_Portugal_One_Place_Study');
  assert.equal(first.data.projects.projects.find((p) => p.name === 'Bloggers').lastFeatured, '2026-12-03');
  assert.equal(first.data.cemeteries.schedule[0].profiles, 3167);
  assert.equal(first.data.themes.rows[0].theme, 'Portugal');
  const fetched = s.calls.fetch;
  assert.equal(fetched, 3, 'one call for the lists and one for the cards of each of the two lists');

  const second = s.post({ action: 'data', code });
  assert.equal(second.cached, true);
  assert.equal(s.calls.fetch, fetched);
  assert.deepEqual(second.data.ops.places, first.data.ops.places);

  const third = s.post({ action: 'refresh', code });
  assert.equal(third.cached, false);
  assert.equal(s.calls.fetch, fetched + 3);
});

test('continents: WikiTree+ is asked only when needed, once per refresh, and a failure is a warning, not an error', () => {
  const s = sandbox();
  const first = s.post({ action: 'data', code });
  assert.equal(s.calls.plus.length, 1);
  assert.match(s.calls.plus[0], /^https:\/\/plus\.wikitree\.com\/Categories\/CIBOnePlaceStudy\.json\?appID=ShowcasePicker$/);
  const by = Object.fromEntries(first.data.ops.places.map((p) => [p.name, p.continent]));
  assert.equal(by['Porto, Norte'], 'Europe');
  assert.equal(by['Kilmarnock, Ayrshire'], 'Europe');
  s.post({ action: 'data', code }); // cached: no second download
  assert.equal(s.calls.plus.length, 1);

  const down = sandbox({ plusStatus: 429 });
  const r = down.post({ action: 'data', code });
  assert.equal(r.ok, true);
  assert.ok(r.data.ops.warnings.some((w) => /could not be read \(HTTP 429\)/.test(w.message)));
  assert.equal(down.calls.plus.length, 1, 'one failed try per refresh, not one per place');
});

test('data: a big board still caches, because the value is split into pieces', () => {
  const tabs = fixtureTabs();
  for (let i = 0; i < 900; i++) tabs.trello.cards.push({ id: `z${i}`, name: `Place number ${i}, Ontario`, due: null, desc: `https://www.wikitree.com/wiki/Space:Place_number_${i},_Ontario_One_Place_Study`, idList: 'L1', pos: 100 + i });
  const s = sandbox({ tabs });
  assert.equal(s.post({ action: 'data', code }).cached, false);
  assert.ok([...s.cacheStore.keys()].filter((k) => k.startsWith('data:')).length > 3);
  assert.equal(s.post({ action: 'data', code }).cached, true);
});

test('Trello is read with the key and token in a header, never in the address', () => {
  const s = sandbox();
  s.post({ action: 'data', code });
  for (const call of s.calls.trello) {
    assert.doesNotMatch(call.url, /key|token|abc123|xyz789/);
    assert.match(call.opts.headers.Authorization, /oauth_consumer_key="key-abc123", oauth_token="token-xyz789"/);
  }
});

test('Trello errors: a refused token says what to check, and nothing secret is ever sent to the page', () => {
  const s = sandbox({ trelloStatus: 401 });
  const r = s.post({ action: 'data', code });
  assert.equal(r.ok, false);
  assert.match(r.error, /refused the key or token/);
  for (const text of s.sent) for (const secret of Object.values(SECRETS)) assert.equal(text.includes(secret), false, `a reply contained ${secret}`);
});

test('missing Trello key: says which property to set', () => {
  const s = sandbox({ props: { HOST_CODE: code } });
  assert.match(s.post({ action: 'data', code }).error, /TRELLO_KEY and TRELLO_TOKEN/);
});

test('a missing tab is named in the error', () => {
  const tabs = fixtureTabs();
  delete tabs.schedule['ONS Profiles'];
  const s = sandbox({ tabs });
  assert.match(s.post({ action: 'data', code }).error, /The tab "ONS Profiles" was not found/);
});

// ------------------------------------------------------------------------------------------------------------ picks

const pickBody = (extra) => ({ action: 'pick', code, ...extra });

test('pick, ONS: the dry run says what would change and writes nothing; the confirmed write changes only that cell', () => {
  const s = sandbox();
  const dry = s.post(pickBody({ kind: 'ons', date: '2026-12-08', name: 'Van Orden' }));
  assert.equal(dry.ok, true);
  assert.equal(dry.dryRun, true);
  assert.deepEqual(dry.changes, [{ label: 'ONS Showcase, Tue 8 Dec 2026: surname', from: 'Dew', to: 'Van_Orden' }]);
  assert.equal(s.tabs.schedule['ONS Showcase'][1][0], 'Dew');

  const done = s.post(pickBody({ kind: 'ons', date: '2026-12-08', name: 'Van Orden', confirm: true, expect: dry.planKey }));
  assert.equal(done.ok, true);
  assert.equal(done.applied[0].after, 'Van_Orden');
  assert.equal(s.tabs.schedule['ONS Showcase'][1][0], 'Van_Orden');
  assert.equal(s.tabs.schedule['ONS Showcase'][2][0], 'Reilly');
  assert.equal(done.data.ons.studies.find((x) => x.surname === 'Van Orden').dates.includes('2026-12-08'), true, 'the reply carries the refreshed data');
});

test('pick, cemetery: writes the name and the count, never the link, Status or Notes', () => {
  const s = sandbox();
  const dry = s.post(pickBody({ kind: 'cemeteries', date: '2026-12-11', name: 'Fairmount Cemetery, Denver, Colorado', profiles: 1200 }));
  const done = s.post(pickBody({ kind: 'cemeteries', date: '2026-12-11', name: 'Fairmount Cemetery, Denver, Colorado', profiles: 1200, confirm: true, expect: dry.planKey }));
  assert.equal(done.ok, true);
  assert.deepEqual(s.tabs.schedule['Cemetery Showcase'][1], ['Fri 12/11/2026', 'North America, Cemeteries', 'Fairmount Cemetery, Denver, Colorado', 'https://x', 1200, '', 'Proposed', '']);
});

test('pick, project: writes the Thursday as a date serial, and refuses while another project holds that date', () => {
  const s = sandbox();
  const clash = s.post(pickBody({ kind: 'projects', date: '2026-12-10', name: 'Ireland', confirm: true }));
  assert.equal(clash.ok, false);
  assert.match(clash.error, /Portugal already has/);
  assert.equal(s.tabs.schedule['Project Showcase'][3][2], 43831);

  const dry = s.post(pickBody({ kind: 'projects', date: '2026-12-17', name: 'Ireland' }));
  assert.deepEqual(dry.changes, [{ label: 'Project Showcase: Ireland, Post Week', from: '1/1/2020', to: '12/17/2026' }]);
  const done = s.post(pickBody({ kind: 'projects', date: '2026-12-17', name: 'Ireland', confirm: true, expect: dry.planKey }));
  assert.equal(done.ok, true);
  assert.equal(s.tabs.schedule['Project Showcase'][3][2], 46373);
  assert.equal(done.applied[0].after, '12/17/2026');
});

test('pick, study: sets the card due date to 9 AM Mountain as a UTC time, and a conflict needs an explicit replace', () => {
  const s = sandbox();
  const dry = s.post(pickBody({ kind: 'ops', date: '2026-12-16', name: 'Porto, Norte' }));
  assert.equal(dry.ok, true);
  assert.equal(dry.conflicts.length, 1);
  assert.match(dry.conflicts[0].message, /Perth, Ontario already has Wed 16 Dec 2026/);
  const blocked = s.post(pickBody({ kind: 'ops', date: '2026-12-16', name: 'Porto, Norte', confirm: true, expect: dry.planKey }));
  assert.equal(blocked.ok, false);
  assert.equal(s.tabs.trello.cards.find((c) => c.id === 'a2').due, null, 'nothing was written');

  const dry2 = s.post(pickBody({ kind: 'ops', date: '2026-12-16', name: 'Porto, Norte', replaceOther: true }));
  assert.deepEqual(dry2.changes.map((c) => c.to), ['Wed 16 Dec 2026, 9:00 AM', '(cleared)']);
  const done = s.post(pickBody({ kind: 'ops', date: '2026-12-16', name: 'Porto, Norte', replaceOther: true, confirm: true, expect: dry2.planKey }));
  assert.equal(done.ok, true);
  assert.equal(s.tabs.trello.cards.find((c) => c.id === 'a2').due, '2026-12-16T16:00:00.000Z');
  assert.equal(s.tabs.trello.cards.find((c) => c.id === 'a3').due, null);
  assert.equal(done.data.ops.places.find((p) => p.name === 'Porto, Norte').due, '2026-12-16');
});

test('pick, study: a free Wednesday needs no replace, and a done study is never touched', () => {
  const s = sandbox();
  const dry = s.post(pickBody({ kind: 'ops', date: '2026-12-09', name: 'Porto, Norte', cardId: 'a2' }));
  assert.equal(dry.conflicts.length, 0);
  assert.equal(s.post(pickBody({ kind: 'ops', date: '2026-12-09', name: 'Porto, Norte', cardId: 'a2', confirm: true, expect: dry.planKey })).ok, true);
  assert.equal(s.tabs.trello.cards.find((c) => c.id === 'a2').due, '2026-12-09T16:00:00.000Z');
  const done = s.post(pickBody({ kind: 'ops', date: '2026-12-23', name: 'Dunedin', confirm: true }));
  assert.equal(done.ok, false);
  assert.equal(s.tabs.trello.cards.find((c) => c.id === 'b1').due, '2026-12-02T16:00:00.000Z');
});

test('pick: a write is refused when the confirmation does not match what the sheet now says', () => {
  const s = sandbox();
  const dry = s.post(pickBody({ kind: 'ons', date: '2026-12-08', name: 'Van Orden' }));
  s.tabs.schedule['ONS Showcase'][1][0] = 'Someone_Else'; // somebody edits the sheet after the confirmation was shown
  const r = s.post(pickBody({ kind: 'ons', date: '2026-12-08', name: 'Van Orden', confirm: true, expect: dry.planKey }));
  assert.equal(r.ok, false);
  assert.match(r.error, /changed after you looked/);
  assert.equal(s.tabs.schedule['ONS Showcase'][1][0], 'Someone_Else');
  assert.equal(s.post(pickBody({ kind: 'ons', date: '2026-12-08', name: 'Van Orden', confirm: true })).ok, false, 'no confirmation fingerprint, no write');
});

test('pick: needs the code, a known kind, and writes nothing for a date on the wrong weekday', () => {
  const s = sandbox();
  assert.equal(s.post({ action: 'pick', kind: 'ons', date: '2026-12-08', name: 'X', confirm: true }).ok, false);
  assert.match(s.post(pickBody({ kind: 'weddings', date: '2026-12-08', name: 'X' })).error, /Unknown kind/);
  assert.match(s.post(pickBody({ kind: 'ons', date: '2026-12-09', name: 'X' })).error, /not a Tuesday/);
  assert.equal(s.tabs.schedule['ONS Showcase'][1][0], 'Dew');
});

test('doGet says only that the backend is there, and no data', () => {
  const s = sandbox();
  const ctx = vm.createContext({ ContentService: { MimeType: { JSON: 'json' }, createTextOutput: (t) => ({ text: t, setMimeType() { return this; } }) } });
  vm.runInContext(readFileSync(new URL('../apps-script/ShowcasePicker.gs', import.meta.url), 'utf8'), ctx);
  const out = JSON.parse(ctx.doGet().text);
  assert.deepEqual(Object.keys(out).sort(), ['name', 'ok', 'version']);
  assert.ok(s);
});

test('checkSetup: reports what the script can see, says what is missing, and never prints a secret or writes', () => {
  const s = sandbox();
  s.run('checkSetup');
  const text = s.logs.join('\n');
  assert.match(text, /HOST_CODE: set/);
  assert.match(text, /Project Showcase": 4 rows/);
  assert.match(text, /Trello: 2 lists on the board/);
  assert.match(text, /Trello list "#OnePlaceWednesday": found, 4 open cards/);
    assert.match(text, /Wed 9 Dec 2026 becomes 2026-12-09T16:00:00.000Z/);
  for (const secret of Object.values(SECRETS)) assert.equal(text.includes(secret), false);
  assert.equal(s.tabs.schedule['ONS Showcase'][1][0], 'Dew');

  const bare = sandbox({ props: {}, tabs: (() => { const t = fixtureTabs(); delete t.schedule['Upcoming']; return t; })() });
  bare.run('checkSetup');
  const bareText = bare.logs.join('\n');
  assert.match(bareText, /TRELLO_KEY: MISSING/);
  assert.match(bareText, /"Upcoming": NOT FOUND/);
  assert.match(bareText, /Trello: The Trello key and token have not been set/);
});

test('a Trello list at the 1000-card limit is reported instead of silently cut off', () => {
  const tabs = fixtureTabs();
  for (let i = 0; i < 1000; i++) tabs.trello.cards.push({ id: `q${i}`, name: `Place ${i}`, due: null, desc: '', idList: 'L2', pos: 10 + i });
  const s = sandbox({ tabs });
  assert.match(s.post({ action: 'data', code }).error, /1000 or more cards/);
});

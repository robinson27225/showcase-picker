// Runs the real Apps Script file (apps-script/ShowcasePicker.gs) inside a sandbox whose Google services are stand-ins (see
// tests/helpers/gas-sandbox.js). This proves the logic and the wiring. It cannot prove that Google or Trello accept the
// calls: that needs a real deployment.

import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { scriptBundle } from '../tools/script-bundle.mjs';
import { SECRETS, TOKEN, fixtureTabs, sandbox } from './helpers/gas-sandbox.js';
import { onTeamList } from '../js/team.js';

test('apps-script/ShowcasePicker.gs is up to date with js/ and handlers.gs (run "npm run script" if this fails)', () => {
  assert.equal(readFileSync(new URL('../apps-script/ShowcasePicker.gs', import.meta.url), 'utf8'), scriptBundle());
});

const token = TOKEN;

test('signing in: no token, a made-up token, and a token that ran out are all refused before anything is read', () => {
  const s = sandbox();
  assert.equal(s.post({ action: 'data' }).signedOut, true);
  assert.equal(s.post({ action: 'data', token: 'nope' }).signedOut, true);
  assert.equal(s.post({ action: 'data', token: 'x'.repeat(40) }).signedOut, true);
  assert.equal(s.calls.fetch, 0, 'nothing is read before the sign-in is checked');
  const out = sandbox({ signedIn: false });
  assert.equal(out.post({ action: 'ping', token }).signedOut, true);
  assert.equal(s.post({ action: 'ping', token }).ok, true);
});

test('login: WikiTree says whose one-time code it is, and a WikiTree ID on the list gets a token that works', () => {
  const s = sandbox({ signedIn: false });
  const r = s.post({ action: 'login', authcode: 'ok-Wall-7415' });
  assert.equal(r.ok, true);
  assert.equal(r.id, 'Wall-7415');
  assert.match(r.token, /^[\w-]{40,}$/);
  assert.equal(s.calls.wikitree[0].action, 'clientLogin');
  assert.equal(s.calls.wikitree[0].appId, 'showcasepicker');
  assert.equal(s.post({ action: 'ping', token: r.token }).ok, true);
  assert.equal(s.post({ action: 'data', token: r.token }).ok, true);
});

test('login: a sign-in is kept two hours', () => {
  const s = sandbox({ signedIn: false });
  const r = s.post({ action: 'login', authcode: 'ok-Wall-7415' });
  assert.equal(s.cacheSeconds.get(`in:${r.token}`), 7200);
});

test('logout: cancels that token and nobody else\'s; a made-up token is refused', () => {
  const s = sandbox({ signedIn: false });
  const one = s.post({ action: 'login', authcode: 'ok-Wall-7415' }).token;
  const two = s.post({ action: 'login', authcode: 'ok-Dodge-4214' }).token;
  assert.equal(s.post({ action: 'logout', token: 'x'.repeat(40) }).signedOut, true);
  assert.deepEqual(s.post({ action: 'logout', token: one }), { ok: true });
  for (const action of ['ping', 'data', 'refresh', 'pick', 'g2gid', 'logout']) assert.equal(s.post({ action, token: one }).signedOut, true, action);
  assert.equal(s.post({ action: 'ping', token: two }).ok, true);
});

test('login: a WikiTree ID that is not on the list, a code WikiTree refuses, and a badly shaped code are all turned away', () => {
  const s = sandbox({ signedIn: false });
  const stranger = s.post({ action: 'login', authcode: 'ok-Smith-1234' });
  assert.equal(stranger.ok, false);
  assert.equal(stranger.notTeam, true);
  assert.match(stranger.error, /Smith-1234.*Robinson-27225/);
  assert.equal(stranger.token, undefined);
  assert.equal(s.post({ action: 'login', authcode: 'forged-code-1' }).loginFailed, true);
  assert.equal(s.post({ action: 'login', authcode: '' }).loginFailed, true);
  assert.equal(s.post({ action: 'login', authcode: '<script>' }).loginFailed, true);
  assert.equal(s.post({ action: 'login' }).loginFailed, true);
  assert.equal(s.calls.wikitree.length, 2, 'a badly shaped code never reaches WikiTree');
});

test('login: the same WikiTree ID in another spelling or case is the same person', () => {
  const s = sandbox({ signedIn: false });
  assert.equal(s.post({ action: 'login', authcode: 'ok-robinson-27225' }).ok, true);
  assert.equal(s.post({ action: 'login', authcode: 'ok-Anonymous-4919' }).ok, true);
});

test('the sign-in list: the WikiTree Team, Azure, and the helpers Azure named can sign in; strangers cannot', () => {
  for (const id of ['Robinson-27225', 'Brown-8212', 'Trtnik-2', 'Ko-31', 'Whitten-1', 'Weatherall-96', 'Langholf-2', 'Nelson-3486', 'Fiscus-32', 'Bech-2', 'Harris-5439',
    'Macklem-13', 'Wall-7415', 'Tucker-11084', 'Craig-4574', 'Astle-368', 'Anonymous-4919', 'Dodge-4214']) assert.equal(onTeamList(id), true, id);
  for (const id of ['Smith-1', 'Robinson-2722', '', null, undefined]) assert.equal(onTeamList(id), false, String(id));
});

test('a token whose WikiTree ID is taken off the list stops working', () => {
  const s = sandbox();
  s.cacheStore.set('in:' + 'z'.repeat(40), 'Smith-1234');
  assert.equal(s.post({ action: 'ping', token: 'z'.repeat(40) }).signedOut, true);
});

test('data: built from the sheets and the board, cached in pieces under 100 KB, and refresh reads again', () => {
  const s = sandbox();
  const first = s.post({ action: 'data', token });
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

  const second = s.post({ action: 'data', token });
  assert.equal(second.cached, true);
  assert.equal(s.calls.fetch, fetched);
  assert.deepEqual(second.data.ops.places, first.data.ops.places);

  const third = s.post({ action: 'refresh', token });
  assert.equal(third.cached, false);
  assert.equal(s.calls.fetch, fetched + 3);
});

test('continents: WikiTree+ is asked only when needed, once per refresh, and a failure is a warning, not an error', () => {
  const s = sandbox();
  const first = s.post({ action: 'data', token });
  assert.equal(s.calls.plus.length, 1);
  assert.match(s.calls.plus[0], /^https:\/\/plus\.wikitree\.com\/Categories\/CIBOnePlaceStudy\.json\?appID=showcasepicker$/);
  const by = Object.fromEntries(first.data.ops.places.map((p) => [p.name, p.continent]));
  assert.equal(by['Porto, Norte'], 'Europe');
  assert.equal(by['Kilmarnock, Ayrshire'], 'Europe');
  s.post({ action: 'data', token }); // cached: no second download
  assert.equal(s.calls.plus.length, 1);

  const down = sandbox({ plusStatus: 429 });
  const r = down.post({ action: 'data', token });
  assert.equal(r.ok, true);
  assert.ok(r.data.ops.warnings.some((w) => /could not be read \(HTTP 429\)/.test(w.message)));
  assert.equal(down.calls.plus.length, 1, 'one failed try per refresh, not one per place');
});

test('data: a big board still caches, because the value is split into pieces', () => {
  const tabs = fixtureTabs();
  for (let i = 0; i < 900; i++) tabs.trello.cards.push({ id: `z${i}`, name: `Place number ${i}, Ontario`, due: null, desc: `https://www.wikitree.com/wiki/Space:Place_number_${i},_Ontario_One_Place_Study`, idList: 'L1', pos: 100 + i });
  const s = sandbox({ tabs });
  assert.equal(s.post({ action: 'data', token }).cached, false);
  assert.ok([...s.cacheStore.keys()].filter((k) => k.startsWith('data:')).length > 3);
  assert.equal(s.post({ action: 'data', token }).cached, true);
});

test('Trello is read with the key and token in a header, never in the address', () => {
  const s = sandbox();
  s.post({ action: 'data', token });
  for (const call of s.calls.trello) {
    assert.doesNotMatch(call.url, /key|token|abc123|xyz789/);
    assert.match(call.opts.headers.Authorization, /oauth_consumer_key="key-abc123", oauth_token="token-xyz789"/);
  }
});

test('Trello errors: a refused token says what to check, and nothing secret is ever sent to the page', () => {
  const s = sandbox({ trelloStatus: 401 });
  const r = s.post({ action: 'data', token });
  assert.equal(r.ok, false);
  assert.match(r.error, /refused the key or token/);
  for (const text of s.sent) for (const secret of Object.values(SECRETS)) assert.equal(text.includes(secret), false, `a reply contained ${secret}`);
});

test('missing Trello key: says which property to set', () => {
  const s = sandbox({ props: {} });
  assert.match(s.post({ action: 'data', token }).error, /TRELLO_KEY and TRELLO_TOKEN/);
});

test('a missing tab is named in the error', () => {
  const tabs = fixtureTabs();
  delete tabs.schedule['ONS Profiles'];
  const s = sandbox({ tabs });
  assert.match(s.post({ action: 'data', token }).error, /The tab "ONS Profiles" was not found/);
});

// ------------------------------------------------------------------------------------------------------------ picks

const pickBody = (extra) => ({ action: 'pick', token, ...extra });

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

test('pick: needs a sign-in, a known kind, and writes nothing for a date on the wrong weekday', () => {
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
  assert.match(text, /TRELLO_KEY: set/);
  assert.match(text, /Sign-in list \(js\/team.js\): 19 WikiTree IDs/);
  assert.match(text, /WikiTree answers this script: yes/);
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
  assert.match(s.post({ action: 'data', token }).error, /1000 or more cards/);
});

test('pick, cemetery in another region: the week\'s Region cell is written too, and the dry run shows it', () => {
  const s = sandbox();
  const body = { kind: 'cemeteries', date: '2026-12-11', name: 'Fairmount Cemetery, Denver, Colorado', profiles: 1200, region: 'Europe' };
  const dry = s.post(pickBody(body));
  assert.deepEqual(dry.changes.map((c) => c.label), ['Cemetery Showcase, Fri 11 Dec 2026: region', 'Cemetery Showcase, Fri 11 Dec 2026: cemetery', 'Cemetery Showcase, Fri 11 Dec 2026: profiles']);
  const done = s.post(pickBody({ ...body, confirm: true, expect: dry.planKey }));
  assert.equal(done.ok, true);
  assert.deepEqual(s.tabs.schedule['Cemetery Showcase'][1].slice(0, 3), ['Fri 12/11/2026', 'Europe, Cemeteries', 'Fairmount Cemetery, Denver, Colorado']);
  assert.equal(done.data.cemeteries.schedule[0].region, 'Europe', 'the refreshed data carries the new region');
});

test('pick, closeout: past Fridays that say Proposed become Posted after the confirmation, and not before', () => {
  const s = sandbox();
  const dry = s.post(pickBody({ kind: 'closeout' }));
  assert.equal(dry.ok, true);
  assert.equal(dry.dryRun, true);
  assert.equal(s.tabs.schedule['Cemetery Showcase'][1][6], 'Proposed', 'a dry run writes nothing');
  assert.deepEqual(dry.changes, [{ label: 'Cemetery Showcase, Fri 11 Dec 2026: status', from: 'Proposed', to: 'Posted' }]);
  assert.equal(s.post(pickBody({ kind: 'closeout', confirm: true, expect: 'wrong' })).ok, false);
  const done = s.post(pickBody({ kind: 'closeout', confirm: true, expect: dry.planKey }));
  assert.equal(done.ok, true);
  assert.equal(s.tabs.schedule['Cemetery Showcase'][1][6], 'Posted');
  assert.equal(s.tabs.schedule['Cemetery Showcase'][1][2], 'Mount Pleasant Cemetery, Toronto, Ontario', 'nothing else changed');
  assert.deepEqual(s.post(pickBody({ kind: 'closeout' })).changes, [], 'a second time has nothing to change');
});

// ------------------------------------------------------------------------------------------------------------ G2G post number

const g2gBody = (extra) => ({ action: 'g2gid', token, kind: 'ons', date: '2026-12-08', value: 'https://www.wikitree.com/g2g/2171234/dew', ...extra });

test('g2gid: the number is saved in the showcase\'s own tab, adding the "G2G post" column the first time', () => {
  const s = sandbox();
  const r = s.post(g2gBody());
  assert.equal(r.ok, true);
  assert.equal(r.id, '2171234');
  assert.equal(r.tab, 'ONS Showcase');
  assert.equal(r.rowName, 'Dew');
  const ons = s.tabs.schedule['ONS Showcase'];
  assert.deepEqual(ons[0], ['ONS', 'Date of Post', '', 'Link', 'G2G post']);
  assert.equal(ons[1][4], 2171234);
  assert.equal(ons[2][4], undefined, 'the other week is untouched');
  // the second showcase's tab, and a second save the same: nothing changes
  assert.equal(s.post(g2gBody({ kind: 'ops', date: '2026-12-09', value: '2000002' })).ok, true);
  assert.equal(s.tabs.schedule['OPS Showcase'][1][4], 2000002);
  assert.equal(s.post(g2gBody()).unchanged, true);
});

test('g2gid: a tab with no spare column is widened before the "G2G post" column is added', () => {
  const s = sandbox({ gridColumns: { 'OPS Showcase': 4 } });
  const r = s.post(g2gBody({ kind: 'ops', date: '2026-12-09', value: '2000002' }));
  assert.equal(r.ok, true, r.error);
  assert.equal(s.tabs.schedule['OPS Showcase'][0][4], 'G2G post');
  assert.equal(s.tabs.schedule['OPS Showcase'][1][4], 2000002);
});

test('g2gid: a different number already there is not replaced until the page asks again with replace', () => {
  const s = sandbox();
  s.post(g2gBody());
  const again = s.post(g2gBody({ value: '2199999' }));
  assert.equal(again.ok, false);
  assert.equal(again.needsReplace, true);
  assert.equal(again.existing, '2171234');
  assert.equal(s.tabs.schedule['ONS Showcase'][1][4], 2171234, 'nothing was written');
  const done = s.post(g2gBody({ value: '2199999', replace: true }));
  assert.equal(done.ok, true);
  assert.equal(s.tabs.schedule['ONS Showcase'][1][4], 2199999);
});

test('g2gid: a bad number, a date with no row, and no sign-in write nothing', () => {
  const s = sandbox();
  assert.match(s.post(g2gBody({ value: 'soon' })).error, /not a G2G post link or number/);
  assert.match(s.post(g2gBody({ date: '2026-12-22' })).error, /no row for/);
  assert.match(s.post(g2gBody({ kind: 'weddings' })).error, /no G2G post column/);
  assert.equal(s.post(g2gBody({ token: 'nope' })).signedOut, true);
  assert.deepEqual(s.tabs.schedule['ONS Showcase'][0], ['ONS', 'Date of Post', '', 'Link'], 'no column was added');
});

test('g2gid: a helper who signed in with WikiTree (not Azure) can save a number', () => {
  const s = sandbox({ signedIn: false });
  const me = s.post({ action: 'login', authcode: 'ok-Dodge-4214' });
  assert.equal(s.post(g2gBody({ token: me.token })).ok, true);
  assert.equal(s.tabs.schedule['ONS Showcase'][1][4], 2171234);
});

test('replies never contain the Trello secrets or a sign-in token other than the one just made, even in an error', () => {
  const s = sandbox();
  s.post(g2gBody());
  s.post(g2gBody({ value: 'soon' }));
  s.post({ action: 'data', token: 'nope' });
  for (const text of s.sent) for (const secret of Object.values(SECRETS)) assert.equal(text.includes(secret), false);
});

test('g2gid: saving a cemetery\'s G2G number marks its row Posted, and a second save changes nothing', () => {
  const s = sandbox();
  const r = s.post(g2gBody({ kind: 'cemeteries', date: '2026-12-11', value: '2171234' }));
  assert.equal(r.ok, true);
  assert.equal(r.statusPosted, true);
  const csh = s.tabs.schedule['Cemetery Showcase'];
  assert.equal(csh[0][8], 'G2G post');
  assert.equal(csh[1][8], 2171234);
  assert.equal(csh[1][6], 'Posted');
  assert.equal(csh[1][2], 'Mount Pleasant Cemetery, Toronto, Ontario', 'nothing else changed');
  assert.equal(s.post(g2gBody({ kind: 'cemeteries', date: '2026-12-11', value: '2171234' })).unchanged, true);
});

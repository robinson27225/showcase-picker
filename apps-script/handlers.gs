// Showcase Picker backend: the part that talks to Google Sheets, Trello, and the page.
//
// This file is the hand-written half. `npm run script` joins it to the shared logic (dates, regions, build, trello, assemble,
// writeplan) in ShowcasePicker.gs, which is the one file to paste into the Apps Script editor. Do not edit that file.
//
// What it does, and only this:
//   action "login"    the page passes on the one-time code WikiTree gave the browser; this script asks WikiTree who it is, checks the
//                     WikiTree ID against the list in js/team.js, and gives back a sign-in token (kept two hours).
//   action "logout"   cancels the sign-in token, so it cannot be used again.
//   action "ping"     checks the sign-in.
//   action "data"     returns the data the page uses, from a cache when it is under CACHE_SECONDS old.
//   action "refresh"  reads the sheets and Trello again and returns the fresh data.
//   action "g2gid"    saves the number of a showcase's G2G post in that showcase's own tab (the G2G page's save box).
//   action "pick"     with confirm false, says exactly what would be written; with confirm true, writes it. kind "closeout"
//                     marks the past Fridays of the Cemetery Showcase tab Posted.
// Every action except "login" needs the token from a login. Anyone can reach this web address, but a request is refused unless WikiTree
// has confirmed the sign-in and the WikiTree ID is on the list. The Trello key and the Trello token live in Script Properties
// (Project Settings in the editor), never in this file and never in the page.

var CONFIG = {
  version: '0.1.0',
  scheduleSheetId: '1WcUfFolHwh40y7JAATXSHD9LNJrp6zPOlJsvLGmZyKo',
  abbySheetId: '1QbYB2d9qGtN9JH2bEtFlANqG6TKkiB7paa1C1T2N7t4',
  abbyTab: 'Coordinated Feature Schedule',
  trelloBoard: 'Abd5naav',
  trelloLists: { nextUp: '#OnePlaceWednesday', done: 'Social Media Showcase' },
  timezone: 'America/Denver',
  dueHour: 9,
  cacheSeconds: 21600,
  cacheChunk: 30000,
  signedInSeconds: 7200, // two hours (Google keeps a cache entry six hours at most)
  wikiTreeApi: 'https://api.wikitree.com/api.php',
  wikiTreeAppId: 'showcasepicker',
};

// ------------------------------------------------------------------------------------------------------------ web app

function doGet() {
  return jsonOut({ ok: true, name: 'Showcase Picker backend', version: CONFIG.version });
}

function doPost(e) {
  var body;
  try {
    body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
  } catch (err) {
    return jsonOut({ ok: false, error: 'The request was not readable.' });
  }
  var reply;
  try {
    reply = handle(body);
  } catch (err) {
    reply = { ok: false, error: scrub(err && err.message ? err.message : String(err)) };
  }
  return jsonOut(reply);
}

function jsonOut(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

/** Keeps the secrets out of any message that is sent back. */
function scrub(text) {
  var props = PropertiesService.getScriptProperties();
  var out = String(text);
  ['TRELLO_KEY', 'TRELLO_TOKEN'].forEach(function (name) {
    var v = props.getProperty(name);
    if (v) out = out.split(v).join('(hidden)');
  });
  return out;
}

function handle(body) {
  if (body.action === 'login') return login(body);
  var denied = checkSignIn(body.token);
  if (denied) return denied;
  switch (body.action) {
    case 'logout':
      CacheService.getScriptCache().remove('in:' + body.token);
      return { ok: true };
    case 'ping':
      return { ok: true, version: CONFIG.version };
    case 'data':
      return dataReply(false);
    case 'refresh':
      return dataReply(true);
    case 'pick':
      return pick(body);
    case 'g2gid':
      return saveG2gId(body);
    default:
      return { ok: false, error: 'Unknown action.' };
  }
}

// ------------------------------------------------------------------------------------------------------------ signing in

/** Asks WikiTree (the same call the Tree Apps use) who a one-time sign-in code belongs to. */
function askWikiTree(params) {
  var payload = { appId: CONFIG.wikiTreeAppId };
  Object.keys(params).forEach(function (k) { payload[k] = params[k]; });
  var res = UrlFetchApp.fetch(CONFIG.wikiTreeApi, { method: 'post', payload: payload, muteHttpExceptions: true });
  if (res.getResponseCode() !== 200) throw new Error('WikiTree answered ' + res.getResponseCode());
  return JSON.parse(res.getContentText());
}

/** The page passes on the code WikiTree gave the browser, and WikiTree itself says whose it is, so a page cannot claim to be someone else. */
function login(body) {
  var authcode = String(body.authcode || '');
  if (!/^[\w.~%+\/=-]{4,500}$/.test(authcode)) return { ok: false, error: 'The WikiTree sign-in did not work. Please try again.', loginFailed: true };
  var answer;
  try {
    answer = askWikiTree({ action: 'clientLogin', authcode: authcode }).clientLogin || {};
  } catch (err) {
    return { ok: false, error: 'WikiTree did not answer. Please try signing in again in a minute.', loginFailed: true };
  }
  if (!/^success$/i.test(String(answer.result)) || !answer.username) return { ok: false, error: 'The WikiTree sign-in did not work. Please try again.', loginFailed: true };
  var id = String(answer.username);
  if (!onTeamList(id)) {
    return { ok: false, notTeam: true, error: 'You are signed in to WikiTree as ' + id + ', which is not on the Showcase Picker\'s list. If you are on the WikiTree Team or help with the showcases, ask Azure Robinson (Robinson-27225) to add you.' };
  }
  var token = Utilities.getUuid() + Utilities.getUuid();
  CacheService.getScriptCache().put('in:' + token, id, CONFIG.signedInSeconds);
  return { ok: true, token: token, id: id };
}

/** Returns a reply to send when the token is missing, unknown, expired, or its WikiTree ID has left the list; null when it is fine. */
function checkSignIn(token) {
  var id = /^[\w-]{20,100}$/.test(String(token || '')) ? CacheService.getScriptCache().get('in:' + token) : null;
  if (!id || !onTeamList(id)) return { ok: false, error: 'Please sign in with WikiTree again.', signedOut: true };
  return null;
}

// ------------------------------------------------------------------------------------------------------------ the data

function utcOffsetMinutes(ms) {
  var z = Utilities.formatDate(new Date(ms), CONFIG.timezone, 'Z'); // "-0700"
  var sign = z.charAt(0) === '-' ? -1 : 1;
  return sign * (Number(z.substr(1, 2)) * 60 + Number(z.substr(3, 2)));
}

function localDate(utcText) {
  return Utilities.formatDate(new Date(utcText), CONFIG.timezone, 'yyyy-MM-dd');
}

function tab(book, name, firstRow) {
  var sheet = book.getSheetByName(name);
  if (!sheet) throw new Error('The tab "' + name + '" was not found in the sheet.');
  var last = sheet.getLastRow();
  var cols = Math.max(sheet.getLastColumn(), 1);
  var from = firstRow || 1;
  if (last < from) return [];
  return sheet.getRange(from, 1, last - from + 1, cols).getDisplayValues();
}

function trelloGet(path, query) {
  var props = PropertiesService.getScriptProperties();
  var key = props.getProperty('TRELLO_KEY');
  var token = props.getProperty('TRELLO_TOKEN');
  if (!key || !token) throw new Error('The Trello key and token have not been set in the script (TRELLO_KEY and TRELLO_TOKEN under Script Properties).');
  var qs = Object.keys(query || {}).map(function (k) { return k + '=' + encodeURIComponent(query[k]); }).join('&');
  var res = UrlFetchApp.fetch('https://api.trello.com/1' + path + (qs ? '?' + qs : ''), {
    method: 'get',
    headers: { Authorization: 'OAuth oauth_consumer_key="' + key + '", oauth_token="' + token + '"' },
    muteHttpExceptions: true,
  });
  return trelloResult(res, path);
}

function trelloPut(path, form) {
  var props = PropertiesService.getScriptProperties();
  var key = props.getProperty('TRELLO_KEY');
  var token = props.getProperty('TRELLO_TOKEN');
  if (!key || !token) throw new Error('The Trello key and token have not been set in the script (TRELLO_KEY and TRELLO_TOKEN under Script Properties).');
  var res = UrlFetchApp.fetch('https://api.trello.com/1' + path, {
    method: 'put',
    headers: { Authorization: 'OAuth oauth_consumer_key="' + key + '", oauth_token="' + token + '"' },
    payload: form,
    muteHttpExceptions: true,
  });
  return trelloResult(res, path);
}

function trelloResult(res, path) {
  var code = res.getResponseCode();
  var text = res.getContentText();
  if (code === 401 || code === 403) throw new Error('Trello refused the key or token (HTTP ' + code + '). Check TRELLO_KEY and TRELLO_TOKEN, and that the token allows read and write.');
  if (code < 200 || code >= 300) throw new Error('Trello answered HTTP ' + code + ' for ' + path.split('?')[0] + '.');
  try {
    return JSON.parse(text);
  } catch (err) {
    throw new Error('Trello sent something that was not readable for ' + path.split('?')[0] + '.');
  }
}

/**
 * The open cards of the two lists the page uses, read list by list. (The board's own card list stops at 1000 cards and the
 * board is near that, so reading it whole could silently leave cards out.)
 */
function readTrelloCards(lists) {
  var cards = [];
  Object.keys(CONFIG.trelloLists).forEach(function (key) {
    var name = CONFIG.trelloLists[key].toLowerCase();
    var list = lists.filter(function (l) { return String(l.name).toLowerCase() === name; })[0];
    if (!list) return;
    var found = trelloGet('/lists/' + list.id + '/cards', { filter: 'open', fields: 'name,due,desc,idList,pos' });
    if (found.length >= 1000) throw new Error('The Trello list "' + list.name + '" has 1000 or more cards, which is more than the script can read in one go.');
    cards = cards.concat(found);
  });
  return cards;
}

/** The places on the Trello board, as buildOps() reads them. */
function readTrello(capturedAt) {
  var lists = trelloGet('/boards/' + CONFIG.trelloBoard + '/lists', { filter: 'open', fields: 'name' });
  return {
    json: trelloRaw({ boardLists: lists, boardCards: readTrelloCards(lists), names: CONFIG.trelloLists, localDate: localDate }),
    source: 'Trello board One Place Studies - Studies',
    capturedAt: capturedAt,
  };
}

function readSheets(capturedAt) {
  var book = SpreadsheetApp.openById(CONFIG.scheduleSheetId);
  var abby = SpreadsheetApp.openById(CONFIG.abbySheetId);
  var from = function (name, source, rows) { return { values: rows, source: source || name, capturedAt: capturedAt }; };
  return {
    projects: from('Project Showcase', 'Social Media Post Schedule / Project Showcase', tab(book, 'Project Showcase')),
    upcoming: from('Upcoming', 'Social Media Post Schedule / Upcoming', tab(book, 'Upcoming')),
    onsProfiles: from('ONS Profiles', 'Social Media Post Schedule / ONS Profiles', tab(book, 'ONS Profiles')),
    onsShowcase: from('ONS Showcase', 'Social Media Post Schedule / ONS Showcase', tab(book, 'ONS Showcase')),
    cemShowcase: from('Cemetery Showcase', 'Social Media Post Schedule / Cemetery Showcase', tab(book, 'Cemetery Showcase')),
    cemCandidates: from('Cemetery Candidates', 'Social Media Post Schedule / Cemetery Candidates', tab(book, 'Cemetery Candidates')),
    themes: from(CONFIG.abbyTab, "Abby's Coordinated Feature Schedule / " + CONFIG.abbyTab, tab(abby, CONFIG.abbyTab, 3)),
  };
}

/**
 * WikiTree+'s One Place Study locations, for the continent of a study the word lists do not know. It is a function from a place
 * key to { location, lat, lon } that downloads the file (about 0.6 MB) the first time it is asked, and never when every continent
 * is already known. If WikiTree+ does not answer, `error` is set and buildOps() reports it as one data warning.
 */
function placePlusInfo() {
  var index = null;
  var lookup = function (key) {
    if (index === null) {
      try {
        var res = UrlFetchApp.fetch('https://plus.wikitree.com/Categories/CIBOnePlaceStudy.json?appID=showcasepicker', { muteHttpExceptions: true });
        if (res.getResponseCode() !== 200) throw new Error('HTTP ' + res.getResponseCode());
        index = placeIndexFromGeoJson(JSON.parse(res.getContentText()));
      } catch (err) {
        index = {};
        lookup.error = String(err && err.message ? err.message : err);
      }
    }
    return index[key] || null;
  };
  return lookup;
}

function buildData() {
  var now = new Date().toISOString();
  var data = assemble(readSheets(now), readTrello(now), now, placePlusInfo());
  data.generatedAt = now;
  data.live = { version: CONFIG.version };
  return data;
}

// The cache holds at most about 100 KB a value, so the data is stored in pieces.
function cachePut(text) {
  var cache = CacheService.getScriptCache();
  var parts = {};
  var n = 0;
  for (var i = 0; i < text.length; i += CONFIG.cacheChunk) parts['data:' + n++] = text.substr(i, CONFIG.cacheChunk);
  parts['data:count'] = String(n);
  cache.putAll(parts, CONFIG.cacheSeconds);
}

function cacheGet() {
  var cache = CacheService.getScriptCache();
  var n = Number(cache.get('data:count') || 0);
  if (!n) return null;
  var keys = [];
  for (var i = 0; i < n; i++) keys.push('data:' + i);
  var parts = cache.getAll(keys);
  var out = '';
  for (var j = 0; j < n; j++) {
    if (parts['data:' + j] == null) return null; // a piece expired: read again
    out += parts['data:' + j];
  }
  return out;
}

function cacheClear() {
  var cache = CacheService.getScriptCache();
  var n = Number(cache.get('data:count') || 0);
  var keys = ['data:count'];
  for (var i = 0; i < n; i++) keys.push('data:' + i);
  cache.removeAll(keys);
}

function dataReply(force) {
  if (!force) {
    var cached = cacheGet();
    if (cached) return { ok: true, cached: true, data: JSON.parse(cached) };
  }
  var data = buildData();
  try {
    cachePut(JSON.stringify(data));
  } catch (err) {
    /* too big to cache: the data is still returned */
  }
  return { ok: true, cached: false, data: data };
}

// ------------------------------------------------------------------------------------------------------------ picks

function profileSurnames(book) {
  var rows = tab(book, 'ONS Profiles');
  var set = {};
  for (var i = 1; i < rows.length; i++) if (rows[i][0]) set[nameKey(rows[i][0])] = true;
  return { has: function (key) { return !!set[key]; } };
}

/** What a pick would write, from the live sheet and board. Never writes. */
function planPick(body) {
  var kind = body.kind;
  var iso = String(body.date || '');
  var book = SpreadsheetApp.openById(CONFIG.scheduleSheetId);
  if (kind === 'ons') return planOns({ table: tab(book, 'ONS Showcase'), iso: iso, name: body.name, profileSurnames: profileSurnames(book) });
  if (kind === 'cemeteries') return planCemetery({ table: tab(book, 'Cemetery Showcase'), iso: iso, name: body.name, profiles: body.profiles, region: body.region });
  if (kind === 'closeout') return planPastWeeks({ table: tab(book, 'Cemetery Showcase'), todayISO: Utilities.formatDate(new Date(), CONFIG.timezone, 'yyyy-MM-dd') });
  if (kind === 'projects') return planProject({ table: tab(book, 'Project Showcase'), iso: iso, name: body.name });
  if (kind === 'ops') {
    var trello = readTrello(new Date().toISOString());
    return planOps({ places: buildOps(trello.json).places, iso: iso, name: body.name, cardId: body.cardId, replaceOther: body.replaceOther === true, hour: CONFIG.dueHour, offsetMinutesAt: utcOffsetMinutes });
  }
  return { ok: false, error: 'Unknown kind of pick.', changes: [], conflicts: [], notes: [] };
}

function applyChange(change) {
  if (change.type === 'trello') {
    trelloPut('/cards/' + encodeURIComponent(change.cardId), { due: change.due == null ? 'null' : change.due });
    return { label: change.label, from: change.from, to: change.to };
  }
  var sheet = SpreadsheetApp.openById(CONFIG.scheduleSheetId).getSheetByName(change.sheet);
  // A tab can end at its last used column, and a cell past that edge cannot be written, so the tab is widened first.
  var column = change.cell.replace(/[0-9]+$/, '').split('').reduce(function (n, letter) { return n * 26 + letter.charCodeAt(0) - 64; }, 0);
  var width = sheet.getMaxColumns();
  if (column > width) sheet.insertColumnsAfter(width, column - width);
  var cell = sheet.getRange(change.cell);
  cell.setValue(change.value);
  SpreadsheetApp.flush();
  return { label: change.label, from: change.from, to: change.to, after: cell.getDisplayValue() };
}

function pick(body) {
  var plan = planPick(body);
  var key = planKey(plan.changes);
  var shown = {
    ok: plan.ok, error: plan.error, changes: plan.changes.map(describeChange), conflicts: plan.conflicts, notes: plan.notes, planKey: key,
  };
  if (!plan.ok) return shown;
  if (body.confirm !== true) return Object.assign({ dryRun: true }, shown);
  if (plan.conflicts.length) return Object.assign({}, shown, { ok: false, error: 'Something else already holds that date. Nothing was written.' });
  if (body.expect !== key) return Object.assign({}, shown, { ok: false, error: 'The sheet or the board changed after you looked, so nothing was written. Look at it again and confirm.' });
  if (!plan.changes.length) return Object.assign({ applied: [] }, shown);
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  var applied;
  try {
    applied = plan.changes.map(applyChange);
  } finally {
    lock.releaseLock();
  }
  cacheClear();
  var reply = { ok: true, applied: applied, notes: plan.notes };
  try {
    reply.data = dataReply(true).data;
  } catch (err) {
    reply.refreshError = scrub(err && err.message ? err.message : String(err));
  }
  return reply;
}

/**
 * Saves a G2G post number in the showcase's own tab. One step (no separate confirmation): the person pressed Save on purpose.
 * A different number already there is not replaced unless the page asks again with replace true (needsReplace says so).
 */
function saveG2gId(body) {
  var spec = G2G_TABS[body.kind];
  if (!spec) return { ok: false, error: 'There is no G2G post column for that showcase.' };
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var book = SpreadsheetApp.openById(CONFIG.scheduleSheetId);
    var plan = planG2gId({ table: tab(book, spec.tab), kind: body.kind, iso: String(body.date || ''), value: body.value, replace: body.replace === true });
    if (!plan.ok) return { ok: false, error: plan.error };
    if (plan.conflicts.length) return { ok: false, needsReplace: true, existing: plan.existing, id: plan.id, error: plan.conflicts[0].message };
    var applied = plan.changes.map(applyChange);
    return { ok: true, id: plan.id, tab: plan.tab, rowName: plan.rowName, unchanged: plan.changes.length === 0, numberChanged: plan.numberChanged, statusPosted: plan.statusPosted, applied: applied, notes: plan.notes };
  } finally {
    lock.releaseLock();
  }
}

function describeChange(change) {
  return { label: change.label, from: change.from, to: change.to };
}

// ------------------------------------------------------------------------------------------------------------ first run

/**
 * Run this once from the editor (pick checkSetup, press Run). Google asks for the permissions the script needs the first
 * time, and then the execution log says what the script can see: which properties are set (never their values), whether
 * every tab is found, and whether Trello answers. It never writes anything.
 */
function checkSetup() {
  var props = PropertiesService.getScriptProperties();
  ['TRELLO_KEY', 'TRELLO_TOKEN'].forEach(function (name) {
    Logger.log(name + ': ' + (props.getProperty(name) ? 'set' : 'MISSING (add it under Project Settings, Script Properties)'));
  });
  var listed = Object.keys(WIKITREE_TEAM).length + Object.keys(SHOWCASE_HELPERS).length;
  Logger.log('Sign-in list (js/team.js): ' + listed + ' WikiTree IDs');
  try {
    Logger.log('WikiTree answers this script: ' + (askWikiTree({ action: 'clientLogin', authcode: 'test' }).clientLogin ? 'yes' : 'no'));
  } catch (err) {
    Logger.log('WikiTree answers this script: NO (' + scrub(err && err.message ? err.message : String(err)) + ')');
  }
  var look = function (book, label, names) {
    names.forEach(function (name) {
      var sheet = book.getSheetByName(name);
      Logger.log(label + ' tab "' + name + '": ' + (sheet ? sheet.getLastRow() + ' rows' : 'NOT FOUND'));
    });
  };
  look(SpreadsheetApp.openById(CONFIG.scheduleSheetId), 'Social Media Post Schedule', ['Project Showcase', 'Upcoming', 'ONS Profiles', 'ONS Showcase', 'OPS Showcase', 'Cemetery Showcase', 'Cemetery Candidates']);
  look(SpreadsheetApp.openById(CONFIG.abbySheetId), "Abby's schedule", [CONFIG.abbyTab]);
  try {
    var lists = trelloGet('/boards/' + CONFIG.trelloBoard + '/lists', { filter: 'open', fields: 'name' });
    Logger.log('Trello: ' + lists.length + ' lists on the board.');
    var cards = readTrelloCards(lists);
    Object.keys(CONFIG.trelloLists).forEach(function (key) {
      var list = lists.filter(function (l) { return String(l.name).toLowerCase() === CONFIG.trelloLists[key].toLowerCase(); })[0];
      var count = list ? cards.filter(function (c) { return c.idList === list.id; }).length : 0;
      Logger.log('Trello list "' + CONFIG.trelloLists[key] + '": ' + (list ? 'found, ' + count + ' open cards' : 'NOT FOUND'));
    });
  } catch (err) {
    Logger.log('Trello: ' + scrub(err && err.message ? err.message : String(err)));
  }
  Logger.log('Due dates are set for ' + CONFIG.dueHour + ':00 in ' + CONFIG.timezone + '. Check: Wed 9 Dec 2026 becomes ' + localToUtcIso('2026-12-09', CONFIG.dueHour, utcOffsetMinutes) + ' (UTC).');
}

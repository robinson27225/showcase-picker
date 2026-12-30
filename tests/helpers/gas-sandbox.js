// Stand-ins for Google's services (a small spreadsheet, a small Trello board, a cache that enforces the 100 KB value limit,
// script properties) around the real apps-script/ShowcasePicker.gs. Used by tests/backend.test.js and tools/stub-backend.mjs.
// The data here is made up. Nothing in it is read from Azure's sheets or board.

import vm from 'node:vm';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';

export const SECRETS = { TRELLO_KEY: 'key-abc123', TRELLO_TOKEN: 'token-xyz789' };
// A sign-in token the sandbox already holds, for Robinson-27225, so most tests need not log in first. The stand-in WikiTree (below) turns the
// one-time code "ok-<WikiTree ID>" into that WikiTree ID; any other code is refused, as WikiTree refuses a code it did not make.
export const TOKEN = 'test-token-0123456789abcdef0123456789';

function offsetOf(zone, ms) {
  const part = new Intl.DateTimeFormat('en-US', { timeZone: zone, timeZoneName: 'longOffset' }).formatToParts(new Date(ms)).find((p) => p.type === 'timeZoneName').value;
  const m = /GMT([+-])(\d\d):(\d\d)/.exec(part);
  return m ? `${m[1]}${m[2]}${m[3]}` : '+0000';
}

export const fixtureTabs = () => ({
  schedule: {
    'Project Showcase': [
      ['Type', 'Project', 'Post Week', 'Image', '', 'Members', 'Year Started'],
      ['Functional', 'Bloggers', 46359, '', '', '133', '2017'],
      ['Geographic', 'Portugal', 46366, '', '', '90', '2010'],
      ['Geographic', 'Ireland', 43831, '', '', '400', '2009'],
    ],
    Upcoming: [['Thursday (PSH)', 'PSH pick'], ['12/3/2026', 'Bloggers'], ['12/10/2026', 'Portugal'], ['12/17/2026', '(open)']],
    'ONS Profiles': [['Surname', 'Profiles on WikiTree', 'Last posted', 'Next scheduled', 'Genealogy page'], ['Dew', '100', '', '12/8/2026', ''], ['Reilly', '200', '', '12/15/2026', ''], ['Van Orden', '50', '', '', '']],
    'ONS Showcase': [['ONS', 'Date of Post', '', 'Link'], ['Dew', '2026-12-08'], ['Reilly', '2026-12-15']],
    'OPS Showcase': [['Study', 'Date of Post', 'Study Space page', 'Notes'], ['Porto, Norte', '20261209', 'Porto, Norte One Place Study', ''], ['', '20261216', '', '']],
    'Cemetery Showcase': [
      ['Post date (Fri)', 'Region (rotation)', 'Cemetery category name', 'Category link', 'Profiles', 'Theme match?', 'Status', 'Notes'],
      ['Fri 12/11/2026', 'North America, Cemeteries', 'Mount Pleasant Cemetery, Toronto, Ontario', 'https://x', 3167, '', 'Proposed', ''],
    ],
    'Cemetery Candidates': [['Region', 'Cemetery category name', 'Profiles', 'Category link'], ['North America', 'Mount Pleasant Cemetery, Toronto, Ontario', '3,167', ''], ['Europe', 'Belfast City Cemetery, Belfast, Antrim', '2,120', '']],
  },
  abby: {
    'Coordinated Feature Schedule': [
      ['A note row'],
      ['Newsletter', 'Week of Feature', 'CC theme', 'Project sponsor', 'QotW'],
      ['December 2, 2026', '2026 Dec 07-13', 'Portugal', 'Portugal', 'Which port did your family leave from?'],
    ],
  },
  trello: {
    lists: [{ id: 'L1', name: '#OnePlaceWednesday' }, { id: 'L2', name: 'Social Media Showcase' }],
    cards: [
      { id: 'a1', name: 'This list is for the automation rule that selects the Social Media Showcase study from the list Studies', due: null, desc: '', idList: 'L1', pos: 1 },
      { id: 'a2', name: 'Porto, Norte', due: null, desc: 'https://www.wikitree.com/wiki/Space:Porto%2C_Portugal_One_Place_Study', idList: 'L1', pos: 2 },
      { id: 'a3', name: 'Perth, Ontario', due: '2026-12-16T16:00:00.000Z', desc: 'https://www.wikitree.com/wiki/Space:Perth,_Ontario_One_Place_Study', idList: 'L1', pos: 3 },
      { id: 'a4', name: 'Kilmarnock, Ayrshire', due: null, desc: 'https://www.wikitree.com/wiki/Space:Kilmarnock,_Ayrshire_One_Place_Study', idList: 'L1', pos: 4 },
      { id: 'b1', name: 'Dunedin', due: '2026-12-02T16:00:00.000Z', desc: 'https://www.wikitree.com/wiki/Space:Dunedin,_Otago_One_Place_Study', idList: 'L2', pos: 1 },
    ],
  },
});

/** A fresh sandbox with the stand-in services. Returns the pieces the tests look at. */
// What WikiTree+ answers for the One Place Study locations (a small slice of CIBOnePlaceStudy.json).
export const PLUS_PLACES = {
  features: [
    { properties: { Default: { Category: 'Porto, Norte One Place Study', location: 'Porto, Portugal' } }, geometry: { coordinates: [-8.61, 41.15, 1] } },
    { properties: { Default: { Category: 'Kilmarnock, Ayrshire One Place Study', location: 'Kilmarnock, Ayrshire' } }, geometry: { coordinates: [-4.5, 55.6, 1] } },
  ],
};

export function sandbox({ props = SECRETS, tabs = fixtureTabs(), trelloStatus = 200, plusStatus = 200, plusJson = PLUS_PLACES, signedIn = true, gridColumns = {} } = {}) {
  const calls = { trello: [], fetch: 0, plus: [], wikitree: [] };
  const logs = [];
  const cacheStore = new Map();
  const cacheSeconds = new Map(); // how long each entry was asked to be kept (the stand-in never expires one)
  if (signedIn) cacheStore.set(`in:${TOKEN}`, 'Robinson-27225');
  const cacheLimit = (value) => {
    if (String(value).length > 100000) throw new Error('Argument too large: value');
  };
  const widths = { ...gridColumns };
  const sheetOf = (rows, name) => {
    const display = (value, header) => {
      if (typeof value !== 'number') return String(value);
      if (header === 'Post Week') {
        const d = new Date(Date.UTC(1899, 11, 30) + value * 86400000);
        return `${d.getUTCMonth() + 1}/${d.getUTCDate()}/${d.getUTCFullYear()}`;
      }
      return value.toLocaleString('en-US');
    };
    const cell = (r, c) => ({
      setValue: (v) => {
        while (rows.length < r) rows.push([]);
        while (rows[r - 1].length < c) rows[r - 1].push('');
        rows[r - 1][c - 1] = v;
      },
      getDisplayValue: () => display((rows[r - 1] || [])[c - 1] ?? '', String((rows[0] || [])[c - 1])),
    });
    const width = () => widths[name] ?? Math.max(26, ...rows.map((r) => r.length));
    return {
      getMaxColumns: width,
      insertColumnsAfter: (after, count) => { widths[name] = width() + count; },
      getLastRow: () => rows.length,
      getLastColumn: () => Math.max(1, ...rows.map((r) => r.length)),
      getRange(a, b, c, d) {
        if (typeof a === 'string') {
          const m = /^([A-Z]+)(\d+)$/.exec(a);
          const col = [...m[1]].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0);
          if (col > width()) throw new Error('The coordinates of the range are outside the dimensions of the sheet.');
          return cell(Number(m[2]), col);
        }
        return {
          getDisplayValues: () => Array.from({ length: c }, (_, i) => Array.from({ length: d }, (__, j) => display((rows[a - 1 + i] || [])[b - 1 + j] ?? '', String((rows[0] || [])[b - 1 + j])))),
        };
      },
    };
  };
  const book = (tableSet) => ({ getSheetByName: (name) => (tableSet[name] ? sheetOf(tableSet[name], name) : null) });
  const books = { 'sheet-schedule': tabs.schedule, 'sheet-abby': tabs.abby };

  const ctx = vm.createContext({
    SpreadsheetApp: { openById: (id) => book(books[id === '1WcUfFolHwh40y7JAATXSHD9LNJrp6zPOlJsvLGmZyKo' ? 'sheet-schedule' : 'sheet-abby']), flush() {} },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => props[k] ?? null }) },
    CacheService: {
      getScriptCache: () => ({
        get: (k) => (cacheStore.has(k) ? cacheStore.get(k) : null),
        getAll: (keys) => Object.fromEntries(keys.filter((k) => cacheStore.has(k)).map((k) => [k, cacheStore.get(k)])),
        put: (k, v, seconds) => { cacheLimit(v); cacheStore.set(k, String(v)); cacheSeconds.set(k, seconds); },
        putAll: (obj) => Object.entries(obj).forEach(([k, v]) => { cacheLimit(v); cacheStore.set(k, String(v)); }),
        remove: (k) => cacheStore.delete(k),
        removeAll: (keys) => keys.forEach((k) => cacheStore.delete(k)),
      }),
    },
    Logger: { log: (line) => logs.push(String(line)) },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: (text) => ({ text, setMimeType() { return this; } }) },
    Utilities: {
      getUuid: () => randomUUID(),
      formatDate: (date, zone, pattern) => {
        if (pattern === 'Z') return offsetOf(zone, date.getTime());
        const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(date).map((x) => [x.type, x.value]));
        return `${p.year}-${p.month}-${p.day}`;
      },
    },
    UrlFetchApp: {
      fetch: (url, opts) => {
        if (new URL(url).host === 'api.wikitree.com') {
          calls.wikitree.push(opts.payload);
          const m = /^ok-(.+)$/.exec(String(opts.payload.authcode));
          const answer = m ? { clientLogin: { result: 'Success', username: m[1], userid: '1' } } : { clientLogin: { result: 'Fail' } };
          return { getResponseCode: () => 200, getContentText: () => JSON.stringify(answer) };
        }
        if (new URL(url).host === 'plus.wikitree.com') {
          calls.plus.push(url);
          return { getResponseCode: () => plusStatus, getContentText: () => (plusStatus === 200 ? JSON.stringify(plusJson) : 'busy') };
        }
        calls.fetch += 1;
        calls.trello.push({ url, opts });
        const respond = (code, body) => ({ getResponseCode: () => code, getContentText: () => JSON.stringify(body) });
        if (trelloStatus !== 200) return respond(trelloStatus, { message: 'nope' });
        const path = new URL(url).pathname;
        if (opts.method === 'put') {
          const id = decodeURIComponent(path.split('/').pop());
          const card = tabs.trello.cards.find((c) => c.id === id);
          if (!card) return respond(404, {});
          card.due = opts.payload.due === 'null' ? null : opts.payload.due;
          return respond(200, card);
        }
        if (path.endsWith('/lists')) return respond(200, tabs.trello.lists);
        const listCards = /\/lists\/([^/]+)\/cards$/.exec(path);
        if (listCards) return respond(200, tabs.trello.cards.filter((c) => c.idList === listCards[1]));
        if (path.endsWith('/cards/open')) return respond(404, {}); // the whole-board list is no longer used
        return respond(404, {});
      },
    },
  });
  vm.runInContext(readFileSync(new URL('../../apps-script/ShowcasePicker.gs', import.meta.url), 'utf8'), ctx);

  const sent = [];
  const postRaw = (text) => {
    const out = ctx.doPost({ postData: { contents: text } });
    sent.push(out.text);
    return out.text;
  };
  const post = (body) => JSON.parse(postRaw(JSON.stringify(body)));
  return { post, postRaw, calls, tabs, cacheStore, cacheSeconds, sent, logs, run: (name) => ctx[name]() };
}


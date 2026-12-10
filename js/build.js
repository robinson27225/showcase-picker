// Turns the raw sheet rows (as the sheet connector returns them: a list of rows, each a list of cell texts) into the
// clean data the page uses. Used by tools/export.mjs and tested in tests/build.test.js. No dates relative to "today"
// are worked out here, so a data file never goes out of date by itself; the page does that part (js/model.js).

import { normalizeDate, parseWeekOfFeature, weekdayOf } from './dates.js';
import { continentFromPoint, continentOf, placeFromLink, placeKey } from './regions.js';

/** Cell or card text as trimmed text; null and undefined become "". */
export const clean = (v) => (v == null ? '' : String(v).trim());

/** "3,167" or "2938" or 3167 to a whole number, otherwise null. */
export function parseCount(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? Math.round(v) : null;
  const s = clean(v).replace(/,/g, '');
  return /^\d+$/.test(s) ? Number(s) : null;
}

/** The name as the sheets and WikiTree spell it in a link: spaces become underscores. */
export const underscored = (name) => clean(name).replace(/\s+/g, '_');

/** The name as people read it. */
export const spaced = (name) => clean(name).replace(/_/g, ' ').replace(/\s+/g, ' ');

/** A key for matching the same name across tabs: case, spaces and underscores do not matter. */
export const nameKey = (name) => spaced(name).toLowerCase();

function headerIndex(headers, name) {
  return headers.findIndex((h) => clean(h).toLowerCase() === name.toLowerCase());
}

function layout(table, tab, wanted, warnings) {
  const headers = (table[0] || []).map(clean);
  const idx = {};
  for (const [key, header] of Object.entries(wanted)) {
    idx[key] = headerIndex(headers, header);
    if (idx[key] < 0) warnings.push({ tab, message: `The column "${header}" was not found in the first row, so its values are left out.` });
  }
  return idx;
}

const at = (row, i) => (i >= 0 ? clean(row[i]) : '');

/** What the Image cell of the Project Showcase tab holds: a WikiTree image file, a template, nothing, or something odd. */
export function classifyImage(value) {
  const v = clean(value);
  if (!v) return { kind: 'none', value: '' };
  if (/^\{\{.+\}\}$/.test(v)) return { kind: 'template', value: v };
  if (/\.(png|jpe?g|gif|webp|svg)$/i.test(v)) return { kind: 'file', value: v };
  return { kind: 'odd', value: v };
}

const isYes = (v) => /^(yes|y|true|x|1)$/i.test(clean(v));

/** A free space page (Space: instead of Project:) is not a project. Marked "Yes" in the Free space column, or its link is a Space: page. */
export function isFreeSpace(flag, link) {
  return isYes(flag) || /\/wiki\/Space:/i.test(clean(link));
}

/** Project Showcase tab, plus the "Upcoming" tab for the Thursday slots. */
export function buildProjects(showcaseTable, upcomingTable = []) {
  const warnings = [];
  const tab = 'Project Showcase';
  const idx = layout(showcaseTable, tab, { type: 'Type', project: 'Project', week: 'Post Week', image: 'Image', members: 'Members', year: 'Year Started' }, warnings);
  // The link column has no heading: it is the one right after Image.
  const urlIdx = idx.image >= 0 ? idx.image + 1 : -1;
  // Optional columns, so no warning when missing: "Free space" (a Space: page, not a project; the link is checked too) and
  // "Retired" (a project that has closed). Both are still listed, flagged, because one is sometimes the week's feature.
  const freeIdx = headerIndex((showcaseTable[0] || []).map(clean), 'Free space');
  const retiredIdx = headerIndex((showcaseTable[0] || []).map(clean), 'Retired');
  // More optional columns for the G2G post: "Alt text" (what the project's logo shows), "Join line" (the project page's own
  // sentence about its G2G welcome post, as Markdown), and "G2G tag" (the tag its page tells members to follow).
  const headerRow = (showcaseTable[0] || []).map(clean);
  const altIdx = headerIndex(headerRow, 'Alt text');
  const joinIdx = headerIndex(headerRow, 'Join line');
  const tagIdx = headerIndex(headerRow, 'G2G tag');
  const seen = new Set();
  const projects = [];
  showcaseTable.slice(1).forEach((row, i) => {
    const name = at(row, idx.project);
    if (!name) return;
    const key = nameKey(name);
    if (seen.has(key)) {
      warnings.push({ tab, row: i + 2, message: `${spaced(name)} is listed more than once.` });
      return;
    }
    seen.add(key);
    const weekText = at(row, idx.week);
    const lastFeatured = normalizeDate(weekText);
    if (weekText && !lastFeatured) warnings.push({ tab, row: i + 2, message: `${spaced(name)}: "${weekText}" is not a date.` });
    const image = classifyImage(at(row, idx.image));
    if (image.kind === 'odd') warnings.push({ tab, row: i + 2, message: `${spaced(name)}: the Image cell holds "${image.value}", which is not an image file name.` });
    projects.push({
      name,
      display: spaced(name),
      type: at(row, idx.type),
      lastFeatured,
      image,
      url: at(row, urlIdx) || `https://www.wikitree.com/wiki/Project:${underscored(name)}`,
      freeSpace: isFreeSpace(at(row, freeIdx), at(row, urlIdx)),
      retired: isYes(at(row, retiredIdx)),
      alt: at(row, altIdx),
      joinLine: at(row, joinIdx),
      g2gTag: at(row, tagIdx),
      members: parseCount(at(row, idx.members)),
      yearStarted: parseCount(at(row, idx.year)),
    });
  });

  // Thursday slots: Azure's own picks, from the Upcoming tab.
  const slots = [];
  const uwarn = [];
  const uidx = layout(upcomingTable, 'Upcoming', { thursday: 'Thursday (PSH)', pick: 'PSH pick' }, uwarn);
  warnings.push(...uwarn);
  upcomingTable.slice(1).forEach((row, i) => {
    const raw = at(row, uidx.thursday);
    const pick = at(row, uidx.pick);
    if (!raw && !pick) return;
    const date = normalizeDate(raw);
    if (!date) {
      if (raw) warnings.push({ tab: 'Upcoming', row: i + 2, message: `"${raw}" in the Thursday (PSH) column is not a date.` });
      return;
    }
    if (weekdayOf(date) !== 4) warnings.push({ tab: 'Upcoming', row: i + 2, message: `${raw} is not a Thursday, so that slot is left out.` });
    else slots.push({ date, pick: pick === '(open)' ? '' : pick, open: !pick || pick === '(open)' });
  });
  slots.sort((a, b) => a.date.localeCompare(b.date));
  return { projects, slots, warnings };
}

/**
 * ONS Profiles (surname, profile count, last posted, next scheduled) and, when given, ONS Showcase (surname, date of
 * post). Every date found for a surname is kept in `dates`; the page works out "last posted" and "next scheduled".
 */
export function buildOns(profilesTable, showcaseTable = []) {
  const warnings = [];
  const pw = [];
  const pidx = layout(profilesTable, 'ONS Profiles', { surname: 'Surname', profiles: 'Profiles on WikiTree', last: 'Last posted', next: 'Next scheduled' }, pw);
  warnings.push(...pw);
  const byKey = new Map();
  const get = (surname) => {
    const key = nameKey(surname);
    if (!byKey.has(key)) byKey.set(key, { surname: spaced(surname), profiles: null, dates: new Set() });
    return byKey.get(key);
  };
  profilesTable.slice(1).forEach((row, i) => {
    const surname = at(row, pidx.surname);
    if (!surname) return;
    const study = get(surname);
    study.profiles = parseCount(at(row, pidx.profiles));
    for (const col of ['last', 'next']) {
      const raw = at(row, pidx[col]);
      const iso = normalizeDate(raw);
      if (iso) study.dates.add(iso);
      else if (raw) warnings.push({ tab: 'ONS Profiles', row: i + 2, message: `${study.surname}: "${raw}" is not a date.` });
    }
  });
  if (showcaseTable.length) {
    const sw = [];
    const sidx = layout(showcaseTable, 'ONS Showcase', { surname: 'ONS', date: 'Date of Post' }, sw);
    warnings.push(...sw);
    showcaseTable.slice(1).forEach((row, i) => {
      const surname = at(row, sidx.surname);
      const raw = row[sidx.date];
      if (!surname) return;
      const iso = normalizeDate(raw);
      if (iso) get(surname).dates.add(iso);
      else if (clean(raw)) warnings.push({ tab: 'ONS Showcase', row: i + 2, message: `${spaced(surname)}: "${clean(raw)}" is not a date.` });
    });
  }
  const studies = [...byKey.values()]
    .map((s) => ({
      surname: s.surname,
      profiles: s.profiles,
      dates: [...s.dates].sort(),
      url: `https://www.wikitree.com/genealogy/${underscored(s.surname)}`,
    }))
    .sort((a, b) => a.surname.localeCompare(b.surname));
  for (const s of studies) {
    if (s.profiles === 0) warnings.push({ tab: 'ONS Profiles', message: `${s.surname} has 0 profiles${s.dates.length ? ' but has dates in the schedule' : ''}.` });
    if (s.profiles == null) warnings.push({ tab: 'ONS Profiles', message: `${s.surname} has no profile count.` });
  }
  return { studies, warnings };
}

/** A continent from WikiTree+'s record of the study's category: the words of its location, then its coordinates. "" when neither helps. */
function continentFromInfo(placeInfo, ...names) {
  for (const n of names) {
    const key = placeKey(n);
    if (!key) continue;
    const info = typeof placeInfo === 'function' ? placeInfo(key) : placeInfo[key];
    if (!info) continue;
    const c = continentOf(info.location) || continentFromPoint(info.lat, info.lon);
    if (c) return c;
  }
  return '';
}

/**
 * The Trello board "One Place Studies - Studies". Each list holds cards, either as plain names or as objects:
 * { id, name, due, link, continent }. `id` is the Trello card id (the backend needs it to set a due date). `due` is the card's due date as a local date (yyyy-mm-dd): on a done card it is the
 * Wednesday the study was featured, and on a next-up card it is the Wednesday it has been picked for. `link` is the
 * Space page link from the card description (preferred, since the card name is often only part of the place name).
 * `continent` can be set by the refresh task; otherwise it is worked out from the place (js/regions.js).
 *
 * `placeInfo` (optional) is WikiTree+'s data for One Place Study categories: an object, or a function, from a place key
 * (placeKey() in regions.js) to { location, lat, lon } or null. It is asked for every place whose card gives no continent, before the
 * word lists. A function may carry an `error` text, which becomes one data warning.
 */
export function buildOps(raw, placeInfo = null) {
  const warnings = [];
  const lists = (raw && raw.lists) || {};
  const places = [];
  const seen = new Set();
  const note = /^this list is for/i;
  for (const [status, key] of [['next-up', 'nextUp'], ['done', 'done']]) {
    const list = lists[key];
    if (!list) {
      warnings.push({ tab: 'Trello', message: `The ${key} list is missing from the Trello export.` });
      continue;
    }
    if (list.complete === false) warnings.push({ tab: 'Trello', message: `Only the first ${list.cards.length} cards of "${list.name}" were read.` });
    let position = 0;
    for (const card of list.cards || []) {
      const c = typeof card === 'string' ? { name: card } : card || {};
      const name = clean(c.name);
      if (!name || note.test(name)) continue; // the first card in "#OnePlaceWednesday" is an explanation, not a study
      position += 1;
      const k = nameKey(name);
      if (seen.has(k)) {
        warnings.push({ tab: 'Trello', message: `${name} is on both lists.` });
        continue;
      }
      seen.add(k);
      const cardLink = String(c.link || '').trim();
      const due = normalizeDate(c.due);
      const derived = `https://www.wikitree.com/wiki/Space:${underscored(name)}_One_Place_Study`;
      // The card's own continent wins, then WikiTree+'s record of the category, then the word lists (which can be fooled by a
      // county name used in two countries: Surrey and Middlesex are also parishes in Jamaica).
      let continent = c.continent || '';
      if (!continent && placeInfo) continent = continentFromInfo(placeInfo, placeFromLink(cardLink), name);
      if (!continent) continent = continentOf(placeFromLink(cardLink), name);
      if (!continent && status === 'next-up') warnings.push({ tab: 'Trello', message: `${name}: the continent is not known (not on the word lists, and WikiTree+ has no location for its category). Set "continent" on the card in the refresh, or add the place to js/regions.js.` });
      places.push({
        id: clean(c.id) || null,
        name,
        status,
        list: list.name,
        position,
        link: cardLink || derived,
        linkFrom: cardLink ? 'card' : 'name',
        due: due || null,
        continent,
      });
    }
  }
  if (placeInfo && placeInfo.error) warnings.push({ tab: 'Trello', message: `WikiTree+'s One Place Study locations could not be read (${placeInfo.error}), so some continents may be unknown.` });
  return {
    places,
    lists: Object.fromEntries(Object.entries(lists).map(([k, v]) => [k, { name: v.name, complete: v.complete !== false, count: (v.cards || []).length }])),
    warnings,
  };
}

/** "North America, Cemeteries" or "North America" to "North America". */
export const regionName = (cell) => clean(cell).replace(/,\s*cemeteries$/i, '');

/** Cemetery Showcase (the weekly schedule) and Cemetery Candidates (the monthly list of possibilities). */
export function buildCemeteries(showcaseTable, candidatesTable) {
  const warnings = [];
  const tab = 'Cemetery Showcase';
  const idx = layout(showcaseTable, tab, { date: 'Post date (Fri)', region: 'Region (rotation)', name: 'Cemetery category name', url: 'Category link', profiles: 'Profiles', theme: 'Theme match?', status: 'Status', notes: 'Notes' }, warnings);
  const schedule = [];
  showcaseTable.slice(1).forEach((row, i) => {
    const raw = at(row, idx.date);
    if (!raw) return;
    const date = normalizeDate(raw);
    if (!date) {
      warnings.push({ tab, row: i + 2, message: `"${raw}" in the post date column is not a date.` });
      return;
    }
    if (weekdayOf(date) !== 5) warnings.push({ tab, row: i + 2, message: `${raw} is not a Friday.` });
    const name = at(row, idx.name);
    const profiles = parseCount(at(row, idx.profiles));
    schedule.push({
      date,
      region: regionName(at(row, idx.region)),
      name,
      url: at(row, idx.url) || (name ? `https://www.wikitree.com/wiki/Category:${underscored(name)}` : ''),
      profiles,
      theme: at(row, idx.theme),
      status: at(row, idx.status),
      notes: at(row, idx.notes),
    });
  });
  schedule.sort((a, b) => a.date.localeCompare(b.date));

  const cw = [];
  const cidx = {
    region: headerIndex((candidatesTable[0] || []).map(clean), 'Region'),
    name: (candidatesTable[0] || []).findIndex((h) => /^cemetery category name/i.test(clean(h))),
    profiles: (candidatesTable[0] || []).findIndex((h) => /^profiles/i.test(clean(h))),
    url: headerIndex((candidatesTable[0] || []).map(clean), 'Category link'),
  };
  for (const [key, idxVal] of Object.entries(cidx)) if (idxVal < 0) cw.push({ tab: 'Cemetery Candidates', message: `The ${key} column was not found in the first row.` });
  warnings.push(...cw);
  const seen = new Set();
  const candidates = [];
  candidatesTable.slice(1).forEach((row, i) => {
    const name = at(row, cidx.name);
    if (!name) return;
    const k = nameKey(name);
    if (seen.has(k)) {
      warnings.push({ tab: 'Cemetery Candidates', row: i + 2, message: `${name} is listed more than once.` });
      return;
    }
    seen.add(k);
    const profiles = parseCount(at(row, cidx.profiles));
    if (profiles == null) warnings.push({ tab: 'Cemetery Candidates', row: i + 2, message: `${name} has no profile count.` });
    const url = at(row, cidx.url);
    candidates.push({
      region: regionName(at(row, cidx.region)),
      name,
      profiles,
      // The link column is the name with underscores. When the export leaves it out, the same rule rebuilds it.
      url: url || `https://www.wikitree.com/wiki/Category:${underscored(name)}`,
    });
  });
  return { schedule, candidates, warnings };
}

/**
 * Abby's Coordinated Feature Schedule: newsletter date (A), week of feature (B), CC theme (C), project sponsor (D),
 * QotW (E). The first two rows of the tab are a note and the headings, so rows are read from the third.
 */
export function buildThemes(table) {
  const warnings = [];
  const tab = "Abby's schedule";
  const rows = [];
  table.forEach((row, i) => {
    const weekText = clean(row[1]);
    const theme = clean(row[2]);
    const sponsor = clean(row[3]);
    const qotw = clean(row[4]);
    if (!weekText && !theme && !sponsor && !qotw) return;
    const range = parseWeekOfFeature(weekText);
    if (!range) {
      if (theme || sponsor || qotw) warnings.push({ tab, row: i + 3, message: `"${theme || sponsor || qotw}" has no week that can be read ("${weekText}"), so it cannot be matched to a date.` });
      return;
    }
    rows.push({ newsletterDate: clean(row[0]), weekOfFeature: weekText, ...range, theme, sponsor, qotw });
  });
  return { rows, warnings };
}

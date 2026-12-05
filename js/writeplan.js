// Works out exactly what a pick would write, without writing anything. Pure: the Apps Script backend reads the tabs and the
// Trello cards, hands them here, shows the answer for confirmation, and only then applies it.
//
// A plan is { ok, error, changes, conflicts, notes }.
//   changes: what would be written, each { type: 'sheet', sheet, cell, label, from, to, value }
//            or { type: 'trello', cardId, label, from, to, due } (due is a UTC time, or null to clear the date).
//   conflicts: things that stop the write unless Azure says to replace them, each { message, replaceable }.
//   notes: facts worth showing next to the confirmation.

import { formatDate, normalizeDate, weekdayOf } from './dates.js';
import { clean, nameKey, spaced, underscored } from './build.js';
import { WEEKDAYS } from './config.js';

const fail = (error) => ({ ok: false, error, changes: [], conflicts: [], notes: [] });

/** 0 to "A", 25 to "Z", 26 to "AA". */
export function colLetter(i) {
  let n = i + 1;
  let s = '';
  while (n > 0) {
    const r = (n - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

/** A Google Sheets date serial (days since 30 Dec 1899) for a "yyyy-mm-dd" date. */
export function serialOf(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(1899, 11, 30)) / 86400000);
}

const mdy = (iso) => {
  const [y, m, d] = iso.split('-').map(Number);
  return `${m}/${d}/${y}`;
};

/**
 * The UTC time (ISO text) for a local hour on a local date. offsetMinutesAt(utcMilliseconds) is the zone's offset from UTC
 * at that moment in minutes (-420 for Mountain Standard Time); it is passed in so Apps Script and the tests each supply
 * their own.
 */
export function localToUtcIso(iso, hour, offsetMinutesAt) {
  const [y, m, d] = iso.split('-').map(Number);
  const naive = Date.UTC(y, m - 1, d, hour, 0, 0);
  let utc = naive - offsetMinutesAt(naive) * 60000;
  utc = naive - offsetMinutesAt(utc) * 60000; // settle across a clock change
  return new Date(utc).toISOString();
}

function checkDate(kind, iso) {
  if (!normalizeDate(iso) || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return `"${iso}" is not a date (use yyyy-mm-dd).`;
  if (weekdayOf(iso) !== WEEKDAYS[kind]) return `${formatDate(iso)} is not a ${['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][WEEKDAYS[kind]]}.`;
  return '';
}

/** The index of each wanted header in the table's first row, or an error text naming the missing one. */
function columns(table, wanted) {
  const headers = (table[0] || []).map((h) => clean(h).toLowerCase());
  const idx = {};
  for (const [key, header] of Object.entries(wanted)) {
    idx[key] = headers.indexOf(header.toLowerCase());
    if (idx[key] < 0) return { error: `The column "${header}" was not found in the first row, so nothing was written.` };
  }
  return { idx };
}

function rowForDate(table, col, iso, tab) {
  const hits = [];
  table.forEach((row, i) => {
    if (i > 0 && normalizeDate(clean(row[col])) === iso) hits.push(i);
  });
  if (!hits.length) return { error: `${tab} has no row for ${formatDate(iso)}, so nothing was written. Add the row to the sheet first.` };
  if (hits.length > 1) return { error: `${tab} has ${hits.length} rows for ${formatDate(iso)} (rows ${hits.map((i) => i + 1).join(', ')}), so nothing was written. Remove the extra row first.` };
  return { row: hits[0] };
}

/** ONS Showcase: column A of the row whose date (column B) is the Tuesday. The sheet spells a surname with underscores. */
export function planOns({ table, iso, name, profileSurnames = null }) {
  const bad = checkDate('ons', iso);
  if (bad) return fail(bad);
  const surname = underscored(name);
  if (!surname) return fail('Type the surname first.');
  const { idx, error } = columns(table, { surname: 'ONS', date: 'Date of Post' });
  if (error) return fail(error);
  const hit = rowForDate(table, idx.date, iso, 'The ONS Showcase tab');
  if (hit.error) return fail(hit.error);
  const from = clean(table[hit.row][idx.surname]);
  const notes = [];
  if (profileSurnames && !profileSurnames.has(nameKey(surname))) {
    notes.push(`${spaced(surname)} is not on the ONS Profiles tab, so it will have no profile count or "next scheduled" date there until it is added.`);
  }
  if (nameKey(from) === nameKey(surname)) notes.push(`${formatDate(iso)} already has ${spaced(surname)}, so nothing changes.`);
  const changes = nameKey(from) === nameKey(surname) ? [] : [{
    type: 'sheet', sheet: 'ONS Showcase', cell: `${colLetter(idx.surname)}${hit.row + 1}`, label: `ONS Showcase, ${formatDate(iso)}: surname`, from, to: surname, value: surname,
  }];
  return { ok: true, error: '', changes, conflicts: [], notes };
}

/**
 * Cemetery Showcase: the cemetery name (column C) and profile count (column E) of the row whose date is the Friday. The
 * category link (column D) is a formula that spills down from the first row, and Status and Notes are Azure's, so those
 * are left alone. When the profile count is not known, the old count is cleared rather than left next to a new name.
 */
export function planCemetery({ table, iso, name, profiles }) {
  const bad = checkDate('cemeteries', iso);
  if (bad) return fail(bad);
  const cemetery = clean(name);
  if (!cemetery) return fail('Type the cemetery category name first.');
  const { idx, error } = columns(table, { date: 'Post date (Fri)', name: 'Cemetery category name', profiles: 'Profiles' });
  if (error) return fail(error);
  const hit = rowForDate(table, idx.date, iso, 'The Cemetery Showcase tab');
  if (hit.error) return fail(hit.error);
  const row = table[hit.row];
  const count = profiles == null || profiles === '' ? null : Number(String(profiles).replace(/[^\d]/g, '')) || null;
  const oldName = clean(row[idx.name]);
  const oldCount = clean(row[idx.profiles]);
  const changes = [];
  if (oldName !== cemetery) {
    changes.push({ type: 'sheet', sheet: 'Cemetery Showcase', cell: `${colLetter(idx.name)}${hit.row + 1}`, label: `Cemetery Showcase, ${formatDate(iso)}: cemetery`, from: oldName, to: cemetery, value: cemetery });
  }
  const oldNumber = Number(oldCount.replace(/,/g, '')) || null;
  if (oldNumber !== count) {
    changes.push({
      type: 'sheet', sheet: 'Cemetery Showcase', cell: `${colLetter(idx.profiles)}${hit.row + 1}`, label: `Cemetery Showcase, ${formatDate(iso)}: profiles`,
      from: oldCount, to: count == null ? '(blank)' : count.toLocaleString('en-US'), value: count == null ? '' : count,
    });
  }
  const notes = ['The category link, Theme match, Status and Notes are not changed.'];
  if (!changes.length) notes.unshift(`${formatDate(iso)} already has ${cemetery}, so nothing changes.`);
  if (count == null && changes.length) notes.push('The profile count was not known, so the old count is cleared. Type the new one in the sheet.');
  return { ok: true, error: '', changes, conflicts: [], notes };
}

/**
 * Project Showcase: the project's Post Week (column C) becomes the Thursday. The Upcoming tab's "PSH pick" finds the project
 * by that date, so a second project holding the same date would be ambiguous: that stops the write.
 */
export function planProject({ table, iso, name }) {
  const bad = checkDate('projects', iso);
  if (bad) return fail(bad);
  const { idx, error } = columns(table, { project: 'Project', week: 'Post Week' });
  if (error) return fail(error);
  const key = nameKey(name);
  if (!key) return fail('Type the project name first.');
  const rows = [];
  table.forEach((row, i) => {
    if (i > 0 && nameKey(clean(row[idx.project])) === key) rows.push(i);
  });
  if (!rows.length) return fail(`${spaced(name)} is not on the Project Showcase tab, so nothing was written. Add it to the sheet first (Type, Project, Post Week).`);
  if (rows.length > 1) return fail(`${spaced(name)} is on the Project Showcase tab ${rows.length} times (rows ${rows.map((i) => i + 1).join(', ')}), so nothing was written.`);
  const r = rows[0];
  const others = [];
  table.forEach((row, i) => {
    if (i > 0 && i !== r && normalizeDate(clean(row[idx.week])) === iso) others.push(clean(row[idx.project]));
  });
  if (others.length) {
    return {
      ok: false,
      error: `${others.map(spaced).join(' and ')} already ${others.length === 1 ? 'has' : 'have'} ${formatDate(iso)} as the Post Week, so the Upcoming tab could not tell which project is the pick. Nothing was written. Change that project's date in the sheet first.`,
      changes: [], conflicts: [], notes: [],
    };
  }
  const from = clean(table[r][idx.week]);
  const notes = ['The Post Week is also the date a project was last featured, so the old date is replaced.'];
  if (normalizeDate(from) === iso) return { ok: true, error: '', changes: [], conflicts: [], notes: [`${spaced(name)} already has ${formatDate(iso)}, so nothing changes.`] };
  return {
    ok: true, error: '', conflicts: [], notes,
    changes: [{ type: 'sheet', sheet: 'Project Showcase', cell: `${colLetter(idx.week)}${r + 1}`, label: `Project Showcase: ${spaced(name)}, Post Week`, from: from || '(blank)', to: mdy(iso), value: serialOf(iso) }],
  };
}

/**
 * One Place Wednesday: the study's Trello card gets the Wednesday as its due date (9 AM Azure's time, written as UTC).
 * `places` is buildOps()'s list, so each has id, name, status, due (a local date) and link. Another next-up card already on
 * that Wednesday can be replaced (its date is cleared); a done card never can, since that Wednesday was already featured.
 */
export function planOps({ places, iso, name, cardId, replaceOther = false, hour = 9, offsetMinutesAt }) {
  const bad = checkDate('ops', iso);
  if (bad) return fail(bad);
  const key = nameKey(name);
  const card = (places || []).find((p) => (cardId && p.id === cardId) || (!cardId && key && nameKey(p.name) === key));
  if (!card) return fail(`There is no Trello card for ${spaced(name) || 'that study'} on the One Place Studies board, so nothing was written. Create the card first (with its Space link in the description), then refresh.`);
  if (!card.id) return fail(`The card for ${card.name} has no Trello id in the data, so nothing was written. Press Refresh now and try again.`);
  if (card.status === 'done') return fail(`${card.name} is on the Social Media Showcase list, which means it has already been featured. Nothing was written.`);
  const others = (places || []).filter((p) => p.id !== card.id && p.due === iso);
  const done = others.filter((p) => p.status === 'done');
  if (done.length) return fail(`${done.map((p) => p.name).join(' and ')} was already featured on ${formatDate(iso)}. Nothing was written.`);
  const changes = [];
  const conflicts = [];
  const notes = [];
  const due = localToUtcIso(iso, hour, offsetMinutesAt);
  if (card.due === iso) notes.push(`${card.name} already has ${formatDate(iso)} as its due date, so nothing changes.`);
  else changes.push({ type: 'trello', cardId: card.id, label: `Trello card "${card.name}": due date`, from: card.due ? formatDate(card.due) : '(none)', to: `${formatDate(iso)}, ${hour}:00 AM`, due });
  for (const other of others) {
    if (replaceOther) {
      changes.push({ type: 'trello', cardId: other.id, label: `Trello card "${other.name}": due date`, from: formatDate(iso), to: '(cleared)', due: null });
    } else {
      conflicts.push({ replaceable: true, message: `${other.name} already has ${formatDate(iso)} as its due date. The Saturday graphic task builds the card with that date, so only one card should have it. Replace it (its due date is cleared)?` });
    }
  }
  notes.push('The Trello due date is how the Saturday graphic task knows which study to build.');
  return { ok: true, error: '', changes, conflicts, notes };
}

/** A fingerprint of a plan's changes, so a write can be refused when the sheet changed after the confirmation was shown. */
export const planKey = (changes) => JSON.stringify(changes.map((c) => (c.type === 'sheet' ? [c.sheet, c.cell, c.from, c.value] : [c.cardId, c.from, c.due])));

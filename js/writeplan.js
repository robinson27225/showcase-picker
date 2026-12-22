// Works out exactly what a pick would write, without writing anything. Pure: the Apps Script backend reads the tabs and the
// Trello cards, hands them here, shows the answer for confirmation, and only then applies it.
//
// A plan is { ok, error, changes, conflicts, notes }.
//   changes: what would be written, each { type: 'sheet', sheet, cell, label, from, to, value }
//            or { type: 'trello', cardId, label, from, to, due } (due is a UTC time, or null to clear the date).
//   conflicts: things that stop the write unless Azure says to replace them, each { message, replaceable }.
//   notes: facts worth showing next to the confirmation.

import { formatDate, normalizeDate, weekdayOf } from './dates.js';
import { clean, nameKey, regionName, spaced, underscored } from './build.js';
import { ROTATION, WEEKDAYS } from './config.js';
import { G2G_HEADER, G2G_STATUS_HEADER, G2G_TABS, g2gId } from './g2gid.js';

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

// A typed name is written into a sheet cell, where a leading = + - or @ would make it a formula instead of text.
const looksLikeFormula = (text) => /^[=+\-@]/.test(text);
const FORMULA_ERROR = 'A name cannot start with =, +, -, or @, because the sheet would read it as a formula.';

/** ONS Showcase: column A of the row whose date (column B) is the Tuesday. The sheet spells a surname with underscores. */
export function planOns({ table, iso, name, profileSurnames = null }) {
  const bad = checkDate('ons', iso);
  if (bad) return fail(bad);
  const surname = underscored(name);
  if (!surname) return fail('Type the surname first.');
  if (looksLikeFormula(surname)) return fail(FORMULA_ERROR);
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
 * When the pick's region is given and is not the week's region, the Region cell (column B, a formula per row that gives the
 * rotation) is replaced by the pick's region for that week only; the other weeks keep the rotation.
 */
export function planCemetery({ table, iso, name, profiles, region }) {
  const bad = checkDate('cemeteries', iso);
  if (bad) return fail(bad);
  const cemetery = clean(name);
  if (!cemetery) return fail('Type the cemetery category name first.');
  if (looksLikeFormula(cemetery)) return fail(FORMULA_ERROR);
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
  // The region goes into a sheet cell too, so only a region of the rotation is accepted, spelled the rotation's way.
  const asked = regionName(region);
  const wanted = asked ? ROTATION.find((r) => nameKey(r) === nameKey(asked)) : '';
  if (asked && !wanted) return fail(`"${asked}" is not one of the cemetery regions, so nothing was written.`);
  const regionAt = (table[0] || []).map((h) => clean(h).toLowerCase()).indexOf('region (rotation)');
  const oldRegion = regionAt >= 0 ? clean(row[regionAt]) : '';
  const notes = ['The category link, Theme match, Status and Notes are not changed.'];
  if (wanted && regionAt < 0) notes.push('The Region column was not found, so the region was not changed.');
  else if (wanted && nameKey(regionName(oldRegion)) !== nameKey(wanted)) {
    const to = `${wanted}, Cemeteries`;
    changes.unshift({ type: 'sheet', sheet: 'Cemetery Showcase', cell: `${colLetter(regionAt)}${hit.row + 1}`, label: `Cemetery Showcase, ${formatDate(iso)}: region`, from: oldRegion, to, value: to });
    notes.push(`The region for ${formatDate(iso)} changes from ${regionName(oldRegion) || '(blank)'} to ${wanted}. The other weeks keep the rotation.`);
  } else if (!wanted && oldName !== cemetery) {
    notes.push('No region was given for this pick, so the Region cell is not changed. Check that it fits.');
  }
  if (!changes.length) notes.unshift(`${formatDate(iso)} already has ${cemetery}, so nothing changes.`);
  if (count == null && changes.length) notes.push('The profile count was not known, so the old count is cleared. Type the new one in the sheet.');
  return { ok: true, error: '', changes, conflicts: [], notes };
}

/**
 * Cemetery Showcase, after the week: every Friday before today that has a cemetery and still says Proposed (or nothing)
 * becomes Posted. Any other status Azure typed (for example Skipped) is left as it is. The picker cannot see whether a
 * post really went out, so the confirmation says so.
 */
export function planPastWeeks({ table, todayISO }) {
  const { idx, error } = columns(table, { date: 'Post date (Fri)', name: 'Cemetery category name', status: 'Status' });
  if (error) return fail(error);
  const changes = [];
  const kept = [];
  let noCemetery = 0;
  table.forEach((row, i) => {
    if (i === 0) return;
    const iso = normalizeDate(clean(row[idx.date]));
    if (!iso || iso >= todayISO) return;
    if (!clean(row[idx.name])) { noCemetery += 1; return; }
    const status = clean(row[idx.status]);
    if (/^posted$/i.test(status)) return;
    if (status && !/^proposed$/i.test(status)) { kept.push(`${formatDate(iso)} (${status})`); return; }
    changes.push({ type: 'sheet', sheet: 'Cemetery Showcase', cell: `${colLetter(idx.status)}${i + 1}`, label: `Cemetery Showcase, ${formatDate(iso)}: status`, from: status, to: 'Posted', value: 'Posted' });
  });
  const notes = ['Only Fridays before today that have a cemetery and say Proposed (or nothing) are changed. The picker cannot see whether a post went out; the Social Scheduler shows that.'];
  if (kept.length) notes.push(`Left as typed: ${kept.join(', ')}.`);
  if (noCemetery) notes.push(`${noCemetery} past ${noCemetery === 1 ? 'Friday has' : 'Fridays have'} no cemetery and ${noCemetery === 1 ? 'was' : 'were'} left alone.`);
  if (!changes.length) notes.unshift('Every past Friday with a cemetery already says Posted, so nothing changes.');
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

// ------------------------------------------------------------------------------------------------------------ G2G post number
// After a showcase's G2G post is up, the person who made it pastes its link or number on the G2G page. It is kept in the
// showcase's own tab, in the row of the post date, under this header. The Copy wiki row button reads it back for {{G2GLink|}}.

/**
 * Saves a G2G post number in the showcase's own tab, in the row whose date is the showcase date. The "G2G post" column is added
 * at the end of the tab when it is not there yet. A different number already in the cell is a conflict (replaceable) unless
 * `replace` is true. Returns the usual plan plus { id, rowName, tab, existing }.
 */
export function planG2gId({ table, kind, iso, value, replace = false }) {
  const spec = G2G_TABS[kind];
  if (!spec) return fail('There is no G2G post column for that showcase.');
  const bad = checkDate(kind, iso);
  if (bad) return fail(bad);
  const id = g2gId(value);
  if (!id) return fail('That is not a G2G post link or number. Paste the post\'s address (https://www.wikitree.com/g2g/2171234/...) or just the number.');
  const { idx, error } = columns(table, { date: spec.dateHeader });
  if (error) return fail(error);
  const hit = rowForDate(table, idx.date, iso, `The ${spec.tab} tab`);
  if (hit.error) return fail(hit.error);
  const headers = (table[0] || []).map((h) => clean(h).toLowerCase());
  const nameAt = headers.indexOf(spec.nameHeader.toLowerCase());
  const rowName = nameAt >= 0 ? clean(table[hit.row][nameAt]) : '';
  let at = headers.indexOf(G2G_HEADER.toLowerCase());
  const changes = [];
  const notes = [];
  const base = { id, rowName, tab: spec.tab, existing: '', numberChanged: false };
  if (at < 0) {
    at = headers.length;
    changes.push({ type: 'sheet', sheet: spec.tab, cell: `${colLetter(at)}1`, label: `${spec.tab}: new column "${G2G_HEADER}"`, from: '(none)', to: G2G_HEADER, value: G2G_HEADER });
    notes.push(`The ${spec.tab} tab has no "${G2G_HEADER}" column yet, so it is added at the end (column ${colLetter(at)}).`);
  }
  const old = clean(table[hit.row][at]);
  base.existing = g2gId(old) || old; // a number a sheet showed with commas is reported without them
  // Once a row has its G2G post, its Status is Posted (only the Cemetery Showcase tab has one). A status Azure typed
  // (for example Skipped) is left as it is.
  let statusChange = null;
  const statusAt = G2G_STATUS_HEADER[kind] ? headers.indexOf(G2G_STATUS_HEADER[kind].toLowerCase()) : -1;
  if (statusAt >= 0) {
    const status = clean(table[hit.row][statusAt]);
    if (!status || /^proposed$/i.test(status)) {
      statusChange = { type: 'sheet', sheet: spec.tab, cell: `${colLetter(statusAt)}${hit.row + 1}`, label: `${spec.tab}, ${formatDate(iso)}: status`, from: status || '(blank)', to: 'Posted', value: 'Posted' };
    } else if (!/^posted$/i.test(status)) {
      notes.push(`The status says "${status}", so it is left as typed.`);
    }
  }
  const finish = (conflicts) => {
    if (statusChange) {
      changes.push(statusChange);
      notes.push(`The status becomes Posted, since the post has its G2G number.`);
    }
    return { ok: true, error: '', changes, conflicts, notes, statusPosted: Boolean(statusChange), ...base };
  };
  if (old && g2gId(old) === id) {
    if (!statusChange) notes.push(`${formatDate(iso)} already has G2G post ${id}, so nothing changes.`);
    else notes.push(`${formatDate(iso)} already has G2G post ${id}.`);
    return finish([]);
  }
  const conflicts = old && !replace ? [{ replaceable: true, message: `${spec.tab} already has "${base.existing}" as the G2G post for ${formatDate(iso)}${rowName ? ` (${rowName})` : ''}. Replace it with ${id}?` }] : [];
  changes.push({ type: 'sheet', sheet: spec.tab, cell: `${colLetter(at)}${hit.row + 1}`, label: `${spec.tab}, ${formatDate(iso)}: G2G post`, from: old || '(blank)', to: id, value: Number(id) });
  base.numberChanged = true;
  return finish(conflicts);
}

/** A fingerprint of a plan's changes, so a write can be refused when the sheet changed after the confirmation was shown. */
export const planKey = (changes) => JSON.stringify(changes.map((c) => (c.type === 'sheet' ? [c.sheet, c.cell, c.from, c.value] : [c.cardId, c.from, c.due])));

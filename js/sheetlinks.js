// Reads the day's row of the Social Media Post Schedule sheet for the G2G post page: the links to that day's social posts (which the
// Social Scheduler writes there after the posts go out) and, when the form has no name yet, the name of the study, project, or cemetery.
// It only reads. It needs the sheet to be shared as "Anyone with the link can view"; the page never writes to the sheet.
// Columns are found by their header text in row 1, never by letter, because the letters differ per tab and may move.

import { normalizeDate } from './dates.js';
import { parseCsv } from './wtplus.js';

const SHEET_ID = '1WcUfFolHwh40y7JAATXSHD9LNJrp6zPOlJsvLGmZyKo';

/** Per showcase: the tab, the header of the date column, and the header of the column that names the study. */
export const SHEET_TABS = {
  ons: { tab: 'ONS Showcase', dateHeader: 'Date of Post', nameHeader: 'ONS' },
  ops: { tab: 'OPS Showcase', dateHeader: 'Date of Post', nameHeader: 'Study' },
  projects: { tab: 'Project Showcase', dateHeader: 'Post Week', nameHeader: 'Project' },
  cemeteries: { tab: 'Cemetery Showcase', dateHeader: 'Post date (Fri)', nameHeader: 'Cemetery category name' },
};

/** The sheet's link columns and the page's social keys. TikTok has a column but no place in the G2G post. */
export const LINK_HEADERS = {
  'Facebook link': 'facebook',
  'X link': 'x',
  'Mastodon link': 'mastodon',
  'Bluesky link': 'bluesky',
  'LinkedIn link': 'linkedin',
  'Instagram link': 'instagram',
  'Threads link': 'threads',
  'Reddit link': 'reddit',
  'YouTube link': 'youtube',
};

/** Per showcase, other columns of the day's row that fill form boxes: header -> form key. Only the Project Showcase tab has any. */
export const EXTRA_HEADERS = {
  projects: { 'Alt text': 'imageAlt', 'Join line': 'joinLine', 'G2G tag': 'tags' },
};

const isLink = (s) => /^https?:\/\/\S+$/i.test(String(s || '').trim());
const norm = (s) => String(s || '').trim().toLowerCase();

/**
 * Finds the row for a date in a tab's CSV text.
 * Returns { ok, found, date, name, links, extra, updated, tab } (found is false when no row has that date), or { ok: false, error }.
 */
export function findSheetRow(kind, csvText, iso) {
  const spec = SHEET_TABS[kind];
  if (!spec) return { ok: false, error: 'This showcase has no tab in the sheet.' };
  const rows = parseCsv(csvText, ',');
  const header = (rows[0] || []).map(norm);
  const dateAt = header.indexOf(norm(spec.dateHeader));
  if (dateAt < 0) return { ok: false, error: `The "${spec.tab}" tab has no "${spec.dateHeader}" column.` };
  const nameAt = header.indexOf(norm(spec.nameHeader));
  const row = rows.slice(1).find((r) => normalizeDate(r[dateAt]) === iso);
  if (!row) return { ok: true, found: false, tab: spec.tab, links: {}, extra: {}, name: '' };
  const links = {};
  for (const [head, key] of Object.entries(LINK_HEADERS)) {
    const at = header.indexOf(norm(head));
    const value = at >= 0 ? String(row[at] || '').trim() : '';
    if (isLink(value)) links[key] = value;
  }
  const updatedAt = header.indexOf('links updated');
  const extra = {};
  for (const [head, key] of Object.entries(EXTRA_HEADERS[kind] || {})) {
    const at = header.indexOf(norm(head));
    const value = at >= 0 ? String(row[at] || '').trim() : '';
    if (value) extra[key] = value;
  }
  return {
    extra,
    ok: true,
    found: true,
    tab: spec.tab,
    date: String(row[dateAt] || '').trim(),
    name: nameAt >= 0 ? String(row[nameAt] || '').trim() : '',
    links,
    updated: updatedAt >= 0 ? String(row[updatedAt] || '').trim() : '',
  };
}

/** Reads the tab and finds the row. Always resolves; a failure is a plain message, never an exception. */
export async function fetchSheetRow(kind, iso, fetchFn = (...args) => fetch(...args)) {
  const spec = SHEET_TABS[kind];
  if (!spec) return { ok: false, error: 'This showcase has no tab in the sheet.' };
  try {
    const res = await fetchFn(`https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:csv&headers=1&sheet=${encodeURIComponent(spec.tab)}`);
    if (!res.ok) throw new Error('not ok');
    return findSheetRow(kind, await res.text(), iso);
  } catch {
    return { ok: false, error: 'The page could not read the schedule sheet. It must be shared as "Anyone with the link can view". You can paste the links below instead.' };
  }
}

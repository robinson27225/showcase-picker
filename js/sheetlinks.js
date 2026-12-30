// Reads the day's row of the Social Media Post Schedule sheet for the G2G post page: the links to that day's social posts (which the
// Social Scheduler writes there after the posts go out) and, when the form has no name yet, the name of the study, project, or cemetery.
// It only reads. It needs the sheet to be shared as "Anyone with the link can view"; the page never writes to the sheet.
// Columns are found by their header text in row 1, never by letter, because the letters differ per tab and may move.

import { normalizeDate } from './dates.js';
import { parseCsv } from './csv.js';
import { G2G_HEADER, g2gId } from './g2gid.js';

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

// TikTok is kept apart from LINK_HEADERS: only the wiki table has a place for it.
const TIKTOK_HEADER = 'TikTok link';

/** Per showcase, other columns of the day's row that fill form boxes: header -> form key. Only the Project Showcase tab has any. */
export const EXTRA_HEADERS = {
  projects: { 'Alt text': 'imageAlt', 'Join line': 'joinLine', 'G2G tag': 'tags' },
};

/** The tab holding the join post link each showcase's G2G post ends with. Projects have their own on the Project Showcase tab. */
export const JOIN_TAB = 'G2G Join Posts';
const JOIN_ROWS = { ons: 'ons', ops: 'ops', csh: 'cemeteries', cemeteries: 'cemeteries', cemetery: 'cemeteries' };

const isLink = (s) => /^https?:\/\/\S+$/i.test(String(s || '').trim());
const norm = (s) => String(s || '').trim().toLowerCase();

const csvUrl = (tab) => `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:csv&headers=1&sheet=${encodeURIComponent(tab)}`;

/** A G2G post typed as its link or as its number alone, as the standard address; '' for anything else. */
export function g2gPostLink(value) {
  const id = g2gId(value);
  return id ? `https://www.wikitree.com/g2g/${id}` : '';
}

/**
 * Reads the join post links from the tab's CSV text. Returns { ok, links, bad } by showcase (bad holds a cell that is not a G2G
 * post), or { ok: false, error }. A missing tab comes back from Google as the first tab, so the headers are checked first.
 */
export function findJoinLinks(csvText) {
  const rows = parseCsv(csvText, ',');
  const header = (rows[0] || []).map(norm);
  const kindAt = header.indexOf('showcase');
  const linkAt = header.indexOf('join post link');
  if (kindAt < 0 || linkAt < 0) return { ok: false, error: `the sheet has no "${JOIN_TAB}" tab with "Showcase" and "Join post link" columns` };
  const links = {};
  const bad = {};
  for (const row of rows.slice(1)) {
    const kind = JOIN_ROWS[norm(row[kindAt])];
    const value = String(row[linkAt] || '').trim();
    if (!kind || !value) continue;
    if (g2gPostLink(value)) links[kind] = g2gPostLink(value);
    else bad[kind] = value;
  }
  return { ok: true, links, bad };
}

/** Reads the join post tab. Always resolves. */
export async function fetchJoinLinks(fetchFn = (...args) => fetch(...args)) {
  try {
    const res = await fetchFn(csvUrl(JOIN_TAB));
    if (!res.ok) throw new Error('not ok');
    return findJoinLinks(await res.text());
  } catch {
    return { ok: false, error: 'the page could not read the schedule sheet' };
  }
}

/**
 * Finds the row for a date in a tab's CSV text.
 * Returns { ok, found, date, name, g2g (the number of the showcase's own G2G post, or ''), links, extra, updated, tab } (found is false when no row has that date), or { ok: false, error }.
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
  const tiktokAt = header.indexOf(norm(TIKTOK_HEADER));
  const tiktok = tiktokAt >= 0 && isLink(row[tiktokAt]) ? String(row[tiktokAt]).trim() : '';
  const updatedAt = header.indexOf('links updated');
  const g2gAt = header.indexOf(G2G_HEADER.toLowerCase());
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
    g2g: g2gAt >= 0 ? g2gId(row[g2gAt]) : '',
    links,
    tiktok,
    updated: updatedAt >= 0 ? String(row[updatedAt] || '').trim() : '',
  };
}

/** Reads the tab and finds the row. Always resolves; a failure is a plain message, never an exception. */
export async function fetchSheetRow(kind, iso, fetchFn = (...args) => fetch(...args)) {
  const spec = SHEET_TABS[kind];
  if (!spec) return { ok: false, error: 'This showcase has no tab in the sheet.' };
  try {
    const res = await fetchFn(csvUrl(spec.tab));
    if (!res.ok) throw new Error('not ok');
    return findSheetRow(kind, await res.text(), iso);
  } catch {
    return { ok: false, error: 'The page could not read the schedule sheet. It must be shared as "Anyone with the link can view". You can paste the links below instead.' };
  }
}

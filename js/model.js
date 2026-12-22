// The rules that depend on a date: what was featured when, theme matches, the "not used in 12 months" filter, ranking,
// and the placeholder blocks. Pure functions, so they are tested without a browser (tests/model.test.js).

import { addMonths, diffDays, formatDate, inRange } from './dates.js';
import { nameKey, spaced, underscored } from './build.js';
import { CEMETERY_RULES, PLACEHOLDERS, ROTATION, ROTATION_START, VARIETY_WEEKS, WIKI_ROW, WIKI_ROW_CELLS } from './config.js';
import { CONTINENTS } from './regions.js';
import { G2G_TABS } from './g2gid.js';

const PRECISION_ORDER = { week: 0, day: 1, month: 2 };

/**
 * The rows of Abby's schedule whose "Week of Feature" contains the date, best first (a named week beats a single day,
 * which beats a whole month).
 */
export function themeMatches(themeRows, iso) {
  return (themeRows || [])
    .filter((r) => inRange(iso, r.start, r.end))
    .sort((a, b) => PRECISION_ORDER[a.precision] - PRECISION_ORDER[b.precision]);
}

const words = (text) => ` ${String(text).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `;

/** True when `needle` (already padded with spaces) is in `haystack` as whole words, and is not the tail of "New ...". */
function namesPlace(haystack, needle) {
  let from = 0;
  for (;;) {
    const at = haystack.indexOf(needle, from);
    if (at < 0) return false;
    // "the New England Colonies" is about New England, not the England project.
    const before = haystack.slice(0, at);
    if (!(/ new$/.test(before) && !needle.startsWith(' new '))) return true;
    from = at + 1;
  }
}

/**
 * Which projects a theme row names. Looks in the project sponsor and the Connection Checkers theme, whole words only,
 * so "England" matches "Notables or England?" but not "Engl", and not the "England" in "New England".
 */
export function projectsNamedIn(row, projects) {
  if (!row) return [];
  const fields = [['sponsor', row.sponsor], ['theme', row.theme]];
  const found = [];
  for (const p of projects) {
    const needle = words(p.display);
    for (const [field, text] of fields) {
      if (text && namesPlace(words(text), needle)) {
        found.push({ project: p, field });
        break;
      }
    }
  }
  return found;
}

/**
 * Which One Place Studies a theme row names, looking in the Connection Checkers theme, the project sponsor, and the
 * Question of the Week. A study matches when its whole name, or the part before the first comma ("Elmina" in
 * "Elmina, Ghana"), appears as whole words. Names shorter than 4 letters are skipped, since they match by accident.
 */
export function placesNamedIn(row, places) {
  if (!row) return [];
  const fields = [['theme', row.theme], ['sponsor', row.sponsor], ['qotw', row.qotw]];
  const found = [];
  for (const place of places) {
    const terms = [...new Set([place.name, place.name.split(',')[0]])].filter((t) => t.replace(/[^\p{L}]/gu, '').length >= 4);
    let hit = null;
    for (const [field, text] of fields) {
      if (!text) continue;
      const term = terms.find((t) => namesPlace(words(text), words(t)));
      if (term) { hit = { place, field, term }; break; }
    }
    if (hit) found.push(hit);
  }
  return found;
}

export const weeksSince = (lastISO, todayISO) => Math.floor(diffDays(todayISO, lastISO) / 7);

/** "never", "scheduled" (a date still to come) or "featured". */
export function projectStatus(project, todayISO) {
  if (!project.lastFeatured) return 'never';
  return project.lastFeatured > todayISO ? 'scheduled' : 'featured';
}

/**
 * The default order for choosing: never featured first (larger projects first), then the longest since featured.
 * Projects already scheduled for a future Thursday go last.
 */
export function rankProjects(projects, todayISO) {
  const bucket = { never: 0, featured: 1, scheduled: 2 };
  return [...projects].sort((a, b) => {
    const sa = projectStatus(a, todayISO);
    const sb = projectStatus(b, todayISO);
    if (bucket[sa] !== bucket[sb]) return bucket[sa] - bucket[sb];
    if (sa === 'never') return (b.members ?? -1) - (a.members ?? -1) || a.display.localeCompare(b.display);
    if (sa === 'featured') return a.lastFeatured.localeCompare(b.lastFeatured) || a.display.localeCompare(b.display);
    return a.lastFeatured.localeCompare(b.lastFeatured);
  });
}

/** The latest date on or before `todayISO` and the earliest after it, from a study's list of dates. */
export function studyDates(dates, todayISO) {
  let last = null;
  let next = null;
  for (const d of dates) {
    if (d <= todayISO) last = !last || d > last ? d : last;
    else next = !next || d < next ? d : next;
  }
  return { last, next };
}

/**
 * Was the cemetery on the schedule within `months` months of the date being planned? Looks both back (already posted)
 * and ahead (already scheduled, which would be a repeat inside the year too). The row for the planned date itself is
 * ignored, since that is the one being decided. Returns the row that blocks it, or null.
 */
export function usedWithin(name, scheduleRows, targetISO, months = CEMETERY_RULES.noRepeatMonths) {
  const key = nameKey(name);
  const from = addMonths(targetISO, -months);
  const to = addMonths(targetISO, months);
  return (
    scheduleRows.find((r) => r.name && r.date !== targetISO && nameKey(r.name) === key && r.date > from && r.date < to) || null
  );
}

/**
 * The candidates for a region, best first: eligible ones (enough profiles, not on the schedule within 12 months of the
 * date), the most profiles first. Ineligible ones stay in the list, marked with the reason, so nothing disappears
 * without a word.
 */
export function rankCandidates({ candidates, schedule, region, targetISO, minProfiles = CEMETERY_RULES.minProfiles, months = CEMETERY_RULES.noRepeatMonths }) {
  return candidates
    .filter((c) => !region || nameKey(c.region) === nameKey(region))
    .map((c) => {
      const used = usedWithin(c.name, schedule, targetISO, months);
      let reason = '';
      if (c.profiles == null || c.profiles < minProfiles) reason = `Fewer than ${minProfiles} profiles`;
      else if (used) reason = `On the schedule for ${used.date}`;
      return { ...c, usedOn: used ? used.date : null, eligible: !reason, reason };
    })
    .sort((a, b) => Number(b.eligible) - Number(a.eligible) || (b.profiles ?? -1) - (a.profiles ?? -1) || a.name.localeCompare(b.name));
}

/**
 * When a cemetery was the Cemetery Showcase and when it is next: the dates of the schedule rows that name it, split at today
 * like studyDates() does for the other showcases (a Friday is "last featured" from that day on). Both are null when it is on none.
 */
export function cemeteryDates(name, scheduleRows, todayISO) {
  const key = nameKey(name);
  return studyDates((scheduleRows || []).filter((r) => r.name && nameKey(r.name) === key).map((r) => r.date), todayISO);
}

/** The row of the schedule for exactly this date, if any. */
export const scheduleFor = (schedule, iso) => schedule.find((r) => r.date === iso) || null;

/**
 * The region of the week for a Friday: the schedule row's region when there is one, otherwise the rotation carried on
 * from the first Friday (11 Dec 2026), so dates past the end of the sheet still get an answer.
 */
export function regionFor(schedule, iso) {
  const row = scheduleFor(schedule, iso);
  if (row && row.region) return row.region;
  if (iso < ROTATION_START) return '';
  const weeks = Math.round(diffDays(iso, ROTATION_START) / 7);
  return ROTATION[((weeks % ROTATION.length) + ROTATION.length) % ROTATION.length];
}

/** The study already chosen for a Wednesday: the card whose due date is that day (on either list). */
export const plannedFor = (places, iso) => (places || []).find((p) => p.due === iso) || null;

/**
 * Which continents the One Place Wednesday studies have been on, around a date. A continent's dates are the due dates of its
 * cards: done cards are past showcases, and a next-up card with a due date is already picked for that Wednesday. The date
 * being planned does not count against itself. `gapDays` is the distance to the nearest other date, forward or back
 * (Infinity when a continent has never been used); `recent` counts uses within VARIETY_WEEKS weeks either side.
 */
export function opsHistory(places, targetISO, weeks = VARIETY_WEEKS) {
  const dates = new Map(CONTINENTS.map((c) => [c, []]));
  for (const p of places || []) {
    if (!p.due || p.due === targetISO || !dates.has(p.continent)) continue;
    dates.get(p.continent).push(p.due);
  }
  return CONTINENTS.map((continent) => {
    const list = dates.get(continent).sort();
    const before = list.filter((d) => d < targetISO);
    const after = list.filter((d) => d > targetISO);
    const last = before.length ? before[before.length - 1] : null;
    const next = after.length ? after[0] : null;
    const gaps = [last && diffDays(targetISO, last), next && diffDays(next, targetISO)].filter((g) => g != null);
    return {
      continent,
      last,
      next,
      gapDays: gaps.length ? Math.min(...gaps) : Infinity,
      recent: list.filter((d) => Math.abs(diffDays(d, targetISO)) <= weeks * 7).length,
      total: list.length,
    };
  });
}

/**
 * A way to vary the continent when the week has no theme: the next-up study (not already picked for another Wednesday) on
 * the continent that has gone longest without one, the longest gap first and the fewest recent uses breaking ties. Only
 * continents that have a study waiting can be suggested; `ranking` shows all of them.
 */
export function suggestOps(places, targetISO, weeks = VARIETY_WEEKS) {
  const waiting = (places || []).filter((p) => p.status === 'next-up' && !(p.due && p.due >= targetISO));
  const ranking = opsHistory(places, targetISO, weeks)
    .map((h) => ({ ...h, waiting: waiting.filter((p) => p.continent === h.continent).length }))
    .sort((a, b) => b.gapDays - a.gapDays || a.recent - b.recent || CONTINENTS.indexOf(a.continent) - CONTINENTS.indexOf(b.continent));
  const best = ranking.find((r) => r.waiting > 0) || null;
  const place = best ? waiting.filter((p) => p.continent === best.continent).sort((a, b) => a.position - b.position)[0] : null;
  const unknown = waiting.filter((p) => !p.continent).length;
  return { ranking, continent: best ? best.continent : null, place, unknown };
}

const fmtCount = (n) => (n == null ? '' : n.toLocaleString('en-US'));

/** The placeholder values for one pick, as [name, value] pairs in the order the Social Scheduler template uses them. */
export function placeholderPairs(kind, item) {
  switch (kind) {
    case 'projects':
      return [['project name', item.name], ['image', item.image && item.image.kind !== 'none' ? item.image.value : ''], ['link', item.url]];
    case 'ons':
      return [['surname', item.surname]];
    case 'ops':
      return [['place', item.name], ['image', ''], ['link', item.link]];
    case 'cemeteries':
      return [['CEMETERY', item.name], ['N', fmtCount(item.profiles)], ['CATEGORY URL', item.url]];
    default:
      return [];
  }
}

/** The labeled block that gets copied: one "name: value" line per placeholder. */
export function placeholderBlock(kind, item) {
  return placeholderPairs(kind, item).map(([k, v]) => `${k}: ${v}`).join('\n');
}

/** The placeholder names the Social Scheduler template for this showcase asks for. */
export const placeholderNames = (kind) => PLACEHOLDERS[kind] || [];

// ------------------------------------------------------------------------------------------------------------ wiki rows
// One row of the table on Space:Social_Media_Posts, with only the subject cell filled in. This is table markup, not post text.

const decode = (text) => {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
};

/** "https://www.wikitree.com/wiki/Space:Perth%2C_Ontario_One_Place_Study" to "Perth, Ontario One Place Study" (no "Space:", spaces for underscores), or "" for any other address. */
export function spacePageFromLink(url) {
  const m = /\/wiki\/Space:([^?#]+)/i.exec(String(url || ''));
  return m ? decode(m[1]).replace(/_/g, ' ').replace(/\s+/g, ' ').trim() : '';
}

/** "https://www.wikitree.com/wiki/Help:Bloggers" to "Help:Bloggers". Underscores stay, since a page name may use them. */
export function wikiPageFromUrl(url) {
  const m = /\/wiki\/([^?#]+)/i.exec(String(url || ''));
  return m ? decode(m[1]).trim() : '';
}

// A name with one of these in it would break the link or the table cell.
const WIKI_BREAKERS = /[|[\]{}<>]/;

/**
 * The wiki table row for one pick: { text, warnings }. `item` has the shape of the rows of that tab (the same one
 * placeholderBlock reads) and `iso` is the showcase date, whose weekday gives the Day cell. `g2g` is the number of the showcase's
 * own G2G post for that date (from the G2G post column of its tab): it fills {{G2GLink|}}. Left out (undefined), the cell stays
 * empty with no warning; '' means the sheet was read and has none yet; null means the sheet could not be read.
 */
export function wikiRow(kind, item, iso, g2g, links = {}, sheetName = '') {
  const spec = WIKI_ROW[kind];
  const warnings = [];
  if (!spec) return { text: '', warnings: [`There is no wiki row for "${kind}".`] };
  const day = formatDate(iso).slice(0, 3);
  if (!day) warnings.push('The showcase date is missing, so the Day cell is empty.');
  let name;
  let link;
  let image = spec.image;
  if (kind === 'ons') {
    name = spaced(item.surname);
    link = `Space:${underscored(name)}_Name_Study`;
  } else if (kind === 'ops') {
    const page = spacePageFromLink(item.link);
    link = `Space:${page || `${spaced(item.name)} One Place Study`}`;
    name = page ? page.replace(/\s+One Place Study$/i, '') : spaced(item.name);
  } else if (kind === 'projects') {
    name = item.display || spaced(item.name);
    link = wikiPageFromUrl(item.url) || `Project:${underscored(item.name)}`;
    if (item.image && item.image.kind === 'file') image = item.image.value;
    else {
      image = spec.missingImage;
      const odd = item.image && item.image.kind === 'odd' ? ` (the Image cell holds "${item.image.value}")` : '';
      warnings.push(`${name}: no image file name on the Project Showcase tab${odd}, so the row has the placeholder image ${spec.missingImage}.`);
    }
  } else {
    name = String(item.name || '').trim();
    link = `:Category:${underscored(name)}`;
  }
  if (!name) warnings.push('The name is empty.');
  if (WIKI_BREAKERS.test(`${name}${link}`)) warnings.push(`${name}: the name has a character that can break wiki markup (one of | [ ] { } < >). Check the row after pasting.`);
  const tab = (G2G_TABS[kind] || {}).tab;
  // The links and G2G number come from the sheet's row for this date. If that row is for a different study, they are not this one's.
  // The sheet may use the pick's own name where the row shows a display name (Project Showcase), so either one counts.
  const other = sheetName && name && ![name, item.name].some((n) => n && sameShowcase(sheetName, n));
  if (other) {
    warnings.push(`${name}: the ${tab} tab has ${spaced(sheetName)} on ${formatDate(iso)}, so its post links and G2G number were left out. Check which one is right.`);
    links = {};
    g2g = undefined;
  }
  if (g2g === '') warnings.push(`${name || 'This showcase'}: no G2G post number is saved on the ${tab} tab for ${formatDate(iso)} yet, so {{G2GLink|}} is empty. The save box on the G2G page fills it in.`);
  else if (g2g === null) warnings.push(`${name || 'This showcase'}: the schedule sheet could not be read, so {{G2GLink|}} is empty.`);
  const subject = `${spec.sep}{{Tag Link|${spec.tag}}}<br>'''[[${link}|${name}]]'''<br>[[Image:${image}|${spec.width}px]]`;
  const { cells, missing } = wikiLinkCells(g2g, links || {});
  if (missing.length) warnings.push(`${name || 'This showcase'}: the schedule sheet has no ${missing.join(', ')} link yet, so ${missing.length === 1 ? 'that cell is' : 'those cells are'} left as in the blank row.`);
  return { text: ['|-', `|${day}`, subject, ...cells].join('\n'), warnings };
}

/** Whether two spellings name the same showcase: one may be the other with more of the place or title added. */
function sameShowcase(a, b) {
  const [x, y] = [nameKey(a), nameKey(b)].map((s) => ` ${s.replace(/\bone (name|place) study\b/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `);
  return x.includes(y) || y.includes(x);
}

/** The link cells in the order of the table, as keys of a sheet row's links. The last one is the YouTube and G2G cell. */
const WIKI_LINK_KEYS = [
  ['facebook', 'Facebook'], ['x', 'X'], ['mastodon', 'Mastodon'], ['bluesky', 'Bluesky'], ['linkedin', 'LinkedIn'],
  ['instagram', 'Instagram'], ['threads', 'Threads'], ['tiktok', 'TikTok'], ['reddit', 'Reddit'], ['youtube', 'YouTube'],
];

/**
 * A link as the Social Scheduler writes it in the table (src/wiki.ts there): twitter.com rather than x.com, Reddit without the
 * title, a closing slash, and nothing that would break the wiki markup.
 */
export function wikiLink(key, raw) {
  let url = String(raw).trim();
  if (key === 'x') url = url.replace(/^https?:\/\/(www\.)?x\.com\//i, 'https://twitter.com/');
  if (key === 'reddit') url = url.replace(/^(https?:\/\/[^/]+\/r\/[^/]+\/comments\/[^/?#]+)\/.*$/i, '$1');
  if (!/[?#]/.test(url) && !url.endsWith('/')) url += '/';
  return url.replace(/ /g, '%20').replace(/\]/g, '%5D').replace(/\|/g, '%7C');
}

const VIDEO_ID = /(?:youtube\.com\/(?:shorts\/|watch\?v=|live\/|embed\/)|youtu\.be\/)([\w-]{6,})/i;

/** The blank cells with the sheet's links and the G2G number filled in. `missing` names the gaps once any link is there. */
function wikiLinkCells(g2g, links) {
  const missing = [];
  const cells = WIKI_ROW_CELLS.map((blank, i) => {
    const [key, label] = WIKI_LINK_KEYS[i];
    const url = links[key];
    if (!url) missing.push(label);
    if (key === 'youtube') {
      // A video goes in as the YouTube template; a Community post as a plain link.
      const video = url && VIDEO_ID.exec(url);
      const first = video ? `|{{YouTube|${video[1]}}}` : url ? `|[${wikiLink(key, url)} Link]` : blank.split('<br>')[0];
      return `${first}<br>{{G2GLink|${g2g || ''}}}`;
    }
    return url ? `|[${wikiLink(key, url)} Link]` : blank;
  });
  return { cells, missing: missing.length === WIKI_LINK_KEYS.length ? [] : missing };
}

/** Rows for several picks, in date order (Tuesday to Friday): { text, rows: [{ kind, text, warnings }], warnings }. */
export function wikiRows(entries) {
  const rows = [...entries]
    .sort((a, b) => String(a.iso).localeCompare(String(b.iso)))
    .map((e) => ({ kind: e.kind, ...wikiRow(e.kind, e.item, e.iso, e.g2g, e.links, e.sheetName) }));
  return { text: rows.map((r) => r.text).join('\n'), rows, warnings: rows.flatMap((r) => r.warnings) };
}

// ---------------------------------------------------------------------------------------------------- G2G post page link
// "Make the G2G post" opens g2g.html with the form already filled in from the pick. The page does the writing (js/g2g.js);
// this only carries the facts across, as a link, so nothing is stored or sent anywhere.

/** The facts the G2G page needs for a pick, as plain text fields ({} when the pick has no name). */
export function g2gFields(kind, item) {
  const out = {};
  const put = (key, value) => { if (value != null && String(value).trim() !== '') out[key] = String(value).trim(); };
  if (kind === 'ons') {
    put('name', item.surname);
    put('profiles', item.profiles);
  } else if (kind === 'ops') {
    put('name', item.name);
    put('link', item.link);
  } else if (kind === 'projects') {
    put('name', item.name);
    put('display', item.display && item.display !== item.name ? item.display : '');
    put('link', item.url);
    if (item.image && item.image.kind === 'file') put('image', item.image.value);
    put('imageAlt', item.alt);
    put('joinLine', item.joinLine);
    put('tags', item.g2gTag);
  } else if (kind === 'cemeteries') {
    put('name', item.name);
    put('profiles', item.profiles);
    put('link', item.url);
  }
  return out.name ? out : {};
}

/** A relative link to g2g.html for a pick, or '' when the pick has no name. */
export function g2gLink(kind, item) {
  const fields = g2gFields(kind, item);
  return fields.name ? `g2g.html?${new URLSearchParams({ kind, ...fields })}` : '';
}

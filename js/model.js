// The rules that depend on a date: what was featured when, theme matches, the "not used in 12 months" filter, ranking,
// and the placeholder blocks. Pure functions, so they are tested without a browser (tests/model.test.js).

import { addMonths, diffDays, inRange } from './dates.js';
import { nameKey } from './build.js';
import { CEMETERY_RULES, PLACEHOLDERS, ROTATION, ROTATION_START, VARIETY_WEEKS } from './config.js';
import { CONTINENTS } from './regions.js';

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

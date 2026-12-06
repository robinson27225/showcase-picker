// Looks up facts for a One Name Study or a One Place Study on WikiTree+ (https://plus.wikitree.com, by Ales Trtnik): how many public
// profiles, the earliest birth year, and the common birthplaces. It reads only public profiles from the weekly WikiTree data dump,
// aggregates them, and keeps nothing: no name, date, or profile is shown or stored, only the three summary facts.
// The leader sees the numbers in editable boxes before they go into the post. One search per request, one after another.

const PLUS = 'https://plus.wikitree.com/function/WTWebProfileSearch/ShowcasePicker';
const MAX_ROWS = 5000; // the most a CSV answer holds; a bigger group is counted but not summarized

/** The WikiTree+ query for a showcase: a surname at birth, or a place (any birth, death, or marriage location). */
export function plusQuery(kind, name) {
  const words = String(name || '').replace(/["]/g, '').replace(/,/g, ' ').replace(/\s+/g, ' ').trim();
  if (!words) return '';
  return kind === 'ons' ? `LastNameAtBirth="${words}"` : `Location="${words}"`;
}

/** CSV text: ";" between values by default (WikiTree+), or any separator; quoted values may hold line breaks. Returns rows of text. */
export function parseCsv(text, sep = ';') {
  const rows = [];
  let row = [];
  let cur = '';
  let quoted = false;
  const src = String(text || '');
  for (let i = 0; i < src.length; i += 1) {
    const c = src[i];
    if (quoted) {
      if (c === '"') {
        if (src[i + 1] === '"') { cur += '"'; i += 1; } else quoted = false;
      } else cur += c;
    } else if (c === '"') quoted = true;
    else if (c === sep) { row.push(cur); cur = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') i += 1;
      row.push(cur);
      rows.push(row);
      row = [];
      cur = '';
    } else cur += c;
  }
  if (cur || row.length) { row.push(cur); rows.push(row); }
  return rows;
}

const COUNTRY_NAMES = { usa: 'United States', 'u.s.a.': 'United States', us: 'United States', 'u.s.': 'United States', 'united states of america': 'United States', uk: 'United Kingdom', 'u.k.': 'United Kingdom' };

/** The country is the last part of a birth location ("Kilbarchan, Renfrewshire, Scotland" -> Scotland). */
export function countryOf(location) {
  const last = String(location || '').split(',').pop().trim();
  if (!last) return '';
  return COUNTRY_NAMES[last.toLowerCase()] || last;
}

/**
 * Summary of a WikiTree+ web-csv answer: how many rows, the earliest and latest birth year, and the most common birth countries.
 * Only totals come out. Nothing about any one person is returned.
 */
export function summarizeProfiles(csvText, topCountries = 3) {
  const rows = parseCsv(csvText);
  const header = rows[0] || [];
  const dateAt = header.indexOf('Birth Date Txt');
  const placeAt = header.indexOf('Birth Location');
  if (dateAt < 0 || placeAt < 0) return { ok: false, error: 'WikiTree+ sent a table this page does not recognize.' };
  const years = [];
  const countries = new Map();
  let count = 0;
  for (const row of rows.slice(1)) {
    if (row.length < 2) continue;
    count += 1;
    const year = String(row[dateAt] || '').match(/\b(1[0-9]{3}|20[0-9]{2})\b/);
    if (year) years.push(Number(year[1]));
    const country = countryOf(row[placeAt]);
    if (country) countries.set(country, (countries.get(country) || 0) + 1);
  }
  // "United Kingdom" overlaps England, Scotland, Wales, and Northern Ireland: when any of those is there, name the nations, not both.
  if (['England', 'Scotland', 'Wales', 'Northern Ireland'].some((n) => countries.has(n))) countries.delete('United Kingdom');
  const top = [...countries.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, topCountries).map(([name]) => name);
  return { ok: true, count, earliest: years.length ? Math.min(...years) : null, latest: years.length ? Math.max(...years) : null, countries: top, withBirthYear: years.length };
}

/**
 * Asks WikiTree+ about a surname (kind "ons") or a place (kind "ops"). Always resolves to
 * { ok, found, earliest, countries, partial, error }. A blocked or failed request becomes a plain message, never an exception.
 */
export async function lookupFacts(kind, name, fetchFn = (...args) => fetch(...args)) {
  const query = plusQuery(kind, name);
  if (!query) return { ok: false, error: 'Type the name first.' };
  const failed = { ok: false, error: 'WikiTree+ did not answer. Type the facts in by hand, or try again in a minute.' };
  let found;
  try {
    const res = await fetchFn(`${PLUS}.json?Query=${encodeURIComponent(query)}&PageSize=1&MaxProfiles=-1`);
    if (!res.ok) return failed;
    const json = await res.json();
    found = Number(json && json.response && json.response.found);
    if (!Number.isFinite(found)) return failed;
  } catch {
    return failed;
  }
  if (found === 0) return { ok: true, found: 0, earliest: null, countries: [], partial: false };
  if (found > MAX_ROWS) return { ok: true, found, earliest: null, countries: [], partial: true };
  try {
    const res = await fetchFn(`${PLUS}.csv?Query=${encodeURIComponent(query)}&exportname=web-csv&MaxProfiles=${MAX_ROWS}`);
    if (!res.ok) return failed;
    const summary = summarizeProfiles(await res.text());
    if (!summary.ok) return { ok: false, error: summary.error };
    return { ok: true, found, earliest: summary.earliest, countries: summary.countries, partial: false };
  } catch {
    return failed;
  }
}

// ---------------------------------------------------------------------------------------------------------------------------
// The One Name Study coordinator, from the surname's genealogy page on WikiTree (https://www.wikitree.com/genealogy/DEW).
// That page names the coordinator with a link to their profile. It is a public page, and a page on apps.wikitree.com may read it.

const GENEALOGY = 'https://www.wikitree.com/genealogy/';

/** The coordinators named on a surname's genealogy page: [{ id: 'Dew-255', name: 'Melissa (Dew) Daniel' }]. Empty when none is listed. */
export function parseCoordinators(html) {
  const text = String(html || '');
  const at = text.search(/Coordinators?:/);
  if (at < 0) return [];
  const rest = text.slice(at);
  const end = rest.search(/<button|<\/div>/);
  const part = rest.slice(0, end > 0 ? end : 600);
  const found = [];
  for (const m of part.matchAll(/href="(?:https:\/\/www\.wikitree\.com)?\/wiki\/([^"?#\s/]+-\d+)"[^>]*>([^<]+)</g)) {
    if (!found.some((c) => c.id === m[1])) found.push({ id: decodeURIComponent(m[1]), name: m[2].trim() });
  }
  return found;
}

/** Asks WikiTree for the coordinator of a surname's study. Always resolves to { ok, coordinators, error }; a failure is a plain message. */
export async function lookupCoordinators(surname, fetchFn = (...args) => fetch(...args)) {
  const slug = String(surname || '').trim().replace(/\s+/g, '_').toUpperCase();
  if (!slug) return { ok: false, coordinators: [], error: 'Type the surname first.' };
  try {
    const res = await fetchFn(`${GENEALOGY}${encodeURIComponent(slug)}`);
    if (!res.ok) return { ok: false, coordinators: [], error: 'WikiTree did not answer for the coordinator. Type the leaders in by hand.' };
    return { ok: true, coordinators: parseCoordinators(await res.text()) };
  } catch {
    return { ok: false, coordinators: [], error: 'WikiTree did not answer for the coordinator. Type the leaders in by hand.' };
  }
}

// ---------------------------------------------------------------------------------------------------------------------------
// A cemetery category: how many profiles are in it, and the cemetery's own Space page if its category info box names one.
// Both come from WikiTree+'s category search (WTCatSearch), which reads the CategoryInfoBox of each category.

const CATS = 'https://plus.wikitree.com/function/WTCatSearch/ShowcasePicker.json';

/** A category name in one form for comparing: "Fairmont Cemetery, Raton" and "Fairmont_Cemetery,_Raton" are the same. */
export function categoryKey(name) {
  return String(name || '').replace(/^Category:/i, '').trim().replace(/[\s_]+/g, '_').toLowerCase();
}

async function catSearch(name, details, fetchFn) {
  const words = String(name || '').replace(/^Category:/i, '').replace(/[_,]/g, ' ').replace(/\s+/g, ' ').trim();
  const res = await fetchFn(`${CATS}?Query=${encodeURIComponent(words)}${details ? `&Details=${details}` : ''}`);
  if (!res.ok) throw new Error('not ok');
  const json = await res.json();
  const list = json && json.response && json.response.categories;
  if (!Array.isArray(list)) throw new Error('no list');
  const key = categoryKey(name);
  return list.find((c) => categoryKey(c.Name) === key) || null;
}

/**
 * Looks a cemetery category up on WikiTree+. Always resolves to
 * { ok, found, profiles, subcategories, spacePage, error }: found is false when no category has exactly that name.
 */
export async function lookupCategory(name, fetchFn = (...args) => fetch(...args)) {
  if (!String(name || '').trim()) return { ok: false, error: 'Type the category name first.' };
  const failed = { ok: false, error: 'WikiTree+ did not answer. Type the facts in by hand, or try again in a minute.' };
  try {
    const stats = await catSearch(name, '', fetchFn);
    if (!stats) return { ok: true, found: false, profiles: null, subcategories: 0, spacePage: '' };
    const links = await catSearch(name, 'Cemetery-L', fetchFn);
    const profiles = Number(stats['Profiles Num']);
    const space = String((links && links.spacepage) || '').trim().replace(/^Space:/i, '');
    return {
      ok: true,
      found: true,
      profiles: Number.isFinite(profiles) ? profiles : null,
      subcategories: Number(stats['SubCategories Num']) || 0,
      spacePage: space ? `Space:${space.replace(/\s+/g, '_')}` : '',
    };
  } catch {
    return failed;
  }
}

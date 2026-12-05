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

/** WikiTree+ CSV: ";" between values, quoted values may hold line breaks. Returns rows of text. */
export function parseCsv(text) {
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
    else if (c === ';') { row.push(cur); cur = ''; }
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

// Looks up facts for a One Name Study or a One Place Study on WikiTree+ (https://plus.wikitree.com, by Ales Trtnik): how many public
// profiles, the earliest birth year, and the common birthplaces; and for a cemetery category, the most common surnames of the people
// in it, and where it is (for its location tag). It reads only public profiles from the weekly WikiTree data dump, aggregates them,
// and keeps nothing: no first name, date, or profile is shown or stored, only the summary facts (for a cemetery: surnames and how
// many profiles each has).
// The leader sees the numbers in editable boxes before they go into the post. One search per request, one after another.

import { isProjectProfile } from './config.js';
import { parseCsv } from './csv.js';

const PLUS = 'https://plus.wikitree.com/function/WTWebProfileSearch/ShowcasePicker';
const MAX_ROWS = 30000; // about 6 MB of CSV; a bigger group is counted but not summarized. WikiTree+ sends 5,000 unless both sizes are given.
const CSV_SIZE = `exportname=web-csv&MaxProfiles=${MAX_ROWS}&PageSize=${MAX_ROWS}`;

// States and provinces that get their own tag (the birth location reads "..., Massachusetts, United States").
const REGIONS = {
  'United States': 'Alabama,Alaska,Arizona,Arkansas,California,Colorado,Connecticut,Delaware,District of Columbia,Florida,Georgia,Hawaii,Idaho,Illinois,Indiana,Iowa,Kansas,Kentucky,Louisiana,Maine,Maryland,Massachusetts,Michigan,Minnesota,Mississippi,Missouri,Montana,Nebraska,Nevada,New Hampshire,New Jersey,New Mexico,New York,North Carolina,North Dakota,Ohio,Oklahoma,Oregon,Pennsylvania,Rhode Island,South Carolina,South Dakota,Tennessee,Texas,Utah,Vermont,Virginia,Washington,West Virginia,Wisconsin,Wyoming',
  Canada: 'Alberta,British Columbia,Manitoba,New Brunswick,Newfoundland,Newfoundland and Labrador,Northwest Territories,Nova Scotia,Nunavut,Ontario,Prince Edward Island,Quebec,Québec,Saskatchewan,Yukon',
  Australia: 'Australian Capital Territory,New South Wales,Northern Territory,Queensland,South Australia,Tasmania,Victoria,Western Australia',
};

/** The WikiTree+ query for a showcase: a surname at birth, or a place (any birth, death, or marriage location). */
export function plusQuery(kind, name) {
  const words = String(name || '').replace(/["]/g, '').replace(/,/g, ' ').replace(/\s+/g, ' ').trim();
  if (!words) return '';
  return kind === 'ons' ? `LastNameAtBirth="${words}"` : `Location="${words}"`;
}

// Spellings that are one country, so they are counted together.
const COUNTRY_NAMES = {
  usa: 'United States', 'u.s.a.': 'United States', us: 'United States', 'u.s.': 'United States', 'united states of america': 'United States', 'british america': 'United States', 'british colonial america': 'United States',
  uk: 'United Kingdom', 'u.k.': 'United Kingdom', italia: 'Italy', 'two sicilies': 'Italy', 'kingdom of the two sicilies': 'Italy', 'kingdom of two sicilies': 'Italy', 'kingdom of naples': 'Italy', 'kingdom of italy': 'Italy', deutschland: 'Germany', 'españa': 'Spain',
};

const countryWith = (region) => Object.keys(REGIONS).find((c) => REGIONS[c].split(',').includes(region)) || '';

/**
 * { country, region } from a birth location. The country is the last part; a state or province standing last ("Boston, Massachusetts",
 * "Colony of Virginia") is put under its country. "Georgia" standing last is left alone, since it is also a country.
 */
function placeOf(location) {
  // "Point Pleasant, Virginia USA" has no comma before the country, so one is put in.
  const parts = String(location || '').replace(/\s+(USA|U\.S\.A\.|United States)\s*$/i, ', $1').split(',').map((p) => p.trim()).filter(Boolean);
  if (!parts.length) return { country: '', region: '' };
  const last = COUNTRY_NAMES[parts[parts.length - 1].toLowerCase()] || parts[parts.length - 1];
  const colony = last.match(/^(?:(?:Colony|Province) of (.+)|(.+?)(?: Bay)? (?:Colony|Province))$/i);
  const bare = colony ? colony[1] || colony[2] : last === 'Georgia' ? '' : last;
  if (bare && countryWith(bare)) return { country: countryWith(bare), region: bare };
  const before = parts.length > 1 ? parts[parts.length - 2] : '';
  return { country: last, region: REGIONS[last] && REGIONS[last].split(',').includes(before) ? before : '' };
}

/** "Kilbarchan, Renfrewshire, Scotland" -> Scotland. */
export const countryOf = (location) => placeOf(location).country;

/** The state or province of a birth in the United States, Canada, or Australia; otherwise the country. */
export const regionOf = (location) => placeOf(location).region || placeOf(location).country;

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
  const regions = new Map(); // per country: how often each state or province is named
  let count = 0;
  for (const row of rows.slice(1)) {
    if (row.length < 2) continue;
    count += 1;
    const year = String(row[dateAt] || '').match(/\b(1[0-9]{3}|20[0-9]{2})\b/);
    if (year) years.push(Number(year[1]));
    const country = countryOf(row[placeAt]);
    if (country) countries.set(country, (countries.get(country) || 0) + 1);
    const { region } = placeOf(row[placeAt]);
    if (region) {
      if (!regions.has(country)) regions.set(country, new Map());
      regions.get(country).set(region, (regions.get(country).get(region) || 0) + 1);
    }
  }
  // "United Kingdom" overlaps England, Scotland, Wales, and Northern Ireland: when any of those is there, name the nations, not both.
  if (['England', 'Scotland', 'Wales', 'Northern Ireland'].some((n) => countries.has(n))) countries.delete('United Kingdom');
  const most = (map, n) => [...map.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, n).map(([name]) => name);
  const surnames = topSurnames(csvText);
  // For tags: the top two countries, each as its most common state or province where there is one.
  const places = most(countries, 2).map((c) => (regions.has(c) ? most(regions.get(c), 1)[0] : c));
  return { ok: true, count, earliest: years.length ? Math.min(...years) : null, latest: years.length ? Math.max(...years) : null, countries: most(countries, topCountries), places, surnames: surnames.ok ? surnames.surnames : [], withBirthYear: years.length };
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
  if (found === 0) return { ok: true, found: 0, earliest: null, countries: [], places: [], surnames: [], partial: false };
  if (found > MAX_ROWS) return { ok: true, found, earliest: null, countries: [], places: [], surnames: [], partial: true };
  try {
    const res = await fetchFn(`${PLUS}.csv?Query=${encodeURIComponent(query)}&${CSV_SIZE}`);
    if (!res.ok) return failed;
    const summary = summarizeProfiles(await res.text());
    if (!summary.ok) return { ok: false, error: summary.error };
    return { ok: true, found, earliest: summary.earliest, countries: summary.countries, places: summary.places, surnames: summary.surnames, partial: false };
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
    const res = await fetchFn(`${GENEALOGY}${encodeURIComponent(slug)}?appId=ShowcasePicker`); // App Policies: a page request names the app
    // A bot check answers 202 with no coordinator on it, which must not read as "this study has none".
    if (!res.ok || (res.status && res.status !== 200)) return { ok: false, coordinators: [], error: 'WikiTree did not answer for the coordinator. Type the leaders in by hand.' };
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

// ---------------------------------------------------------------------------------------------------------------------------
// The most common surnames in a cemetery category, by the name each person was known by at death (as on most stones).
// WikiTree+ sends one full name, written "First Current (Birth) KG aka Others", and every WikiTree ID starts with the birth
// surname. Letters after a name (KG, MP, FRS) and titles such as "of England" are not surnames. Placeholder names are
// skipped. Only the surnames and counts are kept.

const SUFFIX = /,?\s+(Jr\.?|Sr\.?|II|III|IV|V)$/i;
const PLACEHOLDER = new Set(['unknown', 'anonymous', 'unnamed', 'nn', 'n.n.', 'n.n', '-', '?', '_']);
const ENDS_IN_A_REALM = /(^|\s)of (?:the |Great )?\S+$/i; // "Queen of England", "of Scots", "of Great Britain"

const usableSurname = (s) => (s && !PLACEHOLDER.has(s.toLowerCase()) && !/^of /i.test(s) ? s : '');

/** The current last name of a WikiTree+ full name; empty for a one-word or placeholder name, or a royal title. */
export function currentSurname(fullName, id = '') {
  const text = String(fullName || '').replace(/\s+/g, ' ').trim();
  const birth = String(id || '').trim().replace(/-\d+$/, '').replace(/_/g, ' ');
  // "(Birth)" is written only when the current surname differs. Any other parentheses, such as a nickname, are dropped.
  const mark = birth ? text.toLowerCase().indexOf(`(${birth.toLowerCase()})`) : -1;
  const name = (mark < 0 ? text : text.slice(0, mark)).replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').replace(/\saka\s.*$/i, '').trim().replace(SUFFIX, '').trim();
  const parts = name.split(' ');
  if (parts.length < 2) return '';
  if (birth && mark < 0) {
    // Never changed, so the ID has it exactly, whatever letters follow it. "Edward of Woodstock" alone is no surname.
    const asTitle = new RegExp(`(^|\\s)of (?:the |Great )?${birth.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}])`, 'giu');
    const rest = text.replace(asTitle, '');
    return rest !== text && !rest.toLowerCase().includes(birth.toLowerCase()) ? '' : usableSurname(birth);
  }
  if (birth && ENDS_IN_A_REALM.test(name)) return usableSurname(birth);
  return usableSurname(parts[parts.length - 1]);
}

/** The top surnames in a WikiTree+ web-csv answer, most profiles first, ties alphabetical: [{ surname, count }]. */
export function topSurnames(csvText, limit = 5) {
  const rows = parseCsv(csvText);
  const at = (rows[0] || []).indexOf('FullName');
  const idAt = (rows[0] || []).indexOf('WikiTree ID');
  if (at < 0) return { ok: false, error: 'WikiTree+ sent a table this page does not recognize.' };
  const counts = new Map();
  for (const row of rows.slice(1)) {
    const surname = currentSurname(row[at], idAt >= 0 ? row[idAt] : '');
    if (surname) counts.set(surname, (counts.get(surname) || 0) + 1);
  }
  const top = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, limit).map(([surname, count]) => ({ surname, count }));
  return { ok: true, surnames: top };
}

/**
 * The top 5 surnames in a cemetery category. Always resolves to { ok, surnames, found, partial, error }: partial is true when the
 * category is too big to read (more than 30,000 profiles), and then surnames is empty. A failure is a plain message, never an exception.
 */
export async function lookupCategorySurnames(name, fetchFn = (...args) => fetch(...args)) {
  const full = String(name || '').replace(/^Category:/i, '').replace(/["]/g, '').trim().replace(/\s+/g, '_');
  if (!full) return { ok: false, surnames: [], error: 'Type the category name first.' };
  const query = `CategoryFull="${full}"`;
  const failed = { ok: false, surnames: [], error: 'WikiTree+ did not answer for the surnames. Type them in by hand, or try again in a minute.' };
  try {
    const res = await fetchFn(`${PLUS}.json?Query=${encodeURIComponent(query)}&PageSize=1&MaxProfiles=-1`);
    if (!res.ok) return failed;
    const json = await res.json();
    const found = Number(json && json.response && json.response.found);
    if (!Number.isFinite(found)) return failed;
    if (found === 0) return { ok: true, surnames: [], found: 0, partial: false };
    if (found > MAX_ROWS) return { ok: true, surnames: [], found, partial: true };
    const csv = await fetchFn(`${PLUS}.csv?Query=${encodeURIComponent(query)}&${CSV_SIZE}`);
    if (!csv.ok) return failed;
    const top = topSurnames(await csv.text());
    if (!top.ok) return { ok: false, surnames: [], error: top.error };
    return { ok: true, surnames: top.surnames, found, partial: false };
  } catch {
    return failed;
  }
}

// ---------------------------------------------------------------------------------------------------------------------------
// The location tag for a cemetery post: the most specific place above the cemetery that has a geographical WikiTree project,
// using the G2G tag that project names (Help:Projects and each project page, read 6 December 2026); otherwise the country.

const CIB = 'https://plus.wikitree.com/function/WTCatCIBSearch/ShowcasePicker.json';

// Place name (lower case) -> [G2G tag, project]. US states only count inside the United States (Georgia is also a country).
const US_STATE_PROJECTS = {
  california: 'california', georgia: 'georgia', louisiana: 'louisiana', maryland: 'maryland', massachusetts: 'massachusetts',
  'new york': 'new_york', 'north carolina': 'north_carolina', 'south carolina': 'south_carolina', texas: 'texas', virginia: 'virginia',
};
const PLACE_PROJECTS = {
  'united states': ['united_states', 'United States'], quebec: ['quebecois', 'Québécois'], canada: ['canada', 'Canada'],
  australia: ['australia', 'Australia'], bahamas: ['bahamas', 'Bahamas'], 'the bahamas': ['bahamas', 'Bahamas'], england: ['england', 'England'],
  france: ['france', 'France'], germany: ['germany', 'Germany'], hungary: ['hungary', 'Hungary'], india: ['india', 'India'],
  ireland: ['irish_roots', 'Ireland'], 'northern ireland': ['irish_roots', 'Ireland'], italy: ['italy', 'Italy'], mexico: ['mexico', 'Mexico'],
  netherlands: ['netherlands', 'Netherlands'], 'new zealand': ['new_zealand', 'New Zealand'], poland: ['poland_europe', 'Poland'],
  portugal: ['portugal', 'Portugal'], 'puerto rico': ['puerto_rico', 'Puerto Rico'], scotland: ['scotland', 'Scotland'],
  'south africa': ['south_african_roots', 'South Africa'], switzerland: ['switzerland', 'Switzerland'], wales: ['wales_project', 'Wales'],
};
for (const c of ['denmark', 'norway', 'sweden', 'finland', 'iceland']) PLACE_PROJECTS[c] = ['nordic', 'Nordic'];
for (const c of ['argentina', 'bolivia', 'brazil', 'chile', 'colombia', 'costa rica', 'cuba', 'dominican republic', 'ecuador', 'el salvador',
  'guatemala', 'honduras', 'nicaragua', 'panama', 'paraguay', 'peru', 'uruguay', 'venezuela']) PLACE_PROJECTS[c] = ['latin_america', 'Latin America'];
const CONTINENTS = new Set(['europe', 'asia', 'africa', 'north america', 'south america', 'central america', 'caribbean', 'oceania', 'antarctica']);

// The same rule as the post's tags: plain letters and numbers, an underscore between words.
const placeTag = (s) => String(s || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[\s\-\u2010-\u2015/]+/g, ' ').replace(/[^a-z0-9_ ]+/g, '').trim().replace(/[\s_]+/g, '_').replace(/^_+|_+$/g, '');

/**
 * The location tag from a cemetery's places, most specific first (as WikiTree+ gives them: "Raton, New Mexico",
 * "Colfax County, New Mexico", "New Mexico", "United States"). Returns { tag, project } (project is '' for a country with no
 * project), or null when no place is known.
 */
export function locationTag(places) {
  const entries = (places || []).map((p) => String(p || '').split(',').map((s) => s.trim()).filter(Boolean)).filter((p) => p.length);
  const seen = new Set();
  const parts = [...entries.map((p) => p[0]), ...entries.flatMap((p) => p.slice(1))].filter((p) => !seen.has(p.toLowerCase()) && seen.add(p.toLowerCase()));
  if (!parts.length) return null;
  // In the United States when it says so, or when a place is written "Town, State" (Georgia aside, which is also a country).
  const states = REGIONS['United States'].split(',').filter((s) => s !== 'Georgia');
  const inUS = parts.some((p) => /^(united states|usa)$/i.test(p)) || entries.some((p) => p.length > 1 && states.includes(p[p.length - 1]));
  for (const part of parts) {
    const key = part.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase(); // "Québec" matches quebec
    if (inUS && US_STATE_PROJECTS[key]) return { tag: US_STATE_PROJECTS[key], project: part };
    if (PLACE_PROJECTS[key]) return { tag: PLACE_PROJECTS[key][0], project: PLACE_PROJECTS[key][1] };
  }
  if (inUS) return { tag: 'united_states', project: 'United States' };
  const heads = entries.map((p) => p[0]);
  const continent = heads.findIndex((h) => CONTINENTS.has(h.toLowerCase()));
  const country = continent > 0 ? heads[continent - 1] : heads.filter((h) => !CONTINENTS.has(h.toLowerCase())).pop();
  return country ? { tag: placeTag(country), project: '' } : null;
}

/**
 * Where a cemetery category is, from its CategoryInfoBox on WikiTree+. Always resolves to { ok, places, error }: places runs from
 * the cemetery's own place up (town, county, state, country, continent), without the ", Cemeteries" endings.
 */
export async function lookupCemeteryPlaces(name, fetchFn = (...args) => fetch(...args)) {
  const words = String(name || '').replace(/^Category:/i, '').replace(/_/g, ' ').replace(/\s+/g, ' ').trim();
  if (!words) return { ok: false, places: [], error: 'Type the category name first.' };
  try {
    const res = await fetchFn(`${CIB}?Query=${encodeURIComponent(words)}&cib=cemetery`);
    if (!res.ok) throw new Error('not ok');
    const json = await res.json();
    const list = json && json.response && json.response.categories;
    if (!Array.isArray(list)) throw new Error('no list');
    const key = categoryKey(words);
    const c = list.find((x) => categoryKey(x.category) === key);
    if (!c) return { ok: true, places: [] };
    const places = [c.location, c.locationParent, c.parent, c.gParent, c.ggParent]
      .map((p) => String(p || '').replace(/,\s*(Cemeteries|Places)$/i, '').trim())
      .filter(Boolean);
    return { ok: true, places };
  } catch {
    return { ok: false, places: [], error: 'WikiTree+ did not answer for the location. Type the location tag in by hand, or try again in a minute.' };
  }
}

// ---------------------------------------------------------------------------------------------------------------------------
// When a study started, from its Space page on WikiTree (the WikiTree API, https://api.wikitree.com, which a page on
// apps.wikitree.com may read: it is public data and the call sends no login). The date is the day the Space page was created.
// A page that was renamed or merged from an older study page can be newer than the study. WikiTree leaves the old page behind as
// a redirect ("#REDIRECT [[Space:New_name]]"), so the older pages are found and counted only when they redirect to this page:
// pages named in this page's own text that look like the same study, the other usual names, and, for a place, the same name
// without its last parts ("122-124 Columbia Heights" for "122-124 Columbia Heights, Brooklyn, New York"). The earliest date
// wins, and the page it came from is reported so the leader can check it. A page that merely has a similar name is never used.

const API = 'https://api.wikitree.com/api.php';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "20190805200701" to { iso: '2019-08-05', label: 'Aug 2019' }; null for anything else. */
export function createdLabel(stamp) {
  const m = String(stamp || '').match(/^(\d{4})(\d{2})(\d{2})/);
  if (!m || Number(m[2]) < 1 || Number(m[2]) > 12) return null;
  return { iso: `${m[1]}-${m[2]}-${m[3]}`, label: `${MONTHS[Number(m[2]) - 1]} ${m[1]}` };
}

const spaceKey = (page) => String(page || '').trim().replace(/ /g, '_');
const sameKey = (a, b) => spaceKey(a).toLowerCase() === spaceKey(b).toLowerCase();
const plainWords = (s) => String(s || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** The page a redirect page points to ("#REDIRECT [[Space:New_name]]" gives "Space:New_name"); '' for any other text. */
export function redirectTarget(bio) {
  const m = /^\s*#REDIRECT\s*\[\[([^\]|#]+)/i.exec(String(bio || ''));
  return m ? spaceKey(m[1]) : '';
}

/** The other Space pages named in a page's text that look like the same study: they name it ("Peasley") and say "Study". */
export function olderStudyPages(bio, name, own) {
  const first = plainWords(name).split(' ')[0];
  if (!first) return [];
  const found = [];
  for (const m of String(bio || '').matchAll(/\[\[(Space:[^\]|#]+)/gi)) {
    const page = spaceKey(m[1]);
    const words = plainWords(page.replace(/^Space:/i, ''));
    if (page !== own && /\bstudy\b/.test(words) && words.split(' ').includes(first) && !found.includes(page)) found.push(page);
  }
  return found.slice(0, 3);
}

/**
 * The other usual page names for a study, from its page name: "Peasley" gives Space:Peasley_One_Name_Study and the like. A place
 * also gives its name without the last parts, so "122-124 Columbia Heights, Brooklyn, New York" gives
 * "122-124 Columbia Heights, Brooklyn" and "122-124 Columbia Heights".
 */
export function variantPages(kind, name) {
  const n = spaceKey(name);
  const own = kind === 'ons' ? `Space:${n}_Name_Study` : `Space:${n}_One_Place_Study`;
  if (kind === 'ons') return { own, others: [`Space:${n}_One_Name_Study`, `Space:${n}_One-Name_Study`, `Space:${n}_Surname_Study`] };
  const parts = String(name || '').split(',').map((x) => spaceKey(x)).filter(Boolean);
  const shorter = [];
  for (let i = parts.length - 1; i >= 1; i -= 1) shorter.push(`Space:${parts.slice(0, i).join(',_')}_One_Place_Study`);
  return { own, others: [`Space:${n}_Place_Study`, `Space:${n}_One-Place_Study`, ...shorter.slice(0, 3)] };
}

// The API gives a page's text ("bio") only when all fields are asked for (fields=*); naming it alone returns nothing.
async function apiProfile(page, fetchFn) {
  const res = await fetchFn(`${API}?action=getProfile&appId=ShowcasePicker&key=${encodeURIComponent(page)}&fields=*`);
  if (!res.ok) throw new Error('not ok');
  const json = await res.json();
  const row = Array.isArray(json) ? json[0] : null;
  if (!row || !row.profile || !row.profile.Created) return null; // no such page
  const bio = String(row.profile.bio || '');
  const categories = row.profile.Categories || [];
  return {
    page: String(row.page_name || page), created: createdLabel(row.profile.Created), categories, bio, redirect: redirectTarget(bio),
    managers: (row.profile.TrustedList || []).filter((t) => Number(t.IsManager) === 1 && !isProjectProfile(t.Name)).map((t) => String(t.Name)),
    needsCoordinator: categories.some((c) => /Needs_Coordinator$/i.test(String(c).replace(/ /g, '_'))) || /\[\[\s*Category:[^\]]*Needs[ _]Coordinator/i.test(bio),
  };
}

/**
 * When the study started and which category it has. kind: 'ons' | 'ops'. `page` is the study's Space page ("Space:Peasley_Name_Study");
 * empty uses the usual name. If that page is itself a redirect, its target is the study's page. Always resolves to
 * { ok, found, started, startedIso, from, checked, category, error }: `from` is the page the date came from, `checked` lists every
 * page counted (page and date), `category` is the study's own category (for a One Place Study, the "... One Place Study" category).
 */
export async function lookupStudyStart(kind, name, page = '', fetchFn = (...args) => fetch(...args)) {
  const words = String(name || '').trim();
  if (!words) return { ok: false, error: 'Type the name first.' };
  const main = spaceKey(page) || variantPages(kind, words).own;
  const failed = { ok: false, error: 'WikiTree did not answer for the date the study started. Type it in by hand, or try again in a minute.' };
  const pause = () => new Promise((r) => setTimeout(r, 250));
  try {
    let current = await apiProfile(main, fetchFn);
    if (!current) return { ok: true, found: false, checked: [], error: '' };
    const counted = [current];
    if (current.redirect) { // the link given is an old name: the study's page is where it points
      const target = await apiProfile(current.redirect, fetchFn);
      if (target && !target.redirect) current = target;
      else if (target) counted.push(target);
      if (current !== counted[0]) counted.push(current);
    }
    // The page's own name, without "Space:" and the ending, is what the other names are made from.
    const ending = kind === 'ons' ? /_(One_)?Name_Study$/i : /_One_Place_Study$/i;
    const base = current.page.replace(/^Space:/i, '').replace(ending, '').replace(/_/g, ' ');
    const { others } = variantPages(kind, base);
    const tried = new Set(counted.map((c) => c.page.toLowerCase()));
    const candidates = [...new Set([...olderStudyPages(current.bio, base, current.page.replace(/ /g, '_')), ...variantPages(kind, words).others, ...others])]
      .filter((c) => !tried.has(c.toLowerCase()) && !sameKey(c, current.page));
    for (const c of candidates) {
      await pause();
      const info = await apiProfile(c, fetchFn);
      if (info && info.created && info.redirect && sameKey(info.redirect, current.page)) counted.push(info);
    }
    const dated = counted.filter((f) => f.created).sort((a, b) => a.created.iso.localeCompare(b.created.iso));
    if (!dated.length) return { ok: true, found: false, checked: [] };
    const category = (current.categories.find((c) => (kind === 'ons' ? /Name_Study$/i : /One_Place_Study$/i).test(c)) || '').replace(/_/g, ' ');
    return {
      ok: true, found: true, started: dated[0].created.label, startedIso: dated[0].created.iso, from: dated[0].page,
      checked: counted.map((f) => ({ page: f.page, created: f.created && f.created.iso })), category,
      page: current.page, managers: current.managers, needsCoordinator: current.needsCoordinator,
    };
  } catch {
    return failed;
  }
}

// ---------------------------------------------------------------------------------------------------------------------------
// Where a One Place Study is, for its location tag: the places named by the parents of its category on WikiTree+
// ("Chatham Islands One Place Study" has the parents "Chatham Islands, New Zealand" and "New Zealand, Place Studies").

/** The places above a One Place Study category, from WikiTree+'s parent list ("a;b;c"), without the ", Place Studies" endings. */
export function studyPlaces(parent) {
  return String(parent || '').split(';')
    .map((p) => p.trim().replace(/,\s*(Place Studies|Places|Cemeteries)$/i, '').trim())
    .filter((p) => p && !/^(Community|One Place Studies)$/i.test(p));
}

/** Always resolves to { ok, places, error }. */
export async function lookupStudyPlaces(categoryName, fetchFn = (...args) => fetch(...args)) {
  const words = String(categoryName || '').replace(/^Category:/i, '').replace(/_/g, ' ').replace(/\s+/g, ' ').trim();
  if (!words) return { ok: false, places: [], error: 'No category name for the study.' };
  try {
    const res = await fetchFn(`${CIB}?Query=${encodeURIComponent(words)}&cib=category`);
    if (!res.ok) throw new Error('not ok');
    const json = await res.json();
    const list = json && json.response && json.response.categories;
    if (!Array.isArray(list)) throw new Error('no list');
    const key = categoryKey(words);
    const c = list.find((x) => categoryKey(x.category) === key);
    return { ok: true, places: c ? studyPlaces(c.parent) : [] };
  } catch {
    return { ok: false, places: [], error: 'WikiTree+ did not answer for the location. Type the location tag in by hand, or try again in a minute.' };
  }
}

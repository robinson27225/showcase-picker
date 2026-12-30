// Fills the G2G showcase templates (js/g2gtemplates.js) with what a leader types in, and works out the other G2G form fields
// (the title, the WikiTree ID/URL field, and the tags). Pure functions, no page needed, so the tests can run them.
// It only joins the leader's facts to the template's wording: it never invents a number, date, or description.

import { isProjectProfile } from './config.js';
import { md5 } from './md5.js';
import { SHOWCASES, SOCIAL } from './g2gtemplates.js';

const WIKI = 'https://www.wikitree.com';
const clean = (s) => String(s ?? '').trim().replace(/\s+/g, ' ');
const underscored = (s) => clean(s).replace(/ /g, '_');
const isUrl = (s) => /^https?:\/\/\S+$/i.test(String(s || '').trim());

/** A WikiTree page address. Brackets that would end a Markdown link early are escaped. */
export function wikiUrl(page) {
  return `${WIKI}/wiki/${encodeURI(underscored(page))}`.replace(/\(/g, '%28').replace(/\)/g, '%29');
}

/** "https://www.wikitree.com/wiki/Space:Perth%2C_Ontario" -> "Space:Perth,_Ontario"; anything else -> ''. */
export function pageFromUrl(url) {
  const m = String(url || '').trim().match(/^https?:\/\/(?:www\.)?wikitree\.com\/wiki\/([^?#\s]+)/i);
  if (!m) return '';
  try {
    return decodeURIComponent(m[1]);
  } catch {
    return m[1];
  }
}

/** The address of a WikiTree image file, from its name (the folders in the address come from the MD5 of the name). */
export function imageUrl(file) {
  const f = clean(file);
  if (isUrl(f)) return f;
  const name = f.replace(/^(File|Image):/i, '').replace(/ /g, '_');
  if (!/\.(png|jpe?g|gif|webp)$/i.test(name)) return '';
  const hash = md5(name);
  return `${WIKI}/photo.php/${hash[0]}/${hash.slice(0, 2)}/${encodeURIComponent(name)}`;
}

/** "almost 2.3k", "more than 1.5k", "57": a profile count the way the posts say it, never rounded up without saying so. */
export function countPhrase(count) {
  const n = Number(String(count ?? '').replace(/[^\d]/g, ''));
  if (!Number.isFinite(n) || n <= 0) return '';
  if (n < 100) return String(n);
  const rounded = n >= 1000 ? Math.round(n / 100) * 100 : Math.round(n / 50) * 50;
  const label = n >= 1000 ? `${String(rounded / 1000)}k` : String(rounded);
  if (n === rounded) return label;
  return `${n < rounded ? 'almost' : 'more than'} ${label}`;
}

/** Fills {{blanks}}. {{name?}} drops its line when empty; a required blank left empty shows as [NAME] and is reported. */
export function fillTemplate(template, slots) {
  const missing = [];
  const lines = [];
  for (const line of String(template).split('\n')) {
    let emptied = false;
    const out = line.replace(/\{\{(\w+)(\?)?\}\}/g, (_, name, optional) => {
      const value = slots[name];
      if (value != null && String(value).trim() !== '') return String(value);
      if (optional) { emptied = true; return ''; }
      if (!missing.includes(name)) missing.push(name);
      return `[${name.toUpperCase()}]`;
    });
    // An empty optional blank leaves out its own words. If nothing else is on the line, the whole line goes.
    if (emptied) {
      if (out.trim()) lines.push(out.replace(/ {2,}/g, ' ').replace(/[ \t]+$/, ''));
    } else lines.push(out);
  }
  return { text: lines.join('\n'), missing };
}

/** [a](u), [b](u), and [c](u): the links to this week's posts, or the account page where no post link was given. */
function socialList(kind, links, notes) {
  const fallback = [];
  const parts = [];
  for (const s of SOCIAL) {
    const given = clean(links[s.key]);
    if (given && !isUrl(given)) notes.push(`The ${s.label} link is not a web address, so the account page was used instead.`);
    if (!given && s.onlyFor && !s.onlyFor.includes(kind)) continue;
    const url = (given && isUrl(given) ? given : s.account).replace(/\(/g, '%28').replace(/\)/g, '%29');
    if (!given || !isUrl(given)) fallback.push(s.label);
    parts.push(`[${s.label}](${url})`);
  }
  if (fallback.length === parts.length) notes.push("No links to this week's social posts were given, so each platform links to the WikiTree account page. Paste the post links in the form to link the posts themselves.");
  else if (fallback.length) notes.push(`No link to this week's post on ${fallback.join(', ')}, so the post links to the WikiTree account page there.`);
  return parts.length < 3 ? parts.join(' and ') : `${parts.slice(0, -1).join(', ')}, and ${parts.at(-1)}`;
}

const THE = new Set(['United States', 'United Kingdom', 'Netherlands', 'Philippines', 'Bahamas', 'Gambia', 'Czech Republic']);

/** "Canada, Scotland, and the United States": a list with the serial comma, and "the" where a country's name needs it. */
export function listPhrase(items) {
  return joinList(items.map((x) => (THE.has(x) ? `the ${x}` : x)));
}

/** "a", "a and b", "a, b, and c" (serial comma). */
export function joinList(list) {
  if (list.length < 3) return list.join(' and ');
  return `${list.slice(0, -1).join(', ')}, and ${list.at(-1)}`;
}

/** The cemetery surnames line: "Families buried here include Smith, Martinez, and Moore." One name: "... include the Smith family." */
/** The surnames typed in the box: comma-separated, blanks and repeats (in any letter case) dropped, first spelling kept. */
function surnameList(text) {
  const seen = new Set();
  return clean(text).split(',').map(clean).filter((s) => s && !seen.has(s.toLowerCase()) && seen.add(s.toLowerCase()));
}

export function surnamesLine(text, lead = 'Families buried here include') {
  const names = surnameList(text);
  if (!names.length) return '';
  return names.length === 1 ? `${lead} the ${names[0]} family.` : `${lead} ${joinList(names)}.`;
}

/** "This study is led by [Robinson-27225](address)." Only WikiTree IDs (Surname-123) become links; anything else is reported. */
function leaderLine(text, notes) {
  const ids = clean(text).split(/[\s,]+/).filter(Boolean).filter((id) => !isProjectProfile(id)); // WikiTree-95 and -121 are project accounts
  const good = ids.filter((id) => /^[^\s\-][^\s]*-\d+$/.test(id));
  for (const id of ids.filter((x) => !good.includes(x))) notes.push(`"${id}" is not a WikiTree ID (such as Robinson-27225), so it was left out of the leaders line.`);
  if (!good.length) return '';
  return `This study is led by ${listPhrase(good.map((id) => `[${id}](${wikiUrl(id)})`))}.`;
}

/** The leader line, or, when the study is marked as having no coordinator, the line asking for one. */
function leadersOrAsk(fields, study, project, projectUrl, notes) {
  const line = leaderLine(fields.leaders, notes);
  if (line || !clean(fields.noCoordinator)) return line;
  return `${study} needs a coordinator. If you are interested in coordinating the study, please reply here or contact the [${project}](${projectUrl}).`;
}

// G2G tags have no special characters: plain letters and numbers, with an underscore between words ("Côte d'Ivoire" -> cote_divoire).
export const tagify = (s) => String(s || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[\s\-\u2010-\u2015/]+/g, ' ').replace(/[^a-z0-9_ ]+/g, '').trim().replace(/[\s_]+/g, '_').replace(/^_+|_+$/g, '');

/**
 * kind: 'ons' | 'ops' | 'projects' | 'cemeteries'. fields (all text, all optional except the name):
 *   name, display (projects), profiles, started (ons), about, link, image, imageAlt, join, tags, social: { x, mastodon, ... }
 * Returns { ok, title, titleLength, profileField, tags, body, image: { url, alt }, notes }.
 */
/**
 * The join post a One Name Study, One Place Study, or Cemetery post ends with: the one on the schedule sheet, or else the one
 * built into the page, with a note saying to check it. sheetJoins is what the sheet reader returned (null while it is reading).
 */
function standardJoin(kind, spec, sheetJoins, notes) {
  if (sheetJoins === undefined) return spec.joinUrl;
  if (sheetJoins === null) {
    notes.push('The join post link is still being read from the schedule sheet. Wait a moment before copying the post.');
    return spec.joinUrl;
  }
  const url = sheetJoins.ok && sheetJoins.links[kind];
  if (url) {
    notes.push(`Join post link, from the G2G Join Posts tab of the schedule sheet: ${url}`);
    return url;
  }
  const label = kind === 'cemeteries' ? 'CSH' : kind.toUpperCase();
  const why = !sheetJoins.ok ? `${sheetJoins.error.charAt(0).toUpperCase()}${sheetJoins.error.slice(1)}`
    : sheetJoins.bad[kind] ? `"${sheetJoins.bad[kind]}" in the ${label} row of the G2G Join Posts tab is not a G2G post link`
      : `The G2G Join Posts tab has no link in an ${label} row`;
  notes.push(`${why}, so the built-in join post was used (${spec.joinUrl}). Check that it is still the current one.`);
  return spec.joinUrl;
}

export function g2gPost(kind, fields = {}, sheetJoins) {
  const spec = SHOWCASES[kind];
  const notes = [];
  if (!spec) return { ok: false, notes: [`Unknown showcase: ${kind}.`] };
  const name = clean(fields.name).replace(/_/g, ' ');
  const display = clean(fields.display) || name;
  const typedLink = clean(fields.link);
  if (typedLink && !isUrl(typedLink)) notes.push('The page link is not a web address, so the standard page was used instead.');
  const link = typedLink && isUrl(typedLink) ? typedLink.replace(/\(/g, '%28').replace(/\)/g, '%29') : '';

  const slots = { projectUrl: spec.projectUrl };
  let page = '';
  let placeTags = []; // ONS: tags from the most common birthplaces
  let cemeterySpace = ''; // the cemetery's own Space page, for G2G's ID/URL box (a category does not work there)
  if (kind === 'ons') {
    page = pageFromUrl(link) || `Space:${underscored(name)}_Name_Study`;
    const genealogy = `${WIKI}/genealogy/${encodeURIComponent(underscored(name).toUpperCase())}`;
    const phrase = countPhrase(fields.profiles);
    const earliest = clean(fields.earliest);
    if (earliest && !/^\d{4}$/.test(earliest)) notes.push('The earliest birth year should be four digits, such as 1612, so it was left out.');
    const places = clean(fields.countries).split(',').map(clean).filter(Boolean);
    placeTags = places.slice(0, 2).map(tagify).filter(Boolean); // the two most common birthplaces are tags too
    const facts = [
      /^\d{4}$/.test(earliest) ? `The earliest ${name} birth on WikiTree is from ${earliest}.` : '',
      places.length ? `Common birthplaces include ${listPhrase(places)}.` : '',
    ].filter(Boolean).join(' ');
    Object.assign(slots, {
      surname: name,
      studyUrl: link || wikiUrl(page),
      leaderLine: leadersOrAsk(fields, `The ${name} One Name Study`, 'One Name Studies Project', spec.projectUrl, notes),
      factsSentence: facts,
      startedSentence: clean(fields.started) ? `This study was started on WikiTree in ${clean(fields.started)}.` : '',
      profilesSentence: phrase
        ? `There are currently ${phrase} [${name} profiles](${genealogy}) on WikiTree!`
        : `Browse the [${name} profiles](${genealogy}) on WikiTree.`,
    });
    if (!phrase) notes.push('No profile count was given, so the post says to browse the profiles without a number.');
  } else if (kind === 'ops') {
    page = pageFromUrl(link) || `Space:${underscored(name)}_One_Place_Study`;
    const phrase = countPhrase(fields.profiles);
    const earliest = clean(fields.earliest);
    if (earliest && !/^\d{4}$/.test(earliest)) notes.push('The earliest birth year should be four digits, such as 1830, so it was left out.');
    const since = /^\d{4}$/.test(earliest) ? earliest : '';
    let placeFacts = '';
    if (phrase) placeFacts = `WikiTree has ${phrase} profiles with a birth, death, or marriage in ${name}${since ? `, with births going back to ${since}` : ''}.`;
    else if (since) placeFacts = `Births on WikiTree in ${name} go back to ${since}.`;
    Object.assign(slots, {
      place: name,
      studyUrl: link || wikiUrl(page),
      leaderLine: leadersOrAsk(fields, `The ${name} One Place Study`, 'One Place Studies Project', spec.projectUrl, notes),
      startedSentence: clean(fields.started) ? `This study was started on WikiTree in ${clean(fields.started)}.` : '',
      placeFacts,
      surnamesLine: surnamesLine(fields.surnames, 'Families in this study include'),
    });
  } else if (kind === 'projects') {
    page = pageFromUrl(link) || `Project:${underscored(name)}`;
    const join = clean(fields.join);
    if (join && !isUrl(join)) notes.push('The project join post link is not a web address, so it was left out.');
    slots.joinUrl = isUrl(join) ? join.replace(/\(/g, '%28').replace(/\)/g, '%29') : '';
    // The project page's own sentence about its welcome post wins ("Answer our [G2G welcome post](...) to join the Portugal project and get a badge.").
    const pageLine = clean(fields.joinLine);
    Object.assign(slots, {
      display,
      studyUrl: link || wikiUrl(page),
      joinLine: pageLine || (isUrl(join) ? `Answer our [G2G welcome post](${slots.joinUrl}) to join the ${display} project and get a badge.` : ''),
    });
    if (!slots.joinLine) notes.push("No G2G join or welcome post for the project was given, so the post points to the project page only.");
  } else {
    page = pageFromUrl(link) || `Category:${underscored(name)}`;
    const phrase = countPhrase(fields.profiles);
    // The cemetery's own Space page, when it has one: typed as Space:Name, as the name alone, or as a WikiTree address.
    const rawSpace = pageFromUrl(fields.spacePage) || clean(fields.spacePage);
    const spacePage = rawSpace ? (/^Space:/i.test(rawSpace) ? rawSpace : `Space:${rawSpace}`) : '';
    if (rawSpace && /^(Category|Project|Help|Special):/i.test(rawSpace)) notes.push(`"${rawSpace}" is not a Space page, so the cemetery's Space page was left out.`);
    const spaceOk = Boolean(spacePage) && !/^(Category|Project|Help|Special):/i.test(rawSpace);
    if (spaceOk) cemeterySpace = spacePage.replace(/ /g, '_');
    Object.assign(slots, {
      name,
      surnamesLine: surnamesLine(fields.surnames),
      spaceLine: spaceOk ? `The cemetery also has its own [Space page](${wikiUrl(spacePage.replace(/ /g, '_'))}).` : '',
      studyUrl: link || wikiUrl(page),
      profilesSentence: phrase ? `There are currently ${phrase} profiles in this cemetery category.` : 'This cemetery category lists the people buried here.',
    });
    if (!phrase) notes.push('No profile count was given, so the post does not say how many profiles are in the category.');
  }
  if (kind !== 'projects') {
    const join = clean(fields.join);
    const typed = join && isUrl(join) ? join.replace(/\(/g, '%28').replace(/\)/g, '%29') : '';
    if (join && !typed) notes.push('The join post link is not a web address, so it was left out.');
    slots.joinUrl = typed || standardJoin(kind, spec, sheetJoins, notes);
  }
  slots.aboutLine = clean(fields.about);

  const file = clean(fields.image) || spec.defaultImage;
  const isDefault = file === spec.defaultImage;
  const url = imageUrl(file);
  if (!url) notes.push(file ? `"${file}" does not look like a WikiTree image file name (for example AZPL-31.png), so the picture was left out.` : 'No picture: type the WikiTree image file name (for example DBAZ-66.png).');
  const alt = clean(fields.imageAlt) || (isDefault && spec.defaultAlt) || fillTemplate(spec.alt, { surname: name, place: name, display, name }).text;
  if (url && !clean(fields.imageAlt) && !isDefault && kind === 'projects') notes.push('No description (alt text) was given for this project\'s picture. It is on the Project Showcase tab of the schedule sheet, in the "Alt text" column.');
  slots.imageUrl = url;
  slots.imageAlt = alt;
  slots.socialList = socialList(kind, fields.social || {}, notes);

  // No picture: the picture's own line goes, and a picture at the start of a paragraph is taken off its front.
  const bodySource = spec.body.split('\n').filter((l) => url || !/^!\[[^\]]*\]\([^)]*\)$/.test(l)).map((l) => (url ? l : l.replace(/^!\[[^\]]*\]\([^)]*\)\{right\}\s*/, ''))).join('\n');
  const body = fillTemplate(bodySource, slots);
  let title = fillTemplate(spec.title, slots);
  if (title.text.length > 60 && spec.titleShort) {
    const short = fillTemplate(spec.titleShort, slots);
    if (short.text.length < title.text.length) {
      title = short;
      notes.push(`The title was shortened to leave off the #${spec.series} hashtag, to fit the 60 characters search results show.`);
    }
  }
  const missing = [...new Set([...body.missing, ...title.missing])];
  if (missing.length) notes.unshift(`Still blank: ${missing.join(', ')}.`);
  if (title.text.length > 60) notes.push(`The title is ${title.text.length} characters. Search results cut a title off at about 60, so shorten the name if you can.`);

  // "New Zealand, England" (with a comma) is two tags; "new_zealand england" (no comma) is split at the spaces, as G2G does.
  const typedTags = clean(fields.tags);
  const extra = (typedTags.includes(',') ? typedTags.split(',') : typedTags.split(' ')).map(tagify).filter(Boolean);
  // ONS: the surname, then the two most common birthplaces. Cemeteries: the two best-represented surnames (the first two in the surnames
  // box). One Place Studies: the three best-represented surnames. A place or cemetery has its location tag first, then the surnames.
  const surnameTags = surnameList(fields.surnames).map(tagify).filter(Boolean);
  let tags;
  if (kind === 'ons') tags = [...spec.tags, tagify(name), ...(extra.length ? extra : placeTags)]; // the box wins once it is filled
  else if (kind === 'cemeteries') tags = [...spec.tags, ...extra, ...surnameTags.slice(0, 2)];
  else if (kind === 'ops') tags = [...spec.tags, ...extra, ...surnameTags.slice(0, 2)];
  else tags = [...spec.tags, ...extra];
  tags = [...new Set(tags.filter(Boolean))];
  if (kind === 'cemeteries' && !extra.length) notes.push('Add the location tag (the Look up button fills it in): the most specific place with a geographical WikiTree project, such as texas or canada, or else the country. Use underscores for spaces.');
  else if (kind === 'ops' && !extra.length) notes.push('Add the country or region as an extra tag (the Look up button fills it in): the most specific place with a geographical WikiTree project, such as new_zealand or england. Use underscores for spaces.');
  if (kind === 'projects' && !extra.length) notes.push("No G2G tag for the project was given. It is on the Project Showcase tab of the schedule sheet, in the \"G2G tag\" column (the tag the project page tells members to follow). Add it here.");
  if (kind === 'cemeteries') notes.push(cemeterySpace ? "The WikiTree ID/URL box gets the cemetery's Space page. G2G does not accept the category there (tested with Mount Pleasant Cemetery)." : 'Leave the WikiTree ID/URL box empty: G2G does not accept a category there (tested with Mount Pleasant Cemetery), and no Space page for the cemetery was given.');
  if (kind === 'projects') notes.push('Leave the WikiTree ID/URL box empty: G2G does not accept a project page there.');
  notes.push('The picture comes from WikiTree by address. If it does not appear after you paste, use the editor\'s picture button with the address shown under "Picture".');

  return {
    ok: missing.length === 0 && Boolean(name),
    title: title.text,
    titleLength: title.text.length,
    // G2G's ID/URL box takes a person or free-space page. It rejects a category, so a project post leaves it empty, and a cemetery post gives the cemetery's Space page if it has one (else empty).
    profileField: kind === 'projects' ? '' : kind === 'cemeteries' ? cemeterySpace : page,
    tags,
    body: body.text,
    image: { url, alt, file },
    notes: name ? notes : ['Type the name first.', ...notes],
  };
}

/**
 * Fills the forms from the week's picks made in the Showcase Picker (it keeps them in this browser; see js/app.js).
 * saved: the forms as last kept; chosen: { kind: { 'YYYY-MM-DD': { id, title, g2g } } }; dates: { kind: 'YYYY-MM-DD' } for the week.
 * A pick fills its form once. After that the leader's own edits are kept, until a different pick is made for that day.
 * A form kept for another post day is not used, so last week's study never shows as this week's.
 * Returns { values, picks } where picks says which showcases had a pick this week.
 */
export function applyPicks(saved, chosen, dates) {
  const values = {};
  const picks = {};
  for (const [kind, iso] of Object.entries(dates)) {
    const kept = saved && saved[kind];
    // forDate is the post day a form was kept for; forms from 0.8.10 and earlier have only the pick's date, or none.
    const keptFor = kept && (kept.forDate || String(kept.pickKey || '').split('|')[0]);
    const mine = kept && keptFor === iso ? kept : { social: {} };
    const pick = ((chosen && chosen[kind]) || {})[iso];
    if (!pick) { values[kind] = mine; continue; }
    const key = `${iso}|${pick.id}`;
    picks[kind] = { iso, title: pick.title, key };
    if (mine.pickKey === key) { values[kind] = mine; continue; }
    const id = String(pick.id || '').replace(/^custom:/, '');
    const facts = pick.g2g && pick.g2g.name ? pick.g2g : { name: id || pick.title, ...(pick.title && pick.title !== id ? { display: pick.title } : {}) };
    values[kind] = { social: {}, ...facts, pickKey: key };
  }
  return { values, picks };
}

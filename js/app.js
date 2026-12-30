// Showcase Picker: the page. Reads the data written by tools/export.mjs, shows one tab per showcase, and copies the
// placeholder values for a pick. It never writes post text and never sends anything anywhere.

import { VERSION, RELEASED, SOURCE_LINKS, WEEKDAYS, STALE_AFTER_DAYS, CEMETERY_RULES, BACKEND_URL, ROTATION } from './config.js';
import { addDays, formatDate, formatRange, formatShort, normalizeDate, planningMonday, todayISO } from './dates.js';
import { CONTINENTS } from './regions.js';
import { nameKey, regionName, underscored } from './build.js';
import { backendAddress, callBackend } from './backend.js';
import { browserStorage, createSession, signIn } from './login.js';
import { fetchSheetRow } from './sheetlinks.js';
import {
  cemeteryDates, g2gFields, g2gLink, placeholderBlock, placesNamedIn, plannedFor, projectsNamedIn, projectStatus, rankCandidates, rankProjects, regionFor, scheduleFor,
  studyDates, suggestOps, themeMatches, weeksSince, wikiRow, wikiRows,
} from './model.js';

const $ = (sel, root = document) => root.querySelector(sel);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const fmtNum = (n) => (n == null ? '' : n.toLocaleString('en-US'));

const params = new URLSearchParams(location.search);
// ?today=2026-12-03 pretends it is that day (handy for checking a week ahead of time).
const TODAY = normalizeDate(params.get('today')) || todayISO();

let data = {};
// Tabs run in the order of the week: Tuesday, Wednesday, Thursday, Friday.
const TABS = ['ons', 'ops', 'projects', 'cemeteries'];
// The week being planned. Planning runs on Thursday for the following week, so the week rolls over on Thursday.
const dateIn = (monday, kind) => addDays(monday, WEEKDAYS[kind] - 1);
const state = {
  tab: 'ons',
  monday: planningMonday(TODAY),
  target: Object.fromEntries(TABS.map((k) => [k, dateIn(planningMonday(TODAY), k)])),
  q: Object.fromEntries(TABS.map((k) => [k, ''])),
  sort: Object.fromEntries(TABS.map((k) => [k, { key: 'default', dir: 1 }])),
  filter: {
    projects: { type: '', hideScheduled: true, showOther: false },
    ons: { show: 'all' },
    ops: { status: 'next-up', continent: '' },
    cemeteries: { region: null, showAll: false },
  },
  values: {},
  wikiNote: {},
  picked: {},
  chosen: loadChosen(),
};

// ------------------------------------------------------------------------------------------------------ choices
// What was chosen for each showcase date is kept in this browser (localStorage), so it survives a reload. Nothing is sent
// anywhere. Shape: { ons: { '2026-12-08': { id, title, block } }, ops: {...}, projects: {...}, cemeteries: {...} }.

// A function, not a constant: loadChosen() runs while the state object is being built, before later constants exist.
function choiceKey() {
  return 'showcase-picker.chosen.v1';
}

function loadChosen() {
  try {
    const saved = JSON.parse(localStorage.getItem(choiceKey()) || '{}');
    return saved && typeof saved === 'object' ? saved : {};
  } catch {
    return {};
  }
}

function saveChosen() {
  try {
    localStorage.setItem(choiceKey(), JSON.stringify(state.chosen));
    return true;
  } catch {
    return false; // private browsing or storage turned off: the choice still works until the page is closed
  }
}

const chosenFor = (kind, iso = state.target[kind]) => (state.chosen[kind] || {})[iso] || null;
const rowMark = (kind, id) => {
  const c = chosenFor(kind);
  if (c && c.id === id) return 'is-chosen';
  return state.picked[kind] === id ? 'is-picked' : '';
};

// ---------------------------------------------------------------------------------------------------------------- data

async function loadData() {
  if (window.SHOWCASE_DATA) return window.SHOWCASE_DATA;
  const out = {};
  for (const name of ['projects', 'ons', 'ops', 'cemeteries', 'themes']) {
    try {
      const res = await fetch(`data/${name}.json`);
      if (res.ok) out[name] = await res.json();
    } catch {
      /* a missing file is reported below */
    }
  }
  return out;
}

// ----------------------------------------------------------------------------------------------------- shared helpers

const cmp = (a, b) => (typeof a === 'string' || typeof b === 'string' ? String(a).localeCompare(String(b), 'en', { numeric: true }) : a - b);

/** Sorts rows by a column. Blank values always go last, whichever way the column is sorted. */
function sortRows(rows, column, dir) {
  return [...rows].sort((a, b) => {
    const x = column.sort(a);
    const y = column.sort(b);
    const xn = x == null || x === '';
    const yn = y == null || y === '';
    if (xn || yn) return Number(xn) - Number(yn);
    return cmp(x, y) * dir;
  });
}

function tableHtml(kind, rows, columns, { rowClass, idOf }) {
  const s = state.sort[kind];
  const column = columns.find((c) => c.key === s.key);
  const list = column ? sortRows(rows, column, s.dir) : rows;
  const head = columns.map((c) => {
    if (!c.sort) return `<th scope="col">${esc(c.label)}</th>`;
    const aria = s.key === c.key ? (s.dir === 1 ? 'ascending' : 'descending') : 'none';
    return `<th scope="col" aria-sort="${aria}"${c.num ? ' class="sp-num"' : ''}><button type="button" data-sort="${c.key}">${esc(c.label)}</button></th>`;
  }).join('');
  const body = list.map((item) => {
    const id = idOf(item);
    const cls = rowClass ? rowClass(item) : '';
    const cells = columns.map((c) => `<td${c.num ? ' class="sp-num"' : ''}>${c.cell(item, id)}</td>`).join('');
    return `<tr class="${cls}" data-id="${esc(id)}">${cells}</tr>`;
  }).join('');
  return `<div class="sp-tablewrap"><table class="table table-hover table-striped sp-table"><thead><tr>${head}</tr></thead><tbody>${body || `<tr><td colspan="${columns.length}">Nothing matches.</td></tr>`}</tbody></table></div>`;
}

const copyButton = (kind, id, label = 'Copy values') =>
  `<button type="button" class="btn btn-secondary btn-sm" data-copy="${kind}" data-id="${esc(id)}">${label}</button>`;

/** "Choose" records this row as the pick for the tab's showcase date; pressing it again clears the choice. */
function chooseButton(kind, id) {
  const on = (chosenFor(kind) || {}).id === id;
  return `<button type="button" class="btn ${on ? 'btn-primary' : 'btn-outline-secondary'} btn-sm" data-choose="${kind}" data-id="${esc(id)}" aria-pressed="${on}">${on ? 'Chosen' : 'Choose'}</button>`;
}

/** "Copy wiki row": one table row for Space:Social_Media_Posts (table markup for the page, not post text). */
const wikiButton = (kind, id) =>
  `<button type="button" class="btn btn-secondary btn-sm" data-wikirow="${kind}" data-id="${esc(id)}" title="Copy a table row for Space:Social_Media_Posts">Copy wiki row</button>`;

/** Choose, Copy values, and Copy wiki row side by side, for the banners. */
const bannerButtons = (kind, id, copyLabel) => `${chooseButton(kind, id)} ${copyButton(kind, id, copyLabel)} ${wikiButton(kind, id)}`;

const pickCell = (kind, id) => `<span class="sp-pickbtns">${chooseButton(kind, id)} ${copyButton(kind, id)} ${wikiButton(kind, id)}</span>`;

const badge = (text, tone = '') => `<span class="sp-badge ${tone}">${esc(text)}</span>`;
const link = (url, text) => `<a href="${esc(url)}" target="_blank" rel="noopener">${esc(text)}</a>`;

function controlsHtml(kind, extra = '', { date = true } = {}) {
  const dateBox = date
    ? `<div><label for="Date-${kind}">Showcase date</label><input class="form-control" type="date" id="Date-${kind}" data-ctl="date" value="${state.target[kind]}"></div>`
    : '';
  return `<div class="sp-controls">${dateBox}${extra}
    <div class="sp-search"><label for="Search-${kind}">Search</label><input class="form-control" type="search" id="Search-${kind}" data-ctl="search" value="${esc(state.q[kind])}" autocomplete="off"></div></div>`;
}

const matches = (q, ...fields) => {
  const needle = q.trim().toLowerCase();
  return !needle || fields.some((f) => String(f ?? '').toLowerCase().includes(needle));
};

// Abby's rows for a date, as text lines for a banner.
function themeLines(row) {
  const lines = [];
  if (row.theme) lines.push(`<b>Connection Checkers theme:</b> ${esc(row.theme)}`);
  if (row.sponsor) lines.push(`<b>Project sponsor:</b> ${esc(row.sponsor)}`);
  if (row.qotw) lines.push(`<b>Question of the Week:</b> ${esc(row.qotw)}`);
  return lines.length ? lines : ['<span class="sp-muted">The row has no theme, sponsor, or question yet.</span>'];
}

const PRECISION_NOTE = { week: '', day: ' (one day)', month: ' (the whole month)' };

function themeBox(rows, iso, projects) {
  const found = themeMatches(rows, iso);
  if (!data.themes) return `<div class="box"><p class="sp-muted">Abby's schedule is not in this data, so there is no theme match.</p></div>`;
  if (!found.length) {
    return `<div class="box"><h3>Abby's schedule</h3><p>No row in the Coordinated Feature Schedule covers ${esc(formatDate(iso))}.</p></div>`;
  }
  const named = new Map();
  if (projects) found.forEach((row) => projectsNamedIn(row, projects).forEach((m) => { if (!named.has(m.project.name)) named.set(m.project.name, { ...m, row }); }));
  const paragraphs = found.map((row, i) =>
    `<p${i ? ' class="sp-muted"' : ''}><b>${esc(formatRange(row.start, row.end))}${PRECISION_NOTE[row.precision]}</b><br>${themeLines(row).join('<br>')}</p>`).join('');
  const chips = [...named.values()].map(({ project }) => bannerButtons('projects', project.name, `Copy values for ${esc(project.display)}`)).join('');
  const heading = named.size
    ? `Theme match: ${[...named.values()].map((m) => esc(m.project.display)).join(', ')}`
    : projects ? "Abby's schedule: no project is named" : "Abby's schedule";
  // A matched project may already be on the Upcoming tab (or was featured lately): say so, so the match is not a surprise.
  const notes = [...named.values()].map(({ project }) => {
    const status = projectStatus(project, TODAY);
    if (status === 'scheduled') return `<p class="sp-muted">${esc(project.display)} is already on the Upcoming tab for ${esc(formatDate(project.lastFeatured))}.</p>`;
    if (status === 'featured') return `<p class="sp-muted">${esc(project.display)} was last featured ${esc(formatDate(project.lastFeatured))}.</p>`;
    return '';
  }).join('');
  return `<div class="box${named.size ? ' green' : ''}"><h3>${heading}</h3>${paragraphs}${notes}${chips ? `<div class="sp-chips">${chips}</div>` : ''}</div>`;
}

// ------------------------------------------------------------------------------------------------------------ projects
/** Free space pages and retired projects are hidden unless the box is ticked (or the week's theme names one), since they are rarely the week's feature. */
const isOther = (p) => p.freeSpace || p.retired;
const otherLabel = (p) => (p.retired ? 'retired' : 'free space');

function projectRows() {
  const d = data.projects;
  if (!d) return [];
  const target = state.target.projects;
  const named = new Map();
  themeMatches(data.themes && data.themes.rows, target).forEach((row) =>
    projectsNamedIn(row, d.projects).forEach((m) => { if (!named.has(m.project.name)) named.set(m.project.name, { row, field: m.field }); }));
  const ranked = rankProjects(d.projects, TODAY).map((p) => ({
    ...p,
    status: projectStatus(p, TODAY),
    weeks: p.lastFeatured && p.lastFeatured <= TODAY ? weeksSince(p.lastFeatured, TODAY) : null,
    match: named.get(p.name) || null,
  }));
  // Default order: theme matches first, then the model's order (never featured, then longest since).
  return [...ranked.filter((p) => p.match), ...ranked.filter((p) => !p.match)];
}

const projectColumns = [
  { key: 'project', label: 'Project', sort: (p) => p.display, cell: (p) => `${link(p.url, p.display)}${p.match ? ` ${badge('Theme match', 'green')}` : ''}${isOther(p) ? ` ${badge(otherLabel(p), 'gold')}` : ''}` },
  { key: 'type', label: 'Type', sort: (p) => p.type, cell: (p) => esc(p.type) },
  { key: 'members', label: 'Members', num: true, sort: (p) => p.members, cell: (p) => `<span class="mono">${fmtNum(p.members)}</span>` },
  { key: 'started', label: 'Started', num: true, sort: (p) => p.yearStarted, cell: (p) => `<span class="mono">${p.yearStarted ?? ''}</span>` },
  {
    key: 'last', label: 'Last featured', sort: (p) => p.lastFeatured,
    cell: (p) => p.status === 'never' ? '<span class="sp-muted">never</span>'
      : `<span class="mono">${esc(formatShort(p.lastFeatured))}</span>${p.status === 'scheduled' ? ` ${badge('scheduled', 'gold')}` : ''}`,
  },
  { key: 'weeks', label: 'Weeks since', num: true, sort: (p) => (p.status === 'never' ? 9999 : p.weeks), cell: (p) => `<span class="mono">${p.status === 'never' ? '' : p.weeks ?? ''}</span>` },
  { key: 'theme', label: 'Theme', sort: (p) => (p.match ? 0 : 1), cell: (p) => p.match ? esc(p.match.field === 'sponsor' ? 'Named as project sponsor' : 'Named in the theme') : '' },
  {
    key: 'image', label: 'Image', sort: (p) => p.image.value,
    cell: (p) => p.image.kind === 'odd' ? badge(`Check: "${p.image.value}"`, 'red') : p.image.kind === 'none' ? '<span class="sp-muted">none</span>' : `<span class="mono">${esc(p.image.value)}</span>`,
  },
  { label: 'Pick', cell: (p, id) => pickCell('projects', id) },
];

function projectsBanner() {
  const d = data.projects;
  if (!d) return '';
  const target = state.target.projects;
  const slot = d.slots.find((s) => s.date === target);
  const upcoming = d.slots.filter((s) => s.date >= target).slice(0, 5)
    .map((s) => `${esc(formatShort(s.date))}: ${s.open ? '<i>open</i>' : esc(s.pick.replace(/_/g, ' '))}`).join(' &middot; ');
  const slotLine = slot
    ? (slot.open ? `The Upcoming tab has ${esc(formatDate(target))} open.` : `The Upcoming tab already has <b>${esc(slot.pick.replace(/_/g, ' '))}</b> for ${esc(formatDate(target))}.`)
    : `The Upcoming tab has no Thursday slot for ${esc(formatDate(target))}.`;
  return `${themeBox(data.themes && data.themes.rows, target, d.projects)}<p class="sp-muted">${slotLine}${upcoming ? ` Next slots: ${upcoming}.` : ''}</p>`;
}

function projectsControls() {
  const types = [...new Set((data.projects ? data.projects.projects : []).map((p) => p.type).filter(Boolean))].sort();
  const f = state.filter.projects;
  const extra = `<div><label for="Type-projects">Type</label><select class="form-select" id="Type-projects" data-ctl="type"><option value="">All types</option>${types.map((t) => `<option${f.type === t ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select></div>
    <label class="sp-check"><input class="form-check-input" type="checkbox" data-ctl="hideScheduled"${f.hideScheduled ? ' checked' : ''}> Hide projects already scheduled</label>
    <label class="sp-check"><input class="form-check-input" type="checkbox" data-ctl="showOther"${f.showOther ? ' checked' : ''}> Show free space and retired pages</label>`;
  return controlsHtml('projects', extra);
}

function projectsTable() {
  const f = state.filter.projects;
  const all = projectRows();
  const rows = all.filter((p) => (!f.type || p.type === f.type) && (!f.hideScheduled || p.status !== 'scheduled') && (f.showOther || !isOther(p) || p.match) && matches(state.q.projects, p.display, p.type, p.name));
  const hidden = f.showOther ? [] : all.filter((p) => isOther(p) && !p.match);
  const hiddenNote = hidden.length ? ` ${hidden.length} free space or retired page${hidden.length === 1 ? ' is' : 's are'} hidden (${hidden.map((p) => esc(p.display)).join(', ')}); tick "Show free space and retired pages" to include ${hidden.length === 1 ? 'it' : 'them'}.` : '';
  return `<p class="sp-count">${rows.length} of ${all.length} projects. Default order: theme matches, then never featured (largest first), then longest since featured.${hiddenNote}</p>${tableHtml('projects', rows, projectColumns, { idOf: (p) => p.name, rowClass: (p) => `${p.match ? 'is-target ' : ''}${rowMark('projects', p.name)}` })}`;
}

// ------------------------------------------------------------------------------------------------------------------ ONS

function onsRows() {
  const d = data.ons;
  if (!d) return [];
  const rows = d.studies.map((s) => ({ ...s, ...studyDates(s.dates, TODAY) }));
  return rows.sort((a, b) => (a.next && b.next ? a.next.localeCompare(b.next) : a.next ? -1 : b.next ? 1 : a.surname.localeCompare(b.surname)));
}

const onsColumns = [
  { key: 'surname', label: 'Surname', sort: (s) => s.surname, cell: (s) => link(s.url, s.surname) },
  { key: 'profiles', label: 'Profiles', num: true, sort: (s) => s.profiles, cell: (s) => `<span class="mono">${fmtNum(s.profiles)}</span>${s.profiles === 0 ? ` ${badge('0 profiles', 'red')}` : ''}` },
  { key: 'last', label: 'Last posted', sort: (s) => s.last, cell: (s) => (s.last ? `<span class="mono">${esc(formatShort(s.last))}</span>` : '<span class="sp-muted">never</span>') },
  { key: 'next', label: 'Next scheduled', sort: (s) => s.next, cell: (s) => (s.next ? `<span class="mono">${esc(formatShort(s.next))}</span>` : '<span class="sp-muted">nothing scheduled</span>') },
  { label: 'Pick', cell: (s, id) => pickCell('ons', id) },
];

function onsBanner() {
  if (!data.ons) return '';
  const target = state.target.ons;
  // The theme and sponsor can point to a surname (a proposed notable's, say), so they sit next to the list.
  const theme = themeBox(data.themes && data.themes.rows, target, null);
  const due = onsRows().filter((s) => s.dates.includes(target));
  if (!due.length) return `${theme}<div class="box"><h3>Scheduled for ${esc(formatDate(target))}</h3><p>No surname has this date yet. Pick one from the list below.</p></div>`;
  return `${theme}<div class="box green"><h3>Scheduled for ${esc(formatDate(target))}</h3>${due.map((s) => `<p><b>${esc(s.surname)}</b>${s.profiles == null ? '' : `, ${fmtNum(s.profiles)} profiles`} ${bannerButtons('ons', s.surname)}</p>`).join('')}</div>`;
}

function onsControls() {
  const f = state.filter.ons;
  const extra = `<div><label for="Show-ons">Show</label><select class="form-select" id="Show-ons" data-ctl="show">
    <option value="all"${f.show === 'all' ? ' selected' : ''}>All studies</option>
    <option value="scheduled"${f.show === 'scheduled' ? ' selected' : ''}>With a date coming up</option>
    <option value="none"${f.show === 'none' ? ' selected' : ''}>Nothing scheduled</option></select></div>`;
  return controlsHtml('ons', extra);
}

function onsTable() {
  const f = state.filter.ons;
  const all = onsRows();
  const rows = all.filter((s) => (f.show === 'all' || (f.show === 'scheduled' ? s.next : !s.next)) && matches(state.q.ons, s.surname));
  return `<p class="sp-count">${rows.length} of ${all.length} studies. Sorted by the next scheduled date until you pick another column.</p>${tableHtml('ons', rows, onsColumns, { idOf: (s) => s.surname, rowClass: (s) => `${s.dates.includes(state.target.ons) ? 'is-target ' : ''}${rowMark('ons', s.surname)}` })}`;
}

// ------------------------------------------------------------------------------------------------------------------ OPS

/** The week's theme rows for the Wednesday, and which next-up studies they name. */
function opsWeek() {
  const rows = themeMatches(data.themes && data.themes.rows, state.target.ops);
  const nextUp = data.ops ? data.ops.places.filter((p) => p.status === 'next-up') : [];
  const named = new Map();
  rows.forEach((row) => placesNamedIn(row, nextUp).forEach((m) => { if (!named.has(m.place.name)) named.set(m.place.name, { row, field: m.field, term: m.term }); }));
  const projects = new Map();
  rows.forEach((row) => projectsNamedIn(row, data.projects ? data.projects.projects : []).forEach((m) => { if (!projects.has(m.project.name)) projects.set(m.project.name, m.project); }));
  return { rows, named, projects };
}

function opsRows() {
  if (!data.ops) return [];
  const { named } = opsWeek();
  const places = data.ops.places.map((p) => ({ ...p, match: named.get(p.name) || null }));
  // Default order: theme matches first, then the Trello list order.
  return [...places.filter((p) => p.match), ...places.filter((p) => !p.match)];
}

const FIELD_NOTE = { theme: 'named in the Connection Checkers theme', sponsor: 'named as the project sponsor', qotw: 'named in the Question of the Week' };

const opsColumns = [
  { key: 'place', label: 'Place', sort: (p) => p.name, cell: (p) => `${esc(p.name)}${p.match ? ` ${badge('Theme match', 'green')}` : ''}` },
  { key: 'status', label: 'Status', sort: (p) => p.status, cell: (p) => (p.status === 'next-up' ? `${badge('Next up', 'green')}${p.position === 1 ? ` ${badge('Top of the list', 'gold')}` : ''}` : badge('Done')) },
  { key: 'continent', label: 'Continent', sort: (p) => p.continent, cell: (p) => (p.continent ? esc(p.continent) : '<span class="sp-muted">Unknown</span>') },
  { key: 'due', label: 'Due date', sort: (p) => p.due, cell: (p) => (p.due ? `<span class="mono">${esc(formatShort(p.due))}</span>` : '') },
  { key: 'position', label: 'Place in list', num: true, sort: (p) => p.position, cell: (p) => `<span class="mono">${p.position}</span>` },
  { key: 'theme', label: 'Theme', sort: (p) => (p.match ? 0 : 1), cell: (p) => (p.match ? esc(FIELD_NOTE[p.match.field]) : '') },
  { label: 'Space page', cell: (p) => `${link(p.link, 'Open')}${p.linkFrom === 'name' ? ` ${badge('check', 'gold')}` : ''}` },
  { label: 'Pick', cell: (p, id) => pickCell('ops', id) },
];

/** The continents around the date, and the study that would vary them (the longest gap, with a study waiting). */
function varietyBox(target, { lead }) {
  const places = data.ops.places;
  const { ranking, continent, place, unknown } = suggestOps(places, target);
  const chips = ranking.map((r) => {
    const when = r.last ? `last ${esc(formatShort(r.last))}` : 'never used';
    const ahead = r.next ? `, next ${esc(formatShort(r.next))}` : '';
    const tone = r.continent === continent ? ' sp-chip-suggested' : '';
    return `<li class="sp-chip${tone}"><b>${esc(r.continent)}</b><br><span class="sp-muted">${when}${ahead}. ${r.recent} in 8 weeks either side. ${r.waiting} waiting.</span></li>`;
  }).join('');
  const suggestion = place
    ? `<p>${lead}<b>${esc(place.name)}</b> (${esc(continent)}, ${r0(ranking, continent)}) ${bannerButtons('ops', place.name)}</p>`
    : '<p class="sp-muted">No next-up study has a known continent, so there is nothing to suggest.</p>';
  const warn = unknown ? `<p class="sp-muted">${unknown} next-up ${unknown === 1 ? 'study has' : 'studies have'} no known continent and ${unknown === 1 ? 'is' : 'are'} left out of the suggestion.</p>` : '';
  return `<div class="box"><h3>Vary the continent</h3><p class="sp-muted">Built from the due dates on the Trello cards: done studies are past Wednesdays, and a next-up card with a due date is already picked.</p><ul class="sp-chips sp-continents">${chips}</ul>${suggestion}${warn}</div>`;
}

function r0(ranking, continent) {
  const r = ranking.find((x) => x.continent === continent);
  return r.last ? `last used ${esc(formatShort(r.last))}` : 'not used before';
}

function opsBanner() {
  const d = data.ops;
  if (!d) return '';
  const target = state.target.ops;
  const { rows, named, projects } = opsWeek();
  const planned = plannedFor(d.places, target);
  const week = rows.map((row, i) => `<p${i ? ' class="sp-muted"' : ''}><b>${esc(formatRange(row.start, row.end))}${PRECISION_NOTE[row.precision]}</b><br>${themeLines(row).join('<br>')}</p>`).join('');
  let lead;
  if (planned) {
    lead = `<div class="box green"><h3>Already picked for ${esc(formatDate(target))}: ${esc(planned.name)}</h3>
      <p>The Trello card has this due date. ${planned.status === 'done' ? 'It is on the Social Media Showcase list.' : 'It is still on the #OnePlaceWednesday list.'}</p>${week}<div class="sp-chips">${bannerButtons('ops', planned.name, `Copy values for ${esc(planned.name)}`)}</div></div>`;
  } else if (named.size) {
    const buttons = [...named.keys()].map((n) => bannerButtons('ops', n, `Copy values for ${esc(n)}`)).join('');
    lead = `<div class="box green"><h3>Theme match: ${[...named.keys()].map(esc).join(', ')}</h3>
      <p>${[...named.entries()].map(([n, m]) => `${esc(n)} is ${FIELD_NOTE[m.field]}.`).join(' ')}</p>${week}<div class="sp-chips">${buttons}</div></div>`;
  } else {
    const hint = projects.size ? `<p>This week names the ${[...projects.values()].map((p) => esc(p.display)).join(' and ')} project, so a study in or near ${projects.size > 1 ? 'those places' : 'that place'} would fit.</p>` : '';
    lead = `<div class="box"><h3>No study matches the week of ${esc(formatDate(target))}</h3>
      <p>None of the next-up studies is named in this week's theme, project sponsor, or Question of the Week. <b>Choose one, or vary the continent below.</b></p>${hint}${week || "<p class=\"sp-muted\">Abby's schedule has no row for this date.</p>"}</div>`;
  }
  const variety = varietyBox(target, { lead: planned || named.size ? 'To vary the continent instead: ' : 'Suggested, to vary the continent: ' });
  const partial = Object.values(d.lists).filter((l) => !l.complete);
  const note = partial.length
    ? `<p class="sp-muted">${partial.map((l) => `Only the first ${l.count} cards of "${esc(l.name)}" were read`).join('. ')}, so the lists here can be shorter than on the board. ${link(SOURCE_LINKS.trello, 'Open the Trello board')} for the rest.</p>`
    : '';
  const built = d.places.filter((p) => p.status === 'next-up' && p.linkFrom === 'name').length;
  return `${lead}${variety}${note}<p class="sp-muted">The Space page link comes from the Trello card description${built ? `; ${built} next-up ${built === 1 ? 'card has' : 'cards have'} none, so ${built === 1 ? 'its link is' : 'their links are'} built from the name (marked "check")` : ''}. The image is not tracked here.</p>`;
}

function opsControls() {
  const f = state.filter.ops;
  const extra = `<div><label for="Status-ops">Status</label><select class="form-select" id="Status-ops" data-ctl="status">
    <option value=""${f.status === '' ? ' selected' : ''}>All</option>
    <option value="next-up"${f.status === 'next-up' ? ' selected' : ''}>Next up</option>
    <option value="done"${f.status === 'done' ? ' selected' : ''}>Done</option></select></div>
    <div><label for="Continent-ops">Continent</label><select class="form-select" id="Continent-ops" data-ctl="continent">
    <option value="">All</option>${[...CONTINENTS, 'Unknown'].map((c) => `<option value="${esc(c)}"${f.continent === c ? ' selected' : ''}>${esc(c)}</option>`).join('')}</select></div>`;
  return controlsHtml('ops', extra);
}

function opsTable() {
  const f = state.filter.ops;
  const all = opsRows();
  const rows = all.filter((p) => (!f.status || p.status === f.status)
    && (!f.continent || (f.continent === 'Unknown' ? !p.continent : p.continent === f.continent))
    && matches(state.q.ops, p.name, p.continent));
  return `<p class="sp-count">${rows.length} of ${all.length} studies read from Trello. Default order: theme matches, then the Trello list order.</p>${tableHtml('ops', rows, opsColumns, { idOf: (p) => p.name, rowClass: (p) => `${p.match ? 'is-target ' : ''}${rowMark('ops', p.name)}` })}`;
}

// ------------------------------------------------------------------------------------------------------------ cemeteries

function cemeteryRegion() {
  const d = data.cemeteries;
  return d ? regionFor(d.schedule, state.target.cemeteries) : '';
}

function cemeteryRows() {
  const d = data.cemeteries;
  if (!d) return [];
  const f = state.filter.cemeteries;
  const region = f.region == null ? cemeteryRegion() : f.region;
  // A cemetery already on the schedule drops off the candidate list when it is rebuilt, so the schedule's own rows are added to
  // the table: that is where their showcase dates show. They count as used (so they do not qualify) unless they are this date's own.
  const listed = new Set(d.candidates.map((c) => nameKey(c.name)));
  const scheduled = d.schedule.filter((r) => r.name && !listed.has(nameKey(r.name)))
    .map((r) => ({ name: r.name, region: r.region, profiles: r.profiles, url: r.url }));
  return rankCandidates({ candidates: d.candidates.concat(scheduled), schedule: d.schedule, region, targetISO: state.target.cemeteries })
    .map((c) => ({ ...c, ...cemeteryDates(c.name, d.schedule, TODAY) }));
}

const cemeteryColumns = [
  { key: 'rank', label: '#', num: true, sort: (c) => c.rank, cell: (c) => `<span class="mono">${c.rank ?? ''}</span>` },
  { key: 'cemetery', label: 'Cemetery', sort: (c) => c.name, cell: (c) => link(c.url, c.name) },
  { key: 'region', label: 'Region', sort: (c) => c.region, cell: (c) => esc(c.region) },
  { key: 'profiles', label: 'Profiles', num: true, sort: (c) => c.profiles, cell: (c) => `<span class="mono">${fmtNum(c.profiles)}</span>` },
  { key: 'last', label: 'Last featured', sort: (c) => c.last || '', cell: (c) => (c.last ? `<span class="mono">${esc(formatShort(c.last))}</span>` : '<span class="sp-muted">never</span>') },
  { key: 'next', label: 'Next scheduled', sort: (c) => c.next || '', cell: (c) => (c.next ? `<span class="mono">${esc(formatShort(c.next))}</span>` : '<span class="sp-muted">nothing scheduled</span>') },
  { key: 'status', label: 'Status', sort: (c) => Number(!c.eligible), cell: (c) => (c.eligible ? badge('Qualifies', 'green') : badge(c.reason, 'gold')) },
  { label: 'Pick', cell: (c, id) => pickCell('cemeteries', id) },
];

/** Past Fridays that have a cemetery and still say Proposed (or nothing). The backend works the same list out again from the sheet. */
function pastWeeksPending() {
  const d = data.cemeteries;
  return d ? d.schedule.filter((r) => r.name && r.date < TODAY && /^(proposed)?$/i.test(String(r.status || '').trim())) : [];
}

function pastWeeksBox() {
  const pending = pastWeeksPending();
  if (!pending.length) return '';
  const when = pending.map((r) => formatShort(r.date)).join(', ');
  const n = `${pending.length} past ${pending.length === 1 ? 'Friday still says' : 'Fridays still say'} Proposed (${esc(when)})`;
  return `<div class="box"><p>${n}.${backend.unlocked ? '' : ' Sign in with WikiTree to mark them Posted.'}</p>${backend.unlocked
    ? '<div class="sp-chips"><button type="button" class="btn btn-primary btn-sm" data-closeout="1">Mark them Posted</button></div>' : ''}</div>`;
}

function cemeteriesBanner() {
  const d = data.cemeteries;
  if (!d) return '';
  const target = state.target.cemeteries;
  const region = cemeteryRegion();
  const row = scheduleFor(d.schedule, target);
  const proposed = row && row.name
    ? `<p>On the sheet for ${esc(formatDate(target))}: <b>${esc(row.name)}</b>${row.profiles == null ? '' : `, ${fmtNum(row.profiles)} profiles`}${row.status ? ` (${esc(row.status)})` : ''} ${bannerButtons('cemeteries', row.name)}</p>`
    : `<p>Nothing is on the sheet yet for ${esc(formatDate(target))}.</p>`;
  const regionBox = `<div class="box${row && row.name ? '' : ' green'}"><h3>Region of the week: ${esc(region || 'not known')}</h3>${proposed}
    <p class="sp-muted">A cemetery qualifies with at least ${CEMETERY_RULES.minProfiles} profiles and no spot on the schedule within ${CEMETERY_RULES.noRepeatMonths} months of this date, before or after. If the theme or sponsor below suggests a cemetery or type, use it even if it breaks the rotation, and note it on the sheet.</p></div>`;
  const next = d.schedule.filter((r) => r.date > target).slice(0, 4)
    .map((r) => `${esc(formatShort(r.date))}: ${esc(r.region)}${r.name ? `, ${esc(r.name.split(',')[0])}` : ''}`).join(' &middot; ');
  return `${pastWeeksBox()}${themeBox(data.themes && data.themes.rows, target, null)}${regionBox}${next ? `<p class="sp-muted">Next Fridays: ${next}.</p>` : ''}`;
}

function cemeteriesControls() {
  const d = data.cemeteries;
  const f = state.filter.cemeteries;
  const regions = [...new Set((d ? d.candidates : []).map((c) => c.region))].sort();
  const current = f.region == null ? cemeteryRegion() : f.region;
  const extra = `<div><label for="Region-cemeteries">Region</label><select class="form-select" id="Region-cemeteries" data-ctl="region"><option value=""${current === '' ? ' selected' : ''}>All regions</option>${regions.map((r) => `<option${r.toLowerCase() === String(current).toLowerCase() ? ' selected' : ''}>${esc(r)}</option>`).join('')}</select></div>
    <label class="sp-check"><input class="form-check-input" type="checkbox" data-ctl="showAll"${f.showAll ? ' checked' : ''}> Also show candidates that do not qualify</label>`;
  return controlsHtml('cemeteries', extra);
}

function cemeteriesTable() {
  const f = state.filter.cemeteries;
  const ranked = cemeteryRows().filter((c) => matches(state.q.cemeteries, c.name, c.region));
  const eligible = ranked.filter((c) => c.eligible);
  eligible.forEach((c, i) => { c.rank = i + 1; });
  const rows = f.showAll ? ranked : eligible;
  const left = ranked.length - eligible.length;
  const captured = data.cemeteries && data.cemeteries.sources.find((s) => /Candidates/.test(s.source));
  return `<p class="sp-count">${eligible.length} qualify${left ? `, ${left} left out${f.showAll ? ' (shown with the reason)' : ''}` : ''}. Ranked by profile count.${captured ? ` Candidate list read ${esc(shortWhen(captured.capturedAt))}.` : ''}</p>${tableHtml('cemeteries', rows, cemeteryColumns, { idOf: (c) => c.name, rowClass: (c) => `${c.eligible ? '' : 'is-muted '}${rowMark('cemeteries', c.name)}` })}`;
}

// ------------------------------------------------------------------------------------------------------------ planning week

/** Abby's theme, sponsor, and question for the planning week, so they are seen before picking on any tab. */
function weekThemeHtml() {
  if (!data.themes) return '';
  const rows = [...new Set(TABS.flatMap((k) => themeMatches(data.themes.rows, state.target[k])))];
  if (!rows.length) return `<div class="mt-1">Abby's schedule has no theme for this week yet.</div>`;
  return rows.map((row) => `<div class="mt-1">${themeLines(row).join(' · ')}${row.precision === 'week' ? '' : ` <span class="sp-muted">${esc(formatRange(row.start, row.end))}${PRECISION_NOTE[row.precision]}</span>`}</div>`).join('');
}

function renderWeek() {
  const fri = addDays(state.monday, 4);
  const days = TABS.slice().sort((a, b) => WEEKDAYS[a] - WEEKDAYS[b]).map((k) => `${esc(formatShort(state.target[k]))} ${esc(VIEWS[k].short)}`).join(' · ');
  const thisWeek = planningMonday(TODAY);
  $('#Week').innerHTML = `<div class="sp-week"><div><b>Planning week: ${esc(formatRange(state.monday, fri))}</b>
    <span class="sp-muted">${days}</span>${weekThemeHtml()}</div>
    <div class="sp-weekbtns"><button type="button" class="btn btn-secondary btn-sm" data-week="-1">Previous week</button>
    <button type="button" class="btn btn-secondary btn-sm" data-week="1">Next week</button>
    ${state.monday === thisWeek ? '' : '<button type="button" class="btn btn-secondary btn-sm" data-week="0">Back to the planning week</button>'}</div></div>
    <p class="sp-muted">Planning runs on Thursday for the following week, so Liza can update the live social media posts page on Friday for the Saturday roundup.</p>`;
}

function setWeek(monday) {
  state.monday = monday;
  for (const k of TABS) state.target[k] = dateIn(monday, k);
  state.filter.cemeteries.region = null;
  for (const k of TABS) renderPanel(k);
  renderWeek();
  renderPicks();
}

// ---------------------------------------------------------------------------------------------------------------- tabs

const VIEWS = {
  projects: { short: 'PSH', title: 'Project Showcase', blurb: 'Thursday. The pool is every project on the Project Showcase tab.', controls: projectsControls, banner: projectsBanner, table: projectsTable, rows: projectRows, id: (p) => p.name, pick: (p) => p.display },
  ons: { short: 'ONS', title: 'One Name Tuesday', blurb: 'Tuesday. Studies come from ONS Profiles and ONS Showcase.', controls: onsControls, banner: onsBanner, table: onsTable, rows: onsRows, id: (s) => s.surname, pick: (s) => s.surname },
  ops: { short: 'OPS', title: 'One Place Wednesday', blurb: 'Wednesday. Studies come from the Trello board.', controls: opsControls, banner: opsBanner, table: opsTable, rows: opsRows, id: (p) => p.name, pick: (p) => p.name },
  cemeteries: { short: 'CSH', title: 'Cemetery Showcase', blurb: 'Friday. Candidates come from the monthly Cemetery Candidates list.', controls: cemeteriesControls, banner: cemeteriesBanner, table: cemeteriesTable, rows: () => (data.cemeteries ? data.cemeteries.candidates.concat(data.cemeteries.schedule.filter((r) => r.name)) : []), id: (c) => c.name, pick: (c) => c.name },
};

// What can be typed in for a pick that is not in the list (a study prepared on Trello after the last refresh, a different surname,
// a project or cemetery that is not in the pool). Each field becomes one placeholder line.
const CUSTOM_FIELDS = {
  ons: [['name', 'Surname', true]],
  ops: [['name', 'Place', true], ['link', 'Space page link', false], ['image', 'Image', false]],
  projects: [['name', 'Project name', true], ['link', 'Project page link', false], ['image', 'Image', false]],
  cemeteries: [['name', 'Cemetery category name', true], ['profiles', 'Profiles', false], ['link', 'Category link', false], ['region', 'Region', false]],
};

/** An item shaped like the rows of that tab, so placeholderBlock() builds the same lines for a typed-in pick. */
function customItem(kind, v) {
  const name = (v.name || '').trim();
  const typed = (v.link || '').trim();
  if (kind === 'ons') return { surname: name };
  if (kind === 'ops') return { name, link: typed || `https://www.wikitree.com/wiki/Space:${underscored(name)}_One_Place_Study` };
  if (kind === 'projects') return { name, url: typed || `https://www.wikitree.com/wiki/Project:${underscored(name)}`, image: v.image ? { kind: 'file', value: v.image.trim() } : { kind: 'none', value: '' } };
  return { name, profiles: v.profiles ? Number(String(v.profiles).replace(/[^\d]/g, '')) || null : null, url: typed || `https://www.wikitree.com/wiki/Category:${underscored(name)}` };
}

/** The regions a cemetery can be in: those of the candidate list and of the rotation. */
const cemeteryRegions = () => [...new Set([...(data.cemeteries ? data.cemeteries.candidates.map((c) => c.region) : []), ...ROTATION].filter(Boolean))].sort();

function customForm(kind) {
  const fields = CUSTOM_FIELDS[kind].map(([key, label, required]) => {
    const control = key === 'region'
      ? `<select class="form-select" id="Custom-${kind}-${key}"><option value="">Keep the week's region</option>${cemeteryRegions().map((r) => `<option>${esc(r)}</option>`).join('')}</select>`
      : `<input class="form-control" id="Custom-${kind}-${key}" type="text" autocomplete="off">`;
    return `<div><label for="Custom-${kind}-${key}">${esc(label)}${required ? '' : ' <span class="sp-muted">(optional)</span>'}</label>${control}</div>`;
  }).join('');
  return `<details class="sp-custom"><summary>Pick one that is not in the list</summary>
    <div class="sp-controls">${fields}<div class="sp-customgo"><button type="button" class="btn btn-secondary btn-sm" data-custom="${kind}">Choose this one</button></div></div>
    <p class="sp-muted">Use this for a study prepared after the last refresh, or a different pick. The link is built from the name if you leave it empty, so check that it opens.</p></details>`;
}

/**
 * "Make the G2G post": opens the G2G post page with the form filled in from the pick. Empty when the pick is not in the data.
 * rel="opener" (it is our own page) makes the browser copy this tab's sign-in to the new tab; with "noopener" it would ask for a sign-in again.
 */
function g2gButton(kind, c, small = true) {
  const item = itemForChoice(kind, c);
  const href = item ? g2gLink(kind, item) : '';
  return href ? `<a class="btn btn-secondary${small ? ' btn-sm' : ''}" href="${esc(href)}" target="_blank" rel="opener" title="Opens the G2G post page with this pick filled in">Make the G2G post</a>` : '';
}

/** The region of a cemetery pick: the candidate list's, or the one chosen on the typed-in form; '' when it is not known. */
function cemeteryPickRegion(c) {
  if (c.custom) return regionName((c.fields && c.fields.region) || '');
  const cand = data.cemeteries ? data.cemeteries.candidates.find((x) => nameKey(x.name) === nameKey(c.title)) : null;
  return cand ? cand.region : '';
}

/** Says so when a cemetery pick is in another region than the week's rotation, since the sheet's Region cell then changes. */
function regionHint(kind, c) {
  if (kind !== 'cemeteries') return '';
  const week = cemeteryRegion();
  const own = cemeteryPickRegion(c);
  if (!own || !week || nameKey(own) === nameKey(week)) return '';
  const next = backend.unlocked ? 'The write button changes the Region for this week to match.' : 'Sign in with WikiTree and the write button changes the Region for this week to match.';
  return `<p class="sp-muted">This cemetery is in ${esc(own)}, and the rotation says ${esc(week)} for this week. ${next}</p>`;
}

/** The pick for the tab's date, with its values, shown above the rest of the tab so it cannot be missed. */
function chosenBox(kind) {
  const c = chosenFor(kind);
  if (!c) return '';
  return `<div class="box green sp-chosenbox"><h3>Your pick for ${esc(formatDate(state.target[kind]))}: ${esc(c.title)}${c.custom ? ' <span class="sp-badge gold">typed in</span>' : ''}</h3>
    <pre>${esc(c.block)}</pre><div class="sp-chips"><button type="button" class="btn btn-secondary btn-sm" data-copychosen="${kind}">Copy values</button>
    <button type="button" class="btn btn-secondary btn-sm" data-wikichosen="${kind}" title="Copy a table row for Space:Social_Media_Posts">Copy wiki row</button>
    <button type="button" class="btn btn-outline-secondary btn-sm" data-clear="${kind}">Clear the pick</button>
    ${g2gButton(kind, c)}
    ${writeButton(kind, c)}</div>${writeNote(c)}${regionHint(kind, c)}</div>`;
}

/** Anything the last wiki row copy found worth checking, kept until the next copy so it is not lost with the toast. */
const wikiNoteBox = (kind) => (state.wikiNote[kind] && state.wikiNote[kind].length
  ? `<div class="status yellow"><b>Check the wiki row you copied:</b> ${state.wikiNote[kind].map(esc).join(' ')}</div>` : '');

const bannerHtml = (kind) => `${wikiNoteBox(kind)}${chosenBox(kind)}${VIEWS[kind].banner()}${customForm(kind)}`;

function missingBox(kind) {
  if (backend.url && !backend.unlocked) return `<div class="status">Sign in with WikiTree (above) to load the ${esc(VIEWS[kind].title)} data from the sheets and Trello.</div>`;
  return `<div class="status red">There is no ${esc(VIEWS[kind].title)} data yet. Refresh the data (see the README), then reload this page.</div>`;
}

function renderPanel(kind) {
  const v = VIEWS[kind];
  const panel = $(`#Panel-${kind}`);
  if (!data[kind]) {
    panel.innerHTML = `<h2>${v.title}</h2>${missingBox(kind)}`;
    return;
  }
  panel.innerHTML = `<h2>${v.title}</h2><p class="sp-muted">${v.blurb}</p>${v.controls()}<div id="Banner-${kind}">${bannerHtml(kind)}</div><div id="Values-${kind}">${valuesHtml(kind)}</div><div id="Table-${kind}">${v.table()}</div>`;
}

function renderBannerAndTable(kind) {
  $(`#Banner-${kind}`).innerHTML = bannerHtml(kind);
  $(`#Table-${kind}`).innerHTML = VIEWS[kind].table();
}

function renderTable(kind) {
  $(`#Table-${kind}`).innerHTML = VIEWS[kind].table();
}

function valuesHtml(kind) {
  const v = state.values[kind];
  if (!v) return '';
  return `<div class="box sp-values"><h3>Values for ${esc(v.title)}</h3><pre id="Block-${kind}">${esc(v.block)}</pre>${copyButton(kind, v.id, 'Copy values again')} ${wikiButton(kind, v.id)} ${chooseButton(kind, v.id)}</div>`;
}

function selectTab(kind) {
  state.tab = kind;
  for (const k of TABS) {
    const on = k === kind;
    const tab = $(`#Tab-${k}`);
    tab.classList.toggle('active', on);
    tab.setAttribute('aria-selected', String(on));
    tab.tabIndex = on ? 0 : -1;
    $(`#Panel-${k}`).hidden = !on;
  }
  const g2g = $('#G2gTop');
  if (g2g) g2g.href = `g2g.html?tab=${kind}`; // the G2G post page opens on the showcase being looked at
}

// -------------------------------------------------------------------------------------------------------------- copying

async function copyText(text) {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* fall through to the older way */
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;opacity:0;top:0;left:0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}

let toastTimer;
function toast(message) {
  const el = $('#Toast');
  el.textContent = message;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 3500);
}

async function copyValues(kind, id) {
  const v = VIEWS[kind];
  const item = v.rows().find((r) => v.id(r) === id);
  if (!item) return;
  const block = placeholderBlock(kind, item);
  state.values[kind] = { title: v.pick(item), block, id };
  state.picked[kind] = id;
  $(`#Values-${kind}`).innerHTML = valuesHtml(kind);
  renderTable(kind);
  const ok = await copyText(block);
  toast(ok ? `Copied values for ${v.pick(item)}` : 'The browser would not copy. Select the lines in the box above and copy them by hand.');
}

function lookup(kind, id) {
  const v = VIEWS[kind];
  return v.rows().find((r) => v.id(r) === id) || null;
}

/** The item behind a saved choice: a typed-in one is rebuilt from its fields, a listed one is looked up again. */
function itemForChoice(kind, c) {
  if (c.custom) return customItem(kind, c.fields || { name: c.title });
  return lookup(kind, c.id);
}

// The wiki row takes each showcase's post links and the number of its own G2G post from its tab of the schedule sheet (the Social
// Scheduler writes the links there, and the G2G page's save box writes the number). It is read when a wiki row is copied (and once
// ahead of time, so the copy does not wait on the sheet). Cached for a short while per showcase date.
const SHEET_FRESH_MS = 30000;
const sheetSeen = {};

/** { g2g, links, sheetName } for a showcase date. g2g is the number, '' when the sheet has none yet, or null when it could not be read. */
async function sheetPartsFor(kind, iso) {
  const key = `${kind}|${iso}`;
  const seen = sheetSeen[key];
  if (seen && Date.now() - seen.at < SHEET_FRESH_MS) return seen.parts;
  const r = await fetchSheetRow(kind, iso);
  const parts = {
    g2g: r.ok ? (r.found ? r.g2g : '') : null,
    links: r.ok && r.found ? { ...r.links, ...(r.tiktok ? { tiktok: r.tiktok } : {}) } : {},
    sheetName: r.ok && r.found ? r.name : '',
  };
  sheetSeen[key] = { parts, at: Date.now() };
  return parts;
}

/** Copies the wiki table row for one pick and keeps any warnings on the tab so they can be read after the toast is gone. */
async function copyWikiRow(kind, item) {
  if (!item) {
    toast('That pick is not in the current data, so there is nothing to build the row from. Choose it again.');
    return;
  }
  const iso = state.target[kind];
  const { g2g, links, sheetName } = await sheetPartsFor(kind, iso);
  const row = wikiRow(kind, item, iso, g2g, links, sheetName);
  state.wikiNote[kind] = row.warnings;
  $(`#Banner-${kind}`).innerHTML = bannerHtml(kind);
  const ok = await copyText(row.text);
  const name = VIEWS[kind].pick(item);
  if (!ok) toast('The browser would not copy. Choose the pick and use Copy values instead, or try again.');
  else toast(row.warnings.length ? `Copied the wiki row for ${name}. Check: ${row.warnings.join(' ')}` : `Copied the wiki row for ${name}.`);
}

/** Records (or clears) the choice for the tab's showcase date. */
function chooseItem(kind, id) {
  const item = lookup(kind, id);
  if (!item) return;
  const iso = state.target[kind];
  const map = (state.chosen[kind] = state.chosen[kind] || {});
  const cleared = map[iso] && map[iso].id === id;
  if (cleared) delete map[iso];
  else map[iso] = { id, title: VIEWS[kind].pick(item), block: placeholderBlock(kind, item), g2g: g2gFields(kind, item) };
  const saved = saveChosen();
  renderBannerAndTable(kind);
  $(`#Values-${kind}`).innerHTML = valuesHtml(kind);
  renderPicks();
  const when = formatDate(iso);
  if (cleared) toast(`Cleared the ${VIEWS[kind].short} choice for ${when}.`);
  else toast(`${VIEWS[kind].short} for ${when}: ${VIEWS[kind].pick(item)}${saved ? '' : ' (not saved, this browser would not keep it)'}`);
}

function chooseCustom(kind) {
  const values = {};
  for (const [key] of CUSTOM_FIELDS[kind]) values[key] = ($(`#Custom-${kind}-${key}`).value || '').trim();
  if (!values.name) {
    toast(`Type the ${CUSTOM_FIELDS[kind][0][1].toLowerCase()} first.`);
    $(`#Custom-${kind}-name`).focus();
    return;
  }
  const item = customItem(kind, values);
  const iso = state.target[kind];
  const map = (state.chosen[kind] = state.chosen[kind] || {});
  map[iso] = { id: `custom:${values.name}`, title: values.name, block: placeholderBlock(kind, item), custom: true, fields: values, g2g: g2gFields(kind, item) };
  const saved = saveChosen();
  renderBannerAndTable(kind);
  renderPicks();
  toast(`${VIEWS[kind].short} for ${formatDate(iso)}: ${values.name}${saved ? '' : ' (not saved, this browser would not keep it)'}`);
}

function clearChosen(kind) {
  const map = state.chosen[kind] || {};
  delete map[state.target[kind]];
  saveChosen();
  renderBannerAndTable(kind);
  renderPicks();
}

const copyWikiButton = (kind, id) => copyWikiRow(kind, lookup(kind, id));
const copyWikiChosen = (kind) => {
  const c = chosenFor(kind);
  return c ? copyWikiRow(kind, itemForChoice(kind, c)) : undefined;
};

async function copyChosen(kind) {
  const c = chosenFor(kind);
  if (!c) return;
  const ok = await copyText(c.block);
  toast(ok ? `Copied values for ${c.title}` : 'The browser would not copy. Select the lines in the box and copy them by hand.');
}

/** The picks for the planning week, the same four lines whether or not anything is chosen yet. */
function picksSummary() {
  return TABS.map((k) => {
    const c = chosenFor(k);
    return { kind: k, iso: state.target[k], choice: c };
  });
}

function renderPicks() {
  const rows = picksSummary();
  const items = rows.map(({ kind, iso, choice }) => `<li><span class="sp-pickday">${esc(formatShort(iso))} ${esc(VIEWS[kind].short)}</span>
    ${choice ? `<b>${esc(choice.title)}</b>${choice.custom ? ' <span class="sp-muted">(typed in)</span>' : ''}` : '<span class="sp-muted">not chosen yet</span>'}
    <button type="button" class="sp-linkbtn" data-tab="${kind}">${choice ? 'Change' : 'Choose'}</button>
    ${choice ? g2gButton(kind, choice).replace('btn btn-secondary btn-sm', 'sp-linkbtn').replace('Make the G2G post', 'G2G post') : ''}</li>`).join('');
  const have = rows.filter((r) => r.choice).length;
  const buttons = have
    ? `<button type="button" class="btn btn-secondary btn-sm" data-picks="summary">Copy the list</button>
       <button type="button" class="btn btn-secondary btn-sm" data-picks="values">Copy all values</button>
       <button type="button" class="btn btn-secondary btn-sm" data-picks="rows" title="Table rows for Space:Social_Media_Posts, Tuesday to Friday">Copy the week's wiki rows</button>`
    : '';
  $('#Picks').innerHTML = `<div class="box sp-picks"><h3>Chosen for ${esc(formatRange(state.monday, addDays(state.monday, 4)))} (${have} of ${rows.length})</h3>
    <ul class="sp-pickslist">${items}</ul>${buttons ? `<div class="sp-chips">${buttons}</div>` : ''}
    <p class="sp-muted">Choices are saved in this browser. They reach the sheets and Trello only when you press the write button on a pick, after signing in.</p></div>`;
}

async function copyPicks(what) {
  const rows = picksSummary().filter((r) => r.choice);
  if (!rows.length) return;
  const week = formatRange(state.monday, addDays(state.monday, 4));
  if (what === 'rows') return copyWeekRows(rows);
  const text = what === 'summary'
    ? [`Showcase picks for ${week}`, ...rows.map((r) => `${formatDate(r.iso)} ${VIEWS[r.kind].short}: ${r.choice.title}`)].join('\n')
    : rows.map((r) => `${VIEWS[r.kind].short} (${formatDate(r.iso)})\n${r.choice.block}`).join('\n\n');
  const ok = await copyText(text);
  toast(ok ? (what === 'summary' ? 'Copied the list of picks.' : 'Copied the values for every pick.') : 'The browser would not copy.');
}

/** All the chosen picks as wiki table rows, Tuesday to Friday, ready to paste into Space:Social_Media_Posts. */
async function copyWeekRows(rows) {
  const entries = [];
  const missing = [];
  const parts = await Promise.all(rows.map((r) => sheetPartsFor(r.kind, r.iso)));
  for (const [i, r] of rows.entries()) {
    const item = itemForChoice(r.kind, r.choice);
    if (item) entries.push({ kind: r.kind, iso: r.iso, item, ...parts[i] });
    else missing.push(r.choice.title);
  }
  const out = wikiRows(entries);
  const notes = [...out.warnings, ...missing.map((m) => `${m} is not in the current data, so its row was left out.`)];
  for (const k of TABS) state.wikiNote[k] = [];
  if (notes.length) state.wikiNote[state.tab] = notes;
  $(`#Banner-${state.tab}`).innerHTML = bannerHtml(state.tab);
  if (!out.text) {
    toast('No wiki rows to copy.');
    return;
  }
  const ok = await copyText(out.text);
  const left = TABS.length - rows.length;
  toast(!ok ? 'The browser would not copy.'
    : `Copied ${out.rows.length} wiki row${out.rows.length === 1 ? '' : 's'}${left ? ` (${left} showcase${left === 1 ? '' : 's'} not chosen yet)` : ''}.${notes.length ? ` Check: ${notes.join(' ')}` : ''}`);
}

// ------------------------------------------------------------------------------------------------------------ backend
// The Apps Script backend (apps-script/) reads the sheets and Trello live and writes picks back. You sign in with WikiTree (the way the
// Challenge Kit does): WikiTree sends the browser back with a one-time code, the backend asks WikiTree whose it is and checks the WikiTree ID
// against its list (js/team.js), and gives this page a token that is kept in this browser tab for up to two hours. Without a backend address the page
// shows data/data.js.

const backend = { url: backendAddress(BACKEND_URL, location.search), unlocked: false, busy: '', message: '', cached: false };
const session = createSession(browserStorage(), (payload) => callBackend(backend.url, payload));

/** Sends a request as the signed-in person. If the sign-in has run out, the page goes back to showing the file data and says so. */
async function ask(payload) {
  const res = await session.ask(payload);
  if (res.signedOut && backend.unlocked) {
    backend.unlocked = false;
    backend.message = 'Your sign-in ran out. Sign in with WikiTree again.';
    data = staticData;
    renderAll();
  }
  return res;
}
let staticData = {};

const WRITE_LABEL = {
  ons: 'Write to ONS Showcase',
  ops: 'Set the Trello due date',
  projects: 'Set the Post Week',
  cemeteries: 'Write to Cemetery Showcase',
  closeout: 'Mark past Fridays as Posted',
};

function ageText(iso) {
  const minutes = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (!Number.isFinite(minutes)) return '';
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? '' : 's'} ago`;
  const hours = Math.round(minutes / 60);
  return `${hours} hour${hours === 1 ? '' : 's'} ago`;
}

function renderBackend() {
  const el = $('#Backend');
  if (!backend.url) {
    el.innerHTML = '<p class="sp-muted">Live refresh and saving picks to the sheets and Trello are switched off, because no backend address is set in <code>js/config.js</code>. The page shows the data file it was given.</p>';
    return;
  }
  const busy = backend.busy;
  const note = backend.message ? `<p class="sp-error" role="alert">${esc(backend.message)}</p>` : '';
  if (!backend.unlocked) {
    el.innerHTML = `<div class="box sp-unlock"><div class="sp-controls">
      <button type="button" class="btn btn-primary btn-sm" data-signin ${busy ? 'disabled' : ''}>${busy === 'unlock' ? 'Signing in...' : 'Sign in with WikiTree'}</button></div>
      <p class="sp-muted">${busy === 'unlock' ? 'Reading the sheets and Trello. This takes about ten seconds.' : 'Signing in loads this week from the sheets and Trello, and lets you write picks back. It opens for the WikiTree Team and the helpers on the list. WikiTree checks who you are; this page never sees your password.'}</p>${note}</div>`;
    return;
  }
  const stamp = data.generatedAt ? `Live data, read ${esc(ageText(data.generatedAt))}${backend.cached ? ' (kept for up to six hours; Refresh now reads it again)' : ''}.` : 'Live data.';
  el.innerHTML = `<div class="box green sp-unlock"><div class="sp-controls"><span>Signed in as ${esc(session.id)}. ${stamp}</span>
    <button type="button" class="btn btn-secondary btn-sm" data-refresh ${busy ? 'disabled' : ''}>${busy === 'refresh' ? 'Reading...' : 'Refresh now'}</button>
    <button type="button" class="btn btn-outline-secondary btn-sm" data-lock ${busy ? 'disabled' : ''}>Sign out</button></div>
    ${busy === 'refresh' ? '<p class="sp-muted">Reading the sheets and Trello. This takes about ten seconds.</p>' : ''}${note}</div>`;
}

/** Puts freshly read data on the page. */
function applyLive(fresh, cached) {
  data = fresh;
  backend.cached = Boolean(cached);
  $('#Status').innerHTML = '';
  renderAll();
}

/** Loads the live data with the sign-in this browser holds (after a sign-in, or when the page opens with one kept from before). */
async function loadLive() {
  backend.busy = 'unlock';
  backend.message = '';
  renderBackend();
  const res = await ask({ action: 'data' });
  backend.busy = '';
  if (!res.ok) {
    backend.message = res.error || 'The backend did not accept that.';
    return renderBackend();
  }
  backend.unlocked = true;
  applyLive(res.data, res.cached);
  return undefined;
}

/** If WikiTree just sent the browser back with its one-time code, finish the sign-in; then load the data for anyone signed in. */
async function resumeSignIn() {
  if (!backend.url) return;
  backend.busy = 'unlock';
  renderBackend();
  const login = await session.begin();
  backend.busy = '';
  if (login && !login.ok) {
    backend.message = login.error || 'The WikiTree sign-in did not work.';
    return renderBackend();
  }
  if (session.signedIn) return loadLive();
  return renderBackend();
}

async function refreshNow() {
  backend.busy = 'refresh';
  backend.message = '';
  renderBackend();
  const res = await ask({ action: 'refresh' });
  backend.busy = '';
  if (!res.ok) {
    backend.message = `${res.error || 'The refresh did not work.'} The page still shows the earlier data.`;
    return renderBackend();
  }
  applyLive(res.data, false);
  toast('Read the sheets and Trello again.');
  return undefined;
}

function lock() {
  session.signOut();
  backend.unlocked = false;
  backend.message = '';
  data = staticData;
  renderAll();
}

const writeButton = (kind, choice) => (backend.unlocked
  ? `<button type="button" class="btn btn-primary btn-sm" data-write="${kind}">${choice.written ? 'Write it again' : esc(WRITE_LABEL[kind])}</button>`
  : '');

function writeNote(choice) {
  if (choice.written) return `<p class="sp-muted">Written ${esc(shortWhen(choice.written.at))}: ${esc(choice.written.summary)}</p>`;
  if (backend.url && !backend.unlocked) return '<p class="sp-muted">Sign in with WikiTree to write this pick to the sheet or Trello.</p>';
  return '';
}

/** The item the backend needs to find the pick, from what was chosen. */
function writeBody(kind, choice, extra = {}) {
  const body = { action: 'pick', kind, date: state.target[kind], name: choice.title, ...extra };
  const item = choice.custom ? null : lookup(kind, choice.id);
  if (kind === 'ops' && item && item.id) body.cardId = item.id;
  if (kind === 'cemeteries') {
    body.profiles = item ? item.profiles : (choice.fields && choice.fields.profiles) || null;
    body.region = cemeteryPickRegion(choice);
  }
  return body;
}

const confirmDialog = () => $('#Confirm');

function showConfirm(html) {
  const dialog = confirmDialog();
  dialog.innerHTML = html;
  if (!dialog.open) dialog.showModal();
}

const closeConfirm = () => {
  if (confirmDialog().open) confirmDialog().close();
};

function changeList(changes) {
  if (!changes.length) return '<p>Nothing needs to change.</p>';
  return `<ul class="sp-changes">${changes.map((c) => `<li><b>${esc(c.label)}</b><br>${esc(c.from || '(blank)')} &rarr; <b>${esc(c.to)}</b></li>`).join('')}</ul>`;
}

/** Step one of a write: ask the backend what it would write, show it, and write nothing. */
async function writePick(kind, replaceOther = false) {
  const choice = chosenFor(kind);
  if (!choice || !backend.unlocked) return;
  const body = writeBody(kind, choice, replaceOther ? { replaceOther: true } : {});
  showConfirm(`<h3 id="ConfirmTitle">${esc(WRITE_LABEL[kind])}</h3><p>Checking the sheet and Trello...</p>`);
  const plan = await ask({ ...body, confirm: false });
  const title = `<h3 id="ConfirmTitle">${esc(WRITE_LABEL[kind])}: ${esc(choice.title)}</h3>`;
  if (!plan.ok) {
    showConfirm(`${title}<p class="sp-error" role="alert">${esc(plan.error || 'The backend would not plan that.')}</p><div class="sp-chips"><button type="button" class="btn btn-secondary btn-sm" data-confirm-cancel>Close</button></div>`);
    return;
  }
  const conflicts = (plan.conflicts || []).map((c) => `<p class="sp-error">${esc(c.message)}</p>`).join('');
  const replaceable = (plan.conflicts || []).length > 0 && plan.conflicts.every((c) => c.replaceable);
  const notes = (plan.notes || []).map((n) => `<p class="sp-muted">${esc(n)}</p>`).join('');
  const buttons = [];
  if (replaceable) buttons.push(`<button type="button" class="btn btn-primary btn-sm" data-confirm-replace="${kind}">Replace it and review again</button>`);
  else if (!(plan.conflicts || []).length && (plan.changes || []).length) buttons.push(`<button type="button" class="btn btn-primary btn-sm" data-confirm-write="${kind}">Write it</button>`);
  buttons.push('<button type="button" class="btn btn-secondary btn-sm" data-confirm-cancel>Cancel</button>');
  confirmState = { kind, body, planKey: plan.planKey };
  showConfirm(`${title}<p>This will write exactly:</p>${changeList(plan.changes || [])}${conflicts}${notes}<div class="sp-chips">${buttons.join('')}</div>`);
}

/** Marks the past Fridays Posted: asks the backend what it would change, shows it, and writes only after the confirmation. */
async function writeCloseout() {
  if (!backend.unlocked) return;
  const body = { action: 'pick', kind: 'closeout' };
  showConfirm(`<h3 id="ConfirmTitle">${esc(WRITE_LABEL.closeout)}</h3><p>Checking the sheet...</p>`);
  const plan = await ask({ ...body, confirm: false });
  const title = `<h3 id="ConfirmTitle">${esc(WRITE_LABEL.closeout)}</h3>`;
  if (!plan.ok) {
    showConfirm(`${title}<p class="sp-error" role="alert">${esc(plan.error || 'The backend would not plan that.')}</p><div class="sp-chips"><button type="button" class="btn btn-secondary btn-sm" data-confirm-cancel>Close</button></div>`);
    return;
  }
  const notes = (plan.notes || []).map((n) => `<p class="sp-muted">${esc(n)}</p>`).join('');
  const buttons = (plan.changes || []).length ? '<button type="button" class="btn btn-primary btn-sm" data-confirm-write="closeout">Write it</button>' : '';
  confirmState = { kind: 'closeout', body, planKey: plan.planKey };
  showConfirm(`${title}<p>This will write exactly:</p>${changeList(plan.changes || [])}${notes}<div class="sp-chips">${buttons}<button type="button" class="btn btn-secondary btn-sm" data-confirm-cancel>${buttons ? 'Cancel' : 'Close'}</button></div>`);
}

let confirmState = null;

/** Step two: the same request again, now confirmed, with the fingerprint of what was shown. */
async function confirmWrite(kind) {
  if (!confirmState || confirmState.kind !== kind) return;
  const { body, planKey } = confirmState;
  showConfirm(`<h3 id="ConfirmTitle">${esc(WRITE_LABEL[kind])}</h3><p>Writing...</p>`);
  const res = await ask({ ...body, confirm: true, expect: planKey });
  confirmState = null;
  if (!res.ok) {
    showConfirm(`<h3 id="ConfirmTitle">${esc(WRITE_LABEL[kind])}</h3><p class="sp-error" role="alert">${esc(res.error || 'The write did not work.')}</p><p>${esc('Nothing was marked as written.')}</p><div class="sp-chips"><button type="button" class="btn btn-secondary btn-sm" data-confirm-cancel>Close</button></div>`);
    return;
  }
  const summary = (res.applied || []).map((a) => `${a.label} is now ${a.after || a.to}`).join('; ') || 'nothing needed to change';
  const choice = chosenFor(kind);
  if (choice) {
    choice.written = { at: new Date().toISOString(), summary };
    saveChosen();
  }
  if (res.data) applyLive(res.data, false);
  else renderBannerAndTable(kind === 'closeout' ? 'cemeteries' : kind);
  renderPicks();
  closeConfirm();
  toast(`Written: ${summary}`);
}

// ------------------------------------------------------------------------------------------------------------ messages

function shortWhen(iso) {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? String(iso) : d.toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' });
}

function renderHeader() {
  const stamps = Object.values(data).flatMap((d) => (d && d.sources ? d.sources : [])).map((s) => s.capturedAt).filter(Boolean).sort();
  const el = $('#Updated');
  if (!stamps.length) {
    el.textContent = '';
    return;
  }
  const oldest = stamps[0];
  const newest = stamps[stamps.length - 1];
  const exported = data.generatedAt ? ` Exported ${shortWhen(data.generatedAt)}.` : '';
  el.innerHTML = `Last updated: <b>${esc(shortWhen(oldest))}</b>${oldest === newest ? '' : ` (newest source ${esc(shortWhen(newest))})`}.${esc(exported)}`;
  const ageDays = (Date.now() - new Date(oldest).getTime()) / 86400000;
  if (Number.isFinite(ageDays) && ageDays > STALE_AFTER_DAYS && !params.get('today')) {
    $('#Status').innerHTML = `<div class="status">The data was read ${Math.floor(ageDays)} days ago. Refresh it so the picks are current (see the README).</div>`;
  }
}

function renderChecks() {
  const items = [];
  for (const [name, d] of Object.entries(data)) {
    if (d && Array.isArray(d.warnings)) d.warnings.forEach((w) => items.push(w));
  }
  const el = $('#Checks');
  if (!items.length) {
    el.innerHTML = '';
    return;
  }
  const byTab = new Map();
  items.forEach((w) => byTab.set(w.tab, [...(byTab.get(w.tab) || []), w]));
  const lists = [...byTab.entries()].map(([tab, ws]) => `<h3>${esc(tab)}</h3><ul>${ws.map((w) => `<li>${w.row ? `Row ${w.row}: ` : ''}${esc(w.message)}</li>`).join('')}</ul>`).join('');
  el.innerHTML = `<h2>Data Checks</h2><details class="sp-checks"><summary>${items.length} thing${items.length === 1 ? '' : 's'} to look at in the sheets and Trello</summary><p class="sp-muted">These were found while reading the data. They do not stop the page working, but each is worth fixing at the source.</p>${lists}</details>`;
}

function renderFooter() {
  $('#Footer').innerHTML = `<p>Showcase Picker v${esc(VERSION)} (${esc(RELEASED)}) &middot; Created by <a href="https://www.wikitree.com/wiki/Robinson-27225">Robinson-27225</a> &middot;
    Read from ${link(SOURCE_LINKS.sheet, 'the Social Media Post Schedule')}, ${link(SOURCE_LINKS.abby, "Abby's Coordinated Feature Schedule")}, and ${link(SOURCE_LINKS.trello, 'the One Place Studies board')}.
    This page only shows values and wiki table rows to copy. It does not post anything.</p>`;
}

// ------------------------------------------------------------------------------------------------------------- events

function onControl(event) {
  const el = event.target.closest('[data-ctl]');
  if (!el) return;
  const kind = state.tab;
  const ctl = el.dataset.ctl;
  const f = state.filter[kind];
  if (ctl === 'search') {
    state.q[kind] = el.value;
    renderTable(kind);
    return;
  }
  if (ctl === 'date') {
    const iso = normalizeDate(el.value);
    if (!iso) return;
    state.target[kind] = iso;
    if (kind === 'cemeteries') state.filter.cemeteries.region = null; // follow the new date's region
    renderPanel(kind);
    renderPicks();
    return;
  }
  if (ctl === 'type') f.type = el.value;
  else if (ctl === 'hideScheduled' || ctl === 'showAll' || ctl === 'showOther') f[ctl] = el.checked;
  else if (ctl === 'show') f.show = el.value;
  else if (ctl === 'status') f.status = el.value;
  else if (ctl === 'continent') f.continent = el.value;
  else if (ctl === 'region') f.region = el.value;
  renderTable(kind);
}

function onClick(event) {
  const tab = event.target.closest('[data-tab]');
  if (tab) return selectTab(tab.dataset.tab);
  const sort = event.target.closest('[data-sort]');
  if (sort) {
    const kind = state.tab;
    const s = state.sort[kind];
    if (s.key === sort.dataset.sort) s.dir = -s.dir;
    else { s.key = sort.dataset.sort; s.dir = 1; }
    return renderTable(kind);
  }
  const choose = event.target.closest('[data-choose]');
  if (choose) return chooseItem(choose.dataset.choose, choose.dataset.id);
  const custom = event.target.closest('[data-custom]');
  if (custom) return chooseCustom(custom.dataset.custom);
  const clear = event.target.closest('[data-clear]');
  if (clear) return clearChosen(clear.dataset.clear);
  const wiki = event.target.closest('[data-wikirow]');
  if (wiki) return copyWikiButton(wiki.dataset.wikirow, wiki.dataset.id);
  const wikiChosen = event.target.closest('[data-wikichosen]');
  if (wikiChosen) return copyWikiChosen(wikiChosen.dataset.wikichosen);
  const copyChoice = event.target.closest('[data-copychosen]');
  if (copyChoice) return copyChosen(copyChoice.dataset.copychosen);
  const write = event.target.closest('[data-write]');
  if (write) return writePick(write.dataset.write);
  if (event.target.closest('[data-closeout]')) return writeCloseout();
  const confirmGo = event.target.closest('[data-confirm-write]');
  if (confirmGo) return confirmWrite(confirmGo.dataset.confirmWrite);
  const replace = event.target.closest('[data-confirm-replace]');
  if (replace) return writePick(replace.dataset.confirmReplace, true);
  if (event.target.closest('[data-confirm-cancel]')) return closeConfirm();
  if (event.target.closest('[data-refresh]')) return refreshNow();
  if (event.target.closest('[data-signin]')) return signIn();
  if (event.target.closest('[data-lock]')) return lock();
  const picks = event.target.closest('[data-picks]');
  if (picks) return copyPicks(picks.dataset.picks);
  const week = event.target.closest('[data-week]');
  if (week) {
    const n = Number(week.dataset.week);
    return setWeek(n === 0 ? planningMonday(TODAY) : addDays(state.monday, 7 * n));
  }
  const copy = event.target.closest('[data-copy]');
  if (copy) return copyValues(copy.dataset.copy, copy.dataset.id);
  return undefined;
}

function onTabKeys(event) {
  if (!['ArrowLeft', 'ArrowRight'].includes(event.key) || !event.target.closest('[role="tab"]')) return;
  const i = TABS.indexOf(state.tab);
  const next = TABS[(i + (event.key === 'ArrowRight' ? 1 : TABS.length - 1)) % TABS.length];
  selectTab(next);
  $(`#Tab-${next}`).focus();
}

// ------------------------------------------------------------------------------------------------------------ start

/** Draws everything that depends on the data. */
function renderAll() {
  for (const kind of TABS) renderPanel(kind);
  renderWeek();
  renderPicks();
  renderHeader();
  renderChecks();
  renderBackend();
}

async function start() {
  data = await loadData();
  staticData = data;
  const have = ['projects', 'ons', 'ops', 'cemeteries'].filter((k) => data[k]);
  if (!have.length && !backend.url) {
    $('#Status').innerHTML = '<div class="status red">No data was found. Run the export (see the README), then reload this page. If you opened this file straight from a folder, the file <code>data/data.js</code> must be next to it.</div>';
  }
  renderAll();
  renderFooter();
  document.addEventListener('input', onControl);
  document.addEventListener('change', onControl);
  document.addEventListener('click', onClick);
  document.addEventListener('keydown', onTabKeys);
  const wanted = params.get('tab');
  if (TABS.includes(wanted)) selectTab(wanted);
  TABS.forEach((k) => sheetPartsFor(k, state.target[k])); // read the links and G2G numbers ahead of the first Copy wiki row
  resumeSignIn(); // finish a WikiTree sign-in the browser just came back from, or use the one kept from before
}

start();

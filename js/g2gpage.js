// The G2G post page: a short form for each showcase, the finished post shown as it will look, and a Copy button for each part
// of the G2G "Ask a Question" form. It never posts to G2G. Its one write is the G2G post number, saved to the schedule sheet after a WikiTree sign-in.
// The wording comes from js/g2gtemplates.js. Styled like the Challenge Kit (robinson27225/challenge-kit), whose copy-as-formatted-text it follows.

import { VERSION, RELEASED, WEEKDAYS, BACKEND_URL, isProjectProfile } from './config.js';
import { backendAddress, callBackend } from './backend.js';
import { browserStorage, createSession, signIn } from './login.js';
import { formatDate, normalizeDate, showcaseDate, todayISO } from './dates.js';
import { toHtml, toPlain, toElements } from './richtext.js';
import { SHOWCASES, SOCIAL } from './g2gtemplates.js';
import { applyPicks, g2gPost, pageFromUrl, tagify } from './g2g.js';
import { locationTag, lookupCategory, lookupCategorySurnames, lookupCemeteryPlaces, lookupCoordinators, lookupFacts, lookupStudyPlaces, lookupStudyStart } from './wtplus.js';
import { fetchJoinLinks, fetchSheetRow } from './sheetlinks.js';
import { G2G_TABS, g2gId } from './g2gid.js';

const $ = (sel, root = document) => root.querySelector(sel);
const escHtml = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const KINDS = ['ons', 'ops', 'projects', 'cemeteries'];
const STORE = 'showcase-picker.g2g.v1';
// Where the Showcase Picker keeps what was chosen (js/app.js, choiceKey). Both pages are on the same address, so this browser has it.
const PICKS = 'showcase-picker.chosen.v1';

const ABOUT_FIELD = { key: 'about', label: 'A sentence or two about it (optional)', area: true, help: 'In your own words, from its page. Left empty, the post has no description line.' };
const linkField = (what, std) => ({ key: 'link', label: `${what} link (optional)`, ph: std, help: 'Only if it is not the standard address.' });
const imageField = (def) => ({ key: 'image', label: 'WikiTree image file name', ph: def || 'DBAZ-66.png', help: def ? `Empty uses ${def}. Type a file name such as ${def} to use another picture.` : 'The file name from the project page or the Project Showcase tab.' });
const TAGS_FIELD = { key: 'tags', label: 'Extra tags (optional)', ph: 'new_zealand', help: 'Country or region. Separate tags with commas (New Zealand, North Island) or use underscores and spaces (new_zealand north_island).' };
const ALT_FIELD = { key: 'imageAlt', label: 'Picture description (optional)', help: 'Read aloud for people who cannot see the picture. Empty uses a standard description.' };

const LEADERS_FIELD = { key: 'leaders', label: 'Study leaders, WikiTree IDs (optional)', ph: 'Robinson-27225, Peasley-222', help: 'Separate IDs with commas or spaces. Each becomes a link, and the post says who leads the study.' };
const NO_COORD_FIELD = { key: 'noCoordinator', label: 'This study has no coordinator (the post asks for one)', check: true, help: 'The Look up button ticks this when the study has no coordinator. A leader typed above replaces the request.' };
const EARLIEST_FIELD = (label) => ({ key: 'earliest', label, ph: '1612', help: 'Four digits. The Look up button fills this in; check it, since an old date can be an estimate.' });

const FIELDS = {
  ons: [
    { key: 'name', label: 'Surname', required: true, ph: 'MacFarlane' },
    { key: 'profiles', label: 'Profiles on WikiTree (optional)', ph: '2287', help: 'The post says "almost" or "more than", rounded for you. Empty leaves the number out.' },
    EARLIEST_FIELD('Earliest birth year for this surname (optional)'),
    { key: 'countries', label: 'Common birthplaces (optional)', ph: 'Scotland, Canada, United States', help: 'Countries, separated by commas, most common first. The Look up button fills in the top three.' },
    { key: 'started', label: 'Study started on WikiTree (optional)', ph: 'Oct 2018', help: 'The month the study\'s Space page was created. The Look up button fills this in (if the page was made from an older study page, the older date).' },
    LEADERS_FIELD, NO_COORD_FIELD,
    ABOUT_FIELD, linkField('Name study page', 'Space:Surname_Name_Study'), imageField('AZPL-31.png'), ALT_FIELD,
    { key: 'tags', label: 'Extra tags (optional)', ph: 'new_zealand', help: 'The surname is a tag already. The Look up button puts the top two birthplaces here (a US, Canadian, or Australian state or province where there is one, otherwise the country). Change or add tags, separated by commas.' },
  ],
  ops: [
    { key: 'name', label: 'Place, as on its Space page', required: true, ph: 'Tataraimaka, Taranaki' },
    { key: 'profiles', label: 'Profiles with a birth, death, or marriage there (optional)', ph: '1850', help: 'The post says "almost" or "more than", rounded for you. The Look up button fills this in.' },
    EARLIEST_FIELD('Earliest birth year in this place (optional)'),
    { key: 'started', label: 'Study started on WikiTree (optional)', ph: 'Mar 2021', help: 'The month the study\'s Space page was created. The Look up button fills this in (if the page was made from an older study page, the older date).' },
    LEADERS_FIELD, NO_COORD_FIELD,
    { key: 'surnames', label: 'Top surnames (optional)', ph: 'Smith, Martinez, Moore, Davis, Trujillo', help: 'Up to five, separated by commas, most profiles first. The post says "Families in this study include …", and the first two become tags. The Look up button fills this in from the study category.' },
    ABOUT_FIELD, linkField('Space page', 'Space:Place_One_Place_Study'), imageField('FIFW-49.png'), ALT_FIELD,
    { key: 'tags', label: 'Location tag (optional)', ph: 'new_zealand', help: 'The most specific place with a geographical WikiTree project, using that project\'s G2G tag (a state such as texas, or a country such as canada); a country with no project gets its own name. The Look up button fills this in. Separate more tags with commas.' },
  ],
  projects: [
    { key: 'name', label: 'Project name', required: true, ph: 'Puritan_Great_Migration', help: 'As in its page address (underscores are fine).' },
    { key: 'display', label: 'Name as shown (optional)', ph: 'Puritan Great Migration' },
    ABOUT_FIELD, linkField('Project page', 'Project:Name'), imageField(''), ALT_FIELD,
    { key: 'joinLine', label: "The project page's join sentence (optional)", area: true, ph: 'Answer our [G2G welcome post](https://www.wikitree.com/g2g/2111837) to join the Portugal project and get a badge.', help: 'The sentence from the project page about its G2G welcome post, with the link written as [text](address). It comes from the Join line column of the Project Showcase tab.' },
    { key: 'join', label: "Project's G2G welcome or join post link (optional)", ph: 'https://www.wikitree.com/g2g/…', help: 'Only used when there is no join sentence above: the post then says "Answer our G2G welcome post to join the … project and get a badge."' },
    { key: 'tags', label: "The project's G2G tag (optional)", ph: 'portugal', help: 'The tag the project page tells members to follow. It comes from the G2G tag column of the Project Showcase tab.' },
  ],
  cemeteries: [
    { key: 'name', label: 'Cemetery category name', required: true, ph: 'Nightingale Cemetery, Godalming, Surrey' },
    { key: 'profiles', label: 'Profiles in the category (optional)', ph: '1500', help: 'The post says "almost" or "more than", rounded for you. The Look up button fills this in.' },
    { key: 'surnames', label: 'Top surnames (optional)', ph: 'Smith, Martinez, Moore, Davis, Trujillo', help: 'Up to five, separated by commas, most profiles first. The post says "Families buried here include …", and the first two become tags. The Look up button fills this in from the names people had at death.' },
    { key: 'spacePage', label: "The cemetery's own Space page (optional)", ph: 'Space:Fairmont_Cemetery_Raton_NM_USA', help: 'If the cemetery has one, the post links it. The Look up button fills this in when the category names a Space page.' },
    ABOUT_FIELD, linkField('Category', 'Category:Name'), imageField('Cemeterist_Project-1.png'), ALT_FIELD,
    { key: 'tags', label: 'Location tag (optional)', ph: 'united_states', help: 'The most specific place with a geographical WikiTree project, using that project\'s G2G tag (a state such as texas, or a country such as canada); a country with no project gets its own name. The Look up button fills this in. Separate more tags with commas.' },
  ],
};

// A leader can open the page with the form already filled in (the Showcase Picker does this): ?kind=ons&name=MacFarlane&profiles=2287
const params = new URLSearchParams(location.search);
const KEYS = ['name', 'display', 'spacePage', 'surnames', 'profiles', 'started', 'leaders', 'earliest', 'countries', 'about', 'link', 'image', 'imageAlt', 'join', 'joinLine', 'tags', 'noCoordinator'];

function load() {
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(STORE) || '{}') || {}; } catch { saved = {}; }
  let chosen = {};
  try { chosen = JSON.parse(localStorage.getItem(PICKS) || '{}') || {}; } catch { chosen = {}; }
  // The week being planned is the same one the picker shows: it rolls over on Thursday.
  const today = normalizeDate(params.get('today')) || todayISO();
  // Each showcase is shown from the day before its post day to the day after; on other days, the week being planned.
  const dates = Object.fromEntries(KINDS.map((k) => [k, showcaseDate(today, WEEKDAYS[k])]));
  const merged = applyPicks(saved, chosen, dates);
  const values = Object.fromEntries(KINDS.map((k) => [k, { social: {}, ...merged.values[k] }]));
  const kind = KINDS.includes(params.get('kind')) ? params.get('kind') : '';
  if (kind && params.get('name')) {
    // A link from the picker is a fresh pick: start that showcase's form again from what the link carries.
    values[kind] = { social: {}, pickKey: (merged.picks[kind] || {}).key };
    for (const key of KEYS) if (params.get(key)) values[kind][key] = params.get(key);
    for (const s of SOCIAL) if (params.get(s.key)) values[kind].social[s.key] = params.get(s.key);
  }
  // Open on the first showcase that has a pick, unless a link named one.
  const firstPicked = KINDS.find((k) => merged.picks[k]) || '';
  return { values, kind, picks: merged.picks, dates, firstPicked };
}

const start = load();
const tabParam = KINDS.includes(params.get('tab')) ? params.get('tab') : '';
const state = { tab: start.kind || tabParam || start.firstPicked || 'ons', picks: start.picks, dates: start.dates, values: start.values, only: Boolean(start.kind) && params.get('only') === '1' };

// Which of the four steps have been ticked as done, per showcase and post date (so next week starts fresh). Kept in this browser.
const STEPS_STORE = 'showcase-picker.g2g.steps.v1';
const STEP_NAMES = (kind) => ['Open Ask a Question in G2G', kind === 'projects' ? 'Fill in the facts' : 'Look up facts on WikiTree+', 'Copy the parts into G2G', 'Save the G2G post number'];
let stepsDone = {};
try { stepsDone = JSON.parse(localStorage.getItem(STEPS_STORE) || '{}') || {}; } catch { stepsDone = {}; }
const stepKey = (kind) => `${kind}|${state.dates[kind]}`;
const doneSteps = (kind) => new Set((stepsDone[stepKey(kind)] || []).filter((n) => n >= 1 && n <= STEP_NAMES(kind).length));
function setStep(kind, n, on) {
  const set = doneSteps(kind);
  if (on) set.add(n); else set.delete(n);
  stepsDone[stepKey(kind)] = [...set].sort();
  try { localStorage.setItem(STEPS_STORE, JSON.stringify(stepsDone)); } catch { /* the ticks last until the page is closed */ }
}

function save() {
  for (const k of KINDS) state.values[k].forDate = state.dates[k]; // so the form is not used again for another week (applyPicks)
  try { localStorage.setItem(STORE, JSON.stringify(state.values)); } catch { /* the form still works until the page is closed */ }
}

// ----------------------------------------------------------------------------------------------------------- copying

function flash(button) {
  const label = button.dataset.label || button.textContent;
  button.dataset.label = label;
  button.textContent = 'Copied';
  setTimeout(() => { button.textContent = label; }, 1500);
}

async function copyText(text, button) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const area = Object.assign(document.createElement('textarea'), { value: text });
    area.style.cssText = 'position:fixed;opacity:0';
    document.body.append(area);
    area.select();
    document.execCommand('copy');
    area.remove();
  }
  flash(button);
}

/** Formatted text (what a WYSIWYG editor such as G2G keeps), with plain text as the fallback. */
async function copyRich(html, plain, preview, button) {
  try {
    if (window.ClipboardItem && navigator.clipboard && navigator.clipboard.write) {
      await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([plain], { type: 'text/plain' }) })]);
      flash(button);
      return;
    }
  } catch {
    /* fall through to selecting the preview */
  }
  const range = document.createRange();
  range.selectNodeContents(preview);
  const sel = window.getSelection();
  sel.removeAllRanges();
  sel.addRange(range);
  document.execCommand('copy');
  sel.removeAllRanges();
  flash(button);
}

// ---------------------------------------------------------------------------------------------------------------- page

function renderTabs() {
  $('#Tabs').innerHTML = KINDS.map((k) => `<li class="nav-item" role="presentation"><button class="nav-link${k === state.tab ? ' active' : ''}" type="button" role="tab"
    aria-selected="${k === state.tab}" data-tab="${k}">${escHtml(SHOWCASES[k].label)} (${escHtml(SHOWCASES[k].day)})${(state.values[k].name || '').trim() ? ' &#10003;' : ''}</button></li>`).join('');
  $('#Tabs').hidden = state.only;
  const back = $('#BackLink');
  if (back) back.href = `index.html?tab=${state.tab}`;
}

// The G2G post number of each showcase, saved to its tab of the schedule sheet through the Apps Script backend (js/backend.js). Saving needs a
// WikiTree sign-in (js/login.js), the same one the Showcase Picker uses; the backend checks the WikiTree ID against its list (js/team.js).
const backendUrl = backendAddress(BACKEND_URL, location.search);
const session = createSession(browserStorage(), (payload) => callBackend(backendUrl, payload));
const g2gSave = {}; // per showcase: { value (typed), saved (the number the sheet has), busy, message, error }
let loginMessage = ''; // why a sign-in was refused, shown in step 4

/** Step 4: sign in with WikiTree, paste the G2G post's link or number, and save it to the schedule sheet. */
function g2gSaveHtml(kind) {
  const st = g2gSave[kind] || {};
  const spec = G2G_TABS[kind];
  const iso = state.dates[kind];
  const saved = st.saved ? `<a href="https://www.wikitree.com/g2g/${escHtml(st.saved)}" target="_blank" rel="noopener">G2G post ${escHtml(st.saved)}</a>` : 'none yet';
  const intro = `Once the ${escHtml(SHOWCASES[kind].label)} post for ${escHtml(formatDate(iso))} is up on G2G, paste its link (https://www.wikitree.com/g2g/2171234/...) or just its number. It is saved in the "G2G post" column of the ${escHtml(spec.tab)} tab, in the row for that date, and the Showcase Picker's Copy wiki row button uses it.`;
  if (!backendUrl) return '<div class="form-text">Saving is switched off, because no backend address is set in <code>js/config.js</code>.</div>';
  const note = loginMessage ? `<div class="sp-error" role="alert">${escHtml(loginMessage)}</div>` : '';
  if (!session.signedIn) {
    return `<div class="form-text mb-2">${intro}</div>
      <button type="button" class="btn btn-sm sp-btn-green" data-signin="1">Sign in with WikiTree</button>
      <div class="form-text">To save, sign in with WikiTree. It opens for the WikiTree Team and the helpers on the list. WikiTree checks who you are; this page never sees your password.</div>${note}`;
  }
  return `<div class="form-text mb-2">${intro}</div>
    <label class="form-label" for="G2GId-${kind}">G2G post link or number</label>
    <div class="d-flex flex-wrap gap-2 align-items-center">
      <input class="form-control form-control-sm" style="max-width:22rem" id="G2GId-${kind}" type="text" autocomplete="off" data-g2g="value" value="${escHtml(st.value || '')}" placeholder="https://www.wikitree.com/g2g/… or the number">
      <button type="button" class="btn btn-sm sp-btn-green" data-g2gsave="1"${st.busy ? ' disabled' : ''}>${st.busy ? 'Saving…' : 'Save to the schedule sheet'}</button></div>
    <div class="form-text" role="status">On the sheet now: ${saved}. Signed in as ${escHtml(session.id)} (<a href="#" data-signout="1">sign out</a>).</div>
    ${st.message ? `<div class="${st.error ? 'sp-error' : 'form-text'}" role="${st.error ? 'alert' : 'status'}">${escHtml(st.message)}</div>` : ''}${note}`;
}

/** Sends the number to the backend. A different number already on the sheet is replaced only after the person says yes. */
async function saveG2g(kind, replace = false) {
  const st = (g2gSave[kind] = g2gSave[kind] || {});
  if (st.busy) return;
  const id = g2gId(st.value);
  if (!id) { st.message = 'That is not a G2G post link or number. Paste the post\'s address (https://www.wikitree.com/g2g/2171234/...) or just the number.'; st.error = true; renderAll(); return; }
  st.busy = true; st.message = ''; st.error = false;
  renderAll();
  const res = await session.ask({ action: 'g2gid', kind, date: state.dates[kind], value: id, replace });
  st.busy = false;
  if (res.ok) {
    st.saved = res.id; st.value = res.id;
    setStep(kind, 4, true); // the post number is saved: step 4 is done
    const where = `in the ${res.tab} tab, in the row for ${formatDate(state.dates[kind])}${res.rowName ? ` (${res.rowName})` : ''}`;
    const posted = res.statusPosted ? ' Its Status is now Posted.' : '';
    st.message = res.unchanged ? `The ${res.tab} tab already had G2G post ${res.id}, so nothing changed.`
      : res.numberChanged === false ? `The ${res.tab} tab already had G2G post ${res.id}.${posted}`
        : `Saved G2G post ${res.id} ${where}.${posted}`;
    renderAll();
    return;
  }
  if (res.needsReplace) {
    renderAll();
    if (window.confirm(`${res.error}`)) { await saveG2g(kind, true); return; }
    st.message = 'Nothing was changed.';
    renderAll();
    return;
  }
  st.message = res.signedOut ? 'Your sign-in ran out. Sign in with WikiTree again.' : (res.error || 'The backend did not save that.');
  st.error = true;
  renderAll();
}

/** If WikiTree just sent the browser back with its one-time code, finish the sign-in. */
async function resumeSignIn() {
  if (!backendUrl) return;
  const login = await session.begin();
  if (login && !login.ok) loginMessage = login.error || 'The WikiTree sign-in did not work.';
  else if (login) loginMessage = '';
  if (login) renderAll();
}

const sheetState = {}; // per showcase: { busy, message } for the schedule sheet
const sheetTried = new Set(); // showcase + date already read on this page, so a tab is read once when opened (the button reads again)

function sheetHtml(kind) {
  const st = sheetState[kind] || {};
  return `<div class="mb-3 sp-sheet"><button type="button" class="btn btn-sm sp-btn-green" data-sheet="1"${st.busy ? ' disabled' : ''}>${st.busy ? 'Reading the sheet…' : 'Get the links to this week\'s posts from the sheet'}</button>
    <div class="form-text" role="status">${escHtml(st.message || `Reads the row for ${formatDate(state.dates[kind])} in the Social Media Post Schedule sheet. The Social Scheduler puts the links there after the posts go out.`)}</div></div>`;
}

/**
 * Reads the day's row of the schedule sheet and fills the social links, and the name when the form has none. A link the leader typed is kept;
 * a link that came from the sheet earlier is replaced by the sheet's newer one.
 */
async function loadSheet(kind) {
  if ((sheetState[kind] || {}).busy) return;
  const iso = state.dates[kind];
  sheetTried.add(`${kind}|${iso}`);
  sheetState[kind] = { busy: true, message: 'Reading the schedule sheet…' };
  if (state.tab === kind) renderForm(kind);
  const r = await fetchSheetRow(kind, iso);
  const v = state.values[kind];
  let message;
  if (!r.ok) message = r.error;
  else if (!r.found) message = `No row for ${formatDate(iso)} in the ${r.tab} tab of the sheet. Type the links below if you have them.`;
  else {
    v.social = v.social || {};
    const came = v.fromSheet || {};
    const filled = [];
    for (const s of SOCIAL) {
      const link = r.links[s.key];
      if (!link) continue;
      if (!(v.social[s.key] || '').trim() || v.social[s.key] === came[s.key]) {
        if (v.social[s.key] !== link) filled.push(s.label);
        v.social[s.key] = link;
        came[s.key] = link;
      }
    }
    // Alt text, join sentence, and G2G tag of a project: filled when the box is empty, or still holds what the sheet gave last time.
    const extras = [];
    for (const [key, value] of Object.entries(r.extra || {})) {
      const mark = `x:${key}`;
      if (!(v[key] || '').trim() || v[key] === came[mark]) {
        if (v[key] !== value) extras.push(key === 'imageAlt' ? 'picture description' : key === 'joinLine' ? 'join sentence' : 'G2G tag');
        v[key] = value;
        came[mark] = value;
      }
    }
    v.fromSheet = came;
    const g = (g2gSave[kind] = g2gSave[kind] || {});
    g.saved = r.g2g || '';
    if (r.g2g && !(g.value || '').trim()) g.value = r.g2g;
    let named = '';
    if (r.name && !(v.name || '').trim()) { v.name = r.name; named = ` The name "${r.name}" came from the sheet.`; }
    if (extras.length) named += ` Also filled in from the sheet: ${extras.join(', ')}.`;
    const have = Object.keys(r.links).length;
    message = have
      ? `Read the ${r.tab} row for ${formatDate(iso)}: ${have} post link${have === 1 ? '' : 's'}${filled.length ? `, filled in: ${filled.join(', ')}` : ', all already in the form'}.${r.updated ? ` Links updated ${r.updated}.` : ''}${named}`
      : `The ${r.tab} row for ${formatDate(iso)} has no post links yet. The Social Scheduler adds them after the posts go out; press the button again later.${named}`;
  }
  sheetState[kind] = { busy: false, message };
  save();
  if (state.tab === kind) renderAll();
}

function lookupHtml(kind) {
  const what = kind === 'ons' ? 'surname' : kind === 'cemeteries' ? 'cemetery category' : 'place';
  const st = lookups[kind] || {};
  const name = (state.values[kind].name || '').trim();
  return `<div class="mb-3 sp-lookup"><button type="button" class="btn btn-sm sp-btn-green" data-lookup="1"${name && !st.busy ? '' : ' disabled'}>${st.busy ? 'Looking up…' : 'Look up facts on WikiTree+'}</button>
    <div class="form-text" id="LookupNote" role="status">${escHtml(st.message || `Fills in facts about this ${what} from WikiTree+ (public profiles only, from its weekly copy of WikiTree). You check them before they go in the post.`)}</div></div>`;
}

function fieldHtml(kind, f) {
  const v = state.values[kind][f.key] || '';
  const id = `F-${kind}-${f.key}`;
  if (f.check) {
    return `<div class="mb-3 form-check sp-check"><input class="form-check-input" id="${id}" type="checkbox" data-f="${f.key}"${v ? ' checked' : ''}><label class="form-check-label" for="${id}">${escHtml(f.label)}</label><div class="form-text">${escHtml(f.help)}</div></div>`;
  }
  const control = f.area
    ? `<textarea class="form-control" id="${id}" rows="3" data-f="${f.key}">${escHtml(v)}</textarea>`
    : `<input class="form-control" id="${id}" type="text" autocomplete="off" data-f="${f.key}" value="${escHtml(v)}" placeholder="${f.ph ? escHtml(`e.g. ${f.ph}`) : ''}">`;
  return `<div class="mb-3"><label class="form-label" for="${id}">${escHtml(f.label)}${f.required ? ' <span class="text-danger">*</span>' : ''}</label>${control}${f.help ? `<div class="form-text">${escHtml(f.help)}</div>` : ''}</div>`;
}

function renderForm(kind) {
  const social = SOCIAL.filter((s) => !s.onlyFor || s.onlyFor.includes(kind)).map((s) => {
    const id = `S-${kind}-${s.key}`;
    return `<div class="mb-2"><label class="form-label" for="${id}">${escHtml(s.label)}</label><input class="form-control form-control-sm" id="${id}" type="text" autocomplete="off" data-s="${s.key}" value="${escHtml(state.values[kind].social[s.key] || '')}" placeholder="https://… (this week's post)"></div>`;
  }).join('');
  const pick = state.picks[kind];
  const source = pick
    ? `<p class="sp-muted">Filled in from the pick for ${escHtml(formatDate(pick.iso))} in the Showcase Picker. Change anything below.</p>`
    : `<p class="sp-muted">No pick for ${escHtml(formatDate(state.dates[kind]))} was found in the Showcase Picker on this browser. Type the facts below, or choose one there first.</p>`;
  $('#Form').innerHTML = `<h2 class="h5">${escHtml(SHOWCASES[kind].label)} showcase</h2>${source}
    ${FIELDS[kind].map((f) => fieldHtml(kind, f)).join('')}
    ${sheetHtml(kind)}
    <details class="mb-3"${Object.values(state.values[kind].social || {}).some((x) => String(x || '').trim()) ? ' open' : ''}><summary>Links to this week's social posts (optional)</summary>
      <p class="sp-muted mt-2">Paste the address of each post. Where a link is left empty, the G2G post links to the WikiTree account on that platform.</p>${social}</details>
    <button type="button" class="btn btn-sm sp-btn-gold" data-clear="1">Clear this form</button>`;
}

const copyRow = (label, text, copy, extra = '') => `<div class="sp-copyrow"><div><div class="sp-copylabel">${escHtml(label)}${extra}</div><code class="sp-copytext">${escHtml(text) || '<span class="text-muted">(empty)</span>'}</code></div>
  <button type="button" class="btn btn-secondary btn-sm" data-copy="${copy}"${text ? '' : ' disabled'}>Copy</button></div>`;

const lookups = {}; // per showcase: { busy, message } for the WikiTree+ look-up

/** A cemetery: the profile count in the category and the cemetery's own Space page, when the category names one. */
async function runCategoryLookup(name) {
  const v = state.values.cemeteries;
  const r = await lookupCategory(name);
  let message;
  if (!r.ok) message = r.error;
  else if (!r.found) message = `WikiTree+ has no category named exactly "${name}". Check the spelling (as on the category page), or type the facts in by hand.`;
  else {
    const bits = [];
    if (r.profiles != null) {
      if (!String(v.profiles || '').trim()) { v.profiles = String(r.profiles); bits.push(`${r.profiles.toLocaleString('en-US')} profiles in the category (filled in)`); }
      else bits.push(`${r.profiles.toLocaleString('en-US')} profiles in the category (the count above was kept as it was)`);
    }
    if (r.spacePage) {
      if (!String(v.spacePage || '').trim()) { v.spacePage = r.spacePage; bits.push(`its Space page is ${r.spacePage}`); }
      else bits.push(`its category names the Space page ${r.spacePage} (the Space page above was kept)`);
    } else bits.push("the category names no Space page of its own");
    message = `Found: ${bits.join('; ')}. Check them before posting.${r.subcategories ? ` The category has ${r.subcategories} subcategories, and the count is for the category itself.` : ''}`;
  }
  // The most common surnames, as a separate search after the first (one request at a time). A failure only leaves the box empty.
  if (r.ok && r.found) {
    const s = await lookupCategorySurnames(name);
    if (!s.ok) message += ` ${s.error}`;
    else if (s.partial) message += ` The category is too big (${s.found.toLocaleString('en-US')} profiles) to count surnames here; type them in by hand if you like.`;
    else if (!s.surnames.length) message += ' No surnames could be counted for this category.';
    else if (String(v.surnames || '').trim()) message += ` The surnames box was kept as it was (WikiTree+ suggests ${s.surnames.map((x) => x.surname).join(', ')}).`;
    else {
      v.surnames = s.surnames.map((x) => x.surname).join(', ');
      message += ` Top surnames: ${s.surnames.map((x) => `${x.surname} (${x.count})`).join(', ')}.`;
    }
  }
  // Where the cemetery is, for the location tag (another separate search, after the others).
  if (r.ok && r.found) {
    const p = await lookupCemeteryPlaces(name);
    const loc = p.ok ? locationTag(p.places) : null;
    if (!p.ok) message += ` ${p.error}`;
    else if (!loc) message += ' WikiTree+ does not say where this cemetery is, so add the location tag by hand.';
    else {
      const why = loc.project ? `the ${loc.project} project's tag` : 'the country, which has no project of its own';
      if (String(v.tags || '').trim()) message += ` The location tag box was kept as it was (WikiTree+ suggests ${loc.tag}, ${why}).`;
      else { v.tags = loc.tag; message += ` Location tag: ${loc.tag} (${why}).`; }
    }
  }
  lookups.cemeteries = { busy: false, message };
  save();
  if (state.tab === 'cemeteries') renderAll();
}

/** Fills the form from WikiTree+: earliest birth year, common countries (surname), profile count (place). The leader checks them. */
async function runLookup(kind) {
  const name = (state.values[kind].name || '').trim();
  if (!name || (lookups[kind] || {}).busy) return;
  lookups[kind] = { busy: true, message: 'Asking WikiTree+ (one search at a time; a big category can take half a minute)…' };
  if (state.tab === kind) renderForm(kind);
  if (kind === 'cemeteries') { await runCategoryLookup(name); return; }
  const r = await lookupFacts(kind, name);
  const v = state.values[kind];
  let message;
  if (!r.ok) message = r.error;
  else if (r.found === 0) message = `WikiTree+ found no public profiles for "${name}". Check the spelling, or type the facts in by hand.`;
  else {
    // A place's count always comes from here. A surname's count is filled only when the box is empty, never over the picker's number.
    const filledCount = kind === 'ops' || !String(v.profiles || '').trim();
    if (filledCount) v.profiles = String(r.found);
    if (r.partial) message = `${r.found.toLocaleString('en-US')} profiles, too many to summarize here. Type the earliest year, birthplaces, and tags in by hand.`;
    else {
      if (r.earliest) v.earliest = String(r.earliest);
      if (kind === 'ons' && r.countries.length) v.countries = r.countries.join(', ');
      if (kind === 'ons' && r.places.length && !String(v.tags || '').trim()) v.tags = r.places.map(tagify).filter(Boolean).join(', ');
      const bits = [`${r.found.toLocaleString('en-US')} public profiles`, r.earliest ? `earliest birth year ${r.earliest}` : '', r.countries.length && kind === 'ons' ? `most births in ${r.countries.join(', ')}` : ''].filter(Boolean);
      message = `Found ${bits.join(', ')}. Check them before posting.${kind === 'ons' ? (filledCount ? ' The profile count was empty, so it was filled in from WikiTree+ (surname at birth).' : ' The profile count above was kept as it was.') : ''}`;
    }
  }
  message += await runStudyLookup(kind, name, v, r);
  lookups[kind] = { busy: false, message };
  save();
  if (state.tab === kind) renderAll();
}

/**
 * The rest of the look-up for a name study or place study: when it started (from its Space page), and for a place study its top
 * surnames and where it is (from its category), and who leads it. Fills only empty boxes. Returns the words to add to the message.
 */
async function runStudyLookup(kind, name, v, facts) {
  let message = '';
  const typedPage = pageFromUrl((v.link || '').trim());
  const s = await lookupStudyStart(kind, name, typedPage);
  if (!s.ok) message += ` ${s.error}`;
  else if (!s.found) message += ` The Space page for the study was not found, or is private, so the start date was left empty (type it in, or give the page's link above and look up again).`;
  else {
    const others = s.checked.filter((c) => c.page !== s.from).map((c) => `${c.page.replace(/_/g, ' ')} (${c.created || 'no date'})`);
    const via = `${s.from.replace(/_/g, ' ')} was created ${s.startedIso}${others.length ? `; also looked at ${others.join(', ')}` : ''}`;
    if (String(v.started || '').trim()) message += ` The start date box was kept as it was (${via}, so ${s.started}).`;
    else { v.started = s.started; message += ` Study started ${s.started} (${via}).`; }
  }
  message += await runLeaderLookup(kind, name, v, s);
  if (kind === 'ops') {
    const category = (s.ok && s.found && s.category) || `${name} One Place Study`;
    const top = await lookupCategorySurnames(category);
    if (!top.ok) message += ` ${top.error}`;
    else if (top.partial) message += ` The study category is too big (${top.found.toLocaleString('en-US')} profiles) to count surnames here; type them in by hand if you like.`;
    else {
      // A study category is often empty in WikiTree+, so the surnames then come from the profiles with an event in the place.
      const fromPlace = !top.surnames.length;
      const list = fromPlace ? (facts && facts.surnames) || [] : top.surnames;
      if (!list.length) message += ` No surnames could be counted for the category "${category}" or the place.`;
      else if (String(v.surnames || '').trim()) message += ` The surnames box was kept as it was (WikiTree+ suggests ${list.map((x) => x.surname).join(', ')}).`;
      else {
        v.surnames = list.map((x) => x.surname).join(', ');
        message += ` Top surnames${fromPlace ? ' (counted from the profiles with a birth, death, or marriage there, since the study category has none)' : ''}: ${list.map((x) => `${x.surname} (${x.count})`).join(', ')}.`;
      }
    }
    const where = await lookupStudyPlaces(category);
    let loc = where.ok ? locationTag(where.places) : null;
    const named = locationTag([name]); // "Fort Randolph, Virginia" says where it is when the categories do not
    if (named && named.project && !(loc && loc.project)) loc = named;
    if (!where.ok && !loc) message += ` ${where.error}`;
    else if (!loc) message += ' WikiTree+ does not say where this study is, so add the location tag by hand.';
    else {
      const why = loc.project ? `the ${loc.project} project's tag` : 'the country, which has no project of its own';
      if (String(v.tags || '').trim()) message += ` The location tag box was kept as it was (WikiTree+ suggests ${loc.tag}, ${why}).`;
      else { v.tags = loc.tag; message += ` Location tag: ${loc.tag} (${why}).`; }
    }
  }
  return message;
}

/**
 * Who leads the study: the managers of its Space page (not the project accounts); for a surname with none, the coordinator named
 * on the surname's genealogy page. A page marked "Needs Coordinator", or with neither, ticks the box that asks for one.
 */
async function runLeaderLookup(kind, name, v, study) {
  const page = study.ok && study.found;
  const marked = page && study.needsCoordinator;
  let leaders = page && !marked ? study.managers : [];
  let from = 'the study page';
  if (kind === 'ons' && !leaders.length && !marked) {
    const c = await lookupCoordinators(name);
    if (!c.ok) return ` ${c.error}`;
    leaders = c.coordinators.map((x) => x.id).filter((id) => !isProjectProfile(id));
    from = 'the surname page';
  } else if (!page) return ' The study leaders could not be read, so type them in by hand.';
  if (leaders.length) {
    v.noCoordinator = '';
    if (String(v.leaders || '').trim()) return ` The leaders box was kept as it was (${from} names ${leaders.join(' and ')}).`;
    v.leaders = leaders.join(', ');
    return ` Study leader from ${from}: ${leaders.join(' and ')}.`;
  }
  if (String(v.leaders || '').trim()) return ' No coordinator was found, but the leaders box was kept as it was.';
  v.noCoordinator = 'yes';
  return ' No coordinator was found, so the post asks for one.';
}

let sheetJoins = null; // the join post links from the sheet; null while they are being read
let current = null; // the post last drawn, so the Copy buttons copy exactly what is on screen

/** One numbered step with its Done box. `kind` is the showcase, so the tick is kept for it. */
function stepHtml(kind, n, title, body) {
  const done = doneSteps(kind).has(n);
  return `<div class="sp-step${done ? ' is-done' : ''}" id="Step${n}"><div class="sp-stepno" aria-hidden="true">${done ? '&#10003;' : n}</div><div class="sp-stepbody">
  <div class="sp-stephead"><h3 class="sp-steptitle"><span class="visually-hidden">Step ${n}: </span>${title}</h3>
    <label class="sp-stepdone"><input class="form-check-input" type="checkbox" data-step="${n}"${done ? ' checked' : ''}> Done</label></div>${body}</div></div>`;
}

/** The title above the steps: how many there are, a bar showing how many are done, and a link to the first one that is not. */
function progressHtml(kind) {
  const names = STEP_NAMES(kind);
  const done = doneSteps(kind);
  const next = names.findIndex((_, i) => !done.has(i + 1)) + 1;
  const link = next ? `<a href="#Step${next}" data-gostep="${next}">Go to step ${next}: ${escHtml(names[next - 1])}</a>` : '<b>All steps are done.</b>';
  return `<div class="box sp-progress"><h2 class="sp-progresstitle">Steps to post the ${escHtml(SHOWCASES[kind].label)} showcase: ${names.length} steps</h2>
    <div class="progress" role="progressbar" aria-label="Steps done" aria-valuemin="0" aria-valuemax="${names.length}" aria-valuenow="${done.size}"><div class="progress-bar" style="width:${Math.round((done.size / names.length) * 100)}%"></div></div>
    <div class="sp-progresstext">${done.size} of ${names.length} steps done. ${link}</div></div>`;
}

function renderOut() {
  const kind = state.tab;
  const post = g2gPost(kind, state.values[kind], sheetJoins);
  current = post;
  const out = $('#Out');
  const hasName = Boolean((state.values[kind].name || '').trim());
  const nameWhat = kind === 'ons' ? 'surname' : kind === 'ops' ? 'place' : kind === 'projects' ? 'project name' : 'cemetery category name';
  const waiting = `<div class="status">Type the ${nameWhat} on the left to see this step.</div>`;
  const step1 = stepHtml(kind, 1, 'In G2G, choose <a href="https://www.wikitree.com/g2g/ask" target="_blank" rel="noopener">Ask a Question</a>. Category: <b>The Tree House</b>.', '');
  const step2 = kind === 'projects'
    ? stepHtml(kind, 2, 'Fill in the facts on the left', '<div class="form-text">A project has no look-up. Type what you know from its page; anything left empty is left out of the post.</div>')
    : stepHtml(kind, 2, 'Press Look up facts on WikiTree+', lookupHtml(kind));
  if (!hasName) {
    out.innerHTML = `${progressHtml(kind)}${step1}${step2}${stepHtml(kind, 3, 'Copy each part below into the matching box', waiting)}${stepHtml(kind, 4, 'After you post, save the G2G post number', waiting)}`;
    return;
  }
  const length = post.titleLength > 60 ? ` <span class="sp-badge gold">${post.titleLength} characters</span>` : ` <span class="sp-muted">(${post.titleLength} characters)</span>`;
  const sections = `<div class="form-text mb-2">Paste the post into the editor with Ctrl+V (or Cmd+V).</div>
    <div class="box">${copyRow('The question in one sentence (title)', post.title, 'title', length)}</div>
    <div class="box"><div class="sp-copyrow"><div class="sp-copylabel">More information for the question (the post)</div>
      <button type="button" class="btn btn-primary btn-sm" data-copybody="1">Copy post (formatted)</button></div>
      <div id="Preview" class="sp-preview"></div></div>
    <div class="box">${copyRow(kind === 'projects' ? 'WikiTree ID/URL: leave this box empty for a project (G2G does not accept a project page)' : kind === 'cemeteries' ? (post.profileField ? "WikiTree ID/URL: the cemetery's Space page (G2G does not accept the category)" : 'WikiTree ID/URL: leave this box empty (G2G does not accept a category, and no Space page was given)') : 'WikiTree ID/URL if this relates to a person or free-space profile', post.profileField, 'profile')}</div>
    <div class="box">${copyRow('Surnames/Tags', post.tags.join(' '), 'tags')}</div>
    <div class="box">${copyRow('Picture address (if the picture does not appear after pasting)', post.image.url, 'imageurl')}
      <div class="mt-2">${copyRow('Picture description (alt text)', post.image.alt, 'alt')}</div></div>
    <div class="box green"><h3>Check before posting</h3><ul class="mb-0">${post.notes.map((n) => `<li>${escHtml(n)}</li>`).join('')}</ul></div>`;
  out.innerHTML = `${progressHtml(kind)}${step1}${step2}${stepHtml(kind, 3, 'Copy each part below into the matching box', sections)}${stepHtml(kind, 4, 'After you post, save the G2G post number', `<div class="box" id="G2gSave">${g2gSaveHtml(kind)}</div>`)}`;
  $('#Preview').replaceChildren(...toElements(post.body));
}

function renderAll() {
  renderTabs();
  renderForm(state.tab);
  renderOut();
}

function onInput(event) {
  if (event.target.dataset && event.target.dataset.step) {
    const n = Number(event.target.dataset.step);
    setStep(state.tab, n, event.target.checked);
    renderOut();
    const again = $(`[data-step="${n}"]`);
    if (again) again.focus(); // the page was redrawn: keep the keyboard on the box that was ticked
    return;
  }
  if (event.target.dataset && event.target.dataset.g2g) {
    const st = (g2gSave[state.tab] = g2gSave[state.tab] || {});
    st.value = event.target.value;
    return;
  }
  const wasEmpty = !(state.values[state.tab].name || '').trim();
  const kind = state.tab;
  const el = event.target;
  if (el.dataset.f) state.values[kind][el.dataset.f] = el.type === 'checkbox' ? (el.checked ? 'yes' : '') : el.value;
  else if (el.dataset.s) state.values[kind].social[el.dataset.s] = el.value;
  else return;
  save();
  renderOut();
  if (wasEmpty !== !(state.values[state.tab].name || '').trim()) renderTabs();
}

function onClick(event) {
  if (event.target.closest('[data-lookup]')) { runLookup(state.tab); return; }
  if (event.target.closest('[data-g2gsave]')) { saveG2g(state.tab); return; }
  if (event.target.closest('[data-signin]')) { signIn(); return; }
  if (event.target.closest('[data-signout]')) { event.preventDefault(); session.signOut(); loginMessage = ''; renderAll(); return; }
  const tab = event.target.closest('[data-tab]');
  if (event.target.closest('[data-sheet]')) { loadSheet(state.tab); return; }
  if (tab) { state.tab = tab.dataset.tab; renderAll(); if (!sheetTried.has(`${state.tab}|${state.dates[state.tab]}`)) loadSheet(state.tab); return; }
  if (event.target.closest('[data-clear]')) { state.values[state.tab] = { social: {}, pickKey: (state.picks[state.tab] || {}).key }; delete stepsDone[stepKey(state.tab)]; setStep(state.tab, 0, false); save(); renderAll(); return; }
  const go = event.target.closest('[data-gostep]');
  if (go) { event.preventDefault(); const step = document.getElementById(`Step${go.dataset.gostep}`); if (step) step.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
  if (!current) return;
  const body = event.target.closest('[data-copybody]');
  if (body) { copyRich(toHtml(current.body), toPlain(current.body), $('#Preview'), body); return; }
  const copy = event.target.closest('[data-copy]');
  if (!copy) return;
  const text = { title: current.title, profile: current.profileField, tags: current.tags.join(' '), imageurl: current.image.url, alt: current.image.alt }[copy.dataset.copy];
  if (text) copyText(text, copy);
}

function init() {
  $('#Footer').innerHTML = `<p>G2G post page, Showcase Picker v${escHtml(VERSION)} (${escHtml(RELEASED)}) &middot; Created by <a href="https://www.wikitree.com/wiki/Robinson-27225">Robinson-27225</a> &middot;
    This page makes text to copy. It does not post to G2G. When you sign in with WikiTree and press Save to the schedule sheet, it sends only the G2G post number (and your sign-in) to the Showcase Picker's backend.</p>`;
  document.addEventListener('input', onInput);
  document.addEventListener('click', onClick);
  renderAll();
  loadSheet(state.tab); // the day's links (and name) from the sheet, once when the page opens
  fetchJoinLinks().then((r) => { sheetJoins = r; renderOut(); });
  resumeSignIn(); // finish a WikiTree sign-in the browser just came back from
}

init();

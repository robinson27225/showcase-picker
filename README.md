# Showcase Picker (`showcase-picker`)

One page that shows every showcase pool in one place, so the week's four features can be picked in minutes.

| Tab | Showcase | Day | The pool |
|---|---|---|---|
| One Name Studies | One Name Tuesday (ONS) | Tuesday | ONS Profiles: surname, profile count, last posted, next scheduled |
| One Place Studies | One Place Wednesday (OPS) | Wednesday | The Trello board "One Place Studies - Studies": the #OnePlaceWednesday list (next up) and the Social Media Showcase list (done) |
| Projects | Project Showcase (PSH) | Thursday | Every project on the Project Showcase tab, with members, year started, last featured, and theme match |
| Cemeteries | Cemetery Showcase (CSH) | Friday | Cemetery Candidates, ranked by profile count, for the region of the week, minus any cemetery on the schedule within 12 months |

The tabs run in the order of the week: Tuesday, Wednesday, Thursday, Friday. For a pick, press **Choose** on the row, so the
week's four picks are in one list at the top of the page (with **Copy the list** and **Copy all values** buttons for sharing). A pick that
is not in a list can be typed in under **Pick one that is not in the list**. Choices are kept in the browser. After signing in with WikiTree, a
**write button** on the pick (for example **Set the Trello due date**) shows exactly what would change and, when you confirm, writes it to the
sheet or Trello (see "Login, Refresh now, and writing picks"). Press **Copy values** to copy the placeholder values. The page copies the exact placeholder values the Social Scheduler template asks for, one
labeled line each (for example `CEMETERY`, `N`, and `CATEGORY URL`). **The picker never writes social post text**, only the values. (The separate G2G page below writes the weekly G2G post.)

**Copy wiki row** (v0.2.0) copies one table row for `Space:Social_Media_Posts`, so Liza can paste each pick into the new week's section on
Fridays. The row has the day, the subject cell (the tag link, the linked name, and the image), and the standard empty link cells, which
the Social Scheduler's finished rows replace later. It is table markup for the page, **not post text**. The button is on every tab, in the
pick box, and in the picks list at the top (**Copy the week's wiki rows**, Tuesday to Friday). A Projects pick with no image file name
copies with the placeholder image `FIFW-x.png` and a warning. The last cell's `{{G2GLink|}}` is filled with the showcase's own G2G post number
(v0.8.5), read from the **G2G post** column of its tab in the schedule sheet; the person who makes the G2G post saves it there with the **G2G post number** box on the G2G page. For a cemetery, saving the number also changes that Friday's **Status** to Posted (from Proposed or blank; any other status you typed stays). With no number saved yet, the cell stays empty and the check note says so. The cells, tag names, image names, and widths are in `js/config.js`
(`WIKI_ROW_CELLS` and `WIKI_ROW`); the Cemeteries tag name, image width, and (lack of) row color were confirmed by Azure.

Plain static files: HTML, CSS, and JavaScript, styled with the WikiTree Developers Style Guide. No server and no build step for
the page itself, and **no keys or passwords in the page or in this folder**. The live data and the write-back come from a small Google
Apps Script in your own Google account (`apps-script/`), which checks the WikiTree sign-in and holds the Trello key and token in its private settings.

## Run it

Double-click `index.html`, or serve the folder:

```bash
npm run serve        # then open http://localhost:8000
npm test             # node:test suite (Node 18 or newer)
npm run bundle       # after changing js/: rebuilds js/app.bundle.js
npm run script       # after changing js/ or apps-script/handlers.gs: rebuilds apps-script/ShowcasePicker.gs
node tools/stub-backend.mjs   # a stand-in backend with made-up data, to try sign-in, refresh, and writes safely
```

Handy addresses while testing: `?today=2026-12-03` pretends today is that date, `?tab=cemeteries` opens that tab
(`ons`, `ops`, `projects`, `cemeteries`), and `?backend=http://localhost:8766/exec` points the page at the stand-in backend (only an address on
this computer is accepted, so a link from someone else cannot send the sign-in anywhere). With the stand-in, add `&authcode=ok-Robinson-27225` to "sign in" as that WikiTree ID (there is no real WikiTree there).

## How the data gets there

A static page cannot read private Google Sheets or Trello, and it must not hold credentials. There are two ways the page gets its data.

**Live (the normal way once the backend is set up).** After you sign in with WikiTree, the page asks the Apps Script backend, which reads
the sheets and the board and returns the same data the files below hold. **Refresh now** reads them again. See "Login, Refresh now, and writing picks".

**From files (no backend, or the fallback).** A refresh task writes files and the page reads them:

```
Claude task (connectors)  ->  data/raw/*.json  ->  npm run export  ->  data/*.json + data/data.js  ->  the page
 reads the sheets + Trello    raw rows as read      tools/export.mjs      normalized facts               js/app.js
```

The files in `data/` hold **facts only** (names, counts, normalized dates, links). Everything that depends on today's date, such
as "weeks since featured", the next showcase date, the theme match, and "not used in the last 12 months", is worked out by the
page when it opens, so the data never goes stale by itself.

### The refresh task (the fallback when the backend is not used)

Run it **every Thursday morning**. The page plans the following week: Liza updates the live social media posts page on Friday, so the
Saturday roundup crew can share it on Saturday mornings. The page's week rolls over on Thursday (Thursday to Sunday show next
week, Monday to Wednesday show this week), and the week can be stepped forward or back. A refresh on demand is the same task
run again. Nightly is not needed: the sheets change a few times a week, and the Cemetery Candidates tab is rewritten monthly. The page shows **Last updated** at the top and warns when the data is more than
8 days old.

The refresh is a Claude task with the Google Sheets and Trello connectors. Its prompt is in
`~/code/docs/showcase-picker/refresh-task-prompt.md`. In short, it:

1. Reads the tabs below with the Google Sheets connector and writes each one to `data/raw/<file>.json` as
   `{ "source": "...", "capturedAt": "<ISO time>", "values": [[...], ...] }` (a list of rows, each a list of cell texts).
2. Reads the Trello board with the Trello connector and writes `data/raw/trello-ops.json` (see below).
3. Runs `npm run export`, reads its output, and reports every data warning.
4. Runs `npm test`, and runs `npm run bundle` only if `js/` changed.

| Raw file | Where it comes from | Notes |
|---|---|---|
| `project-showcase.json` | Social Media Post Schedule, tab **Project Showcase**, A:G | Type, Project, Post Week, Image, link, Members, Year Started. The link cell may be left blank when it is the standard `Project:` page. A project whose link is a `Space:` page (or whose **Free space** column says Yes) is a free space page, and a project marked "Yes" in the **Retired** column has closed. Both are listed but hidden unless "Show free space and retired pages" is ticked |
| `upcoming.json` | same sheet, tab **Upcoming**, columns F:G | Thursday (PSH) and PSH pick. Gives the next Thursday slots |
| `ons-profiles.json` | same sheet, tab **ONS Profiles**, A:D | Surname, profiles, last posted, next scheduled. Dates mix yyyymmdd numbers, date serials, and text; the export reads all of them |
| `ons-showcase.json` | same sheet, tab **ONS Showcase**, A:B | Optional. A check on ONS Profiles, so recent rows are enough |
| `cemetery-showcase.json` | same sheet, tab **Cemetery Showcase**, A:H | The weekly schedule: date, region, cemetery, link, profiles, theme match, status, notes |
| `cemetery-candidates.json` | same sheet, tab **Cemetery Candidates**, A:D | Region, category name, profiles, link. The tab is rewritten monthly by the `cemetery-candidates-refresh` task. The link may be left blank (it is the name with underscores) |
| `themes.json` | Abby's Coordinated Feature Schedule, tab **Coordinated Feature Schedule**, A3:E16 and on | Newsletter date, Week of Feature, CC theme, project sponsor, QotW. Read from row 3 |
| `trello-ops.json` | Trello board [One Place Studies - Studies](https://trello.com/b/Abd5naav/one-place-studies-studies) | `{ "lists": { "nextUp": { "name": "#OnePlaceWednesday", "complete": true, "cards": [{ "id", "name", "due", "link", "continent" }] }, "done": { "name": "Social Media Showcase", ... } } }`. A card may also be just a name. `due` is the card's due date as a local date (on a done card, the Wednesday it was featured; on a next-up card, the Wednesday it is picked for), `link` is the Space link in the card description, and `continent` is optional (see below) |

Sheet ids: Social Media Post Schedule `1WcUfFolHwh40y7JAATXSHD9LNJrp6zPOlJsvLGmZyKo`, Abby's Coordinated Feature Schedule
`1QbYB2d9qGtN9JH2bEtFlANqG6TKkiB7paa1C1T2N7t4`.

**Reading Trello.** Use `trelloReadCard` with `list_by_list` and a `limit` of 50, and follow `pageInfo.endCursor` until `hasNextPage`
is false. It returns the due date and description of each card. (The older `trelloReadList` `get` returns names only, and no more
than 25 cards.) Set `"complete": true` only when every page was read; otherwise the page says how many cards it read and links
the board. Each page is large, so process the saved result with `jq` or a script and keep only `name`, `due` (the date part), and
the first `https://www.wikitree.com/wiki/Space:` link in the description. The first card in #OnePlaceWednesday is an explanation,
not a study, and is skipped.

**Continents.** The One Place tab shows the continent of each study and suggests one when the week has no theme. The refresh may
set `continent` on each card (the best answer, since it can read the place). When it does not, the continent comes from
WikiTree+'s record of the study's category (`https://plus.wikitree.com/Categories/CIBOnePlaceStudy.json`): the words of its location,
then its coordinates. The live backend downloads that file (about 0.6 MB, with the AppID `showcasepicker`) once per refresh. The
export tool uses it when it is saved as `data/raw/cib-one-place-study.json`. Only when WikiTree+ has no record does the page fall
back to the place name and Space link word lists (`js/regions.js`). Next-up studies that still cannot be placed are listed as
data warnings. The coordinate rule is boxes, not borders, so a few border places (the Caucasus, Greek islands off Turkey, the
Yemen coast) can be wrong: set `continent` on the card to override it.

### Data warnings

The export and the page list problems found in the sheets, so they can be fixed at the source: an Image cell holding "88", a
date in the Upcoming tab that is not a Thursday, a scheduled study with 0 profiles, a theme row whose week cannot be read, and
so on. They appear in **Checks** at the bottom of the page and in the output of `npm run export`.

## The rules the page applies

- **Theme match.** The row of Abby's schedule whose Week of Feature contains the showcase date is shown first. When its project
  sponsor or CC theme names a project, that project is marked and can be copied in one click. On the One Place tab, a study
  matches when its name appears in the theme, sponsor, or Question of the Week; when none does, the page says so and prompts for
  a choice. Whole words only, so the "England" in "New England" does not match the England project.
- **Cemeteries.** A cemetery qualifies with at least 25 profiles and no spot on the Cemetery Showcase schedule within 12 months
  of the showcase date, **before or after**. Candidates left out stay visible with the reason. The region of the week comes
  from the schedule row, or from the rotation (North America, Europe, Oceania, North America, Africa, Europe, Asia, South America)
  carried on from Fri 11 Dec 2026.
- **One Place Studies, varying the continent.** The Trello due dates are the history: a done card's due date is the Wednesday it was
  featured, and a next-up card with a due date is already picked for that Wednesday. For a date with no theme, the page ranks the
  continents by how long since each was used (looking back and forward, the date itself excluded), the fewest uses in the last 8
  weeks on each side breaking ties, and suggests the first next-up study on the winner that has one waiting. A study already
  picked for another Wednesday is not suggested. The Trello due date is the pick: the Saturday OPS graphic task builds the
  Wednesday whose card has that due date.
- **Projects.** Never featured first (largest first), then longest since featured. Projects already on the Upcoming tab are hidden
  unless you untick the box.

The rules live in `js/model.js` and `js/config.js`, and are tested.

## Files

```
index.html            the page
css/showcase.css      the page's own styles (Bootstrap and wt-*.css come from the same CDNs as Tree Apps)
js/config.js          version, source links, rules, rotation, placeholder names
js/dates.js           date reading and arithmetic (yyyymmdd, serials, text, Abby's typed weeks)
js/regions.js         which continent a place is on (place name and Space link to continent)
js/build.js           raw rows to normalized data
js/assemble.js        the raw tabs and the Trello read put together into the page's data (used by the export and the backend)
js/trello.js          the Trello board as the API returns it to the shape buildOps() reads (card ids, due dates, Space links)
js/writeplan.js       works out exactly what a pick would write, without writing (used by the backend)
js/model.js           the date-dependent rules (theme match, 12-month filter, ranking, placeholders)
js/backend.js         the page's call to the backend, and which address it may use
js/app.js             the page
js/g2g.js             fills the G2G post templates from a leader's facts (title, post, ID field, tags)
js/g2gtemplates.js    the four G2G post templates (the wording lives here)
js/g2gpage.js         the G2G post page
js/wtplus.js          the "Look up facts on WikiTree+" button's search (totals and surname counts only, one request at a time)
js/richtext.js        a small source text to formatted HTML for G2G (from the Challenge Kit)
js/md5.js             WikiTree image addresses are built from the MD5 of the file name
js/g2g.bundle.js      generated by `npm run bundle` (what g2g.html loads)
js/app.bundle.js      generated by `npm run bundle` (what index.html loads, so it opens from file://)
apps-script/handlers.gs        the backend's Google-facing half (code, sheets, Trello, cache), written by hand
apps-script/ShowcasePicker.gs  generated by `npm run script`: the one file to paste into the Apps Script editor
apps-script/README.md          setup steps for the backend
tools/export.mjs      data/raw -> data/*.json and data/data.js
tools/bundle.mjs      js/*.js -> js/app.bundle.js
tools/script-bundle.mjs  js/*.js + handlers.gs -> apps-script/ShowcasePicker.gs
tools/stub-backend.mjs   a stand-in backend with made-up data, for trying the page safely
tests/                node:test suite
data/raw/, data/*.json, data/data.js    the data (not in git, see below)
```

Browsers will not load ES modules from `file://`, which is why `npm run bundle` joins the modules into one classic script. A
test fails if `js/app.bundle.js` or `apps-script/ShowcasePicker.gs` is out of date, so run `npm run bundle` and `npm run script` after changing anything in `js/`.

## G2G showcase posts (g2g.html)

`g2g.html` writes the week's G2G post for each showcase (One Name Studies, One Place Studies, Projects, Cemeteries) from a short form, so
the leaders can make it themselves. It shows the post as it will look and has a **Copy** button for each box of G2G's "Ask a Question"
form: the title, the post (copied as formatted text, with the picture, because G2G is a formatted-text editor), the WikiTree ID/URL (a Space page for the studies, the cemetery's own Space page for a cemetery that has one, and empty for projects and other cemeteries, since G2G does not accept a category or a project page there), the
tags, and the picture address and description. A **Check before posting** list says what it could not know (for example, links it
replaced with account pages). Each tab is filled in for its own day: it shows its post day's row from the day before through the day after (Cemeteries, a Friday showcase, on Thursday to Saturday), and the week being planned on other days. It never posts to G2G. The join post link that ends the One Name Study, One Place Study, and Cemetery posts comes from the **G2G Join Posts** tab of the schedule sheet (columns `Showcase` with ONS, OPS, or CSH, and `Join post link` with a G2G link or post number); change it there and reload the page. If the tab cannot be read, the link built into `js/g2gtemplates.js` is used and the page says so. It reads the day's social post links from the Social Media Post Schedule sheet (shared as "Anyone with the link can view"; the Social Scheduler writes them there). The One Name Study and One Place Study forms have an optional **Look up facts on WikiTree+** button, the other thing on the page that reads anything: public totals from plus.wikitree.com (earliest birth year, common birth countries, a place's profile count) and fills the study leaders: the managers of the study's Space page (not the project accounts WikiTree-95 and WikiTree-121), or for a surname the coordinator named on its WikiTree surname page. With none, it ticks a box and the post says the study needs a coordinator. For a surname it also fills the tags box with the top two birthplaces (a US, Canadian, or Australian state or province where there is one). The Cemeteries form has the same button: it fills the profile count, the cemetery's own Space page, the five most common surnames (by the name at death), which the post lists as "Families buried here include …" (the first two become tags), and a location tag: the most specific place with a geographical WikiTree project (its own G2G tag, such as `texas` or `canada`), or else the country. For a One Name Study or One Place Study the button also fills **Study started** from the day the study's Space page was created (read from the WikiTree API, which only answers pages on `apps.wikitree.com`, so it does not work from a file or `localhost`); where an older page redirects to the study's page (a rename or merge leaves a redirect behind), the earlier date wins. A One Place Study also gets its top five surnames (from its study category, or from the profiles with an event in the place when the category has none, "Families in this study include …", the first two become tags) and a location tag. In the posts, the picture sits to the right of the second paragraph, 250 pixels wide. For projects, the page reads the day's row of the Project Showcase tab for three optional columns: **Alt text** (the logo's description), **Join line** (the project page's own sentence about its G2G welcome post, as `[text](address)` Markdown), and **G2G tag** (the tag the project page says to follow). The last two were copied from the project pages on 10 December 2026 and are not refreshed automatically. The leader checks the filled-in boxes before copying.

- The wording is in `js/g2gtemplates.js` (a readable copy: `~/code/docs/showcase-picker/g2g-templates.md`), written for search as well as
  members: the title names the study, project, or cemetery, the first sentence says what it is, headings say
  what each section is, and the picture has a description. It adds no facts the leader did not give: the profile count, start date, and
  description are optional, and an empty one leaves its line out.
- **Steps and progress.** The right side is four numbered steps under a title with a progress bar ("N of 4 steps done", with a link to the first one not done). Tick **Done** on each step as you finish it; ticks are kept in this browser per showcase and post date, and saving the G2G post number ticks step 4. The picker's **G2G posts** button (top right) opens this page on the tab you are looking at.
- **Preloaded from the picker.** Opened on its own, `g2g.html` fills each showcase from the week's picks made in the Showcase Picker, because
  both pages keep their choices in the same browser. It only sees picks made in the browser it is open in, so a leader on another computer types
  the facts (or you send them the **Make the G2G post** link). Picks that need a login to share between computers are not built.
- **Make the G2G post** (on a chosen pick, and in the picks list) opens the page with the form filled in. Leaders can also open
  `g2g.html?kind=ons` (or `ops`, `projects`, `cemeteries`) and type the facts. The form is kept in the browser until that showcase's next post day, then starts empty.
- The page needs no code and holds no schedule, so it is safe for any leader to use. The links it carries from the picker are in the web address, nowhere else.
- Pictures use WikiTree's own address for an image file (from the file name), so the page needs no upload. The defaults are
  `AZPL-31.png` (ONS), `OPS_Images-4.png` (OPS), and `Cemeterist_Project-1.png` (cemeteries); a project's image file name comes from the Project Showcase tab.
- The method (a small source text turned into formatted HTML for the clipboard) follows the Challenge Kit's G2G tab (`robinson27225/challenge-kit`).

## Login, Refresh now, and writing picks

The backend lives in `apps-script/` and its setup steps (about 20 minutes, once) are in `apps-script/README.md`. In short:

- **Login.** **Sign in with WikiTree**, the way the Challenge Kit and the Marathon Kit do it (v0.8.5; it replaced the shared code). WikiTree's own
  sign-in page sends the browser back with a one-time code, the backend asks WikiTree whose it is, and lets in only a WikiTree ID on its list
  (`js/team.js`): the WikiTree Team, Azure, and the helpers Azure named (Macklem-13, Wall-7415, Tucker-11084, Craig-4574, Astle-368, Anonymous-4919,
  and Dodge-4214). The page never sees a password; it keeps only a sign-in token in this browser tab for up to two hours, and the G2G page
  shares it when opened from the picker. Closing the tab forgets it, and **Sign out** also cancels it on the backend. To let someone in, add their WikiTree ID to `js/team.js`, run `npm run script`, paste the new
  `ShowcasePicker.gs` into Apps Script, and deploy a new version.
- **Refresh now.** Reads the sheets and Trello again (about ten seconds). Without a press, data up to six hours old is reused. The page shows how
  old the live data is. With no backend address in `js/config.js`, the page shows the data file it was given and says live refresh is off.
- **Writing a pick.** The write button on a pick asks the backend what it would write and shows every cell or card with its old and new
  value. Nothing changes until you press **Write it**, and the write is refused if the sheet or board changed after you looked.
  The four targets (ONS Showcase column A, the Trello due date at 9:00 AM Mountain, the Project Showcase Post Week, and the Cemetery
  Showcase name and profiles) and the cases where it stops are listed in `apps-script/README.md`. For a cemetery in another region
  than the week's rotation, the write also replaces that week's Region cell (column B, one formula per row) with the cemetery's region.
  **Mark them Posted** (on the Cemeteries tab, when a past Friday still says Proposed) writes `Posted` in the Status column for every
  Friday before today that has a cemetery and says Proposed or nothing, after the same look-and-confirm step.

The Trello key and token are used only inside the script, sent in a header, and are never returned to the page.

### What was tested

Everything in `npm test` passes: the planning rules, the date and serial handling, the Apps Script file run against stand-ins for Sheets,
Trello, the cache (with Google's 100 KB limit), and the script properties, and the page's side of the call. The page was also tried in a browser
against a stand-in server running that same script file: a WikiTree ID on the list, one that is not, a kept sign-in, Refresh now, Sign out, a write with its confirmation,
and the replace-the-other-card case. **Not tested:** a real Google deployment, a real Trello key, or a write to your real sheet or board. The
first real use is the real test, so try a pick you can undo.

## Privacy and publishing

The data comes from Google Sheets and from Abby's schedule, which are not copied into this repository, so `data/raw/`, `data/*.json`, and `data/data.js` are in
`.gitignore` and are never committed. **If the data files are uploaded to the public Apps server, they become public.**

With the backend, they do not need to be uploaded at all: the page works from an empty `data/` and loads everything after you sign in. So,
with the backend set up, upload only `index.html`, `g2g.html`, `css/showcase.css`, `js/app.bundle.js`, and `js/g2g.bundle.js` to `apps/robinson27225/showcase-picker/`
on the Apps server by hand, and leave `data/` out. The page then holds no schedule, no names, no keys, and no passwords. Without the
backend, uploading `data/data.js` makes the schedule public, so decide that first. Do not upload or deploy without Azure's yes. Cache can
hide a new upload, so hard-refresh.

The backend's Web app address is not a secret, but it only answers a person signed in with WikiTree whose WikiTree ID is on the list.

## Placeholder names

The names come from the Social Scheduler templates and the "fill from sheet" plan, and are set in `js/config.js`:

| Showcase | Placeholders |
|---|---|
| One Name Studies | `surname` |
| One Place Studies | `place`, `image`, `link` |
| Projects | `project name`, `image`, `link` |
| Cemeteries | `CEMETERY`, `N`, `CATEGORY URL` |

The scheduler's seed templates have no Cemetery Showcase template yet, so the Cemetery names follow the plan. Check each against
the template before relying on it.

## Version

See [CHANGELOG.md](CHANGELOG.md). The version is shown at the bottom of the page.

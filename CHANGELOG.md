# Changelog

Versions are `0.x` while the page is being tried out. The current version is shown in the page footer. To release: change
`VERSION` and `RELEASED` in `js/config.js`, `version` in `package.json`, and add an entry here (a test checks they agree).
Documentation-only changes (README) don't get a new version.

## 0.8.11 (2026-12-30)

- **The G2G page no longer opens on an earlier week's showcase.** It kept the last form in the browser with no date, so someone who makes the post without choosing the pick on the same computer kept seeing the old study. A form is now kept only for its own post day; after that it starts empty and the name comes from the schedule sheet. Reported by Wall-7415.
- A form typed before this update that did not come from a pick is cleared once, because it has no date.

## 0.8.10 (2026-12-30)

- **Sign out now cancels the sign-in on the backend too.** Before, it was only erased from the browser and ran out by itself later.
- **A sign-in belongs to one browser tab and lasts two hours** (it was the whole browser and six hours). Closing the tab ends it. The G2G page is still signed in when you open it from the picker. Everyone signs in once more after this update; saved picks and G2G drafts are kept.
- **The "Make the G2G post" button is back on each pick.** Two parts of the page used the same name for different things, which left the button's link empty, so it was not shown. The build now stops when that happens. The G2G page it opens is already signed in.
- **The app ID sent to WikiTree and WikiTree+ is now all lowercase** (`showcasepicker`).
- **The backend needs the new `ShowcasePicker.gs`** (paste it over the old one and deploy a new version) before the page files are uploaded: `js/app.bundle.js` and `js/g2g.bundle.js`.

## 0.8.9 (2026-12-25)

- **Top surnames no longer include letters after a name or royal titles.** A cemetery look-up such as Westminster Abbey listed MP, KG, PC, and England as surnames. It now takes the birth surname from the WikiTree ID when the name never changed, and for a royal "of England".

## 0.8.8 (2026-12-24)

- **The planning week box at the top shows that week's theme**, project sponsor, and Question of the Week from Abby's schedule, so they are visible on every tab.
- The One Name Studies tab also shows the theme box, like the other tabs, to help find a surname that matches a proposed notable.
- **Saving a G2G post number works on a tab with no spare column.** The OPS Showcase tab ends at its last used column, so the script now adds a column before writing the "G2G post" header. Needs the new `ShowcasePicker.gs`.

## 0.8.7 (2026-12-22)

- **Copy wiki row now includes the post links.** It takes each platform's link from the showcase's row in the schedule sheet and writes it the way the Social Scheduler does, with the YouTube video and the G2G post in the last cell. A platform with no link on the sheet keeps the blank cell, and the page names it.
- The links and the G2G number are left out, with a warning, when the sheet has a different study on that date than the one you chose.
- A pick with no profile count no longer shows the word "profiles" by itself.

## 0.8.6 (2026-12-22)
- **A cemetery's Status becomes Posted when its G2G post number is saved.** Saving the number on the G2G page (step 4, Cemeteries tab) also sets the **Status** cell of that Friday's row to Posted when it said Proposed or was blank. A status you typed (for example Skipped) is left alone, and the confirmation message says the Status is now Posted. Saving a number that was already there (saved before this version) fixes a Status that was never changed. The other showcases' tabs have no Status column, so nothing changes for them.
- **Team tools link** at the top of the picker and the G2G page (https://apps.wikitree.com/apps/robinson27225/team-tools/).
- **WikiTree rules check.** The look-up that reads a surname's genealogy page now names the app (`appId`), as the App Policies ask. A private Space page is now reported as "not found, or is private".
- **A typed surname or cemetery name that starts with =, +, -, or @ is refused**, so it cannot be written into the sheet as a formula.
- **Security fix: the region of a cemetery pick must be one of the rotation's regions.** Before this, a signed-in person who sent their own request to the backend could put a formula in the Region cell (since 0.8.4). Found by a security review.
- **The backend needs the new `ShowcasePicker.gs`** (paste it over the old one and deploy a new version); the page files to upload are `index.html`, `g2g.html`, `css/showcase.css`, `js/app.bundle.js`, and `js/g2g.bundle.js`.

## 0.8.5 (2026-12-18)
- **The G2G post number, saved once and used by Copy wiki row.** Step 4 of the G2G page: after you post, paste the G2G post's link (or just its number) and press **Save to the schedule sheet**. It goes into a new **G2G post** column of that showcase's own tab (ONS Showcase, OPS Showcase, Project Showcase, or Cemetery Showcase), in the row for the post date; the column is added at the end of the tab the first time. The box shows the number already on the sheet, and a different number already there is replaced only after a yes.
- **Copy wiki row fills `{{G2GLink|}}`.** The picker reads that column when you copy a row (one tab per showcase, and once when the page opens, so the copy does not wait). With no number saved yet, the row still copies and the check note says so; if the sheet cannot be read, it says that instead.
- **Sign in with WikiTree instead of a code (the picker and the G2G page).** The shared code is gone. **Sign in with WikiTree** works as in the Challenge Kit and the Marathon Kit: WikiTree sends the browser back with a one-time code, the backend asks WikiTree whose it is, and only a WikiTree ID on its list gets in: the WikiTree Team (Robinson-27225, Brown-8212, Trtnik-2, Ko-31, Casey-1, Whitten-1, Weatherall-96, Langholf-2, Nelson-3486, Fiscus-32, Bech-2, Harris-5439) and Macklem-13, Wall-7415, Tucker-11084, Craig-4574, Astle-368, Anonymous-4919, and Dodge-4214. Anyone else is told to ask Azure. The sign-in lasts six hours, is shared by the two pages, and **Sign out** ends it. The page never sees a password. The list is `js/team.js` (change it, run `npm run script`, paste the new script, and deploy a new version).
- **G2G page layout.** The right side is now four numbered steps: 1 In G2G choose Ask a Question, 2 **Look up facts on WikiTree+** (the button moved here from the form on the left; a project has no look-up), 3 the parts to copy, 4 save the G2G post number. The page has a **Back to the Showcase Picker** button at the top (it returns to the same tab).
- **G2G posts button on the picker.** A **G2G posts** button at the top right of the picker opens the G2G post page on the tab you are looking at (`g2g.html?tab=ons`, `ops`, `projects`, or `cemeteries` also works by hand).
- **Progress through the steps (G2G page).** A title above the steps says how many there are (4), with a progress bar, "N of 4 steps done", and a link to the first step not done. Each step has a **Done** box; ticks are kept in this browser for that showcase and post date (so next week starts fresh), and saving the G2G post number ticks step 4 for you. **Clear this form** also clears that showcase's ticks.
- **The backend needs the new `ShowcasePicker.gs`** (paste it over the old one and deploy a new version). The Script Property `HOST_CODE` is no longer used and can be deleted. The G2G page sends the number to the backend, so its footer says so (it still never posts to G2G).
- Inside: the CSV reader, the G2G number rules, the sign-in, and the sign-in list moved to their own small files (`js/csv.js`, `js/g2gid.js`, `js/login.js`, `js/team.js`) so both pages and the backend can share them.

## 0.8.4 (2026-12-17)
Cemeteries tab:
- **The region follows the pick.** When the cemetery you choose is in another region than the week's rotation (for example Pioneer Cemetery in West Virginia on a Europe week), the pick box says so, and the write button also changes that week's Region cell to the cemetery's region. Only that week changes; the other weeks keep the rotation. The cemetery's region comes from the candidate list, or from the new **Region** list on "Pick one that is not in the list" (left on "Keep the week's region", the Region cell is not touched).
- **Past weeks are marked Posted.** A box on the tab lists the past Fridays that have a cemetery and still say Proposed (or nothing). After unlocking, **Mark them Posted** shows exactly what would change and writes only after you confirm. Any other status you typed (for example Skipped) is left alone.
- **Last featured and Next scheduled columns** on the cemetery list, as on the other tabs, from the Cemetery Showcase tab's dates (a Friday counts as featured from that day on). "Never" means it is on no Friday of the schedule. The schedule's own cemeteries are now rows of the list too (they drop off the candidate list when it is rebuilt), shown with "Also show candidates that do not qualify", so their dates can be seen; the sheet's first Friday is 11 December 2026, so there is no earlier history.
- **Sheet change (done 17 December 2026):** the Region column of the Cemetery Showcase tab was one formula for all 52 rows, so a row could not be changed without breaking the rest. It is now the same formula on each row (same values).
- **The backend needs the new `ShowcasePicker.gs`** (paste it over the old one and deploy a new version); without it, the write button still works but leaves the Region alone and the Posted button reports an unknown pick.

## 0.8.3 (2026-12-16)
- **Join post links come from the schedule sheet.** The new **G2G Join Posts** tab holds the G2G join post for the One Name Study, One Place Study, and Cemetery posts, so a new one can be pasted there with no change to the page. A link or the post number alone both work. If the tab cannot be read, the built-in link is used and the page says to check it. Projects still use the Join line column of the Project Showcase tab.

## 0.8.2 (2026-12-12)
Look up fixes on the G2G page:
- **Big surnames work.** Above 5,000 profiles the earliest birth year and birthplaces were left empty (Reilly has about 6,800). The limit is now 30,000.
- **Tags:** the One Name Study tags box is filled with the top two birthplaces, as a US, Canadian, or Australian state or province where there is one, otherwise the country. Spellings of one country (Italia, Two Sicilies, and colonial names) are counted together. One Place Study posts tag the top two surnames (was three).
- **Study leaders** are the managers of the study's Space page, leaving out the project accounts WikiTree-95 and WikiTree-121, or the coordinator on the surname's genealogy page. With neither, or with the page marked "Needs Coordinator", a new box is ticked and the post says the study needs a coordinator.
- **One Place Study surnames:** when the study's category has no profiles in WikiTree+ (for example Fort Randolph, Virginia), they are counted from the profiles with a birth, death, or marriage there.
- **Location tag:** a study or cemetery written "Town, State" is known to be in the United States, so Fort Randolph, Virginia is tagged `virginia`, not `virginia_colony`.
- **One Name Study picture description:** "word cloud of surnames in the shape of the WikiTree logo".

## 0.8.1 (2026-12-12)
- **New One Name Study picture:** AZPL-31.png, in the G2G post and the social media page wiki row.
- **G2G page buttons:** "Get the links to this week's posts from the sheet" and "Look up facts on WikiTree+" are solid dark green (#25422B) with white text, and "Clear this form" is a gold button.

## 0.8.0 (2026-12-10)
G2G post changes, all four showcases:
- **The picture sits to the right of the second paragraph, 250 pixels wide** ("The ... Name Study is this week's ...", "The ... One Place Study ...", "The ... Project is this week's ...", "This week's Cemetery Showcase ..."), in the preview and in the pasted text. New default pictures and descriptions: One Name Study keeps Steve_s_Tools-50.png ("word cloud of surnames in the shape of a tree"), One Place Study FIFW-49.png ("A map with a location pin, on a gold circle"), Cemetery FIFW-35.png ("A dark granite headstone with a vase of yellow flowers on each side, on a gold circle"). A different picture gets the standard graphic description instead.
- **No more cousin_bait tag** on One Name Study and One Place Study posts.
- **One Name Study:** the two most common birthplaces are tags (after the surname). The **Look up** button now fills "Study started" from the day the study's Space page was created, and, when the study's page was renamed or merged from an older page, the older date wins. WikiTree leaves the old page behind as a redirect, so the old pages are found by their usual names (for example `Space:Surname_One_Name_Study`, or a place without its last parts, such as `Space:122-124_Columbia_Heights_One_Place_Study` for `122-124 Columbia Heights, Brooklyn, New York`) and counted only when they redirect to the study's page. Tested on that Columbia Heights study: Dec 2021, not the page's own Jul 2022. The message says which page the date came from.
- **One Place Study:** the Look up button also fills the top five surnames (from the study's category; the post says "Families in this study include ..." and the first three become tags), the start date as above, and the location tag (the most specific place with a geographical WikiTree project, else the country), which goes before the surname tags.
- **Project Showcase:** the title is "Project Showcase: Name" (the post's first heading too). The picture description comes from the new "Alt text" column of the Project Showcase tab, the join sentence from a new "Join line" column (the project page's own words, with its G2G welcome post link), and the project's G2G tag from a new "G2G tag" column; the page reads all three from the day's row. The old "Say hello in the project's G2G welcome post" line is gone.

## 0.7.3 (2026-12-09)
- **One Place Study continents come from WikiTree+.** Places such as "Porto, Norte", "Abbotsford House, Selkirkshire", "Burton, OK", and
  "Chatham Islands" were reported as "continent not known", because the picker only had a list of place words. It now reads WikiTree+'s
  record of each study's category: the words of its location first, then its coordinates. On WikiTree+'s file of 971 studies, the coordinates
  agree with the old word lists in 852 of the 855 studies where both gave an answer. Two of the other three were the word list being wrong
  (Jamaican parishes named Surrey and Middlesex were placed in Europe); the third is Hawaii, which the lists keep in North America.
- The word lists are now the fallback, not the first choice. A card's own `continent` still wins over both.
- The live backend downloads WikiTree+'s file (about 0.6 MB) once per refresh, not per place. If WikiTree+ does not answer, the page still
  loads, one data warning says so, and the word lists are used. The export tool uses `data/raw/cib-one-place-study.json` when it is there.

## 0.7.2 (2026-12-09)
- **Free space pages and retired projects are hidden, not removed.** Version 0.7.1 dropped free space pages from the Projects list, but one is
  sometimes the week's feature, and a retired project may be revived. They are now listed with a gold "free space" or "retired" tag, and hidden by
  default. Tick **Show free space and retired pages** to see them. If the week's theme names one, it is shown anyway. The sheet is read the same way as
  before: a `Space:` link (or "Yes" in the **Free space** column) marks free space, and a new **Retired** column marks a closed project. Change a
  project's link back to `Project:` when a free space page becomes a full project, and clear the Retired cell when a project is revived.
- Picking a free space or retired project still works: it is written to the sheet like any other.

## 0.7.1 (2026-12-09)
- **Free space pages are left out of the Projects list.** A page on `Space:` instead of `Project:` (Popes, Time Team, Frenchmen, China, and so on) is not
  a real WikiTree project, so it is no longer offered. The sheet has a new **Free space** column on the Project Showcase tab (column T, "Yes" when the
  link is a `Space:` page; a formula sets it). The picker also treats any `Space:` link as free space, so it still works if the column is blank or missing.
  The Projects tab says how many were left out and which.
- The Project Showcase tab's Image column was filled in with the flag and logo files (Azure's `FIFW-` project logos, the Flag Images category, and logos
  from project pages). That is sheet data, not code.

## 0.7.0 (2026-12-06)
- **The Cemetery Showcase post names the families buried there.** A new **Top surnames** box on the Cemeteries form adds one line after the
  profiles sentence: "Families buried here include Smith, Martinez, Moore, Davis, and Trujillo." (one surname reads "the Smith family"). People
  search for an ancestor's surname with a cemetery or town, so the names make the post easier to find for the families buried there.
- **Look up facts on WikiTree+** now also fills that box (when it is empty) with the five most common surnames among the public profiles in the
  category, counted by the name each person had at death (the name on the stone). Ties are alphabetical, and placeholder names such as
  "Unknown" are skipped. It is a separate search after the first, never at the same time. Only surnames and counts are used: no first names, dates, or profile IDs.
- **A location tag.** The same button fills a **Location tag** box (it replaces the cemetery form's "Extra tags" box) from where WikiTree+ says the
  cemetery is: the most specific place above it with a geographical WikiTree project, using the G2G tag that project names on its page
  (for example `texas`, `quebecois`, `wales_project`, `irish_roots`, `nordic` for Norway, `latin_america` for Argentina), and the country when
  no project covers it (`belgium`). A US state without its own project gets `united_states`. Projects and tags were read from
  https://www.wikitree.com/wiki/Help:Projects and the project pages on 6 December 2026. Regions the place names cannot show (Appalachia, Acadians) are left to you.
- The first two surnames become G2G tags, after the location tag. A cemetery post now has six tags: cemeteries, social_media, wikitree_love,
  the location, and two surnames.
- If WikiTree+ does not answer, or the category has more than 5,000 profiles, the box stays empty with a short note, and the post has no surname line.
  You can always type or change the names.
- **The "ambassadors" tag is gone from all four G2G posts.**
- **Tags never have special characters**, on all four posts: accents become the plain letter, and spaces and hyphens become an underscore
  ("Côte d'Ivoire" becomes `cote_divoire`, "Peña-Smith" becomes `pena_smith`).

## 0.6.1 (2026-12-05)
- **Each showcase's G2G page is filled in for its own day.** A tab shows its post day's row from the day before through the day after, for that
  week: One Name Studies (Tuesday) on Monday to Wednesday, One Place Studies (Wednesday) on Tuesday to Thursday, Projects (Thursday) on
  Wednesday to Friday, Cemeteries (Friday) on Thursday to Saturday. On the other days the page shows the week being planned, as before.
  Before, on a Friday the Cemeteries tab jumped to the next Friday.

## 0.6.0 (2026-12-05)
- **The G2G page reads the day's social post links from the Social Media Post Schedule sheet.** When a tab opens (and when you press **Get the
  links to this week's posts from the sheet**), the page reads that showcase's row for the planned date from its tab (ONS, OPS, Project, or
  Cemetery Showcase), finds the columns by their header text (`Facebook link`, `X link`, and so on), and fills the social links. It also fills
  the name (the cemetery category, surname, study, or project) when the form has none. The Social Scheduler writes the links there after
  the posts go out (its "Send links to the sheet" button).
- A link you typed is kept. A link that came from the sheet earlier is replaced by the sheet's newer one when you read it again.
- The page only reads. The sheet must be shared as "Anyone with the link can view"; if it is not, the page says so and the links can still be pasted.

## 0.5.1 (2026-12-05)
- The Project Showcase post has a new paragraph after its opening line on why taking part in a project helps (working alongside members who know the
  place, records, or topic; a shared goal; meeting members who care about the same ancestors). The "Find more projects" line was shortened so it does not repeat it.

## 0.5.0 (2026-12-05)
- **The Cemetery form has the "Look up facts on WikiTree+" button.** It asks WikiTree+ about the category (one search for the numbers, one for the
  links in the category's info box), fills the profile count when that box is empty, and fills a new **cemetery's own Space page** box when the
  category info box names one (for example Category:Fairmont_Cemetery,_Raton,_New_Mexico names Space:Fairmont_Cemetery_Raton_NM_USA).
- **The cemetery's Space page also goes in G2G's "WikiTree ID/URL" box** (G2G takes a Space page there, but not a category). With no Space page the box is
  still left empty, as before.
- When there is a Space page, the post adds one line: "The cemetery also has its own Space page", linked. With none, the post is as before.

## 0.4.3 (2026-12-05)
- The Cemetery and Project Showcase posts no longer offer anything for G2G's "WikiTree ID/URL" box: G2G does not accept a category there (tested by
  Azure with Mount Pleasant Cemetery) or a project page, so the page says to leave it empty. The One Name Study and One Place Study posts still give
  their Space page for that box.
- None of the four showcase posts says "the free family tree where genealogists collaborate" any more. The posts are shared in G2G, where the
  readers are members who already know what WikiTree is.

## 0.4.2 (2026-12-05)
- The "Look up facts on WikiTree+" button on a One Name Study form also reads the study coordinator from the surname's page on WikiTree
  (`https://www.wikitree.com/genealogy/SURNAME`, the "Coordinator:" line) and puts their WikiTree ID in the leaders box. Leaders already typed
  in are kept. If the page names no coordinator, or WikiTree does not answer, the page says so.

## 0.4.1 (2026-12-05)
- The "Look up facts on WikiTree+" button on a One Name Study form now fills the profile count when that box is empty (for example when the
  picker's count did not come through). A count already in the box, from the picker or typed by hand, is still never replaced.
- Grey example text in the form boxes now starts with "e.g.", so it is not mistaken for a filled-in value (the "2287" example looked like a real count).

## 0.4.0 (2026-12-05)
- **Better One Name Study and One Place Study G2G posts.** Each post can now say who leads the study (WikiTree IDs, linked), when it started, and
  a facts line: for a surname, the earliest birth year and the most common birth countries; for a place, how many profiles have a birth, death,
  or marriage there and how far back the births go.
- **"Look up facts on WikiTree+" button** on those two forms. It makes one search on WikiTree+ (public profiles, its weekly copy of WikiTree),
  keeps only the totals (nothing about any person), and fills editable boxes. The leader checks them before copying. If WikiTree+ is busy or
  blocks the request, the page says so and the boxes can be typed by hand. A surname's profile count from the sheet is never overwritten.
- Facts are only added when filled in. A leader ID that is not a WikiTree ID, or a year that is not four digits, is left out and listed under
  "Check before posting".
- **Fix:** an empty optional blank no longer removes the whole line it sits on. Before, a One Name Study post with no start date lost its
  first sentence, and a project post with no join link lost its "Would you like to help?" line.
- Files to upload: `js/g2g.bundle.js` (the new features) and `js/app.bundle.js` (only so the picker footer shows 0.4.0). The Apps Script does not need to be redeployed; its copy only carries the version number.

## 0.3.2 (2026-12-05)
- The login is called just "Code", not "Host code" (the leaders who use the page are not hosts). Only the words changed; the Script Property is still named `HOST_CODE`.
- The G2G page footer no longer mentions the Challenge Kit.

## 0.3.1 (2026-12-05)
- **The G2G page opens with the week's picks.** `g2g.html` reads what was chosen in the Showcase Picker (kept in the same browser) for the week
  being planned, fills each showcase's form from it (including the profile count, links, and image file name the pick carried), and opens on the
  first showcase that has a pick. A tab shows a check mark when its form has a name. A pick fills its form once; the leader's own edits are kept
  until a different pick is made for that day. Picks made before this version carry only the name, so choose them again to carry the extra facts.

## 0.3.0 (2026-12-05)
- **G2G showcase posts.** New page `g2g.html` writes the weekly G2G post for the One Name Studies, One Place Studies, Project, and Cemetery
  showcases from a short form, and has a Copy button for each part of G2G's "Ask a Question" form (title, formatted post with picture,
  WikiTree ID/URL, tags, picture address and description). The wording is in four templates written for search: the title names the
  study, project, or cemetery, the first sentence says what it is and that WikiTree is free, headings describe each section, and the
  picture has a description. Nothing is added that the leader did not supply. Leaders need no code. Requested for the leaders who write these posts.
- **Make the G2G post** button on a chosen pick (and in the picks list) opens the page with the form filled in.
- Cemetery showcase post focuses on the category (not a Space page) and uses the Cemeterist Project picture, project page, and G2G welcome post.

## 0.2.0 (2026-12-04)
- **Copy wiki row.** A button on every tab (in the table, the banners, the values box, and the pick box) copies one table row for
  `Space:Social_Media_Posts`: the day, the subject cell for that showcase, and the standard empty link cells. **Copy the week's wiki rows**
  in the picks list copies every chosen pick, Tuesday to Friday. Requested so Liza can paste each pick on Fridays. It is table markup,
  not post text. Warnings (a project with no image file name, a name with characters that break wiki tables) show in a box on the
  tab and in the message after copying.

## 0.1.0 (2026-12-03)
First version (uploaded to the Apps server on 2026-12-04).
- **One page for the week's four showcase picks.** Four tabs: Projects (Thursday), One Name Studies (Tuesday), One Place
  Studies (Wednesday), and Cemeteries (Friday). Each tab has search, sortable columns, and a date box that starts on the next
  day of that showcase.
- **Copy values.** Each row has a button that copies the placeholder values the Social Scheduler template asks for, one
  labeled line each (for example `CEMETERY`, `N`, and `CATEGORY URL`). The page never writes post text.
- **Theme match.** On the Projects and Cemeteries tabs, the week's row from Abby's Coordinated Feature Schedule shows first.
  When its project sponsor or theme names a project, that project is marked and can be picked in one click.
- **Cemeteries.** The region of the week, ranked candidates with profile counts, and a "not on the schedule within 12 months"
  check that looks backward and forward. Candidates left out stay visible with the reason.
- **Data from a refresh, not from the page.** `tools/export.mjs` turns the raw sheet and Trello rows in `data/raw/` into
  `data/*.json` and `data/data.js`. The page shows when the data was captured and warns when it is more than 8 days old. It
  also lists problems found in the sheets (a date that is not a Thursday, an image cell holding "88", and so on).
- **One Place Studies.** Studies come from the Trello board. A study named in the week's theme, project sponsor, or Question
  of the Week shows first and can be picked in one click. When none matches, the page says so and prompts for a choice.
  The page says how many cards it read from each list when a list was only partly read.
- **Choose.** A Choose button on every row records the pick for that showcase date. The picks for the week are listed at the top of
  the page, with buttons to copy the list (for Liza) or all the placeholder values. Choices are saved in the browser only.
- **Tabs in the order of the week.** One Name Studies (Tuesday), One Place Studies (Wednesday), Projects (Thursday), Cemeteries (Friday).
- **Planning week.** Planning runs on Thursday for the following week (the live social media posts page is updated on Friday for
  the Saturday roundup), so the page's week rolls over on Thursday. A bar at the top shows the week's four dates and steps the
  week forward or back; every tab follows it.
- **Varying the One Place continent.** Each study shows its continent. The Trello due dates are the history, and when the week
  has no theme the page suggests the next-up study on the continent that has gone longest without one (looking back and forward).
  A card whose due date is the Wednesday is shown as already picked. Space links now come from the card description.
- **Login and Refresh now.** A code (one shared code) unlocks live data from the sheets and the Trello board through a
  Google Apps Script backend (`apps-script/`). **Refresh now** reads them again and the page shows how old the data is. The code is kept in memory
  only. With the backend, the data files do not need to be uploaded, so the public page holds no schedule.
- **Write a pick back.** After unlocking, a write button on the chosen pick shows exactly what will change and writes it only when confirmed:
  the surname into ONS Showcase, the Trello card's due date (9:00 AM Mountain) for the study, the project's Post Week on Project Showcase, and the
  cemetery name and profiles on Cemetery Showcase. It stops when a row, card, or project is missing, when another project holds the Thursday,
  or when another card already has the Wednesday (that one can be replaced after a second review).
- **Pick one that is not in the list.** Every tab has a form for a study, surname, project, or cemetery that is not listed (for example a study
  prepared on Trello after the last refresh). A listed or typed-in pick can then be written back the same way.
- **Opens from a folder.** `npm run bundle` joins the modules into `js/app.bundle.js`, so `index.html` works by
  double-clicking (browsers will not load ES modules from `file://`). A test keeps the bundle up to date.
- Tests for date reading (yyyymmdd numbers, date serials, text dates, Abby's hand-typed weeks) and the 12-month filter.

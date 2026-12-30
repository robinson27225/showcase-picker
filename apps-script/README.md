# The Showcase Picker backend (Google Apps Script)

This is the small program that sits behind the page. It runs in your Google account and does four things:

- **Checks the WikiTree sign-in**: WikiTree says who is signing in, and only a WikiTree ID on the list in `js/team.js` gets through, so the schedule never reaches anyone else.
- **Reads this week from the live sheets and the Trello board** (the page's data, no refresh task needed).
- **Refresh now**: reads them again when you press the button.
- **Writes a pick back**, only after the page has shown you exactly what will change and you press **Write it**.

It never posts anything and never writes post text.

The one file to paste is **`ShowcasePicker.gs`** in this folder. It is generated from the page's own code, so the page and the
backend always use the same rules. Do not edit it by hand.

## What a pick writes

| Tab | What gets written | Where |
|---|---|---|
| One Name Studies (Tuesday) | The surname, spelled with underscores like the rest of the column | Social Media Post Schedule, tab **ONS Showcase**, column A of the row whose date (column B) is that Tuesday |
| One Place Studies (Wednesday) | The Wednesday as the card's **due date**, at 9:00 AM Mountain time | The study's card on the Trello board One Place Studies - Studies. This is how the Saturday graphic task knows which study to build |
| Projects (Thursday) | The Thursday as the project's **Post Week** | Tab **Project Showcase**, column C. The Upcoming tab's "PSH pick" finds the project by that date |
| Cemeteries (Friday) | The cemetery category name and its profile count, and the region when it differs from the rotation | Tab **Cemetery Showcase**, columns C and E (and B, the region) of the row whose date is that Friday |
| Cemeteries, past weeks | `Posted` in Status for past Fridays that say Proposed or nothing | Tab **Cemetery Showcase**, column G, only after a confirmation |

It never changes the Cemetery link, Theme match, Status, or Notes columns, and it never adds or deletes rows or cards. It stops
and says so when:

- the row for that date is not in the sheet,
- the study or project is not on the sheet or board,
- another project already holds that Thursday as its Post Week (the Upcoming tab could not tell which one is the pick),
- a study that is already on the Social Media Showcase list (done) is chosen, or
- another card already has that Wednesday as its due date. For a next-up card the page offers **Replace it and review again**,
  which clears the other card's due date, and shows that change before anything is written.

Two things to know. A project's Post Week is also the date it was last featured, so writing the pick replaces the old date. And
the confirmation shows the old and new value for every cell and card, so you can see that before you press **Write it**.

## Set it up (about 20 minutes, once)

Use the Google account that can **edit both sheets** (the Social Media Post Schedule and, for reading, Abby's Coordinated Feature
Schedule). The script runs as that account.

### 1. Create the script and paste the code

1. Go to https://script.google.com and choose **New project**. Name it `Showcase Picker backend`.
2. Delete the sample `myFunction` code. Open `ShowcasePicker.gs` from this folder, copy all of it, and paste it into the editor. Press **Save**.

### 2. Deploy it, to get the web address

1. Press **Deploy**, then **New deployment**. Next to "Select type", choose **Web app**.
2. Description: `Showcase Picker 0.1.0`. **Execute as: Me.** **Who has access: Anyone.** ("Anyone" only means the address works without a Google
   sign-in. Nothing is returned unless WikiTree has confirmed the sign-in and the WikiTree ID is on the list.)
3. Press **Deploy**. Google asks you to authorize the script: choose your account and allow it. (If you see "Google hasn't verified this
   app", choose **Advanced**, then **Go to Showcase Picker backend**. It is your own script.)
4. Copy the **Web app URL** (it ends in `/exec`). Send it to Claude so it goes into `js/config.js`. It is an address, not a secret.

### 3. Get a Trello key and token

The script needs a Trello **API key** and a **token** to read the board and to set due dates. No callback address is needed for this.
A script that runs on its own server only needs the key and the token. If a Trello form still insists on a web address (it may call
it a callback, allowed origin, or iframe connector URL), paste the **Web app URL** from step 2 into it. I could not see Trello's
current form from here, so tell Claude exactly what the field says if it asks for something else.

1. Go to https://trello.com/power-ups/admin and create a new Power-Up (name `Showcase Picker`, your workspace, your own email as contact).
2. Open its **API key** tab and generate a key. Copy the **API key**. You do not need the "secret".
3. Make a token: open this address in your browser, replacing `YOUR_KEY` with the key, and press **Allow**:
   `https://trello.com/1/authorize?expiration=never&scope=read,write&response_type=token&name=Showcase%20Picker&key=YOUR_KEY`
   Copy the token it shows.

A Trello token with write access can change anything your Trello account can change, not just this board. That is why it lives only
in the script's private settings (next step), never in the page, this folder, a document, or a chat. To cancel it later, remove the
Showcase Picker app from https://trello.com/your/account (Settings, Applications).

### 4. Put the Trello secrets in the script's private settings

In the Apps Script editor, open **Project Settings** (the gear), scroll to **Script Properties**, and add two properties:

| Property | Value |
|---|---|
| `TRELLO_KEY` | The API key from step 3 |
| `TRELLO_TOKEN` | The token from step 3 |

There is no code to set. People sign in with WikiTree (the list is in `js/team.js`).

### 5. Check it

Choose the function **`checkSetup`** at the top of the editor and press **Run**. Open the **Execution log**. Every line should say `set`,
`found`, or a row count, and the last line should say Wed 9 Dec 2026 becomes `2026-12-09T16:00:00.000Z`. It reads only; it writes nothing. If a line says
`MISSING` or `NOT FOUND`, fix that and run it again. Send Claude the log if anything looks wrong (it never prints the secrets).

### 6. Switch the page on

Send Claude the Web app URL. It goes into `js/config.js` as `BACKEND_URL`, and you upload the files listed in the README (without any `data/` files).

## Changing it later

- **Let someone in (or take someone out):** change the list in `js/team.js`, run `npm run script`, paste the new `ShowcasePicker.gs`, and deploy a new version (next line). Someone taken off the list is turned away on their next request.
- **New Trello key or token:** change the two properties.
- **New code from Claude:** paste the new `ShowcasePicker.gs` over the old one, then **Deploy**, **Manage deployments**, the pencil, **Version: New version**, **Deploy**.
  The web address stays the same.
- **Signed in a long time:** a sign-in lasts two hours, or until the tab closes, then the page asks to sign in again.

## What was and was not tested

The tests run this very file against stand-ins for Google Sheets and Trello (`tests/backend.test.js`), and the page was tried end to
end against a stand-in server (`tools/stub-backend.mjs`). That covers the logic, the confirmation step, and what is written where.
It does **not** prove that Google and Trello accept the calls from your account: the first real run is the real test, which is
why step 5 reads only and why every write is shown first. Try the first write on a pick you can undo.

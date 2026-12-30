// Version, rules, and the placeholder names the Social Scheduler templates ask for.
// Placeholder names come from the templates in the Social Scheduler (src/templates.ts) and, for the Cemetery
// Showcase, from the "Fill from sheet" plan (CEMETERY, N, CATEGORY URL). If a template is renamed there, rename it here.

export const VERSION = '0.8.11';
export const RELEASED = '2026-12-30';

// The web address of the deployed Apps Script backend (ends in /exec). Leave it empty to switch live refresh and saving picks off: the page then
// shows the data in data/data.js. It is an address, not a secret.
export const BACKEND_URL = 'https://script.google.com/macros/s/AKfycbwAhU5-790Vc9jSmBC_2G6wkxlU6Rfd0tAWZ9bSS27XWHxYHem9alqlo2HDoTNuW_Fr/exec';

export const SOURCE_LINKS = {
  sheet: 'https://docs.google.com/spreadsheets/d/1WcUfFolHwh40y7JAATXSHD9LNJrp6zPOlJsvLGmZyKo/',
  abby: 'https://docs.google.com/spreadsheets/d/1QbYB2d9qGtN9JH2bEtFlANqG6TKkiB7paa1C1T2N7t4/',
  trello: 'https://trello.com/b/Abd5naav/one-place-studies-studies',
  cemeteries: 'https://www.wikitree.com/wiki/Category:Cemeteries',
};

// Rules for the Friday Cemetery Showcase (see ~/code/cemetery-showcase-method.md).
export const CEMETERY_RULES = { minProfiles: 25, noRepeatMonths: 12 };

// The eight-step region rotation for Fridays, starting with the first Cemetery Showcase on 11 Dec 2026.
export const ROTATION_START = '2026-12-11';
export const ROTATION = ['North America', 'Europe', 'Oceania', 'North America', 'Africa', 'Europe', 'Asia', 'South America'];

// Weekday numbers (Sunday is 0) for each showcase.
export const WEEKDAYS = { ons: 2, ops: 3, projects: 4, cemeteries: 5 };

// How many weeks either side of a Wednesday count as "recent" when varying the One Place Study continent.
export const VARIETY_WEEKS = 8;

// An older data file than this many days gets a "refresh" warning on the page.
export const STALE_AFTER_DAYS = 8;

// The Scheduler placeholder names for each showcase, in the order the template uses them.
export const PLACEHOLDERS = {
  projects: ['project name', 'image', 'link'],
  ons: ['surname'],
  ops: ['place', 'image', 'link'],
  cemeteries: ['CEMETERY', 'N', 'CATEGORY URL'],
};

// "Copy wiki row": one table row for Space:Social_Media_Posts. Liza starts the next week's section on Fridays, and Azure later
// pastes the Social Scheduler's finished rows over these, so only the subject cell is filled in and the link cells stay as the
// standard placeholders. The ten cells below are copied from the templates file
// (~/code/docs/social media posts page/social post page markup templates 20261204.txt): Facebook, X, Mastodon, Bluesky,
// LinkedIn, Instagram, Threads, TikTok (empty for all four showcases), Reddit, and the last cell (YouTube and the G2G link).
export const WIKI_ROW_CELLS = [
  '|[https://www.facebook.com/WikiTreeOfficial/posts// Link]',
  '|[https://twitter.com/WikiTreers/status// Link]',
  '|[https://genealysis.social/@wikitree// Link]',
  '|[https://bsky.app/profile/wikitree.bsky.social/post// Link]',
  '|[https://www.linkedin.com/feed/update/urn:li:share:/ Link]',
  '|[https://www.instagram.com/p// Link]',
  '|[https://www.threads.com/@wikitreers/post// Link]',
  '|',
  '|[https://www.reddit.com/r/wikitree/comments// Link]',
  '|[https://www.youtube.com/post// Link]<br>{{G2GLink|}}'
];

// The subject cell of each showcase. `sep` is the first character of the line: "!" makes a heading cell, and the Projects row
// uses a plain "|" cell, as the live page does. The Cemeteries tag name (Cemeteries), image width (100px),
// and lack of a row color were confirmed by Azure (relayed by the Social Media Posts markup session). Change them here if the live page changes.
export const WIKI_ROW = {
  ons: { sep: '!', tag: 'One_Name_Studies', image: 'AZPL-31.png', width: 125 },
  ops: { sep: '!', tag: 'One_Place_Studies', image: 'OPS_Images-4.png', width: 150 },
  projects: { sep: '|', tag: 'Projects', width: 125, missingImage: 'FIFW-x.png' },
  cemeteries: { sep: '!', tag: 'Cemeteries', image: 'FIFW-35.png', width: 100 },
};

// Project accounts that co-manage study pages (One Name Studies, One Place Studies). They are never shown as study leaders.
const PROJECT_PROFILES = ['wikitree-95', 'wikitree-121'];
export const isProjectProfile = (id) => PROJECT_PROFILES.includes(String(id || '').trim().toLowerCase());

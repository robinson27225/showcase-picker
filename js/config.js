// Version, rules, and the placeholder names the Social Scheduler templates ask for.
// Placeholder names come from the templates in the Social Scheduler (src/templates.ts) and, for the Cemetery
// Showcase, from the "Fill from sheet" plan (CEMETERY, N, CATEGORY URL). If a template is renamed there, rename it here.

export const VERSION = '0.1.0';
export const RELEASED = '2026-12-03';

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

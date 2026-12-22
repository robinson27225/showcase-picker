// The G2G post number of a showcase: where it is kept in the schedule sheet and how a typed link or number is read. No imports, so the
// G2G page, the picker page, and the Apps Script backend can all use it. (js/writeplan.js plans the save; js/sheetlinks.js reads it back.)

export const G2G_HEADER = 'G2G post';

/** Per showcase: the tab, the header of its date column, and the header of the column that names the study. (js/sheetlinks.js reads the same tabs; a test keeps the two lists equal.) */
export const G2G_TABS = {
  ons: { tab: 'ONS Showcase', dateHeader: 'Date of Post', nameHeader: 'ONS' },
  ops: { tab: 'OPS Showcase', dateHeader: 'Date of Post', nameHeader: 'Study' },
  projects: { tab: 'Project Showcase', dateHeader: 'Post Week', nameHeader: 'Project' },
  cemeteries: { tab: 'Cemetery Showcase', dateHeader: 'Post date (Fri)', nameHeader: 'Cemetery category name' },
};

/** Showcases whose tab has a Status column (checked 18 Dec 2026: only the Cemetery Showcase tab). Saving a G2G number there also marks the row Posted. */
export const G2G_STATUS_HEADER = { cemeteries: 'Status' };

/** The number of a G2G post from its link (with or without the title after the number) or from the number alone; '' for anything else. */
export function g2gId(value) {
  const text = String(value == null ? '' : value).trim();
  const bare = /^\d{1,3}(,\d{3})+$/.test(text) ? text.replace(/,/g, '') : text; // a number a sheet showed with thousands commas
  const m = bare.match(/^(?:(?:https?:\/\/)?(?:www\.)?wikitree\.com\/g2g\/)?(\d{3,})(?:[/?#]\S*)?$/i);
  return m ? m[1] : '';
}

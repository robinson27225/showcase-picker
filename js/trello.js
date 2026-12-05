// Turns what the Trello REST API returns for the board into the raw shape buildOps() reads. Pure: no network, no Google
// services, so it runs the same in the page's tests and inside the Apps Script backend.

import { clean } from './build.js';

/**
 * The first Space page link in a card description, as a plain address. Descriptions mix plain links and Markdown links,
 * and place names can end in ")" (Milton_(Township)), so a closing bracket is only dropped when it has no opening one.
 */
export function spaceLinkFrom(desc) {
  const m = /https?:\/\/www\.wikitree\.com\/wiki\/Space:[^\s<>"'\]]+/i.exec(String(desc || ''));
  if (!m) return '';
  let url = m[0].replace(/^http:/i, 'https:');
  for (;;) {
    const last = url[url.length - 1];
    if ('.,;:!?'.includes(last)) url = url.slice(0, -1);
    else if (last === ')' && (url.match(/\(/g) || []).length < (url.match(/\)/g) || []).length) url = url.slice(0, -1);
    else break;
  }
  return url;
}

/**
 * boardLists: [{ id, name }]; boardCards: open cards [{ id, name, due, desc, idList, pos }];
 * names: { nextUp: '#OnePlaceWednesday', done: 'Social Media Showcase' }; localDate: (UTC time text) => 'yyyy-mm-dd' in
 * Azure's time zone, so a card due at 9 AM Mountain stays on its own Wednesday.
 * Returns { lists: { nextUp: { name, complete, cards: [{ id, name, due, link }] }, done: {...} } }. A list that is not
 * on the board is left out (buildOps reports that as a data warning).
 */
export function trelloRaw({ boardLists, boardCards, names, localDate }) {
  const lists = {};
  for (const [key, listName] of Object.entries(names)) {
    const list = (boardLists || []).find((l) => clean(l.name).toLowerCase() === listName.toLowerCase());
    if (!list) continue;
    const cards = (boardCards || [])
      .filter((c) => c.idList === list.id)
      .sort((a, b) => (a.pos || 0) - (b.pos || 0))
      .map((c) => {
        const card = { id: clean(c.id), name: clean(c.name) };
        if (c.due) card.due = localDate(c.due);
        const link = spaceLinkFrom(c.desc);
        if (link) card.link = link;
        return card;
      });
    lists[key] = { name: list.name, complete: true, cards };
  }
  return { lists };
}

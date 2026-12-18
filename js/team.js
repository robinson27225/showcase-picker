// Who may sign in to the Showcase Picker and the G2G post page: the WikiTree IDs below, signed in with WikiTree (the way the Challenge Kit and
// the Marathon Kit do it). No imports, so the Apps Script backend (which decides) and the tests share this one list. The page never needs it:
// WikiTree says who signed in, and only the backend checks the list. To let someone in, add their WikiTree ID here, run `npm run script`,
// paste the new ShowcasePicker.gs into Apps Script, and deploy a new version.

// The WikiTree Team (the Docs:Team_Member_Responsibilities page, and the Challenge Kit's list of Team members).
export const WIKITREE_TEAM = {
  'Robinson-27225': 'Azure Robinson',
  'Brown-8212': 'Abby Glann',
  'Trtnik-2': 'Aleš Trtnik',
  'Ko-31': 'Betsy Ko',
  'Casey-1': 'Casey-1',
  'Whitten-1': 'Chris Whitten',
  'Weatherall-96': 'Elaine Martzen',
  'Langholf-2': 'Eowyn Langholf',
  'Nelson-3486': 'Jamie Nelson',
  'Fiscus-32': 'Julie Ricketts',
  'Bech-2': 'Paul Bech',
  'Harris-5439': 'Steven Harris',
};

// Others Azure has added: the people who help with the showcases and their G2G posts.
export const SHOWCASE_HELPERS = {
  'Macklem-13': 'Macklem-13',
  'Wall-7415': 'Wall-7415',
  'Tucker-11084': 'Tucker-11084',
  'Craig-4574': 'Craig-4574',
  'Astle-368': 'Marilyn Astle',
  'Anonymous-4919': 'Anonymous-4919',
  'Dodge-4214': 'Dodge-4214',
};

/** A WikiTree ID in one shape for comparing: spaces to underscores, lower case. */
export function teamKey(id) {
  return String(id || '').trim().replace(/ /g, '_').toLowerCase();
}

/** True when the WikiTree ID is on either list above. */
export function onTeamList(id) {
  const key = teamKey(id);
  if (!key) return false;
  return [WIKITREE_TEAM, SHOWCASE_HELPERS].some((list) => Object.keys(list).some((k) => teamKey(k) === key));
}

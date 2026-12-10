// Which continent a One Place Study is on. The refresh task can set `continent` on each Trello card itself, and that
// always wins. When it does not, the continent is worked out from the place name and the Space page link, whose tail
// usually names the state, county, or country ("Perth, Ontario"). Anything not recognized is "" (shown as "Unknown").

import { ROTATION } from './config.js';

/** The six continents, in the order the Cemetery Showcase rotation first uses them. */
export const CONTINENTS = [...new Set(ROTATION)];

const LISTS = {
  'North America': `usa|us|united states|united states of america|alabama|alaska|arizona|arkansas|california|colorado|connecticut|delaware|florida|georgia usa|hawaii|idaho|illinois|indiana|iowa|kansas|kentucky|louisiana|maine|maryland|massachusetts|massachusettes|michigan|minnesota|mississippi|missouri|montana|nebraska|nevada|new hampshire|new jersey|new mexico|new york|north carolina|north dakota|ohio|oklahoma|oregon|pennsylvania|rhode island|south carolina|south dakota|tennessee|texas|utah|vermont|virginia|washington|west virginia|wisconsin|wyoming|district of columbia|los angeles|canada|ontario|quebec|nova scotia|new brunswick|manitoba|saskatchewan|alberta|british columbia|prince edward island|newfoundland|newfoundland colony|newfoundland and labrador|labrador|yukon|northwest territories|nunavut|mexico|martinique|guadeloupe|jamaica|cuba|haiti|dominican republic|puerto rico|barbados|bahamas|trinidad|bermuda|belize|guatemala|honduras|costa rica|panama|georgia|hawai i|puebla|sonora|jalisco|oaxaca|chihuahua|veracruz|yucatan|guanajuato|michoacan|sinaloa|durango|zacatecas|coahuila|nuevo leon|tamaulipas|baja california|new france|acadia|province of massachusetts bay|province of new hampshire|connecticut colony|colony of virginia|province of new york|province of pennsylvania|new netherland|plymouth colony`,
  'South America': 'brazil|argentina|chile|peru|colombia|venezuela|ecuador|bolivia|paraguay|uruguay|guyana|suriname|french guiana|patagonia|minas gerais|sao paulo|rio grande do sul|santa catarina|parana|buenos aires',
  Europe: `england|scotland|wales|ireland|northern ireland|united kingdom|uk|great britain|isle of man|jersey|guernsey|italy|italia|france|germany|deutschland|switzerland|schweiz|suisse|netherlands|holland|belgium|luxembourg|spain|portugal|austria|poland|czech republic|czechia|bohemia|moravia|slovakia|hungary|romania|bulgaria|greece|croatia|serbia|slovenia|bosnia|albania|norway|sweden|denmark|finland|iceland|estonia|latvia|lithuania|ukraine|belarus|russia|moldova|malta|cyprus|prussia|pomerania|silesia|west prussia|east prussia|alsace|lorraine|savoy|ayrshire|east ayrshire|south ayrshire|north ayrshire|aberdeenshire|midlothian|lanarkshire|fife|perthshire|argyll|highland|highlands|orkney|shetland|antrim|armagh|down|derry|londonderry|tyrone|fermanagh|cork|kerry|clare|galway|mayo|dublin|limerick|tipperary|waterford|wexford|wicklow|kildare|donegal|sligo|leitrim|roscommon|offaly|laois|carlow|kilkenny|meath|louth|monaghan|cavan|longford|westmeath|bedfordshire|berkshire|buckinghamshire|cambridgeshire|cheshire|cornwall|cumberland|cumbria|derbyshire|devon|dorset|durham|essex|gloucestershire|hampshire|herefordshire|hertfordshire|huntingdonshire|kent|lancashire|leicestershire|lincolnshire|middlesex|norfolk|northamptonshire|northumberland|nottinghamshire|oxfordshire|rutland|shropshire|somerset|staffordshire|suffolk|surrey|sussex|warwickshire|westmorland|wiltshire|worcestershire|yorkshire|city of london|london|glamorgan|monmouthshire|pembrokeshire|carmarthenshire|cardiganshire|gwynedd|anglesey|piedmont|piemonte|molise|emilia romagna|calabria|umbria|sicily|sicilia|sardinia|sardegna|lombardy|lombardia|tuscany|toscana|veneto|liguria|lazio|abruzzo|campania|puglia|apulia|basilicata|marche|friuli|trentino|aosta valley|bern|berne|zurich|lucerne|uri|schwyz|obwalden|nidwalden|glarus|zug|fribourg|solothurn|basel|schaffhausen|appenzell|st gallen|graubunden|aargau|thurgau|ticino|vaud|valais|neuchatel|geneva|jura|rhineland palatinate|baden wurttemberg|bavaria|bayern|saxony|thuringia|hesse|hessen|westphalia|north rhine westphalia|lower saxony|schleswig holstein|mecklenburg|brandenburg|saarland|saatzig|cammin|moselle|indre et loire|haut rhin|bas rhin|brittany|bretagne|normandy|normandie|burgundy|provence|aquitaine|gascony|auvergne|loire|dordogne|noord brabant|zuid holland|noord holland|gelderland|utrecht|zeeland|friesland|groningen|drenthe|overijssel|limburg|flanders|wallonia|zakarpattia|galicia|catalonia|andalusia|castile|basque country|asturias|aragon|valencia|azores|madeira|tyrol|styria|carinthia|salzburg|vorarlberg|burgenland|transylvania|gotland|jutland|zealand|alentejo|lisbon|lisboa|centro|bardejov|presov|kosice|agder|nordland|luroy|inverness|inverness shire|borszczow|limanowa|nordrhein westfalen|sparta|peloponnese|attica|crete|jaworze|jaworze gorne`,
  Africa: 'ghana|nigeria|south africa|kenya|egypt|ethiopia|tanzania|uganda|morocco|algeria|tunisia|libya|senegal|mali|cameroon|angola|mozambique|zimbabwe|zambia|namibia|botswana|madagascar|mauritius|liberia|sierra leone|gold coast|cape colony|natal|transvaal|orange free state|congo|rwanda|sudan|somalia',
  Asia: 'india|china|japan|korea|south korea|philippines|indonesia|thailand|vietnam|malaysia|singapore|pakistan|bangladesh|sri lanka|nepal|myanmar|burma|cambodia|laos|taiwan|hong kong|mongolia|israel|palestine|lebanon|syria|jordan|iraq|iran|turkey|saudi arabia|armenia|georgia republic|azerbaijan|kazakhstan|uzbekistan|afghanistan|siberia',
  Oceania: 'australia|new zealand|southland|otago|canterbury new zealand|waikato|auckland|wellington|new south wales|queensland|victoria australia|tasmania|western australia|south australia|northern territory|fiji|samoa|tonga|papua new guinea|hawaii territory|guam',
};

const index = new Map();
for (const [continent, text] of Object.entries(LISTS)) for (const name of text.split('|')) if (!index.has(name)) index.set(name, continent);

const plain = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[\u02bb\u02bc\u2019']/g, '').replace(/[-_]/g, ' ').replace(/[^a-z0-9 ,/()]/g, ' ').replace(/\s+/g, ' ').trim();

/** The place part of a Space page link: ".../Space:Perth%2C_Ontario_One_Place_Study" gives "Perth, Ontario". */
export function placeFromLink(url) {
  const m = String(url || '').match(/\/wiki\/Space:([^?#]*)/);
  if (!m) return '';
  let tail = m[1];
  try { tail = decodeURIComponent(tail); } catch { /* keep it as it is */ }
  return tail.replace(/_/g, ' ').replace(/\s*One Place Study\s*$/i, '').trim();
}

/** "North America", "Europe", and so on, or "" when the place is not recognized. Looks at the end of the text first. */
export function continentOf(...texts) {
  for (const text of texts) {
    if (!text) continue;
    const parts = plain(text).split(/[,/()]/).map((p) => p.trim()).filter(Boolean).reverse();
    for (const part of parts) if (index.has(part)) return index.get(part);
  }
  return '';
}

// ------------------------------------------------------------------------------------------------ WikiTree+ place data

/** The key a One Place Study is looked up by: its place, without "One Place Study", accents, case, or spacing around commas. */
export const placeKey = (text) => plain(text).replace(/[\s,]*one place study\s*$/, '').replace(/\s*,\s*/g, ',').trim();

/**
 * Turns WikiTree+'s file of One Place Study categories (https://plus.wikitree.com/Categories/CIBOnePlaceStudy.json, a GeoJSON
 * list of the category, its location text, and a point) into { key: { location, lat, lon } }, keyed by placeKey(). Entries
 * that are not One Place Studies (the file also lists cemeteries) are skipped.
 */
export function placeIndexFromGeoJson(json) {
  const index = {};
  for (const f of (json && Array.isArray(json.features) ? json.features : [])) {
    const d = f && f.properties && f.properties.Default;
    if (!d || !/one place study\s*$/i.test(String(d.Category || ''))) continue;
    const [lon, lat] = (f.geometry && f.geometry.coordinates) || [];
    index[placeKey(d.Category)] = {
      location: String(d.location || '').trim(),
      lat: Number.isFinite(lat) ? lat : null,
      lon: Number.isFinite(lon) ? lon : null,
    };
  }
  return index;
}

/**
 * A rough continent from a point, for when the place's words are not on the lists above. Boxes and a Red Sea line, not borders:
 * good for cities and towns, unreliable for a few border places (the Caucasus, Greek islands off Turkey, the Yemen coast).
 * "" when the point is nowhere sensible (the open ocean, Antarctica).
 */
export function continentFromPoint(lat, lon) {
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180 || lat < -60) return '';
  // The Pacific, Australia, and New Guinea.
  if (lat <= 25 && (lon <= -140 || lon >= 165)) return 'Oceania';
  if (lat <= -10 && lon >= 110 && lon < 165) return 'Oceania';
  if (lat <= 0 && lat >= -12 && lon >= 141 && lon < 165) return 'Oceania';
  // The Americas. Iceland is Europe; Greenland is North America.
  if (lat >= 63 && lat <= 67 && lon >= -25 && lon <= -13) return 'Europe';
  if (lat >= 59.5 && lon >= -75 && lon <= -11) return 'North America';
  if (lon < -82 && lon > -140 && lat < 7 && lat > -56) return 'South America'; // the Galapagos, Easter Island
  if (lon >= -82 && lon <= -34 && lat >= -56 && lat <= 12.7 && !(lat >= 7 && lon <= -77.3)) return 'South America';
  if (lon <= -50 && lat >= 7) return 'North America';
  // Africa.
  if (lat >= -36 && lat <= 35.95 && lon >= -26 && lon < -1) return 'Africa';
  if (lat >= -36 && lat <= 37.4 && lon >= -1 && lon <= 11.2) return 'Africa';
  if (lat >= -36 && lat <= 33.5 && lon > 11.2 && lon <= 32.5) return 'Africa';
  if (lat >= -36 && lat < 12.6 && lon > 32.5 && lon <= 52.5) return 'Africa';
  if (lat >= 12.6 && lat < 27.5 && lon > 32.5 && lon <= 33.9 + (27.5 - lat) * 0.68) return 'Africa'; // west of the Red Sea
  if (lat >= -36 && lat <= -4 && lon > 52.5 && lon <= 64) return 'Africa'; // Mauritius, Reunion, the Seychelles
  // Europe, then Asia for everything else east of it.
  if (lat >= 34.8 && lat <= 35.8 && lon >= 23 && lon <= 26.4) return 'Europe'; // Crete
  if (lat >= 35.6 && lon >= -32 && lon < 29.05 && !(lon >= 26.2 && lat <= 40.5)) return 'Europe';
  if (lat >= 44 && lon >= 29.05 && lon <= 50) return 'Europe';
  if (lat >= 52 && lon > 50 && lon <= 60) return 'Europe';
  if (lon >= 26.2 && lon <= 180) return 'Asia';
  return '';
}

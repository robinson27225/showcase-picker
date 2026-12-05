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

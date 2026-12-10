import test from 'node:test';
import assert from 'node:assert/strict';
import { buildOps } from '../js/build.js';
import { continentFromPoint, placeIndexFromGeoJson, placeKey } from '../js/regions.js';

test('continentFromPoint puts well-known places on the right continent', () => {
  const at = (lat, lon) => continentFromPoint(lat, lon);
  const cases = [
    ['Porto', 41.15, -8.61, 'Europe'], ['Selkirk, Scotland', 55.55, -2.84, 'Europe'], ['Reykjavik', 64.15, -21.9, 'Europe'],
    ['Gibraltar', 36.14, -5.35, 'Europe'], ['Valletta', 35.9, 14.5, 'Europe'], ['Heraklion, Crete', 35.34, 25.14, 'Europe'],
    ['Istanbul', 41.01, 28.98, 'Europe'], ['Moscow', 55.75, 37.62, 'Europe'], ['Azores', 37.74, -25.67, 'Europe'],
    ['Burton, Oklahoma', 35.5, -96.9, 'North America'], ['Panama City', 8.98, -79.52, 'North America'], ['Nuuk', 64.18, -51.72, 'North America'],
    ['Anchorage', 61.2, -149.9, 'North America'], ['Mexico City', 19.43, -99.13, 'North America'],
    ['Bogota', 4.71, -74.07, 'South America'], ['Lima', -12.05, -77.04, 'South America'], ['Buenos Aires', -34.6, -58.38, 'South America'],
    ['Ceuta', 35.89, -5.32, 'Africa'], ['Tunis', 36.8, 10.18, 'Africa'], ['Cairo', 30.04, 31.24, 'Africa'], ['Port Sudan', 19.6, 37.2, 'Africa'],
    ['Cape Town', -33.92, 18.42, 'Africa'], ['Nairobi', -1.29, 36.82, 'Africa'], ['Mauritius', -20.2, 57.5, 'Africa'], ['Hurghada', 27.26, 33.81, 'Africa'],
    ['Jerusalem', 31.77, 35.21, 'Asia'], ['Ankara', 39.93, 32.86, 'Asia'], ['Jeddah', 21.54, 39.17, 'Asia'], ['Tokyo', 35.68, 139.69, 'Asia'],
    ['Bali', -8.4, 115.19, 'Asia'], ['Colombo', 6.93, 79.86, 'Asia'], ['Cyprus', 35.17, 33.36, 'Asia'], ['Vladivostok', 43.1, 131.9, 'Asia'],
    ['Sydney', -33.87, 151.2, 'Oceania'], ['Chatham Islands', -44.03, -176.43, 'Oceania'], ['Honolulu', 21.31, -157.86, 'Oceania'],
    ['Port Moresby', -9.44, 147.18, 'Oceania'], ['Suva', -18.14, 178.44, 'Oceania'], ['Manu\'a', -14.21, -169.55, 'Oceania'], ['Darwin', -12.46, 130.84, 'Oceania'],
  ];
  for (const [name, lat, lon, want] of cases) assert.equal(at(lat, lon), want, name);
  assert.equal(at(-80, 0), ''); // Antarctica
  assert.equal(at(null, 10), '');
  assert.equal(at(NaN, 10), '');
});

test('placeIndexFromGeoJson keeps One Place Studies and skips everything else', () => {
  const geo = { features: [
    { properties: { Default: { Category: 'Porto, Norte One Place Study', location: 'Porto, Portugal' } }, geometry: { coordinates: [-8.61, 41.15, 1] } },
    { properties: { Default: { Category: "Manu'a, American Samoa, One Place Study", location: "Manu'a, American Samoa" } }, geometry: { coordinates: [-169.55, -14.21, 1] } },
    { properties: { Default: { Category: 'Lake View Cemetery, Browns Valley, Minnesota', location: 'Browns Valley, Minnesota' } }, geometry: { coordinates: [-96.7, 45.7, 1] } },
    { properties: { Default: { Category: 'No Point One Place Study', location: 'Somewhere' } } },
  ] };
  const index = placeIndexFromGeoJson(geo);
  assert.deepEqual(Object.keys(index).sort(), ['manua,american samoa', 'no point', 'porto,norte']);
  assert.deepEqual(index['porto,norte'], { location: 'Porto, Portugal', lat: 41.15, lon: -8.61 });
  assert.equal(index['no point'].lat, null);
  assert.equal(placeKey('Porto, Norte'), 'porto,norte');
  assert.equal(placeKey('Porto,_Norte_One_Place_Study'), 'porto,norte');
  assert.deepEqual(placeIndexFromGeoJson(null), {});
});

const trello = (...cards) => ({ lists: { nextUp: { name: '#OnePlaceWednesday', complete: true, cards }, done: { name: 'Done', complete: true, cards: [] } } });

test('buildOps takes the continent from the card, then WikiTree+, then the word lists', () => {
  const index = placeIndexFromGeoJson({ features: [
    { properties: { Default: { Category: 'Porto, Norte One Place Study', location: 'Porto, Portugal' } }, geometry: { coordinates: [-8.61, 41.15, 1] } },
    { properties: { Default: { Category: 'Abbotsford House, Selkirkshire One Place Study', location: 'Galashiels Parish, Selkirkshire' } }, geometry: { coordinates: [-2.78, 55.6, 1] } },
    { properties: { Default: { Category: 'Burton, Noble, Indian Territory One Place Study', location: 'Burton, Noble, Indian Territory' } }, geometry: { coordinates: [-97.2, 36.4, 1] } },
    { properties: { Default: { Category: 'Chatham Islands One Place Study', location: 'Chatham Islands, New Zealand' } }, geometry: { coordinates: [-176.43, -44.03, 1] } },
    { properties: { Default: { Category: 'Lost One Place Study', location: 'Nowhere' } }, geometry: {} },
    { properties: { Default: { Category: 'Morant Bay, Surrey One Place Study', location: 'Morant Bay, Saint Thomas' } }, geometry: { coordinates: [-76.41, 17.88, 1] } },
  ] });
  const asked = [];
  const lookup = (key) => { asked.push(key); return index[key] || null; };
  const { places, warnings } = buildOps(trello(
    { name: 'Perth, Ontario' }, // not in WikiTree+'s file, so the word list knows Ontario
    { name: 'Morant Bay, Surrey' }, // the word list would say England; the coordinates say Jamaica
    { name: 'Porto, Norte' }, // location text ends in Portugal
    { name: 'Abbotsford House, Selkirkshire' }, // only coordinates
    { name: 'Burton, Noble, Indian Territory' },
    { name: 'Chatham Islands' },
    { name: 'Lost' }, // nothing usable
    { name: 'Card Set', continent: 'Asia' }, // the card's own continent always wins
  ), lookup);
  const by = Object.fromEntries(places.map((p) => [p.name, p.continent]));
  assert.deepEqual(by, {
    'Perth, Ontario': 'North America', 'Morant Bay, Surrey': 'North America', 'Porto, Norte': 'Europe', 'Abbotsford House, Selkirkshire': 'Europe',
    'Burton, Noble, Indian Territory': 'North America', 'Chatham Islands': 'Oceania', Lost: '', 'Card Set': 'Asia',
  });
  assert.ok(!asked.includes('card set'), 'a card with its own continent is not looked up');
  assert.equal(warnings.length, 1);
  assert.match(warnings[0].message, /^Lost: the continent is not known/);
});

test('buildOps reports a failed WikiTree+ lookup once, and works without any lookup', () => {
  const failing = () => null;
  failing.error = 'HTTP 429';
  const out = buildOps(trello({ name: 'Porto, Norte' }, { name: 'Nowhere Town' }), failing);
  assert.equal(out.warnings.filter((w) => /could not be read \(HTTP 429\)/.test(w.message)).length, 1);
  const plain = buildOps(trello({ name: 'Porto, Norte' }));
  assert.equal(plain.places[0].continent, '');
});

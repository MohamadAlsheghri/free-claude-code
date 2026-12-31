// Offline city search: the whole list ships with the app, so no lookup leaves the device.
import { cleanPlace } from './storage.js';

const FOLDS = [
  [/[\u064B-\u0652\u0640]/g, ''], [/[أإآٱ]/g, 'ا'], [/[ىیېے]/g, 'ي'], [/[کګگ]/g, 'ك'],
  [/پ/g, 'ب'], [/چ/g, 'ج'], [/ٹ/g, 'ت'], [/ڈ/g, 'د'], [/ڑ/g, 'ر'], [/ں/g, 'ن'],
  [/[ةہھە]/g, 'ه'], [/ؤ/g, 'و'], [/ئ/g, 'ي'], [/ß/g, 'ss'], [/ı/g, 'i'], [/ø/g, 'o'], [/ł/g, 'l'],
];

/** Fold spelling differences away. Mirrors fold_arabic() in tools/build-cities.py. */
export function normalize(text) {
  let out = text.toLowerCase();
  for (const [pattern, to] of FOLDS) out = out.replace(pattern, to);
  return out.normalize('NFKD').replace(/\p{M}/gu, '').replace(/[-'’ʻ`()]/g, ' ').replace(/\s+/g, ' ').trim();
}

const withoutArticle = (text) => text.replace(/^ال(?=..)/, '');

export function indexCities({ zones, countries }) {
  const cities = [];
  for (const [country, rows] of Object.entries(countries)) {
    for (const [english, arabic, lat, lon, zone, thousands, aliases] of rows) {
      cities.push({
        english, name: arabic || english, country, lat, lon, tz: zones[zone], thousands,
        keys: [normalize(arabic), english.toLowerCase(), ...(aliases ? aliases.split('|') : [])]
          .filter(Boolean),
      });
    }
  }
  return cities.sort((a, b) => b.thousands - a.thousands);
}

function score(keys, query, bare) {
  let best = 0;
  for (const [i, key] of keys.entries()) {
    const main = i < 2 ? 1 : 0; // the city's own name beats an alias
    if (key === query || withoutArticle(key) === bare) return 6 + main;
    if (key.startsWith(query) || withoutArticle(key).startsWith(bare)) best = Math.max(best, 4 + main);
    else if (key.includes(` ${query}`)) best = Math.max(best, 2 + main);
  }
  return best;
}

export function searchCities(cities, text, { country = '', limit = 30 } = {}) {
  const query = normalize(text.slice(0, 60));
  const pool = country ? cities.filter((c) => c.country === country) : cities;
  if (!query) return country ? pool.slice(0, limit) : [];
  const bare = withoutArticle(query);
  return pool
    .map((city) => ({ city, score: score(city.keys, query, bare) }))
    .filter((hit) => hit.score > 0)
    .sort((a, b) => b.score - a.score || b.city.thousands - a.city.thousands)
    .slice(0, limit)
    .map((hit) => hit.city);
}

const RAD = Math.PI / 180;
export function distanceKm(a, b) {
  const h = Math.sin(((b.lat - a.lat) * RAD) / 2) ** 2
    + Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.sin(((b.lon - a.lon) * RAD) / 2) ** 2;
  return 12_742 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Turn a GPS fix into a place. Coordinates are rounded to about a kilometre before being kept. */
export function placeFromFix(cities, { lat, lon }, deviceZone) {
  const fix = { lat: Math.round(lat * 100) / 100, lon: Math.round(lon * 100) / 100 };
  let nearest = null;
  let km = Infinity;
  for (const city of cities) {
    const d = distanceKm(fix, city);
    if (d < km) [nearest, km] = [city, d];
  }
  if (!nearest) return null;
  const near = km <= 100;
  return cleanPlace({
    name: near ? nearest.name : '',
    latin: near ? nearest.english : '',
    country: km <= 300 ? nearest.country : '',
    ...fix,
    tz: near ? nearest.tz : deviceZone,
  });
}

export const placeFromCity = ({ english, ...city }) => cleanPlace({ ...city, latin: english });

let loading = null;
export function loadCities() {
  loading ??= fetch('data/cities.json')
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`cities ${r.status}`))))
    .then(indexCities)
    .catch((error) => {
      loading = null; // let the next attempt retry
      throw error;
    });
  return loading;
}

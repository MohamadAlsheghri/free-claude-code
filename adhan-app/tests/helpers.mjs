import { readFileSync } from 'node:fs';
import { indexCities, placeFromCity, searchCities } from '../public/js/places.js';

export const publicFile = (path) => new URL(`../public/${path}`, import.meta.url);
export const cities = indexCities(JSON.parse(readFileSync(publicFile('data/cities.json'), 'utf8')));

export function city(name, country) {
  const found = searchCities(cities, name, { country })[0];
  if (!found) throw new Error(`no such city: ${name}`);
  return placeFromCity(found);
}

export const clock = (date, tz) => new Intl.DateTimeFormat('en-GB', {
  timeZone: tz, hour: '2-digit', minute: '2-digit',
}).format(date);

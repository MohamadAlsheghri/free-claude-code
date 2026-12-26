import assert from 'node:assert/strict';
import test from 'node:test';
import { calendarFile, foldLine } from '../public/js/calendar.js';
import { distanceKm, normalize, placeFromFix, searchCities } from '../public/js/places.js';
import { cleanPlace, cleanText, defaults, load, sanitize, save } from '../public/js/storage.js';
import { cities, city } from './helpers.mjs';

const first = (text, options) => searchCities(cities, text, options)[0];

test('every bundled city is a valid place', () => {
  assert.ok(cities.length > 30_000);
  const zones = new Map();
  for (const c of cities) {
    if (!zones.has(c.tz)) zones.set(c.tz, cleanPlace(c));
    assert.ok(zones.get(c.tz), `${c.english}: ${c.tz}`);
    assert.ok(Math.abs(c.lat) <= 90 && Math.abs(c.lon) <= 180 && cleanText(c.name) === c.name, c.english);
    assert.match(c.country, /^[A-Z]{2}$/);
  }
});

test('cities are found in Arabic and Latin, however they are spelled', () => {
  for (const [text, english, country] of [
    ['دمشق', 'Damascus', 'SY'], ['Damascus', 'Damascus', 'SY'], ['حلب', 'Aleppo', 'SY'],
    ['اللاذقيه', 'Latakia', 'SY'], ['لاذقية', 'Latakia', 'SY'], ['طرطوس', 'Tartus', 'SY'],
    ['مكه', 'Makkah', 'SA'], ['mecca', 'Makkah', 'SA'], ['المدينة المنورة', 'Madinah', 'SA'],
    ['القاهره', 'Cairo', 'EG'], ['عمان', 'Amman', 'JO'], ['اسطنبول', 'Istanbul', 'TR'],
    ['برلين', 'Berlin', 'DE'], ['München', 'Munich', 'DE'], ['köln', 'Koln', 'DE'],
    ['london', 'London', 'GB'], ['غزة', 'Gaza', 'PS'], ['القدس', 'Jerusalem', 'IL'],
    ['new york', 'New York City', 'US'], ['بغداد', 'Baghdad', 'IQ'], ['MALMÖ', 'Malmo', 'SE'],
    ['کراچی', 'Karachi', 'PK'], ['راولپنڈی', 'Rawalpindi', 'PK'], ['İstanbul', 'Istanbul', 'TR'],
    ['Londra', 'London', 'GB'], ['Le Caire', 'Cairo', 'EG'], ['Damaskus', 'Damascus', 'SY'],
  ]) {
    const hit = first(text);
    assert.equal(`${hit?.english}/${hit?.country}`, `${english}/${country}`, text);
  }
  assert.equal(first('طرابلس', { country: 'LB' }).english, 'Tripoli');
  assert.equal(first('طرابلس', { country: 'LY' }).english, 'Tripoli');
  assert.deepEqual(searchCities(cities, ''), []);
  assert.deepEqual(searchCities(cities, 'zzzzqqqq'), []);
  assert.equal(searchCities(cities, '', { country: 'SY' })[0].country, 'SY');
  assert.equal(normalize('إِدْلِب'), 'ادلب');
});

test('a GPS fix becomes the nearest city, with the position blurred before it is kept', () => {
  const place = placeFromFix(cities, { lat: 33.5138073, lon: 36.2765279 }, 'UTC');
  assert.deepEqual(place, { name: 'دمشق', latin: 'Damascus', country: 'SY', lat: 33.51, lon: 36.28, tz: 'Asia/Damascus' });
  const ocean = placeFromFix(cities, { lat: -30, lon: -110 }, 'Etc/GMT+7');
  assert.equal(ocean.name, '', 'no known city: the app shows "my location"');
  assert.equal(ocean.tz, 'Etc/GMT+7');
  assert.ok(Math.abs(distanceKm(city('دمشق', 'SY'), city('بيروت', 'LB')) - 86) < 8);
});

test('tampered settings can never get through', () => {
  const hostile = {
    place: { name: '<img src=x onerror=alert(1)>\u202E\u0000', country: '<b>', lat: 33, lon: 36, tz: 'Asia/Damascus', extra: 1 },
    method: '__proto__', madhab: 'constructor', adjust: { fajr: 9999, isha: '5', dhuhr: 3, evil: 1 },
    jumuah: { mode: 'x', time: '99:99' }, alerts: { fajr: 'javascript:alert(1)', asr: 'off' },
    voice: { main: '../../etc/passwd', fajr: 'ok-voice' }, volume: Infinity, digits: 'x', keepAwake: 'yes',
    __proto__: { polluted: true },
  };
  const s = sanitize(hostile);
  assert.deepEqual(Object.keys(s).sort(), Object.keys(defaults()).sort());
  assert.deepEqual(s.place, { name: '<img src=x onerror=alert(1)>', latin: '<img src=x onerror=alert(1)>', country: '', lat: 33, lon: 36, tz: 'Asia/Damascus' });
  assert.equal(s.method, 'auto');
  assert.equal(s.madhab, 'auto');
  assert.deepEqual(s.adjust, { ...defaults().adjust, dhuhr: 3 });
  assert.deepEqual(s.jumuah, defaults().jumuah);
  assert.equal(s.alerts.fajr, 'adhan');
  assert.equal(s.alerts.asr, 'off');
  assert.deepEqual(s.voice, { main: '', fajr: 'ok-voice' });
  assert.equal(s.volume, defaults().volume);
  assert.equal(s.keepAwake, false);
  assert.equal({}.polluted, undefined);

  for (const junk of [null, undefined, 1, 'x', [], [1], { place: [] }, { place: { lat: NaN } }, { adjust: null }]) {
    assert.deepEqual(sanitize(junk), defaults());
  }
  for (const tz of ['Not/AZone', '../x', '', 5, 'x'.repeat(500)]) {
    assert.equal(cleanPlace({ name: 'x', lat: 1, lon: 1, tz }), null, String(tz));
  }
  assert.equal(cleanPlace({ name: 'x', lat: 90, lon: 0, tz: 'UTC' }), null, 'no sunrise at the pole');
});

test('storage that is broken, full or blocked does not stop the app', () => {
  const store = (value) => ({ getItem: () => value, setItem: () => { throw new Error('full'); } });
  assert.deepEqual(load(store('{not json')), defaults());
  assert.deepEqual(load(store(null)), defaults());
  assert.deepEqual(load(undefined), defaults());
  assert.equal(save(defaults(), store('')), false);
  let kept;
  const settings = { ...defaults(), method: 'egypt', place: city('حمص', 'SY') };
  assert.equal(save(settings, { setItem: (_, v) => { kept = v; } }), true);
  assert.deepEqual(load(store(kept)), settings);
});

test('the calendar file is valid, complete and cannot be injected into', () => {
  const names = { fajr: 'الفجر', dhuhr: 'الظهر', asr: 'العصر', maghrib: 'المغرب', isha: 'العشاء', jumuah: 'الجمعة' };
  const place = city('دمشق', 'SY');
  const words = { title: (id) => `أذان ${names[id]}`, location: 'x;y,z\\w\r\nBEGIN:VEVENT' };
  const settings = { ...defaults(), alerts: { ...defaults().alerts, asr: 'off' } };
  const text = calendarFile(place, settings, words, new Date('2026-12-25T00:00:00Z'), 30);
  const lines = text.split('\r\n');
  assert.ok(lines.every((l) => new TextEncoder().encode(l).length <= 75 && !/[\r\n]/.test(l)));
  const unfolded = text.replace(/\r\n /g, '').split('\r\n');
  const count = (line) => unfolded.filter((l) => l === line).length;
  assert.equal(count('BEGIN:VEVENT'), 30 * 4);
  assert.equal(count('END:VEVENT'), 30 * 4);
  assert.equal(count('BEGIN:VALARM'), 30 * 4);
  assert.equal(count('SUMMARY:أذان الجمعة'), 5);
  assert.equal(count('SUMMARY:أذان العصر'), 0);
  assert.equal(count('LOCATION:x\\;y\\,z\\\\w\\nBEGIN:VEVENT'), 30 * 4);
  assert.equal(new Set(unfolded.filter((l) => l.startsWith('UID:'))).size, 30 * 4);
  assert.equal(foldLine('أ'.repeat(100)).replace(/\r\n /g, ''), 'أ'.repeat(100));
});

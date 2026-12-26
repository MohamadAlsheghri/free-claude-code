import assert from 'node:assert/strict';
import test from 'node:test';
import { METHODS } from '../public/js/methods.js';
import { defaults } from '../public/js/storage.js';
import {
  addDays, dayIn, dayTimes, dueEvents, fridayFrom, instantAt, isFriday, isRamadan, nextEvent,
  timeline, weekday,
} from '../public/js/times.js';
import { cities, city, clock } from './helpers.mjs';
import { altitudeOf, shadow, sunAltitude } from './sun.mjs';

const YEAR = Array.from({ length: 73 }, (_, i) => addDays({ year: 2026, month: 1, day: 1 }, i * 5));
const with_ = (patch) => ({ ...defaults(), ...patch });
const near = (actual, expected, tolerance, label) => assert.ok(
  Math.abs(actual - expected) <= tolerance, `${label}: ${actual} is not within ${tolerance} of ${expected}`,
);

test('matches a published timetable: Raleigh, 12 July 2015, ISNA, Hanafi', () => {
  const place = { name: 'Raleigh', country: 'US', lat: 35.775, lon: -78.6336, tz: 'America/New_York' };
  const day = dayTimes(place, with_({ method: 'isna', madhab: 'hanafi' }), { year: 2015, month: 7, day: 12 });
  const shown = ['fajr', 'sunrise', 'dhuhr', 'asr', 'maghrib', 'isha'].map((id) => clock(day[id], place.tz));
  assert.deepEqual(shown, ['04:42', '06:08', '13:21', '18:22', '20:32', '21:57']);
});

test('in Middlesbrough the times are those its central mosque shows, until the person chooses otherwise', () => {
  const place = city('Middlesbrough', 'GB');
  const ids = ['fajr', 'sunrise', 'dhuhr', 'asr', 'maghrib', 'isha'];
  const shown = (where, patch = {}) => {
    const day = dayTimes(where, with_(patch), { year: 2026, month: 12, day: 26 });
    return ids.map((id) => clock(day[id], where.tz));
  };
  const mosque = ['06:47', '08:31', '12:15', '13:41', '15:50', '17:30'];
  const method = ['06:44', '08:27', '12:10', '13:30', '15:47', '17:23'];
  assert.deepEqual(shown(place), mosque);
  assert.deepEqual(shown({ ...place, lat: 54.56, lon: -1.21 }), mosque, 'by the position of the device too');
  assert.deepEqual(shown(place, { adjust: { ...defaults().adjust, asr: -2 } })[3], '13:39', 'own minutes come on top');
  assert.deepEqual(shown(place, { method: 'moonsighting' }), method, 'a chosen method is left as it is');
  assert.equal(shown(place, { madhab: 'hanafi' })[0], '06:44');
  assert.deepEqual(shown(city('London', 'GB')), ['06:24', '08:06', '12:06', '13:41', '16:00', '17:34'], 'other towns keep theirs');
});

// How far the sun can move in one minute, in degrees: the error allowed is one minute.
const MINUTE = 0.25;

test('the sun stands where each prayer requires, all year, by independent astronomy', () => {
  // The Muslim World League rule: Fajr 18 degrees, Isha 17, one minute after noon for Dhuhr.
  const settings = with_({ method: 'mwl', madhab: 'shafi' });
  for (const [name, country] of [['مكة', 'SA'], ['دمشق', 'SY'], ['القاهرة', 'EG'], ['Jakarta', 'ID'], ['Istanbul', 'TR'], ['Sydney', 'AU'], ['Toronto', 'CA']]) {
    const place = city(name, country);
    for (const ymd of YEAR) {
      const day = dayTimes(place, settings, ymd);
      const at = (id) => sunAltitude(day[id], place);
      const label = (id) => `${name} ${ymd.month}/${ymd.day} ${id}`;
      near(at('fajr'), -18, MINUTE, label('fajr'));
      near(at('sunrise'), -0.833, MINUTE, label('sunrise'));
      near(at('sunset'), -0.833, MINUTE, label('sunset'));
      near(at('isha'), -17, MINUTE, label('isha'));
      const noon = new Date(day.dhuhr - 60_000);
      const top = sunAltitude(noon, place);
      for (const shift of [-5, 5]) {
        assert.ok(sunAltitude(new Date(noon.getTime() + shift * 60_000), place) < top + 0.02, label('dhuhr'));
      }
      near(at('asr'), altitudeOf(shadow(top) + 1), MINUTE, label('asr'));
    }
  }
});

test('Hanafi Asr waits for a shadow twice the height', () => {
  const place = city('Karachi', 'PK');
  const ymd = { year: 2026, month: 4, day: 10 };
  const day = dayTimes(place, defaults(), ymd); // Pakistan defaults to Hanafi
  const top = sunAltitude(new Date(day.dhuhr - 60_000), place);
  near(sunAltitude(day.asr, place), altitudeOf(shadow(top) + 2), MINUTE, 'asr');
});

test('times come in order and on the right calendar day, everywhere, by every method', () => {
  const order = ['fajr', 'sunrise', 'dhuhr', 'asr', 'sunset', 'isha'];
  const sample = cities.filter((_, i) => i % 450 === 0);
  const edges = [['Apia', 'WS'], ['Auckland', 'NZ'], ['Reykjavik', 'IS'], ['Honolulu', 'US'], ['Ushuaia', 'AR'], ['Tromso', 'NO'], ['Murmansk', 'RU']];
  const places = [...sample, ...edges.map(([n, c]) => city(n, c))];
  assert.ok(places.length > 75);
  for (const place of places) {
    for (const ymd of [{ year: 2026, month: 3, day: 20 }, { year: 2026, month: 6, day: 21 }, { year: 2026, month: 12, day: 21 }]) {
      for (const method of ['auto', ...(place === places[0] ? Object.keys(METHODS) : [])]) {
        const day = dayTimes(place, with_({ method }), ymd);
        const label = `${place.name} ${place.country} ${ymd.month} ${method}`;
        for (const id of order) assert.ok(Number.isFinite(day[id].getTime()), `${label}: no ${id}`);
        for (let i = 1; i < order.length; i += 1) {
          assert.ok(day[order[i - 1]] <= day[order[i]], `${label}: ${order[i - 1]} after ${order[i]}`);
        }
        assert.ok(day.maghrib <= day.isha, `${label}: maghrib after isha`);
        assert.deepEqual(dayIn(day.dhuhr, place.tz), ymd, `${label}: dhuhr on another day`);
      }
    }
  }
});

test('clock changes do not move the prayer', () => {
  const berlin = city('Berlin', 'DE');
  const before = dayTimes(berlin, defaults(), { year: 2026, month: 3, day: 28 });
  const after = dayTimes(berlin, defaults(), { year: 2026, month: 3, day: 29 });
  near((after.dhuhr - before.dhuhr) / 3_600_000, 24, 0.05, 'hours between noons');
  assert.equal(clock(before.dhuhr, berlin.tz).slice(0, 2), '12');
  assert.equal(clock(after.dhuhr, berlin.tz).slice(0, 2), '13');
});

test('Umm al-Qura puts Isha 90 minutes after sunset, and 120 in Ramadan', () => {
  const makkah = city('مكة', 'SA');
  const gap = (ymd) => Math.round((dayTimes(makkah, defaults(), ymd).isha - dayTimes(makkah, defaults(), ymd).maghrib) / 60_000);
  assert.equal(isRamadan({ year: 2026, month: 3, day: 1 }), true);
  assert.equal(isRamadan({ year: 2026, month: 5, day: 1 }), false);
  near(gap({ year: 2026, month: 3, day: 1 }), 120, 1, 'Ramadan');
  near(gap({ year: 2026, month: 5, day: 1 }), 90, 1, 'other months');
});

test('Friday: Jumu\'ah replaces Dhuhr, at noon or at the time the mosque sets', () => {
  const place = city('دمشق', 'SY');
  const friday = { year: 2026, month: 12, day: 25 };
  assert.equal(weekday(friday), 5);
  assert.ok(isFriday(friday));
  assert.deepEqual(fridayFrom(friday), friday);
  assert.deepEqual(fridayFrom({ year: 2026, month: 12, day: 26 }), { year: 2027, month: 1, day: 1 });

  const noon = new Date('2026-12-25T06:00:00Z');
  const ids = timeline(place, defaults(), noon).filter((e) => clock(e.at, place.tz) && dayIn(e.at, place.tz).day === 25).map((e) => e.id);
  assert.deepEqual(ids, ['fajr', 'jumuah', 'asr', 'maghrib', 'isha']);

  const fixed = dayTimes(place, with_({ jumuah: { mode: 'fixed', time: '12:45' } }), friday);
  assert.equal(clock(fixed.jumuah, place.tz), '12:45');
});

test('a fixed clock time is right in every zone and across clock changes', () => {
  for (const tz of ['Asia/Damascus', 'America/New_York', 'Asia/Kathmandu', 'Australia/Lord_Howe', 'Pacific/Apia', 'Europe/Berlin']) {
    for (const ymd of YEAR) {
      const at = instantAt(ymd, '13:15', tz);
      assert.equal(clock(at, tz), '13:15', tz);
      assert.deepEqual(dayIn(at, tz), ymd, tz);
    }
  }
});

test('manual minutes shift a prayer by exactly that much', () => {
  const place = city('عمّان', 'JO');
  const ymd = { year: 2026, month: 2, day: 2 };
  const plain = dayTimes(place, defaults(), ymd);
  const shifted = dayTimes(place, with_({ adjust: { ...defaults().adjust, isha: 7, fajr: -4 } }), ymd);
  assert.equal(shifted.isha - plain.isha, 7 * 60_000);
  assert.equal(shifted.fajr - plain.fajr, -4 * 60_000);
  assert.equal(shifted.asr - plain.asr, 0);
});

test('the next adhan after Isha is tomorrow\'s Fajr', () => {
  const place = city('الرياض', 'SA');
  const now = new Date('2026-12-26T20:30:00Z'); // 23:30 in Riyadh
  const next = nextEvent(timeline(place, defaults(), now), now);
  assert.equal(next.id, 'fajr');
  assert.equal(dayIn(next.at, place.tz).day, 27);
});

test('an adhan fires once, on time, and never late after the device slept', () => {
  const at = new Date('2026-01-01T12:00:00Z');
  const events = [{ id: 'dhuhr', at }];
  const t = (seconds) => new Date(at.getTime() + seconds * 1000);
  assert.equal(dueEvents(events, t(-2), t(-1)).length, 0);
  assert.equal(dueEvents(events, t(-1), t(0)).length, 1);
  assert.equal(dueEvents(events, t(0), t(1)).length, 0);
  assert.equal(dueEvents(events, t(-30), t(40)).length, 1, 'a throttled timer still catches it');
  assert.equal(dueEvents(events, t(-600), t(600)).length, 0, 'ten minutes late is too late');
});

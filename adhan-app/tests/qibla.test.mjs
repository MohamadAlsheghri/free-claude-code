import assert from 'node:assert/strict';
import test from 'node:test';
import { distanceKm } from '../public/js/places.js';
import { qiblaOf, sunPosition, turn } from '../public/js/qibla.js';
import { defaults } from '../public/js/storage.js';
import { dayTimes } from '../public/js/times.js';
import { city } from './helpers.mjs';
import { sunAltitude } from './sun.mjs';

const RAD = Math.PI / 180;
const PLACES = [['دمشق', 'SY'], ['London', 'GB'], ['New York', 'US'], ['Jakarta', 'ID'], ['Sydney', 'AU'], ['Cape Town', 'ZA'], ['Tokyo', 'JP'], ['المدينة المنورة', 'SA']];
const apart = (a, b) => Math.abs(turn(a, b));
/** A short step from a place in a direction. */
const step = ({ lat, lon }, degrees, size) => ({
  lat: lat + size * Math.cos(degrees * RAD),
  lon: lon + (size * Math.sin(degrees * RAD)) / Math.cos(lat * RAD),
});

test('a step along the qibla brings the Kaaba closer than a step any other way', () => {
  const kaaba = { lat: 21.4225, lon: 39.8262 };
  for (const [name, country] of PLACES) {
    const place = city(name, country);
    const qibla = qiblaOf(place);
    const left = (degrees) => distanceKm(step(place, degrees, 0.05), kaaba);
    let best = 0;
    for (let degrees = 0; degrees < 360; degrees += 1) if (left(degrees) < left(best)) best = degrees;
    assert.ok(apart(best, qibla) <= 1, `${name}: ${qibla} is not ${best}`);
  }
  assert.equal(Math.round(qiblaOf(city('دمشق', 'SY'))), 165);
  assert.equal(Math.round(qiblaOf(city('London', 'GB'))), 119);
  assert.equal(qiblaOf(city('مكة', 'SA')), null, 'inside Makkah a city centre says nothing');
});

test('the sun is drawn where it is', () => {
  const moment = Date.UTC(2026, 0, 1);
  for (const [name, country] of PLACES) {
    const place = city(name, country);
    for (let i = 0; i < 60; i += 1) {
      const date = new Date(moment + i * 6.1 * 86_400_000 + i * 2.3 * 3_600_000);
      const { azimuth, altitude } = sunPosition(date, place);
      assert.ok(Math.abs(altitude - sunAltitude(date, place)) < 0.02, `${name} ${date.toISOString()}`);
      if (altitude > 80 || altitude < -80) continue;
      // Walking towards the sun raises it fastest; that direction is its azimuth.
      const north = sunAltitude(date, step(place, 0, 0.01)) - sunAltitude(date, step(place, 180, 0.01));
      const east = sunAltitude(date, step(place, 90, 0.01)) - sunAltitude(date, step(place, 270, 0.01));
      assert.ok(apart(azimuth, Math.atan2(east, north) / RAD) < 0.5, `${name} ${date.toISOString()}`);
    }
  }
  const damascus = city('دمشق', 'SY');
  const day = dayTimes(damascus, defaults(), { year: 2026, month: 12, day: 26 });
  assert.ok(apart(sunPosition(day.dhuhr, damascus).azimuth, 180) < 1.5);
  assert.ok(sunPosition(day.sunrise, damascus).azimuth < 180 && sunPosition(day.sunset, damascus).azimuth > 180);
});

test('a turn is the short way round', () => {
  assert.equal(turn(350, 10), 20);
  assert.equal(turn(10, 350), -20);
  assert.equal(turn(205, 165), -40);
});

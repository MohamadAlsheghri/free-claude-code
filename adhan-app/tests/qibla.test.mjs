import assert from 'node:assert/strict';
import test from 'node:test';
import { distanceKm } from '../public/js/places.js';
import { qiblaOf } from '../public/js/qibla.js';
import { city } from './helpers.mjs';

const RAD = Math.PI / 180;
const PLACES = [['دمشق', 'SY'], ['London', 'GB'], ['New York', 'US'], ['Jakarta', 'ID'], ['Sydney', 'AU'], ['Cape Town', 'ZA'], ['Tokyo', 'JP'], ['المدينة المنورة', 'SA']];
const apart = (a, b) => Math.abs(((a - b + 540) % 360) - 180);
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

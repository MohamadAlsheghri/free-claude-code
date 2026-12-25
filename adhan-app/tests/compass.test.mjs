import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { headingFrom } from '../public/js/compass.js';
import { declination } from '../public/js/magnetic.js';
import { publicFile } from './helpers.mjs';

test('magnetic north is as far from true north as the reference program says', () => {
  const model = JSON.parse(readFileSync(publicFile('data/magnetic.json'), 'utf8'));
  // pygeomag 1.1.0 with WMM2025, at sea level, 2027.0. The app takes the earth for a sphere, which
  // costs at most 0.6 degrees in any of its cities: far less than a phone's own compass.
  const reference = [
    ['London', 51.51, -0.13, 1.25],
    ['Damascus', 33.51, 36.29, 5.19],
    ['New York', 40.71, -74.01, -12.45],
    ['Jakarta', -6.21, 106.85, 0.66],
    ['Sydney', -33.87, 151.21, 12.83],
    ['Cape Town', -33.93, 18.42, -26.86],
    ['Tokyo', 35.69, 139.69, -7.95],
    ['Moscow', 55.75, 37.62, 12.16],
  ];
  for (const [name, lat, lon, expected] of reference) {
    const got = declination(model, new Date('2027-01-01T00:00:00Z'), { lat, lon });
    assert.ok(Math.abs(got - expected) < 0.6, `${name}: ${got} is not ${expected}`);
  }
  assert.ok(Number.isFinite(declination(model, new Date(), { lat: 90, lon: 0 })), 'the pole gives a number too');
});

test('a reading becomes degrees clockwise from north to the top of the screen', () => {
  const heading = (event, angle) => headingFrom(event, angle)?.heading;
  // Android: alpha grows the other way round.
  assert.equal(heading({ absolute: true, alpha: 300 }), 60);
  assert.equal(heading({ absolute: true, alpha: 0 }), 0);
  assert.equal(heading({ absolute: true, alpha: 10 }, 90), 80, 'held sideways');
  assert.equal(headingFrom({ absolute: false, alpha: 300 }), null, 'counted from anywhere: no compass');
  assert.equal(headingFrom({ absolute: true, alpha: null }), null, 'a computer without the sensor');
  // iPhone and iPad.
  assert.equal(heading({ webkitCompassHeading: 60, webkitCompassAccuracy: 10, alpha: 5 }), 60);
  assert.equal(heading({ webkitCompassHeading: 350, webkitCompassAccuracy: 10 }, 90), 80);
  assert.equal(headingFrom({ webkitCompassHeading: 60, webkitCompassAccuracy: 10 }).weak, false);
  assert.equal(headingFrom({ webkitCompassHeading: 60, webkitCompassAccuracy: 40 }).weak, true);
  for (const bad of [{ webkitCompassHeading: 60, webkitCompassAccuracy: -1 }, { webkitCompassHeading: -1, webkitCompassAccuracy: 5 }]) {
    assert.deepEqual(headingFrom(bad), { heading: null, weak: true, lean: [0, 0] }, 'not calibrated');
  }
});

// The direction of the Kaaba, and of the sun, which shows where that is without a compass.
import { Coordinates, Qibla } from '../vendor/adhan/adhan.js';
import { s } from './dom.js';

const RAD = Math.PI / 180;
const KAABA = { lat: 21.4225, lon: 39.8262 };
const circle = (degrees) => ((degrees % 360) + 360) % 360;

/** Degrees clockwise from true north, or null within some 10 km of the Kaaba, where a city's
 *  position is too rough to tell. */
export function qiblaOf({ lat, lon }) {
  if (Math.hypot(lat - KAABA.lat, (lon - KAABA.lon) * Math.cos(lat * RAD)) < 0.1) return null;
  return circle(Qibla(new Coordinates(lat, lon)));
}

/** Where the sun stands, in degrees (Astronomical Almanac, low-precision formulas). */
export function sunPosition(date, { lat, lon }) {
  const n = date.getTime() / 86_400_000 - 10_957.5; // days since noon on 1 January 2000
  const anomaly = (357.528 + 0.9856003 * n) * RAD;
  const longitude = (280.46 + 0.9856474 * n + 1.915 * Math.sin(anomaly) + 0.02 * Math.sin(2 * anomaly)) * RAD;
  const tilt = 23.439 * RAD;
  const x = Math.cos(longitude);
  const y = Math.cos(tilt) * Math.sin(longitude);
  const z = Math.sin(tilt) * Math.sin(longitude);
  const turned = (280.46062 + 360.98564737 * n + lon) * RAD;
  // The sun as seen from the place: how far south, west and up.
  const meridian = x * Math.cos(turned) + y * Math.sin(turned);
  const west = x * Math.sin(turned) - y * Math.cos(turned);
  const south = meridian * Math.sin(lat * RAD) - z * Math.cos(lat * RAD);
  const up = meridian * Math.cos(lat * RAD) + z * Math.sin(lat * RAD);
  return { azimuth: circle(Math.atan2(west, south) / RAD + 180), altitude: Math.asin(up) / RAD };
}

/** The shorter turn from one direction to another: positive to the right, negative to the left. */
export const turn = (from, to) => circle(to - from + 180) - 180;

const EDGE = 100;
const at = (degrees, r) => [r * Math.sin(degrees * RAD), -r * Math.cos(degrees * RAD)].map((n) => n.toFixed(2));

export function createCompass(svg) {
  const ticks = Array.from({ length: 24 }, (_, i) => {
    const [x1, y1] = at(i * 15, i % 6 ? EDGE - 7 : EDGE - 14);
    const [x2, y2] = at(i * 15, EDGE);
    return s('line', { x1, y1, x2, y2 });
  });
  const names = [0, 90, 180, 270].map((degrees) => {
    const [x, y] = at(degrees, EDGE + 14);
    return s('text', { x, y, 'text-anchor': ['middle', 'start', 'middle', 'end'][degrees / 90], 'dominant-baseline': 'central' });
  });
  const rays = Array.from({ length: 8 }, (_, i) => {
    const [x1, y1] = at(i * 45, 12);
    const [x2, y2] = at(i * 45, 17);
    return s('line', { x1, y1, x2, y2 });
  });
  const sun = s('g', { class: 'compass-sun' }, s('circle', { r: 8.5 }), ...rays);
  const needle = s(
    'g',
    { class: 'needle' },
    s('path', { d: `M-7 0L0 -${EDGE - 34}L7 0Z` }),
    s('rect', { class: 'kaaba', x: -13, y: -EDGE + 10, width: 26, height: 26, rx: 2 }),
    s('rect', { class: 'kaaba-band', x: -13, y: -EDGE + 17, width: 26, height: 4 }),
  );
  svg.replaceChildren(
    s('circle', { class: 'compass-ring', r: EDGE }),
    s('g', { class: 'ticks' }, ...ticks),
    ...names,
    sun,
    needle,
    s('circle', { class: 'hub', r: 9 }),
  );
  return {
    /** `sunAt` is null while the sun is down; `sides` are north, east, south and west in words. */
    draw(qibla, sunAt, sides) {
      needle.setAttribute('transform', `rotate(${qibla.toFixed(1)})`);
      sun.setAttribute('display', sunAt === null ? 'none' : 'inline');
      if (sunAt !== null) sun.setAttribute('transform', `translate(${at(sunAt, EDGE - 48).join()})`);
      names.forEach((name, i) => { name.textContent = sides[i]; });
    },
  };
}

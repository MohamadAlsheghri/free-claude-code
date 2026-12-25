// The direction of the Kaaba, and of the sun, which shows where that is without a compass.
import { Coordinates, Qibla } from '../vendor/adhan/adhan.js';
import { shadow, stops } from './dial.js';
import { s, setText } from './dom.js';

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

const EDGE = 92; // where the glass ends and the brass begins
const RIM = 108;
const at = (degrees, r) => [r * Math.sin(degrees * RAD), -r * Math.cos(degrees * RAD)].map((n) => n.toFixed(2));

/** The Kaaba as a solid block: roof, two walls, and the gold band around it. */
const kaaba = () => s(
  'g',
  { class: 'kaaba' },
  s('path', { class: 'kaaba-roof', d: 'M0-17L15-9.5L0-2L-15-9.5Z' }),
  s('path', { class: 'kaaba-left', d: 'M-15-9.5L0-2V16L-15 8.5Z' }),
  s('path', { class: 'kaaba-right', d: 'M15-9.5L0-2V16L15 8.5Z' }),
  s('path', { class: 'kaaba-band', d: 'M-15-5.5L0 2L15-5.5V-1.5L0 6L-15-1.5Z' }),
  s('path', { class: 'kaaba-door', d: 'M4 7.4L9 4.9V11.5L4 14Z' }),
);

export function createCompass(svg) {
  const ticks = Array.from({ length: 72 }, (_, i) => {
    const long = i % 18 === 0 ? 13 : i % 3 ? 4 : 8;
    const [x1, y1] = at(i * 5, EDGE - 4 - long);
    const [x2, y2] = at(i * 5, EDGE - 4);
    return s('line', { x1, y1, x2, y2, class: i % 18 ? null : 'main' });
  });
  const names = Array.from({ length: 4 }, () => s('text', { 'text-anchor': 'middle', 'dominant-baseline': 'central' }));
  const rays = Array.from({ length: 8 }, (_, i) => {
    const [x1, y1] = at(i * 45, 11);
    const [x2, y2] = at(i * 45, 15);
    return s('line', { x1, y1, x2, y2 });
  });
  const sun = s('g', { class: 'compass-sun' }, s('circle', { r: 8, fill: 'url(#compass-gold)' }), ...rays);
  const tip = EDGE - 42;
  const needle = s(
    'g',
    { class: 'needle' },
    s('path', { class: 'lit', d: `M0 -${tip}V22L-8 0Z` }),
    s('path', { class: 'shaded', d: `M0 -${tip}V22L8 0Z` }),
  );
  const card = s('g', {}, s('g', { class: 'ticks' }, ...ticks), needle);
  const goal = kaaba();
  svg.replaceChildren(
    s(
      'defs',
      {},
      s('linearGradient', { id: 'brass', x1: 0.15, y1: 0, x2: 0.85, y2: 1 }, ...stops([0, '#fff3c4'], [0.25, '#e2ad45'], [0.5, '#8d5a17'], [0.75, '#e9bd5c'], [1, '#6d420e'])),
      s('linearGradient', { id: 'brass-in', x1: 0.85, y1: 1, x2: 0.15, y2: 0 }, ...stops([0, '#fff0b8'], [0.5, '#a8701f'], [1, '#4f2f08'])),
      s('radialGradient', { id: 'compass-face', cx: 0.5, cy: 0.42, r: 0.6 }, ...stops([0, '#1c5f86'], [0.65, '#0c2f5c'], [1, '#05122f'])),
      s('radialGradient', { id: 'compass-gold', cx: 0.35, cy: 0.3, r: 0.8 }, ...stops([0, '#fffbe6'], [0.5, '#ffd45e'], [1, '#e88516'])),
      s('radialGradient', { id: 'glass-edge' }, ...stops([0.72, '#fff', 0], [0.93, '#cfeaff', 0.12], [1, '#fff', 0.5])),
      s('linearGradient', { id: 'glass-top', x1: 0, y1: 0, x2: 0, y2: 1 }, ...stops([0, '#fff', 0.7], [0.55, '#fff', 0.16], [1, '#fff', 0.02])),
      s('linearGradient', { id: 'glass-low', x1: 0, y1: 1, x2: 0, y2: 0 }, ...stops([0, '#bfe6ff', 0.4], [1, '#bfe6ff', 0])),
    ),
    ...shadow(RIM),
    s('circle', { class: 'halo', r: RIM + 1 }),
    s('circle', { r: RIM, fill: 'url(#brass)' }),
    s('circle', { r: EDGE + 5, fill: 'url(#brass-in)' }),
    s('circle', { r: EDGE, fill: 'url(#compass-face)' }),
    card,
    sun,
    goal,
    s('circle', { class: 'hub', r: 8, fill: 'url(#brass)' }),
    // The glass over it all: a bright rim, the sky above in its dome, and a glow from below.
    s(
      'g',
      { class: 'glass' },
      s('circle', { r: EDGE, fill: 'url(#glass-edge)' }),
      s('path', { class: 'shine', d: 'M-78-26A82 82 0 0 1 78-26C48-6 22-22 0-22S-48-6-78-26Z', fill: 'url(#glass-top)' }),
      s('path', { class: 'shine-low', d: 'M-52 62A81 81 0 0 0 52 62C30 74-30 74-52 62Z', fill: 'url(#glass-low)' }),
      s('ellipse', { class: 'shine', cx: -47, cy: -57, rx: 11, ry: 5, transform: 'rotate(-38 -47 -57)', fill: '#fff', 'fill-opacity': 0.75 }),
    ),
    ...names,
    s('path', { class: 'mark', d: `M-8 -${RIM + 3}H8L0 -${EDGE - 5}Z` }),
  );
  return {
    /** `sunAt` is null while the sun is down; `sides` are north, east, south and west in words.
     *  `heading` is where the device points, for the card to turn against, or null: north is up. */
    draw({ qibla, sunAt, sides, heading, facing }) {
      const north = -(heading ?? 0);
      card.setAttribute('transform', `rotate(${north.toFixed(1)})`);
      needle.setAttribute('transform', `rotate(${qibla.toFixed(1)})`);
      goal.setAttribute('transform', `translate(${at(north + qibla, EDGE - 28).join()}) scale(1.2)`); // it stays upright
      sun.setAttribute('display', sunAt === null ? 'none' : 'inline');
      if (sunAt !== null) sun.setAttribute('transform', `translate(${at(north + sunAt, EDGE - 40).join()})`);
      svg.classList.toggle('live', heading !== null);
      svg.classList.toggle('facing', facing);
      names.forEach((name, i) => {
        setText(name, sides[i]);
        const degrees = north + i * 90;
        const aside = Math.abs(Math.sin(degrees * RAD)) * (name.getComputedTextLength() / 2);
        const [x, y] = at(degrees, RIM + 15 + aside);
        name.setAttribute('x', x);
        name.setAttribute('y', y);
      });
    },
  };
}

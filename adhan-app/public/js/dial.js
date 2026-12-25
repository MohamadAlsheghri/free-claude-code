// A 24-hour dial with the sun where it really is: noon at the top, midnight at the bottom,
// sunrise on the left. The horizon is the line through sunrise and sunset.
import { s } from './dom.js';
import { DAY_MS } from './times.js';

const OUTER = 142;
const INNER = 110;
const MIDDLE = (OUTER + INNER) / 2;
const LABEL = 157;

const point = (angle, r) => [r * Math.sin(angle), -r * Math.cos(angle)];
const fix = (n) => n.toFixed(2);

function sector(from, to) {
  const span = (to - from + 2 * Math.PI) % (2 * Math.PI);
  const large = span > Math.PI ? 1 : 0;
  const [a, b, c, d] = [point(from, OUTER), point(to, OUTER), point(to, INNER), point(from, INNER)]
    .map(([x, y]) => `${fix(x)} ${fix(y)}`);
  return `M${a}A${OUTER} ${OUTER} 0 ${large} 1 ${b}L${c}A${INNER} ${INNER} 0 ${large} 0 ${d}Z`;
}

/** An eight-pointed star: two squares, one turned. */
function star(r) {
  const points = Array.from({ length: 16 }, (_, i) => (
    point((i * Math.PI) / 8, i % 2 ? r * 0.765 : r).map(fix).join(',')));
  return s('polygon', { points: points.join(' '), class: 'sun-body', fill: 'url(#sun-gold)' });
}

const WINDOWS = [
  ['fajr', 'sunrise', 'dawn'], ['sunrise', 'dhuhr', 'morning'], ['dhuhr', 'asr', 'noon'],
  ['asr', 'sunset', 'afternoon'], ['sunset', 'isha', 'dusk'], ['isha', 'fajr', 'night'],
];

/** The part of the day at a moment: the page takes its colours from it. */
export const skyAt = (day, now) => (
  WINDOWS.find(([from, to]) => day[from] <= now && now < day[to])?.[2] ?? 'night');

/** Colour stops: how far, which colour, how solid. */
export const stops = (...list) => list.map(([offset, color, opacity = 1]) => (
  s('stop', { offset, 'stop-color': color, 'stop-opacity': opacity })));

/** A soft shadow under a round thing of this size. Drawn, because Safari may cut off what stands
 *  outside a drawing that has a shadow filter. */
export const shadow = (r) => [
  s('radialGradient', { id: `shadow-${r}` }, ...stops([0.7, '#000', 0.6], [1, '#000', 0])),
  s('circle', { cy: r * 0.13, r: r * 1.14, fill: `url(#shadow-${r})` }),
];

/** The same stars every night: a fixed scatter, with none on the dial itself. */
function stars() {
  const spots = [];
  for (let i = 1; spots.length < 70; i += 1) {
    const x = ((i * 0.754877) % 1) * 1500 - 750;
    const y = ((i * 0.569840) % 1) * 560 - 560;
    if (Math.hypot(x, y) > 185) spots.push(s('circle', { cx: fix(x), cy: fix(y), r: 0.7 + (i % 4) * 0.25 }));
  }
  return s('g', { class: 'stars' }, ...spots);
}

/** `ground` lies flat behind `svg`, which leans on its own. */
export function createDial(svg, ground) {
  const earth = s('rect', { class: 'below', x: -4000, width: 8000, height: 4000 });
  const line = s('line', { class: 'horizon', x1: -245, x2: 245 });
  ground.replaceChildren(stars(), earth, line);

  const tiles = s('g', {});
  const labels = s('g', { class: 'labels' });
  const sun = s('g', {}, s('circle', { r: 34, fill: 'url(#sun-glow)' }), star(22), s('circle', { class: 'sun-core', r: 7, fill: 'url(#sun-core)' }));
  svg.replaceChildren(
    s(
      'defs',
      {},
      s('radialGradient', { id: 'dial-face', cx: 0.5, cy: 0.62, r: 0.62 }, ...stops([0, '#fff', 0.13], [0.7, '#fff', 0.03], [1, '#000', 0.34])),
      s('linearGradient', { id: 'dial-gloss', x1: 0, y1: 0, x2: 0, y2: 1 }, ...stops([0, '#fff', 0.42], [0.3, '#fff', 0.08], [0.55, '#000', 0], [1, '#000', 0.42])),
      s('radialGradient', { id: 'sun-gold', cx: 0.36, cy: 0.3, r: 0.8 }, ...stops([0, '#fffbe6'], [0.45, '#ffd45e'], [1, '#f08a1c'])),
      s('radialGradient', { id: 'sun-core', cx: 0.36, cy: 0.3, r: 0.8 }, ...stops([0, '#ff9a5c'], [1, '#c8321f'])),
      s('radialGradient', { id: 'sun-glow' }, ...stops([0, '#ffd45e', 0.85], [1, '#ffd45e', 0])),
    ),
    ...shadow(OUTER + 5),
    s('circle', { class: 'rim', r: OUTER + 5 }),
    s('circle', { r: INNER, fill: 'url(#dial-face)' }),
    tiles,
    // The light on the ring: bright above, in shade below, with a thin edge where it catches.
    s('circle', { class: 'gloss', r: MIDDLE, 'stroke-width': OUTER - INNER, stroke: 'url(#dial-gloss)' }),
    s('path', { class: 'glint', d: `M${point(-1.1, OUTER - 5).map(fix)}A${OUTER - 5} ${OUTER - 5} 0 0 1 ${point(1.1, OUTER - 5).map(fix)}` }),
    labels,
    s('g', { class: 'orbit' }, sun),
  );

  return {
    draw(day, nameOf) {
      const noon = (day.sunrise.getTime() + day.sunset.getTime()) / 2;
      const angle = (date) => ((date.getTime() - noon) / DAY_MS) * 2 * Math.PI;
      const horizon = point(angle(day.sunset), MIDDLE)[1];
      earth.setAttribute('y', fix(horizon));
      line.setAttribute('y1', fix(horizon));
      line.setAttribute('y2', fix(horizon));
      tiles.replaceChildren(...WINDOWS.map(([from, to, name]) => (
        s('path', { class: `tile ${name}`, d: sector(angle(day[from]), angle(day[to])) }))));

      labels.replaceChildren(...['fajr', 'sunrise', 'dhuhr', 'asr', 'maghrib', 'isha'].map((id) => {
        const [x, onRing] = point(angle(day[id]), LABEL);
        const y = id === 'sunrise' || id === 'maghrib' ? horizon - 14 : onRing; // sit on the line
        const side = Math.abs(x) < 25 ? 'middle' : x < 0 ? 'end' : 'start';
        return s('text', { x: fix(x), y: fix(y), 'text-anchor': side, 'dominant-baseline': 'central' }, nameOf(id));
      }));
      this.angle = angle;
    },
    moveSun(now) {
      const [x, y] = point(this.angle(now), MIDDLE);
      sun.setAttribute('transform', `translate(${fix(x)} ${fix(y)})`);
    },
  };
}

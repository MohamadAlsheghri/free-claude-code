// A 24-hour dial with the sun where it really is: noon at the top, midnight at the bottom,
// sunrise on the left. The horizon is the line through sunrise and sunset.
import { s } from './dom.js';
import { DAY_MS } from './times.js';

const OUTER = 140;
const INNER = 112;
const LABEL = 153;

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
function star(r, className) {
  const points = Array.from({ length: 16 }, (_, i) => (
    point((i * Math.PI) / 8, i % 2 ? r * 0.765 : r).map(fix).join(',')));
  return s('polygon', { points: points.join(' '), class: className });
}

const WINDOWS = [
  ['fajr', 'sunrise', 'dawn'], ['sunrise', 'dhuhr', 'morning'], ['dhuhr', 'asr', 'noon'],
  ['asr', 'sunset', 'afternoon'], ['sunset', 'isha', 'dusk'], ['isha', 'fajr', 'night'],
];

export function createDial(svg) {
  const sky = s('rect', { class: 'below', x: -4000, width: 8000, height: 4000 });
  const line = s('line', { class: 'horizon', x1: -4000, x2: 4000 });
  const face = s('circle', { class: 'face', r: OUTER + 5 });
  const tiles = s('g', {});
  const labels = s('g', { class: 'labels' });
  const sun = s('g', { class: 'sun' }, star(21, 'sun-body'), s('circle', { class: 'sun-core', r: 6.5 }));
  svg.replaceChildren(sky, line, face, tiles, labels, sun);

  return {
    draw(day, nameOf) {
      const noon = (day.sunrise.getTime() + day.sunset.getTime()) / 2;
      const angle = (date) => ((date.getTime() - noon) / DAY_MS) * 2 * Math.PI;
      const horizon = point(angle(day.sunset), (OUTER + INNER) / 2)[1];
      sky.setAttribute('y', fix(horizon));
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
      const turn = this.angle(now);
      const [x, y] = point(turn, (OUTER + INNER) / 2);
      sun.setAttribute('transform', `translate(${fix(x)} ${fix(y)})`);
    },
  };
}

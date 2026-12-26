// The direction of the Kaaba.
import { Coordinates, Qibla } from '../vendor/adhan/adhan.js';

const RAD = Math.PI / 180;
const KAABA = { lat: 21.4225, lon: 39.8262 };
const circle = (degrees) => ((degrees % 360) + 360) % 360;

/** Degrees clockwise from true north, or null within some 10 km of the Kaaba, where a city's
 *  position is too rough to tell. */
export function qiblaOf({ lat, lon }) {
  if (Math.hypot(lat - KAABA.lat, (lon - KAABA.lon) * Math.cos(lat * RAD)) < 0.1) return null;
  return circle(Qibla(new Coordinates(lat, lon)));
}

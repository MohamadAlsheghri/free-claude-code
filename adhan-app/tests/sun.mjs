// An independent check on the engine: the sun's altitude from the Astronomical Almanac's
// low-precision formulas (good to 0.01 degrees), sharing no code with the adhan library.
const RAD = Math.PI / 180;

export function sunAltitude(date, { lat, lon }) {
  const n = date.getTime() / 86_400_000 + 2_440_587.5 - 2_451_545;
  const L = 280.46 + 0.9856474 * n;
  const g = (357.528 + 0.9856003 * n) * RAD;
  const lambda = (L + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD;
  const epsilon = (23.439 - 0.0000004 * n) * RAD;
  const rightAscension = Math.atan2(Math.cos(epsilon) * Math.sin(lambda), Math.cos(lambda));
  const declination = Math.asin(Math.sin(epsilon) * Math.sin(lambda));
  const sidereal = ((18.697374558 + 24.06570982441908 * n) * 15 + lon) * RAD;
  const hour = sidereal - rightAscension;
  return Math.asin(
    Math.sin(lat * RAD) * Math.sin(declination)
    + Math.cos(lat * RAD) * Math.cos(declination) * Math.cos(hour),
  ) / RAD;
}

/** Length of the shadow of a stick one unit tall. */
export const shadow = (altitude) => 1 / Math.tan(altitude * RAD);
/** The sun's altitude when that stick casts a shadow of this length. */
export const altitudeOf = (length) => Math.atan(1 / length) / RAD;

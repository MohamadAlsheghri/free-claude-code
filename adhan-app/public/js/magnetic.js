// A compass points to magnetic north, which is some degrees away from true north and differs by
// place and year. This is that difference, from the World Magnetic Model (data/magnetic.json).
const RAD = Math.PI / 180;
const YEAR_MS = 365.25 * 86_400_000;

let loading = null;
export function loadMagnetic() {
  loading ??= fetch('data/magnetic.json')
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`magnetic ${r.status}`))))
    .catch((error) => { loading = null; throw error; });
  return loading;
}

/** Degrees from true north to magnetic north, east positive, at sea level. */
export function declination({ epoch, rows }, date, { lat, lon }) {
  const years = (date.getTime() - Date.UTC(epoch, 0, 1)) / YEAR_MS;
  const colatitude = (90 - Math.max(-89.9, Math.min(89.9, lat))) * RAD;
  const [cos, sin] = [Math.cos(colatitude), Math.sin(colatitude)];
  // Schmidt semi-normalised Legendre functions and their slopes, each from the two before it.
  const p = [[1]];
  const slope = [[0]];
  let north = 0;
  let east = 0;
  for (const [n, m, g0, h0, gYear, hYear] of rows) {
    p[n] ??= [];
    slope[n] ??= [];
    if (m === n) {
      const k = n === 1 ? 1 : Math.sqrt((2 * n - 1) / (2 * n));
      p[n][n] = k * sin * p[n - 1][n - 1];
      slope[n][n] = k * (sin * slope[n - 1][n - 1] + cos * p[n - 1][n - 1]);
    } else {
      const older = Math.sqrt((n - 1) ** 2 - m ** 2);
      const size = Math.sqrt(n ** 2 - m ** 2);
      p[n][m] = ((2 * n - 1) * cos * p[n - 1][m] - older * (p[n - 2]?.[m] ?? 0)) / size;
      slope[n][m] = ((2 * n - 1) * (cos * slope[n - 1][m] - sin * p[n - 1][m]) - older * (slope[n - 2]?.[m] ?? 0)) / size;
    }
    const g = g0 + gYear * years;
    const h = h0 + hYear * years;
    const [c, s] = [Math.cos(m * lon * RAD), Math.sin(m * lon * RAD)];
    north += (g * c + h * s) * slope[n][m];
    east += (m * (g * s - h * c) * p[n][m]) / sin;
  }
  return Math.atan2(east, north) / RAD;
}

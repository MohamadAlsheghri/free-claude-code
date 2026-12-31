// Prayer times for a place and a calendar day. Pure functions: no DOM, no storage.
import {
  Coordinates, HighLatitudeRule, Madhab, PolarCircleResolution, PrayerTimes,
} from '../vendor/adhan/adhan.js';
import {
  METHODS, madhabFor, methodFor, mosqueFor,
} from './methods.js';

export const PRAYERS = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];
export const DAY_MS = 86_400_000;

const formatters = new Map();
function partsFormatter(tz) {
  if (!formatters.has(tz)) {
    formatters.set(tz, new Intl.DateTimeFormat('en-US-u-ca-gregory-nu-latn', {
      timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric',
      hour: 'numeric', minute: 'numeric', second: 'numeric',
    }));
  }
  return formatters.get(tz);
}

/** Wall-clock parts of an instant in a time zone. */
export function zonedParts(date, tz) {
  const out = {};
  for (const { type, value } of partsFormatter(tz).formatToParts(date)) {
    if (type !== 'literal') out[type] = Number(value);
  }
  return out;
}

export function dayIn(date, tz) {
  const { year, month, day } = zonedParts(date, tz);
  return { year, month, day };
}

export function addDays({ year, month, day }, count) {
  const d = new Date(Date.UTC(year, month - 1, day + count));
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() };
}

const dayNumber = ({ year, month, day }) => Date.UTC(year, month - 1, day) / DAY_MS;
export const weekday = (ymd) => new Date(dayNumber(ymd) * DAY_MS).getUTCDay();
export const isFriday = (ymd) => weekday(ymd) === 5;
/** The Friday on or after a day. */
export const fridayFrom = (ymd) => addDays(ymd, (5 - weekday(ymd) + 7) % 7);

/** The instant at which clocks in `tz` show `hh:mm` on a day. */
export function instantAt(ymd, hhmm, tz) {
  const [hour, minute] = hhmm.split(':').map(Number);
  const wall = Date.UTC(ymd.year, ymd.month - 1, ymd.day, hour, minute);
  let guess = wall;
  for (let i = 0; i < 2; i += 1) {
    const p = zonedParts(new Date(guess), tz);
    guess += wall - Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  }
  return new Date(guess);
}

const hijriMonth = new Intl.DateTimeFormat('en-US-u-ca-islamic-umalqura-nu-latn', {
  timeZone: 'UTC', month: 'numeric',
});
export function isRamadan({ year, month, day }) {
  const part = hijriMonth.formatToParts(new Date(Date.UTC(year, month - 1, day, 12)))
    .find((p) => p.type === 'month');
  return part?.value === '9';
}

function parameters(place, settings, ymd, coordinates) {
  const method = settings.method === 'auto' ? methodFor(place.country) : settings.method;
  const madhab = settings.madhab === 'auto' ? madhabFor(place.country) : settings.madhab;
  const params = METHODS[method]();
  params.madhab = madhab === 'hanafi' ? Madhab.Hanafi : Madhab.Shafi;
  params.highLatitudeRule = HighLatitudeRule.recommended(coordinates);
  params.polarCircleResolution = PolarCircleResolution.AqrabYaum;
  const mosque = mosqueFor(place, settings)?.minutes ?? {};
  for (const [id, own] of Object.entries(settings.adjust)) params.adjustments[id] = own + (mosque[id] ?? 0);
  // Umm al-Qura delays Isha from 90 to 120 minutes in Ramadan.
  if (method === 'makkah' && isRamadan(ymd)) params.ishaInterval = 120;
  return params;
}

/** All times of one calendar day, as clocks at the place show it. */
export function dayTimes(place, settings, ymd) {
  const coordinates = new Coordinates(place.lat, place.lon);
  const params = parameters(place, settings, ymd, coordinates);
  const compute = (d) => new PrayerTimes(coordinates, new Date(d.year, d.month - 1, d.day), params);

  let raw = compute(ymd);
  // Where the clock is a day away from the sun (Samoa, Kiribati), use the solar day whose noon
  // falls on the calendar day we were asked for.
  const drift = dayNumber(dayIn(raw.dhuhr, place.tz)) - dayNumber(ymd);
  if (drift) raw = compute(addDays(ymd, -drift));

  const { fajr, sunrise, dhuhr, sunset, maghrib, isha } = raw;
  // Near the pole in winter the noon sun is so low that Asr falls together with Dhuhr.
  const asr = raw.asr < dhuhr ? dhuhr : raw.asr;
  const jumuah = settings.jumuah.mode === 'fixed'
    ? instantAt(ymd, settings.jumuah.time, place.tz) : dhuhr;
  return { ymd, fajr, sunrise, dhuhr, asr, sunset, maghrib, isha, jumuah };
}

/** Every adhan from yesterday to tomorrow or later, in order. On Friday, Jumu'ah stands in for Dhuhr. */
export function timeline(place, settings, now, daysAhead = 1) {
  const today = dayIn(now, place.tz);
  const events = [];
  for (let offset = -1; offset <= daysAhead; offset += 1) {
    const day = dayTimes(place, settings, addDays(today, offset));
    for (const prayer of PRAYERS) {
      const id = prayer === 'dhuhr' && isFriday(day.ymd) ? 'jumuah' : prayer;
      if (Number.isFinite(day[id].getTime())) events.push({ id, at: day[id] });
    }
  }
  return events.sort((a, b) => a.at - b.at);
}

export const nextEvent = (events, now) => events.find((e) => e.at > now) ?? null;

/** Adhans that fell due since the last check. Older than `grace` means the device slept: skip. */
export function dueEvents(events, last, now, grace = 90_000) {
  return events.filter((e) => e.at > last && e.at <= now && now - e.at <= grace);
}

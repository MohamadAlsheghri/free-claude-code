// Settings live in this browser only. Whatever is read back is treated as untrusted input.
import { LANGUAGES } from './i18n.js';
import { METHODS } from './methods.js';

const KEY = 'miqat.settings';
export const ALERTS = ['adhan', 'notify', 'off'];
export const ALERT_IDS = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha', 'jumuah'];
export const ADJUSTABLE = ['fajr', 'sunrise', 'dhuhr', 'asr', 'maghrib', 'isha'];
export const MAX_ADJUST = 30;

export const MAKKAH = Object.freeze({
  name: 'مكة المكرمة', latin: 'Makkah', country: 'SA', lat: 21.427, lon: 39.826, tz: 'Asia/Riyadh',
});

export function defaults() {
  return {
    lang: '', // empty: follow the device
    place: null,
    method: 'auto',
    madhab: 'auto',
    adjust: Object.fromEntries(ADJUSTABLE.map((id) => [id, 0])),
    jumuah: { mode: 'dhuhr', time: '13:00' },
    alerts: Object.fromEntries(ALERT_IDS.map((id) => [id, 'adhan'])),
    voice: { main: '', fajr: '' },
    sound: false,
    volume: 0.9,
    hour12: null, // null: as the language does
    digits: 'arab',
    keepAwake: false,
    screenOff: null, // call with the screen off; null: on phones and tablets
  };
}

const isObject = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);
const oneOf = (v, list, fallback) => (list.includes(v) ? v : fallback);
const inRange = (v, min, max) => typeof v === 'number' && v >= min && v <= max;

/** Plain, single-line, bounded text with no control or direction-override characters. */
export function cleanText(value, max = 80) {
  if (typeof value !== 'string') return '';
  return value.replace(/[\p{Cc}\p{Cf}\p{Co}\p{Cs}]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}

export function isTimeZone(tz) {
  if (typeof tz !== 'string' || !/^[A-Za-z0-9_+\-/]{1,64}$/.test(tz)) return false;
  try {
    return Boolean(new Intl.DateTimeFormat('en', { timeZone: tz }));
  } catch {
    return false;
  }
}

/** A place without a name is where the person stands, far from any city we know. */
export function cleanPlace(raw) {
  if (!isObject(raw) || typeof raw.name !== 'string') return null;
  const { lat, lon, tz } = raw;
  const name = cleanText(raw.name);
  // At the very poles there is no sunrise to count from.
  if (!inRange(lat, -89.9, 89.9) || !inRange(lon, -180, 180) || !isTimeZone(tz)) return null;
  const country = /^[A-Z]{2}$/.test(raw.country) ? raw.country : '';
  return { name, latin: cleanText(raw.latin) || name, country, lat, lon, tz };
}

/** Rebuild settings field by field: unknown keys are dropped, bad values fall back. */
export function sanitize(raw) {
  const out = defaults();
  if (!isObject(raw)) return out;
  out.lang = Object.hasOwn(LANGUAGES, raw.lang) ? raw.lang : '';
  out.place = cleanPlace(raw.place);
  out.method = Object.hasOwn(METHODS, raw.method) ? raw.method : 'auto';
  out.madhab = oneOf(raw.madhab, ['auto', 'shafi', 'hanafi'], 'auto');
  if (isObject(raw.adjust)) {
    for (const id of ADJUSTABLE) {
      const v = raw.adjust[id];
      if (Number.isInteger(v) && inRange(v, -MAX_ADJUST, MAX_ADJUST)) out.adjust[id] = v;
    }
  }
  if (isObject(raw.jumuah)) {
    out.jumuah.mode = oneOf(raw.jumuah.mode, ['dhuhr', 'fixed'], 'dhuhr');
    if (/^([01]\d|2[0-3]):[0-5]\d$/.test(raw.jumuah.time)) out.jumuah.time = raw.jumuah.time;
  }
  if (isObject(raw.alerts)) {
    for (const id of ALERT_IDS) out.alerts[id] = oneOf(raw.alerts[id], ALERTS, 'adhan');
  }
  if (isObject(raw.voice)) {
    for (const slot of ['main', 'fajr']) {
      if (/^[a-z0-9-]{1,40}$/.test(raw.voice[slot])) out.voice[slot] = raw.voice[slot];
    }
  }
  out.sound = raw.sound === true;
  if (inRange(raw.volume, 0, 1)) out.volume = raw.volume;
  if (typeof raw.hour12 === 'boolean') out.hour12 = raw.hour12;
  out.digits = oneOf(raw.digits, ['arab', 'latn'], 'arab');
  out.keepAwake = raw.keepAwake === true;
  if (typeof raw.screenOff === 'boolean') out.screenOff = raw.screenOff;
  return out;
}

// With cookies blocked, merely touching localStorage throws, so that happens inside the try.
export function load(store) {
  try {
    return sanitize(JSON.parse((store ?? globalThis.localStorage).getItem(KEY)));
  } catch {
    return defaults();
  }
}

/** False when the browser refuses to store (private mode, full disk). */
export function save(settings, store) {
  try {
    (store ?? globalThis.localStorage).setItem(KEY, JSON.stringify(sanitize(settings)));
    return true;
  } catch {
    return false;
  }
}

// Dates, times and numbers as the person reads them.
const ARAB = new Set('SY SA JO EG PS LB IQ MA DZ TN LY SD YE OM AE QA KW BH MR'.split(' '));

/** `hour12` and `digits` are the person's choices; without one the language decides. */
export function createFormat({ lang, locale = lang, place, digits, hour12 }) {
  const arabic = lang === 'ar';
  // Month names differ by country: كانون الأول in Syria, ديسمبر in Egypt, دجنبر in Morocco.
  const base = arabic && ARAB.has(place.country) ? `ar-${place.country}` : locale;
  const nu = arabic ? digits : 'latn';
  const zone = { timeZone: place.tz };
  const twelve = hour12 ?? new Intl.DateTimeFormat(base, { hour: 'numeric' }).resolvedOptions().hour12;
  const clock = new Intl.DateTimeFormat(`${base}-u-nu-${nu}`, {
    ...zone, hour: 'numeric', minute: '2-digit', hourCycle: twelve ? 'h12' : 'h23',
  });
  const day = new Intl.DateTimeFormat(`${base}-u-ca-gregory-nu-${nu}`, {
    ...zone, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
  });
  const short = new Intl.DateTimeFormat(`${base}-u-ca-gregory-nu-${nu}`, {
    ...zone, day: 'numeric', month: 'long',
  });
  const weekday = new Intl.DateTimeFormat(base, { ...zone, weekday: 'short' });
  const numeric = new Intl.DateTimeFormat(`${base}-u-ca-gregory-nu-${nu}`, {
    ...zone, day: 'numeric', month: 'numeric',
  });
  const hijri = new Intl.DateTimeFormat(`${base}-u-ca-islamic-umalqura-nu-${nu}`, {
    ...zone, day: 'numeric', month: 'long', year: 'numeric',
  });
  const plain = new Intl.NumberFormat(`${base}-u-nu-${nu}`, { useGrouping: false });
  const two = new Intl.NumberFormat(`${base}-u-nu-${nu}`, { minimumIntegerDigits: 2 });
  const signed = new Intl.NumberFormat(`${base}-u-nu-${nu}`, { signDisplay: 'exceptZero' });

  // Urdu writes 5:34 PM left to right inside its right-to-left text.
  const isolate = lang === 'ur' ? (text) => `\u2066${text}\u2069` : (text) => text;

  return {
    hour12: twelve,
    clock: (date) => isolate(clock.format(date)),
    /** For a column that says which prayer it is, so morning or evening goes without saying. */
    bareClock: (date) => clock.formatToParts(date).filter((p) => p.type !== 'dayPeriod').map((p) => p.value).join('').trim(),
    day: (date) => day.format(date),
    weekday: (date) => weekday.format(date),
    numericDay: (date) => numeric.format(date),
    shortDay: (date) => short.format(date),
    hijri: (date) => hijri.format(date),
    signed: (n) => signed.format(n),
    degrees: (n) => `${plain.format(Math.round(n) % 360)}°`,
    length: (seconds) => `${plain.format(Math.floor(seconds / 60))}:${two.format(seconds % 60)}`,
    left(ms) {
      const seconds = Math.max(0, Math.ceil(ms / 1000));
      const [h, m, s] = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60];
      return `${plain.format(h)}:${two.format(m)}:${two.format(s)}`;
    },
  };
}

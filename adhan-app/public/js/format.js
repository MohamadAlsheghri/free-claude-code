// Dates, times and numbers as the person reads them.
const ARAB = new Set('SY SA JO EG PS LB IQ MA DZ TN LY SD YE OM AE QA KW BH MR'.split(' '));

export function createFormat({ place, digits, hour12 }) {
  // Month names differ by country: كانون الأول in Syria, ديسمبر in Egypt, دجنبر in Morocco.
  const base = ARAB.has(place.country) ? `ar-${place.country}` : 'ar';
  const locale = `${base}-u-nu-${digits}`;
  const zone = { timeZone: place.tz };
  const clock = new Intl.DateTimeFormat(locale, {
    ...zone, hour: 'numeric', minute: '2-digit', hourCycle: hour12 ? 'h12' : 'h23',
  });
  const day = new Intl.DateTimeFormat(`${base}-u-ca-gregory-nu-${digits}`, {
    ...zone, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
  });
  const short = new Intl.DateTimeFormat(`${base}-u-ca-gregory-nu-${digits}`, {
    ...zone, day: 'numeric', month: 'long',
  });
  const hijri = new Intl.DateTimeFormat(`${base}-u-ca-islamic-umalqura-nu-${digits}`, {
    ...zone, day: 'numeric', month: 'long', year: 'numeric',
  });
  const plain = new Intl.NumberFormat(locale, { useGrouping: false });
  const two = new Intl.NumberFormat(locale, { minimumIntegerDigits: 2 });
  const signed = new Intl.NumberFormat(locale, { signDisplay: 'exceptZero' });

  return {
    clock: (date) => clock.format(date),
    day: (date) => day.format(date),
    shortDay: (date) => short.format(date),
    hijri: (date) => hijri.format(date),
    number: (n) => plain.format(n),
    signed: (n) => signed.format(n),
    left(ms) {
      const seconds = Math.max(0, Math.ceil(ms / 1000));
      const [h, m, s] = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60];
      return `${plain.format(h)}:${two.format(m)}:${two.format(s)}`;
    },
  };
}

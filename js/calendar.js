// An iCalendar file with an alarm at each adhan, for when the browser is closed.
import { addDays, dayIn, dayTimes, isFriday, PRAYERS } from './times.js';

const stamp = (date) => date.toISOString().replace(/[-:]|\.\d{3}/g, '');
const escapeText = (text) => text.replace(/[\\;,]/g, '\\$&').replace(/\r?\n/g, '\\n');

/** RFC 5545: lines of at most 75 octets, continued with a leading space, never inside a character. */
export function foldLine(line) {
  const encoder = new TextEncoder();
  const out = [];
  let current = '';
  let size = 0;
  for (const char of line) {
    const length = encoder.encode(char).length;
    if (size + length > 74) {
      out.push(current);
      current = ' ';
      size = 1;
    }
    current += char;
    size += length;
  }
  return [...out, current].join('\r\n');
}

/** `title` names the call for a prayer; `location` is the place as the person reads it. */
export function calendarFile(place, settings, { title: titleOf, location }, now, days = 30) {
  const today = dayIn(now, place.tz);
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Miqat//Adhan//EN', 'CALSCALE:GREGORIAN'];
  for (let i = 0; i < days; i += 1) {
    const day = dayTimes(place, settings, addDays(today, i));
    for (const prayer of PRAYERS) {
      const id = prayer === 'dhuhr' && isFriday(day.ymd) ? 'jumuah' : prayer;
      const at = day[id];
      if (settings.alerts[id] === 'off' || at <= now || !Number.isFinite(at.getTime())) continue;
      const title = escapeText(titleOf(id));
      lines.push(
        'BEGIN:VEVENT',
        `UID:${stamp(at)}-${id}@miqat.invalid`,
        `DTSTAMP:${stamp(now)}`,
        `DTSTART:${stamp(at)}`,
        'DURATION:PT10M',
        'TRANSP:TRANSPARENT',
        `SUMMARY:${title}`,
        `LOCATION:${escapeText(location)}`,
        'BEGIN:VALARM', 'ACTION:DISPLAY', 'TRIGGER:PT0S', `DESCRIPTION:${title}`, 'END:VALARM',
        'END:VEVENT',
      );
    }
  }
  lines.push('END:VCALENDAR');
  return `${lines.map(foldLine).join('\r\n')}\r\n`;
}

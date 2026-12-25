import { calendarFile } from './calendar.js';
import { createDial } from './dial.js';
import { $, h, setText } from './dom.js';
import { createFormat } from './format.js';
import {
  language, LANGUAGES, localeFor, pickLanguage, setLanguage, t,
} from './i18n.js';
import { METHODS, methodFor } from './methods.js';
import { loadCities, placeFromCity, placeFromFix, searchCities } from './places.js';
import { createPlayer } from './player.js';
import { addRecording, listRecordings, removeRecording } from './recordings.js';
import {
  ADJUSTABLE, ALERT_IDS, ALERTS, load, MAKKAH, MAX_ADJUST, save,
} from './storage.js';
import {
  dayIn, dayTimes, dueEvents, fridayFrom, isFriday, nextEvent, timeline,
} from './times.js';
import { BUILT_IN, chooseVoice } from './voices.js';

const ROWS = ['fajr', 'sunrise', 'dhuhr', 'asr', 'sunset', 'maghrib', 'isha', 'jumuah'];
const prayerName = (id) => t(`prayer.${id}`);
const comma = () => (LANGUAGES[language()].dir === 'rtl' ? '، ' : ', ');

// The two scripts the app starts by address. Nothing else can become a script address.
const SCRIPTS = new Set(['js/ticker-worker.js', 'sw.js']);
const policy = globalThis.trustedTypes?.createPolicy('miqat', {
  createScriptURL(url) {
    if (SCRIPTS.has(url)) return url;
    throw new TypeError('unknown script');
  },
});
const scriptUrl = (url) => (policy ? policy.createScriptURL(url) : url);

const settings = load();
const dial = createDial($('dial'));
const player = createPlayer(renderPlaying);
let recordings = [];
let voices = [];
let format;
let today;
let events = [];
let lastCheck = new Date();
let lastMinute = -1;
let serviceWorker = null;
let wakeLock = null;

const place = () => settings.place ?? MAKKAH;
const placeName = ({ name, latin } = place()) => (
  (language() === 'ar' ? name : latin) || t('place.here'));
const voiceFor = (prayer) => chooseVoice(voices, settings.voice, prayer === 'fajr' ? 'fajr' : 'main');

function persist() {
  if (!save(settings)) setText($('sound-status'), t('storage.blocked'));
}

/* ---------- times ---------- */

function recompute(now = new Date()) {
  const lang = language();
  format = createFormat({ ...settings, lang, locale: localeFor(lang, navigator.languages), place: place() });
  today = dayTimes(place(), settings, dayIn(now, place().tz));
  events = timeline(place(), settings, now);
  dial.draw(today, prayerName);
  setText($('place-name'), placeName());
  $('first-run').hidden = Boolean(settings.place);
  setText($('dates'), `${format.day(now)}\n${format.hijri(now)}`);
  renderTimes(now);
  lastMinute = -1;
  tick();
}

function renderTimes(now) {
  const next = nextEvent(events, now);
  const friday = isFriday(today.ymd);
  const jumuah = friday ? today : dayTimes(place(), settings, fridayFrom(today.ymd));
  $('times').replaceChildren(...ROWS.map((id) => {
    const at = id === 'jumuah' ? jumuah.jumuah : today[id];
    let note = '';
    if (id === 'jumuah') note = friday ? t('times.today') : format.shortDay(at);
    if (id === 'dhuhr' && friday) note = t('times.friday');
    const isNext = next?.id === id && next.at.getTime() === at.getTime();
    return h(
      'li',
      { class: isNext ? 'is-next' : null, 'aria-current': isNext ? 'true' : null },
      h('h3', {}, prayerName(id)),
      h('time', { datetime: at.toISOString() }, format.clock(at)),
      h('p', { class: 'note' }, note),
      ALERT_IDS.includes(id) ? alertSelect(id) : null,
    );
  }));
}

function alertSelect(id) {
  const select = h(
    'select',
    { id: `alert-${id}`, 'aria-label': t('alert.label', { prayer: prayerName(id) }) },
    ...ALERTS.map((value) => h('option', { value }, t(`alert.${value}`))),
  );
  select.value = settings.alerts[id];
  select.addEventListener('change', () => {
    settings.alerts[id] = select.value;
    persist();
    if (select.value === 'notify') askToNotify();
  });
  return select;
}

function tick() {
  const now = new Date();
  const ymd = dayIn(now, place().tz);
  if (ymd.day !== today.ymd.day || ymd.month !== today.ymd.month) {
    recompute(now);
    return;
  }

  if (settings.place) dueEvents(events, lastCheck, now).forEach(callToPrayer);
  lastCheck = now;

  const next = nextEvent(events, now);
  if (next) {
    setText($('next-name'), prayerName(next.id));
    setText($('next-time'), format.clock(next.at));
    setText($('next-left'), t('left', { time: format.left(next.at - now) }));
  }
  const minute = Math.floor(now.getTime() / 60_000);
  if (minute !== lastMinute) {
    lastMinute = minute;
    dial.moveSun(now);
    for (const row of $('times').children) {
      const id = ROWS[[...$('times').children].indexOf(row)];
      const isNext = next?.id === id && row.querySelector('time').dateTime === next.at.toISOString();
      row.classList.toggle('is-next', isNext);
      if (isNext) row.setAttribute('aria-current', 'true');
      else row.removeAttribute('aria-current');
    }
    document.title = next
      ? t('title.next', { prayer: prayerName(next.id), time: format.clock(next.at) }) : t('title');
  }
}

/* ---------- the adhan ---------- */

/** With several tabs open, only one may sound. The lock outlives the moment, then lets go. */
function claim(event) {
  if (!navigator.locks) return Promise.resolve(true);
  return new Promise((resolve) => {
    navigator.locks.request(`miqat-${event.id}-${event.at.getTime()}`, { ifAvailable: true }, (lock) => {
      resolve(Boolean(lock));
      return lock ? new Promise((release) => { setTimeout(release, 120_000); }) : undefined;
    }).catch(() => resolve(true));
  });
}

async function callToPrayer(event) {
  const mode = settings.alerts[event.id];
  if (mode === 'off') return;
  const title = t('now', { prayer: prayerName(event.id) });
  showNow(title);
  notify(title, event);
  if (mode !== 'adhan' || !settings.sound || !player.unlocked || !(await claim(event))) return;
  const options = { volume: settings.volume, title };
  try {
    await player.play(voiceFor(event.id), options);
  } catch {
    await player.play(voices.find((v) => v.id === 'tone'), options).catch(renderSound);
  }
}

let nowTimer;
function showNow(text) {
  setText($('now-text'), text);
  $('now-playing').hidden = false;
  clearTimeout(nowTimer);
  nowTimer = setTimeout(() => { if (!player.playing) hideNow(); }, 180_000);
  $('stop').hidden = !player.playing;
}
function hideNow() {
  $('now-playing').hidden = true;
}

function notify(title, event) {
  if (globalThis.Notification?.permission !== 'granted') return;
  const options = {
    body: `${format.clock(event.at)}${comma()}${placeName()}`,
    tag: `miqat-${event.id}`, lang: language(), dir: LANGUAGES[language()].dir, icon: 'icons/icon-192.png',
  };
  try {
    if (serviceWorker) serviceWorker.showNotification(title, options).catch(() => {});
    else new Notification(title, options); // eslint-disable-line no-new
  } catch { /* phones allow notifications only through the service worker */ }
}

function askToNotify() {
  if (globalThis.Notification?.permission === 'default') {
    Promise.resolve(Notification.requestPermission()).then(renderSound, () => {});
  }
}

function renderSound() {
  const on = settings.sound && Boolean(settings.place);
  const working = on && player.unlocked;
  $('open-places').classList.toggle('primary', !settings.place);
  $('arm').hidden = !settings.place;
  setText($('open-places'), t(settings.place ? 'city.change' : 'city.choose'));
  setText($('arm'), t(working ? 'sound.stop' : on ? 'sound.resume' : 'sound.start'));
  $('arm').classList.toggle('primary', !working);
  let status = settings.place ? t('sound.tap') : '';
  if (working) status = t('sound.on');
  else if (on) status = t('sound.waiting');
  setText($('sound-status'), status);
}

async function toggleSound() {
  if (settings.sound && player.unlocked) {
    settings.sound = false;
    player.stop();
  } else {
    const allowed = player.unlock(); // must start inside the tap
    askToNotify();
    settings.sound = await allowed;
    if (!settings.sound) {
      setText($('sound-status'), t('sound.blocked'));
      return;
    }
  }
  persist();
  renderSound();
}

/* ---------- voices ---------- */

function renderPlaying() {
  if (!player.playing) hideNow();
  $('stop').hidden = !player.playing;
  for (const button of document.querySelectorAll('#voices [data-play]')) {
    const active = button.dataset.play === player.playing;
    setText(button, t(active ? 'voice.stop' : 'voice.listen'));
    button.setAttribute('aria-pressed', String(active));
  }
}

function prepareChosen() {
  for (const prayer of ['fajr', 'dhuhr']) player.prepare(voiceFor(prayer)).catch(() => {});
}

function renderVoices() {
  voices = [
    ...BUILT_IN.map((v) => ({ ...v, name: t(`voice.${v.id}`), detail: t(`voice.${v.id}.detail`) })),
    ...recordings.map((v) => ({ ...v, name: v.name || t('import.untitled'), detail: t('voice.own') })),
  ];
  const chosen = { main: voiceFor('dhuhr').id, fajr: voiceFor('fajr').id };
  const pick = (voice, slot, label) => {
    const input = h('input', { type: 'radio', name: `voice-${slot}`, id: `${slot}-${voice.id}`, value: voice.id });
    input.checked = chosen[slot] === voice.id;
    input.addEventListener('change', () => {
      settings.voice[slot] = voice.id;
      persist();
      prepareChosen();
    });
    return h('label', { class: 'check' }, input, ` ${label}`);
  };
  $('voices').replaceChildren(...voices.map((voice) => {
    const listen = h('button', { type: 'button', class: 'button', 'data-play': voice.id, 'aria-pressed': 'false', 'aria-label': t('voice.listen.name', { name: voice.name }) }, t('voice.listen'));
    listen.addEventListener('click', () => {
      if (player.playing === voice.id) player.stop();
      else {
        player.play(voice, { volume: settings.volume, title: voice.name })
          .catch(() => setText($('import-status'), t('voice.failed', { name: voice.name })));
      }
    });
    let remove = null;
    if (voice.own) {
      remove = h('button', { type: 'button', class: 'button', 'aria-label': t('voice.delete.name', { name: voice.name }) }, t('voice.delete'));
      remove.addEventListener('click', async () => {
        if (player.playing === voice.id) player.stop();
        await removeRecording(voice.id).catch(() => {});
        player.forget(voice.id);
        setText($('import-status'), t('voice.deleted', { name: voice.name }));
        await refreshVoices();
      });
    }
    return h(
      'li',
      {},
      h('div', { class: 'voice-name' }, h('h3', {}, voice.name), h('p', {}, voice.detail)),
      h('div', { class: 'voice-actions' }, listen, remove),
      h(
        'div',
        { class: 'voice-pick', role: 'group', 'aria-label': t('voice.use', { name: voice.name }) },
        voice.fajr ? null : pick(voice, 'main', t('voice.main')),
        pick(voice, 'fajr', t('voice.fajr')),
      ),
    );
  }));
  renderPlaying();
}

async function refreshVoices() {
  recordings = await listRecordings().catch(() => []);
  renderVoices();
  prepareChosen();
}

async function importRecording(input) {
  const [file] = input.files;
  input.value = '';
  if (!file) return;
  setText($('import-status'), t('import.checking'));
  try {
    const id = await addRecording(file);
    settings.voice.main = id;
    persist();
    await refreshVoices();
    setText($('import-status'), t('voice.added', { name: voices.find((v) => v.id === id).name }));
  } catch (error) {
    setText($('import-status'), t(error.message));
  }
}

/* ---------- places ---------- */

let countryName;
let cities = null;

async function openPlaces() {
  if (!$('places').open) $('places').showModal();
  if (cities) return;
  setText($('results-status'), t('cities.loading'));
  try {
    cities = await loadCities();
  } catch {
    setText($('results-status'), t('cities.failed'));
    return;
  }
  renderCountries();
  renderResults();
}

function renderCountries() {
  countryName = new Intl.DisplayNames([language()], { type: 'region' });
  if (!cities) return;
  const chosen = $('country').value;
  const codes = [...new Set(cities.map((c) => c.country))]
    .map((code) => [code, countryName.of(code)])
    .sort((a, b) => a[1].localeCompare(b[1], language()));
  $('country').replaceChildren(...[['', t('country.all')], ...codes]
    .map(([value, label]) => h('option', { value }, label)));
  $('country').value = chosen;
}

function renderResults() {
  if (!cities) return;
  const country = $('country').value;
  const text = $('city').value;
  const found = searchCities(cities, text, { country });
  $('results').replaceChildren(...found.map((city) => {
    const country = countryName.of(city.country);
    const both = language() === 'ar' && city.name !== city.english;
    const button = h(
      'button',
      { type: 'button' },
      h('span', { class: 'city' }, placeName({ name: city.name, latin: city.english })),
      h('span', { class: 'region' }, both ? `${country}، ${city.english}` : country),
    );
    button.addEventListener('click', () => setPlace(placeFromCity(city)));
    return h('li', {}, button);
  }));
  let status = '';
  if (!text.trim() && !country) status = t('cities.start');
  else if (!found.length) status = t('cities.none');
  setText($('results-status'), status);
}

function setPlace(next) {
  if (!next) return;
  settings.place = next;
  persist();
  $('places').close();
  recompute();
  renderSettings();
  renderSound();
}

function locate() {
  const status = $('locate-status');
  if (!navigator.geolocation) {
    setText(status, t('locate.none'));
    return;
  }
  setText(status, t('locate.busy'));
  navigator.geolocation.getCurrentPosition(async ({ coords }) => {
    try {
      const fix = { lat: coords.latitude, lon: coords.longitude };
      const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
      setPlace(placeFromFix(await loadCities(), fix, zone));
      setText(status, '');
    } catch {
      setText(status, t('locate.nodata'));
    }
  }, (error) => {
    setText(status, t(error.code === error.PERMISSION_DENIED ? 'locate.denied' : 'locate.failed'));
  }, { enableHighAccuracy: false, timeout: 15_000, maximumAge: 600_000 });
}

/* ---------- settings ---------- */

function renderSettings() {
  $('method').replaceChildren(
    h('option', { value: 'auto' }, t('method.auto')),
    ...Object.keys(METHODS).map((id) => h('option', { value: id }, t(`m.${id}`))),
  );
  $('method').value = settings.method;
  renderMethod();
  $('madhab').value = settings.madhab;
  $('digits').value = settings.digits;
  $('digits-field').hidden = language() !== 'ar'; // the other languages here use 0 1 2 3
  $('hour12').value = format.hour12 ? '12' : '24';
  $('awake').checked = settings.keepAwake;
  $('volume').value = Math.round(settings.volume * 100);
  $(`jumuah-${settings.jumuah.mode}`).checked = true;
  $('jumuah-time').value = settings.jumuah.time;
  $('jumuah-time').disabled = settings.jumuah.mode !== 'fixed';

  $('adjust').replaceChildren(...ADJUSTABLE.map((id) => {
    const output = h('output', { id: `adjust-${id}`, dir: 'ltr' }, format.signed(settings.adjust[id]));
    const step = (by, key) => {
      const button = h('button', { type: 'button', class: 'button', 'aria-label': t(key, { prayer: prayerName(id) }) }, by > 0 ? '+' : '−');
      button.addEventListener('click', () => {
        const value = Math.max(-MAX_ADJUST, Math.min(MAX_ADJUST, settings.adjust[id] + by));
        settings.adjust[id] = value;
        setText(output, format.signed(value));
        persist();
        recompute();
      });
      return button;
    };
    return h('div', { class: 'stepper', role: 'group', 'aria-label': prayerName(id) }, h('span', {}, prayerName(id)), step(-1, 'adjust.less'), output, step(1, 'adjust.more'));
  }));
}

function renderMethod() {
  setText($('method-now'), settings.method === 'auto'
    ? t('method.now', { method: t(`m.${methodFor(place().country)}`) }) : '');
}

function readSettings(event) {
  if (event.target.id === 'jumuah-time' && !$('jumuah-time').validity.valid) return;
  settings.method = $('method').value;
  settings.madhab = $('madhab').value;
  settings.digits = $('digits').value;
  if (event.target.id === 'hour12') settings.hour12 = event.target.value === '12';
  settings.keepAwake = $('awake').checked;
  settings.jumuah = { mode: $('jumuah-fixed').checked ? 'fixed' : 'dhuhr', time: $('jumuah-time').value.slice(0, 5) || '13:00' };
  persist();
  recompute();
  renderMethod();
  $('jumuah-time').disabled = settings.jumuah.mode !== 'fixed';
  for (const id of ADJUSTABLE) setText($(`adjust-${id}`), format.signed(settings.adjust[id]));
  keepAwake();
}

async function keepAwake() {
  if (!('wakeLock' in navigator)) return;
  if (settings.keepAwake && document.visibilityState === 'visible') {
    wakeLock ??= await navigator.wakeLock.request('screen').catch(() => null);
    wakeLock?.addEventListener('release', () => { wakeLock = null; }, { once: true });
  } else {
    await wakeLock?.release().catch(() => {});
    wakeLock = null;
  }
}

function downloadCalendar() {
  const text = calendarFile(place(), settings, {
    title: (id) => t('calendar.event', { prayer: prayerName(id) }), location: placeName(),
  }, new Date());
  const url = URL.createObjectURL(new Blob([text], { type: 'text/calendar;charset=utf-8' }));
  h('a', { href: url, download: 'miqat.ics' }).click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  setText($('calendar-status'), t('closed.done'));
}

/* ---------- start ---------- */

function renderCredits() {
  for (const old of document.querySelectorAll('#credits .voice')) old.remove();
  for (const { id, credit } of BUILT_IN) {
    if (!credit) continue;
    $('credits').append(h('li', { class: 'voice' }, `${t(`voice.${id}`)}: `, h('a', { href: credit.url, rel: 'noopener noreferrer', dir: 'ltr' }, credit.text)));
  }
}

/** Switch the whole page to a language. Rejects, leaving the page as it was, if it cannot load. */
async function useLanguage(id) {
  await setLanguage(id);
  $('lang').value = id;
  recompute();
  renderSettings();
  renderVoices();
  renderSound();
  renderCredits();
  renderCountries();
  renderResults();
}

async function changeLanguage() {
  const id = $('lang').value;
  try {
    await useLanguage(id);
    settings.lang = id;
    persist();
  } catch {
    $('lang').value = language();
  }
}

$('arm').addEventListener('click', toggleSound);
$('stop').addEventListener('click', () => player.stop());
$('open-places').addEventListener('click', openPlaces);
$('close-places').addEventListener('click', () => $('places').close());
$('locate').addEventListener('click', locate);
$('country').addEventListener('change', renderResults);
$('city').addEventListener('input', renderResults);
$('settings').addEventListener('change', readSettings);
$('settings').addEventListener('submit', (e) => e.preventDefault());
$('import').addEventListener('change', (e) => importRecording(e.target));
$('calendar').addEventListener('click', downloadCalendar);
$('volume').addEventListener('input', () => {
  settings.volume = Number($('volume').value) / 100;
  player.setVolume(settings.volume);
  persist();
});
document.addEventListener('visibilitychange', () => {
  tick();
  keepAwake();
});
// After a reload the browser waits for a tap before it allows sound again: take the first one.
// The button does its own unlocking; doing it here too would make its click turn the sound off.
document.addEventListener('pointerup', async ({ target }) => {
  if ($('arm').contains(target)) return;
  if (settings.sound && !player.unlocked && await player.unlock()) renderSound();
});

$('volume-field').hidden = !player.canSetVolume;
$('awake-field').hidden = !('wakeLock' in navigator);

$('lang').append(...Object.entries(LANGUAGES).map(([value, { name }]) => h('option', { value, lang: value }, name)));
$('lang').addEventListener('change', changeLanguage);
for (let wait = 500; ; wait = Math.min(wait * 2, 30_000)) {
  try {
    await useLanguage(pickLanguage(settings.lang, navigator.languages));
    break;
  } catch { // the connection dropped while the page was loading
    await new Promise((resolve) => { setTimeout(resolve, wait); });
  }
}
document.documentElement.classList.add('ready');
refreshVoices();
keepAwake();
if (settings.sound) player.unlock().then(renderSound); // installed apps are often allowed already

try {
  new Worker(scriptUrl('js/ticker-worker.js')).addEventListener('message', tick);
} catch {
  setInterval(tick, 1000);
}
navigator.serviceWorker?.register(scriptUrl('sw.js'))
  .then(() => navigator.serviceWorker.ready)
  .then((registration) => { serviceWorker = registration; })
  .catch(() => {}); // the app works without it, just not offline

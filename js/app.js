import { calendarFile } from './calendar.js';
import { createDial, skyAt } from './dial.js';
import { $, h, s, setText } from './dom.js';
import { createFormat } from './format.js';
import {
  language, LANGUAGES, localeFor, pickLanguage, setLanguage, t,
} from './i18n.js';
import { METHODS, methodFor, mosqueFor } from './methods.js';
import {
  leanable, lower, prepareSheet, raise,
} from './motion.js';
import { loadCities, placeFromCity, placeFromFix, searchCities } from './places.js';
import { createPlayer } from './player.js';
import { qiblaOf } from './qibla.js';
import { addRecording, listRecordings, removeRecording } from './recordings.js';
import {
  ADJUSTABLE, ALERT_IDS, ALERTS, load, MAKKAH, MAX_ADJUST, save,
} from './storage.js';
import {
  addDays, dayIn, dayTimes, dueEvents, fridayFrom, isFriday, nextEvent, timeline,
} from './times.js';
import { createTapeMaker } from './tape.js';
import { BUILT_IN, chooseVoice, SAME } from './voices.js';

const ROWS = ['fajr', 'sunrise', 'dhuhr', 'asr', 'sunset', 'maghrib', 'isha', 'jumuah'];
const COLUMNS = ['fajr', 'sunrise', 'dhuhr', 'asr', 'maghrib', 'isha'];
const SIDES = ['side.n', 'side.ne', 'side.e', 'side.se', 'side.s', 'side.sw', 'side.w', 'side.nw'];
const WEEK = 7;
const MONTH = 30;
const HOUR = 3_600_000;
const TAPE = 30 * HOUR; // opening the page once a day is enough, with some hours to spare
const TRIAL = 'trial';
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
const dial = createDial($('dial'), $('ground'));
const player = createPlayer(() => {
  renderPlaying();
  renderSound();
  if (player.call?.id === TRIAL) showNow(t('dark.now'));
  roll();
}, renderProgress, () => { // the sound keeps time where the phone has stopped the clock of the page
  if (Date.now() - lastCheck > 1500) tick();
});
let recordings = [];
let voices = [];
let format;
let today;
let events = [];
let daysShown = WEEK;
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
  roll();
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
  renderDays();
  renderQibla();
  lastMinute = -1;
  tick();
  roll();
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

function renderDays() {
  const rows = Array.from({ length: daysShown }, (_, i) => {
    const day = dayTimes(place(), settings, addDays(today.ymd, i + 1));
    return h(
      'tr',
      { class: isFriday(day.ymd) ? 'friday' : null },
      h('th', { scope: 'row' }, h('span', {}, format.weekday(day.dhuhr)), ' ', h('span', { class: 'date' }, format.numericDay(day.dhuhr))),
      ...COLUMNS.map((id) => h('td', {}, format.bareClock(day[id]))),
    );
  });
  $('days').replaceChildren(
    h('thead', {}, h('tr', {}, ...[t('days.day'), ...COLUMNS.map(prayerName)].map((name) => h('th', { scope: 'col' }, name)))),
    h('tbody', {}, ...rows),
  );
  setText($('days-more'), t(daysShown === WEEK ? 'days.more' : 'days.less'));
}

function renderQibla() {
  const qibla = qiblaOf(place());
  $('qibla').hidden = qibla === null;
  if (qibla === null) return;
  setText($('qibla'), t('qibla', { angle: format.degrees(qibla), side: t(SIDES[Math.round(qibla / 45) % 8]) }));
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
    renderSky(now);
    for (const row of $('times').children) {
      const id = ROWS[[...$('times').children].indexOf(row)];
      const isNext = next?.id === id && row.querySelector('time').dateTime === next.at.toISOString();
      row.classList.toggle('is-next', isNext);
      if (isNext) row.setAttribute('aria-current', 'true');
      else row.removeAttribute('aria-current');
    }
    document.title = next
      ? t('title.next', { prayer: prayerName(next.id), time: format.clock(next.at) }) : t('title');
    renderLockScreen();
  }
}

/** The page has the colours of the sky at this time of day. */
function renderSky(now) {
  const { dataset } = document.documentElement;
  const sky = skyAt(today, now);
  if (dataset.sky === sky) return;
  dataset.sky = sky;
  document.querySelector('meta[name="theme-color"]').content = getComputedStyle(document.documentElement).getPropertyValue('--sky-a').trim();
}

/* ---------- sheets ---------- */

/** An open sheet makes the rest of the page deaf to taps, so the button that stops the adhan
 *  goes into the sheet and comes back with it. */
function openSheet(sheet) {
  sheet.append($('now-playing'));
  raise(sheet);
}

/* ---------- the adhan ---------- */

/** With several tabs open, only one may sound. The lock outlives the moment, then lets go. */
async function claim(event) {
  if (!navigator.locks) return true;
  const { held } = await navigator.locks.query();
  if (!giveUpTape && held.some(({ name }) => name === 'miqat-tape')) return false; // another tab has it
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
  if (player.tape && !player.held && player.tape.calls.some(({ at }) => at === event.at.getTime())) return;
  if (mode !== 'adhan' || !settings.sound || !player.unlocked || !(await claim(event))) return;
  const options = { volume: settings.volume, title };
  try {
    await player.play(voiceFor(event.id), options);
  } catch {
    showNow(title); // the failure took it away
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
  const working = isWorking();
  $('open-places').classList.toggle('primary', !settings.place);
  $('arm').hidden = !settings.place;
  setText($('open-places'), t(settings.place ? 'city.change' : 'city.choose'));
  setText($('arm'), t(working ? 'sound.stop' : on ? 'sound.resume' : 'sound.start'));
  $('arm').classList.toggle('primary', !working);
  let status = settings.place ? t('sound.tap') : '';
  if (working) status = t(player.tape ? 'sound.dark' : 'sound.on');
  else if (on) status = t('sound.waiting');
  setText($('sound-status'), status);
  $('try').hidden = !settings.place || !callsInTheDark();
  renderLockScreen();
}

/** Whether the adhan will sound, as far as the page can tell. */
const isWorking = () => settings.sound && Boolean(settings.place) && player.unlocked && !player.held;

async function toggleSound() {
  if (isWorking()) {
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
  if (player.held) player.resume();
  persist();
  renderSound();
}

/* ---------- with the screen off ---------- */

const makeTape = createTapeMaker(async (id) => {
  const voice = voices.find((v) => v.id === id);
  return player.read(voice).catch(() => player.read(voices.find((v) => v.id === 'tone')));
});
let trial = null; // when the person wants to hear whether it works
let giveUpTape = null; // lets another tab have the tape
let refused = false; // by the browser: wait for the next tap
let rollTimer;
let rolls = 0;

const callsInTheDark = () => settings.screenOff ?? matchMedia('(pointer: coarse)').matches;

/** Soon after the last of several changes, see that the tape fits them. */
function roll() {
  clearTimeout(rollTimer);
  rollTimer = setTimeout(renewTape, 400);
}

async function renewTape() {
  if (!settings.sound || !settings.place || !player.unlocked || !callsInTheDark()) {
    player.unroll();
    giveUpTape?.();
    return;
  }
  // A sound in progress is left alone; what stopped the tape, a tap will end; both come back here.
  if (player.playing || player.held || !voices.length) return;
  if (refused || player.lost) {
    if (trial > Date.now()) setText($('try-status'), t('dark.failed'));
    return;
  }
  rolls += 1;
  const mine = rolls;
  const now = Date.now();
  const calls = timeline(place(), settings, new Date(now), 2)
    .filter(({ id }) => settings.alerts[id] === 'adhan')
    .map(({ id, at }) => ({ id, at: at.getTime(), voice: voiceFor(id).id }))
    .concat(trial ? { id: TRIAL, at: trial, voice: voiceFor('dhuhr').id } : [])
    .filter(({ at }) => at > now && at < now + TAPE)
    .sort((a, b) => a.at - b.at);
  const { tape } = player;
  if (tape) {
    const plan = (list) => list.filter(({ at }) => at > now && at < tape.until).map(({ id, at, voice }) => `${id} ${at} ${voice}`).join();
    const fresh = tape.until - now > TAPE - 6 * HOUR;
    if (plan(tape.calls) === plan(calls) && (fresh || document.hidden)) return;
  }
  if (!(await takeTape())) return;
  try {
    const next = await makeTape(calls, now, now + TAPE);
    if (mine !== rolls || player.playing || player.held) URL.revokeObjectURL(next.url);
    else refused = !(await player.roll(next, settings.volume));
  } catch { // no recording to be had, or a browser that cannot do it: the page calls by itself
    refused = true;
  }
  if (refused) roll();
}

/** With several tabs open, only one plays the tape. */
function takeTape() {
  if (giveUpTape || !navigator.locks) return Promise.resolve(true);
  return new Promise((resolve) => {
    navigator.locks.request('miqat-tape', { ifAvailable: true }, (lock) => {
      resolve(Boolean(lock));
      return lock ? new Promise((release) => {
        giveUpTape = () => {
          giveUpTape = null;
          release();
        };
      }) : undefined;
    }).catch(() => resolve(true));
  });
}

function renderLockScreen() {
  if (!player.tape || !('mediaSession' in navigator)) return;
  const { call } = player;
  let title = document.title;
  if (call) title = call.id === TRIAL ? t('dark.now') : t('now', { prayer: prayerName(call.id) });
  navigator.mediaSession.metadata = new MediaMetadata({ title, artist: placeName() });
}

async function tryInTheDark() {
  if (!isWorking()) await toggleSound();
  if (!isWorking()) return;
  trial = Date.now() + 60_000;
  setText($('try-status'), t('dark.tried'));
  roll();
}

/* ---------- voices ---------- */

function renderPlaying() {
  if (!player.playing) hideNow();
  $('stop').hidden = !player.playing;
  for (const button of document.querySelectorAll('#voices [data-play]')) {
    button.setAttribute('aria-pressed', String(button.dataset.play === player.playing));
  }
  renderProgress(0);
}

function renderProgress(played) {
  $('voices').style.setProperty('--played', played.toFixed(4));
}

function prepareChosen() {
  for (const prayer of ['fajr', 'dhuhr']) player.prepare(voiceFor(prayer)).catch(() => {});
}

function playButton(voice) {
  const button = h(
    'button',
    { type: 'button', class: 'play', 'data-play': voice.id, 'aria-pressed': 'false', 'aria-label': t('voice.listen.name', { name: voice.name }) },
    s('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true', focusable: 'false' }, s('path', { class: 'start', d: 'M8 5v14l11-7z' }), s('path', { class: 'end', d: 'M7 7h10v10H7z' })),
  );
  button.addEventListener('click', () => {
    if (player.playing === voice.id) player.stop();
    else {
      player.play(voice, { volume: settings.volume, title: voice.name })
        .catch(() => setText($('import-status'), t('voice.failed', { name: voice.name })));
    }
  });
  return button;
}

function deleteButton(voice) {
  const button = h('button', { type: 'button', class: 'button', 'aria-label': t('voice.delete.name', { name: voice.name }) }, t('voice.delete'));
  button.addEventListener('click', async () => {
    if (player.playing === voice.id) player.stop();
    await removeRecording(voice.id).catch(() => {});
    player.forget(voice.id);
    setText($('import-status'), t('voice.deleted', { name: voice.name }));
    await refreshVoices();
  });
  return button;
}

function voiceRow(voice) {
  const input = h('input', { type: 'radio', name: 'voice', id: `main-${voice.id}`, value: voice.id });
  input.checked = voiceFor('dhuhr').id === voice.id;
  input.addEventListener('change', () => chooseFor('main', voice.id));
  const detail = [voice.detail, voice.seconds && format.length(voice.seconds)].filter(Boolean).join(comma());
  return h(
    'li',
    {},
    playButton(voice),
    h('label', {}, h('span', { class: 'voice-name' }, voice.name), ' ', h('span', { class: 'voice-detail' }, detail), input),
    voice.own ? deleteButton(voice) : null,
  );
}

function chooseFor(slot, id) {
  settings.voice[slot] = id;
  persist();
  renderChosen();
  prepareChosen();
}

function renderChosen() {
  setText($('voice-now'), voiceFor('dhuhr').name);
  $('fajr-play').replaceChildren(playButton(voiceFor('fajr')));
  renderPlaying();
}

function renderVoices() {
  voices = [
    ...recordings.map((v) => ({ ...v, name: v.name || t('import.untitled'), detail: t('voice.own') })),
    ...BUILT_IN.map((v) => ({ ...v, name: t(`voice.${v.id}`), detail: v.fajr ? '' : t(`voice.${v.id}.detail`) })),
  ];
  $('voices-main').replaceChildren(...voices.filter((v) => !v.fajr).map(voiceRow));
  const fajr = settings.voice.fajr === SAME ? SAME : voiceFor('fajr').id;
  $('voice-fajr').replaceChildren(
    ...voices.filter((v) => v.fajr || v.own || v.id === fajr).map((v) => h('option', { value: v.id }, v.name)),
    h('option', { value: SAME }, t('voice.same')),
  );
  $('voice-fajr').value = fajr;
  renderChosen();
}

async function refreshVoices() {
  recordings = await listRecordings().catch(() => []);
  renderVoices();
  prepareChosen();
  roll();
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
  $('city').value = ''; // a new search, without the last one's words and cities
  $('country').value = '';
  renderResults();
  openSheet($('places'));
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
  lower($('places'));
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
  $('dark').checked = callsInTheDark();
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
  const mosque = mosqueFor(place(), settings)?.name;
  setText($('method-now'), settings.method === 'auto'
    ? t(mosque ? 'method.mosque' : 'method.now', { method: t(`m.${methodFor(place().country)}`), mosque }) : '');
}

function readSettings(event) {
  if (event.target.id === 'jumuah-time' && !$('jumuah-time').validity.valid) return;
  settings.method = $('method').value;
  settings.madhab = $('madhab').value;
  settings.digits = $('digits').value;
  if (event.target.id === 'hour12') settings.hour12 = event.target.value === '12';
  settings.keepAwake = $('awake').checked;
  if (event.target.id === 'dark') settings.screenOff = event.target.checked;
  settings.jumuah = { mode: $('jumuah-fixed').checked ? 'fixed' : 'dhuhr', time: $('jumuah-time').value.slice(0, 5) || '13:00' };
  persist();
  recompute();
  renderMethod();
  if (event.target.id === 'digits') renderVoices(); // they show how long each recording is
  $('jumuah-time').disabled = settings.jumuah.mode !== 'fixed';
  for (const id of ADJUSTABLE) setText($(`adjust-${id}`), format.signed(settings.adjust[id]));
  keepAwake();
  renderSound();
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
$('try').addEventListener('click', tryInTheDark);
$('open-places').addEventListener('click', openPlaces);
for (const sheet of document.querySelectorAll('.sheet')) {
  prepareSheet(sheet);
  sheet.addEventListener('close', () => document.body.append($('now-playing')));
}
for (const button of document.querySelectorAll('[data-sheet]')) {
  button.addEventListener('click', () => openSheet($(button.dataset.sheet)));
}
$('locate').addEventListener('click', locate);
$('country').addEventListener('change', renderResults);
$('city').addEventListener('input', renderResults);
$('settings').addEventListener('change', readSettings);
$('settings').addEventListener('submit', (e) => e.preventDefault());
$('import').addEventListener('change', (e) => importRecording(e.target));
$('calendar').addEventListener('click', downloadCalendar);
leanable($('dial-space'));
$('voice-fajr').addEventListener('change', () => chooseFor('fajr', $('voice-fajr').value));
$('days-more').addEventListener('click', () => {
  daysShown = daysShown === WEEK ? MONTH : WEEK;
  renderDays();
});
$('volume').addEventListener('input', () => {
  settings.volume = Number($('volume').value) / 100;
  player.setVolume(settings.volume);
  persist();
});
document.addEventListener('visibilitychange', () => {
  tick();
  keepAwake();
  refused = false;
  roll();
});
// After a reload the browser waits for a tap or a key before it allows sound again: take the first.
// So it goes on after a phone call or another app has stopped the tape.
// The button does its own unlocking; doing it here too would make its click turn the sound off.
for (const first of ['pointerup', 'keydown']) {
  document.addEventListener(first, async ({ target }) => {
    if ($('arm').contains(target)) return;
    refused = false;
    if (settings.sound && player.held) player.resume();
    if (settings.sound && !player.unlocked && await player.unlock()) {
      renderSound();
      roll();
    }
  });
}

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
if (settings.sound) player.unlock().then(renderSound).then(roll); // installed apps are often allowed already

try {
  new Worker(scriptUrl('js/ticker-worker.js')).addEventListener('message', tick);
} catch {
  setInterval(tick, 1000);
}

// The offline copy answers first, so a new release would wait for one more visit. Show it at once,
// unless someone has already touched the page: a reload would silence the adhan.
const hadCopy = Boolean(navigator.serviceWorker?.controller);
navigator.serviceWorker?.addEventListener('controllerchange', () => {
  if (hadCopy && navigator.userActivation?.hasBeenActive === false && !player.playing) {
    location.reload();
    return;
  }
  // What was loaded before the copy took over is not in it yet: the chosen recordings.
  for (const { file } of [voiceFor('fajr'), voiceFor('dhuhr')]) if (file) fetch(file).catch(() => {});
});
navigator.serviceWorker?.register(scriptUrl('sw.js'))
  .then(() => navigator.serviceWorker.ready)
  .then((registration) => { serviceWorker = registration; })
  .catch(() => {}); // the app works without it, just not offline

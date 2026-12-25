import { calendarFile } from './calendar.js';
import { createDial } from './dial.js';
import { $, h, setText } from './dom.js';
import { createFormat } from './format.js';
import { METHODS, methodFor } from './methods.js';
import { loadCities, placeFromCity, placeFromFix, searchCities } from './places.js';
import { createPlayer } from './player.js';
import { addRecording, listRecordings, removeRecording } from './recordings.js';
import { ADJUSTABLE, ALERT_IDS, load, MAKKAH, MAX_ADJUST, save } from './storage.js';
import {
  dayIn, dayTimes, dueEvents, fridayFrom, isFriday, nextEvent, timeline,
} from './times.js';
import { BUILT_IN, chooseVoice } from './voices.js';

const NAMES = {
  fajr: 'الفجر', sunrise: 'الشروق', dhuhr: 'الظهر', asr: 'العصر', sunset: 'الغروب',
  maghrib: 'المغرب', isha: 'العشاء', jumuah: 'الجمعة',
};
const ROWS = ['fajr', 'sunrise', 'dhuhr', 'asr', 'sunset', 'maghrib', 'isha', 'jumuah'];
const ALERT_LABELS = { adhan: 'أذان', notify: 'إشعار فقط', off: 'صامت' };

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
let voices = [...BUILT_IN];
let format;
let today;
let events = [];
let lastCheck = new Date();
let lastMinute = -1;
let serviceWorker = null;
let wakeLock = null;

const place = () => settings.place ?? MAKKAH;
const voiceFor = (prayer) => chooseVoice(voices, settings.voice, prayer === 'fajr' ? 'fajr' : 'main');

function persist() {
  if (!save(settings)) setText($('sound-status'), 'المتصفح لا يسمح بحفظ الإعدادات، وستعود كما كانت عند إغلاق الصفحة.');
}

/* ---------- times ---------- */

function recompute(now = new Date()) {
  format = createFormat({ ...settings, place: place() });
  today = dayTimes(place(), settings, dayIn(now, place().tz));
  events = timeline(place(), settings, now);
  dial.draw(today, NAMES);
  setText($('place-name'), place().name);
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
    if (id === 'jumuah') note = friday ? 'اليوم' : format.shortDay(at);
    if (id === 'dhuhr' && friday) note = 'اليوم أذان الجمعة';
    const isNext = next?.id === id && next.at.getTime() === at.getTime();
    return h(
      'li',
      { class: isNext ? 'is-next' : null, 'aria-current': isNext ? 'true' : null },
      h('h3', {}, NAMES[id]),
      h('time', { datetime: at.toISOString() }, format.clock(at)),
      h('p', { class: 'note' }, note),
      ALERT_IDS.includes(id) ? alertSelect(id) : null,
    );
  }));
}

function alertSelect(id) {
  const select = h(
    'select',
    { id: `alert-${id}`, 'aria-label': `تنبيه ${NAMES[id]}` },
    ...Object.entries(ALERT_LABELS).map(([value, label]) => h('option', { value }, label)),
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
    setText($('next-name'), NAMES[next.id]);
    setText($('next-time'), format.clock(next.at));
    setText($('next-left'), `بعد ${format.left(next.at - now)}`);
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
    document.title = next ? `${NAMES[next.id]} ${format.clock(next.at)}، ميقات` : 'ميقات: أوقات الأذان';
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
  const title = `حان الآن أذان ${NAMES[event.id]}`;
  showNow(title);
  notify(title, event);
  if (mode !== 'adhan' || !settings.sound || !player.unlocked || !(await claim(event))) return;
  const options = { volume: settings.volume, title };
  try {
    await player.play(voiceFor(event.id), options);
  } catch {
    await player.play(BUILT_IN.find((v) => v.id === 'tone'), options).catch(renderSound);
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
    body: `${format.clock(event.at)}، ${place().name}`,
    tag: `miqat-${event.id}`, lang: 'ar', dir: 'rtl', icon: 'icons/icon-192.png',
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
  setText($('open-places'), settings.place ? 'تغيير المدينة' : 'تحديد مدينتي');
  setText($('arm'), working ? 'إيقاف الأذان' : on ? 'متابعة الأذان' : 'تشغيل الأذان');
  $('arm').classList.toggle('primary', !working);
  let status = settings.place ? 'اضغط مرة واحدة ليسمح المتصفح بالصوت.' : '';
  if (working) status = 'الأذان يعمل. أبقِ هذه الصفحة مفتوحة.';
  else if (on) status = 'المتصفح ينتظر ضغطة منك ليعود الصوت.';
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
      setText($('sound-status'), 'منع المتصفح الصوت. اسمح بالصوت لهذا الموقع من إعدادات المتصفح ثم أعد المحاولة.');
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
    setText(button, active ? 'إيقاف' : 'استماع');
    button.setAttribute('aria-pressed', String(active));
  }
}

function prepareChosen() {
  for (const prayer of ['fajr', 'dhuhr']) player.prepare(voiceFor(prayer)).catch(() => {});
}

function renderVoices() {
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
    const listen = h('button', { type: 'button', class: 'button', 'data-play': voice.id, 'aria-pressed': 'false', 'aria-label': `استماع: ${voice.name}` }, 'استماع');
    listen.addEventListener('click', () => {
      if (player.playing === voice.id) player.stop();
      else {
        player.play(voice, { volume: settings.volume, title: voice.name })
          .catch(() => setText($('import-status'), `تعذّر تشغيل «${voice.name}». تحقّق من اتصالك ثم أعد المحاولة.`));
      }
    });
    let remove = null;
    if (voice.own) {
      remove = h('button', { type: 'button', class: 'button', 'aria-label': `حذف ${voice.name}` }, 'حذف');
      remove.addEventListener('click', async () => {
        if (player.playing === voice.id) player.stop();
        await removeRecording(voice.id).catch(() => {});
        player.forget(voice.id);
        setText($('import-status'), `حُذف «${voice.name}».`);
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
        { class: 'voice-pick', role: 'group', 'aria-label': `استعمال ${voice.name}` },
        voice.fajr ? null : pick(voice, 'main', 'لبقية الصلوات'),
        pick(voice, 'fajr', 'للفجر'),
      ),
    );
  }));
  renderPlaying();
}

async function refreshVoices() {
  const own = await listRecordings().catch(() => []);
  voices = [...BUILT_IN, ...own];
  renderVoices();
  prepareChosen();
}

async function importRecording(input) {
  const [file] = input.files;
  input.value = '';
  if (!file) return;
  setText($('import-status'), 'جارٍ فحص الملف…');
  try {
    const id = await addRecording(file);
    settings.voice.main = id;
    persist();
    await refreshVoices();
    setText($('import-status'), `أُضيف «${voices.find((v) => v.id === id).name}» واختير لبقية الصلوات.`);
  } catch (error) {
    setText($('import-status'), error.message);
  }
}

/* ---------- places ---------- */

const countryName = new Intl.DisplayNames(['ar'], { type: 'region' });
let cities = null;

async function openPlaces() {
  if (!$('places').open) $('places').showModal();
  if (cities) return;
  setText($('results-status'), 'جارٍ تحميل قائمة المدن…');
  try {
    cities = await loadCities();
  } catch {
    setText($('results-status'), 'تعذّر تحميل قائمة المدن. تحقّق من اتصالك، ثم أغلق هذه النافذة وافتحها من جديد.');
    return;
  }
  if ($('country').options.length === 1) {
    const codes = [...new Set(cities.map((c) => c.country))]
      .map((code) => [code, countryName.of(code)])
      .sort((a, b) => a[1].localeCompare(b[1], 'ar'));
    $('country').append(...codes.map(([value, label]) => h('option', { value }, label)));
  }
  renderResults();
}

function renderResults() {
  if (!cities) return;
  const country = $('country').value;
  const text = $('city').value;
  const found = searchCities(cities, text, { country });
  $('results').replaceChildren(...found.map((city) => {
    const button = h(
      'button',
      { type: 'button' },
      h('span', { class: 'city' }, city.name),
      h('span', { class: 'region' }, city.name === city.english ? countryName.of(city.country) : `${countryName.of(city.country)}، ${city.english}`),
    );
    button.addEventListener('click', () => setPlace(placeFromCity(city)));
    return h('li', {}, button);
  }));
  let status = '';
  if (!text.trim() && !country) status = 'اكتب اسم المدينة بالعربية أو بالأحرف اللاتينية، أو اختر البلد.';
  else if (!found.length) status = 'لا توجد مدينة بهذا الاسم. جرّب كتابة أخرى أو اختر أقرب مدينة كبيرة.';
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
    setText(status, 'هذا المتصفح لا يحدّد الموقع. اختر مدينتك من القائمة.');
    return;
  }
  setText(status, 'جارٍ تحديد موقعك…');
  navigator.geolocation.getCurrentPosition(async ({ coords }) => {
    try {
      const fix = { lat: coords.latitude, lon: coords.longitude };
      const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
      setPlace(placeFromFix(await loadCities(), fix, zone));
      setText(status, '');
    } catch {
      setText(status, 'عُرف موقعك، لكن تعذّر تحميل قائمة المدن. تحقّق من اتصالك ثم أعد المحاولة.');
    }
  }, (error) => {
    setText(status, error.code === error.PERMISSION_DENIED
      ? 'لم يُسمح بتحديد الموقع. اختر مدينتك من القائمة، أو اسمح بالموقع من إعدادات المتصفح.'
      : 'تعذّر تحديد الموقع. اختر مدينتك من القائمة.');
  }, { enableHighAccuracy: false, timeout: 15_000, maximumAge: 600_000 });
}

/* ---------- settings ---------- */

function renderSettings() {
  $('method').replaceChildren(
    h('option', { value: 'auto' }, 'حسب البلد'),
    ...Object.entries(METHODS).map(([id, { label }]) => h('option', { value: id }, label)),
  );
  $('method').value = settings.method;
  renderMethod();
  $('madhab').value = settings.madhab;
  $('digits').value = settings.digits;
  $('hour12').value = settings.hour12 ? '12' : '24';
  $('awake').checked = settings.keepAwake;
  $('volume').value = Math.round(settings.volume * 100);
  $(`jumuah-${settings.jumuah.mode}`).checked = true;
  $('jumuah-time').value = settings.jumuah.time;
  $('jumuah-time').disabled = settings.jumuah.mode !== 'fixed';

  $('adjust').replaceChildren(...ADJUSTABLE.map((id) => {
    const output = h('output', { id: `adjust-${id}`, dir: 'ltr' }, format.signed(settings.adjust[id]));
    const step = (by, label) => {
      const button = h('button', { type: 'button', class: 'button', 'aria-label': `${label} ${NAMES[id]} دقيقة` }, by > 0 ? '+' : '−');
      button.addEventListener('click', () => {
        const value = Math.max(-MAX_ADJUST, Math.min(MAX_ADJUST, settings.adjust[id] + by));
        settings.adjust[id] = value;
        setText(output, format.signed(value));
        persist();
        recompute();
      });
      return button;
    };
    return h('div', { class: 'stepper', role: 'group', 'aria-label': NAMES[id] }, h('span', {}, NAMES[id]), step(-1, 'إنقاص'), output, step(1, 'زيادة'));
  }));
}

function renderMethod() {
  setText($('method-now'), settings.method === 'auto'
    ? `المستعملة الآن: ${METHODS[methodFor(place().country)].label}` : '');
}

function readSettings(event) {
  if (event.target.id === 'jumuah-time' && !$('jumuah-time').validity.valid) return;
  settings.method = $('method').value;
  settings.madhab = $('madhab').value;
  settings.digits = $('digits').value;
  settings.hour12 = $('hour12').value === '12';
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
  const text = calendarFile(place(), settings, NAMES, new Date());
  const url = URL.createObjectURL(new Blob([text], { type: 'text/calendar;charset=utf-8' }));
  h('a', { href: url, download: 'miqat.ics' }).click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  setText($('calendar-status'), 'نُزّل الملف. افتحه ليضيف الأوقات إلى تقويمك، وأعد التنزيل بعد ثلاثين يوماً.');
}

/* ---------- start ---------- */

function renderCredits() {
  for (const { name, credit } of BUILT_IN) {
    if (!credit) continue;
    $('credits').append(h('li', {}, `${name}: `, h('a', { href: credit.url, rel: 'noopener noreferrer', dir: 'ltr' }, credit.text)));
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

recompute();
renderSettings();
renderVoices();
renderSound();
renderCredits();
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

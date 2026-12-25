import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { BUILT_IN } from '../../public/js/voices.js';
import { publicFile } from '../helpers.mjs';
import {
  DAMASCUS, newContext, open, stored, URL_,
} from './browser.mjs';

// Damascus, Saturday 26 December 2026: Maghrib is at 17:34, 14:34 UTC.
const BEFORE_MAGHRIB = '2026-12-26T14:33:56Z';
const plays = (page) => page.evaluate(() => window.played.length);

test('a first visit shows Makkah and asks for a city; the choice survives a reload', async () => {
  const page = await open();
  assert.equal(await page.textContent('#place-name'), 'مكة المكرمة');
  assert.ok(await page.isVisible('#first-run'));
  assert.ok(await page.isHidden('#arm'), 'no adhan before a city is chosen');
  await page.click('#open-places');
  await page.fill('#city', 'دمشق');
  await page.click('#results button >> nth=0');
  assert.ok(await page.isHidden('#places'));
  assert.equal(await page.textContent('#place-name'), 'دمشق');
  await page.reload();
  assert.equal(await page.textContent('#place-name'), 'دمشق');
  assert.ok(await page.isHidden('#first-run'));
  assert.deepEqual(await page.locator('#times h3').allTextContents(), ['الفجر', 'الشروق', 'الظهر', 'العصر', 'الغروب', 'المغرب', 'العشاء', 'الجمعة']);
  assert.deepEqual(page.problems, []);
  await page.context().close();
});

test('a country lists its cities, and an unknown name gets advice', async () => {
  const page = await open();
  await page.click('#open-places');
  await page.selectOption('#country', { label: 'سوريا' });
  assert.ok((await page.locator('#results .city').allTextContents()).includes('حلب'));
  await page.fill('#city', 'qqqqq');
  assert.match(await page.textContent('#results-status'), /لا توجد مدينة/);
  await page.keyboard.press('Escape'); // the first press empties the box, as in any search box
  await page.keyboard.press('Escape');
  assert.ok(await page.isHidden('#places'));
  await page.context().close();
});

test('the device location sets the city; a refusal says what to do instead', async () => {
  const allowed = await open({ geolocation: { latitude: 33.5138073, longitude: 36.2765279 }, permissions: ['geolocation'] });
  await allowed.click('#open-places');
  await allowed.click('#locate');
  await allowed.waitForFunction(() => document.getElementById('place-name').textContent === 'دمشق');
  const { place } = await stored(allowed);
  assert.deepEqual([place.lat, place.lon, place.tz], [33.51, 36.28, 'Asia/Damascus'], 'position is kept only roughly');
  await allowed.context().close();

  const refused = await open({ permissions: [] });
  await refused.click('#open-places');
  await refused.click('#locate');
  await refused.waitForFunction(() => /لم يُسمح/.test(document.getElementById('locate-status').textContent));
  await refused.context().close();
});

test('the adhan sounds at the minute, once, and can be stopped', async () => {
  const page = await open({ settings: { place: DAMASCUS }, now: BEFORE_MAGHRIB });
  assert.equal(await page.textContent('#next-name'), 'المغرب');
  await page.click('#arm');
  await page.waitForFunction(() => /يعمل/.test(document.getElementById('sound-status').textContent));
  assert.equal(await plays(page), 0);
  await page.waitForSelector('#now-playing:not([hidden])', { timeout: 10_000 });
  assert.match(await page.textContent('#now-text'), /أذان المغرب/);
  await page.waitForSelector('#stop:not([hidden])');
  await page.waitForTimeout(2500);
  assert.equal(await plays(page), 1);
  assert.equal(await page.textContent('#next-name'), 'العشاء');
  await page.click('#stop');
  assert.ok(await page.isHidden('#now-playing'));
  assert.deepEqual(page.problems, []);
  await page.context().close();
});

test('every voice that ships plays in the browser, and stops', async () => {
  const page = await open({ settings: { place: DAMASCUS } });
  const buttons = page.locator('#voices [data-play]');
  assert.equal(await buttons.count(), BUILT_IN.length);
  for (const [i, { id }] of BUILT_IN.entries()) {
    const before = await plays(page);
    await buttons.nth(i).click();
    await page.waitForFunction((n) => window.played.length === n + 1, before);
    await page.waitForTimeout(300);
    assert.equal(await buttons.nth(i).getAttribute('aria-pressed'), 'true', `${id} did not start`);
    await buttons.nth(i).click();
    assert.equal(await buttons.nth(i).getAttribute('aria-pressed'), 'false', id);
  }
  assert.deepEqual(page.problems, []);
  await page.context().close();
});

test('with browser storage blocked, the app still works for this visit', async () => {
  const context = await newContext({ serviceWorkers: 'block' });
  await context.addInitScript(() => {
    for (const name of ['localStorage', 'indexedDB']) {
      Object.defineProperty(window, name, { get() { throw new DOMException('blocked', 'SecurityError'); } });
    }
  });
  const page = await context.newPage();
  const problems = [];
  page.on('pageerror', (e) => problems.push(e.message));
  await page.goto(URL_);
  await page.waitForFunction(() => document.documentElement.classList.contains('ready'));
  await page.click('#open-places');
  await page.fill('#city', 'حلب');
  await page.click('#results button >> nth=0');
  assert.equal(await page.textContent('#place-name'), 'حلب');
  await page.click('#arm');
  await page.waitForFunction(() => /يعمل/.test(document.getElementById('sound-status').textContent));
  assert.deepEqual(problems, []);
  await context.close();
});

test('two open tabs sound the adhan once', async () => {
  const context = await newContext({ serviceWorkers: 'block' });
  const settings = { place: DAMASCUS };
  const pages = [];
  for (let i = 0; i < 2; i += 1) {
    const page = await open({ context, settings, now: '2026-12-26T14:33:52Z' });
    await page.click('#arm'); // in the second tab the sound is already on, waiting for a tap
    await page.waitForFunction(() => /يعمل/.test(document.getElementById('sound-status').textContent));
    pages.push(page);
  }
  await Promise.all(pages.map((p) => p.waitForSelector('#now-playing:not([hidden])', { timeout: 15_000 })));
  await pages[0].waitForTimeout(3000);
  assert.equal(await plays(pages[0]) + await plays(pages[1]), 1);
  await context.close();
});

test('after a reload, one tap on the button or anywhere brings the adhan back', async () => {
  for (const target of ['#arm', '#times-title']) {
    const page = await open({ settings: { place: DAMASCUS, sound: true } });
    assert.equal(await page.textContent('#arm'), 'متابعة الأذان');
    await page.click(target);
    await page.waitForFunction(() => /يعمل/.test(document.getElementById('sound-status').textContent));
    await page.waitForTimeout(300);
    assert.equal(await page.textContent('#arm'), 'إيقاف الأذان', target);
    assert.equal((await stored(page)).sound, true);
    await page.context().close();
  }
});

test('a silenced prayer stays silent', async () => {
  const page = await open({ settings: { place: DAMASCUS }, now: BEFORE_MAGHRIB });
  await page.selectOption('#alert-maghrib', 'off');
  await page.click('#arm');
  await page.waitForFunction(() => document.getElementById('next-name').textContent === 'العشاء', null, { timeout: 10_000 });
  await page.waitForTimeout(1500);
  assert.ok(await page.isHidden('#now-playing'));
  assert.equal(await plays(page), 0);
  await page.context().close();
});

test('on Friday the call is for Jumu\'ah, at the time the mosque sets', async () => {
  const page = await open({ settings: { place: DAMASCUS }, now: '2026-12-25T08:00:00Z' });
  assert.equal(await page.textContent('#next-name'), 'الجمعة');
  await page.check('#jumuah-fixed');
  await page.fill('#jumuah-time', '12:50');
  await page.selectOption('#digits', 'latn');
  assert.match(await page.textContent('#next-time'), /^12:50/);
  assert.match(await page.locator('#times li').last().textContent(), /الجمعة12:50.*اليوم/);
  await page.selectOption('#hour12', '24');
  assert.match(await page.locator('#times li time').nth(4).textContent(), /^17:33$/);
  await page.context().close();
});

test('method and manual minutes change the times shown', async () => {
  const page = await open({ settings: { place: DAMASCUS, digits: 'latn', hour12: false }, now: '2026-12-26T06:00:00Z' });
  const isha = () => page.locator('#times time').nth(6).textContent();
  assert.equal(await isha(), '19:00');
  await page.click('[aria-label="زيادة العشاء دقيقة"]');
  assert.equal(await isha(), '19:01');
  assert.equal((await page.textContent('#adjust-isha')).replace(/\u200e/g, ''), '+1');
  await page.selectOption('#method', 'makkah');
  assert.equal(await isha(), '19:05');
  await page.context().close();
});

test('a recording from the device is checked, kept, chosen and removable', async () => {
  const page = await open({ settings: { place: DAMASCUS } });
  const send = (name, buffer) => page.setInputFiles('#import', { name, mimeType: 'audio/mpeg', buffer });
  const says = (pattern) => page.waitForFunction((p) => new RegExp(p).test(document.getElementById('import-status').textContent), pattern);

  await send('song.mp3', Buffer.from('<html><script>alert(1)</script></html>'.repeat(4)));
  await says('ليس ملفاً صوتياً');
  await send('broken.mp3', Buffer.concat([Buffer.from('ID3'), Buffer.alloc(4000, 7)]));
  await says('لم يستطع المتصفح');
  await send('huge.mp3', Buffer.alloc(15 * 1024 * 1024 + 1));
  await says('أكبر من');
  assert.equal(await page.locator('#voices li').filter({ hasText: 'من جهازك' }).count(), 0);

  await send('أذان جدي.mp3', readFileSync(publicFile('audio/tone.mp3')));
  await says('أُضيف «أذان جدي»');
  await page.reload();
  const row = page.locator('#voices li').filter({ hasText: 'أذان جدي' });
  await row.waitFor();
  assert.ok(await row.locator('input[name=voice-main]').isChecked());
  await row.getByText('استماع', { exact: true }).click();
  await page.waitForFunction(() => window.played.length === 1);
  await row.getByText('حذف').click();
  await row.waitFor({ state: 'detached' });
  assert.deepEqual(page.problems, []);
  await page.context().close();
});

test('the calendar file downloads', async () => {
  const page = await open({ settings: { place: DAMASCUS } });
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('#calendar')]);
  assert.equal(download.suggestedFilename(), 'miqat.ics');
  assert.match(readFileSync(await download.path(), 'utf8'), /^BEGIN:VCALENDAR\r\n[\s\S]*SUMMARY:أذان الفجر/);
  await page.context().close();
});

test('it opens and works with no connection after the first visit', async () => {
  const context = await newContext();
  const page = await open({ context, settings: { place: DAMASCUS } });
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload(); // the second visit is answered by the offline copy
  await page.waitForFunction(() => document.documentElement.classList.contains('ready'));
  await context.setOffline(true);
  await page.goto(`${URL_}?from=homescreen`);
  await page.waitForFunction(() => document.documentElement.classList.contains('ready'));
  assert.equal(await page.textContent('#place-name'), 'دمشق');
  await page.click('#open-places');
  await page.fill('#city', 'berlin');
  await page.click('#results button >> nth=0');
  assert.equal(await page.textContent('#place-name'), 'برلين');
  await context.close();
});

test('it fits phones, tablets, laptops and large screens, with targets big enough to tap', async () => {
  for (const [width, height] of [[320, 568], [390, 844], [844, 390], [768, 1024], [1024, 768], [1366, 768], [1920, 1080], [2560, 1440]]) {
    const page = await open({ settings: { place: DAMASCUS }, viewport: { width, height }, hasTouch: width < 1100 });
    const report = await page.evaluate(() => ({
      overflow: document.documentElement.scrollWidth - innerWidth,
      small: [...document.querySelectorAll('button, select, input:not([type=radio], [type=checkbox], [type=file]), .check, summary')]
        .filter((e) => e.checkVisibility() && !e.closest('dialog'))
        .filter((e) => e.getBoundingClientRect().height < 43.5).map((e) => e.outerHTML.slice(0, 80)),
      cut: [...document.querySelectorAll('h1,h2,h3,time,button,label,p')]
        .filter((e) => e.checkVisibility() && !e.closest('dialog') && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline')
        .map((e) => e.textContent.slice(0, 40)),
    }));
    assert.deepEqual(report, { overflow: 0, small: [], cut: [] }, `${width}x${height}`);
    await page.context().close();
  }
});

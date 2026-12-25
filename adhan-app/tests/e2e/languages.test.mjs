import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { LANGUAGES } from '../../public/js/i18n.js';
import { publicFile } from '../helpers.mjs';
import {
  closeSheet, DAMASCUS, open, openSheet, SHEETS, stored,
} from './browser.mjs';

const texts = Object.fromEntries(Object.keys(LANGUAGES).map((id) => [
  id, JSON.parse(readFileSync(publicFile(`i18n/${id}.json`), 'utf8'))]));
const SETTINGS = { place: { ...DAMASCUS, latin: 'Damascus' } };

/** Everything a person can read or hear on the page, except language and muezzin names. */
const readable = (page) => page.evaluate(() => {
  const copy = [document.title];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const node = walker.currentNode;
    if (!node.parentElement.closest('#lang, #digits, noscript, script')) copy.push(node.textContent.trim());
  }
  for (const e of document.querySelectorAll('[aria-label], [placeholder]')) copy.push(e.getAttribute('aria-label') ?? e.placeholder);
  return copy.filter(Boolean);
});

test('the page opens in the language of the device', async () => {
  for (const [locale, id] of [['ar-SY', 'ar'], ['en-GB', 'en'], ['tr-TR', 'tr'], ['fr-CA', 'fr'], ['de-DE', 'de'], ['ur-PK', 'ur'], ['id-ID', 'id'], ['ja-JP', 'en']]) {
    const page = await open({ settings: SETTINGS, locale, now: '2026-12-26T14:00:00Z' });
    const { lang, dir } = await page.evaluate(() => ({ lang: document.documentElement.lang, dir: document.documentElement.dir }));
    assert.deepEqual([lang, dir], [id, LANGUAGES[id].dir]);
    assert.equal(await page.inputValue('#lang'), id);
    assert.equal(await page.textContent('#next-name'), texts[id]['prayer.maghrib']);
    assert.equal(await page.textContent('#place-name'), id === 'ar' ? 'دمشق' : 'Damascus');
    assert.equal((await stored(page)).lang ?? '', '', 'the device keeps deciding until the person chooses');
    const copy = await readable(page);
    assert.ok(copy.length > 120);
    // A text without a translation would show its key, and Arabic must not remain elsewhere.
    assert.deepEqual(copy.filter((text) => text in texts.ar), [], id);
    if (LANGUAGES[id].dir === 'ltr') {
      assert.deepEqual(copy.filter((text) => /[\u0600-\u06ff]/.test(text) && text !== texts[id]['city.example']), [], id);
    }
    assert.deepEqual(page.problems, []);
    await page.context().close();
  }
});

test('a chosen language changes everything at once and is remembered', async () => {
  const page = await open({ settings: SETTINGS, now: '2026-12-26T14:00:00Z' });
  await page.click('#open-places');
  await page.selectOption('#country', 'SY');
  assert.match(await page.textContent('#results'), /حلب/);
  await page.click('#close-places');
  await page.selectOption('#lang', 'de');
  await page.waitForFunction(() => document.documentElement.lang === 'de');
  assert.deepEqual(await page.locator('#times h3').allTextContents(), ['fajr', 'sunrise', 'dhuhr', 'asr', 'sunset', 'maghrib', 'isha', 'jumuah'].map((p) => texts.de[`prayer.${p}`]));
  assert.match(await page.textContent('#dates'), /26\. Dezember 2026/);
  assert.equal(await page.textContent('#next-time'), '17:34');
  assert.match(await page.title(), /17:34/);
  await openSheet(page, 'settings-sheet');
  assert.ok(await page.isHidden('#digits-field'));
  await closeSheet(page);
  await page.click('#open-places');
  assert.equal(await page.inputValue('#country'), 'SY');
  assert.match(await page.textContent('#results'), /Aleppo.*Syrien/);
  await page.click('#close-places');
  await page.reload();
  await page.waitForFunction(() => document.documentElement.classList.contains('ready'));
  assert.equal(await page.evaluate(() => document.documentElement.lang), 'de');
  assert.equal((await stored(page)).lang, 'de');

  // The clock stays as the language has it until the person changes it.
  await openSheet(page, 'settings-sheet');
  await page.selectOption('#madhab', 'hanafi');
  assert.equal((await stored(page)).hour12, null);
  await page.selectOption('#hour12', '12');
  assert.match(await page.textContent('#next-time'), /^5:34/);
  assert.deepEqual(page.problems, []);
  await page.context().close();
});

test('a language that cannot load leaves the page as it was', async () => {
  const page = await open({ settings: SETTINGS });
  await page.route('**/i18n/fr.json', (route) => route.abort());
  await page.selectOption('#lang', 'fr');
  await page.waitForFunction(() => document.getElementById('lang').value === 'ar');
  assert.equal(await page.evaluate(() => document.documentElement.lang), 'ar');
  assert.equal(await page.textContent('#times-title'), texts.ar['times.title']);
  assert.deepEqual(page.problems, []);
  await page.context().close();
});

test('changing the language does not interrupt the adhan', async () => {
  const page = await open({ settings: SETTINGS, now: '2026-12-26T14:33:56Z' });
  await page.click('#arm');
  await page.waitForSelector('#stop:not([hidden])', { timeout: 15_000 });
  await page.selectOption('#lang', 'en');
  await page.waitForFunction(() => document.documentElement.lang === 'en');
  await page.waitForTimeout(1500);
  assert.ok(await page.isVisible('#stop'));
  assert.equal(await page.textContent('#arm'), texts.en['sound.stop']);
  assert.equal(await page.evaluate(() => window.played.length), 1);
  await page.context().close();
});

test('every language fits small phones, tablets and laptops', async () => {
  for (const [width, height] of [[320, 568], [390, 844], [768, 1024], [1024, 768], [1280, 800]]) {
    const page = await open({ settings: SETTINGS, viewport: { width, height } });
    for (const id of Object.keys(LANGUAGES)) {
      await page.selectOption('#lang', id);
      await page.waitForFunction((lang) => document.documentElement.lang === lang, id);
      await page.evaluate(() => document.fonts.ready);
      const names = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha', 'jumuah'].map((p) => texts[id][`prayer.${p}`]);
      const report = await page.evaluate((prayers) => ({
        // Any prayer can be the next one, whatever the hour of this test.
        next: prayers.filter((name) => {
          const node = document.getElementById('next-name');
          node.textContent = name;
          return node.scrollWidth > node.clientWidth + 1;
        }),
        overflow: document.documentElement.scrollWidth - innerWidth,
        // A name on the dial or the compass must not touch the edge of the screen.
        outside: [...document.querySelectorAll('#dial text, #compass text')].filter((e) => {
          const { left, right } = e.getBoundingClientRect();
          return left < 4 || right > innerWidth - 4;
        }).map((e) => e.textContent),
        cut: [...document.querySelectorAll('h1,h2,h3,time,button,label,p,span,legend')]
          .filter((e) => e.checkVisibility() && !e.closest('dialog') && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline')
          .map((e) => e.textContent.slice(0, 40)),
      }), names);
      assert.deepEqual(report, { next: [], overflow: 0, outside: [], cut: [] }, `${id} ${width}x${height}`);
      if (width > 390) continue;
      for (const sheet of SHEETS) {
        await openSheet(page, sheet);
        const inside = await page.evaluate((name) => {
          const box = document.getElementById(name);
          const table = document.querySelector('.days');
          return {
            overflow: box.scrollWidth - box.clientWidth,
            days: innerWidth >= 390 && name === 'days-sheet' ? table.scrollWidth - table.clientWidth : 0,
            cut: [...box.querySelectorAll('h2,h3,button,label,p,span,legend')]
              .filter((e) => e.checkVisibility() && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline')
              .map((e) => e.textContent.slice(0, 40)),
          };
        }, sheet);
        assert.deepEqual(inside, { overflow: 0, days: 0, cut: [] }, `${id} ${width} ${sheet}`);
        await closeSheet(page);
      }
    }
    await page.context().close();
  }
});

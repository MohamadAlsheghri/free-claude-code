// What a person meets outside a quiet test: slow connections, keyboards and remotes, a new release,
// and a page left open for a week.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { appendFileSync, cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, sep } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { defaults } from '../../public/js/storage.js';
import { dayTimes } from '../../public/js/times.js';
import { start } from '../../server.mjs';
import { publicFile } from '../helpers.mjs';
import {
  BEFORE_MAGHRIB, DAMASCUS, newContext, open, openSheet, stored,
} from './browser.mjs';

const pressed = (page) => page.locator('#voices-main [aria-pressed=true]').evaluateAll((all) => all.map((b) => b.dataset.play));

test('on a slow connection the last voice asked for is the one that sounds, and it can be called off', async () => {
  const context = await newContext({ serviceWorkers: 'block' });
  const slow = {};
  await context.route('**/audio/{doha,adam}.mp3', async (route) => {
    await new Promise((go) => { slow[new URL(route.request().url()).pathname] = go; });
    await route.continue();
  });
  const page = await open({ context, settings: { place: DAMASCUS } });
  await openSheet(page, 'voices-sheet');
  await page.click('#voices-main [data-play=doha]');
  assert.deepEqual(await pressed(page), ['doha'], 'the tap is answered at once');
  await page.click('#voices-main [data-play=madinah]');
  await page.waitForFunction(() => window.played.length === 1);
  slow['/audio/doha.mp3']();
  await page.waitForTimeout(700);
  assert.deepEqual(await pressed(page), ['madinah'], 'the late one does not cut in');
  await page.click('#voices-main [data-play=adam]');
  await page.click('#voices-main [data-play=adam]');
  assert.deepEqual(await pressed(page), []);
  slow['/audio/adam.mp3']();
  await page.waitForTimeout(700);
  assert.deepEqual(await pressed(page), [], 'called off while loading');
  assert.equal(await page.evaluate(() => window.played.length), 1);
  assert.deepEqual(page.problems, []);
  await context.close();
});

test('with a keyboard or a remote, the first key brings the adhan back, and the button says what it does', async () => {
  const page = await open({ settings: { place: DAMASCUS, sound: true } });
  assert.equal(await page.textContent('#arm'), 'متابعة الأذان');
  await page.focus('[data-sheet=voices-sheet]');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.getElementById('arm').textContent === 'إيقاف الأذان');
  assert.equal((await stored(page)).sound, true);
  await page.context().close();

  const button = await open({ settings: { place: DAMASCUS, sound: true } });
  await button.focus('#arm');
  await button.keyboard.press('Enter');
  await button.waitForTimeout(500);
  assert.equal(await button.textContent('#arm'), 'إيقاف الأذان', 'the button itself does not undo it');
  await button.context().close();
});

test('if the chosen recording cannot be had, the tone sounds and can be stopped', async () => {
  const context = await newContext({ serviceWorkers: 'block' });
  await context.route('**/audio/madinah.mp3', (route) => route.abort());
  const page = await open({ context, settings: { place: DAMASCUS }, now: BEFORE_MAGHRIB });
  await page.click('#arm');
  await page.waitForFunction(() => window.played.length === 1, null, { timeout: 15_000 });
  assert.ok(await page.isVisible('#stop'));
  await page.click('#stop');
  assert.ok(await page.isHidden('#now-playing'));
  await context.close();
});

test('the adhan sounds without a connection after a single visit', async () => {
  const context = await newContext();
  const first = await open({ context, settings: { place: DAMASCUS } });
  await first.evaluate(() => navigator.serviceWorker.ready);
  await first.waitForFunction(async () => (await caches.match('audio/madinah.mp3')) && (await caches.match('audio/doha-fajr.mp3')) && (await caches.match('audio/tone.mp3')), null, { timeout: 10_000 });
  await first.close();
  await context.setOffline(true);
  const page = await open({ context });
  await openSheet(page, 'voices-sheet');
  await page.click('#voices-main [data-play=madinah]');
  await page.waitForFunction(() => window.played.length === 1);
  await context.close();
});

test('a new release is what the next visit shows, without cutting off anyone who is using the page', async () => {
  const root = join(mkdtempSync(join(tmpdir(), 'miqat-')), sep);
  cpSync(fileURLToPath(new URL('../../', import.meta.url)), root, { recursive: true, filter: (f) => !f.includes('node_modules') });
  const site = await start(0, join(root, 'public', sep));
  const url = `http://localhost:${site.address().port}/`;
  const context = await newContext();
  await context.addInitScript(() => { // the test's own scripts count as a touch to the browser
    let touched = false;
    window.addEventListener('pointerdown', () => { touched = true; }, true);
    Object.defineProperty(navigator, 'userActivation', { get: () => ({ hasBeenActive: touched }) });
  });
  const release = (mark) => {
    appendFileSync(join(root, 'public/js/dom.js'), `\nglobalThis.release = ${mark};\n`);
    execFileSync(process.execPath, [join(root, 'tools/stamp.mjs')]);
  };
  release(1);
  const page = await open({ context, url });
  await page.waitForFunction(() => navigator.serviceWorker.controller);
  release(2);
  await page.goto(url);
  await page.waitForFunction(() => globalThis.release === 2, null, { timeout: 10_000 });
  await page.waitForFunction(() => document.documentElement.classList.contains('ready'));

  await page.click('#times-title'); // now someone is here
  release(3);
  await page.evaluate(async () => (await navigator.serviceWorker.getRegistration()).update());
  await page.waitForTimeout(2500);
  assert.equal(await page.evaluate(() => globalThis.release), 2, 'left alone while in use');
  await context.close();
  site.close();
  site.closeAllConnections();
  rmSync(root, { recursive: true });
});

test('left open for eight days, it calls every prayer once, on time, with the right voice', async () => {
  const from = Date.parse('2026-12-23T21:00:30Z'); // midnight in Damascus, Thursday 24 December
  const context = await newContext({ serviceWorkers: 'block' });
  await context.addInitScript((time) => {
    const Real = Date;
    window.shift = time - Real.now();
    window.Date = class extends Real {
      constructor(...args) { super(...(args.length ? args : [Real.now() + window.shift])); }
      static now() { return Real.now() + window.shift; }
    };
  }, from);
  const page = await open({ context, settings: { place: DAMASCUS } });
  await page.click('#arm');
  await page.waitForFunction(() => /يعمل/.test(document.getElementById('sound-status').textContent));
  const calls = await page.evaluate(async () => {
    const heard = [];
    HTMLMediaElement.prototype.play = function play() {
      heard.push({ at: Date.now(), title: navigator.mediaSession.metadata.title, voice: navigator.mediaSession.metadata.artist });
      return Promise.resolve();
    };
    for (let minute = 0; minute < 8 * 1440; minute += 1) {
      window.shift += 60_000;
      const before = heard.length;
      document.dispatchEvent(new Event('visibilitychange'));
      if (!document.getElementById('now-playing').hidden) {
        for (let i = 0; heard.length === before && i < 200; i += 1) await new Promise((go) => { setTimeout(go, 5); });
        await new Promise((go) => { setTimeout(go); });
        document.getElementById('stop').click();
      }
    }
    return heard;
  });
  const wanted = [];
  for (let day = 24; day < 32; day += 1) {
    const ymd = { year: 2026, month: 12, day };
    const times = dayTimes(DAMASCUS, defaults(), ymd);
    for (const id of ['fajr', day === 25 ? 'jumuah' : 'dhuhr', 'asr', 'maghrib', 'isha']) wanted.push([id, times[id].getTime()]);
  }
  assert.equal(calls.length, wanted.length);
  const names = { fajr: 'الفجر', dhuhr: 'الظهر', jumuah: 'الجمعة', asr: 'العصر', maghrib: 'المغرب', isha: 'العشاء' };
  calls.forEach((call, i) => {
    const [id, at] = wanted[i];
    assert.ok(call.title.includes(names[id]), `${i}: ${call.title}, not ${id}`);
    assert.ok(call.at >= at && call.at - at < 61_000, `${call.title} is ${(call.at - at) / 1000} s late`);
    assert.equal(call.voice, id === 'fajr' ? 'الدوحة، الفجر' : 'المسجد النبوي');
  });
  assert.deepEqual(page.problems, []);
  await context.close();
});

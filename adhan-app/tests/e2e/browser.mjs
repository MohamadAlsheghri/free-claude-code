// Shared set-up for the browser tests: a server, a browser, and a page at a chosen moment.
import { createRequire } from 'node:module';
import { after } from 'node:test';
import { start } from '../../server.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');

export const DAMASCUS = { name: 'دمشق', country: 'SY', lat: 33.51, lon: 36.29, tz: 'Asia/Damascus' };
// Damascus, Saturday 26 December 2026: Maghrib is at 17:34, 14:34 UTC.
export const BEFORE_MAGHRIB = '2026-12-26T14:33:56Z';
export const server = await start();
export const URL_ = `http://localhost:${server.address().port}/`;
export const browser = await chromium.launch({ args: ['--autoplay-policy=user-gesture-required'] });
after(async () => {
  await browser.close();
  server.close();
  server.closeAllConnections();
});

/** A browser window whose device language is Syrian Arabic unless a test says otherwise. It asks for
 *  less motion, so that sheets open at once; the motion has a test of its own. */
export const newContext = (options) => browser.newContext({ locale: 'ar-SY', reducedMotion: 'reduce', ...options });

export const SHEETS = ['voices-sheet', 'days-sheet', 'settings-sheet', 'closed-sheet', 'about-sheet'];
export const openSheet = (page, id) => page.click(`[data-sheet=${id}]`);
export async function closeSheet(page) {
  await page.click('dialog[open] .close');
  await page.waitForFunction(() => !document.querySelector('dialog[open]'));
}

/** Open the app. `settings` is written to storage first, once; `now` sets a running clock. */
export async function open({ settings, now, context: given, url = URL_, ...options } = {}) {
  const context = given ?? await newContext({
    viewport: { width: 1280, height: 900 }, serviceWorkers: 'block', ...options,
  });
  const page = await context.newPage();
  page.problems = [];
  page.on('pageerror', (e) => page.problems.push(e.message));
  if (now) await page.clock.install({ time: new Date(now) });
  await page.addInitScript((value) => {
    window.played = [];
    const sounds = new Set(); // anything larger than the silent clip that unlocks sound
    const create = URL.createObjectURL;
    URL.createObjectURL = (blob) => {
      const made = create.call(URL, blob);
      if (blob.size > 5000) sounds.add(made);
      return made;
    };
    const { play } = HTMLMediaElement.prototype;
    HTMLMediaElement.prototype.play = function record() {
      if (sounds.has(this.src)) window.played.push(this.src);
      return play.call(this);
    };
    if (value && !localStorage.getItem('miqat.settings')) localStorage.setItem('miqat.settings', value);
  }, settings ? JSON.stringify(settings) : null);
  await page.goto(url);
  await page.waitForFunction(() => document.documentElement.classList.contains('ready'));
  return page;
}

export const stored = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('miqat.settings')));

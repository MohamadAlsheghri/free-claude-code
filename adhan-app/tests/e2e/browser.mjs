// Shared set-up for the browser tests: a server, a browser, and a page at a chosen moment.
import { createRequire } from 'node:module';
import { after } from 'node:test';
import { start } from '../../server.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');

export const DAMASCUS = { name: 'دمشق', country: 'SY', lat: 33.51, lon: 36.29, tz: 'Asia/Damascus' };
export const server = await start();
export const URL_ = `http://localhost:${server.address().port}/`;
export const browser = await chromium.launch({ args: ['--autoplay-policy=user-gesture-required'] });
after(async () => {
  await browser.close();
  server.close();
  server.closeAllConnections();
});

/** Open the app. `settings` is written to storage first, once; `now` sets a running clock. */
export async function open({ settings, now, context: given, url = URL_, ...options } = {}) {
  const context = given ?? await browser.newContext({
    viewport: { width: 1280, height: 900 }, serviceWorkers: 'block', ...options,
  });
  const page = await context.newPage();
  page.problems = [];
  page.on('pageerror', (e) => page.problems.push(e.message));
  if (now) await page.clock.install({ time: new Date(now) });
  await page.addInitScript((value) => {
    window.played = [];
    const { play } = HTMLMediaElement.prototype;
    HTMLMediaElement.prototype.play = function record() {
      if (this.src.startsWith('blob:')) window.played.push(this.src);
      return play.call(this);
    };
    if (value && !localStorage.getItem('miqat.settings')) localStorage.setItem('miqat.settings', value);
  }, settings ? JSON.stringify(settings) : null);
  await page.goto(url);
  await page.waitForFunction(() => document.getElementById('next-name').textContent);
  return page;
}

export const stored = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('miqat.settings')));

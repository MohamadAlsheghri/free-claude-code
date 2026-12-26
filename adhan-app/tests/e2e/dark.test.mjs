// The adhan with the screen off: one long sound with the calls in it, for phones, which stop every
// page that is not playing.
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DAMASCUS, newContext, open, openSheet, stored,
} from './browser.mjs';

// Maghrib in Damascus is at 14:34 UTC. The tape takes some seconds to make.
const NOW = '2026-12-26T14:33:46Z';

const PHONE = { isMobile: true, hasTouch: true, viewport: { width: 390, height: 844 } };

/** A phone. The page keeps its sound in `window.sound` and its tapes in `window.tapes`. */
async function phone({ context, ...options } = {}) {
  const used = context ?? await newContext({ serviceWorkers: 'block', ...PHONE });
  if (!context) {
    await used.addInitScript(() => {
      window.tapes = [];
      const create = URL.createObjectURL;
      URL.createObjectURL = (blob) => {
        if (blob.type === 'audio/flac') window.tapes.push(blob);
        return create.call(URL, blob);
      };
      const { play } = HTMLMediaElement.prototype;
      HTMLMediaElement.prototype.play = function keep() {
        window.sound = this;
        return play.call(this);
      };
    });
  }
  return open({ context: used, settings: { place: DAMASCUS }, now: NOW, ...options });
}

const status = (page) => page.textContent('#sound-status');
const taped = (page, count = 1) => page.waitForFunction(
  (n) => window.tapes.length >= n && window.sound.duration > 100_000 && !window.sound.paused && window.sound.currentTime > 0.2, count, { timeout: 20_000 },
);
/** The calls on the newest tape, in seconds from its beginning, read from the file itself. */
const calls = (page) => page.evaluate(async () => {
  const bytes = new Uint8Array(await window.tapes.at(-1).arrayBuffer());
  const found = [];
  let quiet = true;
  let number = 0;
  for (let i = 42; i < bytes.length; number += 1) {
    if (bytes[i] !== 0xff || bytes[i + 1] !== 0xf8) throw new Error(`no block at ${i}`);
    const more = bytes[i + 4] < 0x80 ? 0 : Math.clz32(~(bytes[i + 4] << 24)) - 1;
    const block = i + 6 + more;
    const still = bytes[block] === 0;
    if (!still && quiet) found.push({ start: (number * 4096) / 24_000 });
    if (still && !quiet) found.at(-1).end = (number * 4096) / 24_000;
    quiet = still;
    if (still) i = block + 5;
    else for (i = block + 5; i < bytes.length && !(bytes[i] === 0xff && bytes[i + 1] === 0xf8 && bytes[i + 2] === 0xc7 && bytes[i + 3] === 8); i += 1);
  }
  return found;
});

test('on a phone the coming adhans are in the sound itself, each at its time', async () => {
  const page = await phone();
  await page.tap('#arm');
  const armed = await page.evaluate(() => Date.now());
  await taped(page);
  assert.match(await status(page), /والشاشة مطفأة أيضاً/);
  const found = await calls(page);
  // Maghrib, Isha, then Fajr, Dhuhr, Asr, Maghrib, Isha of the next day, and nothing after 30 hours.
  const expected = ['26T14:34', '26T16:00', '27T03:02', '27T09:36', '27T12:17', '27T14:34', '27T16:01'].map((t) => Date.parse(`2026-12-${t}:00Z`));
  const starts = found.filter(({ start }, i) => i === 0 || start - found[i - 1].start > 600).map(({ start }) => start);
  assert.equal(starts.length, expected.length, `${starts}`);
  const from = expected[0] - starts[0] * 1000;
  assert.ok(from >= armed - 200 && from < armed + 3000, `the tape begins ${from - armed} ms after the tap`);
  starts.forEach((start, i) => assert.ok(Math.abs(from + start * 1000 - expected[i]) < 61_000, `call ${i} is off`));
  assert.ok(await page.evaluate(() => window.tapes.at(-1).size) < 60e6);
  assert.deepEqual(page.problems, []);
  await page.context().close();
});

test('the adhan goes on while the scripts of the page are stopped; stopping it keeps the ones to come', async () => {
  const page = await phone();
  await page.tap('#arm');
  await taped(page);
  const before = await page.evaluate(() => window.sound.currentTime);
  const debug = await page.context().newCDPSession(page);
  await debug.send('Debugger.enable');
  const stopped = new Promise((resolve) => { debug.once('Debugger.paused', resolve); });
  await debug.send('Debugger.pause');
  await stopped; // as on a phone whose screen is off
  await new Promise((resolve) => { setTimeout(resolve, 14_000); });
  await debug.send('Debugger.resume');
  await debug.send('Debugger.disable');
  await page.waitForFunction(() => !document.getElementById('stop').hidden && !document.getElementById('now-playing').hidden, null, { timeout: 5000 });
  const after = await page.evaluate(() => ({ at: window.sound.currentTime, paused: window.sound.paused, tapes: window.tapes.length }));
  assert.ok(after.at - before > 13, `${after.at - before} seconds went by`);
  assert.equal(after.paused, false);
  assert.equal(after.tapes, 1, 'the same sound all along');
  assert.match(await page.textContent('#now-text'), /المغرب/);

  await page.tap('#stop');
  assert.ok(await page.isHidden('#now-playing'));
  await taped(page, 2);
  const [next] = await calls(page);
  assert.ok(next.start > 5000, 'the next is Isha');
  assert.match(await status(page), /والشاشة مطفأة أيضاً/);
  assert.deepEqual(page.problems, []);
  await page.context().close();
});

test('after a phone call it says that it has stopped, and one tap brings it back to the right time', async () => {
  const page = await phone({ now: '2026-12-26T10:00:00Z' });
  await page.tap('#arm');
  await taped(page);
  const lag = () => page.evaluate(() => window.sound.currentTime - (Date.now() - window.start) / 1000);
  await page.waitForTimeout(500);
  await page.evaluate(() => { window.start = Date.now() - window.sound.currentTime * 1000; });
  await page.evaluate(() => window.sound.pause());
  await page.waitForFunction(() => document.getElementById('arm').textContent === 'متابعة الأذان');
  assert.match(await status(page), /ينتظر ضغطة/);
  await page.waitForTimeout(3000);
  assert.ok(await lag() < -2.5);
  await page.tap('#place-name');
  await page.waitForFunction(() => document.getElementById('arm').textContent === 'إيقاف الأذان');
  await page.waitForTimeout(1200);
  assert.ok(Math.abs(await lag()) < 1, `off by ${await lag()} s`);
  assert.equal(await page.evaluate(() => window.tapes.length), 1);

  // The button does the same, and then turns the adhan off.
  await page.evaluate(() => window.sound.pause());
  await page.waitForFunction(() => document.getElementById('arm').textContent === 'متابعة الأذان');
  await page.tap('#arm');
  await page.waitForFunction(() => document.getElementById('arm').textContent === 'إيقاف الأذان');
  await page.tap('#arm');
  await page.waitForFunction(() => window.sound.paused);
  assert.equal((await stored(page)).sound, false);
  assert.deepEqual(page.problems, []);
  await page.context().close();
});

test('the sound follows the settings, and can be tried in a minute or turned off', async () => {
  const page = await phone({ now: '2026-12-26T10:00:00Z' });
  await page.tap('#arm');
  await taped(page);
  const count = (await calls(page)).filter(({ start }, i, all) => i === 0 || start - all[i - 1].start > 600).length;
  await page.selectOption('#alert-asr', 'off');
  await taped(page, 2);
  const less = (await calls(page)).filter(({ start }, i, all) => i === 0 || start - all[i - 1].start > 600).length;
  assert.ok(less < count, `${less} of ${count}`);

  await openSheet(page, 'settings-sheet');
  assert.ok(await page.isChecked('#dark'));
  await page.tap('#try');
  await taped(page, 3);
  const [first] = await calls(page);
  assert.ok(Math.abs(first.start - 60) < 3, `the trial is in ${first.start} s`);
  assert.match(await page.textContent('#try-status'), /أطفئ الشاشة/);
  await page.evaluate(() => { document.getElementById('dark').click(); });
  await page.waitForFunction(() => window.sound.paused);
  assert.equal((await stored(page)).screenOff, false);
  assert.ok(await page.isHidden('#try'));
  assert.equal(await status(page), 'الأذان يعمل. أبقِ هذه الصفحة مفتوحة.');
  assert.deepEqual(page.problems, []);
  await page.context().close();
});

test('a browser that cannot play it says so when it is tried, and the page still calls by itself', async () => {
  const context = await newContext({ serviceWorkers: 'block', ...PHONE });
  await context.addInitScript(() => {
    window.played = 0;
    const flac = new Set();
    const create = URL.createObjectURL;
    URL.createObjectURL = (blob) => {
      const url = create.call(URL, blob);
      if (blob.type === 'audio/flac') flac.add(url);
      return url;
    };
    const { play } = HTMLMediaElement.prototype;
    HTMLMediaElement.prototype.play = function refuse() {
      return flac.has(this.src) ? Promise.reject(new DOMException('no', 'NotSupportedError')) : play.call(this);
    };
  });
  const page = await open({ context, settings: { place: DAMASCUS }, now: NOW });
  await page.tap('#arm');
  await openSheet(page, 'settings-sheet');
  await page.tap('#try');
  await page.waitForFunction(() => document.getElementById('try-status').textContent.startsWith('لا يستطيع'), null, { timeout: 10_000 });
  assert.equal(await status(page), 'الأذان يعمل. أبقِ هذه الصفحة مفتوحة.');
  await page.waitForFunction(() => !document.getElementById('stop').hidden, null, { timeout: 20_000 });
  assert.match(await page.textContent('#now-text'), /المغرب/);
  assert.deepEqual(page.problems, []);
  await context.close();
});

test('listening to a voice does not lose the coming calls; a second tab leaves them to the first', async () => {
  const page = await phone({ now: '2026-12-26T10:00:00Z' });
  await page.tap('#arm');
  await taped(page);
  await openSheet(page, 'voices-sheet');
  await page.tap('#voices-main [data-play=adam]');
  await page.waitForFunction(() => window.sound.duration < 1000 && window.sound.currentTime > 0.3);
  await page.tap('#voices-main [data-play=adam]');
  await taped(page, 2);
  const second = await phone({ context: page.context(), now: '2026-12-26T10:00:00Z' });
  await second.tap('h1, #place-name');
  await second.waitForTimeout(3000);
  assert.equal(await second.evaluate(() => window.tapes.length), 0);
  assert.match(await second.textContent('#arm'), /إيقاف/);
  assert.deepEqual([...page.problems, ...second.problems], []);
  await page.context().close();
});

test('a computer, whose pages go on by themselves, plays nothing between the calls', async () => {
  const context = await newContext({ serviceWorkers: 'block' });
  await context.addInitScript(() => {
    window.tapes = 0;
    const create = URL.createObjectURL;
    URL.createObjectURL = (blob) => {
      window.tapes += blob.type === 'audio/flac';
      return create.call(URL, blob);
    };
  });
  const page = await open({ context, settings: { place: DAMASCUS } });
  await page.click('#arm');
  await page.waitForTimeout(2500);
  assert.equal(await page.evaluate(() => window.tapes), 0);
  assert.equal(await status(page), 'الأذان يعمل. أبقِ هذه الصفحة مفتوحة.');
  await context.close();
});

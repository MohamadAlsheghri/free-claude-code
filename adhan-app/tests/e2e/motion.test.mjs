// What moves: the sheets, the call to prayer above them, the colours of the day, and the compass.
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BEFORE_MAGHRIB, closeSheet, DAMASCUS, open, openSheet, SHEETS,
} from './browser.mjs';

test('the sheets rise, can be pulled down, and give the focus back', async () => {
  const page = await open({ settings: { place: DAMASCUS }, viewport: { width: 390, height: 844 }, reducedMotion: 'no-preference' });
  const closed = () => page.waitForFunction(() => !document.querySelector('dialog[open]'));
  const still = () => page.waitForFunction(() => document.querySelector('dialog[open]').getAnimations().length === 0);
  const pull = async (by) => {
    await still();
    const { x, y } = await page.locator('dialog[open] .sheet-head').boundingBox();
    await page.mouse.move(x + 200, y + 20);
    await page.mouse.down();
    await page.mouse.move(x + 200, y + 20 + by, { steps: 8 });
    await page.waitForTimeout(80); // let go at rest, not in a throw
    await page.mouse.move(x + 200, y + 20 + by);
    await page.mouse.up();
  };
  for (const id of SHEETS) {
    await openSheet(page, id);
    await still();
    const box = await page.locator(`#${id}`).boundingBox();
    assert.ok(Math.abs(box.y + box.height - 844) < 1 && box.y >= 20, `${id} rests on the bottom edge: ${JSON.stringify(box)}`);
    await page.keyboard.press('Escape');
    await closed();
    assert.equal(await page.evaluate(() => document.activeElement.dataset.sheet), id);
  }
  await openSheet(page, 'settings-sheet');
  await pull(40);
  await page.waitForTimeout(700);
  assert.ok(await page.isVisible('#settings-sheet'), 'a small pull springs back');
  await pull(500);
  await closed();
  await openSheet(page, 'about-sheet');
  await still();
  await page.mouse.click(195, 30); // outside
  await closed();
  assert.equal(await page.evaluate(() => document.documentElement.classList.contains('sheet-up')), false);
  assert.deepEqual(page.problems, []);
  await page.context().close();
});

test('the adhan can be stopped from inside an open sheet', async () => {
  const page = await open({ settings: { place: DAMASCUS }, now: BEFORE_MAGHRIB });
  await page.click('#arm');
  await openSheet(page, 'settings-sheet');
  await page.waitForSelector('#settings-sheet #stop:not([hidden])', { timeout: 10_000 });
  assert.equal(await page.locator('#settings-sheet').isVisible(), true, 'the sheet stays open');
  await page.click('#stop');
  assert.ok(await page.isHidden('#now-playing'));
  await closeSheet(page);
  await page.waitForFunction(() => document.getElementById('now-playing').parentElement === document.body);
  await page.context().close();
});

test('the page has the colours of the sky at this hour', async () => {
  const seen = new Set();
  for (const [hour, sky] of [['01:00', 'night'], ['04:00', 'dawn'], ['07:00', 'morning'], ['11:00', 'noon'], ['13:30', 'afternoon'], ['15:00', 'dusk'], ['20:00', 'night']]) {
    const page = await open({ settings: { place: DAMASCUS }, now: `2026-12-26T${hour}:00Z` });
    assert.equal(await page.evaluate(() => document.documentElement.dataset.sky), sky, hour);
    seen.add(await page.getAttribute('meta[name="theme-color"]', 'content'));
    await page.context().close();
  }
  assert.equal(seen.size, 6, 'the browser\'s own bar changes with it');
});

/** Stand in for the sensor of a phone. `iphone` readings look the way Safari sends them. */
const aim = (page, heading, { iphone = false, accuracy = 10 } = {}) => page.evaluate(([degrees, apple, error]) => {
  clearInterval(window.sensor);
  window.sensor = setInterval(() => {
    const reading = apple
      ? Object.assign(new Event('deviceorientation'), { webkitCompassHeading: degrees, webkitCompassAccuracy: error, beta: 5, gamma: 5 })
      : new DeviceOrientationEvent('deviceorientationabsolute', { absolute: true, alpha: 360 - degrees, beta: 5, gamma: 5 });
    window.dispatchEvent(reading);
  }, 16);
}, [heading, iphone, accuracy]);
const hint = (page, pattern) => page.waitForFunction((p) => new RegExp(p).test(document.getElementById('qibla-sun').textContent), pattern);
const PHONE = { settings: { place: DAMASCUS, digits: 'latn' }, viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };

test('the compass turns with the phone and says when it faces the qibla', async () => {
  for (const iphone of [false, true]) {
    const page = await open(PHONE);
    await page.evaluate((apple) => {
      if (apple) {
        delete window.ondeviceorientationabsolute; // Safari does not have it
        DeviceOrientationEvent.requestPermission = async () => (navigator.userActivation.isActive ? 'granted' : 'denied');
      }
    }, iphone);
    await aim(page, 60, { iphone });
    await page.click('#compass'); // the compass itself starts it, as well as its button
    // Damascus: the qibla is at 165 degrees, and magnetic north 5 degrees east of true north.
    await hint(page, '^استدر 99° إلى اليمين');
    assert.equal(await page.textContent('#compass-start'), 'إيقاف البوصلة');
    await aim(page, 180, { iphone });
    await hint(page, '^استدر 20° إلى اليسار');
    assert.equal(await page.locator('.facing').count(), 0);
    await aim(page, 160, { iphone });
    await hint(page, 'أنت الآن باتجاه القبلة');
    assert.equal(await page.locator('.facing').count(), 1);
    if (iphone) {
      await aim(page, 160, { iphone, accuracy: -1 });
      await page.waitForFunction(() => /ضعيفة/.test(document.getElementById('compass-status').textContent));
    }
    await page.click('#compass-start');
    await hint(page, 'الشمس');
    assert.equal(await page.locator('.facing, .live').count(), 0);
    assert.deepEqual(page.problems, []);
    await page.context().close();
  }
});

test('without a compass or permission, the page says what to do', async () => {
  const says = (page, pattern) => page.waitForFunction((p) => new RegExp(p).test(document.getElementById('compass-status').textContent), pattern);
  const page = await open(PHONE);
  await page.click('#compass-start');
  await says(page, 'لم تصل قراءة');
  await page.evaluate(() => { DeviceOrientationEvent.requestPermission = async () => 'denied'; });
  await page.click('#compass-start');
  await says(page, 'لم يُسمح بحسّاس الحركة');
  await page.evaluate(() => { DeviceOrientationEvent.requestPermission = async () => 'granted'; });
  await page.route('**/data/magnetic.json', (route) => route.abort());
  await page.reload();
  await aim(page, 60);
  await page.click('#compass-start');
  await says(page, 'بيانات الشمال');
  assert.equal(await page.locator('.live').count(), 0, 'no direction rather than a wrong one');
  assert.deepEqual(page.problems, []);
  await page.context().close();
  const laptop = await open({ settings: { place: DAMASCUS } });
  assert.ok(await laptop.isHidden('#compass-start'), 'a laptop has none');
  await laptop.context().close();
});

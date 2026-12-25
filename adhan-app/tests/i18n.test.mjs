import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { createFormat } from '../public/js/format.js';
import { LANGUAGES, localeFor, pickLanguage } from '../public/js/i18n.js';
import { METHODS } from '../public/js/methods.js';
import { ALERT_IDS, ALERTS, sanitize } from '../public/js/storage.js';
import { BUILT_IN } from '../public/js/voices.js';
import { publicFile } from './helpers.mjs';

const read = (path) => readFileSync(publicFile(path), 'utf8');
const texts = Object.fromEntries(Object.keys(LANGUAGES).map((id) => [id, JSON.parse(read(`i18n/${id}.json`))]));
const html = read('index.html');
const blanks = (text) => (text.match(/\{\w+\}/g) ?? []).sort().join();

test('every language has every text, with the same blanks to fill and no markup', () => {
  assert.deepEqual(readdirSync(publicFile('i18n')).sort(), Object.keys(LANGUAGES).map((id) => `${id}.json`).sort());
  const keys = Object.keys(texts.ar).sort();
  for (const [id, own] of Object.entries(texts)) {
    assert.deepEqual(Object.keys(own).sort(), keys, id);
    for (const key of keys) {
      assert.ok(own[key].trim() === own[key] && own[key], `${id} ${key} is empty or padded`);
      assert.equal(blanks(own[key]), blanks(texts.ar[key]), `${id} ${key}`);
      assert.doesNotMatch(own[key], /[<>&]/, `${id} ${key}`);
    }
  }
});

test('every text the app asks for exists, and none is left over', () => {
  const code = ['app', 'compass', 'recordings', 'i18n'].map((name) => read(`js/${name}.js`)).join('\n');
  const used = new Set([
    ...[...html.matchAll(/data-t(?:-label|-placeholder)?="([^"]+)"/g)].map((m) => m[1]),
    ...[...code.matchAll(/'([a-z]+(?:\.[a-z0-9]+)*)'/g)].map((m) => m[1]).filter((k) => k in texts.ar),
    ...Object.keys(METHODS).map((id) => `m.${id}`),
    ...ALERTS.map((id) => `alert.${id}`),
    ...[...ALERT_IDS, 'sunrise', 'sunset'].map((id) => `prayer.${id}`),
    ...BUILT_IN.flatMap((v) => [`voice.${v.id}`, ...(v.fajr ? [] : [`voice.${v.id}.detail`])]),
  ]);
  for (const [, key] of code.matchAll(/\bt\('([^']+)'/g)) used.add(key);
  assert.deepEqual([...used].sort(), Object.keys(texts.ar).sort());
});

test('the Arabic in the page itself is the Arabic of the language file', () => {
  const inPage = [...html.matchAll(/data-t="([^"]+)">([^<]+)</g)];
  assert.ok(inPage.length > 40);
  for (const [, key, text] of inPage) assert.equal(text, texts.ar[key], key);
});

test('the language is the chosen one, else the device\'s, else English', () => {
  assert.equal(pickLanguage('', ['ar-SY', 'en']), 'ar');
  assert.equal(pickLanguage('', ['sv-SE', 'tr-TR', 'en']), 'tr');
  assert.equal(pickLanguage('', ['in-ID']), 'id'); // the old code for Indonesian
  assert.equal(pickLanguage('', ['ja', 'bad tag!']), 'en');
  assert.equal(pickLanguage('', []), 'en');
  assert.equal(pickLanguage('fr', ['ar']), 'fr');
  assert.equal(localeFor('en', ['ar', 'en-GB-u-nu-arab']), 'en-GB');
  assert.equal(localeFor('de', ['en-GB']), 'de');
  for (const bad of ['xx', '__proto__', 'constructor', '../sw', 5, null]) {
    assert.equal(sanitize({ lang: bad }).lang, '');
    assert.equal(pickLanguage(bad, ['en']), 'en');
  }
});

test('dates, digits and the clock follow the language', () => {
  const place = { country: 'SY', tz: 'Asia/Damascus' };
  const at = new Date('2026-12-26T14:34:00Z');
  const show = (lang, more) => createFormat({ lang, place, digits: 'arab', hour12: null, ...more });
  assert.match(show('ar').clock(at), /^٥:٣٤/);
  assert.match(show('ar').day(at), /٢٦ كانون الأول/);
  assert.match(show('ar', { digits: 'latn' }).clock(at), /^5:34/);
  assert.match(show('en').clock(at), /^5:34\s?PM$/i);
  assert.equal(show('en', { locale: 'en-GB' }).clock(at), '17:34');
  assert.match(show('en', { locale: 'en-GB' }).day(at), /26 December/);
  assert.match(show('en', { locale: 'en-US' }).day(at), /December 26/);
  for (const [lang, month] of [['tr', 'Aralık'], ['fr', 'décembre'], ['de', 'Dezember'], ['id', 'Desember'], ['ur', 'دسمبر']]) {
    assert.match(show(lang).day(at), new RegExp(month));
    assert.doesNotMatch(show(lang).left(3_600_000), /[^\d:]/);
  }
  assert.match(show('ur').clock(at), /^\u20665:34\sPM\u2069$/, 'kept in left-to-right order');
  for (const lang of ['tr', 'fr', 'de']) assert.equal(show(lang).clock(at), '17:34');
  assert.match(show('de', { hour12: true }).clock(at), /^5:34/);
});

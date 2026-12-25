import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { sniffAudio } from '../public/js/recordings.js';
import { BUILT_IN, chooseVoice } from '../public/js/voices.js';
import { publicFile } from './helpers.mjs';

test('the record of file hashes in sw.js is current', () => {
  execFileSync(process.execPath, [fileURLToPath(new URL('../tools/stamp.mjs', import.meta.url)), '--check']);
});

test('the bundled calculation library is the published one, unchanged', () => {
  // lib/bundles/adhan.esm.js of adhan 4.4.6 on npm, without its source map comment.
  const hash = createHash('sha256').update(readFileSync(publicFile('vendor/adhan/adhan.js'))).digest('hex');
  assert.equal(hash, '0e64cf0c9c1889c5bac0d2f6c77053cbe27dfb91bb69b9489f257ed79f95fadd');
});

test('every voice has its file, and one always answers', () => {
  const ids = BUILT_IN.map((v) => v.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const voice of BUILT_IN) {
    assert.match(voice.id, /^[a-z0-9-]{1,40}$/);
    const bytes = readFileSync(publicFile(voice.file));
    assert.equal(sniffAudio(bytes), 'audio/mpeg', voice.file);
    assert.ok(Math.abs(bytes.length / 10_000 - voice.seconds) < 1, `${voice.id}: the length shown`); // 80 kbit/s
    assert.ok(voice.id === 'tone' || voice.credit?.text, `${voice.id} needs a credit`);
  }
  const pick = (slot, chosen = { main: 'gone', fajr: '' }) => chooseVoice(BUILT_IN, chosen, slot);
  assert.ok(pick('fajr').fajr, 'Fajr gets a Fajr adhan');
  assert.ok(!pick('main').fajr && pick('main').id !== 'tone', 'the other prayers get the usual adhan');
  assert.equal(pick('main', { main: 'doha' }).id, 'doha');
  assert.equal(pick('fajr', { main: 'doha', fajr: 'same' }).id, 'doha', 'one muezzin for every prayer');
});

test('audio is recognised by its bytes, not its name', () => {
  const bytes = (...parts) => new Uint8Array(Buffer.concat(parts.map((p) => Buffer.from(p))));
  const pad = new Uint8Array(12);
  assert.equal(sniffAudio(bytes('ID3', pad)), 'audio/mpeg');
  assert.equal(sniffAudio(bytes([0xff, 0xfb], pad)), 'audio/mpeg');
  assert.equal(sniffAudio(bytes('OggS', pad)), 'audio/ogg');
  assert.equal(sniffAudio(bytes('RIFF', [0, 0, 0, 0], 'WAVE')), 'audio/wav');
  assert.equal(sniffAudio(bytes([0, 0, 0, 32], 'ftypM4A ', pad)), 'audio/mp4');
  for (const bad of ['<html><script>', 'RIFF0000AVI ', 'MZ', '', '%PDF-1.7 xxxx']) assert.equal(sniffAudio(bytes(bad)), null, bad);
});

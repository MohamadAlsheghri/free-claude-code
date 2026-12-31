// A phone stops every page when its screen goes off, except one that is playing. So a page that is
// to call then plays all the time: one long sound, the "tape", quiet but for the coming calls.
// Once it has started it needs nothing more from the page, which may be slowed down or stopped.
import {
  BLOCK_MS, encode, fileHeader, flat, frame, FRAME_EXTRA, RATE, rest,
} from './flac.js';

// Quiet, but not nothing: browsers may treat a page whose sound measures zero as a silent one.
// A level that never changes cannot be heard.
const QUIET = flat(32);
const CHUNK = 1 << 20;

/** The recording as blocks, whatever kind of file it came in. */
async function blocksOf(blob) {
  const context = new OfflineAudioContext(1, 1, RATE);
  const sound = await context.decodeAudioData(await blob.arrayBuffer());
  const mixed = sound.getChannelData(0).slice();
  for (let c = 1; c < sound.numberOfChannels; c += 1) {
    const other = sound.getChannelData(c);
    for (let i = 0; i < mixed.length; i += 1) mixed[i] += other[i];
  }
  if (sound.numberOfChannels > 1) for (let i = 0; i < mixed.length; i += 1) mixed[i] /= sound.numberOfChannels;
  return encode(mixed);
}

/** `read` gives the file of a voice. Times are in milliseconds; `calls` are in order. */
export function createTapeMaker(read) {
  let ready = new Map(); // the voices of the last tape, as blocks

  return async function make(calls, from, until) {
    const used = new Map();
    for (const { voice } of calls) {
      if (!used.has(voice)) used.set(voice, ready.get(voice) ?? await blocksOf(await read(voice)));
    }
    ready = used;

    const count = Math.ceil((until - from) / BLOCK_MS);
    const placed = calls.map((call) => {
      const start = Math.round((call.at - from) / BLOCK_MS);
      return { call, start, blocks: used.get(call.voice) };
    });
    placed.forEach((p, i) => { // a call gives way to the next one
      p.end = Math.min(p.start + p.blocks.length, placed[i + 1]?.start ?? count, count);
    });

    const parts = [fileHeader(count)];
    let bytes = new Uint8Array(CHUNK);
    let at = 0;
    let turn = 0;
    for (let i = 0; i < count; i += 1) {
      while (placed[turn] && i >= placed[turn].end) turn += 1;
      const now = placed[turn];
      const block = now && i >= now.start ? now.blocks[i - now.start] : QUIET;
      if (at + block.length + FRAME_EXTRA > CHUNK) {
        parts.push(new Blob([bytes.subarray(0, at)]));
        bytes = new Uint8Array(CHUNK);
        at = 0;
        await rest();
      }
      at = frame(bytes, at, i, block);
    }
    parts.push(bytes.subarray(0, at));
    return {
      url: URL.createObjectURL(new Blob(parts, { type: 'audio/flac' })),
      from,
      until,
      calls: placed.map(({ call, end }) => ({ ...call, end: from + end * BLOCK_MS })),
    };
  };
}

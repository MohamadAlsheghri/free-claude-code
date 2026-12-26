// A small FLAC writer: one channel, blocks of one size, enough for a voice. FLAC is used because a block of
// silence takes about fifteen bytes, so a sound that is quiet for a whole day stays small, and
// because every browser plays it to the exact sample.

export const RATE = 24_000;
export const BLOCK = 4096;
export const BLOCK_MS = (BLOCK / RATE) * 1000;

const SPARE = 3; // the lowest bits of the sixteen, left out: a third less to hold, and nobody hears it
const PARTS = 3; // each block in 2 ** 3 parts, each with its own scale
const PART = BLOCK >> PARTS;
const LOUDEST = 2 ** (15 - SPARE) - 1;

const table = (bits, poly) => Uint16Array.from({ length: 256 }, (_, byte) => {
  let crc = byte << (bits - 8);
  for (let i = 0; i < 8; i += 1) crc = (crc << 1) ^ (crc >> (bits - 1) & 1 ? poly : 0);
  return crc & (2 ** bits - 1);
});
const CRC8 = table(8, 0x07);
const CRC16 = table(16, 0x8005);

/** Rest between two long pieces of work, so the page stays alive to the touch. Timers would be
 *  slowed down in a page that is out of sight. */
export const rest = () => new Promise((resolve) => {
  const { port1, port2 } = new MessageChannel();
  port1.onmessage = () => {
    port1.close();
    resolve();
  };
  port2.postMessage(0);
});

function bitWriter(size) {
  const bytes = new Uint8Array(size);
  let held = 0;
  let count = 0;
  let at = 0;
  return {
    /** At most 24 bits at a time. */
    put(value, bits) {
      held = (held << bits) | (value & ((1 << bits) - 1));
      count += bits;
      while (count >= 8) {
        count -= 8;
        bytes[at] = held >>> count;
        at += 1;
      }
      held &= (1 << count) - 1;
    },
    /** The bytes written since the last time, the last one filled up with zeros. */
    take() {
      if (count) this.put(0, 8 - count);
      const taken = bytes.slice(0, at);
      at = 0;
      return taken;
    },
  };
}

/** A block in which every sample is the same. */
export const flat = (level) => Uint8Array.of(0, (level >> 8) & 255, level & 255);

const out = bitWriter(1 << 17);
const guesses = Array.from({ length: 5 }, () => new Int32Array(BLOCK));

/** One block of samples: what is left after guessing each sample from those before it. */
function encodeBlock(samples) {
  if (samples.every((v) => v === samples[0])) return flat(samples[0] * 2 ** SPARE);
  guesses[0].set(samples);
  let order = 0;
  let least = Infinity;
  for (let o = 0; o < 5; o += 1) {
    const now = guesses[o];
    if (o) {
      const before = guesses[o - 1];
      for (let i = BLOCK - 1; i >= o; i -= 1) now[i] = before[i] - before[i - 1];
    }
    let sum = 0;
    for (let i = 4; i < BLOCK; i += 1) sum += Math.abs(now[i]);
    if (sum < least) {
      least = sum;
      order = o;
    }
  }
  const left = guesses[order];
  out.put(0b001000 | order, 7);
  out.put(1, 1); // some bits are left out:
  out.put(1, SPARE); // so many
  for (let i = 0; i < order; i += 1) out.put(samples[i], 16 - SPARE);
  out.put(PARTS, 6);
  for (let start = 0; start < BLOCK; start += PART) {
    const first = Math.max(start, order);
    const end = start + PART;
    let sum = 0;
    for (let i = first; i < end; i += 1) sum += left[i] < 0 ? -2 * left[i] - 1 : 2 * left[i];
    const scale = Math.min(14, Math.max(0, Math.floor(Math.log2(sum / (end - first) || 1))));
    out.put(scale, 4);
    for (let i = first; i < end; i += 1) {
      const value = left[i] < 0 ? -2 * left[i] - 1 : 2 * left[i];
      let high = value >> scale;
      for (; high >= 24; high -= 24) out.put(0, 24);
      out.put(1, high + 1);
      if (scale) out.put(value, scale);
    }
  }
  return out.take();
}

/** Samples from -1 to 1, as blocks for `frame`. */
export async function encode(samples) {
  const blocks = [];
  const block = new Int16Array(BLOCK);
  for (let at = 0; at < samples.length; at += BLOCK) {
    block.fill(0);
    const end = Math.min(BLOCK, samples.length - at);
    for (let i = 0; i < end; i += 1) {
      block[i] = Math.max(-LOUDEST - 1, Math.min(LOUDEST, Math.round(samples[at + i] * LOUDEST)));
    }
    blocks.push(encodeBlock(block));
    if (blocks.length % 64 === 0) await rest();
  }
  return blocks;
}

/** Write block number `number` into `bytes` at `at`; returns where the next one goes. */
export function frame(bytes, at, number, block) {
  let end = at;
  let crc = 0;
  const header = (byte) => {
    bytes[end] = byte;
    end += 1;
    crc = CRC8[crc ^ byte];
  };
  header(0xff);
  header(0xf8); // all blocks have one size
  header(0xc7); // 4096 samples, 24 kHz
  header(0x08); // one channel, 16 bits
  if (number < 0x80) header(number);
  else {
    let more = 1; // bytes after the first, six bits in each
    while (number >= 2 ** (6 * more + 6 - more)) more += 1;
    header(((0xff00 >> (more + 1)) & 0xff) | Math.floor(number / 2 ** (6 * more)));
    for (let i = more - 1; i >= 0; i -= 1) header(0x80 | (Math.floor(number / 2 ** (6 * i)) & 0x3f));
  }
  bytes[end] = crc;
  end += 1;
  bytes.set(block, end);
  end += block.length;
  let sum = 0;
  for (let i = at; i < end; i += 1) sum = ((sum << 8) & 0xffff) ^ CRC16[(sum >> 8) ^ bytes[i]];
  bytes[end] = sum >> 8;
  bytes[end + 1] = sum & 255;
  return end + 2;
}

/** The most bytes a frame has besides its block. */
export const FRAME_EXTRA = 13;

/** What a file starts with. */
export function fileHeader(blocks) {
  const bytes = new Uint8Array(42);
  const view = new DataView(bytes.buffer);
  bytes.set([0x66, 0x4c, 0x61, 0x43, 0x80, 0, 0, 34]); // "fLaC", then one description of 34 bytes
  view.setUint16(8, BLOCK);
  view.setUint16(10, BLOCK);
  const total = blocks * BLOCK;
  view.setUint32(18, RATE * 2 ** 12 + (15 << 4) + Math.floor(total / 2 ** 32)); // rate, channels - 1, bits - 1
  view.setUint32(22, total % 2 ** 32);
  return bytes;
}

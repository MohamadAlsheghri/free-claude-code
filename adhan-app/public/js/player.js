// One audio element for everything. Browsers let a page play sound on its own only after a tap,
// and Safari ties that permission to the element that was playing, so it is never replaced.
import { readRecording } from './recordings.js';

/** A tenth of a second of silence to play when asking for permission. Made here, not fetched:
 *  Safari plays a file only from servers that can send parts of it, and not all hosts can. */
function silence() {
  const samples = 800;
  const bytes = new Uint8Array(44 + samples).fill(128); // 8-bit audio rests at 128
  const view = new DataView(bytes.buffer);
  const text = (at, word) => [...word].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
  text(0, 'RIFF');
  view.setUint32(4, 36 + samples, true);
  text(8, 'WAVEfmt ');
  view.setUint32(16, 16, true); // length of this block
  view.setUint16(20, 1, true); // plain samples
  view.setUint16(22, 1, true); // one channel
  view.setUint32(24, 8000, true); // samples a second
  view.setUint32(28, 8000, true); // bytes a second
  view.setUint16(32, 1, true); // bytes a sample
  view.setUint16(34, 8, true); // bits a sample
  text(36, 'data');
  view.setUint32(40, samples, true);
  return URL.createObjectURL(new Blob([bytes], { type: 'audio/wav' }));
}

/** `onChange` hears every start and stop; `onProgress` how much has played, from 0 to 1. */
export function createPlayer(onChange, onProgress) {
  const audio = new Audio();
  audio.preload = 'auto';
  const urls = new Map();
  const quiet = silence();
  let playing = null;
  let unlocked = false;
  let turn = 0; // counts requests: a sound that was slow to load must not cut into a later one
  let loading = false; // meanwhile, what the element does belongs to the sound before

  const set = (id) => {
    playing = id;
    onChange();
  };
  audio.addEventListener('ended', () => !loading && set(null));
  audio.addEventListener('timeupdate', () => {
    if (playing && !loading && audio.duration > 0) onProgress(audio.currentTime / audio.duration);
  });
  audio.addEventListener('pause', () => playing && !loading && set(null)); // headset or lock-screen button

  /** Hold the whole sound in memory, so the adhan starts on time even if the network drops. */
  async function prepare(voice) {
    if (!urls.has(voice.id)) {
      const blob = voice.own ? await readRecording(voice.id)
        : await fetch(voice.file).then((r) => (r.ok ? r.blob() : Promise.reject(new Error(`audio ${r.status}`))));
      if (!urls.has(voice.id)) urls.set(voice.id, URL.createObjectURL(blob));
    }
    return urls.get(voice.id);
  }

  /** Ask the browser for permission to play. Call from a tap; resolves to whether it agreed. */
  async function unlock() {
    if (unlocked || playing) return true;
    audio.src = quiet;
    try {
      await audio.play();
      unlocked = true;
    } catch { /* refused, or a real sound took over */ }
    return unlocked;
  }

  return {
    prepare,
    unlock,
    get playing() { return playing; },
    get unlocked() { return unlocked; },
    get canSetVolume() {
      audio.volume = 0.5;
      return audio.volume === 0.5; // Safari on iPhone and iPad ignores it: only its buttons count
    },

    /** Counts as playing at once, so it can be called off while it loads. */
    async play(voice, { volume, title }) {
      turn += 1;
      const mine = turn;
      if (unlocked) audio.pause();
      else unlock(); // now: a slow connection may outlast the tap that allows sound
      loading = true;
      set(voice.id);
      try {
        const url = await prepare(voice);
        if (mine !== turn) return;
        audio.src = url;
        audio.volume = volume;
        if ('mediaSession' in navigator) {
          navigator.mediaSession.metadata = new MediaMetadata({ title, artist: voice.name });
        }
        await audio.play();
        if (mine !== turn) return;
        unlocked = true;
        loading = false;
        onChange();
      } catch (error) {
        if (mine !== turn) return;
        loading = false;
        set(null);
        throw error;
      }
    },

    stop() {
      if (!playing) return;
      turn += 1;
      loading = false;
      set(null);
      audio.pause();
    },

    setVolume(volume) { audio.volume = volume; },

    forget(id) {
      if (urls.has(id)) URL.revokeObjectURL(urls.get(id));
      urls.delete(id);
    },
  };
}

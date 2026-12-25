// One audio element for everything. Browsers let a page play sound on its own only after a tap,
// and Safari ties that permission to the element that was playing, so it is never replaced.
import { readRecording } from './recordings.js';

export function createPlayer(onChange) {
  const audio = new Audio();
  audio.preload = 'auto';
  const urls = new Map();
  let playing = null;
  let unlocked = false;

  const set = (id) => {
    playing = id;
    onChange();
  };
  audio.addEventListener('ended', () => set(null));
  audio.addEventListener('pause', () => playing && set(null)); // headset or lock-screen button

  /** Hold the whole sound in memory, so the adhan starts on time even if the network drops. */
  async function prepare(voice) {
    if (!urls.has(voice.id)) {
      const blob = voice.own ? await readRecording(voice.id)
        : await fetch(voice.file).then((r) => (r.ok ? r.blob() : Promise.reject(new Error(`audio ${r.status}`))));
      if (!urls.has(voice.id)) urls.set(voice.id, URL.createObjectURL(blob));
    }
    return urls.get(voice.id);
  }

  return {
    prepare,
    get playing() { return playing; },
    get unlocked() { return unlocked; },
    get canSetVolume() {
      audio.volume = 0.5;
      return audio.volume === 0.5; // Safari on iPhone and iPad ignores it: only its buttons count
    },

    /** Ask the browser for permission to play. Call from a tap; resolves to whether it agreed. */
    async unlock() {
      if (unlocked || playing) return true;
      audio.src = 'audio/silence.wav';
      try {
        await audio.play();
        unlocked = true;
      } catch {
        unlocked = false;
      }
      return unlocked;
    },

    async play(voice, { volume, title }) {
      const url = await prepare(voice);
      audio.src = url;
      audio.volume = volume;
      if ('mediaSession' in navigator) {
        navigator.mediaSession.metadata = new MediaMetadata({ title, artist: voice.name });
      }
      set(voice.id);
      try {
        await audio.play();
        unlocked = true;
      } catch (error) {
        if (playing === voice.id) set(null);
        throw error;
      }
    },

    stop() {
      if (!playing) return;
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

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

// How far the tape may be from the clock before it is put right, and how often to try.
const SLACK = 1000;
const TRIES = 3;

/** `onChange` hears every start and stop; `onProgress` how much has played, from 0 to 1;
 *  `onTime` that sound is going on, some times a second. */
export function createPlayer(onChange, onProgress, onTime) {
  const audio = new Audio();
  audio.preload = 'auto';
  const urls = new Map();
  const quiet = silence();
  let playing = null;
  let unlocked = false;
  let turn = 0; // counts requests: a sound that was slow to load must not cut into a later one
  let loading = false; // meanwhile, what the element does belongs to the sound before
  let tape = null; // the coming calls in one sound, see tape.js
  let call = null; // the call of the tape that is sounding
  let tries = 0;
  let lead = 0; // how far to jump ahead, for the time a jump itself takes
  let lost = false; // this browser cannot keep a tape with the clock

  const set = (id) => {
    playing = id;
    onChange();
  };
  function dropTape() {
    if (tape) URL.revokeObjectURL(tape.url);
    tape = null;
    call = null;
    tries = 0;
    lead = 0;
  }

  /** Keep the tape with the clock, which it leaves while a phone call holds it up, and say which
   *  call is sounding. */
  function follow() {
    const late = Date.now() - tape.from - audio.currentTime * 1000;
    if (Math.abs(late) > SLACK) {
      if (audio.seeking) return;
      if (tries) lead += late;
      const to = Date.now() - tape.from + lead;
      lost = tries === TRIES;
      if (lost || to < 0 || to >= tape.until - tape.from) {
        dropTape();
        audio.pause();
        set(null);
        return;
      }
      tries += 1;
      audio.currentTime = to / 1000;
      return;
    }
    tries = 0;
    lead = 0;
    const at = tape.from + audio.currentTime * 1000;
    const sounding = tape.calls.find((c) => at >= c.at && at < c.end) ?? null;
    if (sounding !== call) {
      call = sounding;
      set(call?.voice ?? null);
    }
    if (call) onProgress((at - call.at) / (call.end - call.at));
  }

  audio.addEventListener('ended', () => {
    if (loading) return;
    dropTape();
    set(null);
  });
  audio.addEventListener('timeupdate', () => {
    if (loading) return;
    if (tape && !audio.paused) follow();
    else if (playing && audio.duration > 0) onProgress(audio.currentTime / audio.duration);
    onTime();
  });
  audio.addEventListener('pause', () => { // a phone call, another app with sound, a headset pulled out
    if (loading || audio.ended) return;
    call = null;
    if (playing || tape) set(null);
  });
  audio.addEventListener('playing', () => {
    if (loading || !tape) return;
    follow();
    onChange();
  });

  /** The file of a voice. */
  const read = (voice) => (voice.own ? readRecording(voice.id)
    : fetch(voice.file).then((r) => (r.ok ? r.blob() : Promise.reject(new Error(`audio ${r.status}`)))));

  /** Hold the whole sound in memory, so the adhan starts on time even if the network drops. */
  async function prepare(voice) {
    if (!urls.has(voice.id)) {
      const blob = await read(voice);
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

  function stop() {
    if (!playing) return;
    turn += 1;
    loading = false;
    dropTape(); // the next one begins after this call
    set(null);
    audio.pause();
  }

  // The buttons on the lock screen. Pausing a call means enough of this one, not of all to come.
  for (const [action, answer] of [
    ['play', () => tape && audio.play().catch(() => {})],
    ['pause', () => (playing ? stop() : audio.pause())],
  ]) navigator.mediaSession?.setActionHandler(action, answer);

  return {
    read,
    stop,
    prepare,
    unlock,
    get playing() { return playing; },
    get tape() { return tape; },
    get call() { return call; },
    get lost() { return lost; },
    /** Whether something else on the device has stopped the tape. */
    get held() { return Boolean(tape) && !loading && audio.paused; },

    /** Play a tape from now on. Resolves to whether the browser agreed. */
    async roll(next, volume) {
      turn += 1;
      const mine = turn;
      loading = true;
      dropTape();
      tape = next;
      audio.src = next.url;
      audio.volume = volume;
      let agreed = true;
      try {
        await audio.play();
      } catch {
        agreed = false;
      }
      if (mine !== turn) return true; // another sound took over
      loading = false;
      if (!agreed) dropTape();
      onChange();
      return agreed;
    },

    /** Go on after an interruption. Call from a tap. */
    resume() { audio.play().catch(() => {}); },

    unroll() {
      if (!tape) return;
      turn += 1;
      loading = false;
      dropTape();
      audio.pause();
      set(null);
    },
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
      dropTape();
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

    setVolume(volume) { audio.volume = volume; },

    forget(id) {
      if (urls.has(id)) URL.revokeObjectURL(urls.get(id));
      urls.delete(id);
    },
  };
}

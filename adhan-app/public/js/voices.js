// The sounds that ship with the app. `credit` is shown in the footer, as the licences ask.
export const BUILT_IN = [
  { id: 'tone', name: 'نغمة هادئة', detail: 'تنبيه بلا صوت مؤذن', file: 'audio/tone.mp3' },
];

/** The voice for a prayer: the chosen one if it still exists, else the first that suits it. */
export function chooseVoice(voices, chosen, slot) {
  const suits = (v) => (slot === 'fajr' ? v.fajr : !v.fajr);
  return voices.find((v) => v.id === chosen[slot])
    ?? voices.find((v) => v.file && suits(v) && v.id !== 'tone')
    ?? voices.find((v) => v.id === 'tone');
}

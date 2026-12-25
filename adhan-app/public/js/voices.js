// The sounds that ship with the app. Names are texts: `voice.<id>`. `credit` is shown in the
// footer, as the licences ask. `fajr` marks a recording with "prayer is better than sleep".
export const BUILT_IN = [
  {
    id: 'madinah',
    file: 'audio/madinah.mp3',
    credit: { text: 'ejaz215, edited (CC BY 3.0)', url: 'https://commons.wikimedia.org/wiki/File:33937_ejaz215_call-to-prayer-from-the-prophet-s-mo.ogg' },
  },
  {
    id: 'doha',
    file: 'audio/doha.mp3',
    credit: { text: 'Internet Archive (Public Domain)', url: 'https://archive.org/details/adhan.recordings.from.doha.qatar' },
  },
  {
    id: 'adam',
    file: 'audio/adam.mp3',
    credit: { text: 'Adam-synagda (CC0)', url: 'https://commons.wikimedia.org/wiki/File:Beautiful_adhan.ogg' },
  },
  {
    id: 'aaqib-azeez',
    file: 'audio/aaqib-azeez.mp3',
    credit: { text: 'Atcovi (CC0)', url: 'https://commons.wikimedia.org/wiki/File:The_Adhan_-_Muslim_Call_to_Prayer_-_Aaqib_Azeez.mp3' },
  },
  {
    id: 'doha-fajr',
    file: 'audio/doha-fajr.mp3',
    fajr: true,
    credit: { text: 'Internet Archive (Public Domain)', url: 'https://archive.org/details/adhan.recordings.from.doha.qatar' },
  },
  {
    id: 'fouad-adan',
    file: 'audio/fouad-adan.mp3',
    fajr: true,
    credit: { text: 'Fouad Adan (Public Domain)', url: 'https://archive.org/details/AdanAlfajrFouadAdan' },
  },
  { id: 'tone', file: 'audio/tone.mp3' },
];

/** The voice for a prayer: the chosen one if it still exists, else the first that suits it. */
export function chooseVoice(voices, chosen, slot) {
  const suits = (v) => (slot === 'fajr' ? v.fajr : !v.fajr);
  return voices.find((v) => v.id === chosen[slot])
    ?? voices.find((v) => v.file && suits(v) && v.id !== 'tone')
    ?? voices.find((v) => v.id === 'tone');
}

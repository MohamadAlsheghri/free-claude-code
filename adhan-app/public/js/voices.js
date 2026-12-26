// The sounds that ship with the app. Names are texts: `voice.<id>`. `credit` is shown in the
// footer, as the licences ask. `fajr` marks a recording with "prayer is better than sleep".
export const BUILT_IN = [
  {
    id: 'madinah',
    file: 'audio/madinah.mp3',
    seconds: 186,
    credit: { text: 'ejaz215, edited (CC BY 3.0)', url: 'https://commons.wikimedia.org/wiki/File:33937_ejaz215_call-to-prayer-from-the-prophet-s-mo.ogg' },
  },
  {
    id: 'tawfiq-al-munajjid',
    file: 'audio/tawfiq-al-munajjid.mp3',
    seconds: 342,
    credit: { text: 'Tawfiq al-Munajjid (used with permission)', url: 'https://www.youtube.com/watch?v=IJH5fMv9ALA' },
  },
  {
    id: 'doha',
    file: 'audio/doha.mp3',
    seconds: 140,
    credit: { text: 'Internet Archive (Public Domain)', url: 'https://archive.org/details/adhan.recordings.from.doha.qatar' },
  },
  {
    id: 'adam',
    file: 'audio/adam.mp3',
    seconds: 154,
    credit: { text: 'Adam-synagda (CC0)', url: 'https://commons.wikimedia.org/wiki/File:Beautiful_adhan.ogg' },
  },
  {
    id: 'aaqib-azeez',
    file: 'audio/aaqib-azeez.mp3',
    seconds: 86,
    credit: { text: 'Atcovi (CC0)', url: 'https://commons.wikimedia.org/wiki/File:The_Adhan_-_Muslim_Call_to_Prayer_-_Aaqib_Azeez.mp3' },
  },
  {
    id: 'moazzam-mirza',
    file: 'audio/moazzam-mirza.mp3',
    seconds: 248,
    credit: { text: 'Moazzambeg Mirza, edited (Public Domain)', url: 'https://archive.org/details/IshaAzanByMoazzambegMirza07092013' },
  },
  {
    id: 'asim-javed',
    file: 'audio/asim-javed.mp3',
    seconds: 195,
    credit: { text: 'Asim Javed, edited (CC0)', url: 'https://archive.org/details/icr-friday-prayer-1st-adhan-17th-may-2024-9th-dhul-qadah-1445-by-asim-javed' },
  },
  {
    id: 'doha-fajr',
    file: 'audio/doha-fajr.mp3',
    seconds: 163,
    fajr: true,
    credit: { text: 'Internet Archive (Public Domain)', url: 'https://archive.org/details/adhan.recordings.from.doha.qatar' },
  },
  {
    id: 'fouad-adan',
    file: 'audio/fouad-adan.mp3',
    seconds: 137,
    fajr: true,
    credit: { text: 'Fouad Adan (Public Domain)', url: 'https://archive.org/details/AdanAlfajrFouadAdan' },
  },
  {
    id: 'kas-fajr',
    file: 'audio/kas-fajr.mp3',
    seconds: 320,
    fajr: true,
    credit: { text: 'Heleste, ambientfeel.t.me, edited (Public Domain)', url: 'https://archive.org/details/aporee_63024_72492' },
  },
  { id: 'tone', file: 'audio/tone.mp3', seconds: 15 },
];

/** Chosen for Fajr, it means: no recording of its own, the same muezzin as the other prayers. */
export const SAME = 'same';

/** The voice for a prayer: the chosen one if it still exists, else the first that suits it. */
export function chooseVoice(voices, chosen, slot) {
  const own = slot === 'fajr' && chosen.fajr !== SAME ? 'fajr' : 'main';
  return voices.find((v) => v.id === chosen[own])
    ?? voices.find((v) => v.file && v.id !== 'tone' && Boolean(v.fajr) === (own === 'fajr'))
    ?? voices.find((v) => v.id === 'tone');
}

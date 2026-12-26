// Offline copy of the app. Every file must match the SHA-256 recorded at release, so a damaged
// or swapped file is refused instead of being kept.
/* build:start */
const VERSION = '932b58373f3b';
const FILES = {
  'audio/aaqib-azeez.mp3': '3/gWNEM6yixB7knjNNgRm+GmHueCKxaiIuhnf7fyhjY=',
  'audio/adam.mp3': 'CiaBT5+V/tBZxXgOFLk3A3Q8Fd8ivXRAqT+8UZgESR0=',
  'audio/asim-javed.mp3': 'sTUFgcgcbFEEonK0nMnGVLGF7ocx21KjQUZLoHfbIXA=',
  'audio/doha-fajr.mp3': 'qMkReKF3NlHgL0USFqwIbMWLl16vR7TwJ77rN5QeJl4=',
  'audio/doha.mp3': 'M+tlt7WE3+rp660xrWEUxW3Y1ABthF5/12ZsBSz1WtA=',
  'audio/fouad-adan.mp3': 'dAipAvhgZURXsarOPhZ0gkwQSDhdXVLqPKDgz80oYKc=',
  'audio/kas-fajr.mp3': 'pyk3V++idUdoctjMd+9DTZ26Nx5VBNfX3kqd7meJI1s=',
  'audio/madinah.mp3': '4gwZ/VhsTcAzO9BMQ/4fI8oBwftkAK05snbCkqlHMGA=',
  'audio/moazzam-mirza.mp3': 'tMucRGakeywhwAa1F5V4Ier9A4ksXEeREaaGxkQb60M=',
  'audio/tawfiq-al-munajjid.mp3': 'A+zLTLkl7cNBhN2zJzButxtt6V65+JVAc9IdDQOWTQA=',
  'audio/tone.mp3': 'CqaGNiUIUVUcHt5uwAyn1ayxKlW/X2Usy9Z9h6c8dC4=',
  'data/cities.json': 'zVEAKMnVSsuh7m3w8mpNifANdc1RjzJ0Ouy15ng42+g=',
  'fonts/ibm-plex-sans-arabic-arabic-400-normal.woff2': 'G0JEtltA5TGJxEnePOEaY6HHdabt2NnXvgXGettTWHs=',
  'fonts/ibm-plex-sans-arabic-arabic-600-normal.woff2': 'zqbZel6fqye/XLYlnuNiiO/3f1UAmRwAo4wZ+lFZtqU=',
  'fonts/ibm-plex-sans-arabic-latin-400-normal.woff2': 'Y36s3Q3NVYOg91y8nCSJWIM0BfOhBv26Zt9SbDW4iHI=',
  'fonts/ibm-plex-sans-arabic-latin-600-normal.woff2': 'vJi4jI4QW6r3GkLgtf87Oe3DbkntXZX0Dm3c6HsG8/U=',
  'fonts/ibm-plex-sans-latin-ext-400-normal.woff2': 'U6n5eLzwWg/gdXZYi2HNS6PJwS3emKZGsTKXXR/MIQQ=',
  'fonts/ibm-plex-sans-latin-ext-600-normal.woff2': 'NtXLouhZW99goBD4yHJepbTJlD5gJ4s9SXBwq+g4d78=',
  'fonts/reem-kufi-arabic-wght-normal.woff2': 'v9lOILIRS2N9/pe7swIXV248irVpsdqqE6fL33LZERg=',
  'fonts/reem-kufi-latin-ext-wght-normal.woff2': 'b5MBDaPRVsSpMd+jwjnRpy5owP5YoqIwuOQC7MnBuCk=',
  'fonts/reem-kufi-latin-wght-normal.woff2': 'dVKVHTpKf7GiDYMkNBtXIPs+6vclFsCGqC7YAWTVROs=',
  'i18n/ar.json': 'hDm5cmN63rFNFXrZcfK7Iiik/82Uz3Dn03s3TNi0yoE=',
  'i18n/de.json': 'P/xB7cKJyDY7/lroJ1ROQnNmo7wVcM7i6JHf65j+Eqc=',
  'i18n/en.json': 'TxVelR7CfkelpJRUDHwZyV/EzIAANyNi/uKQK4sJilo=',
  'i18n/fr.json': 'mXqJ1FZb3gN8Ztj5+SMOlk4h4UeJR5Rz9W1+fszwM5E=',
  'i18n/id.json': 'US4YW8z26QpWEYao/KY44FVcAdJ01ixR+1Jq+247xSc=',
  'i18n/tr.json': 'bIzFkuCxJaP6SrRXVb11ITrJZSRXdsR7INGjpELCYMY=',
  'i18n/ur.json': 'avbL4NNFx6f6Hn67rQpjuPLhxX5veUFAS5kPpuJ1m9M=',
  'icons/apple-touch-icon.png': '7BFiNfOvkI98db8W6WVXf+nlnxrmlsBrTyb+pMfnVH0=',
  'icons/icon-192.png': 'Fr+9gNmJoFnptaYl57UBpBP7Z1TCGUb+JBddiatfg4U=',
  'icons/icon-512.png': 'orKOUIZN2w75csDNNYuHwOk0nVaVehl+694vd1Sp/Xo=',
  'icons/icon-maskable-512.png': 'RSSrchDKUq9h+FCRSg47o1FnBbThDDFfw7nTC7RXExM=',
  'icons/icon.svg': 'IJ9ZDYu+gB6GDpf66rPrAygIDUDJ+e0JHcmgApjeW2o=',
  'index.html': 'jG5v6P3UczVehktpWVru+/nDbSwTVk81BW2F5Rp6oEk=',
  'js/app.js': 'Mqfm780ZwgyMnuFPMBIw8Eog3Qf8W9KdISo9n0o2uUA=',
  'js/calendar.js': 'X1SzRCk9GGM7gCgQoh0b602T0C8a0DuXPtcWXEITbQY=',
  'js/dial.js': 'eDI0iA/wJW3ujMiLIVZE5VKi0HfTupkXp+d+L4qgkBw=',
  'js/dom.js': 's2xFzDIXcZGi25tnkIeeTV5wOqwE4nntimTrmRm2Oxo=',
  'js/format.js': 'PUc+IWYrJvGcRBT0IUzTvzglVllkXpzSZ4mZ2HknzGQ=',
  'js/i18n.js': 'Gh9QxO+SVrQa4W/F4wdWMAL7A7v6f8g4zMztO4wCc1Y=',
  'js/methods.js': 'WrzNolukNYSv1vy7gmDHc8rz08NTp2iOEHO3bhWWTHc=',
  'js/motion.js': '9rqHSBXnaCx08skkEfOX16QDP/WLiESunq2zdbk+FAc=',
  'js/places.js': 'WmR23v9sJiml+JwrhVRwkErRYwr/bP4RM9VkFKgVebw=',
  'js/player.js': 'qt9TipU3H0ra/SPUJ9N9Cfq80f+EoeCB5KY6wVa/GaE=',
  'js/qibla.js': 'W57rTZOi4nLmJxK5BV5bxcXGLA/7VDSQHWcy0zdAtt4=',
  'js/recordings.js': 'fk8cIPUXdC9kgE8w3QM2gUUrJmUh83EstzfUEOeROug=',
  'js/storage.js': 'nPJuLL+nyFAd0UHpB+qB6451WX81ty3n6mCbe/NfjGU=',
  'js/ticker-worker.js': 'HYEQO83/EFuptfn2WmjeWmywQ9+2WgKEydC4mwrXMDs=',
  'js/times.js': 'rxozv0lRDuAj2Q6c7pTCH2+d2/hrBKc29dsv2xDQbY4=',
  'js/voices.js': 'OMpG1+dlLDpwUY4fCIRc3HNhpRh+Aju84OxihsjGJ5w=',
  'manifest.webmanifest': 'SGHYybkiLnFHYBuemLYBsOG4pdk1vXolC0XeFSJJupE=',
  'styles.css': 'dVEIh3RBypju8uEpuGdrCuABfmZOVd83tMOKiLBVCTE=',
  'vendor/adhan/adhan.js': 'DmTPDJwYicW6wNL2x3BTy+J9+5G7ablInyV+15+V+t0=',
};
/* build:end */

const CACHE = `miqat-${VERSION}`;
const HOME = 'index.html';
// Recordings are large, so each is kept the first time it is chosen or played. The tone stands in
// for any of them, so it must always be there.
const waits = (path) => path.startsWith('audio/') && path !== 'audio/tone.mp3';

const fetchChecked = (path) => fetch(new Request(path, {
  integrity: `sha256-${FILES[path]}`, cache: 'no-cache', credentials: 'omit',
}));

async function keep(path) {
  let response = await fetchChecked(path);
  if (!response.ok) throw new Error(`${path}: ${response.status}`);
  // Some hosts redirect index.html to ./ and browsers refuse to open a page from a redirected copy.
  if (response.redirected) response = new Response(response.body, { headers: response.headers });
  const cache = await caches.open(CACHE);
  await cache.put(path, response.clone());
  return response;
}

self.addEventListener('install', (event) => {
  event.waitUntil(Promise.all(Object.keys(FILES).filter((path) => !waits(path)).map(keep))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys()
    .then((names) => Promise.all(names.filter((n) => n.startsWith('miqat-') && n !== CACHE).map((n) => caches.delete(n))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  const scope = new URL(self.registration.scope);
  if (request.method !== 'GET' || url.origin !== scope.origin || !url.pathname.startsWith(scope.pathname)) return;
  const path = request.mode === 'navigate' ? HOME : url.pathname.slice(scope.pathname.length);
  if (!Object.hasOwn(FILES, path)) return;
  event.respondWith(caches.open(CACHE)
    .then((cache) => cache.match(path))
    .then((kept) => kept ?? keep(path)));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    .then(([client]) => (client ? client.focus() : self.clients.openWindow('./'))));
});

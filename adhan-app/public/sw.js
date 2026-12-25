// Offline copy of the app. Every file must match the SHA-256 recorded at release, so a damaged
// or swapped file is refused instead of being kept.
/* build:start */
const VERSION = 'a1ac6316f952';
const FILES = {
  'audio/silence.wav': 'zrLifu+w1ll4ZqgDfVoKmuFyBKtPRdak4Sb/YG3IoJ4=',
  'audio/tone.mp3': 'CqaGNiUIUVUcHt5uwAyn1ayxKlW/X2Usy9Z9h6c8dC4=',
  'data/cities.json': '13xrJLZNBqi9yUimI58sF/gBfBXoMiAFzAO0WFVLSfg=',
  'fonts/ibm-plex-sans-arabic-arabic-400-normal.woff2': 'G0JEtltA5TGJxEnePOEaY6HHdabt2NnXvgXGettTWHs=',
  'fonts/ibm-plex-sans-arabic-arabic-600-normal.woff2': 'zqbZel6fqye/XLYlnuNiiO/3f1UAmRwAo4wZ+lFZtqU=',
  'fonts/ibm-plex-sans-arabic-latin-400-normal.woff2': 'Y36s3Q3NVYOg91y8nCSJWIM0BfOhBv26Zt9SbDW4iHI=',
  'fonts/ibm-plex-sans-arabic-latin-600-normal.woff2': 'vJi4jI4QW6r3GkLgtf87Oe3DbkntXZX0Dm3c6HsG8/U=',
  'fonts/reem-kufi-arabic-wght-normal.woff2': 'v9lOILIRS2N9/pe7swIXV248irVpsdqqE6fL33LZERg=',
  'fonts/reem-kufi-latin-wght-normal.woff2': 'dVKVHTpKf7GiDYMkNBtXIPs+6vclFsCGqC7YAWTVROs=',
  'icons/apple-touch-icon.png': '7BFiNfOvkI98db8W6WVXf+nlnxrmlsBrTyb+pMfnVH0=',
  'icons/icon-192.png': 'Fr+9gNmJoFnptaYl57UBpBP7Z1TCGUb+JBddiatfg4U=',
  'icons/icon-512.png': 'orKOUIZN2w75csDNNYuHwOk0nVaVehl+694vd1Sp/Xo=',
  'icons/icon-maskable-512.png': 'RSSrchDKUq9h+FCRSg47o1FnBbThDDFfw7nTC7RXExM=',
  'icons/icon.svg': 'IJ9ZDYu+gB6GDpf66rPrAygIDUDJ+e0JHcmgApjeW2o=',
  'index.html': 'Ly0VqGHRjRu0+uneKexET9UgmrgMD5IK7DPErh7Y224=',
  'js/app.js': '5NL+uhuPMoHzRUb2ZVgh1U/U/bWrpGWTXNHvJMWqGD4=',
  'js/calendar.js': 'M4o45raDuFv8wNNs/EdZsOQDBXHdRAAc82kubhQCwFg=',
  'js/dial.js': 'Z5CwsC8JdYGoKSivC1DWaqmXFx+iROHij81/8pXTZ78=',
  'js/dom.js': 's2xFzDIXcZGi25tnkIeeTV5wOqwE4nntimTrmRm2Oxo=',
  'js/format.js': '9xY2Sl9u+8aeWeFRF294e4MSjVYrpIGT+SkQQj83lXs=',
  'js/methods.js': 'EKZHjZAHDA6pVZMhjHbKokG0Fo/WuXaKUejHhu37NF4=',
  'js/places.js': '7al3WiyaCnXA+rjx0BHZZpGBBu8Kt3eVcrS3p9h2GSk=',
  'js/player.js': 'CJpWYFSy4QNFg/PwblpttiC6/MhCZ70VThVSQa9m27s=',
  'js/recordings.js': 'SETFjDPSKjNMVRGmwcRF13MXfMWEuO+MsG62BHZhQTw=',
  'js/storage.js': '3b5oB/W3A7FXbupCiqo/ouhTvjJKmgKXLBIFuXFywsU=',
  'js/ticker-worker.js': 'HYEQO83/EFuptfn2WmjeWmywQ9+2WgKEydC4mwrXMDs=',
  'js/times.js': '9zyaiCBVTHLDVw+JzIanggqn7cSjl2PhNhdVh6fom+s=',
  'js/voices.js': 'MvXboBOWahNnpLgmeVAIMrkmQef+R3RbGTPJReIWu4I=',
  'manifest.webmanifest': 'YPIv0b9CyoR+2BDQR4wg3Io3UH7FYETwep9T8O29T6E=',
  'styles.css': 'gJdzmsW3vbJtckLEPUjWicOiQw+Q9BXYfZYYlylKg44=',
  'vendor/adhan/adhan.js': 'DmTPDJwYicW6wNL2x3BTy+J9+5G7ablInyV+15+V+t0=',
};
/* build:end */

const CACHE = `miqat-${VERSION}`;
const HOME = 'index.html';
const isAudio = (path) => path.startsWith('audio/') && path !== 'audio/silence.wav';

const fetchChecked = (path) => fetch(new Request(path, {
  integrity: `sha256-${FILES[path]}`, cache: 'no-cache', credentials: 'omit',
}));

async function keep(path) {
  const response = await fetchChecked(path);
  if (!response.ok) throw new Error(`${path}: ${response.status}`);
  const cache = await caches.open(CACHE);
  await cache.put(path, response.clone());
  return response;
}

self.addEventListener('install', (event) => {
  // Recordings are large, so each is kept the first time it is chosen or played.
  event.waitUntil(Promise.all(Object.keys(FILES).filter((path) => !isAudio(path)).map(keep))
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

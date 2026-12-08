// Cache-first service worker so the app (including the 15 MB Ghostscript engine) works offline.
const CACHE = 'pdfa-era-v6'; // bump on every release so clients pick up new files
const ASSETS = [
  './', 'index.html', 'style.css', 'app.js', 'worker.js', 'convert-core.js', 'notes.js',
  'manifest.webmanifest', 'srgb-iec61966-2.1.icc',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/maskable-512.png',
  'vendor/gs.js', 'vendor/gs.wasm',
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(hit => hit || fetch(e.request)));
});

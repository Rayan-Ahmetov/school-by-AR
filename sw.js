const CACHE = 'ege-trainer-v12';
const FILES = [
  './', './index.html', './style.css', './app.js', './manifest.json', './icon.svg', './words.json',
  './data/subjects.json',
  './data/russian.json', './data/math.json', './data/physics.json',
  './data/chemistry.json', './data/biology.json', './data/history.json',
  './data/social.json', './data/informatics.json', './data/english.json'
];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  e.respondWith(
    fetch(e.request, { cache: 'no-cache' }).then(r => {
      if (r && r.status === 200 && r.type === 'basic') {
        const cp = r.clone();
        caches.open(CACHE).then(c => c.put(e.request, cp));
      }
      return r;
    }).catch(() => caches.match(e.request).then(r => r || caches.match('./index.html')))
  );
});
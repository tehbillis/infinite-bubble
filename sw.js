// Infinite Bubble service worker: lets the game install as an app and play offline.
// Network first, so players always get the newest version when online;
// the cache is the fallback when there's no signal.
const CACHE = 'infinite-bubble-v25';
const SHELL = [
  './',
  'index.html',
  'manifest.webmanifest',
  'css/style.css',
  'img/favicon.svg',
  'img/icon-192.png',
  'img/icon-512.png',
  'img/icon-maskable-512.png',
  'img/apple-touch-icon.png',
  'js/familiars.js', 'js/icons.js', 'js/chest.js', 'js/streak.js', 'js/art.js', 'js/tarot.js', 'js/menu.js', 'js/util.js', 'js/board.js', 'js/solver.js', 'js/calibration.js', 'js/levels.js',
  'js/themes.js', 'js/content.js', 'js/seasons.js', 'js/storage.js', 'js/grimoire.js', 'js/tuning.js', 'js/race.js', 'js/transfer.js',
  'js/audio.js', 'js/constellations.js', 'js/render.js', 'js/game.js', 'js/lessons.js', 'js/ui.js',
];
const FONT_HOSTS = ['fonts.googleapis.com', 'fonts.gstatic.com'];

self.addEventListener('install', e => {
  // 'reload' skips the browser's HTTP cache, which could hold files from an older deploy.
  const fresh = SHELL.map(u => new Request(u, { cache: 'reload' }));
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(fresh)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Cache writes are passed to waitUntil: the browser may stop the worker as
  // soon as the response is sent, and an unfinished write would be lost.
  const keep = res => { const copy = res.clone(); e.waitUntil(caches.open(CACHE).then(c => c.put(req, copy))); };

  // Fonts never change: serve from cache, fetch once. Only a good response is
  // kept (the stylesheet arrives opaque): a cached error would last forever.
  if (FONT_HOSTS.includes(url.hostname)) {
    e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(res => {
      if (res.ok || res.type === 'opaque') keep(res);
      return res;
    })));
    return;
  }
  if (url.origin !== location.origin) return;

  // Game files: ask the server (a cheap 304 when nothing changed), keep the
  // cache fresh, fall back offline.
  const fresh = req.mode === 'navigate' ? new Request(req.url, { cache: 'no-cache' }) : new Request(req, { cache: 'no-cache' });
  e.respondWith(fetch(fresh).then(res => {
    if (res.ok) keep(res);
    return res;
  }).catch(() => caches.match(req, { ignoreSearch: true })
    .then(hit => hit || (req.mode === 'navigate' ? caches.match('index.html') : Response.error()))));
});

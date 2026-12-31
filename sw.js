// Keeps the app itself available offline. Bump VERSION with every release.
const VERSION = 'khazna-2';
const FIREBASE = ['app', 'auth', 'firestore'].map((n) => `https://www.gstatic.com/firebasejs/13.5.1/firebase-${n}.js`);
const SHELL = [
  './', 'index.html', 'manifest.webmanifest', 'css/app.css', 'icons/icon-192.png',
  'js/app.js', 'js/config.js', 'js/data.js', 'js/dev-credit.js', 'js/money.js', 'js/ui.js', 'js/update.js',
  ...['accounts', 'count', 'diffs', 'entry', 'home', 'login', 'more', 'op', 'ops', 'reports', 'settings']
    .map((v) => `js/views/${v}.js`),
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((cache) =>
    cache.addAll([...SHELL, ...FIREBASE].map((url) => new Request(url, { cache: 'reload' })))));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('message', (e) => { if (e.data === 'update') self.skipWaiting(); });

self.addEventListener('fetch', (e) => {
  const { request } = e;
  const own = request.url.startsWith(self.registration.scope) || FIREBASE.includes(request.url);
  if (request.method !== 'GET' || !own) return;
  const key = request.mode === 'navigate' ? 'index.html' : request;
  e.respondWith(caches.open(VERSION).then((cache) => cache.match(key)).then((hit) => hit ?? fetch(request)));
});

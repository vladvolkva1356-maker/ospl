/* Офлайн-режим. В каждом новом выпуске увеличивай VERSION — приложение покажет «Доступна новая версия». */
const VERSION = 'v5';
const PREFIX = 'deutsch-';               // на github.io у всех твоих сайтов общий адрес, поэтому трогаем только свои кэши
const CACHE = PREFIX + VERSION;
const FILES = [
  './', 'index.html', 'styles.css', 'manifest.json',
  'js/core.js', 'js/cards.js', 'js/learn.js', 'js/dict.js', 'js/app.js',
  'data/de_words.json', 'data/de_lessons.json', 'data/de_dialogs.json', 'data/de_registers.json', 'data/de_trainers.json', 'data/de_glossary.json',
  ...['words', 'lessons', 'dialogs', 'registers', 'glossary', 'pron'].map((n) => `data/en_${n}.json`),
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png', 'icons/apple-touch-icon.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))));
});
self.addEventListener('message', (e) => { if (e.data === 'skip') self.skipWaiting(); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith(PREFIX) && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith(caches.open(CACHE).then(async (cache) => {
    const hit = await cache.match(req, { ignoreSearch: true });
    if (hit) return hit;
    try { return await fetch(req); }
    catch (err) { return (req.mode === 'navigate' && (await cache.match('index.html'))) || Response.error(); }
  }));
});

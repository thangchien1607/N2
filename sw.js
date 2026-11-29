const CACHE_PREFIX = 'language-study-';
const CACHE = CACHE_PREFIX + 'v3';
const APP_FILES = [
  './', 'index.html', 'japanese.html', 'english.html',
  'Japanese/index.html', 'Japanese/kanji-data.js', 'Japanese/vocab-data.js',
  'Japanese/grammar-data.js', 'Japanese/adverbs-data.js', 'Japanese/affixes-data.js',
  'English/index.html', 'English/english-data.js',
  'study.js', 'study.css', 'manifest.webmanifest', 'icon.svg',
];
const APP_URLS = new Set(APP_FILES.map(file => new URL(file, self.registration.scope).href));

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll([...APP_URLS].map(url => new Request(url, {cache: 'reload'})));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    const oldCaches = keys.filter(key => key === 'n2-v4' || (key.startsWith(CACHE_PREFIX) && key !== CACHE));
    await Promise.all(oldCaches.map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || !APP_URLS.has(request.url)) return;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const response = await fetch(request, {cache: 'no-cache'});
      if (response.ok) {
        await cache.put(request, response.clone()).catch(() => {});
        return response;
      }
      return (await cache.match(request)) ?? response;
    } catch {
      return (await cache.match(request)) ?? Response.error();
    }
  })());
});

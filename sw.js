/* Cache only the app shell; market APIs always require a network connection. */
const CACHE = 'candrix-shell-v0.3.1-countertrend';
const SHELL = ['/', '/index.html', '/styles.css', '/app.js', '/analytics.js', '/strategy.js', '/vendor/lightweight-charts.js', '/manifest.webmanifest', '/icon-192.webp', '/icon-512.webp'];
self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith('candrix-shell-') && key !== CACHE).map(key => caches.delete(key)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin || !SHELL.includes(url.pathname) || url.search) return;
  event.respondWith(fetch(event.request).then(response => {
    if (response.ok) {
      const copy = response.clone();
      event.waitUntil(caches.open(CACHE).then(cache => cache.put(event.request, copy)));
    }
    return response;
  }).catch(async () => {
    const response = await caches.match(event.request);
    return response || new Response('The application file is not available in the offline cache.', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  }));
});

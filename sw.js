// Сначала сеть, чтобы правки доходили сразу; без сети или на плохой связи — сохранённая копия.
const CACHE = 'shirma-1';
const FILES = ['./', 'index.html', 'style.css', 'story.js', 'engine.js', 'art.js', 'app.js', 'manifest.webmanifest', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('shirma-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const { request } = e;
  if (request.method !== 'GET' || new URL(request.url).origin !== location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const kept = () => cache.match(request, { ignoreSearch: true }).then(r => r || (request.mode === 'navigate' ? cache.match('index.html') : undefined));
    const net = fetch(request).then(r => { if (r.ok) cache.put(request, r.clone()); return r; });
    const slow = new Promise(ok => setTimeout(ok, 3000)).then(kept);
    try { return (await Promise.race([net, slow])) || await net; } catch { return (await kept()) || Response.error(); }
  })());
});

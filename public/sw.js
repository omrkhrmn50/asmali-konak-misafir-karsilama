/* Panel service worker: uygulama kabuğunu önbelleğe alır (ağ öncelikli), API'ye dokunmaz. */
const CACHE = 'panel-v10';
const SHELL = ['/', '/index.html', '/styles.css', '/app.js', '/core.js', '/modules/inbox.js', '/modules/groups.js', '/modules/mice.js', '/modules/leads.js', '/modules/rooms.js', '/modules/admin.js', '/modules/chatreport.js', '/manifest.webmanifest'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL).catch(() => {}))); self.skipWaiting(); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k))))); self.clients.claim(); });
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.pathname.startsWith('/api/')) return;      // API ve yazma istekleri her zaman ağdan
  e.respondWith(
    fetch(e.request).then((r) => { if (r.ok && url.origin === location.origin) caches.open(CACHE).then((c) => c.put(e.request, r.clone())); return r; })
      .catch(() => caches.match(e.request).then((m) => m || (e.request.mode === 'navigate' ? caches.match('/index.html') : undefined)))
  );
});

// 인터넷이 있으면 새 파일을, 없으면 받아 둔 파일을 내준다. 문장은 여기서 다루지 않는다(보관함 주소는 다른 곳이라 그대로 지나간다).
const F = ['./', 'index.html', 'p.css', 'p.js', 'sub.js', 'sound.js', 'box.js', 'manifest.webmanifest', 'icon-180.png', 'icon-512.png'], N = 'phone';
self.addEventListener('install', (e) => { self.skipWaiting(); e.waitUntil(caches.open(N).then((c) => c.addAll(F.map((f) => new Request(f, { cache: 'reload' }))))); });
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.includes('/box/')) return;
  e.respondWith((async () => { const c = await caches.open(N), old = await c.match(e.request, { ignoreSearch: true }), net = fetch(e.request, { cache: 'no-cache' }).then((r) => { if (r.ok) c.put(e.request, r.clone()); return r; }); if (!old) return net; return Promise.race([net.catch(() => old), new Promise((r) => setTimeout(() => r(old), 2500))]); })());
});

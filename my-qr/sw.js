/* Keeps the page My QR code on the phone, so a code that was opened once also shows with no signal. The newest from the internet always comes first.
 * It answers only for this page and the files below. The code itself is kept by the page (index.html), never here. */
const PREFIX = 'duty-myqr-', VERSION = PREFIX + '2', FILES = ['./', '../lib/qrcode.js', '../lib/countdown.js', '../scanner/logo.png'].map((f) => new URL(f, self.location).pathname);
self.addEventListener('install', (e) => e.waitUntil(caches.open(VERSION).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((x) => x.startsWith(PREFIX) && x !== VERSION).map((x) => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url), path = u.pathname.replace(/index\.html$/, '');
  if (e.request.method !== 'GET' || u.origin !== self.location.origin || !FILES.includes(path)) return;
  e.respondWith(fetch(e.request).then((r) => { if (!r.ok) throw new Error('not found'); return r; }).catch(() => caches.open(VERSION).then((c) => c.match(path)).then((r) => r || Response.error())));
});

// Netz zuerst (damit Updates sofort ankommen), ohne Netz aus dem Zwischenspeicher
const C = 'essensplan-20';
const DATEIEN = ['./', 'index.html', 'config.js', 'css/stil.css', 'js/app.js', 'js/daten.js', 'js/rechnen.js', 'js/speicher.js', 'js/scan.js', 'js/kueche.js', 'firebase/firebase-app.js', 'firebase/firebase-auth.js', 'firebase/firebase-firestore.js', 'fonts/bricolage.woff2', 'icons/icon-192.png', 'manifest.webmanifest'];
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(C).then(c => c.addAll(DATEIEN))); });
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('essensplan-') && x !== C).map(x => caches.delete(x)))).then(() => clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET') return;
  if (u.origin === location.origin) e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(r => { if (r.ok) { const k = r.clone(); caches.open(C).then(c => c.put(e.request, k)); } return r; }).catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || Response.error())));
});

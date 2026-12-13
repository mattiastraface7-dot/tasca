// Rete prima, cache come ripiego: l'app si apre anche senza connessione.
const C = 'tasca-10';
const F = ['./', 'index.html', 'calc.js', 'manifest.webmanifest', 'icon.svg', 'fonts/inter.woff2', 'fonts/spacegrotesk.woff2'];
addEventListener('install', e => e.waitUntil(caches.open(C).then(c => c.addAll(F))));
addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== C).map(x => caches.delete(x))))));
addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request).then(r => { const c = r.clone(); caches.open(C).then(x => x.put(e.request, c)); return r; }).catch(() => caches.match(e.request)));
});

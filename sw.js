// Rete prima, cache come ripiego: l'app si apre anche senza connessione. no-cache = chiede sempre al server se il file è cambiato (GitHub Pages tiene i file in cache 10 minuti, così una versione nuova arrivava in ritardo).
const C = 'tasca-19';
const F = ['./', 'index.html', 'calc.js', 'manifest.webmanifest', 'icon.svg', 'fonts/inter.woff2', 'fonts/spacegrotesk.woff2'];
addEventListener('install', e => { skipWaiting(); e.waitUntil(caches.open(C).then(c => c.addAll(F.map(u => new Request(u, { cache: 'reload' }))))); }); // subito attivo, senza aspettare che l'app venga chiusa
addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== C).map(x => caches.delete(x)))).then(() => clients.claim())));
addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(r => { const c = r.clone(); caches.open(C).then(x => x.put(e.request, c)); return r; }).catch(() => caches.match(e.request)));
});

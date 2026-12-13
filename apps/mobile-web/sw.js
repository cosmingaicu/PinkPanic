// Service worker FestivalOS (EVE-08 offline cache).
// Strategie: întâi rețeaua (ca să vezi mereu codul/datele noi), iar dacă pică
// Wi-Fi-ul sau serverul -> ultima versiune salvată. POST-urile (SOS, publish) nu se cache-uiesc.
const CACHE = 'festivalos-v42';
const SHELL = [
  './', './index.html', './styles.css', './app.js', './api.js', './realtime.js', './map3d.js',
  './sos.html', './sos.js', './sos-client.js', './sos.css', './responders-layer.js',
  './sos-gps.js', './real-map.js', './echipaj.html', './echipaj.js', './echipaj.css', '/vendor/leaflet/leaflet.js', '/vendor/leaflet/leaflet.css',
  './lineup.html', './lineup.js', './lineup-core.js', './lineup.css', './offline.js',
  './vibe.js', './gps-core.js', './offline-route.js', './pdr-core.js', './explore.js', '/api/stands', './avatar.js', './avatar-maria.js', './wrapped.js', './wrapped-core.js', './advisories.js', './angel-alert.js', './cam-clip.js', './inger.html', './inger.js', './install.js', './intro.js', './wall.js', './fall.js', './fall-core.js', './manifest.webmanifest', './fonts/plus-jakarta-sans-latin-wght-normal.woff2', './fonts/plus-jakarta-sans-latin-ext-wght-normal.woff2', './icons/icon-192.png', './icons/apple-touch-icon.png',
  '/api/map', '/api/lineup', '/api/routes/version',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => Promise.allSettled(SHELL.map((u) => c.add(u)))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/sos')) return; // starea unui SOS: niciodată din cache
  e.respondWith(
    fetch(req, { cache: 'no-cache' }) // revalidăm mereu: după un git pull telefonul ia imediat codul nou
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          // fără query string pentru API (ex. /api/map?x) -> o singură intrare
          caches.open(CACHE).then((c) => c.put(url.pathname.startsWith('/api/') ? url.pathname : req, copy));
        }
        return res;
      })
      .catch(async () => {
        const c = await caches.open(CACHE);
        return (await c.match(url.pathname.startsWith('/api/') ? url.pathname : req, { ignoreSearch: true }))
          ?? (req.mode === 'navigate' ? await c.match('./index.html') : undefined)
          ?? new Response(JSON.stringify({ error: 'offline' }), { status: 503, headers: { 'content-type': 'application/json' } });
      }),
  );
});

// Harta reală (GPS, străzi) pentru SOS: folosită de echipaj.js și sos-gps.js.
let loading = null;
function loadLeaflet() {
  loading ??= new Promise((resolve, reject) => {
    const css = Object.assign(document.createElement('link'), { rel: 'stylesheet', href: '/vendor/leaflet/leaflet.css' });
    const js = Object.assign(document.createElement('script'), { src: '/vendor/leaflet/leaflet.js' });
    js.onload = () => resolve(window.L);
    js.onerror = () => { loading = null; js.remove(); reject(new Error('harta nu s-a încărcat')); };
    document.head.append(css, js);
  });
  return loading;
}

const PIN = { victim: '🆘', responder: '🏃' };

/** @returns {{ draw(live): Promise<void>, destroy(): void }} live = { victim, responder, route } */
export function createRealMap(box) {
  let map = null;
  let moved = false;
  let layers = {};
  return {
    async draw(live) {
      const L = await loadLeaflet();
      const points = [live.victim, live.responder].filter(Boolean).map((p) => [p.lat, p.lng]);
      if (!points.length || !box.offsetWidth) return; // ascunsă sau fără poziții
      if (!map) {
        map = L.map(box);
        L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(map);
        map.on('dragstart', () => { moved = true; });
      }
      map.invalidateSize({ animate: false });
      if (!moved) map.fitBounds(L.latLngBounds([...points, ...(live.route?.coordinates ?? [])]), { padding: [36, 36], maxZoom: 18, animate: false });
      for (const l of Object.values(layers)) l.remove();
      layers = {};
      if (live.route) {
        layers.route = L.polyline(live.route.coordinates, { color: '#ff2d55', weight: 6, opacity: 0.85, dashArray: live.route.kind === 'straight' ? '4 10' : null });
      }
      for (const role of ['victim', 'responder']) {
        const p = live[role];
        if (p) layers[role] = L.marker([p.lat, p.lng], { icon: L.divIcon({ className: '', html: `<div class="live-pin ${role}">${PIN[role]}</div>`, iconSize: [34, 34], iconAnchor: [17, 17] }) });
      }
      for (const l of Object.values(layers)) l.addTo(map);
    },
    destroy() { map?.remove(); map = null; layers = {}; moved = false; },
  };
}

export const fmtMeters = (m) => (m < 1000 ? `${m} m` : `${(m / 1000).toFixed(1)} km`);
export const fmtMinutes = (s) => (s < 60 ? 'sub 1 min' : `~${Math.round(s / 60)} min`);
export const routeText = (r) => `${fmtMeters(r.meters)} ${r.kind === 'straight' ? 'în linie dreaptă' : 'pe jos'} · ${fmtMinutes(r.seconds)}`;
export const ageText = (p) => (!p ? '' : p.ageSec > 20 ? `poziție veche de ${p.ageSec} s` : `poziție actuală${p.accuracy ? `, precizie ±${Math.round(p.accuracy)} m` : ''}`);

/** Urmărește GPS-ul. onError(mesaj) primește '' când revine. @returns stop() */
export function watchGps(onPosition, onError) {
  // 📱 aplicația nativă (Capacitor): GPS-ul vine din pluginul nativ, merge și pe http://IP
  const cap = window.Capacitor;
  if (cap?.isNativePlatform?.()) {
    const G = cap.registerPlugin('Geolocation');
    let id = null;
    let stopped = false;
    (async () => {
      try { await G.requestPermissions?.(); } catch { /* întreabă oricum la prima citire */ }
      id = await G.watchPosition({ enableHighAccuracy: true, maximumAge: 2000, timeout: 20000 }, (pos, err) => {
        if (stopped) return;
        if (err || !pos) { onError(String(err?.message ?? '').includes('denied') ? 'Locația e blocată. Permite-o din Setări > PINK PANIC.' : 'Caut încă semnal GPS. Încearcă afară sau lângă o fereastră.'); return; }
        onError('');
        onPosition({ lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: pos.coords.accuracy });
      });
    })().catch(() => onError('Nu pot porni GPS-ul pe telefon.'));
    return () => { stopped = true; if (id != null) G.clearWatch({ id }).catch?.(() => {}); };
  }
  if (!window.isSecureContext || !navigator.geolocation) {
    onError('GPS-ul merge doar pe adresa https sau pe localhost.');
    return () => {};
  }
  const id = navigator.geolocation.watchPosition(
    ({ coords }) => { onError(''); onPosition({ lat: coords.latitude, lng: coords.longitude, accuracy: coords.accuracy }); },
    (err) => onError(err.code === 1 ? 'Locația e blocată. Permite-o din setările browserului și reîncarcă pagina.' : 'Caut încă semnal GPS. Încearcă afară sau lângă o fereastră.'),
    { enableHighAccuracy: true, maximumAge: 2000, timeout: 20000 },
  );
  return () => navigator.geolocation.clearWatch(id);
}

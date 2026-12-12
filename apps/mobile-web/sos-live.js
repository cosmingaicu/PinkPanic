// Alerta live cu GPS real, pentru ambele telefoane:
//   sos-live.html  = persoana care cere ajutor (vede cum vine salvatorul)
//   salvator.html  = salvatorul (disponibil -> alertă -> rută -> am ajuns)
// id-ul și cheia stau după "#", deci nu ajung în logurile serverului.
/* global L */
const $ = (id) => document.getElementById(id);
const BASE = window.FESTIVAL_API ?? '';
const ROLE = document.body.dataset.role;
const ACTIVE_KEY = 'festivalos.sos.alert';
const CATEGORY = { medical: 'Urgență medicală', lost: 'Persoană pierdută', security: 'Persoană în pericol', other: 'Cerere de ajutor' };

let alertRef = null; // { id, key }
let gpsError = '';
let netError = '';
let map = null;
let layers = {};
let timer = null;
let lastStatus = null;
let lastPost = 0;

async function api(method, path, body) {
  const res = await fetch(`${BASE}/api/sos-alerts${path}`, {
    method,
    headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(alertRef ? { 'x-sos-key': alertRef.key } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error ?? `HTTP ${res.status}`), { status: res.status });
  return data;
}

// ---------- GPS ----------
let watchId = null;
function watchGps(onPosition) {
  if (watchId !== null) return;
  if (!window.isSecureContext || !navigator.geolocation) {
    gpsError = 'Locația merge doar prin adresa https (tunel) sau pe localhost.';
    return;
  }
  watchId = navigator.geolocation.watchPosition(
    ({ coords }) => {
      gpsError = '';
      onPosition({ lat: coords.latitude, lng: coords.longitude, accuracy: coords.accuracy });
    },
    (err) => {
      gpsError = err.code === 1
        ? 'Nu am voie să folosesc locația. Permite accesul din setările browserului și reîncarcă pagina.'
        : 'Nu găsesc încă locația GPS. Încearcă afară sau lângă o fereastră.';
      showError();
    },
    { enableHighAccuracy: true, maximumAge: 2000, timeout: 20000 },
  );
}
function stopGps() {
  if (watchId !== null) navigator.geolocation.clearWatch(watchId);
  watchId = null;
}

// ecranul stins oprește GPS-ul în browser
async function keepAwake() {
  try { await navigator.wakeLock?.request('screen'); } catch { /* baterie slabă sau nesuportat */ }
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && watchId !== null) keepAwake();
});

function showError() {
  $('error').textContent = [netError, gpsError].filter(Boolean).join(' ');
  if ($('standby') && !alertRef) $('standby-state').textContent = netError || gpsError || 'Aștept alerte…';
}

// ---------- hartă ----------
const pin = (role) => L.divIcon({ className: '', html: `<div class="live-pin ${role}">${role === 'victim' ? '🆘' : '🏃'}</div>`, iconSize: [34, 34], iconAnchor: [17, 17] });

function drawMap(v) {
  const has = v.victim || v.responder;
  $('live-map').classList.toggle('hidden', !has);
  if (!has || !window.L) return;
  if (!map) {
    map = L.map('live-map');
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(map);
    map.on('dragstart', () => { map.userMoved = true; });
  }
  for (const role of ['victim', 'responder']) {
    const p = v[role];
    if (!p) { layers[role]?.remove(); delete layers[role]; continue; }
    if (layers[role]) layers[role].setLatLng([p.lat, p.lng]);
    else layers[role] = L.marker([p.lat, p.lng], { icon: pin(role) });
  }
  layers.route?.remove();
  layers.route = v.route && L.polyline(v.route.coordinates, { color: '#ff2d55', weight: 6, opacity: 0.85, dashArray: v.route.kind === 'straight' ? '4 10' : null });
  const points = [v.victim, v.responder].filter(Boolean).map((p) => [p.lat, p.lng]);
  // poziționăm harta înainte să adăugăm straturile; dacă utilizatorul a mutat-o, o lăsăm
  if (!map.userMoved) map.fitBounds(L.latLngBounds([...points, ...(v.route?.coordinates ?? [])]), { padding: [40, 40], maxZoom: 18, animate: false });
  for (const l of Object.values(layers)) l?.addTo(map);
}

// ---------- texte ----------
const fmtMeters = (m) => (m < 1000 ? `${m} m` : `${(m / 1000).toFixed(1)} km`);
const fmtTime = (s) => (s < 60 ? 'sub 1 min' : `~${Math.round(s / 60)} min`);
const SMS_NOTE = {
  pending: 'Trimit SMS-ul către salvator…',
  sent: 'Cererea de SMS către salvator a plecat. Aștept să răspundă.',
  console: 'SMS-ul NU a fost trimis: nu e configurat încă (mod test).',
  failed: 'SMS-ul NU a putut fi trimis. Cere ajutor cuiva din apropiere.',
  limited: 'SMS-ul NU a fost trimis: prea multe alerte în ultimele minute.',
};
const TITLES = {
  victim: { sent: 'Alertă înregistrată', accepted: 'Ajutorul vine spre tine', arrived: 'Salvatorul a ajuns', resolved: 'Rezolvat', cancelled: 'Alertă anulată' },
  responder: { sent: 'ALERTĂ', accepted: 'Mergi spre persoană', arrived: 'Ai ajuns', resolved: 'Rezolvat', cancelled: 'Alerta a fost anulată' },
};

function render(v) {
  if (v.status !== lastStatus) {
    navigator.vibrate?.(ROLE === 'responder' && v.status === 'sent' ? [400, 150, 400, 150, 400] : [80, 60, 80]);
    renderActions(v);
    lastStatus = v.status;
  }
  const closed = v.status === 'resolved' || v.status === 'cancelled';
  $('title').textContent = ROLE === 'responder' && v.status === 'sent' ? `🚨 ${CATEGORY[v.category]}` : TITLES[ROLE][v.status];
  $('note').textContent = ROLE === 'victim'
    ? (v.status === 'sent' ? SMS_NOTE[v.sms] : v.status === 'accepted' ? 'Rămâi pe loc dacă poți și ține pagina deschisă.' : '')
    : [v.message && `„${v.message}”`, !v.victim && !closed && `Fără GPS de la persoană.${v.placeLabel ? ` Loc ales: ${v.placeLabel}.` : ''}`].filter(Boolean).join(' · ');

  $('eta').classList.toggle('hidden', !v.route || v.status === 'arrived');
  if (v.route) {
    const p = ROLE === 'victim' ? v.responder : v.victim;
    const straight = v.route.kind === 'straight' ? ' în linie dreaptă' : ' pe jos';
    $('eta-title').textContent = `${fmtMeters(v.route.meters)}${straight}`;
    $('eta-meta').textContent = p?.ageSec > 20
      ? `poziție veche de ${p.ageSec} s`
      : `poziție actualizată${p?.accuracy ? `, precizie ±${Math.round(p.accuracy)} m` : ''}`;
    $('eta-time').textContent = fmtTime(v.route.seconds);
  }
  drawMap(v);
  const maps = $('maps-link');
  if (maps) {
    maps.classList.toggle('hidden', !v.victim);
    if (v.victim) maps.href = `https://www.google.com/maps/dir/?api=1&destination=${v.victim.lat},${v.victim.lng}&travelmode=walking`;
  }
  showError();
  if (closed) {
    clearInterval(timer);
    timer = null;
    stopGps();
    if (ROLE === 'victim') localStorage.removeItem(ACTIVE_KEY);
  }
}

function renderActions(v) {
  const box = $('actions');
  box.replaceChildren();
  const button = (text, status, cls = 'btn primary', ask) => {
    const b = document.createElement('button');
    b.className = cls;
    b.textContent = text;
    b.addEventListener('click', async () => {
      if (ask && !confirm(ask)) return;
      b.disabled = true;
      try { netError = ''; render(await api('POST', `/${alertRef.id}/status`, { status })); } catch (e) { netError = e.message; showError(); b.disabled = false; }
    });
    box.append(b);
  };
  const link = (text, href, id) => {
    const a = document.createElement('a');
    a.className = 'btn';
    a.textContent = text;
    a.href = href;
    if (id) { a.id = id; a.target = '_blank'; a.rel = 'noopener'; }
    box.append(a);
  };
  const closed = v.status === 'resolved' || v.status === 'cancelled';
  if (ROLE === 'victim') {
    if (closed) link('Înapoi la hartă', './');
    else button('Anulează alerta', 'cancelled', 'btn', 'Sigur anulezi? Salvatorul va vedea că nu mai e nevoie de el.');
  } else {
    if (v.status === 'sent') button('Răspund, pornesc acum', 'accepted');
    if (v.status === 'accepted') button('Am ajuns', 'arrived');
    if (v.status === 'arrived') button('Rezolvat', 'resolved');
    if (!closed) link('Deschide în Google Maps', '#', 'maps-link');
  }
}

// ---------- flux ----------
async function poll() {
  try {
    const view = await api('GET', `/${alertRef.id}`);
    netError = '';
    if (timer) render(view);
  } catch (e) {
    if (e.status === 404) {
      clearInterval(timer);
      timer = null;
      stopGps();
      if (ROLE === 'victim') localStorage.removeItem(ACTIVE_KEY);
      $('title').textContent = 'Alerta nu mai există';
      $('actions').replaceChildren();
      netError = 'Serverul a fost repornit sau linkul e greșit.';
    } else netError = 'Fără legătură cu serverul, reîncerc…';
    showError();
  }
}

function startLive(id, key) {
  alertRef = { id, key };
  $('standby')?.classList.add('hidden');
  $('live').classList.remove('hidden');
  keepAwake();
  stopGps();
  watchGps((p) => {
    if (Date.now() - lastPost < 2000) return;
    lastPost = Date.now();
    api('POST', `/${id}/position`, p).catch(() => {}); // poll() arată problemele de rețea
  });
  timer = setInterval(poll, 2000);
  poll();
}

function setupStandby(code) {
  const form = $('standby');
  form.classList.remove('hidden');
  $('code').value = code ?? '';
  let position;
  let waiting = null;
  const ping = async () => {
    try {
      const out = await api('POST', '/standby', { code: $('code').value.trim(), ...(position ? { position } : {}) });
      netError = '';
      if (!waiting) return;
      if (out.alert) {
        clearInterval(waiting);
        waiting = null;
        history.replaceState(null, '', `#id=${out.alert.id}&k=${out.alert.key}`);
        startLive(out.alert.id, out.alert.key);
        return;
      }
    } catch (e) {
      netError = e.status ? e.message : 'Fără legătură cu serverul, reîncerc…';
      if (e.status === 403) {
        clearInterval(waiting);
        waiting = null;
        stopGps();
        $('standby-go').disabled = false;
      }
    }
    showError();
  };
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (waiting) return;
    $('standby-go').disabled = true;
    $('standby-state').textContent = 'Pornesc…';
    keepAwake();
    watchGps((p) => { position = p; });
    waiting = setInterval(ping, 3000);
    ping();
  });
}

const params = new URLSearchParams(location.hash.slice(1));
if (params.get('id') && params.get('k')) startLive(params.get('id'), params.get('k'));
else if (ROLE === 'responder') setupStandby(params.get('cod'));
else location.replace('./sos.html');
// alt link din SMS deschis în același tab
window.addEventListener('hashchange', () => location.reload());

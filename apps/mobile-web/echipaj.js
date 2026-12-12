// Telefonul echipajului SOS (Ana). Login cu rolul „crew” -> alertă -> preluat -> ajuns -> rezolvat.
// Alertele vin instant pe /ws; un ping la 3 s acoperă căderile de rețea și trimite poziția GPS.
import { createRespondersLayer, fmtEta } from './responders-layer.js';
import { ageText, createRealMap, fmtMeters, fmtMinutes, watchGps } from './real-map.js';

const $ = (id) => document.getElementById(id);
const BASE = window.FESTIVAL_API ?? '';
const SESSION = 'festivalos.crew';
const SVG = 'http://www.w3.org/2000/svg';
const CATEGORY = { medical: '🩺 Urgență medicală', lost: '🧭 Persoană pierdută', security: '🛡️ Persoană în pericol', other: '💬 Cerere de ajutor' };
const NEXT = { // statusul curent -> butonul următor
  new: ['Am preluat', 'assigned'], acknowledged: ['Am preluat', 'assigned'], assigned: ['Am ajuns', 'on_scene'], on_scene: ['Rezolvat', 'resolved'],
};
const DISPATCHED = 'dispatched'; // misiune pornită din panoul operatorului, fără SOS în /api/sos

let session = null; // { token, teamId }
let graph = null;
let position = null;
let gpsError = '';
let current = null;
let wanted = new URLSearchParams(location.hash.slice(1)).get('sos'); // linkul din SMS
let tab = null; // null = aleasă automat
let layer = null;
let realMap = createRealMap($('real-map'));
let stopGps = () => {};
let ws = null;
let timer = null;
let busy = false;
let again = false;
let audio = null;
const alerted = new Set();

async function api(method, path, body) {
  const res = await fetch(BASE + path, {
    method,
    headers: { ...(session ? { authorization: `Bearer ${session.token}` } : {}), ...(body ? { 'content-type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error ?? `HTTP ${res.status}`), { status: res.status });
  return data;
}

// ---------- alertă: sunet + vibrație ----------
function unlockAudio() { // browserele cer o atingere înainte de orice sunet
  const Ctx = window.AudioContext ?? window.webkitAudioContext;
  if (!Ctx) return;
  audio ??= new Ctx();
  audio.resume?.().catch(() => {});
}
function ring() {
  navigator.vibrate?.([500, 200, 500, 200, 500]);
  if (!audio) return;
  for (let i = 0; i < 6; i++) {
    const at = audio.currentTime + i * 0.35;
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.type = 'square';
    osc.frequency.value = i % 2 ? 660 : 990;
    gain.gain.setValueAtTime(0.25, at);
    gain.gain.exponentialRampToValueAtTime(0.001, at + 0.3);
    osc.connect(gain).connect(audio.destination);
    osc.start(at);
    osc.stop(at + 0.3);
  }
}
async function keepAwake() { // ecranul stins oprește GPS-ul și alertele în browser
  try { await navigator.wakeLock?.request('screen'); } catch { /* nesuportat */ }
}

// ---------- date ----------
async function refresh() {
  if (!session) return;
  if (busy) { again = true; return; }
  busy = true;
  try {
    const [inbox, snapshot] = await Promise.all([
      api('POST', '/api/sos-crew/ping', { teamId: session.teamId, ...(position ? { position } : {}) }),
      api('GET', '/api/responders'),
    ]);
    if (!session) return;
    $('error').textContent = '';
    render(inbox.sos, snapshot);
  } catch (e) {
    if (e.status === 401 || e.status === 403) return logout('Codul de echipaj nu mai e valabil.');
    $('error').textContent = e.status ? e.message : 'Fără legătură cu serverul, reîncerc…';
  } finally {
    busy = false;
    if (again) { again = false; refresh(); }
  }
}

function pick(list, snapshot) {
  // venit din alerta 😇 (echipaj.html#sos=ID): arătăm exact SOS-ul acela, nu unul vechi rămas deschis
  const chosen = wanted && list.find((s) => s.id === wanted);
  if (chosen) return chosen;
  const mission = snapshot.missions.find((m) => m.teamId === session.teamId);
  const mine = list.find((s) => s.assignedTeam === session.teamId) ?? (mission && list.find((s) => s.id === mission.sosId));
  if (mine) return mine;
  if (mission) {
    const label = graph?.nodes.find((n) => n.id === mission.targetNodeId)?.label;
    return { id: mission.sosId, status: DISPATCHED, category: 'other', location: { label }, live: {} };
  }
  return list.find((s) => s.id === wanted) ?? list[list.length - 1] ?? null;
}

function render(list, snapshot) {
  const sos = pick(list, snapshot);
  if (sos?.id !== current?.id) {
    realMap.destroy();
    realMap = createRealMap($('real-map'));
    tab = null;
  }
  current = sos;
  const mission = sos && snapshot.missions.find((m) => m.sosId === sos.id);
  const free = !sos || sos.status === 'new' || sos.status === 'acknowledged';
  $('state').textContent = [
    sos ? '' : 'Ești în tură. Aștept alerte, ține pagina deschisă.',
    free && list.length > 1 ? `${list.length} SOS-uri deschise.` : '',
    gpsError,
  ].filter(Boolean).join(' ');
  $('card').classList.toggle('hidden', !sos);
  layer?.update({ serverTime: snapshot.serverTime, missions: mission ? [mission] : [], teams: [] });
  if (!sos) return;

  if (!alerted.has(sos.id)) {
    alerted.add(sos.id);
    if (sos.status !== 'on_scene') ring();
  }
  // a ajuns pe ecranul unui echipaj -> persoana vede „Primit de echipă”
  if (sos.status === 'new') api('PATCH', `/api/sos/${sos.id}`, { status: 'acknowledged' }).catch(() => {});

  $('alert-box').classList.toggle('crew-alert', free);
  $('title').textContent = sos.status === DISPATCHED ? '🚨 Trimis de operator' : CATEGORY[sos.category];
  const place = sos.location.label ?? graph?.nodes.find((n) => n.id === sos.location.nodeId)?.label;
  $('details').textContent = [place && `📍 ${place}`, sos.message && `„${sos.message}”`].filter(Boolean).join(' · ');

  const { live } = sos;
  const real = !!live.victim;
  const view = tab ?? (real ? 'real' : 'festival');
  $('tabs').classList.toggle('hidden', !real);
  $('tab-real').setAttribute('aria-pressed', String(view === 'real'));
  $('tab-festival').setAttribute('aria-pressed', String(view !== 'real'));
  $('real-map').classList.toggle('hidden', view !== 'real');
  $('festival-map').classList.toggle('hidden', view === 'real');
  placeTarget(sos);
  if (view === 'real') realMap.draw(live).catch(() => { $('error').textContent = 'Harta cu străzi nu se încarcă. Folosește Google Maps.'; });

  $('eta').classList.toggle('hidden', sos.status === 'on_scene' || !(view === 'real' ? live.route : mission));
  if (view === 'real' && live.route) {
    $('eta-title').textContent = `${fmtMeters(live.route.meters)} ${live.route.kind === 'straight' ? 'în linie dreaptă' : 'pe jos'}`;
    $('eta-meta').textContent = `persoana: ${ageText(live.victim)}`;
    $('eta-time').textContent = fmtMinutes(live.route.seconds);
  }
  const [label] = NEXT[sos.status] ?? ['Rezolvat'];
  $('action').textContent = label;
  $('maps-link').classList.toggle('hidden', !real);
  if (real) $('maps-link').href = `https://www.google.com/maps/dir/?api=1&destination=${live.victim.lat},${live.victim.lng}&travelmode=walking`;
}

async function act() {
  const sos = current;
  if (!sos) return;
  $('action').disabled = true;
  try {
    // La „Rezolvat” serverul închide și misiunea; cele din panou nu au SOS, le închidem direct.
    if (sos.status === DISPATCHED) await api('POST', `/api/responders/${encodeURIComponent(sos.id)}/finish`);
    else await api('PATCH', `/api/sos/${sos.id}`, { status: NEXT[sos.status][1], teamId: session.teamId });
    $('error').textContent = '';
    await refresh();
  } catch (e) {
    await refresh();
    $('error').textContent = e.message;
  } finally {
    $('action').disabled = false;
  }
}

// ---------- harta festivalului (graful + stratul Evei) ----------
const svgEl = (tag, attrs, parent) => {
  const n = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  parent.append(n);
  return n;
};
function drawFestival() {
  const svg = $('festival-map');
  const at = new Map(graph.nodes.map((n) => [n.id, n]));
  svg.replaceChildren();
  for (const e of graph.edges) {
    const a = at.get(e.from); const b = at.get(e.to);
    svgEl('line', { x1: a.x, y1: a.y, x2: b.x, y2: b.y, class: `edge${e.closed ? ' closed' : ''}` }, svg);
  }
  for (const n of graph.nodes.filter((x) => x.kind === 'location')) {
    svgEl('circle', { cx: n.x, cy: n.y, r: 1.6, class: 'loc' }, svg);
    svgEl('text', { x: n.x, y: n.y + 5, 'text-anchor': 'middle', class: 'lbl' }, svg).textContent = n.label;
  }
  svgEl('circle', { r: 2.4, class: 'sos-me', id: 'target', visibility: 'hidden' }, svg);
  layer = createRespondersLayer(svg, {
    onFrame: (_id, live) => {
      if ($('festival-map').classList.contains('hidden')) return;
      $('eta-title').textContent = live.arrived ? 'La destinație' : `${live.remainingMeters} m pe alei`;
      $('eta-meta').textContent = 'poziție simulată pe harta festivalului';
      $('eta-time').textContent = live.arrived ? '' : fmtEta(live.etaSeconds);
    },
  });
}
function placeTarget(sos) {
  const target = document.getElementById('target');
  if (!target) return;
  const n = graph.nodes.find((x) => x.id === sos.location.nodeId) ?? (Number.isFinite(sos.location.x) ? sos.location : null);
  target.setAttribute('visibility', n ? 'visible' : 'hidden');
  if (n) { target.setAttribute('cx', n.x); target.setAttribute('cy', n.y); }
}

// ---------- tură ----------
function connect() {
  ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
  ws.onmessage = (msg) => {
    let evt;
    try { evt = JSON.parse(msg.data); } catch { return; }
    if (/^(sos|responder)\./.test(evt?.type ?? '')) refresh();
  };
  ws.onclose = () => { if (session) setTimeout(() => session && connect(), 3000); };
}

async function startDuty(next) {
  session = next;
  await api('POST', '/api/sos-crew/ping', { teamId: next.teamId }); // verifică și codul
  localStorage.setItem(SESSION, JSON.stringify(next));
  $('login').classList.add('hidden');
  $('duty').classList.remove('hidden');
  $('logout').classList.remove('hidden');
  if (graph && !layer) drawFestival();
  keepAwake();
  stopGps = watchGps((p) => { position = p; }, (msg) => { gpsError = msg; });
  connect();
  timer = setInterval(refresh, 3000);
  refresh();
}

function logout(message = '') {
  session = null;
  localStorage.removeItem(SESSION);
  clearInterval(timer);
  stopGps();
  ws?.close();
  current = null;
  $('duty').classList.add('hidden');
  $('logout').classList.add('hidden');
  $('login').classList.remove('hidden');
  $('login-error').textContent = message;
}

async function main() {
  $('action').addEventListener('click', act);
  $('logout').addEventListener('click', () => logout());
  $('tab-real').addEventListener('click', () => { tab = 'real'; refresh(); });
  $('tab-festival').addEventListener('click', () => { tab = 'festival'; refresh(); });
  document.addEventListener('pointerdown', unlockAudio);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && session) { keepAwake(); refresh(); } });
  window.addEventListener('hashchange', () => { wanted = new URLSearchParams(location.hash.slice(1)).get('sos'); refresh(); });
  $('login').addEventListener('submit', async (e) => {
    e.preventDefault();
    unlockAudio();
    $('login-go').disabled = true;
    $('login-error').textContent = '';
    try { await startDuty({ token: $('code').value.trim(), teamId: $('team').value }); } catch (err) {
      session = null;
      $('login-error').textContent = err.status === 401 || err.status === 403 ? 'Cod de echipaj greșit.' : err.status ? err.message : 'Nu ajung la server. Încearcă din nou.';
    }
    $('login-go').disabled = false;
  });

  try {
    const [map, snapshot] = await Promise.all([api('GET', '/api/map'), api('GET', '/api/responders')]);
    graph = map;
    for (const t of snapshot.teams) $('team').append(new Option(t.label, t.id));
  } catch { $('login-error').textContent = 'Nu ajung la server. Reîncarcă pagina.'; return; }

  try {
    const saved = JSON.parse(localStorage.getItem(SESSION));
    if (saved?.token) { $('team').value = saved.teamId; await startDuty(saved); }
  } catch { session = null; }
}
main();

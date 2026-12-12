// Pagina SOS de pe telefon (Eve). Formular + status + echipajul live pe hartă.
// API-ul SOS e al lui Cosmin; echipajele (rutare pe graf) sunt ale Evei: /api/responders.
import {
  SOS_CATEGORIES, SOS_STEPS, SOS_STATUS_LABEL, SOS_LIMITS,
  validateSos, buildSosRequest, createSosClient, SosError, checkSosAllowed, deviceId,
  safeUuid,
} from './sos-client.js';
import { createRespondersLayer, fmtEta, TEAM_STYLE } from './responders-layer.js';

const $ = (id) => document.getElementById(id);
const BASE = window.FESTIVAL_API ?? '';
const KEY = 'festivalos.sos.active';
const HIST = 'festivalos.sos.history';
const SVG = 'http://www.w3.org/2000/svg';
const client = createSosClient({ base: BASE, forceMock: window.FESTIVAL_SOS_MOCK === true });

const form = { category: null, nodeId: '', message: '', contactOk: true, notifyCrew: false };
let labels = {};
let graph = null;
let watcher = null;
let active = null;
let liveTimer = null;
let layer = null;
let lastReroutes = 0;
let arrivedOnce = false;

const history = () => { try { return JSON.parse(localStorage.getItem(HIST) ?? '[]'); } catch { return []; } };
const saveHistory = (h) => localStorage.setItem(HIST, JSON.stringify(h.slice(-10)));
const saveActive = () => (active ? localStorage.setItem(KEY, JSON.stringify(active)) : localStorage.removeItem(KEY));

async function api(method, path, body) {
  const res = await fetch(BASE + path, {
    method, headers: { authorization: 'Bearer ' + (globalThis.localStorage?.getItem('festivalos.token') || 'dev-operator-token'), ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) { const e = new Error(data.error ?? `HTTP ${res.status}`); e.status = res.status; throw e; }
  return data;
}

// ---------- formular ----------
function renderCats() {
  const box = $('cats');
  for (const [id, c] of Object.entries(SOS_CATEGORIES)) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'sos-cat';
    b.setAttribute('role', 'radio');
    b.setAttribute('aria-checked', 'false');
    b.dataset.cat = id;
    b.innerHTML = `<span class="ico" aria-hidden="true">${c.icon}</span><span></span>`;
    b.lastChild.textContent = c.label;
    b.addEventListener('click', () => {
      form.category = id;
      for (const x of box.children) x.setAttribute('aria-checked', String(x === b));
      $('err-category').textContent = '';
    });
    box.appendChild(b);
  }
}

async function loadPlaces() {
  const sel = $('where');
  try {
    graph = await api('GET', '/api/map');
    for (const n of graph.nodes.filter((x) => x.kind === 'location')) {
      labels[n.id] = n.label;
      sel.appendChild(new Option(n.label, n.id));
    }
  } catch {
    for (const [id, label] of [['gate', 'Intrare'], ['info', 'Info Point'], ['stage-main', 'Scena principală'], ['food', 'Food court']]) {
      labels[id] = label;
      sel.appendChild(new Option(label, id));
    }
  }
  const fromUrl = new URLSearchParams(location.search).get('node');
  if (fromUrl && labels[fromUrl]) {
    // locul vine din hartă (GPS / locația ta): nu mai întrebăm, doar arătăm unde te găsim
    sel.value = fromUrl;
    $('here-label').textContent = labels[fromUrl];
    $('here').classList.remove('hidden');
    sel.classList.add('hidden');
    $('where-lbl').classList.add('hidden');
    $('here-change').addEventListener('click', () => {
      $('here').classList.add('hidden');
      sel.classList.remove('hidden');
      $('where-lbl').classList.remove('hidden');
      sel.focus();
    }, { once: true });
  }
}

function readForm() {
  form.nodeId = $('where').value;
  form.message = $('message').value;
  form.contactOk = $('contact').checked;
  form.notifyCrew = $('crew').checked;
  form.locationLabel = labels[form.nodeId];
  form.reporterId = deviceId(localStorage);
}

function precheck() {
  readForm();
  const errors = validateSos(form);
  for (const k of ['category', 'location', 'message']) $('err-' + k).textContent = errors[k] ?? '';
  $('err-send').textContent = '';
  if (Object.keys(errors).length) { navigator.vibrate?.(80); return false; }
  const allowed = checkSosAllowed(history(), active, Date.now());
  if (!allowed.ok) { $('err-send').textContent = allowed.message; navigator.vibrate?.(80); return false; }
  return true;
}

// glisare (nu se poate declanșa dintr-o atingere accidentală)
function setupSlide() {
  const track = $('slide');
  const thumb = $('thumb');
  const fill = $('slide-fill');
  let startX = 0;
  let dx = 0;
  let dragging = false;
  const max = () => track.clientWidth - thumb.offsetWidth - 8;
  const paint = () => {
    thumb.style.transform = `translateX(${dx}px)`;
    fill.style.width = `${dx + 68}px`;
    track.setAttribute('aria-valuenow', String(Math.round((dx / max()) * 100)));
  };
  const reset = () => { track.classList.add('back'); dx = 0; paint(); setTimeout(() => track.classList.remove('back'), 260); };
  thumb.addEventListener('pointerdown', (e) => {
    if (track.classList.contains('disabled')) return;
    dragging = true;
    startX = e.clientX - dx;
    thumb.setPointerCapture(e.pointerId);
  });
  thumb.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    dx = Math.max(0, Math.min(max(), e.clientX - startX));
    paint();
  });
  const end = () => {
    if (!dragging) return;
    dragging = false;
    if (dx >= max() * 0.92) {
      dx = max();
      paint();
      if (precheck()) startCountdown();
      setTimeout(reset, 300);
    } else reset();
  };
  thumb.addEventListener('pointerup', end);
  thumb.addEventListener('pointercancel', end);
  // tastatură: săgeată dreapta de mai multe ori (accesibil, tot intenționat)
  track.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    dx = Math.max(0, Math.min(max(), dx + (e.key === 'ArrowRight' ? max() / 5 : -max() / 5)));
    paint();
    if (dx >= max()) { if (precheck()) startCountdown(); setTimeout(reset, 300); }
  });
}

// numărătoare 5 s cu Anulează
let cdTimer = null;
function startCountdown() {
  const box = $('countdown');
  const arc = $('cd-arc');
  const total = SOS_LIMITS.countdownSec;
  let left = total;
  box.classList.remove('hidden');
  $('cd-cancel').focus();
  const tick = () => {
    $('cd-num').textContent = String(left);
    arc.style.transition = 'none';
    arc.style.strokeDashoffset = String(326.7 * (1 - left / total));
    navigator.vibrate?.(30);
    if (left === 0) { stopCountdown(); submit(); return; }
    left -= 1;
    requestAnimationFrame(() => {
      arc.style.transition = 'stroke-dashoffset 1s linear';
      arc.style.strokeDashoffset = String(326.7 * (1 - left / total));
    });
    cdTimer = setTimeout(tick, 1000);
  };
  tick();
}
function stopCountdown() {
  clearTimeout(cdTimer);
  $('countdown').classList.add('hidden');
}

// ---------- 🆘 anunță gașca (prietenii din același cod PINK-XXXX) ----------
const myCrew = () => { try { return JSON.parse(localStorage.getItem('festivalos.crew.v1') ?? 'null'); } catch { return null; } };
const myCrewId = () => localStorage.getItem('festivalos.crewid.v1') ?? form.reporterId;
function myNick() {
  try { const n = JSON.parse(localStorage.getItem('festivalos.crew.avatars.v1') ?? 'null')?.me?.nickname; if (n) return n; } catch {}
  try { const n = JSON.parse(localStorage.getItem('festivalos.account.v1') ?? 'null')?.profile?.name; if (n) return n; } catch {}
  return 'Un prieten';
}
async function notifyCrew(record, request) {
  const crew = myCrew();
  if (!request.notifyCrew || !crew?.code) return;
  try {
    await api('POST', '/api/crew-sos', {
      code: crew.code, fromId: myCrewId(), name: myNick(), sosId: record.id, category: request.category,
      nodeId: request.location.nodeId, label: request.location.label, message: request.message,
    });
    $('crew-sent')?.classList.remove('hidden');
  } catch { /* gașca e un bonus: SOS-ul a plecat oricum */ }
}
function unnotifyCrew(sosId) {
  const crew = myCrew();
  if (crew?.code) api('DELETE', `/api/crew-sos/${encodeURIComponent(crew.code)}/${encodeURIComponent(sosId)}?fromId=${encodeURIComponent(myCrewId())}`).catch(() => {});
}

async function submit() {
  $('slide').classList.add('disabled');
  $('slide-text').textContent = SOS_STATUS_LABEL.sending;
  let request;
  try {
    form.clientRequestId ??= `sos-${safeUuid()}`;
    request = buildSosRequest(form);
    const out = await client.send(request);
    navigator.vibrate?.([60, 40, 60]);
    saveHistory([...history(), { at: Date.now(), id: out.record.id }]);
    active = { ...out, request };
    saveActive();
    showStatus();
    stopPending();
    notifyCrew(out.record, request);
  } catch (err) {
    if (request && err instanceof SosError && err.kind === 'network') {
      startPending(request);
    } else {
      $('err-send').textContent = `Nu am putut trimite SOS-ul: ${err.message}`;
    }
  }
  $('slide').classList.remove('disabled');
  $('slide-text').textContent = 'Glisează ca să trimiți SOS  ›››';
}

// ---------- fără semnal: coadă + reîncercare automată ----------
let pendingTimer = null;
function startPending(request) {
  const cat = SOS_CATEGORIES[request.category];
  $('off-big').textContent = `🆘 ${cat?.label ?? request.category}\n📍 ${request.location.label ?? request.location.nodeId}`;
  $('offline-card').classList.remove('hidden');
  $('err-send').textContent = '';
  $('offline-card').scrollIntoView({ behavior: 'smooth', block: 'center' });
  navigator.vibrate?.([200, 100, 200]);
  clearInterval(pendingTimer);
  // același clientRequestId la fiecare încercare -> nicio dublură pe server
  pendingTimer = setInterval(() => { if (navigator.onLine) submit(); }, 5000);
}
function stopPending() {
  clearInterval(pendingTimer);
  pendingTimer = null;
  $('offline-card').classList.add('hidden');
}
window.addEventListener('online', () => { if (pendingTimer) submit(); });

function toggleStrobe(on) {
  const el = $('strobe');
  el.classList.toggle('hidden', !on);
  if (on) navigator.wakeLock?.request?.('screen').catch(() => {});
}

// ---------- status ----------
function currentStep() {
  const st = active.record.status;
  if (['resolved', 'cancelled'].includes(st)) return st;
  // „Am ajuns” vine fie de la echipaj (PATCH on_scene la /api/sos), fie din misiunea simulată
  if (st === 'on_scene' || active.mission?.status === 'on_scene') return 'on_scene';
  if (active.mission) return 'assigned';
  return st;
}

function renderRecord() {
  const r = active.record;
  const step = currentStep();
  const idx = SOS_STEPS.indexOf(step);
  $('status-title').textContent = SOS_STATUS_LABEL[step] ?? step;
  $('status-note').textContent = step === 'on_scene'
    ? 'Fă-le semn. Echipa e lângă tine.'
    : r.note ?? (step === 'new' ? 'Rămâi pe loc dacă poți. Ține telefonul la tine.' : '');
  $('pulse').classList.toggle('done', step === 'on_scene' || step === 'resolved');
  const steps = $('steps');
  steps.replaceChildren();
  SOS_STEPS.forEach((s, i) => {
    const li = document.createElement('li');
    li.className = idx < 0 ? '' : i < idx ? 'done' : i === idx ? 'current' : '';
    li.textContent = SOS_STATUS_LABEL[s];
    if (s === 'assigned' && active.mission && i <= idx) {
      const sm = document.createElement('small');
      sm.textContent = active.mission.team.label;
      li.appendChild(sm);
    }
    steps.appendChild(li);
  });
  $('sos-id').textContent = r.id;
  $('sos-cat').textContent = SOS_CATEGORIES[r.category]?.label ?? r.category;
  $('sos-where').textContent = labels[active.request.location.nodeId] ?? active.request.location.nodeId ?? '–';
  $('cancel-sos').classList.toggle('hidden', ['resolved', 'cancelled'].includes(r.status));
}

function drawLiveMap() {
  const svg = $('live-map');
  if (!graph || svg.dataset.drawn) return;
  svg.dataset.drawn = '1';
  const node = (id) => graph.nodes.find((n) => n.id === id);
  for (const e of graph.edges) {
    const a = node(e.from); const b = node(e.to);
    const l = document.createElementNS(SVG, 'line');
    Object.entries({ x1: a.x, y1: a.y, x2: b.x, y2: b.y, class: 'edge' + (e.closed ? ' closed' : ''), 'data-edge': e.id }).forEach(([k, v]) => l.setAttribute(k, v));
    svg.appendChild(l);
  }
  for (const n of graph.nodes.filter((x) => x.kind === 'location')) {
    const c = document.createElementNS(SVG, 'circle');
    Object.entries({ cx: n.x, cy: n.y, r: 1.6, class: 'loc' }).forEach(([k, v]) => c.setAttribute(k, v));
    const t = document.createElementNS(SVG, 'text');
    Object.entries({ x: n.x, y: n.y + 5, 'text-anchor': 'middle', class: 'lbl' }).forEach(([k, v]) => t.setAttribute(k, v));
    t.textContent = n.label;
    svg.append(c, t);
  }
  const me = document.createElementNS(SVG, 'g');
  me.id = 'me';
  me.innerHTML = '<circle r="5" class="sos-me-ring"/><circle r="2.2" class="sos-me"/>';
  svg.appendChild(me);
  placeMe();
  layer = createRespondersLayer(svg, { scale: 1.1, onFrame: onLiveFrame });
  // „m-am mutat”: atinge harta -> echipajul își schimbă traseul
  svg.addEventListener('click', async (e) => {
    if (!active?.mission) return;
    const pt = svg.createSVGPoint();
    pt.x = e.clientX; pt.y = e.clientY;
    const p = pt.matrixTransform(svg.getScreenCTM().inverse());
    try {
      const mv = await api('POST', `/api/responders/${encodeURIComponent(active.record.id)}/target`, { x: p.x, y: p.y });
      active.request.location = { nodeId: mv.targetNodeId, label: labels[mv.targetNodeId] };
      setMission(mv, new Date().toISOString());
      placeMe();
      renderRecord();
    } catch { /* fără rețea: încercăm la următoarea atingere */ }
  });
}

function placeMe() {
  const me = $('me');
  const n = graph?.nodes.find((x) => x.id === active?.request.location.nodeId);
  if (me && n) me.setAttribute('transform', `translate(${n.x} ${n.y})`);
}

function onLiveFrame(_id, live, m) {
  const arrived = live.arrived;
  $('eta-time').textContent = arrived ? 'A ajuns' : fmtEta(live.etaSeconds);
  $('eta-meta').textContent = arrived ? 'lângă tine' : `${live.remainingMeters} m · pe drum spre tine`;
  $('eta').classList.toggle('arrived', arrived);
  if (arrived && !arrivedOnce) {
    arrivedOnce = true;
    active.mission = { ...m, status: 'on_scene' };
    saveActive();
    navigator.vibrate?.([100, 60, 100, 60, 200]);
    renderRecord();
  }
}

function setMission(mv, serverTime) {
  const first = !active.mission;
  active.mission = mv;
  saveActive();
  $('live').classList.remove('hidden');
  drawLiveMap();
  const st = TEAM_STYLE[mv.team.kind] ?? TEAM_STYLE.steward;
  $('eta-ico').textContent = st.icon;
  $('eta-ico').style.background = st.color;
  $('eta-team').textContent = mv.team.label + (active.mode === 'mock' ? ' (simulare)' : '');
  if (mv.reroutes > lastReroutes && mv.note) {
    $('reroute').textContent = '↪ ' + mv.note + ' · traseu recalculat';
    $('reroute').classList.remove('hidden');
    navigator.vibrate?.(60);
  }
  lastReroutes = mv.reroutes;
  if (mv.status !== 'on_scene') arrivedOnce = false;
  layer?.update({ serverTime, mission: mv });
  if (first) renderRecord();
}

async function dispatchTeam() {
  try {
    const mv = await api('POST', '/api/responders/dispatch', {
      sosId: active.record.id, category: active.record.category, nodeId: active.request.location.nodeId,
    });
    setMission(mv, new Date().toISOString());
  } catch { /* fără motor de echipaje (ex. alt server): rămânem pe statusuri */ }
}

function startLive() {
  clearInterval(liveTimer);
  liveTimer = setInterval(async () => {
    if (!active?.mission) return;
    try {
      const out = await api('GET', `/api/responders/${encodeURIComponent(active.record.id)}`);
      setMission(out.mission, out.serverTime);
    } catch (e) {
      if (e.status === 404) { active.mission = null; $('live').classList.add('hidden'); }
    }
  }, 1500);
}

function showStatus() {
  $('sos-form').classList.add('hidden');
  $('sos-status').classList.remove('hidden');
  const mode = $('mode');
  mode.classList.remove('hidden', 'api', 'mock');
  mode.classList.add(active.mode);
  mode.textContent = active.mode === 'api' ? 'LIVE' : 'MOD DEMO';
  $('demo-warn').classList.toggle('hidden', active.mode !== 'mock');
  renderRecord();
  if (active.mission) { setMission(active.mission, new Date().toISOString()); }
  startLive();
  watcher?.stop();
  watcher = client.watch(active, (record) => {
    active.record = record;
    saveActive();
    navigator.vibrate?.(40);
    if (record.status === 'resolved' || record.status === 'cancelled') unnotifyCrew(record.id);
    if (record.status === 'assigned' && !active.mission) dispatchTeam();
    renderRecord();
  }, { wsUrl: window.FESTIVAL_WS_URL, WebSocketCtor: window.WebSocket });
  if (active.record.status === 'assigned' && !active.mission) dispatchTeam();
  window.scrollTo({ top: 0 });
}

async function cancelSos() {
  unnotifyCrew(active.record.id);
  const rec = await client.cancel(active);
  if (active.mission) api('POST', `/api/responders/${encodeURIComponent(active.record.id)}/finish`).catch(() => {});
  const h = history();
  const last = h.findLast?.((x) => x.id === active.record.id) ?? h[h.length - 1];
  if (last) { last.cancelled = true; last.cancelledAt = Date.now(); saveHistory(h); }
  active.record = rec;
  resetForm();
  $('err-send').textContent = 'SOS anulat. Dacă ai nevoie de ajutor, poți trimite din nou în 1 minut.';
}

function resetForm() {
  watcher?.stop();
  clearInterval(liveTimer);
  layer?.destroy();
  layer = null;
  active = null;
  saveActive();
  lastReroutes = 0;
  arrivedOnce = false;
  delete form.clientRequestId;
  $('live-map').replaceChildren();
  delete $('live-map').dataset.drawn;
  $('live').classList.add('hidden');
  $('reroute').classList.add('hidden');
  $('confirm-cancel').classList.add('hidden');
  $('sos-status').classList.add('hidden');
  $('sos-form').classList.remove('hidden');
  $('mode').classList.add('hidden');
  $('message').value = '';
  $('count').textContent = '0';
}

async function main() {
  renderCats();
  setupSlide();
  const crew = myCrew();
  if (crew?.code) {
    $('crew').checked = true;
    $('crew-lbl-text').textContent = `Anunță și gașca (${crew.name || crew.code})`;
  } else {
    $('crew').checked = false;
    $('crew').disabled = true;
    $('crew-lbl-text').textContent = 'Anunță gașca (intră întâi într-o gașcă din hartă)';
  }
  $('message').addEventListener('input', () => { $('count').textContent = String($('message').value.length); });
  $('quick').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-msg]');
    if (!b) return;
    const t = $('message');
    const add = b.dataset.msg;
    if (b.classList.contains('on')) {
      // apăsat din greșeală: a doua atingere îl scoate din mesaj
      t.value = t.value.split('. ').map((x) => x.trim()).filter((x) => x && x !== add).join('. ');
      b.classList.remove('on');
    } else {
      t.value = t.value.includes(add) ? t.value : (t.value.trim() ? `${t.value.trim()}. ${add}` : add).slice(0, 280);
      b.classList.add('on');
    }
    b.setAttribute('aria-pressed', String(b.classList.contains('on')));
    $('count').textContent = String(t.value.length);
  });
  $('off-retry').addEventListener('click', () => submit());
  $('off-strobe').addEventListener('click', () => toggleStrobe(true));
  $('strobe').addEventListener('click', () => toggleStrobe(false));
  $('cd-cancel').addEventListener('click', () => { stopCountdown(); $('err-send').textContent = 'Trimitere anulată. Nu s-a trimis nimic.'; });
  $('new').addEventListener('click', () => {
    if (active && !['resolved', 'cancelled'].includes(active.record.status)) {
      $('confirm-cancel').classList.remove('hidden');
      return;
    }
    resetForm();
  });
  $('cancel-sos').addEventListener('click', () => $('confirm-cancel').classList.remove('hidden'));
  $('cancel-no').addEventListener('click', () => $('confirm-cancel').classList.add('hidden'));
  $('cancel-yes').addEventListener('click', cancelSos);
  await loadPlaces();
  const saved = localStorage.getItem(KEY);
  if (saved) {
    try {
      active = JSON.parse(saved);
      if (!['resolved', 'cancelled'].includes(active.record.status)) showStatus();
      else active = null;
    } catch { localStorage.removeItem(KEY); active = null; }
  }
}

main();

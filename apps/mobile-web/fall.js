// 📳 SOS din senzori (FallGuard în PINK PANIC): telefonul simte căderea
// (accelerometru + giroscop), întreabă „Ești bine?” 15 s, apoi trimite singur SOS.
// Pornit din panou („Detectare cădere”); merge doar pe https / localhost (cerință a browserului).
import { createFallDetector, simulateFall } from './fall-core.js';
import { createSosClient, buildSosRequest, deviceId } from './sos-client.js';

const KEY = 'festivalos.fall.v1';
const COUNTDOWN = 15;
const $ = (id) => document.getElementById(id);
const client = createSosClient();
let detector = createFallDetector();
let listening = false;

function me() {
  const st = window.FestivalMap?.state;
  return st?.members?.find((m) => m.id === 'me');
}

// diagnostic live: arată că senzorii chiar trimit date și cât de tare a fost ultimul șoc
const diag = { n: 0, peak: 0, peakAt: 0, last: 0 };
function onMotion(e) {
  const a = e.accelerationIncludingGravity;
  if (!a || a.x == null) return;
  const r = e.rotationRate;
  const rot = r ? Math.hypot(r.alpha ?? 0, r.beta ?? 0, r.gamma ?? 0) : 0;
  const t = performance.now();
  diag.n++; diag.last = t;
  const mag = Math.hypot(a.x, a.y, a.z);
  if (mag > diag.peak || t - diag.peakAt > 5000) { diag.peak = mag; diag.peakAt = t; }
  const ev = detector.push({ t, ax: a.x, ay: a.y, az: a.z, rot });
  if (ev) askOk(ev);
}
setInterval(() => {
  if (!listening) return;
  const n = $('fall-note'); if (!n) return;
  const now = performance.now();
  if (!diag.n || now - diag.last > 3000) {
    n.textContent = window.isSecureContext
      ? 'Nu primesc date de la senzori. Pe iPhone: debifează și bifează din nou, apoi apasă „Permite”.'
      : 'Senzorii merg doar pe linkul https (tunel), nu pe http://IP.';
    return;
  }
  n.textContent = `Activ · senzori OK · ultimul șoc ${diag.peak.toFixed(0)} m/s²${detector.armed ? ' · aștept să stea nemișcat…' : ''}`;
}, 500);

async function start(fromClick) {
  if (typeof DeviceMotionEvent === 'undefined') { note('Telefonul nu are senzori de mișcare disponibili aici.'); return false; }
  if (fromClick && typeof DeviceMotionEvent.requestPermission === 'function') {
    try { if ((await DeviceMotionEvent.requestPermission()) !== 'granted') { note('Fără permisiune pentru senzori.'); return false; } }
    catch { note('Permite „Mișcare și orientare” ca să meargă.'); return false; }
  }
  if (!listening) { window.addEventListener('devicemotion', onMotion); listening = true; }
  note(window.isSecureContext ? 'Activ: dacă te prăbușești, te întrebăm dacă ești bine.' : 'Atenție: pe http senzorii pot fi blocați. Folosește linkul https.');
  return true;
}
function stop() { window.removeEventListener('devicemotion', onMotion); listening = false; note(''); }
function note(t) { const n = $('fall-note'); if (n) n.textContent = t; }

// ---------- „Ești bine?” ----------
let timer = 0;
function askOk(ev) {
  if ($('fall-ask')) return;
  const box = document.createElement('div');
  box.className = 'fall-ask'; box.id = 'fall-ask'; box.setAttribute('role', 'alertdialog');
  box.innerHTML = `
    <div class="fa-ico">📳</div>
    <h2>Ai căzut?</h2>
    <p>Telefonul a simțit o cădere. Dacă nu răspunzi, chemăm ajutor.</p>
    <div class="fa-count"><b id="fa-n">${COUNTDOWN}</b><small>secunde</small></div>
    <button class="fa-ok" id="fa-ok">Sunt bine</button>
    <button class="fa-help" id="fa-help">Cere ajutor acum</button>`;
  document.body.append(box);
  navigator.vibrate?.([400, 200, 400, 200, 400]);
  let n = COUNTDOWN;
  timer = setInterval(() => {
    n -= 1; const el = $('fa-n'); if (el) el.textContent = String(n);
    if (n % 3 === 0) navigator.vibrate?.(300);
    if (n <= 0) { clearInterval(timer); sendSos(ev, true); }
  }, 1000);
  $('fa-ok').onclick = () => { clearInterval(timer); box.remove(); navigator.vibrate?.(0); };
  $('fa-help').onclick = () => { clearInterval(timer); sendSos(ev, false); };
}

async function sendSos(ev, noAnswer) {
  const box = $('fall-ask');
  const m = me();
  const form = {
    category: 'medical',
    nodeId: m?.nodeId ?? 'gate',
    ...(m?.live ? { x: m.live.x, y: m.live.y } : {}),
    locationLabel: m?.nodeId ? window.FestivalMap?.node(m.nodeId)?.label : undefined,
    message: `📳 Cădere detectată automat de telefon (accelerometru + giroscop, impact ${ev.peak} m/s²)${noAnswer ? '. Persoana nu a răspuns în 15 s.' : '. Persoana a cerut ajutor.'}`,
    contactOk: true,
    notifyCrew: true,
    reporterId: `fall-${deviceId(localStorage)}`,
  };
  if (box) box.innerHTML = '<div class="fa-ico">🚨</div><h2>Trimitem SOS…</h2>';
  try {
    const { mode } = await client.send(buildSosRequest(form));
    if (box) box.innerHTML = `<div class="fa-ico">✅</div><h2>Ajutorul e anunțat</h2><p>${mode === 'mock' ? 'Mod demo (serverul SOS nu răspunde).' : 'Echipa de pe teren și gașca ta au primit alerta cu locul tău.'}</p><button class="fa-ok" id="fa-close">Închide</button>`;
  } catch (err) {
    if (box) box.innerHTML = `<div class="fa-ico">⚠️</div><h2>Nu am putut trimite</h2><p>${err.message} Mergi la cel mai apropiat steward sau sună la 112.</p><button class="fa-ok" id="fa-close">Închide</button>`;
  }
  const c = $('fa-close'); if (c) c.onclick = () => $('fall-ask')?.remove();
}

// ---------- comutatorul din panou ----------
function mount() {
  const panel = document.querySelector('.live-panel');
  if (!panel || $('fall-on')) return;
  const row = document.createElement('div');
  row.className = 'fall-row';
  row.innerHTML = `<label class="lp-share"><input type="checkbox" id="fall-on" /> 📳 Detectare cădere · SOS automat</label>
    <button class="fall-test" id="fall-test" type="button" title="Arată ce se întâmplă la o cădere">Testează</button>
    <small class="fall-note" id="fall-note"></small>`;
  panel.append(row);
  const cb = $('fall-on');
  cb.checked = localStorage.getItem(KEY) === 'on';
  cb.addEventListener('change', async () => {
    if (cb.checked) { cb.checked = await start(true); } else stop();
    localStorage.setItem(KEY, cb.checked ? 'on' : 'off');
  });
  $('fall-test').addEventListener('click', () => {
    // rulează un semnal de cădere simulat prin același detector
    const d = createFallDetector();
    for (const s of simulateFall()) { const ev = d.push(s); if (ev) { askOk(ev); break; } }
  });
  if (cb.checked) start(false);
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount); else mount();
export const _test = { askOk, sendSos, reset: () => (detector = createFallDetector()) };

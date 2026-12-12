// 📺 Mod prezentare (?wall): harta 3D pe tot ecranul, pentru proiector / juriu.
// Doar citește: oameni live (/api/presence/heat), echipaje (/api/responders) și
// SOS-urile active (/api/sos-crew/ping pe fiecare echipaj, ca în Command Center).
// Fiecare SOS = fascicul roșu + inel care pulsează; echipajul trimis merge pe alei spre el.
import { missionLive, fmtEta, TEAM_STYLE } from './responders-layer.js';
import { mountCamClip } from './cam-clip.js';

const $ = (id) => document.getElementById(id);
const TOKEN = () => localStorage.getItem('festivalos.token') || 'dev-operator-token';
const DONE = new Set(['resolved', 'cancelled', 'false_alarm', 'closed']);
const CAT = { medical: '🩺 Medical', lost: '🧭 Persoană pierdută', danger: '🛡️ Pericol', fight: '🛡️ Bătaie', other: '💬 Ajutor', fall: '🧍 Persoană căzută' };

const data = { sos: [], teams: [], missions: [], serverOffset: 0, total: 0 };
let known = null;
const feed = [];

async function api(method, path, body) {
  const r = await fetch(path, {
    method,
    headers: { Authorization: `Bearer ${TOKEN()}`, ...(body ? { 'content-type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    cache: 'no-store',
  });
  if (!r.ok) throw new Error(String(r.status));
  return r.json();
}

const label = (nodeId) => window.FestivalMap?.node(nodeId)?.label ?? nodeId ?? 'festival';
const isCam = (s) => /^cam-/.test(s.reporterId ?? '') || /^📷/.test(s.message ?? '');
const isFall = (s) => /^fall-/.test(s.reporterId ?? '') || /^📳/.test(s.message ?? '');
const srcOf = (s) => (isCam(s) ? '📷 Cameră' : isFall(s) ? '📳 Senzor cădere' : '📱 Aplicație');

function buildHud() {
  const hud = document.createElement('div');
  hud.className = 'wall-hud';
  hud.innerHTML = `
    <div class="wh-brand"><b>PINK <span>PANIC</span></b><small>Festival Ops · live</small></div>
    <div class="wh-clock" id="wh-clock"></div>
    <div class="wh-kpis">
      <div><small>Oameni pe teren</small><b id="wh-people">–</b></div>
      <div class="sos"><small>SOS active</small><b id="wh-sos">0</b></div>
      <div><small>Echipaje pe drum</small><b id="wh-crews">0</b></div>
    </div>
    <ol class="wh-feed" id="wh-feed"></ol>
    <div class="wh-alert hidden" id="wh-alert"></div>
    <div class="wh-clip hidden" id="wh-clip"></div>
    <a class="wh-exit" href="./" title="Ieși din modul prezentare">✕</a>`;
  document.body.append(hud);
  const tick = () => ($('wh-clock').textContent = new Date().toLocaleTimeString('ro-RO', { hour: '2-digit', minute: '2-digit' }));
  tick(); setInterval(tick, 10_000);
}

function pushFeed(icon, text) {
  feed.unshift({ icon, text, at: new Date() });
  feed.length = Math.min(feed.length, 5);
  $('wh-feed').innerHTML = feed.map((f) => `<li><i>${f.icon}</i><span>${f.text}</span><time>${f.at.toLocaleTimeString('ro-RO', { hour: '2-digit', minute: '2-digit' })}</time></li>`).join('');
}

let alertTimer = 0;
let clip = null, clipTimer = 0;
// 📷 SOS de la cameră: clipul de ~3 s din camera lui Cosmin, mare, în colțul din dreapta sus
async function showClip(s) {
  if (!isCam(s)) return;
  let incidentId = null;
  try { incidentId = (await fetch('/api/cameras/links', { cache: 'no-store' }).then((r) => r.json()))[s.id]; } catch { /* */ }
  if (!incidentId) return;
  const box = $('wh-clip');
  clip?.stop?.(); box.replaceChildren();
  const head = document.createElement('div');
  head.className = 'whc-head';
  head.textContent = `📷 ${label(s.location?.nodeId)} · detectat automat`;
  box.append(head);
  clip = await mountCamClip(box, incidentId, { height: 240 });
  box.classList.remove('hidden');
  clearTimeout(clipTimer);
  clipTimer = setTimeout(() => { box.classList.add('hidden'); clip?.stop?.(); }, 15000);
}
function bigAlert(s) {
  const el = $('wh-alert');
  const src = srcOf(s);
  el.innerHTML = `<b>🚨 SOS</b><span>${CAT[s.category] ?? '🚨 Urgență'} · ${label(s.location?.nodeId)}</span><small>${src}</small>`;
  el.classList.remove('hidden', 'go'); void el.offsetWidth; el.classList.add('go');
  window.FestivalMap?.focus(s.location?.nodeId);
  showClip(s);
  clearTimeout(alertTimer);
  alertTimer = setTimeout(() => { el.classList.add('hidden'); window.FestivalMap?.recenter(); }, 9000);
}

async function poll() {
  try {
    const [resp, heat] = await Promise.all([api('GET', '/api/responders'), api('GET', '/api/presence/heat').catch(() => null)]);
    data.teams = resp.teams ?? []; data.missions = resp.missions ?? [];
    data.serverOffset = Date.parse(resp.serverTime) - Date.now();
    if (heat) data.total = heat.total ?? 0;
    const lists = await Promise.all(data.teams.map((t) => api('POST', '/api/sos-crew/ping', { teamId: t.id }).then((r) => r.sos ?? []).catch(() => [])));
    const byId = new Map();
    lists.flat().forEach((s) => byId.set(s.id, s));
    data.sos = [...byId.values()].filter((s) => !DONE.has(s.status));
  } catch { return; }

  const ids = new Set(data.sos.map((s) => s.id));
  if (known) {
    for (const s of data.sos.filter((x) => !known.has(x.id))) {
      bigAlert(s);
      pushFeed(isCam(s) ? '📷' : isFall(s) ? '📳' : '🚨', `SOS ${(CAT[s.category] ?? '').replace(/^\S+ /, '').toLowerCase() || 'nou'} la ${label(s.location?.nodeId)}`);
    }
    for (const id of known) if (!ids.has(id)) pushFeed('✅', 'Un SOS a fost rezolvat');
  }
  known = ids;
  $('wh-people').textContent = data.total ? data.total.toLocaleString('ro-RO') : '–';
  $('wh-sos').textContent = String(data.sos.length);
  $('wh-sos').parentElement.classList.toggle('hot', data.sos.length > 0);
  $('wh-crews').textContent = String(data.missions.filter((m) => m.status !== 'done' && m.status !== 'arrived').length);
}

// strat 3D: fascicule SOS + echipaje care se mișcă pe traseu
const layer = {
  id: 'wall',
  draw2d() {},
  init3d({ THREE, scene, P, animate }) {
    const sosGroup = new THREE.Group(), crewGroup = new THREE.Group();
    scene.add(sosGroup, crewGroup);
    const beamMat = new THREE.MeshBasicMaterial({ color: 0xff2d55, transparent: true, opacity: 0.35, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
    const ringMat = new THREE.MeshBasicMaterial({ color: 0xff2d55, transparent: true, opacity: 0.8, side: THREE.DoubleSide, depthWrite: false, fog: false });
    const beams = new Map(), crews = new Map();
    const pathMat = new THREE.LineDashedMaterial({ color: 0xffffff, dashSize: 1.6, gapSize: 1.1, transparent: true, opacity: 0.85, fog: false });

    animate((t) => {
      // SOS: un fascicul pe fiecare loc cu alertă activă
      const live = new Set();
      for (const s of data.sos) {
        const n = window.FestivalMap?.node(s.location?.nodeId);
        if (!n) continue;
        live.add(s.id);
        if (!beams.has(s.id)) {
          const g = new THREE.Group();
          const beam = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 2.6, 90, 20, 1, true), beamMat);
          beam.position.y = 45;
          const ring = new THREE.Mesh(new THREE.RingGeometry(3, 3.8, 40), ringMat.clone());
          ring.rotation.x = -Math.PI / 2; ring.position.y = 0.4;
          const light = new THREE.PointLight(0xff2d55, 3, 40);
          light.position.y = 6;
          g.add(beam, ring, light);
          const p = P(n); g.position.set(p.x, 0, p.z);
          sosGroup.add(g); beams.set(s.id, g);
        }
        const g = beams.get(s.id);
        const k = (t * 0.9) % 1;
        g.children[1].scale.setScalar(1 + k * 3.5);
        g.children[1].material.opacity = 0.8 * (1 - k);
        g.children[0].material.opacity = 0.25 + Math.sin(t * 6) * 0.1;
      }
      for (const [id, g] of beams) if (!live.has(id)) { sosGroup.remove(g); beams.delete(id); }

      // echipaje: poziția calculată local din traseu (fluid între citiri)
      const nowMs = Date.now() + data.serverOffset;
      const active = new Set();
      for (const m of data.missions) {
        if (!m.waypoints?.length) continue;
        active.add(m.id ?? m.sosId);
        const key = m.id ?? m.sosId;
        const team = data.teams.find((x) => x.id === m.teamId);
        const color = new THREE.Color(TEAM_STYLE[team?.kind]?.color ?? '#ffffff');
        if (!crews.has(key)) {
          const g = new THREE.Group();
          const body = new THREE.Mesh(new THREE.SphereGeometry(2.4, 20, 14), new THREE.MeshBasicMaterial({ color }));
          body.position.y = 2.6;
          const glow = new THREE.PointLight(color, 4, 30); glow.position.y = 5;
          const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.9, 26, 12, 1, true), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.4, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
          pillar.position.y = 15;
          const line = new THREE.Line(new THREE.BufferGeometry(), pathMat);
          g.add(body, glow, pillar);
          crewGroup.add(g, line);
          crews.set(key, { g, line });
        }
        const { g, line } = crews.get(key);
        const live2 = missionLive(m, nowMs);
        const p = P({ x: live2.x, y: live2.y });
        g.position.set(p.x, Math.abs(Math.sin(t * 8)) * 0.6, p.z);
        const pts = live2.rest.map((w) => { const q = P(w); return new THREE.Vector3(q.x, 1.2, q.z); });
        line.geometry.setFromPoints(pts.length > 1 ? pts : [pts[0], pts[0]]);
        line.computeLineDistances();
        g.userData.eta = fmtEta(live2.etaSeconds);
      }
      for (const [key, c] of crews) if (!active.has(key)) { crewGroup.remove(c.g, c.line); crews.delete(key); }
    });
  },
  update3d() {},
};

function start() {
  document.body.classList.add('wall', 'sheet-hidden');
  buildHud();
  window.FestivalMap?.registerLayer(layer);
  poll(); setInterval(poll, 2500);
  document.addEventListener('keydown', (e) => { if (e.key === 'f' || e.key === 'F') document.documentElement.requestFullscreen?.().catch(() => {}); });
}

if (new URLSearchParams(location.search).has('wall')) {
  if (window.FestivalMap) start(); else addEventListener('load', start, { once: true });
}

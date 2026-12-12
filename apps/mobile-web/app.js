import { api, net, authToken } from './api.js';
import { createVibeMeter } from './vibe.js';
import { toMap, snapToPaths, nearestLocation, smooth, fitTwoPoints } from './gps-core.js';
import { createStepDetector, headingFrom, stepOnMap } from './pdr-core.js';
import { planOffline } from './offline-route.js';
import { queueMinutes, queueWord, matchStand, pinCanvas, WALK_M_PER_MIN as EX_WALK } from './explore.js';
import { subscribeRoutes } from './realtime.js';
import { mySpec, apply as applyMaria, faceHtml, render as renderMaria, autoSpec } from './avatar-maria.js';
import { defaultAvatar, loadSaved, saveAvatars, ACCENTS, HAIR_COLORS, EMOJIS, HAIR, OUTFITS } from './avatar.js';

const SVG = 'http://www.w3.org/2000/svg';
const $ = (id) => document.getElementById(id);

const ZONE_COLORS = {
  entrance: '#6ec6ff', stage: '#ff4fa3', food: '#ffb547', medical: '#3ddc97', info: '#b388ff',
  wc: '#8d99ae', merch: '#f72585', bar: '#ff9e00', chill: '#4cc9f0',
  beach: '#e8d3a0', tent: '#7a5cff', camping: '#7f9a6a', parking: '#8a8d96', transport: '#c9a64a', ticket: '#d8b4a0',
  exit: '#2bff88', art: '#d0c8e8', ride: '#ff9ec9', vip: '#c9a64a', water: '#4f86b8', charging: '#3ddc97', lockers: '#6c6878',
};
const CROWD_COLORS = { low: '#3ddc97', medium: '#ffb547', high: '#ff6b3b' };
const CROWD_LABEL = { low: 'liber', medium: 'mediu', high: 'aglomerat' };
const STATUS_LABEL = {
  sharing_on: 'Partajează',
  sharing_off: 'Locație ascunsă',
  stale: '📴 Fără semnal',
  offline: 'Offline',
};
const STATUS_ORDER = ['sharing_on', 'sharing_off', 'stale', 'offline'];

// Crew sintetic de 20 pentru demo (fără date reale de locație).
function makeCrew() {
  const names = ['Eu', 'Ioana', 'Radu', 'Mara', 'Tudor', 'Sara', 'Andrei', 'Bianca', 'Vlad', 'Irina',
    'Matei', 'Delia', 'Luca', 'Ilinca', 'Sebi', 'Carla', 'Paul', 'Alexia', 'Dragoș', 'Teo'];
  const spots = ['gate', 'stage-main', 'j-north', 'food', 'stage-second', 'bar', 'stage-main', 'merch', 'chill',
    'info', 'stage-main', 'food', 'j-west', 'stage-second', 'bar', 'j-east', 'gate', 'chill', 'stage-main', 'food'];
  const saved = loadSaved();
  return names.map((name, i) => {
    const id = i === 0 ? 'me' : name.toLowerCase().normalize('NFD').replace(/[^a-z]/g, '');
    return {
      id,
      avatar: { ...defaultAvatar(name, i), ...(saved[id] ?? {}) },
      // name/color vin din avatar (editabile din profil)
      get name() { return this.avatar.nickname; },
      get color() { return this.avatar.accentColor; },
      // câteva stări diferite ca să se vadă consimțământul (T4) în demo
      status: name === 'Teo' ? 'sharing_off' : name === 'Paul' ? 'stale' : name === 'Dragoș' ? 'offline' : 'sharing_on',
      nodeId: spots[i],
      // date sintetice pentru card (ca la Snap Map)
      seenMin: name === 'Paul' ? 18 : name === 'Dragoș' ? 42 : i === 0 ? 0 : (i * 3) % 7,
      battery: i === 0 ? null : 15 + ((i * 37) % 84),
    };
  });
}

const state = {
  map: null,
  // prietenii inventați apar DOAR cu ?demo; altfel ești doar tu, până intri într-o gașcă reală (cod PINK-XXXX)
  members: new URLSearchParams(location.search).has('demo') ? makeCrew() : makeCrew().slice(0, 1),
  showCrowd: false,
  showAllCrew: false,
  meetAt: null, // varianta aleasă manual
  view: '2d', // '2d' | '3d'
  selected: null,
  mode: null, // 'meet' | 'route' | null
  result: null,
};

const node = (id) => state.map.nodes.find((n) => n.id === id);
const me = () => state.members.find((m) => m.id === 'me');

function el(tag, attrs = {}, text) {
  const e = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (text != null) e.textContent = text;
  return e;
}

function setMsg(text, kind = '') {
  const m = $('msg');
  m.textContent = text;
  m.className = 'msg ' + kind;
}

function showBanner(text) {
  const b = $('banner');
  b.textContent = text;
  b.classList.remove('hidden');
  clearTimeout(showBanner.t);
  showBanner.t = setTimeout(() => b.classList.add('hidden'), 6000);
}

// ---------- desen hartă ----------
function zoneOf(nodeId) {
  return state.map.zones.find((z) => z.nodeId === nodeId);
}

let map3d = null;

// ---------- straturi extra pe hartă (ex. echipe de salvare, din alt modul) ----------
// window.FestivalMap.registerLayer({
//   id: 'rescue',
//   draw2d(svg, { state, node, el }) { ... },          // apelat după fiecare redesenare 2D
//   init3d({ THREE, scene, P, animate }) { ... },      // o dată, când pornește 3D
//   update3d(state) { ... },                           // după fiecare actualizare 3D
// });
const layers = [];
window.FestivalMap = {
  registerLayer(layer) {
    if (layers.some((l) => l.id === layer.id)) return;
    layers.push(layer);
    map3d?.addLayer(layer);
    if (state.map) drawMap();
  },
  get state() { return state; },
  node: (id) => node(id),
  refresh: () => refresh(),
};

async function setView(view) {
  if (view === '3d') {
    try {
      const mod = await import('./map3d.js');
      if (!mod.webglAvailable()) throw new Error('WebGL indisponibil');
      if (!map3d) {
        map3d = mod.createMap3D($('map3d'), { zoneColors: ZONE_COLORS, onNodeTap, onFriendTap: (ids) => openPlace(ids) });
        layers.forEach((l) => map3d.addLayer(l));
        map3d.setCrowdVisible(state.mapMode !== 'friends');
        map3d.setVibeMode(state.mapMode === 'vibe');
      }
    } catch (err) {
      setMsg('3D nu merge pe acest dispozitiv, rămânem pe 2D.', 'error');
      console.warn(err);
      view = '2d';
    }
  }
  state.view = view;
  const is3d = view === '3d';
  $('map3d').classList.toggle('hidden', !is3d);
  $('map').classList.toggle('hidden', is3d);
  $('btn-3d').classList.toggle('active', is3d);
  $('btn-2d').classList.toggle('active', !is3d);
  $('btn-3d').setAttribute('aria-pressed', String(is3d));
  $('btn-2d').setAttribute('aria-pressed', String(!is3d));
  if (is3d) { map3d.start(); map3d.update(state); } else map3d?.stop();
}

// 📱 2D: etichetele care se calcă sau sunt sub butoane se ascund (scenele au prioritate)
function declutter2d() {
  const svg = $('map');
  if (state.view === '3d' || !svg.isConnected) return;
  const box = svg.getBoundingClientRect();
  const placed = [...document.querySelectorAll('.fab-col, .mode-toggle, .hot-chips, .sos-fab, .lu-fab, .moment-chip, .pact-chip, .gps-chip, .float-top, .bottom-sheet')]
    .map((e) => e.getBoundingClientRect()).filter((r) => r.width > 0 && r.height > 0);
  const items = [...svg.querySelectorAll('.node-label, .area-label')].map((e) => (e.classList.remove('lbl-off'), { e, r: e.getBoundingClientRect(), p: Number(e.dataset.prio ?? 3) }));
  items.sort((a, b) => a.p - b.p);
  for (const it of items) {
    const r = it.r;
    const out = r.left < box.left + 2 || r.right > box.right - 2 || r.top < box.top || r.bottom > box.bottom;
    const hit = placed.some((q) => r.left < q.right + 2 && r.right > q.left - 2 && r.top < q.bottom + 1 && r.bottom > q.top - 1);
    if (out || hit) it.e.classList.add('lbl-off');
    else placed.push(r);
  }
}
window.addEventListener('resize', () => requestAnimationFrame(declutter2d));
setInterval(declutter2d, 1000); // butoanele/chip-urile apar și dispar -> reverificăm

function drawMap() {
  requestAnimationFrame(declutter2d);
  if (state.view === '3d' && map3d) map3d.update(state);
  const svg = $('map');
  svg.replaceChildren();
  // suprafețe decorative (lacul) sub tot restul
  for (const a of state.map.areas ?? []) {
    svg.append(el('ellipse', { cx: a.cx, cy: a.cy, rx: a.rx, ry: a.ry, class: 'area-' + a.type }));
    svg.append(el('text', { x: a.cx - 2, y: a.cy + 3, 'text-anchor': 'middle', class: 'area-label' }, a.label));
  }
  const { nodes, edges } = state.map;

  // muchii (cele închise roșu punctat)
  for (const e of edges) {
    const a = node(e.from), b = node(e.to);
    const crowd = state.showCrowd && !e.closed ? ` crowd-${e.crowdLevel}` : '';
    svg.append(el('line', { x1: a.x, y1: a.y, x2: b.x, y2: b.y, class: 'edge' + (e.closed ? ' closed' : '') + crowd }));
  }

  // halouri de aglomerație pe locații
  if (state.showCrowd) {
    for (const n of nodes) {
      if (n.kind !== 'location' || n.crowdLevel === 'low') continue;
      const r = n.crowdLevel === 'high' ? 9 : 6.5;
      svg.append(el('circle', { cx: n.x, cy: n.y, r, fill: CROWD_COLORS[n.crowdLevel], class: 'halo ' + n.crowdLevel }));
    }
  }

  // rute (sub noduri, peste muchii)
  if (state.result) {
    for (const r of state.result.routes) {
      if (!r.found) continue;
      const color = state.members.find((m) => m.id === r.memberId)?.color ?? '#fff';
      const pts = r.nodes.map((id) => `${node(id).x},${node(id).y}`).join(' ');
      svg.append(el('polyline', { points: pts, class: 'route-casing' }));
      svg.append(el('polyline', { points: pts, class: 'route', stroke: color, 'stroke-width': r.memberId === 'me' ? 2.2 : 1.1 }));
    }
  }

  // noduri
  for (const n of nodes) {
    if (n.kind === 'junction') {
      svg.append(el('circle', { cx: n.x, cy: n.y, r: 1.2, class: 'node-junction' }));
    } else {
      const z = zoneOf(n.id);
      svg.append(el('circle', { cx: n.x, cy: n.y, r: 2, class: 'node-location', fill: ZONE_COLORS[z?.type] ?? '#ccc' }));
      const below = n.y < 15;
      const major = ['stage', 'tent', 'entrance', 'info', 'medical', 'food', 'camping', 'parking', 'beach'].includes(z?.type);
      svg.append(el('text', { x: n.x, y: below ? n.y + 4.6 : n.y - 3, 'text-anchor': 'middle', class: 'node-label' + (major ? '' : ' minor'), 'data-prio': z?.type === 'stage' ? 0 : major ? 1 : 2 }, n.label));
    }
    // zonă mare de atingere (pentru mutarea membrilor)
    const tap = el('circle', { cx: n.x, cy: n.y, r: 3.5, class: 'tap' });
    tap.addEventListener('click', () => onNodeTap(n.id));
    svg.append(tap);
  }

  // punctul de întâlnire
  const mp = state.result?.meetingPoint;
  if (mp) {
    const n = node(mp.nodeId);
    svg.append(el('circle', { cx: n.x, cy: n.y, r: 3.2, class: 'meet', 'pointer-events': 'none' }));
    svg.append(el('text', { x: n.x, y: n.y + 1.3, 'text-anchor': 'middle', class: 'member-label', fill: '#ff4fa3', style: 'fill:#ff4fa3' }, '★'));
  }

  // membri: doar sharing_on (și stale, marcat ca vechi). sharing_off/offline NU apar (T4).
  // prietenii: bule cu avatar, grupate pe loc („+N”), ca pe Snap Map
  const visible = state.members.filter((m) => m.status === 'sharing_on' || m.status === 'stale');
  const groups = {};
  // 📍 cine are GPS stă exact unde e (bulă separată care se mișcă); restul, grupați pe loc
  for (const m of visible) (groups[m.live ? 'L:' + m.id : m.nodeId] ??= []).push(m);
  for (const [nodeId, ms] of Object.entries(groups)) {
    const n = nodeId.startsWith('L:') ? { x: ms[0].live.x - 3.2, y: ms[0].live.y + 3.2 } : node(nodeId);
    ms.sort((a, b) => (a.id === 'me' ? -1 : b.id === 'me' ? 1 : 0));
    const lead = ms.find((m) => m.id === state.selected) ?? ms[0];
    const cx = n.x + 3.2, cy = n.y - 3.2;
    const g = el('g', { class: 'bubble2d' + (lead.status === 'stale' ? ' stale' : ''), transform: `translate(${cx} ${cy})` });
    if (lead.avatar.figureUrl) {
      // tot avatarul din Avatar Mode: cartonaș cu figurina, cu vârf spre loc (mai mare decât bulele)
      g.setAttribute('transform', `translate(${n.x + 4.2} ${n.y - 6.2}) scale(1.7)`);
      const stroke = lead.id === 'me' ? '#ff4fa3' : '#fff';
      g.append(el('path', { d: 'M-0.9 2.4 L0 3.6 L0.9 2.4 Z', fill: stroke }));
      g.append(el('rect', { x: -2.7, y: -3.6, width: 5.4, height: 6.1, rx: 0.9, fill: lead.color, stroke, 'stroke-width': 0.4 }));
      g.append(el('image', { href: lead.avatar.figureUrl, x: -2.5, y: -3.4, width: 5, height: 5.6, preserveAspectRatio: 'xMidYMax meet' }));
    } else {
      g.append(el('circle', { r: 2.6, fill: lead.color, stroke: lead.id === 'me' ? '#ff4fa3' : '#fff', 'stroke-width': 0.55 }));
      g.append(el('text', { y: 0.95, 'text-anchor': 'middle', class: 'member-emoji big' }, lead.avatar.emoji || lead.name[0]));
    }
    if (ms.length > 1) {
      g.append(el('circle', { cx: 2.2, cy: 1.9, r: 1.25, fill: '#15112a', stroke: '#fff', 'stroke-width': 0.25 }));
      g.append(el('text', { x: 2.2, y: 2.45, 'text-anchor': 'middle', class: 'bubble-count' }, '+' + (ms.length - 1)));
    }
    g.addEventListener('click', (ev) => { ev.stopPropagation(); openPlace(ms.map((m) => m.id)); });
    svg.append(g);
  }
  updateLive2d();
  updateVibe2d();
  updateEvac2d();
  // 🔦 lanterna activă: unde pulsatorii peste prieten (2D)
  if (beacon) {
    for (const id of beacon.ids ?? [beacon.id]) {
      const f = state.members.find((m) => m.id === id);
      const n = f && node(f.nodeId);
      if (n) for (let i = 0; i < 3; i++) svg.append(el('circle', { cx: n.x, cy: n.y, r: 3, class: 'beacon2d', style: `stroke:${beacon.code[0]};animation-delay:${i * 0.5}s` }));
    }
  }
  for (const l of layers) {
    try { l.draw2d?.(svg, { state, node, el }); } catch (err) { console.warn('layer', l.id, err); }
  }
  // prietenii (cu avatarul) stau deasupra pin-urilor de standuri
  for (const g of svg.querySelectorAll('.bubble2d')) svg.append(g);
}

// ---------- mulțimea LIVE (toți participanții, anonim) ----------
// un singur <path> cu mii de cercuri mici gri: rapid chiar și pe telefoane slabe
function updateLive2d() {
  const svg = $('map');
  svg.querySelector('.live-dots')?.remove();
  const d = state.live?.dots;
  if (!d?.length) return;
  const r = 0.42;
  let path = '';
  for (let i = 0; i < d.length; i += 2) path += `M${d[i] - r} ${d[i + 1]}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`;
  const p = el('path', { d: path, class: 'live-dots' });
  svg.insertBefore(p, svg.querySelector('.bubble2d'));
}

const DEVICE_KEY = 'festivalos.device.v1';
const SHARE_KEY = 'festivalos.presence.v1';
function deviceId() {
  let id = localStorage.getItem(DEVICE_KEY);
  if (!id) {
    id = 'dev-' + [...crypto.getRandomValues(new Uint8Array(10))].map((b) => b.toString(16).padStart(2, '0')).join('');
    localStorage.setItem(DEVICE_KEY, id);
  }
  return id;
}
const shareAnon = () => localStorage.getItem(SHARE_KEY) !== 'off';

async function sendPresence() {
  if (!shareAnon() || me().status !== 'sharing_on' && me().status !== 'stale') return;
  const n = node(me().nodeId);
  if (!n) return;
  // poziția mea: din GPS dacă e pornit, altfel locul ales pe hartă; serverul o păstrează doar 90 s
  const energy = vibe?.running ? vibe.value : null; // 🔊 doar numărul, calculat pe telefon
  const live = gps.pos && Date.now() - gps.pos.at < 60_000 ? gps.pos : null;
  const [x, y] = live ? [live.x, live.y] : [n.x + (Math.random() - 0.5) * 2, n.y + (Math.random() - 0.5) * 2];
  try {
    await api.presence(deviceId(), x, y, energy);
    gps.unsent = false;
  } catch {
    gps.unsent = true; // fără semnal: trimitem când revine netul
  }
  updateGpsChip();
}

const CROWD_WORD = { low: 'liber', medium: 'se umple', high: 'plin' };
function drawLivePanel() {
  const h = state.live;
  $('live-pill').classList.toggle('hidden', !h || !h.total);
  if (!h || !h.total) return;
  $('live-total').textContent = h.total.toLocaleString('ro-RO');
  // chip-uri „trending” sus pe hartă: unde e plin acum și unde vine lumea
  const nodesById = Object.fromEntries(h.nodes.map((n) => [n.id, n]));
  const rising = h.nodes
    .filter((n) => node(n.id)?.kind === 'location' && n.trend >= 20 && !h.hot.some((x) => x.id === n.id))
    .sort((a, b) => b.trend - a.trend)
    .slice(0, 1);
  const chips = [...h.hot.slice(0, 3), ...rising.map((n) => ({ ...n, label: node(n.id).label }))];
  $('hot-chips').replaceChildren(
    ...chips.map((c) => {
      const n = nodesById[c.id] ?? c;
      const b = document.createElement('button');
      b.className = 'hot-chip lvl-' + n.level;
      const arrow = n.trend >= 15 ? `<em>↑ ${n.trend}</em>` : n.trend <= -15 ? `<em class="down">↓ ${-n.trend}</em>` : '';
      b.innerHTML = `<i></i>${c.label.replace(' · Pink', '')} <b>${n.count}</b>${arrow}`;
      b.title = `${c.label}: ${n.count} oameni, ${CROWD_WORD[n.level]}`;
      b.addEventListener('click', () => openZone(c.id));
      return b;
    }),
  );
  $('lp-sub').textContent = `${h.real} telefon(oane) reale${h.simulated ? ` + ${h.simulated.toLocaleString('ro-RO')} simulate (demo)` : ''}`;
}

// card pentru o zonă: câtă lume e, cum evoluează, „Du-mă” / ocolește
function openZone(id) {
  const c = state.live?.nodes.find((n) => n.id === id);
  const n = node(id);
  if (!c || !n) return;
  const friends = state.members.filter((m) => m.nodeId === id && (m.status === 'sharing_on' || m.status === 'stale'));
  $('gc-title').textContent = `🔥 ${n.label}`;
  const trend = c.trend >= 15 ? ` · vin oameni (+${c.trend} în 2 min)` : c.trend <= -15 ? ` · se golește (${c.trend})` : '';
  $('gc-meta').textContent = `${c.count} oameni acum · ${CROWD_WORD[c.level]}${trend}`;
  $('gc-go').classList.toggle('hidden', id === me().nodeId);
  $('gc-go').onclick = () => { closeFriend(); routeToNode(id); };
  $('gc-list').replaceChildren(
    ...(friends.length
      ? friends.map((m) => {
          const b = document.createElement('button');
          b.className = 'gc-row';
          b.innerHTML = `<span class="bub" style="background:${m.color}">${faceHtml(m.avatar)}<i style="background:${STATUS_DOT[m.status]}"></i></span>
            <b>${m.id === 'me' ? `${m.name} (tu)` : m.name}</b><small>${ago(m)}</small><span class="chev">›</span>`;
          b.addEventListener('click', () => openFriend(m.id, hereWith(m)));
          return b;
        })
      : [Object.assign(document.createElement('p'), { className: 'fc-meta', textContent: 'Niciun prieten aici. Rutele te ocolesc automat dacă e plin.' })]),
  );
  if (IS_OPERATOR) {
    // doar pentru operator / demo (?operator): exercițiu de evacuare pornit de aici
    const b = document.createElement('button');
    b.className = 'btn zone-op';
    const on = state.evac?.active;
    b.textContent = on ? '⏹ Oprește exercițiul de evacuare' : `🚨 Exercițiu de evacuare: ${n.label}`;
    b.addEventListener('click', async () => {
      const auth = { authorization: `Bearer ${authToken()}` };
      await fetch('/api/evacuate', on ? { method: 'DELETE', headers: auth } : { method: 'POST', headers: { ...auth, 'content-type': 'application/json' }, body: JSON.stringify({ zoneNodeId: id, radiusM: 120, reason: 'exercițiu demo' }) });
      closeFriend();
      pollEvac();
    });
    $('gc-list').append(b);
  }
  $('friend-card').classList.add('hidden');
  $('group-card').classList.remove('hidden');
  document.body.classList.add('card-open');
  map3d?.focusNode(id);
}


// ---------- 👯 Prieteni / 🌍 Toată lumea ----------
const MODE_KEY = 'festivalos.mapmode.v1';
function setMapMode(mode) {
  state.mapMode = mode;
  localStorage.setItem(MODE_KEY, mode);
  document.body.classList.toggle('friends-only', mode === 'friends');
  document.body.classList.toggle('vibe-mode', mode === 'vibe');
  $('mode-friends').classList.toggle('active', mode === 'friends');
  $('mode-all').classList.toggle('active', mode === 'all');
  $('mode-vibe').classList.toggle('active', mode === 'vibe');
  map3d?.setCrowdVisible(mode !== 'friends');
  map3d?.setVibeMode(mode === 'vibe');
  if (state.live) map3d?.setLive(state.live, state.map, { dur: 0.01 });
}

// ---------- 🔦 Lanterna gașcii: „Găsește-mă în mulțime” ----------
// Amândoi țineți telefonul sus: ecranele clipesc în același cod de culori (unic pentru voi doi),
// săgeata arată direcția, iar pe hartă apare un stâlp de lumină deasupra prietenului.
const BEACON_COLORS = ['#ff4fa3', '#36e0ff', '#ffe14d', '#7cff6b', '#b46bff', '#ff8a3d'];
let beacon = null;
function beaconCode(...ids) {
  let h = 7;
  for (const ch of ids.sort().join('|')) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const code = [];
  for (let i = 0; i < 3; i++) {
    let c = BEACON_COLORS[(h >>> (i * 4)) % BEACON_COLORS.length];
    if (c === code[i - 1]) c = BEACON_COLORS[(BEACON_COLORS.indexOf(c) + 1) % BEACON_COLORS.length];
    code.push(c);
  }
  return code;
}
function bearingTo(from, to) {
  // nordul = sus pe hartă; unghi în grade, 0 = înainte/sus, în sensul acelor de ceas
  return (Math.atan2(to.x - from.x, -(to.y - from.y)) * 180) / Math.PI;
}
let heading = null;
function onOrient(e) {
  const h = e.webkitCompassHeading ?? (e.absolute && e.alpha != null ? 360 - e.alpha : null);
  if (h != null) {
    heading = h;
    drawBeaconArrow();
    drawEvacArrow();
  }
}
function drawBeaconArrow() {
  if (!beacon) return;
  const f = state.members.find((m) => m.id === beacon.id);
  if (!f) return;
  const a = node(me().nodeId), b = node(f.nodeId);
  if (!a || !b) return;
  const here = a.id === b.id;
  const rot = bearingTo(a, b) - (heading ?? 0);
  $('bc-arrow').style.transform = `rotate(${rot}deg)`;
  $('bc-arrow').style.visibility = here ? 'hidden' : 'visible';
  if (here) $('bc-dist').textContent = 'Sunteți în același loc! Uită-te după culoarea asta 👀';
}

async function startBeacon(idOrIds, { incoming = false, group = null } = {}) {
  // idOrIds: un prieten sau mai mulți (lanternă de grup). La „incoming”, group = toți cei din căutare.
  const ids = (Array.isArray(idOrIds) ? idOrIds : [idOrIds]).filter((x) => x !== 'me' && state.members.some((m) => m.id === x));
  const id = ids[0];
  const f = state.members.find((m) => m.id === id);
  if (!f) return;
  if (beacon) stopBeacon(false, { silent: true });
  closeFriend();
  // în gașca reală codul vine din id-urile reale ale TUTUROR celor din căutare -> toate telefoanele calculează aceleași culori
  const everyone = group ?? [crewId(), ...ids];
  const code = f.real ? beaconCode(...everyone) : beaconCode(me().id + me().name, ...ids.map((x) => x + (state.members.find((m) => m.id === x)?.name ?? '')));
  const names = ids.map((x) => state.members.find((m) => m.id === x)?.name).filter(Boolean);
  const others = (group ?? []).filter((x) => x !== crewId() && x !== id).map((x) => state.members.find((m) => m.id === x)?.name).filter(Boolean);
  const label = names.length > 1 ? (names.length > 3 ? `${names.slice(0, 2).join(', ')} +${names.length - 2}` : names.join(', ')) : f.name;
  const b = (beacon = { id, ids, code, step: 0, incoming, foundAt0: Math.max(0, ...ids.map((x) => lastFound.get(x) ?? 0)), foundIds: new Set() });
  const alive = () => beacon === b; // dacă între timp ai închis lanterna, nu mai pornim nimic
  if (f.real && !incoming && realCrew) crewReq('PUT', `/api/crew/groups/${realCrew.code}/beacon`, { me: crewId(), to: ids.length > 1 ? ids : f.id }).catch(() => {});
  $('bc-avatar').textContent = ids.length > 1 ? '👥' : f.avatar.emoji;
  $('bc-avatar').style.background = f.color;
  $('bc-name').textContent = incoming ? `${f.name} te caută!${others.length ? ` (cu ${others.join(', ')})` : ''}` : label;
  $('bc-code').replaceChildren(...code.map((c) => Object.assign(document.createElement('i'), { style: `background:${c}` })));
  $('bc-hint').textContent = incoming
    ? `Ridică telefonul deasupra capului: ${others.length ? 'toți din grup caută' : f.name + ' caută'} exact culorile astea în mulțime.`
    : ids.length > 1
      ? `Ține telefonul sus. Toți ${ids.length + 1} vedeți același cod de culori: căutați-vă după el.`
      : `Ține telefonul sus deasupra capului. ${f.name} vede pe ecranul ei/lui exact același cod de culori care clipește.`;
  $('bc-dist').textContent = '…';
  $('beacon').classList.remove('hidden');
  // ecranul clipește în codul vostru: culoare, culoare, culoare, pauză
  b.t = setInterval(() => {
    const seq = [...code, '#0b0a12'];
    const c = seq[b.step++ % seq.length];
    $('beacon').style.setProperty('--bc', c);
    $('beacon-chip').style.setProperty('--bc', code[0]);
  }, 320);
  navigator.vibrate?.([200, 120, 200, 120, 400]);
  try { b.lock = await navigator.wakeLock?.request('screen'); } catch { /* ecranul se poate stinge */ }
  if (!alive()) return b.lock?.release?.();
  // busola telefonului (pe iPhone trebuie cerută permisiunea, la tap)
  try { if (!incoming && typeof DeviceOrientationEvent?.requestPermission === 'function') await DeviceOrientationEvent.requestPermission(); } catch {}
  if (!alive()) return;
  window.addEventListener('deviceorientationabsolute', onOrient);
  window.addEventListener('deviceorientation', onOrient);
  map3d?.setBeacon({ nodeId: f.nodeId, color: code[0], meNodeId: me().nodeId, meColor: me().color });
  drawMap();
  drawBeaconArrow();
  if (f.nodeId !== me().nodeId) {
    const r = await api.plan(me().nodeId, f.nodeId).catch(() => null);
    if (alive()) {
      $('bc-dist').textContent = r?.status === 'ok'
        ? `~${Math.round(r.meters)} m · ~${Math.max(1, Math.round(r.meters / 70))} min pe jos${heading == null ? ' (direcția după hartă)' : ''}`
        : 'Nu găsesc rută acum; urmărește lumina de pe hartă';
    }
  }
  if (alive()) $('beacon-chip').textContent = `🔦 Lanterna activă · ${label}`;
}
function hideBeaconScreen() {
  $('beacon').classList.add('hidden');
  if (beacon) $('beacon-chip').classList.remove('hidden');
}
function stopBeacon(found = false, { silent = false, remote = false } = {}) {
  if (!beacon) return;
  clearInterval(beacon.t);
  beacon.lock?.release?.();
  const f = state.members.find((m) => m.id === beacon.id);
  // anunțăm și telefonul prietenului (dacă nu tocmai el a oprit-o)
  if (f?.real && realCrew && !remote) crewReq('PUT', `/api/crew/groups/${realCrew.code}/beacon`, { me: crewId(), to: null, ...(found ? { found: true } : {}) }).catch(() => {});
  if (f?.real) beaconSeen.add(f.id + ':' + (beaconIn.get(f.id) ?? ''));
  const groupNames = (beacon.ids ?? []).length > 1 ? beacon.ids.map((x) => state.members.find((m) => m.id === x)?.name).filter(Boolean).join(', ') : null;
  beacon = null;
  if (silent) { window.removeEventListener('deviceorientationabsolute', onOrient); window.removeEventListener('deviceorientation', onOrient); map3d?.setBeacon(null); return; }
  window.removeEventListener('deviceorientationabsolute', onOrient);
  window.removeEventListener('deviceorientation', onOrient);
  $('beacon').classList.add('hidden');
  $('beacon-chip').classList.add('hidden');
  map3d?.setBeacon(null);
  drawMap();
  if (found) {
    showBanner(`🎉 Te-ai găsit cu ${groupNames ?? f?.name ?? 'gașca'}!`);
    navigator.vibrate?.([80, 60, 80, 60, 300]);
    for (let i = 0; i < 26; i++) {
      const e = document.createElement('div');
      e.className = 'burst';
      e.textContent = ['🎉', '✨', '💖', '🔦', '🎶'][i % 5];
      e.style.left = '50%';
      e.style.top = '45%';
      const a = Math.random() * Math.PI * 2, d = 120 + Math.random() * 180;
      e.style.setProperty('--dx', Math.cos(a) * d + 'px');
      e.style.setProperty('--dy', Math.sin(a) * d + 'px');
      e.style.setProperty('--r', (Math.random() * 720 - 360) + 'deg');
      document.body.append(e);
      setTimeout(() => e.remove(), 1500);
    }
  }
}


// ---------- 📍 „Aproape de mine”: cea mai bună toaletă / apă / mâncare, ținând cont de coadă ----------
const NEAR = {
  wc: { word: 'toaleta', ico: '🚻' }, water: { word: 'apa', ico: '💧' }, food: { word: 'mâncarea', ico: '🍔' },
  bar: { word: 'barul', ico: '🍹' }, medical: { word: 'punctul medical', ico: '⛑️' }, charging: { word: 'încărcarea', ico: '🔋' },
};
async function findNearest(cat) {
  const ids = state.map.zones.filter((z) => z.type === cat).map((z) => z.nodeId);
  if (!ids.length) return setMsg('Nu există așa ceva pe hartă.', 'error');
  const from = me().nodeId;
  const plans = await Promise.all(ids.map((id) => (id === from ? { id, res: { status: 'ok', cost: 0, meters: 0 } } : api.plan(from, id).then((res) => ({ id, res })).catch(() => null))));
  const ok = plans.filter((p) => p?.res.status === 'ok').sort((a, b) => a.res.cost - b.res.cost);
  if (!ok.length) return setMsg('Nu găsesc rută acum. Încearcă Info Point.', 'error');
  const best = ok[0];
  const nearestByMeters = [...ok].sort((a, b) => a.res.meters - b.res.meters)[0];
  document.querySelectorAll('.near').forEach((b) => b.classList.toggle('active', b.dataset.cat === cat));
  if (best.id === from) return setMsg(`${NEAR[cat].ico} Ești chiar lângă ${node(best.id).label}!`, 'ok');
  const lvl = state.live?.nodes.find((n) => n.id === best.id);
  const queue = lvl ? ` · ${lvl.count < 15 ? 'coadă mică' : lvl.count < 50 ? 'ceva lume' : 'aglomerat'}` : '';
  const avoided = nearestByMeters.id !== best.id ? ` (am sărit peste ${node(nearestByMeters.id).label}: e mai aproape, dar plin)` : '';
  await routeToNode(best.id, `${NEAR[cat].ico} ${node(best.id).label}: ~${Math.round(best.res.meters)} m · ~${Math.max(1, Math.round(best.res.meters / 70))} min${queue}${avoided}`);
  map3d?.focusNode(best.id);
}

// ---------- 📌 Locurile mele: cortul și mașina (salvate pe telefon + în cont) ----------
const PIN_KEY = 'festivalos.mypins.v1';
const PIN_TYPES = [
  { id: 'tent', ico: '⛺', name: 'Cortul meu', hint: 'camping' },
  { id: 'car', ico: '🚗', name: 'Mașina mea', hint: 'parcare' },
];
const myPins = () => { const p = JSON.parse(localStorage.getItem(PIN_KEY) ?? '{}'); delete p.locker; return p; };
let pinMode = null;
function drawMyPins() {
  const pins = myPins();
  $('mypins').replaceChildren(
    ...PIN_TYPES.map((t) => {
      const at = pins[t.id] && node(pins[t.id]);
      const row = document.createElement('div');
      row.className = 'mypin' + (at ? '' : ' empty');
      if (at) {
        row.innerHTML = `<span class="ico">${t.ico}</span><span class="txt">${t.name}<small>${at.label}</small></span>`;
        const go = Object.assign(document.createElement('button'), { className: 'btn small primary', textContent: 'Du-mă' });
        go.addEventListener('click', async () => { await routeToNode(at.id, `${t.ico} Spre ${t.name.toLowerCase()} (${at.label})`); map3d?.focusNode(at.id); });
        const del = Object.assign(document.createElement('button'), { className: 'btn small ghost', textContent: '✕', title: 'Șterge' });
        del.addEventListener('click', () => { const p = myPins(); delete p[t.id]; localStorage.setItem(PIN_KEY, JSON.stringify(p)); drawMyPins(); drawMap(); syncAccount({ places: p }); });
        row.append(go, del);
      } else {
        row.innerHTML = `<span class="ico">${t.ico}</span><span class="txt">+ Salvează ${t.name.toLowerCase()} <small>atinge apoi locul pe hartă (ex. ${t.hint})</small></span>`;
        row.addEventListener('click', () => startPinMode(t.id));
      }
      return row;
    }),
  );
}
function startPinMode(type) {
  pinMode = type;
  document.body.classList.add('pin-mode');
  const t = PIN_TYPES.find((x) => x.id === type);
  showBanner(`${t.ico} Atinge pe hartă locul unde e ${t.name.toLowerCase()}`);
}
function savePin(type, nodeId) {
  const p = myPins();
  p[type] = nodeId;
  localStorage.setItem(PIN_KEY, JSON.stringify(p));
  syncAccount({ places: p }); // în cont (baza de date): cortul te așteaptă și pe alt telefon
  pinMode = null;
  document.body.classList.remove('pin-mode');
  const t = PIN_TYPES.find((x) => x.id === type);
  showBanner(`${t.ico} Salvat: ${t.name} la ${node(nodeId).label}. Te duc oricând înapoi.`);
  drawMyPins();
  drawMap();
}
// pe hartă: steaguri cu emoji (2D + 3D), prin API-ul de straturi
window.FestivalMap.registerLayer({
  id: 'mypins',
  draw2d(svg, { node: nd, el: mk }) {
    for (const [type, id] of Object.entries(myPins())) {
      const n = nd(id), t = PIN_TYPES.find((x) => x.id === type);
      if (!n || !t) continue;
      svg.append(mk('text', { x: n.x - 3.4, y: n.y - 2.6, class: 'mypin2d', 'text-anchor': 'middle' }, t.ico));
    }
  },
  init3d({ THREE, scene, P, animate }) {
    this.THREE = THREE; this.P = P;
    this.group = new THREE.Group();
    scene.add(this.group);
    animate((t) => this.group.children.forEach((g, i) => (g.children[1].position.y = 9 + Math.sin(t * 2 + i) * 0.6)));
  },
  update3d(st) {
    const { THREE, P, group } = this;
    if (!group) return;
    group.clear();
    for (const [type, id] of Object.entries(myPins())) {
      const n = st.map.nodes.find((x) => x.id === id), t = PIN_TYPES.find((x) => x.id === type);
      if (!n || !t) continue;
      const g = new THREE.Group();
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 9, 6), new THREE.MeshBasicMaterial({ color: 0xffffff }));
      pole.position.y = 4.5;
      const c = document.createElement('canvas');
      c.width = c.height = 128;
      const x = c.getContext('2d');
      x.fillStyle = '#ff4fa3'; x.beginPath(); x.arc(64, 64, 58, 0, Math.PI * 2); x.fill();
      x.lineWidth = 8; x.strokeStyle = '#fff'; x.stroke();
      x.font = '64px serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(t.ico, 64, 70);
      const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
      const spr = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false }));
      spr.scale.setScalar(5.5);
      spr.position.y = 9;
      spr.renderOrder = 5;
      g.add(pole, spr);
      g.position.copy(P(n)).add(new THREE.Vector3(-3, 0, -3));
      group.add(g);
    }
  },
});

// 🔦 alegi pe cine cauți (buton mare pe hartă + în panou)
function openFindPicker() {
  const list = state.members.filter((m) => m.id !== 'me' && (m.status === 'sharing_on' || m.status === 'stale'));
  const sel = new Set();
  const go = $('pick-go');
  const upd = () => {
    go.disabled = sel.size === 0;
    go.textContent = sel.size > 1 ? `🔦 Caută-vă toți ${sel.size + 1}` : '🔦 Pornește lanterna';
    $('pick-list').querySelectorAll('.fr').forEach((b) => b.classList.toggle('on', sel.has(b.dataset.id)));
    $('pick-all').textContent = sel.size === list.length ? 'Niciunul' : `👥 Toată gașca (${list.length})`;
  };
  $('pick-list').replaceChildren(
    ...list.map((m) => {
      const b = document.createElement('button');
      b.className = 'fr';
      b.dataset.id = m.id;
      b.innerHTML = `<span class="bub" style="background:${m.color}">${faceHtml(m.avatar)}</span><span class="nm">${m.name}</span><span class="ago">${node(m.nodeId).label.replace(' · Pink', '')}</span><span class="tick">✓</span>`;
      b.addEventListener('click', () => { sel.has(m.id) ? sel.delete(m.id) : sel.add(m.id); upd(); });
      return b;
    }),
  );
  $('pick-all').classList.toggle('hidden', list.length < 2);
  $('pick-all').onclick = () => { if (sel.size === list.length) sel.clear(); else list.forEach((m) => sel.add(m.id)); upd(); };
  go.onclick = () => { if (!sel.size) return; $('find-pick').close(); startBeacon([...sel]); };
  upd();
  $('find-pick').showModal();
}


// ---------- 🚨 exercițiu de evacuare (SIMULAT, pornit de operator) ----------
// Datele de aglomerație sunt orientative: asta e un exercițiu / suport de decizie, nu un sistem real de siguranță.
const IS_OPERATOR = new URLSearchParams(location.search).has('operator');
let evacSeen = null;
function updateEvac2d() {
  const svg = $('map');
  svg.querySelector('.evac-layer')?.remove();
  const ev = state.evac;
  if (!ev?.active) return;
  const g = el('g', { class: 'evac-layer' });
  for (const id of ev.affected) { const n = node(id); if (n) g.append(el('circle', { cx: n.x, cy: n.y, r: 6, class: 'evac2d' })); }
  for (const ex of ev.exitsNow ?? []) {
    const n = node(ex.id);
    if (!n) continue;
    g.append(el('circle', { cx: n.x, cy: n.y, r: 3.4, class: 'exit2d' }));
    g.append(el('text', { x: n.x, y: n.y - 4.2, 'text-anchor': 'middle', class: 'exit2d-t' }, `🚪 ${ex.people}`));
  }
  svg.insertBefore(g, svg.querySelector('.bubble2d'));
}
function drawEvacArrow() {
  const r = state.evacRoute;
  if (!r?.nodes || r.nodes.length < 2) return;
  const a = node(r.nodes[0]), b = node(r.nodes[1]);
  $('ev-arrow').style.transform = `rotate(${bearingTo(a, b) - (heading ?? 0)}deg)`;
}
async function onEvacuation(ev) {
  const prev = state.evac;
  state.evac = ev;
  map3d?.setEvacuation(ev);
  updateEvac2d();
  if (!ev.active) {
    if (prev?.active) {
      $('evac').classList.add('hidden');
      $('evac-chip').classList.add('hidden');
      if (state.mode === 'evac') { state.mode = null; state.result = null; drawMap(); }
      window.removeEventListener('deviceorientation', onOrient);
      showBanner('✅ Exercițiul de evacuare s-a încheiat');
      evacSeen = null;
    }
    return;
  }
  if (evacSeen === ev.id + me().nodeId) return; // deja tratat pentru poziția mea
  evacSeen = ev.id + me().nodeId;
  const r = await fetch(`/api/evacuate/route?node=${encodeURIComponent(me().nodeId)}`).then((x) => x.json()).catch(() => null);
  if (!r?.active) return;
  if (r.affected && r.exit) {
    state.evacRoute = r;
    state.mode = 'evac';
    state.result = { routes: [{ memberId: 'me', nodes: r.nodes, edges: r.edges, meters: r.meters, found: true }], meetingPoint: null };
    $('ev-zone').textContent = `Zona ${ev.zoneLabel} se evacuează${ev.reason ? ` · ${ev.reason}` : ''}`;
    $('ev-exit').textContent = `➜ ${r.exitLabel}`;
    $('ev-dist').textContent = `~${r.meters} m · ~${Math.max(1, Math.round(r.meters / 70))} min`;
    $('evac').classList.remove('hidden');
    $('evac-chip').className = 'evac-chip go';
    $('evac-chip').classList.remove('hidden');
    $('evac-chip').textContent = `🚨 Exercițiu: mergi spre ${r.exitLabel} (~${r.meters} m) · atinge pentru săgeată`;
    navigator.vibrate?.([400, 150, 400, 150, 400]);
    window.addEventListener('deviceorientation', onOrient);
    drawEvacArrow();
    setMsg(`🚨 Exercițiu de evacuare: ${r.exitLabel}, ~${r.meters} m`, 'error');
    drawMap();
  } else {
    $('evac-chip').className = 'evac-chip';
    $('evac-chip').classList.remove('hidden');
    $('evac-chip').textContent = `⚠️ Exercițiu de evacuare: zona ${ev.zoneLabel}. Rutele o ocolesc automat.`;
    if (state.mode === 'route') await computeRoute().catch(() => {});
    drawMap();
  }
}
async function pollEvac() {
  const ev = await fetch('/api/evacuate').then((x) => (x.ok ? x.json() : null)).catch(() => null);
  if (ev) await onEvacuation(ev);
}


// ---------- 📍 LOCAȚIE LIVE (GPS, merge și fără internet) ----------
const GPS_KEY = 'festivalos.gps.v1';
const gps = { on: false, watch: null, anchor: null, raw: null, pos: null, acc: null, err: null, calibrating: false, unsent: false, scale: 8, mode: 'auto', lastFix: 0, heading: null, steps: 0 };
try { Object.assign(gps, JSON.parse(localStorage.getItem(GPS_KEY) ?? '{}')); gps.on = false; } catch {}
const saveGps = () => localStorage.setItem(GPS_KEY, JSON.stringify({ anchor: gps.anchor, scale: gps.scale, custom: !!gps.custom, calA: gps.calA ?? null, mode: gps.mode, wasOn: gps.on }));

// GPS-ul e „bun” dacă a venit o poziție în ultimele 8 s cu precizie sub 30 m; altfel mergem pe pași + busolă
// fără senzor de pași (nu vin date de mișcare), acceptăm și GPS mai imprecis (până la 100 m), ca punctul să se miște totuși
const gpsGood = () => gps.mode !== 'steps' && Date.now() - gps.lastFix < 8000 && ((gps.acc ?? 99) <= 30 || ((gps.acc ?? 999) <= 100 && Date.now() - (gps.motionAt ?? 0) > 5000));
const stepper = createStepDetector({ onStep: onStep });
function onMotionPdr(e) {
  const g = e.accelerationIncludingGravity;
  if (g && g.x != null) { gps.motionAt = Date.now(); stepper.feed(e.timeStamp, g.x, g.y, g.z); }
}
function onOrientPdr(e) {
  const h = headingFrom(e, screen.orientation?.angle ?? window.orientation ?? 0);
  if (h != null) gps.heading = gps.heading == null ? h : circLerp(gps.heading, h, 0.3);
}
const circLerp = (a, b, k) => (a + ((((b - a) % 360) + 540) % 360 - 180) * k + 360) % 360;

function toggleGps() {
  if (gps.on) return stopGps();
  gps.on = true;
  gps.err = null;
  // iPhone: permisiunile pentru mișcare + busolă se cer SINCRON din tap
  try { DeviceMotionEvent?.requestPermission?.().catch(() => {}); } catch {}
  try { DeviceOrientationEvent?.requestPermission?.().catch(() => {}); } catch {}
  window.addEventListener('devicemotion', onMotionPdr);
  window.addEventListener('deviceorientationabsolute', onOrientPdr);
  window.addEventListener('deviceorientation', onOrientPdr);
  document.body.classList.add('gps-on');
  $('fab-gps').setAttribute('aria-pressed', 'true');
  saveGps(); // ținem minte că e pornit: după refresh pornește singur
  if (!gps.pos) { const n = node(me().nodeId); gps.pos = { x: n.x, y: n.y, at: Date.now() }; } // pornim de unde ești pe hartă
  drawGps2d();
  updateGpsChip();
  if ('geolocation' in navigator) gps.watch = navigator.geolocation.watchPosition(onGpsFix, onGpsErr, { enableHighAccuracy: true, maximumAge: 2000, timeout: 20000 });
  else gps.err = null;
}
function stopGps() {
  if (gps.watch != null) navigator.geolocation.clearWatch(gps.watch);
  window.removeEventListener('devicemotion', onMotionPdr);
  window.removeEventListener('deviceorientationabsolute', onOrientPdr);
  window.removeEventListener('deviceorientation', onOrientPdr);
  Object.assign(gps, { on: false, watch: null, pos: null, raw: null, focused: false });
  if (me()) me().live = null;
  saveGps();
  document.body.classList.remove('gps-on');
  $('fab-gps').setAttribute('aria-pressed', 'false');
  updateGpsChip();
  drawGps2d();
}
function onGpsErr(e) {
  gps.err = e.code === 1 ? (window.isSecureContext ? 'fără GPS' : 'GPS doar pe https') : null;
  updateGpsChip();
}
function onStep() {
  if (!gps.on || gpsGood() || !gps.pos) return;
  gps.steps++;
  const h = gps.heading ?? 0;
  const next = stepOnMap(gps.pos, h, gps.scale, gps.anchor?.rot ?? 0);
  const s = snapToPaths(state.map, next.x, next.y);
  applyPos(s.d < 3 ? { x: s.x, y: s.y } : next, null);
}
function onGpsFix(p) {
  const { latitude: lat, longitude: lon, accuracy } = p.coords;
  gps.raw = { lat, lon };
  gps.acc = Math.round(accuracy);
  gps.err = null;
  gps.lastFix = Date.now();
  // prima poziție: o legăm de locul tău de pe hartă (o poți recalibra oricând)
  if (!gps.anchor) {
    const n = gps.pos ?? node(me().nodeId) ?? node('gate');
    gps.anchor = { lat, lon, x: n.x, y: n.y, rot: 0 };
    saveGps();
  }
  if (!gpsGood()) return updateGpsChip(); // GPS slab (în sală / mulțime) -> pașii mută punctul
  const target = toMap({ ...gps.anchor, scale: gps.scale }, lat, lon);
  const s = snapToPaths(state.map, target.x, target.y);
  const pt = s.d < 6 ? { x: s.x, y: s.y } : target; // prea departe de alei (ex. pe câmp) -> punctul real
  applyPos(pt, accuracy);
}
let lastLiveDraw = { x: -9, y: -9, at: 0 };
function applyPos(pt, accuracy) {
  const sm = accuracy == null ? pt : smooth(gps.pos, pt, accuracy);
  gps.pos = { ...sm, at: Date.now() };
  // avatarul tău merge pe hartă după GPS / pași (redesenăm des, dar nu la fiecare tremur)
  me().live = { x: gps.pos.x, y: gps.pos.y };
  if (Math.hypot(gps.pos.x - lastLiveDraw.x, gps.pos.y - lastLiveDraw.y) > 0.35 && Date.now() - lastLiveDraw.at > 1200) {
    lastLiveDraw = { x: gps.pos.x, y: gps.pos.y, at: Date.now() };
    setTimeout(() => { drawMap(); if (realCrew) pushMe(); }, 0);
  }
  // locul cel mai apropiat devine „unde sunt” (rute, punct de întâlnire, Aproape de mine)
  const near = nearestLocation(state.map, gps.pos.x, gps.pos.y);
  const nodeNow = near && near.d < 5 ? near.id : snapToPaths(state.map, gps.pos.x, gps.pos.y).nodeId;
  if (nodeNow && nodeNow !== me().nodeId) {
    me().nodeId = nodeNow;
    if (me().status === 'stale') me().status = 'sharing_on';
    refresh();
  }
  if (!gps.focused) { gps.focused = true; map3d?.focusNode(me().nodeId); }
  drawGps2d();
  updateGpsChip();
}
function updateGpsChip() {
  const chip = $('gps-chip');
  if (!chip) return;
  chip.classList.toggle('hidden', !gps.on);
  if (!gps.on) return;
  const off = !navigator.onLine || gps.unsent || net.offline;
  const where = node(me().nodeId)?.label.replace(' · Pink', '') ?? '';
  const src = gpsGood() ? `📍 GPS${gps.acc ? ' ±' + gps.acc + ' m' : ''}` : `👣 ${gps.steps} pași${gps.heading == null ? ' · fără busolă' : ''}`;
  $('gps-txt').textContent = gps.calibrating
    ? '🎯 Atinge pe hartă locul unde ești acum'
    : `${off ? '📴 ' : ''}${src} · ${where}${gps.err ? ' · ' + gps.err : ''}`;
  $('gps-txt').title = off ? 'Fără internet: GPS-ul și harta merg în continuare; poziția se trimite când revine semnalul.' : 'Locația ta live din GPS';
  chip.classList.toggle('offline', off);
  // scara GPS: cât te miști pe hartă pentru 1 m mers în realitate
  chip.classList.toggle('cal', !!gps.calibrating);
  $('gps-scale').textContent = gps.custom ? `📏 ×${gps.scale.toFixed(1)} potrivit` : gps.scale === 1 ? '🎪 festival real' : gps.scale === 20 ? '🏠 cameră ×20' : '🏫 sală ×8';
  $('gps-scale').title = gps.scale === 1 ? '1 m mers = 1 m pe hartă (la festivalul adevărat)' : `Demo: 1 m mers = ${gps.scale} m pe hartă, ca să traversezi festivalul mergând prin ${gps.scale === 20 ? 'cameră' : 'sală'}`;
  $('gps-mode').textContent = gps.mode === 'steps' ? '👣 doar pași' : '📍 auto';
  $('gps-mode').setAttribute('aria-pressed', String(gps.mode === 'steps'));
}
function drawGps2d() {
  const svg = $('map');
  let g = svg.querySelector('#gps2d');
  if (!gps.pos) return g?.remove();
  if (!g) {
    g = document.createElementNS(SVG, 'g');
    g.id = 'gps2d';
    g.innerHTML = '<circle class="gps-acc" r="4"/><circle class="gps-pulse" r="2"/><circle class="gps-dot" r="1.5"/>';
    svg.append(g);
  }
  g.setAttribute('transform', `translate(${gps.pos.x.toFixed(2)} ${gps.pos.y.toFixed(2)})`);
  g.querySelector('.gps-acc').setAttribute('r', (gpsGood() ? Math.min(12, Math.max(2, ((gps.acc ?? 10) * gps.scale) / 6)) : 2.6).toFixed(1));
}
// 3D: un punct albastru cu inel pulsatoriu, care alunecă lin spre poziția nouă
window.FestivalMap.registerLayer({
  id: 'gps-live',
  draw2d() { drawGps2d(); },
  init3d({ THREE, scene, P, animate }) {
    const grp = new THREE.Group();
    const dot = new THREE.Mesh(new THREE.SphereGeometry(1.6, 20, 14), new THREE.MeshBasicMaterial({ color: 0x3aa0ff }));
    dot.position.y = 2.2;
    const halo = new THREE.Mesh(new THREE.SphereGeometry(2.3, 20, 14), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.35 }));
    halo.position.y = 2.2;
    const ring = new THREE.Mesh(new THREE.RingGeometry(2, 2.6, 40), new THREE.MeshBasicMaterial({ color: 0x3aa0ff, transparent: true, side: THREE.DoubleSide, depthWrite: false }));
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.3;
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 30, 8, 1, true), new THREE.MeshBasicMaterial({ color: 0x3aa0ff, transparent: true, opacity: 0.35, depthWrite: false }));
    beam.position.y = 15;
    grp.add(halo, dot, ring, beam);
    grp.visible = false;
    scene.add(grp);
    const target = new THREE.Vector3();
    animate((t) => {
      grp.visible = !!gps.pos;
      if (!gps.pos) return;
      target.copy(P(gps.pos));
      if (grp.position.distanceTo(target) > 40) grp.position.copy(target);
      else grp.position.lerp(target, 0.12);
      const k = (t * 0.8) % 1;
      ring.scale.setScalar(1 + k * 3);
      ring.material.opacity = 0.8 * (1 - k);
    });
  },
});
window.addEventListener('online', () => { gps.unsent = false; sendPresence(); updateGpsChip(); });
net.listeners.add((off) => { document.body.classList.toggle('net-off', off); gps.unsent = off || gps.unsent; updateGpsChip(); });
window.addEventListener('offline', updateGpsChip);

// ---------- 🤝 PACTUL GAȘCII (merge fără semnal) ----------
// Salvat pe telefon; se trimite prietenilor ca link (?pact=nod@HH:MM) cât încă e net.
const PACT_KEY = 'festivalos.pact.v1';
const WALK_M_PER_MIN = 65; // prin mulțime, mai încet decât pe stradă
let pact = null;
try { pact = JSON.parse(localStorage.getItem(PACT_KEY) ?? 'null'); } catch {}
function pactTime(p) {
  // ora „HH:MM” -> următoarea apariție (azi sau după miezul nopții)
  const [h, m] = p.time.split(':').map(Number);
  const d = new Date(p.setAt ?? Date.now());
  d.setHours(h, m, 0, 0);
  if (d.getTime() < (p.setAt ?? Date.now()) - 5 * 60_000) d.setDate(d.getDate() + 1);
  return d.getTime();
}
function savePact(p) {
  pact = p;
  if (realCrew && !syncingPact) crewReq('PUT', `/api/crew/groups/${realCrew.code}/pact`, { me: crewId(), ...(p ? { nodeId: p.nodeId, time: p.time } : { nodeId: null }) }).catch(() => {});
  if (p) localStorage.setItem(PACT_KEY, JSON.stringify(p));
  else localStorage.removeItem(PACT_KEY);
  pact && (pact.warned = false);
  drawPact();
  drawMap();
}
function openPact() {
  const sel = $('pact-place');
  sel.replaceChildren(
    ...state.map.nodes
      .filter((n) => n.meetable)
      .map((n) => Object.assign(document.createElement('option'), { value: n.id, textContent: n.label })),
  );
  const rec = state.result?.meetingPoint?.nodeId;
  sel.value = pact?.nodeId ?? rec ?? 'info';
  const in1h = new Date(Date.now() + 60 * 60_000);
  $('pact-time').value = pact?.time ?? `${String(in1h.getHours()).padStart(2, '0')}:${in1h.getMinutes() < 30 ? '00' : '30'}`;
  // scurtături: „după headliner”, „la miezul nopții” etc.
  $('pact-quick').replaceChildren(
    ...[['+30 min', 30], ['+1 oră', 60], ['+2 ore', 120], ['00:00', null]].map(([t, add]) => {
      const b = Object.assign(document.createElement('button'), { type: 'button', className: 'chip', textContent: t });
      b.addEventListener('click', () => {
        const d = add == null ? new Date(new Date().setHours(24, 0, 0, 0)) : new Date(Date.now() + add * 60_000);
        $('pact-time').value = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
      });
      return b;
    }),
  );
  $('pact-dlg').showModal();
}
function pactShareUrl(p) {
  return `${location.origin}${location.pathname}?pact=${encodeURIComponent(p.nodeId + '@' + p.time)}`;
}
async function sharePact() {
  const p = { nodeId: $('pact-place').value, time: $('pact-time').value, setAt: Date.now() };
  savePact(p);
  const text = `🤝 Pactul gașcii: dacă ne pierdem, ne vedem la ${node(p.nodeId).label} la ${p.time}.`;
  const url = pactShareUrl(p);
  try {
    if (navigator.share) await navigator.share({ title: 'Pactul gașcii', text, url });
    else { await navigator.clipboard.writeText(`${text} ${url}`); setMsg('📋 Link copiat: trimite-l pe grupul gașcii.', 'ok'); }
  } catch {}
  $('pact-dlg').close();
}
function drawPact() {
  const chip = $('pact-chip');
  if (!pact || !node(pact.nodeId)) {
    chip.classList.add('hidden');
    $('pact-title').textContent = 'Pactul gașcii';
    $('pact-sub').textContent = 'Dacă ne pierdem fără semnal: ne vedem la… la ora…';
    return;
  }
  const at = pactTime(pact);
  const mins = Math.round((at - Date.now()) / 60_000);
  if (mins < -30) return savePact(null); // a trecut demult -> îl ștergem
  const label = node(pact.nodeId).label.replace(' · Pink', '');
  const r = planOfflineMeters(me().nodeId, pact.nodeId);
  const walk = r == null ? null : Math.max(1, Math.round(r / WALK_M_PER_MIN));
  const leaveIn = walk == null ? null : mins - walk;
  const when = mins > 0 ? `în ${mins >= 60 ? Math.floor(mins / 60) + ' h ' + (mins % 60) + ' min' : mins + ' min'}` : mins === 0 ? 'ACUM' : `de ${-mins} min`;
  chip.classList.remove('hidden');
  chip.classList.toggle('urgent', leaveIn != null && leaveIn <= 5);
  chip.textContent = leaveIn != null && leaveIn <= 5 && mins > -10
    ? `🤝 Pornește spre ${label}! ~${walk} min de mers · întâlnire ${when}`
    : `🤝 ${label} · ${pact.time} (${when})`;
  $('pact-title').textContent = `🤝 ${label} la ${pact.time}`;
  $('pact-sub').textContent = walk == null ? 'Salvat pe telefon, merge și fără semnal' : `~${walk} min de mers de unde ești · salvat offline`;
  // o singură alertă: cu ~5 min înainte să trebuiască să pleci
  if (leaveIn != null && leaveIn <= 5 && mins > -10 && !pact.warned) {
    pact.warned = true;
    localStorage.setItem(PACT_KEY, JSON.stringify(pact));
    navigator.vibrate?.([200, 100, 200, 100, 400]);
    showBanner(`🤝 E timpul! Pornește spre ${label}: ~${walk} min de mers.`);
  }
}
function planOfflineMeters(from, to) {
  try { const r = planOffline(state.map, from, to); return r.status === 'ok' ? r.meters : null; } catch { return null; }
}
// steagul pactului pe hartă (2D + 3D)
window.FestivalMap.registerLayer({
  id: 'pact',
  draw2d(svg, { node: nd, el: mk }) {
    const n = pact && nd(pact.nodeId);
    if (!n) return;
    svg.append(mk('circle', { cx: n.x, cy: n.y, r: 4.2, class: 'pact2d' }));
    svg.append(mk('text', { x: n.x + 3.6, y: n.y - 3.2, class: 'mypin2d', 'text-anchor': 'middle' }, '🤝'));
  },
  init3d({ THREE, scene, P, animate, label }) {
    const g = new THREE.Group();
    const ring = new THREE.Mesh(new THREE.TorusGeometry(6, 0.35, 8, 48), new THREE.MeshBasicMaterial({ color: 0x7cf7c5 }));
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.6;
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 60, 10, 1, true), new THREE.MeshBasicMaterial({ color: 0x7cf7c5, transparent: true, opacity: 0.35, depthWrite: false }));
    beam.position.y = 30;
    const tag = label('🤝 Pactul gașcii', 'label3d meet3d pact3d');
    tag.position.y = 22;
    g.add(ring, beam, tag);
    scene.add(g);
    animate((t) => {
      const n = pact && state.map.nodes.find((x) => x.id === pact.nodeId);
      g.visible = !!n;
      tag.element.style.display = n ? '' : 'none';
      if (!n) return;
      g.position.copy(P(n));
      ring.scale.setScalar(1 + 0.12 * Math.sin(t * 3));
      tag.element.textContent = `🤝 ${pact.time}`;
    });
  },
});
setInterval(drawPact, 20_000);

// ---------- 👥 GAȘCĂ REALĂ (cod PINK-XXXX, prin backend) ----------
// Un id separat de cel anonim pentru aglomerație, ca serverul să nu poată lega cele două.
const CREW_KEY = 'festivalos.crew.v1', CREW_ID_KEY = 'festivalos.crewid.v1';
let realCrew = null;
try { realCrew = JSON.parse(localStorage.getItem(CREW_KEY) ?? 'null'); } catch {}
const crewId = () => {
  let id = localStorage.getItem(CREW_ID_KEY);
  if (!id) { id = 'crew-' + [...crypto.getRandomValues(new Uint8Array(9))].map((b) => b.toString(16).padStart(2, '0')).join(''); localStorage.setItem(CREW_ID_KEY, id); }
  return id;
};
async function crewReq(method, path, body) {
  const res = await fetch(path, { method, headers: { authorization: `Bearer ${authToken()}`, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const data = res.status === 204 ? {} : await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error ?? `HTTP ${res.status}`), { status: res.status });
  return data;
}
// 🔋 bateria reală: Battery API există pe Android/Chrome; iPhone (Safari) NU o oferă paginilor web,
// așa că acolo omul spune el cât are (2 atingeri) și gașca vede „~50% · spus acum 5 min”.
const BATT_KEY = 'festivalos.batt.v1';
const batt = { level: null, charging: false, api: false, manual: null };
try { batt.manual = JSON.parse(localStorage.getItem(BATT_KEY) ?? 'null'); } catch {}
const battManualFresh = () => batt.manual && Date.now() - batt.manual.at < 6 * 3600_000;
function applyBatt() {
  const m = me();
  if (batt.api) { m.battery = batt.level; m.charging = batt.charging; m.batteryManual = false; }
  else if (battManualFresh()) { m.battery = batt.manual.level; m.charging = !!batt.manual.charging; m.batteryManual = true; m.batteryAgeMin = Math.floor((Date.now() - batt.manual.at) / 60_000); }
  else { m.battery = null; m.batteryManual = false; }
}
function setManualBatt(level, charging = false) {
  batt.manual = { level, charging, at: Date.now() };
  localStorage.setItem(BATT_KEY, JSON.stringify(batt.manual));
  applyBatt();
  drawFriendsRow();
  if (realCrew) pushMe(true);
  if (cardFor === 'me' && !$('friend-card').classList.contains('hidden')) openFriend('me');
  if ($('profile').open) $('pf-batt').replaceChildren(battPicker());
  showBanner(charging ? '⚡ Gașca vede că îți încarci telefonul' : `🔋 Gașca vede că ai ~${level}%`);
}
applyBatt();
navigator.getBattery?.().then((b) => {
  const upd = () => { batt.api = true; batt.level = Math.round(b.level * 100); batt.charging = b.charging; applyBatt(); drawFriendsRow(); };
  upd();
  b.addEventListener('levelchange', upd);
  b.addEventListener('chargingchange', upd);
}).catch(() => {});
function meForCrew() {
  const m = me();
  const live = gps.pos && Date.now() - gps.pos.at < 60_000 ? { x: +gps.pos.x.toFixed(2), y: +gps.pos.y.toFixed(2) } : {};
  return { id: crewId(), name: m.name, emoji: m.avatar.emoji || '🙂', color: m.color, ...(m.avatar.mspec && !m.avatar.autoAv ? { avatarSpec: m.avatar.mspec } : {}), nodeId: m.nodeId, ...live, sharing: m.status !== 'sharing_off', ...(vibe?.running ? { energy: vibe.value } : {}), ...(applyBatt(), m.battery != null ? { battery: m.battery, charging: !!m.charging, batteryManual: !!m.batteryManual, ...(m.batteryManual ? { batteryAgeMin: m.batteryAgeMin } : {}) } : {}) };
}
const demoCrew = state.members;
function applyGroup(g) {
  realCrew = { code: g.code, name: g.name, version: g.version, owner: g.owner ?? null };
  localStorage.setItem(CREW_KEY, JSON.stringify(realCrew));
  const prev = Object.fromEntries(state.members.map((m) => [m.id, m]));
  const others = g.members
    .filter((m) => m.id !== crewId())
    .map((m, i) => {
      const nodeId = m.nodeId ?? (m.x != null ? nearestLocation(state.map, m.x, m.y)?.id : null) ?? prev[m.id]?.nodeId ?? me().nodeId;
      const base = { ...defaultAvatar(m.name, i + 1), nickname: m.name, accentColor: m.color, emoji: m.emoji };
      const avatar = m.avatarSpec ? applyMaria(base, m.avatarSpec, avatarsChanged) : withAuto(base, m.id);
      return { id: m.id, real: true, avatar, get name() { return this.avatar.nickname; }, get color() { return this.avatar.accentColor; }, status: m.status, nodeId, seenMin: m.seenMin, seenSec: m.seenSec, battery: m.battery, charging: m.charging, batteryManual: m.batteryManual, batteryAgeMin: m.batteryAgeMin, live: m.x != null ? { x: m.x, y: m.y } : null };
    });
  const sig = () => JSON.stringify(state.members.map((m) => [m.id, m.nodeId, m.status, m.live ? Math.round(m.live.x * 2) + ',' + Math.round(m.live.y * 2) : '']));
  const before = sig();
  state.members = [me(), ...others];
  // pactul gășcii: cel mai nou câștigă și se salvează și offline pe telefon
  if (g.pact && (!pact || g.pact.setAt > (pact.setAt ?? 0))) { syncingPact = true; savePact({ nodeId: g.pact.nodeId, time: g.pact.time, setAt: g.pact.setAt }); syncingPact = false; }
  drawCrewReal();
  handleBeacons(g.beacons ?? []);
  // 🔋 alertă: un prieten are sub 20% -> o singură dată pe „coborâre”
  for (const m of others) {
    if (m.battery == null) continue;
    if (m.battery < 20 && !m.charging && !lowBattWarned.has(m.id)) {
      lowBattWarned.add(m.id);
      navigator.vibrate?.([120, 80, 120]);
      showBanner(`🪫 ${m.name} mai are ${m.battery}% baterie! Stabiliți un 🤝 pact până nu se închide telefonul.`);
    } else if (m.battery >= 25 || m.charging) lowBattWarned.delete(m.id);
  }
  if (sig() !== before) refresh();
}
// 🔦 lanterna sincronizată: când un prieten te caută, ecranul tău clipește în ACELEAȘI culori
const beaconSeen = new Set(), beaconIn = new Map(), lastFound = new Map();
function handleBeacons(list) {
  const mine = crewId();
  for (const x of list) if (x.found) lastFound.set(x.from, x.at);
  // eu caut, iar prietenul a apăsat „Ne-am găsit!” -> sărbătorim la amândoi
  if (beacon && !beacon.incoming) {
    // lanternă de grup: fiecare care apasă „Ne-am găsit” iese din căutare; când i-ai găsit pe toți -> sărbătoare
    for (const x of beacon.ids) if ((lastFound.get(x) ?? 0) > beacon.foundAt0 && !beacon.foundIds.has(x)) {
      beacon.foundIds.add(x);
      if (beacon.foundIds.size < beacon.ids.length) showBanner(`✅ ${state.members.find((m) => m.id === x)?.name ?? 'Un prieten'} te-a găsit! Mai cauți ${beacon.ids.length - beacon.foundIds.size}.`);
    }
    if (beacon.foundIds.size >= beacon.ids.length) return stopBeacon(true);
  }
  const incoming = list.filter((b) => b.to === mine || (Array.isArray(b.to) && b.to.includes(mine)));
  beaconIn.clear();
  for (const b of incoming) beaconIn.set(b.from, b.at);
  const b = incoming.sort((x, y) => y.at - x.at)[0];
  if (b && !beaconSeen.has(b.from + ':' + b.at) && beacon?.id !== b.from && state.members.some((m) => m.id === b.from)) {
    beaconSeen.add(b.from + ':' + b.at);
    startBeacon(b.from, { incoming: true, group: Array.isArray(b.to) ? [b.from, ...b.to] : null });
  }
  // prietenul a oprit lanterna (sau v-ați găsit) -> o oprim și la noi
  if (beacon?.incoming && !beaconIn.has(beacon.id)) {
    const found = list.some((x) => x.from === beacon.id && x.found);
    stopBeacon(found, { remote: true });
  }
}
const lowBattWarned = new Set();
let syncingPact = false, crewBusy = false, lastPushKey = '', lastPushAt = 0;
async function pullCrew() {
  if (!realCrew || crewBusy) return;
  crewBusy = true;
  try { applyGroup(await crewReq('GET', `/api/crew/groups/${realCrew.code}?me=${crewId()}`)); }
  catch (e) { if (e.status === 403 || e.status === 404) { const c = realCrew.code; leaveCrewLocal(); syncAccount({ crewCode: null }); setMsg('Nu mai ești în gașca ' + c + ' (ai ieșit sau ai fost scos).', 'warn'); showBanner('🚪 Nu mai ești în gașca ' + c); } }
  finally { crewBusy = false; }
}
async function pushMe(force = false) {
  if (!realCrew) return;
  const body = meForCrew();
  const key = JSON.stringify(body);
  if (!force && key === lastPushKey && Date.now() - lastPushAt < 9_000) return; // nimic nou: un „sunt aici” la ~10 s
  lastPushKey = key; lastPushAt = Date.now();
  try { applyGroup(await crewReq('PUT', `/api/crew/groups/${realCrew.code}/members/${crewId()}`, body)); } catch {}
}
async function createCrew(name) {
  applyGroup(await crewReq('POST', '/api/crew/groups', { name, member: meForCrew() }));
  setMsg(`👥 Gașca ta reală: ${realCrew.code}. Trimite codul prietenilor!`, 'ok');
  syncAccount({ crewCode: realCrew.code });
}
async function joinCrew(code) {
  applyGroup(await crewReq('POST', `/api/crew/groups/${encodeURIComponent(code.trim())}/join`, { member: meForCrew() }));
  setMsg(`👥 Ai intrat în ${realCrew.name} (${realCrew.code}).`, 'ok');
  syncAccount({ crewCode: realCrew.code });
}
// ---------- 🔐 cont cu email + parolă (gașca + profilul te urmează pe orice telefon) ----------
const ACCT_KEY = 'festivalos.account.v1';
let account = null;
try { account = JSON.parse(localStorage.getItem(ACCT_KEY) ?? 'null'); } catch {}
const acctErr = (t) => { $('crew-err').textContent = t; if ($('welcome')?.open) $('wl-err').textContent = t; };
async function acctReq(method, path, body) {
  const res = await fetch(path, { method, headers: { 'content-type': 'application/json', ...(account?.token ? { 'x-account-token': account.token } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const data = res.status === 204 ? {} : await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error ?? `HTTP ${res.status}`), { status: res.status });
  return data;
}
function drawAccount() {
  $('acct-out')?.classList.toggle('hidden', !!account);
  $('acct-in')?.classList.toggle('hidden', !account);
  if (account) $('acct-who').textContent = `🔐 ${account.email}`;
  checkAngel();
}
// 😇 dacă organizatorii au pus contul tău ca „înger” (echipaj SOS), îți arătăm intrarea în tură
let angelFor = null;
async function checkAngel() {
  const chip = $('angel-chip'), link = $('acct-angel');
  const show = (on) => { chip?.classList.toggle('hidden', !on); link?.classList.toggle('hidden', !on); };
  if (!account?.token) { angelFor = null; return show(false); }
  if (angelFor === account.token) return;
  angelFor = account.token;
  try {
    const r = await fetch('/api/angels/me', { headers: { 'x-account-token': account.token } });
    show(r.ok);
  } catch { show(false); }
}
async function syncAccount(patch) {
  if (!account) return;
  try { await acctReq('PUT', '/api/crew/account', patch); }
  catch (e) { if (e.status === 401) { account = null; localStorage.removeItem(ACCT_KEY); drawAccount(); } }
}
async function loginAccount() {
  const email = $('acct-email').value.trim(), pin = $('acct-pin').value.trim();
  acctErr('');
  if (!email.includes('@')) { acctErr('Scrie emailul tău.'); return; }
  if (pin.length < 4) { acctErr('Scrie parola (cont nou: minim 6 caractere).'); return; }
  const m = me();
  const nm = ($('welcome')?.open ? $('wl-name').value : $('crew-me')?.value)?.trim();
  if (nm && nm !== m.name) { m.avatar.nickname = nm; saveAvatars(demoCrew); }
  try {
    const a = await acctReq('POST', '/api/crew/account/login', {
      email, pin, deviceCrewId: crewId(), crewCode: realCrew?.code ?? null,
      profile: { name: m.name === 'Eu' ? undefined : m.name, emoji: m.avatar.emoji, color: m.color },
    });
    if (a.needsVerify) {
      // cont nou: a plecat un mail cu butonul „Confirmă contul”; contul intră în baza de date abia după ce îl apeși
      pendingVerify = a.email;
      $('acct-verify').classList.remove('hidden');
      $('acct-resend').classList.remove('hidden');
      $('acct-help').textContent = a.sentBy === 'terminal'
        ? `📩 Mod demo (fără server de mail): linkul și codul au apărut în terminalul serverului. Te conectăm automat după confirmare.`
        : `📩 Ți-am trimis un mail pe ${a.email}. Deschide-l (verifică și Spam) și apasă „✅ Confirmă contul”: te conectăm automat aici. Sau scrie codul din mail:`;
      startConfirmPoll(email, pin);
      return;
    }
    await applyAccount(a);
  } catch (e) {
    acctErr(e.message === 'Failed to fetch' ? 'Fără net: încearcă când ai semnal.' : e.message);
  }
}
let pendingVerify = null, resetMode = false, confirmPoll = null;
// după ce omul apasă linkul din mail (pe orice dispozitiv), aplicația îl conectează singură
function startConfirmPoll(email, password) {
  clearInterval(confirmPoll);
  const until = Date.now() + 15 * 60_000;
  confirmPoll = setInterval(async () => {
    if (account || Date.now() > until || pendingVerify !== email) return clearInterval(confirmPoll);
    try {
      const a = await acctReq('POST', '/api/crew/account/login', { email, password, poll: true });
      if (a.token) {
        clearInterval(confirmPoll);
        pendingVerify = null;
        $('acct-verify').classList.add('hidden'); $('acct-resend').classList.add('hidden');
        await applyAccount({ ...a, created: true });
      }
    } catch { /* încă neconfirmat / fără net: reîncercăm */ }
  }, 3000);
}
async function forgotPin() {
  const email = $('acct-email').value.trim();
  acctErr('');
  if (!email.includes('@')) { acctErr('Scrie întâi emailul contului.'); return; }
  try {
    const r = await acctReq('POST', '/api/crew/account/forgot', { email });
    resetMode = true;
    pendingVerify = r.email;
    $('acct-verify').classList.remove('hidden');
    $('acct-pin').value = '';
    $('acct-pin').placeholder = 'Parolă nouă';
    $('acct-confirm').textContent = 'Schimbă parola';
    $('acct-help').textContent = r.sentBy === 'terminal'
      ? '🔑 Codul a apărut în terminalul serverului (mod demo). Scrie parola NOUĂ sus și codul aici:'
      : `🔑 Dacă ${r.email} are cont, ți-am trimis un cod (verifică și Spam). Scrie parola NOUĂ sus și codul aici:`;
    $('acct-code').focus();
  } catch (e) { acctErr(e.message === 'Failed to fetch' ? 'Fără net: încearcă când ai semnal.' : e.message); }
}
async function confirmAccount() {
  const code = $('acct-code').value.replace(/\s/g, '');
  acctErr('');
  if (!/^\d{6}$/.test(code)) { acctErr('Codul are 6 cifre.'); return; }
  const email = pendingVerify ?? $('acct-email').value.trim();
  try {
    let a;
    if (resetMode) {
      const password = $('acct-pin').value.trim();
      if (password.length < 6) { acctErr('Scrie sus parola nouă (minim 6 caractere).'); return; }
      a = await acctReq('POST', '/api/crew/account/reset', { email, code, password });
    } else a = await acctReq('POST', '/api/crew/account/verify', { email, code });
    pendingVerify = null; resetMode = false;
    $('acct-verify').classList.add('hidden');
    $('acct-code').value = '';
    $('acct-pin').placeholder = 'Parolă';
    $('acct-resend').classList.add('hidden');
    clearInterval(confirmPoll);
    $('acct-confirm').textContent = 'Confirmă';
    await applyAccount(a);
  } catch (e) { acctErr(e.message === 'Failed to fetch' ? 'Fără net: încearcă când ai semnal.' : e.message); }
}
// 👋 la prima deschidere: ecranul de bun venit folosește aceeași cutie de cont (o mutăm temporar în el)
const WELCOME_KEY = 'festivalos.welcome.v1';
function openWelcome() {
  const box = $('acct-out');
  $('wl-slot').append(box);
  $('wl-name').value = me().name === 'Eu' ? '' : me().name;
  $('wl-err').textContent = '';
  $('welcome').showModal();
}
function closeWelcome() {
  localStorage.setItem(WELCOME_KEY, '1');
  const box = $('acct-out');
  $('crew-dlg').insertBefore(box, $('acct-in'));
  if ($('welcome').open) $('welcome').close();
}
async function applyAccount(a) {
  const m = me();
  account = { email: a.email, token: a.token };
  localStorage.setItem(ACCT_KEY, JSON.stringify(account));
  // același „tu” pe orice telefon: id-ul din gașcă + numele + avatarul vin din cont
  const switched = a.crewId !== crewId();
  localStorage.setItem(CREW_ID_KEY, a.crewId);
  if (a.profile?.name) m.avatar.nickname = a.profile.name;
  if (a.profile?.emoji) m.avatar.emoji = a.profile.emoji;
  if (a.profile?.color) m.avatar.accentColor = a.profile.color;
  // avatarul din Avatar Mode vine și el din cont (telefon nou / incognito)
  if (a.profile?.avatarSpec) { try { localStorage.setItem('pinkpanic.saved', JSON.stringify(a.profile.avatarSpec)); localStorage.setItem('pinkpanic.draft', JSON.stringify(a.profile.avatarSpec)); } catch { /* */ } loadMyAvatar(); }
  saveAvatars(demoCrew);
  $('acct-pin').value = '';
  // 📌 locurile mele: ce e în cont câștigă; dacă contul nu are încă, urcăm ce e pe telefon
  const local = myPins();
  if (a.places && Object.keys(a.places).length) { localStorage.setItem(PIN_KEY, JSON.stringify({ ...local, ...a.places })); drawMyPins(); drawMap(); }
  else if (Object.keys(local).length) syncAccount({ places: local });
  if (a.crewCode && (switched || realCrew?.code !== a.crewCode)) {
    try { await joinCrew(a.crewCode); } catch { /* gașca a expirat: rămâi fără */ }
  } else if (!a.crewCode && realCrew) syncAccount({ crewCode: realCrew.code });
  drawAccount();
  if ($('welcome').open) closeWelcome(); else openCrewDlg();
  refresh();
  showBanner(a.created ? `🔐 Cont creat: ${a.email}. Pe alt telefon intri cu același email și parolă.` : `👋 Bine ai revenit, ${me().name}!${a.crewCode ? ' Gașca ta e înapoi.' : ''}`);
}
async function logoutAccount() {
  await acctReq('POST', '/api/crew/account/logout').catch(() => {});
  account = null;
  localStorage.removeItem(ACCT_KEY);
  drawAccount();
}

function leaveCrewLocal() {
  realCrew = null;
  localStorage.removeItem(CREW_KEY);
  state.members = demoCrew;
  drawCrewReal();
  refresh();
}
async function leaveCrew() {
  if (realCrew) await crewReq('DELETE', `/api/crew/groups/${realCrew.code}/members/${crewId()}?by=${crewId()}`).catch(() => {});
  leaveCrewLocal();
  syncAccount({ crewCode: null });
}
function drawCrewReal() {
  const b = $('crew-real-btn');
  if (!b) return;
  const n = state.members.filter((m) => m.real).length;
  b.textContent = realCrew ? `👥 ${realCrew.code} · ${n + 1} reali` : '👥 Gașcă reală';
  b.classList.toggle('on', !!realCrew);
}
// 👥 lista gășcii: cine a creat-o (👑) poate scoate oameni cu ✕
function drawCrewList() {
  const boss = realCrew?.owner === crewId();
  const row = (m, isMe) => {
    const d = document.createElement('div');
    d.className = 'crew-m';
    const crown = (isMe ? crewId() : m.id) === realCrew?.owner ? ' 👑' : '';
    d.innerHTML = `<span class="bub" style="background:${m.color}">${faceHtml(m.avatar)}</span><span class="nm">${isMe ? m.name + ' (tu)' : m.name}${crown}<small>${isMe ? '' : m.status === 'sharing_on' ? '' : STATUS_LABEL[m.status]}</small></span>`;
    if (boss && !isMe) {
      const x = Object.assign(document.createElement('button'), { className: 'btn small ghost', textContent: '✕ Scoate', title: `Scoate-l pe ${m.name} din gașcă` });
      x.addEventListener('click', () => kickMember(m));
      d.append(x);
    }
    return d;
  };
  $('crew-list').replaceChildren(row(me(), true), ...state.members.filter((m) => m.real).map((m) => row(m, false)));
}
async function kickMember(m) {
  if (!realCrew) return;
  if ($('crew-list').dataset.confirm !== m.id) {
    // al doilea tap confirmă (fără ferestre de tip confirm(), care blochează pe unele telefoane)
    $('crew-list').dataset.confirm = m.id;
    $('crew-err').textContent = `Mai apasă o dată „✕ Scoate” ca să-l/o scoți pe ${m.name}.`;
    return;
  }
  delete $('crew-list').dataset.confirm;
  try {
    await crewReq('DELETE', `/api/crew/groups/${realCrew.code}/members/${encodeURIComponent(m.id)}?by=${crewId()}`);
    $('crew-err').textContent = `🚪 ${m.name} nu mai e în gașcă.`;
    state.members = state.members.filter((x) => x.id !== m.id);
    drawCrewList(); drawCrewReal(); refresh();
    pullCrew();
  } catch (e) { $('crew-err').textContent = e.message; }
}
function openCrewDlg() {
  const d = $('crew-dlg');
  $('crew-in').classList.toggle('hidden', !!realCrew);
  $('crew-has').classList.toggle('hidden', !realCrew);
  if (realCrew) {
    $('crew-code').textContent = realCrew.code;
    $('crew-gname').textContent = realCrew.name;
    drawCrewList();
  } else {
    $('crew-me').value = me().name === 'Eu' ? '' : me().name;
    $('crew-name').value = $('crew-name').value || (me().name === 'Eu' ? 'Pink Panic' : `Gașca lui ${me().name}`);
  }
  $('crew-err').textContent = '';
  if (!d.open) d.showModal();
}
async function crewDlgAction(fn) {
  // numele tău real (prietenii te văd după el); se salvează în profil
  const nm = $('crew-me').value.trim();
  if (!realCrew && !nm) { $('crew-err').textContent = 'Scrie-ți numele, ca prietenii să te recunoască.'; return; }
  if (nm && nm !== me().name) { me().avatar.nickname = nm; saveAvatars(demoCrew); }
  try {
    await fn(); $('crew-dlg').close();
    if (!gps.on) toggleGps(); // gașca reală = locație live: pornim GPS-ul direct
    if (!batt.api && !battManualFresh()) setTimeout(() => openFriend('me'), 600); // iPhone: întreabă bateria
  } catch (e) { $('crew-err').textContent = e.status === 404 ? 'Nu există gașcă cu acest cod.' : e.message === 'Failed to fetch' ? 'Fără net: încearcă din nou când ai semnal.' : e.message; }
}
setInterval(() => { if (realCrew && !document.hidden) { pushMe(); pullCrew(); } }, 5000);
window.addEventListener('festival:event', (e) => { const ev = e.detail; if (ev?.type === 'crew.updated' && realCrew && ev.payload?.code === realCrew.code) pullCrew(); });

// ---------- 🧭 EXPLOREAZĂ (standuri, filtre, pin-uri) ----------
const ex = { stands: [], cats: {}, filter: new Set(), q: '', ready: false };
async function loadStands() {
  try {
    const r = await fetch('/api/stands').then((x) => x.json());
    ex.stands = r.stands; ex.cats = r.categories; ex.ready = true;
    localStorage.setItem('festivalos.stands.v1', JSON.stringify(r));
  } catch {
    const r = JSON.parse(localStorage.getItem('festivalos.stands.v1') ?? 'null'); // fără net: ultima copie
    if (r) { ex.stands = r.stands; ex.cats = r.categories; ex.ready = true; }
  }
  drawExCats();
  drawMap();
}
const exActive = () => ex.filter.size > 0 || ex.q.length > 0;
const exVisible = () => ex.stands.filter((s) => (ex.filter.size === 0 || ex.filter.has(s.category)) && matchStand(s, ex.q, ex.cats));
function drawExCats() {
  const order = ['wc', 'food', 'drinks', 'coffee', 'water', 'medical', 'entrance', 'shopping', 'activities', 'charging', 'lockers', 'info'];
  $('ex-cats').replaceChildren(
    ...order.filter((k) => ex.cats[k]).map((k) => {
      const c = ex.cats[k];
      const b = Object.assign(document.createElement('button'), { type: 'button', className: 'ex-cat' + (ex.filter.has(k) ? ' on' : '') });
      b.style.setProperty('--c', c.color);
      b.innerHTML = `<i></i>${c.emoji} ${c.label}`;
      b.addEventListener('click', () => { ex.filter.has(k) ? ex.filter.delete(k) : ex.filter.add(k); drawExCats(); drawExList(); drawMap(); window.dispatchEvent(new Event('sheet:open')); });
      return b;
    }),
  );
}
function standInfo(s) {
  const live = state.live?.nodes.find((n) => n.id === s.nodeId)?.count ?? 0;
  const same = ex.stands.filter((o) => o.nodeId === s.nodeId && o.category === s.category).length;
  const q = queueWord(queueMinutes(s, live, same));
  const r = planOffline(state.map, me().nodeId, s.nodeId);
  const walk = r.status === 'ok' ? Math.max(1, Math.round(r.meters / EX_WALK)) : null;
  return { q, walk };
}
function drawExList() {
  const on = exActive();
  $('ex-list').classList.toggle('hidden', !on);
  $('ex-head').classList.toggle('hidden', !on);
  $('ex-clear').classList.toggle('hidden', !ex.q);
  if (!on) return;
  const list = exVisible().map((s) => ({ s, ...standInfo(s) })).sort((a, b) => (a.walk ?? 99) + (a.q?.c === 'bad' ? 6 : 0) - ((b.walk ?? 99) + (b.q?.c === 'bad' ? 6 : 0)));
  $('ex-count').textContent = `${list.length} ${list.length === 1 ? 'stand' : 'standuri'} · cele mai bune primele`;
  $('ex-list').replaceChildren(
    ...list.slice(0, 40).map(({ s, q, walk }) => {
      const c = ex.cats[s.category];
      const row = Object.assign(document.createElement('button'), { type: 'button', className: 'ex-row' });
      row.innerHTML = `<span class="ex-ico" style="background:${c.color}">${c.emoji}</span>
        <span class="ex-txt"><b>${s.name}</b><small>${c.label} · ${s.desc}</small>
        <span class="ex-meta">${walk != null ? `🚶 ${walk} min` : ''}${q ? ` <em class="${q.c}">${q.t}</em>` : ''}</span></span><span class="ex-go">Du-mă</span>`;
      row.addEventListener('click', () => {
        routeToNode(s.nodeId, `${c.emoji} Spre ${s.name}${walk != null ? `: ~${walk} min de mers` : ''}${q ? ` · ${q.t}` : ''}`).then(() => map3d?.focusNode(s.nodeId));
      });
      return row;
    }),
  );
}
// pin-uri: toate mici, iar cele filtrate mari; în 2D se pot atinge
window.FestivalMap.registerLayer({
  id: 'stands',
  draw2d(svg, { el: mk }) {
    if (!ex.ready) return;
    const shown = exActive() ? exVisible() : ex.stands;
    for (const s of shown) {
      const c = ex.cats[s.category];
      const g = mk('g', { class: 'pin2d' + (exActive() ? ' big' : ''), transform: `translate(${s.x} ${s.y})` });
      g.innerHTML = `<path d="M0 0 L-1.6 -2.6 A1.9 1.9 0 1 1 1.6 -2.6 Z" fill="${c.color}"/><text y="-3.25" text-anchor="middle">${c.emoji}</text><title>${s.name}</title>`;
      g.addEventListener('click', (e) => { e.stopPropagation(); ex.q = s.name; $('ex-q').value = s.name; drawExList(); window.dispatchEvent(new Event('sheet:open')); });
      svg.append(g);
    }
  },
  init3d({ THREE, scene, P }) {
    this.THREE = THREE; this.P = P;
    this.group = new THREE.Group();
    this.tex = {};
    scene.add(this.group);
  },
  update3d() {
    const { THREE, P, group } = this;
    if (!group || !ex.ready) return;
    group.clear();
    const shown = exActive() ? exVisible() : ex.stands;
    const big = exActive();
    for (const s of shown) {
      const c = ex.cats[s.category];
      if (!this.tex[s.category]) { const t = new THREE.CanvasTexture(pinCanvas(c)); t.colorSpace = THREE.SRGBColorSpace; this.tex[s.category] = t; }
      const spr = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.tex[s.category], depthTest: true, transparent: true }));
      const k = big ? 11 : 4.2;
      spr.scale.set(k, k * 1.3, 1);
      spr.center.set(0.5, 0);
      spr.position.copy(P(s)).setY(big ? 6 : 3);
      group.add(spr);
    }
  },
});
setInterval(() => exActive() && drawExList(), 5000); // coada se actualizează cu aglomerația live

// ---------- 🔊 VIBE RADAR ----------
let vibe = null, vibeUi = 0, vibeSend = 0;
function vibeMeter() {
  return vibe ?? { tap() {}, enableMic: async () => { throw new Error('off'); } };
}
async function openVibe() {
  // iPhone: permisiunea pentru senzor se cere SINCRON din tap, înainte de orice await
  vibe ??= createVibeMeter();
  const perm = vibe.requestPermission();
  setVibeSensor('…');
  vibe.start(await perm).then(setVibeSensor);
  document.body.classList.add('vibe-on');
  $('vibe').classList.remove('hidden');
  clearInterval(vibeUi);
  vibeUi = setInterval(() => {
    const e = vibe.value;
    $('vibe').style.setProperty('--e', e);
    $('vb-num').textContent = e;
    $('vb-call').textContent = e > 80 ? 'EXPLOZIE! 🔥🔥🔥' : e > 55 ? 'Așa da! Mai tare! 🙌' : e > 25 ? 'Se încălzește… 💃' : 'Dansează sau scutură telefonul! 💃';
    const z = state.live?.nodes.find((n) => n.id === me().nodeId);
    $('vb-zone').textContent = z?.energy ?? 0;
    $('vb-zone-lbl').textContent = `${node(me().nodeId)?.label.replace(' · Pink', '') ?? 'zona ta'}`;
    $('vb-fest').textContent = state.live?.vibe ?? 0;
  }, 120);
  // cât timp ecranul e deschis, trimitem energia mai des (anti-spam pe server: min. 3 s)
  clearInterval(vibeSend);
  vibeSend = setInterval(sendPresence, 3_500);
  sendPresence();
}
function setVibeSensor(st) {
  const el = $('vb-sensor');
  if (!el) return;
  const httpsUrl = `https://${location.hostname}:4443${location.pathname}${location.search}`;
  const msg = {
    '…': '📳 Pornesc senzorul de mișcare…',
    ok: '📳 Senzor activ: sari sau scutură telefonul!',
    denied: '📳 Telefonul n-a dat voie la senzorul de mișcare. Apasă butonul de mai jos și alege „Permite”. Pe iPhone, dacă nu apare fereastra: închide complet Safari (glisezi în sus) și deschide din nou linkul.',
    insecure: `📳 Telefonul blochează senzorul pe http. Deschide <a href="${httpsUrl}">${httpsUrl.replace(/\?.*$/, '')}</a> (Avansat → Continuă).`,
    unsupported: '📳 Browserul ăsta nu are senzor de mișcare. Folosește tap-uri în ritm.',
    silent: /Mobi|Android|iPhone/i.test(navigator.userAgent) ? '📳 Nu primesc date de la senzor. Scutură o dată telefonul sau verifică setările browserului (Mișcare și orientare).' : '💻 Pe laptop nu există senzor: dă click sau apasă SPAȚIU în ritm.',
  }[st];
  const needsTap = st !== 'ok' && st !== '…' && st !== 'insecure' && typeof DeviceMotionEvent !== 'undefined';
  const diag = `https: ${window.isSecureContext ? 'da' : 'NU'} · permisiune: ${vibe?.permission ?? '-'} · date senzor: ${vibe?.sensorEvents ?? 0}`;
  el.innerHTML = (msg ?? '') + (needsTap ? '<br><button class="btn vb-perm" id="vb-perm">📳 Pornește senzorul</button>' : '') + (st !== 'ok' ? `<small class="vb-diag">${diag}</small>` : '');
  el.className = 'vb-sensor ' + (st === 'ok' ? 'ok' : st === '…' ? '' : 'warn');
  // iPhone: un tap NOU direct pe buton e cel mai sigur mod de a primi fereastra „Permite mișcarea”
  $('vb-perm')?.addEventListener('click', (e) => {
    e.stopPropagation();
    const perm = vibe.requestPermission();
    setVibeSensor('…');
    perm.then((ok) => vibe.start(ok)).then(setVibeSensor);
  });
  // dacă senzorul pornește mai târziu (ex. după prima scuturare), actualizăm mesajul
  if (st !== "ok" && st !== "…") {
    const n0 = vibe.sensorEvents;
    const t = setInterval(() => { if (vibe.sensorEvents > n0) { clearInterval(t); setVibeSensor('ok'); } }, 500);
    setTimeout(() => clearInterval(t), 30_000);
  }
}
function closeVibe() {
  $('vibe').classList.add('hidden');
  clearInterval(vibeUi);
  clearInterval(vibeSend);
  // senzorul rămâne pornit: energia ta merge în continuare (anonim) cu ping-urile normale
}

let seenMoments = new Set();
function drawMoments() {
  const ms = state.live?.moments ?? [];
  const top = ms[0];
  state.topMoment = top ?? null;
  const chip = $('moment-chip');
  chip.classList.toggle('hidden', !top || state.mapMode === 'friends' || !!state.evac?.active);
  if (top) {
    const name = top.label.replace(' · Pink', '');
    const here = top.id === me().nodeId;
    const key = top.id + top.since;
    if (chip.dataset.key !== key) {
      // moment nou: mesajul complet câteva secunde, apoi devine o pastilă mică (să nu acopere harta)
      chip.dataset.key = key;
      chip.classList.remove('mini');
      clearTimeout(chip._t);
      chip._t = setTimeout(() => chip.classList.add('mini'), 5000);
    }
    chip.innerHTML = `<span class="mc-full">🔥 ${name} explodează acum · energie ${top.energy} · ${top.count} oameni ${here ? '· ești chiar acolo!' : '· atinge = Du-mă'}</span><span class="mc-mini">🔥 ${name} · ${top.energy}</span>`;
  }
  for (const m of ms) {
    if (!seenMoments.has(m.id + m.since)) {
      seenMoments.add(m.id + m.since);
      if (seenMoments.size > 1) { navigator.vibrate?.([60, 40, 60]); showBanner(`🔥 Moment acum la ${m.label}!`); }
    }
  }
}
function updateVibe2d() {
  const svg = $('map');
  svg.querySelector('.vibe-layer')?.remove();
  if (state.mapMode !== 'vibe' || !state.live) return;
  const g = el('g', { class: 'vibe-layer' });
  for (const c of state.live.nodes) {
    const n = node(c.id);
    if (!n || n.kind !== 'location' || c.energy < 30 || c.count < 5) continue;
    const e = c.energy / 100;
    const color = e > 0.75 ? '#ffd34d' : e > 0.5 ? '#ff4fa3' : '#7b5cff';
    for (let i = 0; i < 2; i++) g.append(el('circle', { cx: n.x, cy: n.y, r: 2 + e * 3, class: 'vibe2d', style: `stroke:${color};--d:${(1.8 - e).toFixed(2)}s;animation-delay:${i * 0.4}s` }));
  }
  svg.insertBefore(g, svg.querySelector('.bubble2d'));
}

let lastLevels = -1, lastRebuild = 0;
async function pollLive() {
  try {
    const h = await api.heat();
    state.live = h;
    map3d?.setLive(h, state.map, { dur: 3 });
    updateLive2d();
    updateVibe2d();
    drawLivePanel();
    drawMoments();
    // s-a schimbat culoarea unei zone -> harta + ruta mea se actualizează singure (max. o dată la 12 s)
    if (h.levelsVersion !== lastLevels && Date.now() - lastRebuild > 12_000) {
      lastLevels = h.levelsVersion;
      lastRebuild = Date.now();
      await reloadMap();
      if (state.mode === 'route') await computeRoute().catch(() => {});
      if (state.showCrowd || state.mode === 'route') drawMap();
    }
  } catch {
    /* serverul nu are încă /api/presence -> fără strat live */
  }
}

function drawLegend() {
  const seen = new Set();
  $('legend').replaceChildren(
    ...state.map.zones
      .filter((z) => !seen.has(z.type) && seen.add(z.type))
      .map((z) => {
        const li = document.createElement('li');
        li.innerHTML = `<i style="background:${ZONE_COLORS[z.type] ?? '#ccc'}"></i>${z.type === 'stage' ? 'Scene' : z.label}`;
        return li;
      }),
    Object.assign(document.createElement('li'), { innerHTML: '<i style="background:#ff3b3b"></i>Alee închisă' }),
  );
}

function drawCrew() {
  const ul = $('crew');
  const visible = state.members.filter((m) => m.status === 'sharing_on').length;
  $('crew-count').textContent = `${visible}/${state.members.length} pe hartă`;
  // „Eu” + selectatul mereu sus; restul la cerere
  const list = state.showAllCrew ? state.members : state.members.slice(0, 6);
  ul.replaceChildren(
    ...list.map((m) => {
      const li = document.createElement('li');
      li.className = state.selected === m.id ? 'selected' : '';
      const hidden = m.status === 'sharing_off' || m.status === 'offline';
      const where = hidden ? STATUS_LABEL[m.status] : node(m.nodeId)?.label + (m.status === 'stale' ? ' · veche' : '');
      li.innerHTML = `
        <span class="dot" style="background:${m.color}">${faceHtml(m.avatar, m.name[0])}</span>
        <span class="name">${m.name}<span class="where">${where}</span></span>`;
      li.addEventListener('click', () => {
        state.selected = state.selected === m.id ? null : m.id;
        drawCrew();
        drawMap();
      });
      if (m.id !== 'me') {
        // în demo putem simula stările prietenilor
        const btn = document.createElement('button');
        btn.className = 'status ' + m.status;
        btn.title = STATUS_LABEL[m.status];
        btn.setAttribute('aria-label', `${m.name}: ${STATUS_LABEL[m.status]}`);
        btn.addEventListener('click', (ev) => {
          ev.stopPropagation();
          m.status = STATUS_ORDER[(STATUS_ORDER.indexOf(m.status) + 1) % STATUS_ORDER.length];
          refresh();
        });
        li.append(btn);
      }
      return li;
    }),
  );
  drawSelectionBar();
  $('btn-all-crew').textContent = state.showAllCrew ? 'Arată mai puțini' : `Arată toți (${state.members.length})`;
  const mine = me();
  // 👻 mod fantomă (ca pe Snap Map): prietenii nu te mai văd
  const shown = mine.status === 'sharing_on';
  $('share-ico').textContent = shown ? '👻' : '👀';
  $('share-txt').textContent = shown ? 'Mod fantomă' : 'Arată-mă';
  $('btn-share').title = shown ? 'Ascunde-mă de prieteni' : 'Ești ascuns. Apasă ca prietenii să te vadă din nou';
  $('btn-share').setAttribute('aria-pressed', String(shown));
  const online = state.members.filter((m) => m.id !== 'me' && m.status === 'sharing_on').length;
  $('crew-online').textContent = `${online} pe hartă acum`;
}

// ---------- rândul de prieteni + cardul (stil Snap Map) ----------
const ago = (m) => (m.status === 'offline' ? 'offline' : m.status === 'sharing_off' ? 'ascuns' : m.seenMin === 0 ? 'acum' : `${m.seenMin} min`);
const STATUS_DOT = { sharing_on: '#3ddc97', stale: '#ffb547', offline: '#ff3b3b', sharing_off: '#8d86a8' };

function battTxt(m) {
  if (m.battery == null) return m.real || m.id === 'me' ? '🔋 ?' : '';
  return `${m.charging ? '⚡' : m.battery < 20 ? '🪫' : '🔋'} ${m.batteryManual ? '~' : ''}${m.battery}%`;
}
function battNote(m) {
  if (m.battery == null) return m.id === 'me' ? (batt.api ? '' : ' · spune-le tu 👇') : m.real ? ' (nu și-a spus bateria)' : '';
  return m.batteryManual && m.batteryAgeMin != null ? ` (spus ${m.batteryAgeMin < 1 ? 'acum' : 'acum ' + m.batteryAgeMin + ' min'})` : '';
}
function battPicker() {
  const wrap = document.createElement('div');
  wrap.className = 'batt-pick';
  wrap.append(Object.assign(document.createElement('small'), { className: 'fc-meta', textContent: '🔋 Cât baterie ai? ' }));
  for (const v of [10, 25, 50, 75, 100]) {
    const b = Object.assign(document.createElement('button'), { className: 'chip' + (me().battery === v && !me().charging ? ' on' : ''), textContent: v + '%' });
    b.addEventListener('click', () => setManualBatt(v));
    wrap.append(b);
  }
  const c = Object.assign(document.createElement('button'), { className: 'chip' + (me().charging ? ' on' : ''), textContent: '⚡ la încărcat' });
  c.addEventListener('click', () => setManualBatt(me().battery ?? 50, true));
  wrap.append(c);
  return wrap;
}
function drawFriendsRow() {
  const order = [...state.members].sort((a, b) => (a.id === 'me' ? -1 : b.id === 'me' ? 1 : (a.status === 'sharing_on' ? 0 : 1) - (b.status === 'sharing_on' ? 0 : 1)));
  $('friends-row').replaceChildren(
    ...order.map((m) => {
      const b = document.createElement('button');
      const hidden = m.status === 'sharing_off' || m.status === 'offline';
      b.className = 'fr' + (m.id === 'me' ? ' me' : '') + (hidden ? ' off' : '');
      b.innerHTML = `<span class="bub" style="background:${m.color}">${faceHtml(m.avatar)}<i style="background:${STATUS_DOT[m.status]}"></i></span>
        <span class="nm">${m.id === 'me' ? 'Eu' : m.name}</span><span class="ago">${ago(m)}</span>`;
      b.addEventListener('click', () => openFriend(m.id, hereWith(m)));
      return b;
    }),
    // fără prieteni (încă): bula „+” deschide gașca reală
    ...(state.members.length < 2 ? [Object.assign(document.createElement('button'), { className: 'fr add', innerHTML: '<span class="bub">➕</span><span class="nm">Adaugă</span><span class="ago">prieteni</span>', onclick: () => openCrewDlg() })] : []),
  );
  const mine = me();
  $('btn-profile').innerHTML = faceHtml(mine.avatar);
  $('btn-profile').style.background = mine.color;
}

let cardFor = null;
function openFriendSilently() {
  // după editare/refresh păstrăm cardul actualizat
  const id = cardFor;
  const m = state.members.find((x) => x.id === id);
  if (!m) return;
  $('fc-avatar').innerHTML = faceHtml(m.avatar);
  $('fc-avatar').style.background = m.color;
  $('fc-name').textContent = m.id === 'me' ? `${m.name} (tu)` : m.name;
}
function openFriend(id, here = null) {
  const m = state.members.find((x) => x.id === id);
  if (!m) return;
  cardFor = id;
  state.selected = id;
  const hidden = m.status === 'sharing_off' || m.status === 'offline';
  $('fc-avatar').innerHTML = faceHtml(m.avatar);
  $('fc-avatar').style.background = m.color;
  $('fc-name').textContent = m.id === 'me' ? `${m.name} (tu)` : m.name;
  $('fc-meta').textContent = hidden
    ? (m.status === 'offline' ? 'Offline · nicio actualizare nouă' : 'Locație ascunsă · a oprit partajarea')
    : `📍 ${node(m.nodeId).label} · ${ago(m)}${m.status === 'stale' ? ' (fără semnal, ultima poziție)' : ''}${battTxt(m) ? ' · ' + battTxt(m) : ''}${battNote(m)}`;
  const others = (here ?? []).filter((x) => x !== id).map((x) => state.members.find((y) => y.id === x));
  $('fc-here').replaceChildren(
    ...(others.length ? [Object.assign(document.createElement('small'), { textContent: 'Tot aici: ', className: 'fc-meta' })] : []),
    ...others.map((o) => {
      const b = document.createElement('button');
      b.className = 'chip';
      b.innerHTML = `<span style="background:${o.color}">${faceHtml(o.avatar)}</span>${o.id === 'me' ? 'Tu' : o.name}`;
      b.title = `Vezi ${o.name}`;
      b.addEventListener('click', () => openFriend(o.id, here));
      return b;
    }),
    ...(m.id === 'me' && !batt.api ? [battPicker()] : []),
  );
  // înapoi la lista grupului (dacă am venit dintr-un pin „+N”)
  const back = document.createElement('button');
  back.className = 'fc-back';
  back.textContent = `‹ Toți (${(here ?? []).length})`;
  back.addEventListener('click', () => openPlace(here));
  if ((here ?? []).length > 1) $('fc-name').prepend(back);
  $('fc-go').classList.toggle('hidden', hidden || m.id === 'me');
  $('fc-find').classList.toggle('hidden', hidden || m.id === 'me');
  $('group-card').classList.add('hidden');
  $('friend-card').classList.remove('hidden');
  document.body.classList.add('card-open');
  if (!hidden) map3d?.focusNode(m.nodeId);
  drawCrew();
  drawMap();
}
// cine mai e în același loc cu m (doar cei vizibili pe hartă)
const visibleOnMap = (x) => x.status !== 'sharing_off' && x.status !== 'offline';
function hereWith(m) {
  if (!visibleOnMap(m)) return null;
  const ids = state.members.filter((x) => visibleOnMap(x) && x.nodeId === m.nodeId).map((x) => x.id);
  return ids.length > 1 ? ids : null;
}

// pin „Mara +2” -> lista cu toți cei de acolo; un singur om -> direct cardul lui
let placeIds = null;
function openPlace(ids) {
  if (!ids?.length) return;
  if (ids.length === 1) return openFriend(ids[0]);
  const ms = ids.map((id) => state.members.find((x) => x.id === id)).filter(Boolean)
    .sort((a, b) => (a.id === 'me' ? -1 : b.id === 'me' ? 1 : a.seenMin - b.seenMin));
  const at = node(ms[0].nodeId);
  placeIds = ids;
  cardFor = null;
  state.selected = null;
  $('gc-title').textContent = `📍 ${at.label}`;
  $('gc-meta').textContent = `${ms.length} din gașcă sunt aici · atinge un nume`;
  $('gc-go').classList.toggle('hidden', ms[0].nodeId === me().nodeId);
  $('gc-go').onclick = () => { closeFriend(); routeToNode(at.id); };
  $('gc-list').replaceChildren(
    ...ms.map((m) => {
      const b = document.createElement('button');
      b.className = 'gc-row';
      b.innerHTML = `<span class="bub" style="background:${m.color}">${faceHtml(m.avatar)}<i style="background:${STATUS_DOT[m.status]}"></i></span>
        <b>${m.id === 'me' ? `${m.name} (tu)` : m.name}</b><small>${ago(m)}${battTxt(m) ? ' · ' + battTxt(m) : ''}</small><span class="chev">›</span>`;
      b.addEventListener('click', () => openFriend(m.id, ids));
      return b;
    }),
  );
  $('friend-card').classList.add('hidden');
  $('group-card').classList.remove('hidden');
  document.body.classList.add('card-open');
  map3d?.focusNode(at.id);
  drawCrew();
  drawMap();
}

// selectează destinația și pornește „Du-mă acolo”
function routeToNode(id, note = null) {
  state.routeNote = note ? { dest: id, text: note } : null;
  if (![...$('dest').options].some((o) => o.value === id)) {
    $('dest').append(Object.assign(document.createElement('option'), { value: id, textContent: node(id).label }));
  }
  $('dest').value = id;
  state.mode = 'route';
  return refresh();
}

function closeFriend() {
  cardFor = null;
  state.selected = null;
  $('friend-card').classList.add('hidden');
  $('group-card').classList.add('hidden');
  document.body.classList.remove('card-open');
  drawCrew();
  drawMap();
}

// panoul de jos: atingi mânerul = extinde/strânge; tragi = înălțime liberă
function setupSheet() {
  const sheet = $('sheet'), root = document.body;
  const LOW = window.innerWidth <= 600 ? 190 : 236, HIGH = () => Math.round(window.innerHeight * 0.78);
  const set = (h) => {
    root.style.setProperty('--sheet-h', h + 'px');
    sheet.classList.toggle('open', h > LOW); // scroll doar când panoul e ridicat (altfel unele browsere desenau o bandă neagră peste hartă)
  };
  let h = LOW, startY = 0, startH = 0, moved = false;
  const handle = $('sheet-handle');
  handle.addEventListener('pointerdown', (e) => {
    startY = e.clientY; startH = h; moved = false;
    sheet.classList.add('dragging');
    handle.setPointerCapture(e.pointerId);
  });
  handle.addEventListener('pointermove', (e) => {
    if (!handle.hasPointerCapture(e.pointerId)) return;
    const dy = startY - e.clientY;
    if (Math.abs(dy) > 4) moved = true;
    h = Math.max(LOW, Math.min(HIGH(), startH + dy));
    set(h);
  });
  window.addEventListener('sheet:open', () => { if (window.innerWidth < 900 && h <= LOW) { h = HIGH(); set(h); } });
  handle.addEventListener('pointerup', () => {
    sheet.classList.remove('dragging');
    h = moved ? (h > (LOW + HIGH()) / 2 ? HIGH() : LOW) : h > LOW ? LOW : HIGH();
    set(h);
  });
}

// ---------- profil / avatar ----------
function drawSelectionBar() {
  const bar = $('sel-bar');
  const m = state.members.find((x) => x.id === state.selected);
  bar.classList.toggle('hidden', !m);
  if (!m) return;
  $('sel-name').textContent = `${m.avatar.emoji} ${m.name}`;
}

function swatches(container, colors, current, onPick) {
  container.replaceChildren(
    ...colors.map((c) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'swatch' + (c === current ? ' on' : '');
      b.style.background = c;
      b.setAttribute('aria-label', c);
      b.addEventListener('click', () => onPick(c));
      return b;
    }),
  );
}

function choices(container, items, current, onPick) {
  container.replaceChildren(
    ...items.map((it) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'choice' + (it.id === current ? ' on' : '');
      b.textContent = it.label;
      b.addEventListener('click', () => onPick(it.id));
      return b;
    }),
  );
}

function openProfile(memberId) {
  const m = state.members.find((x) => x.id === memberId);
  const draft = { ...m.avatar };
  const dlg = $('profile');
  const render = () => {
    $('pf-title').textContent = m.id === 'me' ? 'Profilul meu' : `Profil: ${m.name}`;
    $('pf-preview').innerHTML = faceHtml(draft);
    $('pf-preview').style.background = draft.accentColor;
    $('pf-name').value = draft.nickname;
    // 🔋 iPhone: bateria se spune de aici (Safari nu o dă paginilor web)
    $('pf-batt').classList.toggle('hidden', m.id !== 'me' || batt.api);
    if (m.id === 'me' && !batt.api) $('pf-batt').replaceChildren(battPicker());
    $('pf-emoji').replaceChildren(
      ...EMOJIS.map((e) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'emoji' + (e === draft.emoji ? ' on' : '');
        b.textContent = e;
        b.addEventListener('click', () => { draft.emoji = e; render(); });
        return b;
      }),
    );
    swatches($('pf-color'), ACCENTS, draft.accentColor, (c) => { draft.accentColor = c; render(); });
    // cu avatar din Avatar Mode nu mai avem nevoie de emoji / păr / ținută
    const hasAv = !!draft.portraitUrl && !draft.autoAv;
    $('pf-emoji-box').classList.toggle('hidden', hasAv);
    $('pf-avatar').classList.toggle('hidden', m.id !== 'me');
    $('pf-avatar-hint').classList.toggle('hidden', m.id !== 'me' || hasAv);
    $('pf-avatar').textContent = hasAv ? '✏️ Editează avatarul' : '🧑‍🎤 Creează-ți avatarul';
  };
  $('pf-name').oninput = (e) => { draft.nickname = e.target.value.slice(0, 16); };
  $('pf-save').onclick = () => {
    draft.nickname = draft.nickname.trim() || m.avatar.nickname;
    m.avatar = draft;
    saveAvatars(state.members);
    dlg.close();
    refresh();
    if (m.id === 'me') syncAccount({ profile: { name: m.avatar.nickname, emoji: m.avatar.emoji, color: m.avatar.accentColor, ...(m.avatar.mspec && !m.avatar.autoAv ? { avatarSpec: m.avatar.mspec } : {}) } });
  };
  $('pf-cancel').onclick = () => dlg.close();
  render();
  dlg.showModal();
}

const avatarStudioDialog = $('avatar-studio-dialog');
$('pf-avatar').addEventListener('click', (event) => {
  event.preventDefault();
  $('profile').close();
  avatarStudioDialog.showModal();
});
$('avatar-studio-close').addEventListener('click', () => avatarStudioDialog.close());
const stageFinish = $('avatar-stage-finish');
const stageConsent = $('avatar-stage-consent');
const stageConsentStatus = $('avatar-stage-consent-status');
const stageFrame = $('avatar-stage-frame');
const stagePlaceholder = $('avatar-stage-placeholder');
const stageFallbackImage = $('avatar-stage-fallback-image');
const stageSilhouette = stagePlaceholder.querySelector('.avatar-stage-silhouette');
const stageNote = $('avatar-stage-note');
const stageBadge = $('avatar-stage-live');
const stageMicButton = $('avatar-stage-mic');
const stageAudioStatus = $('avatar-stage-audio-status');
const stageProgressBar = $('avatar-stage-progress-bar');
const avatarEditorFrame = $('avatar-studio-frame');
let stageLoadStarted = false;
let stageReady = false;
let stageAvatarShown = false;
let stageMicRunning = false;
let stageMicPending = false;
let previewAvatarSpec = null;
let stageFallbackRequest = 0;
async function showStageFallback(spec) {
  const request = ++stageFallbackRequest;
  if (!spec) {
    stageFallbackImage.hidden = true;
    stageSilhouette.hidden = false;
    stagePlaceholder.classList.remove('has-avatar');
    return null;
  }
  const rendered = await renderMaria(spec);
  if (request !== stageFallbackRequest) return null;
  if (rendered?.figure) {
    stageFallbackImage.src = rendered.figure;
    stageFallbackImage.hidden = false;
    stageSilhouette.hidden = true;
    stagePlaceholder.classList.add('has-avatar');
  } else {
    stageFallbackImage.hidden = true;
    stageSilhouette.hidden = false;
    stagePlaceholder.classList.remove('has-avatar');
  }
  return rendered;
}
async function showPreviewAvatar(spec = previewAvatarSpec || mySpec()) {
  if (spec) previewAvatarSpec = spec;
  if (!stageReady) return;
  if (!spec) {
    stageBadge.textContent = 'FĂRĂ AVATAR';
    stageNote.textContent = 'Nu am găsit un avatar salvat în acest browser. Salvează avatarul în prima pagină, apoi revino aici.';
    return;
  }
  const rendered = await showStageFallback(spec);
  if (!stageReady || previewAvatarSpec !== spec) return;
  stageAvatarShown = false;
  stagePlaceholder.hidden = false;
  const avatarForUnity = rendered?.figure
    ? { ...(rendered.spec || spec), portraitUrl: rendered.figure }
    : spec;
  stageNote.textContent = rendered?.figure
    ? 'Se trimit către Unity avatarul JSON și portretul PNG…'
    : 'Se aplică avatarul salvat în preview…';
  stageFrame.contentWindow.postMessage({ target: 'raveavatar', cmd: 'showAvatar', data: avatarForUnity }, '*');
  setTimeout(() => {
    if (stageReady && !stageAvatarShown) stageNote.textContent = 'Unity nu a confirmat afișarea avatarului. Verifică dacă avatarul este salvat în prima pagină.';
  }, 8000);
}
function stopPreviewMic() {
  if (!stageReady) return;
  stageFrame.contentWindow.postMessage({ target: 'raveavatar', cmd: 'stopMic' }, '*');
  stageMicRunning = false;
  stageMicPending = false;
  stageMicButton.disabled = false;
  stageMicButton.textContent = '🎙️ Ascultă muzica live';
  stageAudioStatus.textContent = 'Microfonul este oprit.';
}
avatarStudioDialog.addEventListener('close', stopPreviewMic);
stageFrame.addEventListener('load', () => {
  if (!stageLoadStarted) return;
  try {
    const unityDocument = stageFrame.contentDocument;
    if (unityDocument && !unityDocument.querySelector('#unity-canvas')) {
      stageBadge.textContent = 'BUILD LIPSEȘTE';
      stageNote.textContent = `Adresa Unity a răspuns fără pagina WebGL: ${new URL(stageFrame.src).pathname}`;
      return;
    }
  } catch {
    stageBadge.textContent = 'UNITY INACCESIBIL';
    stageNote.textContent = 'Pagina Unity nu poate fi citită de aplicație. Verifică să fie servită de același server și domeniu.';
    return;
  }
  const progressTimer = setInterval(() => {
    if (stageReady) { clearInterval(progressTimer); return; }
    try {
      const progress = stageFrame.contentDocument.querySelector('#rave-loading > div');
      const percent = Number.parseFloat(progress?.style.width || '0');
      if (Number.isFinite(percent) && percent > 0) {
        const rounded = Math.min(100, Math.round(percent));
        stageProgressBar.style.width = `${rounded}%`;
        stageBadge.textContent = `UNITY ${rounded}%`;
        stageNote.textContent = `Se încarcă preview-ul Unity · ${rounded}%`;
      }
    } catch { /* iframe-ul trebuie să rămână pe același origin */ }
  }, 400);
  stageFrame.contentWindow.addEventListener('raveavatar:mic', (event) => {
    const detail = event.detail || {};
    stageMicRunning = !!detail.running;
    stageMicPending = false;
    stageMicButton.disabled = false;
    stageMicButton.textContent = stageMicRunning ? 'Oprește microfonul' : '🎙️ Ascultă muzica live';
    stageAudioStatus.textContent = detail.error
      ? 'Microfonul nu a pornit. Preview-ul continuă cu ritmul demo; verifică permisiunea și HTTPS/localhost.'
      : stageMicRunning
        ? 'Microfon activ. Sunetul este analizat local în browser și nu este trimis la server.'
        : 'Preview-ul dansează pe tempo de test până activezi microfonul.';
  });
});
stageMicButton.addEventListener('click', () => {
  if (!stageReady || stageMicPending) return;
  if (stageMicRunning) {
    stopPreviewMic();
    return;
  }
  stageMicPending = true;
  stageMicButton.disabled = true;
  stageMicButton.textContent = 'Se cere accesul la microfon…';
  stageAudioStatus.textContent = 'Alege Permite în mesajul browserului.';
  stageFrame.contentWindow.postMessage({ target: 'raveavatar', cmd: 'startMic' }, '*');
  setTimeout(() => {
    if (!stageMicPending) return;
    stageMicPending = false;
    stageMicButton.disabled = false;
    stageMicButton.textContent = '🎙️ Încearcă din nou';
    stageAudioStatus.textContent = 'Microfonul nu a răspuns. Verifică permisiunea browserului și HTTPS/localhost.';
  }, 12000);
});
document.querySelectorAll('[data-avatar-page]').forEach((button) => button.addEventListener('click', () => {
  const page = button.dataset.avatarPage;
  document.querySelectorAll('[data-avatar-page]').forEach((tab) => tab.classList.toggle('active', tab === button));
  document.querySelectorAll('.avatar-studio-page').forEach((section) => section.classList.toggle('active', section.id === `avatar-page-${page}`));
  if (page !== 'stage') stopPreviewMic();
  if (page === 'stage') {
    previewAvatarSpec = previewAvatarSpec || mySpec();
    void showStageFallback(previewAvatarSpec);
  }
  if (page === 'stage' && !stageLoadStarted) {
    stageLoadStarted = true;
    if (location.protocol === 'file:') {
      stageBadge.textContent = 'PORNEȘTE SERVERUL';
      stageNote.textContent = 'Unity WebGL nu pornește dintr-un fișier deschis direct. Rulează npm run dev:full și deschide http://localhost:4000/.';
      return;
    }
    stageBadge.textContent = 'UNITY SE ÎNCARCĂ';
    stageNote.textContent = 'Se încarcă preview-ul Unity…';
    stageFrame.src = new URL('raveavatar/index.html?style=neon&bg=%230c0815&v=20261212', new URL('.', location.href)).href;
    stageFrame.hidden = false;
    setTimeout(() => {
      if (!stageReady) stageNote.textContent = 'Preview-ul Unity nu s-a încărcat. Verifică suportul WebGL și reîncarcă pagina.';
      if (!stageReady) stageBadge.textContent = 'UNITY OFFLINE';
    }, 120000);
  }
}));
const switchAvatarPage = (page) => document.querySelector(`[data-avatar-page="${page}"]`)?.click();
$('avatar-page-back').addEventListener('click', () => switchAvatarPage('editor'));
$('avatar-page-next').addEventListener('click', () => switchAvatarPage('stage'));
document.querySelectorAll('[data-avatar-page]').forEach((button) => button.addEventListener('click', () => {
  $('avatar-page-back').disabled = button.dataset.avatarPage === 'editor';
  $('avatar-page-next').disabled = button.dataset.avatarPage === 'stage';
}));
$('avatar-page-back').disabled = true;
stageConsent.addEventListener('change', () => {
  stageFinish.disabled = !stageConsent.checked;
  stageConsentStatus.textContent = '';
});
stageFinish.addEventListener('click', () => {
  if (!stageConsent.checked) return;
  stageConsentStatus.textContent = 'Acord înregistrat pentru această sesiune. Avatarul nu a fost trimis nicăieri.';
});
window.addEventListener('message', (event) => {
  if (event.source === stageFrame.contentWindow && event.data?.source === 'raveavatar') {
    if (event.data.type === 'ready') {
      stageReady = true;
      stageBadge.textContent = 'UNITY CONECTAT';
      stageMicButton.disabled = false;
      stageFrame.contentWindow.postMessage({ target: 'raveavatar', cmd: 'setQueueEnabled', data: false }, '*');
      showPreviewAvatar();
    } else if (event.data.type === 'avatarShown') {
      stageAvatarShown = true;
      stageBadge.textContent = 'AVATAR PRIMIT';
      stagePlaceholder.hidden = true;
    } else if (event.data.type === 'avatarRejected') {
      stagePlaceholder.hidden = false;
      stageBadge.textContent = 'JSON RESPINS';
      stageNote.textContent = 'Unity nu a recunoscut avatarul. Deschide prima pagină și salvează-l din nou.';
    } else if (event.data.type === 'imageFailed') {
      stageBadge.textContent = 'PNG RESPINS';
      stageNote.textContent = 'Avatarul JSON a ajuns la Unity, dar portretul PNG nu a putut fi proiectat pe schelet.';
    } else if (event.data.type === 'loadError') {
      stagePlaceholder.hidden = false;
      stageBadge.textContent = 'UNITY EROARE';
      stageMicButton.disabled = true;
      const details = typeof event.data.message === 'string' ? event.data.message.slice(0, 180) : '';
      stageNote.textContent = details ? `Unity nu a pornit: ${details}` : 'Unity nu a pornit. Preview-ul avatarului tău rămâne afișat aici.';
    } else if (event.data.type === 'needsMicrophone') {
      if (stageReady) stageMicButton.disabled = false;
      stageAudioStatus.textContent = 'Apasă „Ascultă muzica live” și permite microfonul ca avatarul să danseze pe muzica din jur.';
    }
    return;
  }
  if (event.source !== avatarEditorFrame.contentWindow || event.data?.type !== 'pinkpanic-avatar-saved') return;
  if (event.data.avatar && typeof event.data.avatar === 'object') previewAvatarSpec = event.data.avatar;
  loadMyAvatar();
  refresh();
  showPreviewAvatar(previewAvatarSpec || mySpec());
});

function fillDestinations() {
  const sel = $('dest');
  sel.replaceChildren(
    ...state.map.nodes
      .filter((n) => n.kind === 'location')
      .map((n) => Object.assign(document.createElement('option'), { value: n.id, textContent: n.label })),
  );
  sel.value = 'stage-main';
}

// ---------- acțiuni ----------
function onNodeTap(nodeId) {
  if (pinMode) return savePin(pinMode, nodeId);
  if (gps.calibrating) {
    // locul atins = unde sunt ACUM -> de aici încolo pașii reali mișcă punctul pe hartă
    const n = node(nodeId);
    gps.calibrating = false;
    // 📏 al doilea punct (după ce ai mers): scara și rotația se calculează singure
    const A = gps.calA && Date.now() - gps.calA.at < 30 * 60_000 && gps.calA.nodeId !== nodeId ? gps.calA : null;
    const fit = A && gps.raw ? fitTwoPoints(A, { ...gps.raw, x: n.x, y: n.y }) : null;
    if (fit) { gps.scale = +fit.scale.toFixed(2); gps.custom = true; }
    if (gps.raw) {
      gps.anchor = { lat: gps.raw.lat, lon: gps.raw.lon, x: n.x, y: n.y, rot: fit ? fit.rot : gps.anchor?.rot ?? 0 };
      gps.calA = { lat: gps.raw.lat, lon: gps.raw.lon, x: n.x, y: n.y, nodeId, at: Date.now() };
    }
    gps.pos = { x: n.x, y: n.y, at: Date.now() };
    saveGps();
    drawGps2d();
    me().nodeId = nodeId;
    setMsg(fit
      ? `📏 Scara s-a potrivit singură: ai mers ~${fit.meters} m, deci 1 m mers = ${gps.scale.toFixed(1)} m pe hartă. Ești la ${n.label}.`
      : !gps.raw
        ? `📍 Ești la ${n.label}. Încă nu am semnal GPS: punctul se mișcă după pași.`
        : A
          ? `📍 Ești la ${n.label}. Ai mers prea puțin pentru scară (minim ~12 m): mai mergi și calibrează din nou.`
          : `📍 Calibrat la ${n.label}. Ca scara să se potrivească singură: mergi ~20 m până la alt loc, apasă iar 🎯 și atinge-l.`);
    updateGpsChip();
    refresh();
    return;
  }
  if (!state.selected) {
    // tap pe un loc = cardul locului (câtă lume e, cine din gașcă e acolo, Du-mă)
    if (node(nodeId)?.kind === 'location' && state.live) openZone(nodeId);
    else setMsg(node(nodeId).label);
    return;
  }
  const m = state.members.find((x) => x.id === state.selected);
  m.nodeId = nodeId;
  if (m.status === 'stale') m.status = 'sharing_on';
  state.selected = null;
  refresh();
}

function drawOptions() {
  const box = $('options');
  const opts = state.mode === 'meet' && state.result?.options;
  if (!opts || opts.length < 2) return box.classList.add('hidden');
  box.classList.remove('hidden');
  const best = opts[0];
  $('options-list').replaceChildren(
    ...opts.map((o, i) => {
      const b = document.createElement('button');
      b.className = 'opt' + (o.nodeId === state.result.meetingPoint.nodeId ? ' active' : '');
      const extra = i === 0 ? 'recomandat' : `+${Math.round(o.totalMeters - best.totalMeters)} m în total`;
      b.innerHTML = `${o.label} <small>${extra} · <span class="lvl-${o.crowdLevel}">${CROWD_LABEL[o.crowdLevel]}</span></small>`;
      b.addEventListener('click', () => { state.meetAt = i === 0 ? null : o.nodeId; refresh(); });
      return b;
    }),
  );
}

async function computeMeet() {
  if (state.members.length < 2) {
    state.result = null;
    setMsg('👥 Încă n-ai prieteni pe hartă. Apasă „👥 Gașcă reală” și trimite-le codul.', 'warn');
    return;
  }
  const members = state.members.map(({ id, name, status, nodeId }) => ({ id, name, status, nodeId }));
  let res = await api.meetpoint(members, state.meetAt ?? undefined);
  if (res.status === 'no_route' && state.meetAt) {
    // varianta aleasă nu mai e accesibilă (ex. blocaj) -> revenim la recomandare
    state.meetAt = null;
    res = await api.meetpoint(members);
  }
  if (res.status === 'ok') {
    state.result = res;
    const hidden = res.hidden.length ? ` · ${res.hidden.length} ascuns(i)` : '';
    const lvl = CROWD_LABEL[res.meetingPoint.crowdLevel];
    setMsg(`Ne vedem la ${res.meetingPoint.label} ★ (${res.routes.length} rute, ${lvl})${hidden}${res.offline ? ' · 📴 calculat pe telefon, fără net' : ''}`, 'ok');
  } else {
    state.result = null;
    setMsg(res.message, 'error'); // ex. „Nu există rută disponibilă” – fără linie falsă
  }
}

async function computeRoute() {
  const dest = $('dest').value;
  const from = me().nodeId;
  const res = await api.plan(from, dest);
  if (res.status === 'ok') {
    state.result = { routes: [{ memberId: 'me', ...res }], meetingPoint: null };
    // „Aproape de mine” / „Locurile mele” își păstrează mesajul și după recalculări live
    const note = state.routeNote?.dest === dest ? state.routeNote.text : null;
    setMsg((note ?? `Spre ${node(dest).label}: ~${Math.round(res.meters)} m (schematic)`) + (res.offline ? ' · 📴 fără net' : ''), 'ok');
  } else {
    state.result = null;
    setMsg(`${res.message}. Încearcă altă destinație sau Info Point.`, 'error');
  }
}

// ✕ anulează traseul / punctul de întâlnire (apăsat din greșeală sau vrei doar să vezi unde ești)
function drawRouteChip() {
  const chip = $('route-chip');
  if (!chip) return;
  const on = (state.mode === 'route' || state.mode === 'meet') && !!state.result;
  chip.classList.toggle('hidden', !on);
  if (!on) return;
  const dest = state.mode === 'meet' ? node(state.result.meetingPoint?.nodeId) : node($('dest').value);
  $('route-chip-txt').textContent = `${state.mode === 'meet' ? '✨ Întâlnire' : '🧭 Spre'} ${dest?.label.replace(' · Pink', '') ?? ''}`;
}
function clearRoute() {
  state.mode = null;
  state.result = null;
  state.routeNote = null;
  state.meetAt = null;
  setMsg('Traseu anulat. Ești aici 📍');
  drawRouteChip();
  drawOptions();
  drawMap();
  map3d?.focusNode(me().nodeId);
}

async function recompute() {
  try {
    if (state.mode === 'meet') await computeMeet();
    else if (state.mode === 'route') await computeRoute();
  } catch (err) {
    setMsg(err.message, 'error');
  }
}

// butonul SOS (din thread-ul SOS) precompletează locația mea
function updateSosLink() {
  const fab = document.querySelector('.sos-fab');
  if (fab) fab.href = `./sos.html?node=${encodeURIComponent(me().nodeId)}`;
  // lineup (thread-ul lineup): timpii de mers pornesc de la mine
  const lu = document.querySelector('.lu-fab');
  if (lu) lu.href = `./lineup.html?from=${encodeURIComponent(me().nodeId)}`;
}

// ---------- 🎁 Festival Wrapped ----------
// traseul meu din noaptea asta, salvat DOAR pe telefon (nu pe server)
const NIGHT_KEY = 'festivalos.night.v1';
function logNight() {
  const m = me();
  if (!m || (m.status !== 'sharing_on' && m.status !== 'stale')) return;
  const now = Date.now();
  const log = JSON.parse(localStorage.getItem(NIGHT_KEY) ?? '[]').filter((s) => now - s.to < 18 * 3_600_000);
  const last = log.at(-1);
  if (last && last.nodeId === m.nodeId) last.to = now;
  else log.push({ nodeId: m.nodeId, from: now, to: now });
  localStorage.setItem(NIGHT_KEY, JSON.stringify(log.slice(-300)));
}
setInterval(logNight, 60_000);

async function startWrapped() {
  const [{ openWrapped }, core, lineup] = await Promise.all([
    import('./wrapped.js'),
    import('./wrapped-core.js'),
    fetch('/api/lineup').then((r) => (r.ok ? r.json() : null)).catch(() => null),
  ]);
  const graph = state.map;
  const real = JSON.parse(localStorage.getItem(NIGHT_KEY) ?? '[]');
  const enough = real.length >= 4 && real.at(-1).to - real[0].from >= 2 * 3_600_000;
  const seed = [...deviceId()].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
  const stays = enough ? real : core.demoNight(graph, lineup, seed);
  const friends = state.members
    .filter((m) => m.id !== 'me' && m.status !== 'offline')
    .map((m, i) => ({ id: m.id, name: m.name, emoji: m.avatar.emoji, color: m.color, stays: core.friendNight(graph, stays, Math.max(0.08, 0.85 - i * 0.06), seed + i + 1) }));
  openWrapped({ graph, stays, friends, lineup, crowd: state.live, demo: !enough, meName: me().name });
}

async function refresh() {
  logNight();
  if (realCrew) pushMe();
  updateSosLink();
  drawFriendsRow();
  if (cardFor) openFriendSilently();
  drawCrew();
  await recompute();
  drawMap();
  drawOptions();
  drawRouteChip();
}

async function reloadMap() {
  state.map = await api.map();
  $('version').textContent = 'v' + state.map.routeVersion;
}

// ---------- 🧑‍🎤 avatarul din Avatar Mode = poza ta de profil + figurina ta pe hartă ----------
var avTimer = null;
function avatarsChanged() {
  clearTimeout(avTimer);
  avTimer = setTimeout(() => refresh(), 60);
}
var lastSpecKey = null;
async function loadMyAvatar() {
  const spec = mySpec();
  const key = spec ? JSON.stringify(spec) : '';
  if (key === lastSpecKey) return;
  lastSpecKey = key;
  const r = spec ? await renderMaria(spec) : null;
  const m = me();
  if (!m) return;
  if (r) { m.avatar.autoAv = false; applyMaria(m.avatar, r.spec); }
  else withAuto(m.avatar, crewId());
  if (r && m.avatar.nickname === 'Eu' && r.spec.nickname && r.spec.nickname !== 'NOVA') m.avatar.nickname = r.spec.nickname.slice(0, 16);
  avatarsChanged();
  if (r && account) syncAccount({ profile: { avatarSpec: r.spec } });
}
// fără avatar făcut: unul generat din id (același pe toate telefoanele), ca să nu fie cuburi pe hartă
const autoCache = new Map();
function withAuto(avatar, seed) {
  const key = seed + '|' + avatar.accentColor;
  avatar.autoAv = true;
  const spec = autoCache.get(key);
  if (spec) return applyMaria(avatar, spec, avatarsChanged);
  autoSpec(seed, avatar.accentColor).then((sp) => {
    autoCache.set(key, sp);
    if (avatar.autoAv) applyMaria(avatar, sp, avatarsChanged);
  }).catch(() => {});
  return avatar;
}
// când te întorci din Avatar Mode (alt tab sau „înapoi”), poza se actualizează singură
window.addEventListener('pageshow', () => loadMyAvatar());
document.addEventListener('visibilitychange', () => { if (!document.hidden) loadMyAvatar(); });
window.addEventListener('storage', (e) => { if (e.key?.startsWith('pinkpanic.')) loadMyAvatar(); });

// ---------- pornire ----------
async function main() {
  // serverul nu răspunde (oprit / alt IP / alt Wi-Fi) și nu avem hartă salvată: mesaj clar pe hartă + reîncercăm singuri
  for (let tries = 0; ; tries++) {
    try { await reloadMap(); break; } catch {
      let box = $('no-server');
      if (!box) {
        box = Object.assign(document.createElement('div'), { id: 'no-server', className: 'no-server' });
        $('stage').append(box);
      }
      box.innerHTML = `<b>📡 Nu ajung la server</b><span>Adresa: ${location.host}</span>
        <small>Pe laptop trebuie să ruleze <code>npm run dev:full</code>, iar telefonul să fie pe același Wi-Fi. Reîncerc singur… (${tries + 1})</small>`;
      await new Promise((r) => setTimeout(r, 3000));
    }
  }
  $('no-server')?.remove();
  drawLegend();
  updateSosLink();
  fillDestinations();
  loadMyAvatar();
  for (const m of state.members) if (m.id !== 'me' && !m.avatar.mspec) withAuto(m.avatar, m.id);
  drawCrew();
  drawMap();

  $('btn-profile').addEventListener('click', () => openProfile('me'));
  $('fc-close').addEventListener('click', closeFriend);
  $('fc-edit').addEventListener('click', () => cardFor && openProfile(cardFor));
  $('fc-go').addEventListener('click', () => {
    const m = state.members.find((x) => x.id === cardFor);
    if (!m) return;
    closeFriend();
    routeToNode(m.nodeId);
  });
  $('gc-close').addEventListener('click', closeFriend);
  $('btn-recenter').addEventListener('click', () => map3d?.recenter());
  $('fab-gps').addEventListener('click', toggleGps);
  // GPS-ul pornit rămâne pornit după refresh / după ce revii în aplicație (fără să mai cauți butonul)
  if (gps.wasOn) setTimeout(() => { if (!gps.on) toggleGps(); }, 800);
  $('pact-card').addEventListener('click', openPact);
  // 🧭 Explorează
  $('ex-q').addEventListener('input', () => { ex.q = $('ex-q').value.trim(); drawExList(); drawMap(); });
  $('ex-q').addEventListener('focus', () => window.dispatchEvent(new Event('sheet:open')));
  $('ex-clear').addEventListener('click', () => { ex.q = ''; $('ex-q').value = ''; drawExList(); drawMap(); });
  $('ex-reset').addEventListener('click', () => { ex.q = ''; $('ex-q').value = ''; ex.filter.clear(); drawExCats(); drawExList(); drawMap(); });
  $('fab-locate').addEventListener('click', () => { map3d?.focusNode(me().nodeId); setMsg(`📍 Ești lângă ${node(me().nodeId).label}`); });
  loadStands();
  $('crew-real-btn').addEventListener('click', openCrewDlg);
  $('crew-create').addEventListener('click', () => crewDlgAction(() => createCrew($('crew-name').value)));
  $('crew-join').addEventListener('click', () => crewDlgAction(() => joinCrew($('crew-codein').value)));
  $('crew-leave').addEventListener('click', () => crewDlgAction(leaveCrew));
  $('acct-login').addEventListener('click', loginAccount);
  $('acct-pin').addEventListener('keydown', (e) => { if (e.key === 'Enter') loginAccount(); });
  $('acct-logout').addEventListener('click', logoutAccount);
  $('acct-confirm').addEventListener('click', confirmAccount);
  $('acct-forgot').addEventListener('click', forgotPin);
  $('acct-resend').addEventListener('click', async () => {
    const email = pendingVerify, password = $('acct-pin').value.trim();
    if (!email) return;
    if (!password) { acctErr('Scrie din nou parola sus, apoi „Retrimite”.'); return; }
    try { const r = await acctReq('POST', '/api/crew/account/login', { email, password }); acctErr(r.sentBy === 'already' ? '⏳ Mai așteaptă puțin (30 s) și verifică Spam.' : '✉️ Am retrimis mailul.'); }
    catch (e) { acctErr(e.message); }
  });
  $('wl-later').addEventListener('click', closeWelcome);
  $('welcome').addEventListener('cancel', () => closeWelcome());
  $('wl-name').addEventListener('change', () => { const v = $('wl-name').value.trim(); if (v) { me().avatar.nickname = v; saveAvatars(demoCrew); refresh(); } });
  $('acct-code').addEventListener('keydown', (e) => { if (e.key === 'Enter') confirmAccount(); });
  drawAccount();
  $('crew-close').addEventListener('click', () => $('crew-dlg').close());
  $('crew-close2').addEventListener('click', () => $('crew-dlg').close());
  $('crew-invite').addEventListener('click', async () => {
    const url = `${location.origin}${location.pathname}?crew=${realCrew.code}`;
    const text = `👥 Intră în gașca mea pe PINK PANIC: cod ${realCrew.code}`;
    try { if (navigator.share) await navigator.share({ title: 'Gașca mea', text, url }); else { await navigator.clipboard.writeText(`${text} ${url}`); $('crew-err').textContent = '📋 Link copiat!'; } } catch {}
  });
  const cq = new URLSearchParams(location.search).get('crew');
  const qs = new URLSearchParams(location.search);
  if (!account && !cq && !localStorage.getItem(WELCOME_KEY) && !['operator', 'wrapped', 'demo', 'pact'].some((k) => qs.has(k))) setTimeout(openWelcome, 900);
  if (cq && cq.toUpperCase() !== realCrew?.code) {
    // link de invitație: dacă nu ți-ai pus încă numele, ți-l cerem întâi (ca prietenii să te recunoască)
    if (me().name === 'Eu') { openCrewDlg(); $('crew-codein').value = cq.toUpperCase(); setTimeout(() => $('crew-me').focus(), 100); }
    else joinCrew(cq).catch((e) => setMsg('Nu am putut intra în gașcă: ' + e.message, 'error'));
  }
  else if (realCrew) pullCrew().then(() => pushMe(true));
  drawCrewReal();
  $('pact-chip').addEventListener('click', () => pact && routeToNode(pact.nodeId, `🤝 Spre pactul gașcii: ${node(pact.nodeId).label} la ${pact.time}`).then(() => map3d?.focusNode(pact.nodeId)));
  $('pact-save').addEventListener('click', () => { savePact({ nodeId: $('pact-place').value, time: $('pact-time').value, setAt: Date.now() }); $('pact-dlg').close(); setMsg('🤝 Pact salvat pe telefon. Trimite-l și gașcii!', 'ok'); });
  $('pact-share').addEventListener('click', sharePact);
  $('pact-clear').addEventListener('click', () => { savePact(null); $('pact-dlg').close(); });
  // link primit de la un prieten: ?pact=nod@HH:MM
  const pq = new URLSearchParams(location.search).get('pact');
  if (pq) {
    const [nid, tm] = pq.split('@');
    if (node(nid) && /^\d{2}:\d{2}$/.test(tm)) { savePact({ nodeId: nid, time: tm, setAt: Date.now() }); setMsg(`🤝 Pact primit: ${node(nid).label} la ${tm}. Salvat, merge și fără semnal.`, 'ok'); }
  }
  drawPact();
  $('gps-cal').addEventListener('click', () => { gps.calibrating = !gps.calibrating; updateGpsChip(); });
  $('gps-mode').addEventListener('click', () => { gps.mode = gps.mode === 'steps' ? 'auto' : 'steps'; saveGps(); updateGpsChip(); });
  $('gps-scale').addEventListener('click', () => {
    gps.scale = gps.custom ? 8 : gps.scale === 8 ? 20 : gps.scale === 20 ? 1 : 8;
    gps.custom = false;
    // păstrăm punctul pe loc: re-ancorăm la poziția curentă
    if (gps.raw && gps.pos) gps.anchor = { lat: gps.raw.lat, lon: gps.raw.lon, x: gps.pos.x, y: gps.pos.y, rot: gps.anchor?.rot ?? 0 };
    saveGps();
    updateGpsChip();
    showBanner(gps.scale === 1 ? '🎪 Scara reală: 1 m mers = 1 m pe hartă' : `🏠 Mod demo: 1 m mers = ${gps.scale} m pe hartă`);
  });
  // 📱 pe ecran mic, butoanele din dreapta stau strânse sub „⋯”
  $('fab-more').addEventListener('click', () => {
    const open = document.body.classList.toggle('fabs-open');
    $('fab-more').setAttribute('aria-expanded', String(open));
    $('fab-more').textContent = open ? '✕' : '⋯';
  });
  $('fab-extra').addEventListener('click', (e) => {
    if (e.target.closest('button') && window.innerWidth <= 600) setTimeout(() => $('fab-more').click(), 250);
  });
  setupSheet();
  drawFriendsRow();
  $('sel-edit').addEventListener('click', () => state.selected && openProfile(state.selected));
  $('sel-clear').addEventListener('click', () => { state.selected = null; drawCrew(); drawMap(); });
  $('btn-all-crew').addEventListener('click', () => { state.showAllCrew = !state.showAllCrew; drawCrew(); });
  $('btn-2d').addEventListener('click', () => setView('2d'));
  $('btn-3d').addEventListener('click', () => setView('3d'));
  $('btn-meet').addEventListener('click', () => { state.mode = 'meet'; state.meetAt = null; refresh(); });
  $('route-chip-x').addEventListener('click', clearRoute);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !document.querySelector('dialog[open]') && state.mode && state.mode !== 'evac') clearRoute(); });
  $('btn-crowd').addEventListener('click', () => {
    state.showCrowd = !state.showCrowd;
    $('btn-crowd').setAttribute('aria-pressed', String(state.showCrowd));
    $('crowd-legend').classList.toggle('hidden', !state.showCrowd);
    drawMap();
  });
  $('btn-go').addEventListener('click', () => { state.mode = 'route'; refresh(); });
  $('btn-share').addEventListener('click', () => {
    const m = me();
    m.status = m.status === 'sharing_on' ? 'sharing_off' : 'sharing_on';
    refresh();
  });

  // 3D implicit pentru „wow”; dacă dispozitivul nu poate, setView rămâne pe 2D
  if (!new URLSearchParams(location.search).has('2d')) setView('3d');

  // ./?go=NODEID (ex. din lineup: „Du-mă acolo” la o scenă) -> selectăm și pornim ruta
  const go = new URLSearchParams(location.search).get('go');
  if (go && state.map.nodes.some((n) => n.id === go)) {
    await routeToNode(go);
    map3d?.focusNode?.(go);
  }

  // Prieteni / Toată lumea
  setMapMode(['friends', 'vibe'].includes(localStorage.getItem(MODE_KEY)) ? localStorage.getItem(MODE_KEY) : 'all');
  $('mode-friends').addEventListener('click', () => setMapMode('friends'));
  $('mode-all').addEventListener('click', () => setMapMode('all'));
  $('mode-vibe').addEventListener('click', () => {
    setMapMode('vibe');
    // prima dată: deschidem și ecranul Vibe (tot din tap, ca iPhone-ul să ceară permisiunea pentru mișcare)
    if (!vibe?.running) openVibe();
  });
  // 🔊 Vibe Radar
  $('fab-vibe').addEventListener('click', openVibe);
  $('vb-close').addEventListener('click', closeVibe);
  $('vb-mic').addEventListener('click', async () => {
    try { await vibeMeter().enableMic(); $('vb-mic').textContent = '🎤 Volumul e adăugat (rămâne pe telefon)'; } catch { $('vb-mic').textContent = '🎤 Microfonul nu e disponibil'; }
  });
  $('vibe').addEventListener('pointerdown', (e) => { if (!e.target.closest('button')) vibeMeter().tap(); });
  window.addEventListener('keydown', (e) => { if (e.code === 'Space' && !$('vibe').classList.contains('hidden')) { e.preventDefault(); vibeMeter().tap(); } });
  $('moment-chip').addEventListener('click', () => state.topMoment && routeToNode(state.topMoment.id, `🔥 Spre ${state.topMoment.label}: acolo explodează acum`).then(() => map3d?.focusNode(state.topMoment.id)));
  // 🎁 Festival Wrapped
  $('btn-wrapped').addEventListener('click', () => startWrapped().catch((e) => setMsg(e.message, 'error')));
  $('wrap-card').addEventListener('click', () => startWrapped().catch((e) => setMsg(e.message, 'error')));
  if (new URLSearchParams(location.search).has('wrapped')) startWrapped();
  // acțiuni rapide din panou
  $('btn-find').addEventListener('click', openFindPicker);
  $('fab-find').addEventListener('click', openFindPicker);
  $('pick-cancel').addEventListener('click', () => $('find-pick').close());
  $('btn-near').addEventListener('click', () => {
    const open = $('near-row').classList.toggle('hidden') === false;
    $('btn-near').setAttribute('aria-pressed', String(open));
  });
  document.querySelectorAll('.near').forEach((b) => b.addEventListener('click', () => findNearest(b.dataset.cat).catch((e) => setMsg(e.message, 'error'))));
  drawMyPins();
  // meniul se poate ascunde: harta rămâne pe tot ecranul (se ține minte)
  const setSheetHidden = (h) => {
    document.body.classList.toggle('sheet-hidden', h);
    $('sheet-show').classList.toggle('hidden', !h);
    localStorage.setItem('festivalos.sheet.hidden', h ? '1' : '0');
  };
  $('sheet-hide').addEventListener('click', () => setSheetHidden(true));
  $('sheet-show').addEventListener('click', () => setSheetHidden(false));
  if (localStorage.getItem('festivalos.sheet.hidden') === '1') setSheetHidden(true);
  // 🔦 lanterna gașcii
  $('fc-find').addEventListener('click', () => cardFor && startBeacon(cardFor));
  $('bc-stop').addEventListener('click', () => stopBeacon());
  $('bc-found').addEventListener('click', () => stopBeacon(true));
  $('bc-map').addEventListener('click', hideBeaconScreen);
  $('beacon-chip').addEventListener('click', () => $('beacon').classList.remove('hidden'));

  // aglomerație live: trimit anonim unde sunt (la 10 s) și citesc harta mulțimii (la 3 s)
  $('share-anon').checked = shareAnon();
  $('share-anon').addEventListener('change', (e) => {
    localStorage.setItem(SHARE_KEY, e.target.checked ? 'on' : 'off');
    if (e.target.checked) sendPresence();
    else api.forgetMe(deviceId()).catch(() => {});
  });
  sendPresence();
  setInterval(sendPresence, 10_000);
  pollLive();
  setInterval(pollLive, 3_000);
  pollEvac();
  setInterval(pollEvac, 3_000);
  $('ev-map').addEventListener('click', () => $('evac').classList.add('hidden'));
  $('evac-chip').addEventListener('click', () => state.evacRoute && state.mode === 'evac' && $('evac').classList.remove('hidden'));

  subscribeRoutes(async (info) => {
    if (info.initial && info.routeVersion === state.map.routeVersion) return;
    await reloadMap();
    await refresh();
    if (!info.initial) showBanner('Traseu actualizat de organizator' + (info.reason ? ` · ${info.reason}` : ''));
  });
}

main();

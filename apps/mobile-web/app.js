import { api } from './api.js';
import { subscribeRoutes } from './realtime.js';

const SVG = 'http://www.w3.org/2000/svg';
const $ = (id) => document.getElementById(id);

const ZONE_COLORS = {
  entrance: '#6ec6ff', stage: '#ff4fa3', food: '#ffb547', medical: '#3ddc97', info: '#b388ff',
  wc: '#8d99ae', merch: '#f72585', bar: '#ff9e00', chill: '#4cc9f0',
};
const CROWD_COLORS = { low: '#3ddc97', medium: '#ffb547', high: '#ff6b3b' };
const CROWD_LABEL = { low: 'liber', medium: 'mediu', high: 'aglomerat' };
const STATUS_LABEL = {
  sharing_on: 'Partajează',
  sharing_off: 'Locație ascunsă',
  stale: 'Poziție veche',
  offline: 'Offline',
};
const STATUS_ORDER = ['sharing_on', 'sharing_off', 'stale', 'offline'];

// Crew sintetic de 20 pentru demo (fără date reale de locație).
function makeCrew() {
  const names = ['Eu', 'Ioana', 'Radu', 'Mara', 'Tudor', 'Sara', 'Andrei', 'Bianca', 'Vlad', 'Irina',
    'Matei', 'Delia', 'Luca', 'Ilinca', 'Sebi', 'Carla', 'Paul', 'Alexia', 'Dragoș', 'Teo'];
  const spots = ['gate', 'stage-main', 'j-north', 'food', 'stage-second', 'bar', 'stage-main', 'merch', 'chill',
    'info', 'stage-main', 'food', 'j-west', 'stage-second', 'bar', 'j-east', 'gate', 'chill', 'stage-main', 'food'];
  return names.map((name, i) => ({
    id: i === 0 ? 'me' : name.toLowerCase().normalize('NFD').replace(/[^a-z]/g, ''),
    name,
    // unghiul de aur -> 20 de culori bine separate; „Eu” rămâne roz
    color: i === 0 ? '#ff4fa3' : `hsl(${Math.round((i * 137.5) % 360)}, 85%, 62%)`,
    // câteva stări diferite ca să se vadă consimțământul (T4) în demo
    status: name === 'Teo' ? 'sharing_off' : name === 'Paul' ? 'stale' : name === 'Dragoș' ? 'offline' : 'sharing_on',
    nodeId: spots[i],
  }));
}

const state = {
  map: null,
  members: makeCrew(),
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
        map3d = mod.createMap3D($('map3d'), { zoneColors: ZONE_COLORS, onNodeTap });
        layers.forEach((l) => map3d.addLayer(l));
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

function drawMap() {
  if (state.view === '3d' && map3d) map3d.update(state);
  const svg = $('map');
  svg.replaceChildren();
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
      svg.append(el('circle', { cx: n.x, cy: n.y, r: 3, class: 'node-location', fill: ZONE_COLORS[z?.type] ?? '#ccc' }));
      const below = n.y < 15;
      svg.append(el('text', { x: n.x, y: below ? n.y + 6.5 : n.y - 4.2, 'text-anchor': 'middle', class: 'node-label' }, n.label));
    }
    // zonă mare de atingere (pentru mutarea membrilor)
    const tap = el('circle', { cx: n.x, cy: n.y, r: 5, class: 'tap' });
    tap.addEventListener('click', () => onNodeTap(n.id));
    svg.append(tap);
  }

  // punctul de întâlnire
  const mp = state.result?.meetingPoint;
  if (mp) {
    const n = node(mp.nodeId);
    svg.append(el('circle', { cx: n.x, cy: n.y, r: 4.6, class: 'meet', 'pointer-events': 'none' }));
    svg.append(el('text', { x: n.x, y: n.y + 1.3, 'text-anchor': 'middle', class: 'member-label', fill: '#ff4fa3', style: 'fill:#ff4fa3' }, '★'));
  }

  // membri: doar sharing_on (și stale, marcat ca vechi). sharing_off/offline NU apar (T4).
  const visible = state.members.filter((m) => m.status === 'sharing_on' || m.status === 'stale');
  const perNode = {};
  for (const m of visible) {
    const n = node(m.nodeId);
    const k = (perNode[m.nodeId] = (perNode[m.nodeId] ?? -1) + 1);
    const a = 0.6 + k * 0.9, rad = 4.2 + Math.floor(k / 7) * 2.6; // inel în jurul locului
    const cx = n.x + Math.cos(a) * rad, cy = n.y + Math.sin(a) * rad;
    if (m.id === state.selected || m.id === 'me') svg.append(el('circle', { cx, cy, r: 3.1, fill: 'none', stroke: '#fff', 'stroke-width': 0.5 }));
    svg.append(el('circle', { cx, cy, r: 1.9, fill: m.color, class: 'member' + (m.status === 'stale' ? ' stale' : ''), 'pointer-events': 'none' }));
    svg.append(el('text', { x: cx, y: cy + 0.9, 'text-anchor': 'middle', class: 'member-label' }, m.name[0]));
  }
  for (const l of layers) {
    try { l.draw2d?.(svg, { state, node, el }); } catch (err) { console.warn('layer', l.id, err); }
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
        <span class="dot" style="background:${m.color}">${m.name[0]}</span>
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
  $('btn-all-crew').textContent = state.showAllCrew ? 'Arată mai puțini' : `Arată toți (${state.members.length})`;
  const mine = me();
  $('btn-share').textContent = mine.status === 'sharing_on' ? 'Nu mai partaja' : 'Partajează locația';
  $('btn-share').setAttribute('aria-pressed', String(mine.status === 'sharing_on'));
}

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
  if (!state.selected) {
    setMsg(`${node(nodeId).label}. Alege întâi un membru din listă ca să-l muți aici.`);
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
    setMsg(`Ne vedem la ${res.meetingPoint.label} ★ (${res.routes.length} rute, ${lvl})${hidden}`, 'ok');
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
    setMsg(`Spre ${node(dest).label}: ~${Math.round(res.meters)} m (schematic)`, 'ok');
  } else {
    state.result = null;
    setMsg(`${res.message}. Încearcă altă destinație sau Info Point.`, 'error');
  }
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
}

async function refresh() {
  updateSosLink();
  drawCrew();
  await recompute();
  drawMap();
  drawOptions();
}

async function reloadMap() {
  state.map = await api.map();
  $('version').textContent = 'v' + state.map.routeVersion;
}

// ---------- pornire ----------
async function main() {
  try {
    await reloadMap();
  } catch {
    setMsg('Nu pot încărca harta. Rulează npm run dev:eve.', 'error');
    return;
  }
  drawLegend();
  updateSosLink();
  fillDestinations();
  drawCrew();
  drawMap();

  $('btn-all-crew').addEventListener('click', () => { state.showAllCrew = !state.showAllCrew; drawCrew(); });
  $('btn-2d').addEventListener('click', () => setView('2d'));
  $('btn-3d').addEventListener('click', () => setView('3d'));
  $('btn-meet').addEventListener('click', () => { state.mode = 'meet'; state.meetAt = null; refresh(); });
  $('btn-crowd').addEventListener('click', () => {
    state.showCrowd = !state.showCrowd;
    $('btn-crowd').setAttribute('aria-pressed', String(state.showCrowd));
    $('btn-crowd').textContent = state.showCrowd ? 'Ascunde aglomerația' : 'Arată aglomerația';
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

  subscribeRoutes(async (info) => {
    if (info.initial && info.routeVersion === state.map.routeVersion) return;
    await reloadMap();
    await refresh();
    if (!info.initial) showBanner('Traseu actualizat de organizator' + (info.reason ? ` · ${info.reason}` : ''));
  });
}

main();

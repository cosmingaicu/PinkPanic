// Command Center · Route Publisher (Eve, EVE-06 + panou operator din manual cap. 30).
// Operatorul închide/redeschide alei (ciornă), vede traseul înainte/după, apoi publică
// prin POST /api/routes/publish -> route.published. Sliderele de aglomerație folosesc
// POST /api/routes/crowd. Totul e schematic și demonstrativ (date sintetice).
import { previewPath, zonesForEdges, diffClosed, defaultEnds, demoPresets } from './graph-preview.js';
import { createRespondersLayer, TEAM_STYLE, fmtEta } from '../responders-layer.js';
import { initOps } from './ops.js';
import { initSosInbox } from './sos-inbox.js';
import { initAngels } from './angels-card.js';
let ops = null;

const BASE = window.FESTIVAL_API ?? '';
const SVG = 'http://www.w3.org/2000/svg';
const $ = (id) => document.getElementById(id);

const ZONE_COLORS = {
  entrance: '#6ec6ff', stage: '#ff4fa3', food: '#ffb547', medical: '#3ddc97', info: '#b388ff',
  wc: '#8d99ae', merch: '#f72585', bar: '#ff9e00', chill: '#4cc9f0',
};
const CROWD_RO = { low: 'liber', medium: 'mediu', high: 'aglomerat' };
const CROWD_COLORS = { low: '#3ddc97', medium: '#ffb547', high: '#ff6b3b' };

const state = {
  map: null,
  version: 0,
  published: new Set(),
  draft: new Set(),
  mode: 'close', // 'close' | 'crowd'
  selected: null, // { type: 'edge' | 'node', id }
  events: [],
  online: false,
  responders: null, // ultimul snapshot GET /api/responders
  knownMissions: null, // Set de sosId (pentru alarmă la SOS nou)
};
let layer = null;

async function req(method, path, body) {
  const res = await fetch(BASE + path, {
    method,
    headers: { authorization: 'Bearer ' + (globalThis.localStorage?.getItem('festivalos.token') || 'dev-operator-token'), ...(body ? { 'content-type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error ?? `HTTP ${res.status}`);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

// ---------- helpers ----------
const node = (id) => state.map.nodes.find((n) => n.id === id);
const edge = (id) => state.map.edges.find((e) => e.id === id);
const edgeName = (e) => `${node(e.from).label} – ${node(e.to).label}`;
const zoneOf = (nodeId) => state.map.zones.find((z) => z.nodeId === nodeId);
const thresholds = () => state.map.crowdLevels ?? { edge: { medium: 1.2, high: 1.6 }, node: { medium: 40, high: 90 } };
const lvl = (v, t) => (v >= t.high ? 'high' : v >= t.medium ? 'medium' : 'low');
const edgeLevel = (v) => lvl(v, thresholds().edge);
const nodeLevel = (v) => lvl(v ?? 0, thresholds().node);
const dirty = () => {
  const d = diffClosed(state.published, state.draft);
  return d.toClose.length + d.toOpen.length > 0;
};
const time = (iso) => new Date(iso).toLocaleTimeString('ro-RO', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
function el(tag, attrs = {}, parent) {
  const x = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) x.setAttribute(k, v);
  parent?.appendChild(x);
  return x;
}

let toastTimer;
function toast(text, err = false) {
  const t = $('toast');
  t.textContent = text;
  t.classList.toggle('err', err);
  t.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.add('hidden'), 3500);
}
function msg(text, kind = '') {
  $('msg').textContent = text;
  $('msg').className = 'msg ' + kind;
}
function setLive(on) {
  state.online = on;
  $('live').className = 'live ' + (on ? 'on' : 'off');
  $('live-text').textContent = on ? 'live' : 'API indisponibil';
}
function setVersion(v) {
  const changed = v !== state.version && state.version !== 0;
  state.version = v;
  $('ver').textContent = 'v' + v;
  if (changed) {
    $('ver').classList.add('bump');
    setTimeout(() => $('ver').classList.remove('bump'), 450);
  }
}

// ---------- data ----------
async function loadMap({ keepDraft = true } = {}) {
  const wasDirty = state.map && dirty();
  state.map = await req('GET', '/api/map');
  state.published = new Set(state.map.edges.filter((e) => e.closed).map((e) => e.id));
  if (!keepDraft || !wasDirty) state.draft = new Set(state.published);
  setVersion(state.map.routeVersion);
  setLive(true);
}

async function loadEvents() {
  try {
    const all = await req('GET', '/dev/events'); // doar pe serverul local al Evei
    state.events = all.filter((e) => e.type === 'route.published').slice(-20).reverse();
  } catch {
    /* pe serverul Anei nu există /dev/events: păstrăm ce am publicat din panou */
  }
}

// ---------- render ----------
function renderMap() {
  const svg = $('map');
  svg.replaceChildren();
  const { map } = state;
  const showCrowd = state.mode === 'crowd';
  const { toClose, toOpen } = diffClosed(state.published, state.draft);
  const from = $('from').value;
  const to = $('to').value;

  // halouri de aglomerație pe locuri
  if (showCrowd) {
    for (const n of map.nodes) {
      const l = nodeLevel(n.crowd);
      if (n.kind !== 'location' || l === 'low') continue;
      el('circle', { cx: n.x, cy: n.y, r: l === 'high' ? 8 : 6, fill: CROWD_COLORS[l], class: 'halo ' + l }, svg);
    }
  }

  // alei
  for (const e of map.edges) {
    const a = node(e.from);
    const b = node(e.to);
    const g = el('g', {}, svg);
    const cls = ['edge'];
    if (toClose.includes(e.id)) cls.push('draft-close');
    else if (toOpen.includes(e.id)) cls.push('draft-open');
    else if (state.published.has(e.id)) cls.push('closed');
    else if (showCrowd) cls.push('crowd-' + edgeLevel(e.crowdPenalty));
    if (state.selected?.type === 'edge' && state.selected.id === e.id) cls.push('selected');
    el('line', { x1: a.x, y1: a.y, x2: b.x, y2: b.y, class: cls.join(' ') }, g);
    const mx = (a.x + b.x) / 2;
    const my = (a.y + b.y) / 2;
    if (state.draft.has(e.id)) {
      const x = el('text', { x: mx, y: my + 1.4, 'text-anchor': 'middle', class: 'x-mark' }, g);
      x.textContent = '✕';
    } else {
      const t = el('text', { x: mx + 1.2, y: my - 1, class: 'edge-id' }, g);
      t.textContent = e.id;
    }
    const hit = el('line', { x1: a.x, y1: a.y, x2: b.x, y2: b.y, class: 'hit' }, g);
    const title = el('title', {}, hit);
    title.textContent = `${e.id} · ${edgeName(e)} · ${e.meters} m · ${CROWD_RO[edgeLevel(e.crowdPenalty)]}`;
    hit.addEventListener('click', () => onEdgeClick(e.id));
  }

  // trasee: publicat (fantomă) vs ciornă (cyan)
  const points = (ids) => ids.map((id) => `${node(id).x},${node(id).y}`).join(' ');
  // traseul previzualizat apare doar cât ai o ciornă (harta rămâne curată pentru echipaje)
  if (from && to && from !== to && dirty()) {
    const now = previewPath(map, from, to, state.published);
    const next = previewPath(map, from, to, state.draft);
    if (now.found) el('polyline', { points: points(now.nodes), class: 'route-old' }, svg);
    if (next.found) {
      el('polyline', { points: points(next.nodes), class: 'route-glow' }, svg);
      el('polyline', { points: points(next.nodes), class: 'route' }, svg);
    }
  }

  // noduri
  for (const n of map.nodes) {
    if (n.kind === 'junction') {
      el('circle', { cx: n.x, cy: n.y, r: 1.3, class: 'node-junction' }, svg);
      continue;
    }
    const z = zoneOf(n.id);
    const sel = state.selected?.type === 'node' && state.selected.id === n.id;
    const c = el('circle', {
      cx: n.x, cy: n.y, r: 3, fill: ZONE_COLORS[z?.type] ?? '#ccc',
      class: 'node-location' + (sel ? ' selected' : ''),
    }, svg);
    const title = el('title', {}, c);
    title.textContent = `${n.label} · ${CROWD_RO[nodeLevel(n.crowd)]}`;
    c.addEventListener('click', () => onNodeClick(n.id));
    const t = el('text', { x: n.x, y: n.y + (n.y > 88 || n.y < 15 ? -4.6 : 6.4), 'text-anchor': 'middle', class: 'node-label' }, svg);
    t.textContent = n.label;
  }
}

function renderResponders() {
  if (!layer) layer = createRespondersLayer($('map'), { showIdle: true, onFrame: onMissionFrame });
  if (state.responders) layer.update(state.responders);
}

function onMissionFrame(sosId, live) {
  const li = document.querySelector(`[data-sos="${CSS.escape(sosId)}"]`);
  if (!li) return;
  li.classList.toggle('arrived', live.arrived);
  li.querySelector('.eta').textContent = live.arrived ? 'pe loc' : fmtEta(live.etaSeconds);
  li.querySelector('.dist').textContent = live.arrived ? 'echipajul a ajuns' : `${live.remainingMeters} m rămași`;
}

function renderMissions() {
  const box = $('missions');
  const ms = state.responders?.missions ?? [];
  box.replaceChildren();
  if (!ms.length) {
    const li = document.createElement('li');
    li.className = 'muted';
    li.textContent = 'Niciun SOS activ. Echipajele așteaptă la bază.';
    box.appendChild(li);
    return;
  }
  for (const m of ms) {
    const st = TEAM_STYLE[m.team.kind] ?? TEAM_STYLE.steward;
    const li = document.createElement('li');
    li.className = 'm';
    li.dataset.sos = m.sosId;
    const ico = document.createElement('span');
    ico.className = 'ico';
    ico.style.background = st.color;
    ico.textContent = st.icon;
    const mid = document.createElement('div');
    const b = document.createElement('b');
    b.textContent = `SOS la ${node(m.targetNodeId)?.label ?? m.targetNodeId}`;
    const s1 = document.createElement('small');
    s1.textContent = m.team.label;
    const s2 = document.createElement('small');
    s2.className = 'dist';
    mid.append(b, s1, s2);
    if (m.note) {
      const n = document.createElement('small');
      n.className = 'note';
      n.textContent = `↪ ${m.note}${m.reroutes ? ` (×${m.reroutes})` : ''}`;
      mid.appendChild(n);
    }
    const right = document.createElement('div');
    const eta = document.createElement('div');
    eta.className = 'eta';
    const done = document.createElement('button');
    done.className = 'done';
    done.textContent = 'Rezolvat';
    done.addEventListener('click', () => finishMission(m.sosId));
    right.append(eta, done);
    li.append(ico, mid, right);
    box.appendChild(li);
  }
}

// bip scurt de alarmă (Web Audio, fără fișiere)
function beep() {
  try {
    const ctx = (beep.ctx ??= new AudioContext());
    [0, 0.22].forEach((t) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = 'square';
      o.frequency.value = 880;
      g.gain.setValueAtTime(0.08, ctx.currentTime + t);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + t + 0.18);
      o.connect(g).connect(ctx.destination);
      o.start(ctx.currentTime + t);
      o.stop(ctx.currentTime + t + 0.2);
    });
  } catch { /* fără audio */ }
}

async function loadResponders() {
  try {
    state.responders = await req('GET', '/api/responders');
  } catch {
    return; // server fără motor de echipaje
  }
  const ids = new Set(state.responders.missions.map((m) => m.sosId));
  if (state.knownMissions) {
    const fresh = state.responders.missions.filter((m) => !state.knownMissions.has(m.sosId));
    for (const m of fresh) {
      beep();
      toast(`🚨 SOS nou la ${node(m.targetNodeId)?.label} · ${m.team.label} trimisă`, true);
      $('dispatch-card').classList.remove('flash');
      void $('dispatch-card').offsetWidth;
      $('dispatch-card').classList.add('flash');
    }
  }
  state.knownMissions = ids;
  renderMissions();
  renderResponders();
}

async function simulateSos() {
  try {
    await req('POST', '/api/responders/dispatch', {
      sosId: `demo-${Date.now()}`, category: $('sim-cat').value, nodeId: $('sim-where').value,
    });
    await loadResponders();
  } catch (err) {
    toast(`Nu am putut trimite echipaj: ${err.message}`, true);
  }
}

async function finishMission(sosId) {
  await req('POST', `/api/responders/${encodeURIComponent(sosId)}/finish`).catch(() => {});
  await loadResponders();
}

function renderDraft() {
  const box = $('draft');
  box.replaceChildren();
  const { toClose, toOpen } = diffClosed(state.published, state.draft);
  const tag = (text, cls) => {
    const s = document.createElement('span');
    s.className = 'tag ' + cls;
    s.textContent = text;
    box.appendChild(s);
  };
  for (const id of toClose) tag(`+ închide ${id} · ${edgeName(edge(id))}`, 'close');
  for (const id of toOpen) tag(`↺ redeschide ${id} · ${edgeName(edge(id))}`, 'open');
  if (!toClose.length && !toOpen.length) {
    if (state.published.size) for (const id of state.published) tag(`⛔ ${id} închisă`, 'pub');
    else {
      const p = document.createElement('p');
      p.className = 'muted';
      p.textContent = 'Toate aleile sunt deschise. Click pe hartă ca să pregătești un blocaj.';
      box.appendChild(p);
    }
  }
  $('btn-publish').disabled = !dirty();
  $('btn-discard').disabled = !dirty();
}

function renderCompare() {
  const box = $('compare');
  box.replaceChildren();
  const from = $('from').value;
  const to = $('to').value;
  if (!from || !to || from === to) return;
  const add = (cls, label, r) => {
    const d = document.createElement('div');
    d.className = 'r ' + (r.found ? cls : 'none');
    const b = document.createElement('b');
    b.textContent = label;
    d.appendChild(b);
    d.append(
      r.found
        ? `${r.nodes.map((id) => node(id).label).filter((_, i, arr) => i === 0 || i === arr.length - 1 || node(r.nodes[i]).kind === 'location').join(' → ')} · ${r.meters} m · ${r.edges.join(', ')}`
        : 'Nu există traseu disponibil. Telefoanele afișează mesaj explicit, fără traseu inventat.',
    );
    box.appendChild(d);
  };
  const now = previewPath(state.map, from, to, state.published);
  add('now', dirty() ? 'Acum (publicat)' : 'Traseu recomandat acum', now);
  if (dirty()) add('next', 'După publicare (previzualizare)', previewPath(state.map, from, to, state.draft));
}

function sliderRow({ value, min, max, step, level, onInput, onChange }) {
  const wrap = document.createElement('div');
  wrap.className = 'slider-row';
  const input = document.createElement('input');
  Object.assign(input, { type: 'range', min, max, step, value });
  const badge = document.createElement('span');
  const paint = (v) => {
    const l = level(Number(v));
    badge.className = 'lvl ' + l;
    badge.textContent = `${CROWD_RO[l]} · ${Number(v).toFixed(step < 1 ? 1 : 0)}`;
  };
  paint(value);
  input.addEventListener('input', () => { paint(input.value); onInput?.(Number(input.value)); });
  input.addEventListener('change', () => onChange(Number(input.value)));
  wrap.append(input, badge);
  return wrap;
}

function renderInspector() {
  const box = $('inspector');
  box.replaceChildren();
  const sel = state.selected;
  if (!sel) {
    const p = document.createElement('p');
    p.className = 'muted';
    p.textContent = state.mode === 'crowd'
      ? 'Click pe o alee sau pe un loc de pe hartă ca să-i schimbi aglomerația.'
      : 'Treci pe „👥 Aglomerație” și dă click pe o alee sau un loc.';
    box.appendChild(p);
    return;
  }
  const title = document.createElement('div');
  title.className = 'name';
  if (sel.type === 'edge') {
    const e = edge(sel.id);
    title.textContent = `${e.id} · ${edgeName(e)} (${e.meters} m)`;
    box.append(title, sliderRow({
      value: e.crowdPenalty, min: 1, max: 3, step: 0.1, level: edgeLevel,
      onChange: (v) => sendCrowd({ edgeId: e.id, crowdPenalty: Math.round(v * 10) / 10 }),
    }));
  } else {
    const n = node(sel.id);
    title.textContent = n.label;
    box.append(title, sliderRow({
      value: n.crowd ?? 0, min: 0, max: 200, step: 5, level: nodeLevel,
      onChange: (v) => sendCrowd({ nodeId: n.id, crowd: v }),
    }));
  }
}

function renderPlaces() {
  const box = $('places');
  box.replaceChildren();
  for (const n of state.map.nodes.filter((x) => x.kind === 'location')) {
    const row = document.createElement('div');
    row.className = 'place';
    const name = document.createElement('span');
    name.textContent = n.label;
    const s = sliderRow({ value: n.crowd ?? 0, min: 0, max: 200, step: 5, level: nodeLevel, onChange: (v) => sendCrowd({ nodeId: n.id, crowd: v }) });
    row.append(name, ...s.children);
    box.appendChild(row);
  }
}

function renderLog() {
  const box = $('log');
  if (!box) return; // înlocuit de fluxul live din ops.js
  box.replaceChildren();
  if (!state.events.length) {
    const li = document.createElement('li');
    li.className = 'muted';
    li.textContent = 'Niciun eveniment încă.';
    box.appendChild(li);
    return;
  }
  state.events.forEach((evt, i) => {
    const li = document.createElement('li');
    if (i === 0 && evt.fresh) li.className = 'fresh';
    const v = document.createElement('span');
    v.className = 'v';
    v.textContent = 'v' + evt.payload.routeVersion;
    const t = document.createElement('span');
    t.className = 't';
    t.textContent = time(evt.occurredAt);
    const closed = evt.payload.closedEdges.length ? `închise: ${evt.payload.closedEdges.join(', ')}` : 'toate deschise';
    const code = document.createElement('code');
    code.textContent = evt.eventId;
    li.append(v, t, `${closed}${evt.payload.reason ? ' · ' + evt.payload.reason : ''}`, document.createElement('br'), code);
    box.appendChild(li);
  });
}

function renderAll() {
  renderMap();
  ops?.afterMapRender();
  renderResponders();
  renderDraft();
  renderCompare();
  renderInspector();
  renderPlaces();
  renderLog();
}

// ---------- actions ----------
function setMode(mode) {
  state.mode = mode;
  $('mode-close').classList.toggle('active', mode === 'close');
  $('mode-crowd').classList.toggle('active', mode === 'crowd');
  $('mode-close').setAttribute('aria-pressed', String(mode === 'close'));
  $('mode-crowd').setAttribute('aria-pressed', String(mode === 'crowd'));
  $('map-hint').textContent = mode === 'close'
    ? 'Click pe o alee ca s-o închizi, apoi „Publică”.'
    : 'Click pe un loc, apoi mută sliderul.';
  if (mode === 'close' && state.selected?.type === 'node') state.selected = null;
  renderAll();
}

function onEdgeClick(id) {
  if (state.mode === 'close') {
    if (state.draft.has(id)) state.draft.delete(id);
    else state.draft.add(id);
    msg('');
  }
  state.selected = { type: 'edge', id };
  renderAll();
}

function onNodeClick(id) {
  if (state.mode !== 'crowd') setMode('crowd');
  state.selected = { type: 'node', id };
  renderAll();
  $('crowd-card').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function pushEvent(evt) {
  state.events = [{ ...evt, fresh: true }, ...state.events.filter((e) => e.eventId !== evt.eventId)].slice(0, 20);
}

async function publish() {
  if (!dirty()) return;
  const closedEdges = [...state.draft];
  const { toClose, toOpen } = diffClosed(state.published, state.draft);
  const auto = [
    toClose.length ? `Alei închise: ${toClose.map((id) => edgeName(edge(id))).join(', ')}` : '',
    toOpen.length ? `Redeschise: ${toOpen.map((id) => edgeName(edge(id))).join(', ')}` : '',
  ].filter(Boolean).join(' · ');
  const reason = $('reason').value.trim() || auto;
  $('btn-publish').disabled = true;
  try {
    const evt = await req('POST', '/api/routes/publish', {
      closedEdges,
      reason,
      affectedZones: zonesForEdges(state.map, closedEdges),
      expectedVersion: state.version,
    });
    pushEvent(evt);
    await loadMap({ keepDraft: false });
    await loadResponders(); // echipajele ocolesc imediat aleile închise
    $('reason').value = '';
    msg(`Publicat v${evt.payload.routeVersion}. Telefoanele recalculează traseul.`, 'ok');
    toast(`✓ route.published v${evt.payload.routeVersion} trimis`);
  } catch (err) {
    if (err.status === 409) {
      await loadMap({ keepDraft: true });
      await loadEvents();
      msg(`Alt operator a publicat între timp (acum v${err.data.routeVersion}). Verifică ciorna și publică din nou.`, 'error');
      toast('Versiune depășită, am reîncărcat harta', true);
    } else {
      msg(`Nu s-a putut publica: ${err.message}`, 'error');
      toast('Publicarea a eșuat', true);
    }
  }
  renderAll();
}

async function sendCrowd(body) {
  try {
    const evt = await req('POST', '/api/routes/crowd', body);
    pushEvent(evt);
    await loadMap();
    toast(`✓ ${evt.payload.reason} (v${evt.payload.routeVersion})`);
  } catch (err) {
    toast(`Aglomerația nu s-a salvat: ${err.message}`, true);
  }
  renderAll();
}

async function resetCrowd() {
  try {
    const evt = await req('POST', '/api/routes/crowd/reset', {});
    pushEvent(evt);
    await loadMap();
    toast('✓ Aglomerație resetată');
  } catch (err) {
    toast(`Resetarea a eșuat: ${err.message}`, true);
  }
  renderAll();
}

// sincronizare cu alți operatori / alte ferestre (polling pe /api/routes/version)
async function poll() {
  try {
    const v = await req('GET', '/api/routes/version');
    setLive(true);
    if (v.routeVersion !== state.version) {
      await loadMap();
      await loadEvents();
      renderAll();
    }
  } catch {
    setLive(false);
  }
}

function fillSelects() {
  const locs = state.map.nodes.filter((n) => n.kind === 'location');
  const ends = defaultEnds(state.map);
  for (const [id, def] of [['from', ends.from], ['to', ends.to]]) {
    const s = $(id);
    s.replaceChildren(...locs.map((n) => new Option(n.label, n.id)));
    s.value = def;
    s.addEventListener('change', renderAll);
  }
}

async function main() {
  $('mode-close').addEventListener('click', () => setMode('close'));
  $('mode-crowd').addEventListener('click', () => setMode('crowd'));
  $('btn-publish').addEventListener('click', publish);
  $('btn-discard').addEventListener('click', () => { state.draft = new Set(state.published); msg(''); renderAll(); });
  $('btn-crowd-reset').addEventListener('click', resetCrowd);
  $('btn-sim-sos').addEventListener('click', simulateSos);
  for (const b of document.querySelectorAll('[data-preset]')) {
    b.addEventListener('click', () => {
      const ids = b.dataset.preset ? demoPresets(state.map)[b.dataset.preset] ?? [] : [];
      state.draft = new Set(ids);
      if (ids.length && !$('reason').value) $('reason').value = b.textContent + ' (simulare)';
      if (!ids.length) $('reason').value = 'Toate aleile redeschise';
      setMode('close');
    });
  }
  try {
    await loadMap();
    await loadEvents();
    fillSelects();
    const simWhere = $('sim-where');
    simWhere.replaceChildren(...state.map.nodes.filter((n) => n.kind === 'location').map((n) => new Option(n.label, n.id)));
    const locIds = state.map.nodes.filter((n) => n.kind === 'location').map((n) => n.id);
    simWhere.value = locIds.includes('bar') ? 'bar' : locIds[Math.min(3, locIds.length - 1)];
    renderAll();
    await loadResponders();
    ops = initOps({
      getMap: () => state.map,
      getResponders: () => state.responders,
      applyDivert(edgeId, reason) {
        state.draft.add(edgeId);
        $('reason').value = reason;
        setMode('close');
        msg('Ciornă pregătită din recomandare. Verifică traseul „după” și apasă Publică.', 'ok');
        $('btn-publish').scrollIntoView({ behavior: 'smooth', block: 'center' });
      },
      async dispatch(nodeId, category, prefix) {
        await req('POST', '/api/responders/dispatch', { sosId: `${prefix}-${Date.now()}`, category, nodeId });
        await loadResponders();
      },
      toast,
    });
    initSosInbox({
      req,
      getMap: () => state.map,
      getTeams: () => state.responders?.teams ?? [],
      label: (id) => node(id)?.label ?? id,
      beep,
      toast,
      onChange: loadResponders,
    });
    initAngels({ req, toast });
    // 🧭 Simplu (implicit) / Avansat: în modul simplu vezi doar harta, SOS-urile și anunțurile
    const SIMPLE_KEY = 'festivalos.cc.simple';
    const setSimple = (on) => {
      document.body.classList.toggle('simple', on);
      $('btn-simple').textContent = on ? '⚙️ Avansat' : '✨ Simplu';
      $('btn-simple').classList.toggle('on', !on);
      localStorage.setItem(SIMPLE_KEY, on ? '1' : '0');
    };
    setSimple(localStorage.getItem(SIMPLE_KEY) !== '0');
    $('btn-simple').addEventListener('click', () => setSimple(!document.body.classList.contains('simple')));
  } catch (err) {
    setLive(false);
    msg('Nu găsesc API-ul. Pornește `npm run dev:eve` și deschide http://localhost:4100/command-center/', 'error');
    return;
  }
  setInterval(poll, 2500);
  setInterval(loadResponders, 1500);
}

main();

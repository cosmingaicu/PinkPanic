// Command Center v3 · „Festival Ops”: KPI live, hartă de căldură, prognoză 15 min cu
// recomandări, anunțuri către public, simulare mulțime, mod Wall, flux live de evenimente.
// Se leagă de panel.js printr-un context mic (fără să-i schimbe logica de publicare).
import { forecast, recommend, HORIZON_MIN } from './forecast.js';
import { previewPath, defaultEnds } from './graph-preview.js';

const BASE = window.FESTIVAL_API ?? '';
const SVG = 'http://www.w3.org/2000/svg';
const $ = (id) => document.getElementById(id);

async function req(method, path, body) {
  const r = await fetch(BASE + path, { method, headers: { authorization: 'Bearer ' + (globalThis.localStorage?.getItem('festivalos.token') || 'dev-operator-token'), ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const data = r.status === 204 ? {} : await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error ?? `HTTP ${r.status}`);
  return data;
}

const ICON = {
  'route.published': '🛣️', 'crowd.updated': '👥', 'crowd.advisory': '📣',
  'responder.dispatched': '🚑', 'responder.rerouted': '↪️',
};
const LEVEL_RO = { critical: 'CRITIC', high: 'ridicat', medium: 'mediu', low: 'ok' };
const fmt = (n) => new Intl.NumberFormat('ro-RO').format(n);
const time = (iso) => new Date(iso).toLocaleTimeString('ro-RO', { hour: '2-digit', minute: '2-digit', second: '2-digit' });

export function initOps(ctx) {
  // ctx: { getMap, getResponders, getVersion, applyDivert(edgeId, reason), dispatch(nodeId, category), toast(text, err) }
  const st = { heat: null, lineup: null, adv: [], showHeat: true, wall: false, feed: [], lastFeedIds: new Set(), forecast: [] };

  // ---------- KPI ----------
  const kpi = (id, value, sub) => {
    const el = $(id);
    if (!el) return;
    const v = el.querySelector('.kv');
    if (v.textContent !== String(value)) { v.textContent = value; el.classList.remove('tick'); void el.offsetWidth; el.classList.add('tick'); }
    el.querySelector('.ks').textContent = sub;
  };
  function renderKpis() {
    const h = st.heat;
    const resp = ctx.getResponders();
    const missions = resp?.missions ?? [];
    const enRoute = missions.filter((m) => m.status === 'en_route');
    const avgEta = enRoute.length ? Math.round(enRoute.reduce((a, m) => a + m.etaSeconds, 0) / enRoute.length) : 0;
    kpi('k-people', h ? fmt(h.total) : '–', h ? (h.real ? `${fmt(h.real)} telefoane reale` : 'simulați (demo)') : 'fără date');
    const top = h?.hot?.[0];
    kpi('k-hot', top ? top.label : '–', top ? `${fmt(top.count)} oameni${top.trend ? ` · ${top.trend > 0 ? '▲' : '▼'}${Math.abs(top.trend)}` : ''}` : 'liniște');
    const risky = st.forecast.filter((f) => f.level === 'critical' || f.level === 'high').length;
    kpi('k-risk', risky, `zone cu risc în ${HORIZON_MIN} min`);
    kpi('k-sos', missions.length, missions.length ? `${enRoute.length} echipaje pe drum` : 'niciun SOS activ');
    kpi('k-eta', avgEta ? `${Math.floor(avgEta / 60)}:${String(avgEta % 60).padStart(2, '0')}` : '–', 'ETA mediu echipaje');
    $('k-risk')?.classList.toggle('alarm', risky > 0);
  }

  // ---------- hartă de căldură ----------
  let heatG = null;
  let dotsG = null;
  function ensureDefs(svg) {
    if (svg.querySelector('#heatGrad')) return;
    const defs = document.createElementNS(SVG, 'defs');
    defs.innerHTML = `
      <radialGradient id="heatGrad"><stop offset="0%" stop-color="#ff3b3b" stop-opacity=".75"/><stop offset="45%" stop-color="#ff8a3d" stop-opacity=".35"/><stop offset="100%" stop-color="#ffb547" stop-opacity="0"/></radialGradient>
      <radialGradient id="heatGradMid"><stop offset="0%" stop-color="#ffb547" stop-opacity=".55"/><stop offset="100%" stop-color="#ffb547" stop-opacity="0"/></radialGradient>`;
    svg.prepend(defs);
  }
  function renderHeat() {
    const svg = $('map');
    const map = ctx.getMap();
    if (!svg || !map) return;
    heatG?.remove();
    dotsG?.remove();
    if (!st.showHeat || !st.heat) return;
    ensureDefs(svg);
    heatG = document.createElementNS(SVG, 'g');
    heatG.setAttribute('class', 'heat-layer');
    const byId = new Map(map.nodes.map((n) => [n.id, n]));
    for (const n of st.heat.nodes) {
      if (n.count < 8) continue;
      const node = byId.get(n.id);
      if (!node) continue;
      const c = document.createElementNS(SVG, 'circle');
      c.setAttribute('cx', node.x); c.setAttribute('cy', node.y);
      c.setAttribute('r', String(Math.min(16, 2.5 + Math.sqrt(n.count) * 0.7)));
      c.setAttribute('fill', n.level === 'high' ? 'url(#heatGrad)' : 'url(#heatGradMid)');
      if (n.level === 'high') c.setAttribute('class', 'heat-pulse');
      heatG.appendChild(c);
    }
    // puncte gri anonime (eșantion, ca să rămână fluid)
    const d = st.heat.dots ?? [];
    const step = Math.max(1, Math.ceil(d.length / 2 / 1400));
    let path = '';
    for (let i = 0; i < d.length; i += 2 * step) path += `M${d[i].toFixed(1)} ${d[i + 1].toFixed(1)}h.01`;
    // strălucirile sub alei; punctele gri DEASUPRA aleilor (oamenii merg pe alei)
    svg.insertBefore(heatG, svg.querySelector('defs')?.nextSibling ?? svg.firstChild);
    dotsG = document.createElementNS(SVG, 'g');
    dotsG.setAttribute('class', 'heat-layer');
    const p = document.createElementNS(SVG, 'path');
    p.setAttribute('d', path);
    p.setAttribute('class', 'crowd-dots');
    dotsG.appendChild(p);
    const firstNode = svg.querySelector('.node-location, .node-junction');
    svg.insertBefore(dotsG, firstNode ?? null);
  }

  // ---------- prognoză + recomandări ----------
  function reachableWithout(map) {
    const { from } = defaultEnds(map);
    const closed = new Set(map.edges.filter((e) => e.closed).map((e) => e.id));
    return (target) => (edgeId) => {
      const s = new Set(closed); s.add(edgeId);
      return previewPath(map, from, target, s).found;
    };
  }
  function renderForecast() {
    const box = $('fc-list');
    const map = ctx.getMap();
    if (!box || !map || !st.heat) return;
    st.forecast = forecast({ heat: st.heat, lineup: st.lineup, map, nowMs: Date.now() });
    box.replaceChildren();
    const top = st.forecast.slice(0, 4);
    if (!top.length || st.heat.total === 0) {
      box.innerHTML = '<li class="muted">Nicio mulțime pe hartă. Pornește simularea sau deschide aplicația pe telefoane.</li>';
      return;
    }
    const reach = reachableWithout(map);
    for (const f of top) {
      const li = document.createElement('li');
      li.className = `fc ${f.level}`;
      const pctNow = Math.min(100, (f.now / f.capacity) * 100);
      const pctNext = Math.min(100, (f.predicted / f.capacity) * 100);
      li.innerHTML = `<div class="fc-head"><b></b><span class="fc-lvl"></span></div>
        <div class="fc-bar"><i class="now" style="width:${pctNow}%"></i><i class="next" style="width:${pctNext}%"></i></div>
        <div class="fc-nums"></div><div class="fc-why"></div><div class="fc-recs"></div>`;
      li.querySelector('b').textContent = f.label;
      li.querySelector('.fc-lvl').textContent = LEVEL_RO[f.level];
      li.querySelector('.fc-nums').textContent = `acum ${fmt(f.now)} → în ${HORIZON_MIN} min ~${fmt(f.predicted)} / ${fmt(f.capacity)} locuri`;
      li.querySelector('.fc-why').textContent = f.why ? `↳ ${f.why}` : '';
      if (f.level === 'critical' || f.level === 'high') {
        for (const r of recommend(f, { map, heat: st.heat, all: st.forecast, reachable: reach(f.nodeId) })) {
          const b = document.createElement('button');
          b.className = `rec ${r.kind}`;
          b.textContent = { divert: '🛣️ ', steward: '🧑‍🚒 ', advise: '📣 ' }[r.kind] + r.text;
          b.addEventListener('click', () => applyRec(r, f));
          li.querySelector('.fc-recs').appendChild(b);
        }
      }
      box.appendChild(li);
    }
  }
  async function applyRec(r, f) {
    if (r.kind === 'divert') ctx.applyDivert(r.edgeId, r.reason);
    if (r.kind === 'steward') {
      try { await ctx.dispatch(f.nodeId, 'security', `prev-${f.nodeId}`); ctx.toast(`✓ Echipaj trimis preventiv la ${f.label}`); }
      catch (e) { ctx.toast(`Nu am putut trimite echipaj: ${e.message}`, true); }
    }
    if (r.kind === 'advise') {
      $('adv-msg').value = r.message;
      $('adv-level').value = 'warning';
      $('adv-node').value = f.nodeId;
      $('adv-msg').focus();
      $('adv-card').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }

  // ---------- anunțuri ----------
  async function loadAdv() {
    try { st.adv = (await req('GET', '/api/advisories')).advisories; } catch { st.adv = []; }
    const box = $('adv-list');
    if (!box) return;
    box.replaceChildren();
    for (const a of st.adv) {
      const li = document.createElement('li');
      li.className = a.level;
      const t = document.createElement('span');
      t.textContent = a.message;
      const x = document.createElement('button');
      x.textContent = '✕';
      x.title = 'Retrage anunțul';
      x.addEventListener('click', async () => { await req('DELETE', `/api/advisories/${a.id}`).catch(() => {}); loadAdv(); });
      li.append(t, x);
      box.appendChild(li);
    }
  }
  async function sendAdv() {
    const message = $('adv-msg').value.trim();
    if (!message) return;
    try {
      await req('POST', '/api/advisories', { message, level: $('adv-level').value, nodeId: $('adv-node').value || undefined, ttlMin: 10 });
      $('adv-msg').value = '';
      ctx.toast('📣 Anunț trimis pe toate telefoanele');
      loadAdv();
      loadFeed();
    } catch (e) { ctx.toast(`Anunțul nu a plecat: ${e.message}`, true); }
  }

  // ---------- simulare mulțime ----------
  async function loadSim() {
    try {
      const s = await req('GET', '/api/presence/sim');
      $('sim-count').value = s.count || $('sim-count').value;
      $('sim-count-v').textContent = fmt(Number($('sim-count').value));
      $('sim-toggle').textContent = s.running ? '⏸ Oprește mulțimea' : '▶ Pornește mulțimea';
      $('sim-toggle').classList.toggle('on', s.running);
      $('sim-head').textContent = s.running && s.headliner ? `Headliner simulat acum: ${ctx.getMap()?.nodes.find((n) => n.id === s.headliner)?.label ?? s.headliner}` : '';
      st.simRunning = s.running;
    } catch { /* server fără simulator */ }
  }
  async function setSim(body) {
    try { await req('POST', '/api/presence/sim', body); await loadSim(); await loadHeat(); }
    catch (e) { ctx.toast(`Simularea: ${e.message}`, true); }
  }

  // ---------- flux live ----------
  const summary = (e) => {
    const p = e.payload ?? {};
    switch (e.type) {
      case 'route.published': return `v${p.routeVersion} · ${p.closedEdges?.length ? `închise ${p.closedEdges.join(', ')}` : 'toate deschise'}${p.reason ? ` · ${p.reason}` : ''}`;
      case 'crowd.updated': return `${fmt(p.total)} oameni · zone fierbinți: ${(p.hot ?? []).slice(0, 3).map((h) => ctx.getMap()?.nodes.find((n) => n.id === h.nodeId)?.label ?? h.nodeId).join(', ') || '–'}`;
      case 'crowd.advisory': return p.message;
      case 'responder.dispatched': return `${p.team?.label} → ${ctx.getMap()?.nodes.find((n) => n.id === p.targetNodeId)?.label ?? p.targetNodeId} · ETA ${p.etaSeconds}s`;
      case 'responder.rerouted': return `${p.team?.label}: ${p.note ?? 'traseu recalculat'}`;
      default: return e.type;
    }
  };
  async function loadFeed() {
    let all;
    try { all = await req('GET', '/dev/events'); } catch { return; }
    const box = $('feed');
    if (!box) return;
    // din crowd.updated (la câteva secunde) păstrăm doar ultimul, ca fluxul să rămână lizibil
    let seenCrowd = false;
    const recent = all.slice(-60).reverse().filter((e) => (e.type === 'crowd.updated' ? !seenCrowd && (seenCrowd = true) : true)).slice(0, 30);
    box.replaceChildren();
    for (const e of recent) {
      const li = document.createElement('li');
      if (!st.lastFeedIds.has(e.eventId) && st.lastFeedIds.size) li.className = 'fresh';
      li.innerHTML = '<span class="ic"></span><span class="tx"></span><span class="tm"></span>';
      li.querySelector('.ic').textContent = ICON[e.type] ?? '•';
      li.querySelector('.tx').textContent = summary(e);
      li.querySelector('.tm').textContent = time(e.occurredAt);
      li.title = `${e.type} · ${e.eventId}`;
      box.appendChild(li);
    }
    st.lastFeedIds = new Set(recent.map((e) => e.eventId));
  }

  // ---------- încărcare ----------
  async function loadHeat() {
    try { st.heat = await req('GET', '/api/presence/heat'); } catch { st.heat = null; }
    renderHeat();
    renderForecast();
    renderKpis();
  }
  async function loadLineup() {
    try { st.lineup = await req('GET', '/api/lineup'); } catch { st.lineup = null; }
  }

  function setWall(on) {
    st.wall = on;
    document.body.classList.toggle('wall', on);
    $('btn-wall').classList.toggle('active', on);
    window.scrollTo({ top: 0 });
    if (on) document.documentElement.requestFullscreen?.().catch(() => {});
    else if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
  }

  // ---------- legare UI ----------
  $('btn-heat').addEventListener('click', () => {
    st.showHeat = !st.showHeat;
    $('btn-heat').classList.toggle('active', st.showHeat);
    $('btn-heat').setAttribute('aria-pressed', String(st.showHeat));
    renderHeat();
  });
  $('btn-wall').addEventListener('click', () => setWall(!st.wall));
  document.addEventListener('keydown', (e) => {
    if (e.target.matches('input, textarea, select')) return;
    if (e.key === 'w' || e.key === 'W') setWall(!st.wall);
  });
  $('adv-send').addEventListener('click', sendAdv);
  $('adv-msg').addEventListener('input', () => { $('adv-count').textContent = `${$('adv-msg').value.length}/140`; });
  $('sim-count').addEventListener('input', () => { $('sim-count-v').textContent = fmt(Number($('sim-count').value)); });
  $('sim-count').addEventListener('change', () => st.simRunning && setSim({ count: Number($('sim-count').value) }));
  $('sim-toggle').addEventListener('click', () => setSim(st.simRunning ? { running: false } : { running: true, count: Number($('sim-count').value) }));

  const map = ctx.getMap();
  if (map) {
    const sel = $('adv-node');
    sel.replaceChildren(new Option('Toată lumea', ''), ...map.nodes.filter((n) => n.kind === 'location').map((n) => new Option(n.label, n.id)));
  }

  loadLineup().then(loadHeat);
  loadAdv();
  loadSim();
  loadFeed();
  setInterval(loadHeat, 2500);
  setInterval(loadFeed, 3000);
  setInterval(loadAdv, 10_000);
  setInterval(loadSim, 10_000);
  setInterval(loadLineup, 5 * 60_000);

  return { afterMapRender: renderHeat, refresh: loadHeat };
}

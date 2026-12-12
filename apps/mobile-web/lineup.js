// Pagina Lineup (EVE-08): acum live, timeline pe scene, favorite, suprapuneri, reamintiri.
import { setStatus, progress, nowPlaying, clashes, dueReminders, walkMinutes, fmtTime, fmtIn, favStore } from './lineup-core.js';

const $ = (id) => document.getElementById(id);
const BASE = window.FESTIVAL_API ?? '';
const CACHE = 'festivalos.lineup.cache';
const NOTIFIED = 'festivalos.lineup.notified';
const PX_PER_MIN = 2.2;
const favs = favStore(localStorage);

let lineup = null;
let tz = 'Europe/Bucharest';
let filterFav = false;
let walk = new Map(); // stageNodeId -> meters
let crowd = new Map(); // nodeId -> { count, level, trend } din telefoane (anonim)
let offset = 0; // serverTime - Date.now()
const now = () => Date.now() + offset;
const notified = new Set(JSON.parse(localStorage.getItem(NOTIFIED) ?? '[]'));
const params = new URLSearchParams(location.search);
// demo: ?at=21:30 sare la altă oră din seara festivalului (pentru prezentare)
const demoAt = params.get('at');

async function getJSON(path) {
  const r = await fetch(BASE + path);
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}

async function load() {
  try {
    lineup = await getJSON('/api/lineup');
    localStorage.setItem(CACHE, JSON.stringify(lineup));
  } catch {
    lineup = JSON.parse(localStorage.getItem(CACHE) ?? 'null'); // offline: ultima versiune salvată
    if (!lineup) { $('now').innerHTML = '<p class="lu-note">Lineup-ul nu e disponibil încă. Deschide pagina o dată cu internet.</p>'; return false; }
  }
  tz = lineup.timezone ?? tz;
  offset = Date.parse(lineup.serverTime) - Date.now();
  if (demoAt) {
    const first = Date.parse(lineup.sets[0].startsAt);
    const [h, m] = demoAt.split(':').map(Number);
    // găsim momentul cu ora locală h:m în fereastra festivalului
    for (let x = first - 6 * 3600e3; x < first + 30 * 3600e3; x += 60e3) {
      if (fmtTime(new Date(x).toISOString(), tz) === `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`) { offset = x - Date.now(); break; }
    }
  }
  return true;
}

async function loadWalking() {
  // de unde pleci: ?from=<nod> (harta poate trimite locul tău), altfel intrarea
  try {
    const map = await getJSON('/api/map');
    const from = params.get('from') ?? map.zones.find((z) => z.type === 'entrance')?.nodeId ?? map.nodes[0].id;
    await Promise.all(lineup.stages.map(async (st) => {
      const r = await fetch(BASE + '/api/routes/plan', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ from, to: st.nodeId }) }).then((x) => x.json());
      if (r.status === 'ok') walk.set(st.nodeId, r.meters);
    }));
  } catch { /* offline: fără timpi de mers */ }
}

const CROWD_RO = { low: 'liber', medium: 'mediu', high: 'aglomerat' };
async function loadCrowd() {
  try {
    const heat = await getJSON('/api/presence/heat');
    crowd = new Map(heat.nodes.map((n) => [n.id, n]));
  } catch { /* fără date live */ }
}
const crowdText = (nodeId) => {
  const c = crowd.get(nodeId);
  if (!c || !c.count) return '';
  const arrow = c.trend > 5 ? ' ▲' : c.trend < -5 ? ' ▼' : '';
  return `👥 ${c.count} · ${CROWD_RO[c.level]}${arrow}`;
};
const walkText = (nodeId) => (walk.has(nodeId) ? `🚶 ${walkMinutes(walk.get(nodeId))} min pe jos` : '');

function renderNow() {
  const box = $('now');
  box.replaceChildren();
  for (const { stage, live, next } of nowPlaying(lineup, now())) {
    const c = document.createElement('div');
    c.className = 'lu-card' + (live ? '' : ' idle');
    const s = live ?? next;
    c.innerHTML = `<div class="st"></div><div class="ar"></div><div class="ge"></div><div class="lu-prog"><b></b></div><div class="nx"></div><div class="walk"></div><div class="crowd"></div>`;
    c.querySelector('.st').textContent = stage.label;
    c.querySelector('.ar').textContent = live ? live.artist : next ? `Urmează: ${next.artist}` : 'Gata pe azi';
    if (live) c.querySelector('.ar').insertAdjacentHTML('beforeend', '<span class="eq" aria-hidden="true"><i></i><i></i><i></i><i></i></span>');
    c.querySelector('.ge').textContent = live ? `${live.genre ?? ''} · ${fmtTime(live.startsAt, tz)}–${fmtTime(live.endsAt, tz)}` : next ? `${fmtTime(next.startsAt, tz)} · ${fmtIn(Date.parse(next.startsAt) - now())}` : '';
    c.querySelector('.lu-prog b').style.width = live ? `${progress(live, now()) * 100}%` : '0%';
    if (!live) c.querySelector('.lu-prog').style.visibility = 'hidden';
    c.querySelector('.nx').textContent = live && next ? `Apoi ${next.artist} la ${fmtTime(next.startsAt, tz)}` : '';
    c.querySelector('.walk').textContent = walkText(stage.nodeId);
    const cr = crowd.get(stage.nodeId);
    c.querySelector('.crowd').textContent = crowdText(stage.nodeId);
    c.querySelector('.crowd').className = `crowd ${cr?.level ?? ''}`;
    if (s) c.addEventListener('click', () => openSheet(s));
    box.appendChild(c);
  }
}

function renderTimeline() {
  const box = $('timeline');
  const startMs = Math.min(...lineup.sets.map((s) => Date.parse(s.startsAt)));
  const endMs = Math.max(...lineup.sets.map((s) => Date.parse(s.endsAt)));
  const t0 = startMs - (startMs % 3600e3);
  const width = ((endMs - t0) / 60e3) * PX_PER_MIN + 20;
  const x = (ms) => ((ms - t0) / 60e3) * PX_PER_MIN;
  const fav = favs.all();
  const grid = document.createElement('div');
  grid.className = 'lu-grid';
  grid.style.width = `${width + 92}px`;
  const hours = document.createElement('div');
  hours.className = 'lu-hours';
  for (let h = t0; h <= endMs; h += 3600e3) {
    const sp = document.createElement('span');
    sp.style.left = `${x(h)}px`;
    sp.textContent = fmtTime(new Date(h).toISOString(), tz);
    hours.appendChild(sp);
  }
  grid.appendChild(hours);
  for (const st of lineup.stages) {
    const row = document.createElement('div');
    row.className = 'lu-row';
    const name = document.createElement('div');
    name.className = 'name';
    name.textContent = st.label;
    const track = document.createElement('div');
    track.className = 'lu-track';
    track.style.width = `${width}px`;
    for (const s of lineup.sets.filter((z) => z.stageNodeId === st.nodeId)) {
      const b = document.createElement('button');
      const status = setStatus(s, now());
      b.className = `lu-set ${status === 'live' ? 'live' : status === 'done' ? 'done' : ''}${fav.has(s.id) ? ' fav' : ''}${filterFav && !fav.has(s.id) ? ' dim' : ''}`;
      b.style.left = `${x(Date.parse(s.startsAt))}px`;
      b.style.width = `${Math.max(30, x(Date.parse(s.endsAt)) - x(Date.parse(s.startsAt)) - 4)}px`;
      b.innerHTML = '<b></b><small></small>';
      b.firstChild.textContent = s.artist;
      b.lastChild.textContent = `${fmtTime(s.startsAt, tz)}–${fmtTime(s.endsAt, tz)}`;
      b.addEventListener('click', () => openSheet(s));
      track.appendChild(b);
    }
    row.append(name, track);
    grid.appendChild(row);
  }
  const line = document.createElement('div');
  line.className = 'lu-nowline';
  line.id = 'nowline';
  grid.appendChild(line);
  const keep = box.scrollLeft;
  box.replaceChildren(grid);
  const nowX = x(now()) + 92;
  line.style.left = `${nowX}px`;
  line.style.display = now() < t0 || now() > endMs ? 'none' : '';
  box.scrollLeft = keep || Math.max(0, nowX - box.clientWidth / 3);
}

function renderFavs() {
  const fav = favs.all();
  $('fav-count').textContent = String(fav.size);
  const sets = lineup.sets.filter((s) => fav.has(s.id) && setStatus(s, now()) !== 'done');
  const box = $('favs');
  box.replaceChildren();
  if (!sets.length) {
    const li = document.createElement('li');
    li.innerHTML = '<span class="empty">Apasă ★ pe un set ca să-ți faci programul.</span>';
    box.appendChild(li);
  }
  for (const s of sets) {
    const li = document.createElement('li');
    const live = setStatus(s, now()) === 'live';
    li.innerHTML = '<span class="tm"></span><div><b></b><small></small></div><span class="in"></span>';
    li.querySelector('.tm').textContent = fmtTime(s.startsAt, tz);
    li.querySelector('b').textContent = s.artist;
    li.querySelector('small').textContent = `${s.stageLabel} ${walkText(s.stageNodeId) ? '· ' + walkText(s.stageNodeId) : ''}`;
    const inn = li.querySelector('.in');
    inn.textContent = live ? 'LIVE' : fmtIn(Date.parse(s.startsAt) - now());
    inn.classList.toggle('live', live);
    li.addEventListener('click', () => openSheet(s));
    box.appendChild(li);
  }
  const cl = clashes(sets);
  $('clash').classList.toggle('hidden', !cl.length);
  $('clash').textContent = cl.length
    ? `⚠️ Suprapunere: ${cl.map(([a, b]) => `${a.artist} (${a.stageLabel}) și ${b.artist} (${b.stageLabel})`).join('; ')}. Alege din timp sau împarte-vă gașca.`
    : '';
}

let current = null;
function openSheet(s) {
  current = s;
  $('sh-stage').textContent = s.stageLabel;
  $('sh-artist').textContent = s.artist;
  const st = setStatus(s, now());
  $('sh-meta').textContent = `${s.genre ?? ''} · ${fmtTime(s.startsAt, tz)}–${fmtTime(s.endsAt, tz)} · ${st === 'live' ? 'LIVE acum' : st === 'done' ? 's-a terminat' : fmtIn(Date.parse(s.startsAt) - now())}`;
  $('sh-walk').textContent = walkText(s.stageNodeId);
  $('sh-fav').textContent = favs.has(s.id) ? '★ Salvat' : '☆ Salvează';
  $('sh-go').href = `./?go=${encodeURIComponent(s.stageNodeId)}`;
  $('sheet').classList.remove('hidden');
}

let toastTimer;
function toast(text) {
  $('toast').textContent = text;
  $('toast').classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('toast').classList.add('hidden'), 6000);
}

function checkReminders() {
  const fav = favs.all();
  for (const s of dueReminders(lineup.sets.filter((x) => fav.has(x.id)), now(), notified)) {
    notified.add(s.id);
    localStorage.setItem(NOTIFIED, JSON.stringify([...notified]));
    navigator.vibrate?.([80, 60, 80]);
    toast(`🔔 ${s.artist} începe ${fmtIn(Date.parse(s.startsAt) - now())} la ${s.stageLabel}. ${walkText(s.stageNodeId)}`);
  }
}

function tick() {
  $('clock').textContent = fmtTime(new Date(now()).toISOString(), tz);
  renderNow();
  renderFavs();
  const line = $('nowline');
  if (line) renderTimeline();
  checkReminders();
}

async function main() {
  if (!(await load())) return;
  $('f-all').addEventListener('click', () => { filterFav = false; $('f-all').classList.add('active'); $('f-fav').classList.remove('active'); renderTimeline(); });
  $('f-fav').addEventListener('click', () => { filterFav = true; $('f-fav').classList.add('active'); $('f-all').classList.remove('active'); renderTimeline(); });
  $('sh-close').addEventListener('click', () => $('sheet').classList.add('hidden'));
  $('sheet').addEventListener('click', (e) => { if (e.target === $('sheet')) $('sheet').classList.add('hidden'); });
  $('sh-fav').addEventListener('click', () => {
    const on = favs.toggle(current.id);
    $('sh-fav').textContent = on ? '★ Salvat' : '☆ Salvează';
    navigator.vibrate?.(30);
    renderTimeline();
    renderFavs();
  });
  $('clock').textContent = fmtTime(new Date(now()).toISOString(), tz);
  renderNow();
  renderTimeline();
  renderFavs();
  loadWalking().then(() => { renderNow(); renderFavs(); });
  loadCrowd().then(renderNow);
  setInterval(() => loadCrowd().then(renderNow), 5000);
  setInterval(tick, 15_000);
}

main();

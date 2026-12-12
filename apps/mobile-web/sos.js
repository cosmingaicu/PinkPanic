// Pagina SOS de pe telefon (Eve). Doar formularul + statusul; API-ul e al lui Cosmin.
import { SOS_CATEGORIES, SOS_STEPS, SOS_STATUS_LABEL, validateSos, buildSosRequest, createSosClient, SosError } from './sos-client.js';

const $ = (id) => document.getElementById(id);
const KEY = 'festivalos.sos.active';
const HOLD_MS = 1000;
const client = createSosClient({ base: window.FESTIVAL_API ?? '', forceMock: window.FESTIVAL_SOS_MOCK === true });

const form = { category: null, nodeId: '', message: '', contactOk: true, notifyCrew: false };
let labels = {};
let watcher = null;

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
    const map = await fetch((window.FESTIVAL_API ?? '') + '/api/map').then((r) => r.json());
    const locs = map.nodes.filter((n) => n.kind === 'location');
    for (const n of locs) {
      labels[n.id] = n.label;
      sel.appendChild(new Option(n.label, n.id));
    }
  } catch {
    // fără hartă: lăsăm măcar câteva locuri fixe din graful demo
    for (const [id, label] of [['gate', 'Intrare'], ['info', 'Info Point'], ['stage-main', 'Scena principală'], ['food', 'Food court']]) {
      labels[id] = label;
      sel.appendChild(new Option(label, id));
    }
  }
  // harta poate trimite locul curent: sos.html?node=info
  const fromUrl = new URLSearchParams(location.search).get('node');
  if (fromUrl && labels[fromUrl]) sel.value = fromUrl;
}

function showErrors(errors) {
  for (const k of ['category', 'location', 'message']) $('err-' + k).textContent = errors[k] ?? '';
}

function readForm() {
  form.nodeId = $('where').value;
  form.message = $('message').value;
  form.contactOk = $('contact').checked;
  form.notifyCrew = $('crew').checked;
  form.locationLabel = labels[form.nodeId];
}

async function submit() {
  readForm();
  const errors = validateSos(form);
  showErrors(errors);
  $('err-send').textContent = '';
  if (Object.keys(errors).length) {
    navigator.vibrate?.(80);
    return;
  }
  // același clientRequestId la reîncercare -> Cosmin nu creează dublură
  form.clientRequestId ??= `sos-${crypto.randomUUID()}`;
  const request = buildSosRequest(form);
  $('send').disabled = true;
  $('send-text').textContent = SOS_STATUS_LABEL.sending;
  try {
    const out = await client.send(request);
    navigator.vibrate?.([60, 40, 60]);
    const active = { ...out, request };
    localStorage.setItem(KEY, JSON.stringify(active));
    showStatus(active);
  } catch (err) {
    const text = err instanceof SosError && err.kind === 'network'
      ? 'Nu am putut trimite SOS-ul: nu ai conexiune. Încearcă din nou sau mergi la cel mai apropiat steward. Urgență: 112.'
      : `Nu am putut trimite SOS-ul: ${err.message}`;
    $('err-send').textContent = text;
    $('send').disabled = false;
    $('send-text').textContent = 'Ține apăsat ca să reîncerci';
  }
}

// buton „ține apăsat” (anti-trimitere accidentală)
function setupHold() {
  const btn = $('send');
  let timer = null;
  const start = (e) => {
    if (btn.disabled || timer) return;
    e.preventDefault();
    if (e.pointerId !== undefined) btn.setPointerCapture?.(e.pointerId); // degetul poate aluneca puțin
    btn.classList.add('holding');
    timer = setTimeout(() => { timer = null; btn.classList.remove('holding'); submit(); }, HOLD_MS);
  };
  const cancel = () => {
    if (!timer) return;
    clearTimeout(timer);
    timer = null;
    btn.classList.remove('holding');
  };
  btn.addEventListener('pointerdown', start);
  for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) btn.addEventListener(ev, cancel);
  btn.addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) start(e); });
  btn.addEventListener('keyup', (e) => { if (e.key === 'Enter' || e.key === ' ') cancel(); });
  btn.addEventListener('contextmenu', (e) => e.preventDefault());
}

// ---------- status ----------
function renderRecord(active) {
  const r = active.record;
  const idx = SOS_STEPS.indexOf(r.status);
  $('status-title').textContent = SOS_STATUS_LABEL[r.status] ?? r.status;
  $('status-note').textContent = r.note ?? (r.status === 'new' ? 'Rămâi pe loc dacă poți. Ține telefonul la tine.' : '');
  $('pulse').classList.toggle('done', r.status === 'resolved');
  const steps = $('steps');
  steps.replaceChildren();
  SOS_STEPS.forEach((s, i) => {
    const li = document.createElement('li');
    li.className = idx < 0 ? '' : i < idx ? 'done' : i === idx ? 'current' : '';
    li.textContent = SOS_STATUS_LABEL[s];
    if (s === 'assigned' && r.assignedTeam && i <= idx) {
      const sm = document.createElement('small');
      sm.textContent = r.assignedTeam;
      li.appendChild(sm);
    }
    steps.appendChild(li);
  });
  $('sos-id').textContent = r.id;
  $('sos-cat').textContent = SOS_CATEGORIES[r.category]?.label ?? r.category;
  $('sos-where').textContent = active.request?.location?.label ?? active.request?.location?.nodeId ?? '–';
}

function showStatus(active) {
  $('sos-form').classList.add('hidden');
  $('sos-status').classList.remove('hidden');
  const mode = $('mode');
  mode.classList.remove('hidden', 'api', 'mock');
  mode.classList.add(active.mode);
  mode.textContent = active.mode === 'api' ? 'LIVE' : 'MOD DEMO';
  $('demo-warn').classList.toggle('hidden', active.mode !== 'mock');
  renderRecord(active);
  watcher?.stop();
  watcher = client.watch(active, (record) => {
    active.record = record;
    localStorage.setItem(KEY, JSON.stringify(active));
    navigator.vibrate?.(40);
    renderRecord(active);
  }, { wsUrl: window.FESTIVAL_WS_URL, WebSocketCtor: window.WebSocket });
  window.scrollTo({ top: 0 });
}

function resetForm() {
  watcher?.stop();
  localStorage.removeItem(KEY);
  delete form.clientRequestId;
  $('sos-status').classList.add('hidden');
  $('sos-form').classList.remove('hidden');
  $('mode').classList.add('hidden');
  $('send').disabled = false;
  $('send-text').textContent = 'Ține apăsat ca să trimiți SOS';
  $('message').value = '';
  $('count').textContent = '0';
}

async function main() {
  renderCats();
  setupHold();
  $('message').addEventListener('input', () => { $('count').textContent = String($('message').value.length); });
  $('new').addEventListener('click', resetForm);
  await loadPlaces();
  const saved = localStorage.getItem(KEY);
  if (saved) {
    try {
      const active = JSON.parse(saved);
      if (active.record.status !== 'resolved' && active.record.status !== 'cancelled') showStatus(active);
    } catch { localStorage.removeItem(KEY); }
  }
}

main();

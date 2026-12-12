// 😇 Alertă SOS pentru îngeri, oriunde în aplicație (pe hartă, în lineup...).
// Dacă contul tău e marcat ca înger, telefonul verifică la 4 s SOS-urile deschise și, la unul nou,
// îți arată un ecran roșu cu sunet + vibrație: „Preia” te duce pe telefonul de echipaj (echipaj.html).
const BASE = window.FESTIVAL_API ?? '';
const ACCT_KEY = 'festivalos.account.v1';
const CREW_KEY = 'festivalos.crew';
const SEEN_KEY = 'festivalos.angel.seen';
const CAT = { medical: '🩺 Urgență medicală', security: '🛡️ Cineva se simte în pericol', lost: '🧭 Persoană pierdută', other: '💬 Cere ajutor' };

let me = null;
let timer = null;
let shown = null;
const seen = new Set((() => { try { return JSON.parse(sessionStorage.getItem(SEEN_KEY) ?? '[]'); } catch { return []; } })());
const saveSeen = () => sessionStorage.setItem(SEEN_KEY, JSON.stringify([...seen].slice(-50)));

function beep() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    [0, 0.35, 0.7].forEach((t) => {
      const o = ctx.createOscillator(); const g = ctx.createGain();
      o.frequency.value = 880; g.gain.value = 0.25;
      o.connect(g).connect(ctx.destination); o.start(ctx.currentTime + t); o.stop(ctx.currentTime + t + 0.22);
    });
  } catch { /* fără sunet */ }
}

function overlay(sos) {
  shown = sos.id;
  document.getElementById('angel-alert')?.remove();
  const el = document.createElement('div');
  el.id = 'angel-alert';
  el.setAttribute('role', 'alertdialog');
  el.style.cssText = 'position:fixed;inset:0;z-index:99999;background:rgba(120,0,24,.94);color:#fff;display:grid;place-items:center;padding:24px;text-align:center;font-family:system-ui,sans-serif';
  el.innerHTML = `<div style="max-width:420px;display:grid;gap:14px">
    <div style="font-size:64px">🚨</div>
    <div style="font-size:13px;letter-spacing:.12em;font-weight:800;opacity:.85">SOS · EȘTI ÎNGER (${me.teamLabel})</div>
    <h2 style="margin:0;font-size:26px" id="aa-title"></h2>
    <p style="margin:0;font-size:18px" id="aa-where"></p>
    <p style="margin:0;font-size:16px;opacity:.9" id="aa-msg"></p>
    <button id="aa-go" style="margin-top:8px;border:0;border-radius:999px;padding:16px 20px;font-size:18px;font-weight:900;background:#fff;color:#b0002a">🚑 Preia și du-mă acolo</button>
    <button id="aa-later" style="border:1px solid #fff8;border-radius:999px;padding:10px;font-size:15px;background:transparent;color:#fff">Nu pot acum</button>
  </div>`;
  document.body.appendChild(el);
  el.querySelector('#aa-title').textContent = CAT[sos.category] ?? 'Cineva cere ajutor';
  el.querySelector('#aa-where').textContent = `📍 ${sos.location?.label ?? sos.location?.nodeId ?? 'locație pe hartă'}`;
  el.querySelector('#aa-msg').textContent = sos.message ? `„${sos.message}”` : '';
  // 🎥 alertă din cameră: îngerul vede clipul de 3 s înainte să plece
  fetch(`${BASE}/api/cameras/links`).then((r) => (r.ok ? r.json() : {})).then((links) => {
    const inc = links?.[sos.id];
    if (!inc || !document.getElementById('angel-alert')) return;
    const slot = document.createElement('div');
    el.querySelector('#aa-msg').after(slot);
    import('./cam-clip.js').then(({ mountCamClip }) => mountCamClip(slot, inc, { height: 190 }));
  }).catch(() => {});
  el.querySelector('#aa-go').addEventListener('click', () => {
    localStorage.setItem(CREW_KEY, JSON.stringify({ token: me.crewToken, teamId: me.teamId }));
    location.href = `./echipaj.html#sos=${encodeURIComponent(sos.id)}`;
  });
  el.querySelector('#aa-later').addEventListener('click', () => { seen.add(sos.id); saveSeen(); el.remove(); shown = null; });
  navigator.vibrate?.([400, 150, 400, 150, 400]);
  beep();
}

// 😇 pastila mereu vizibilă pe telefonul îngerului: vezi imediat dacă ești conectat
function pill(text, ok) {
  let el = document.getElementById('angel-pill');
  if (!el) {
    el = document.createElement('a');
    el.id = 'angel-pill';
    el.href = './inger.html';
    el.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);top:calc(env(safe-area-inset-top,0px) + 4px);z-index:9999;padding:4px 12px;border-radius:999px;font:700 12px system-ui,sans-serif;text-decoration:none;color:#fff;box-shadow:0 2px 10px #0008;pointer-events:auto';
    document.body.appendChild(el);
  }
  el.textContent = text;
  el.style.background = ok ? '#0f7a45' : '#a3122f';
}

async function poll() {
  if (!me) return;
  try {
    const acc = JSON.parse(localStorage.getItem(ACCT_KEY) ?? 'null');
    const hb = await fetch(BASE + '/api/angels/heartbeat', { method: 'POST', headers: { 'x-account-token': acc?.token ?? '' } });
    if (hb.status === 401 || hb.status === 403) { pill('😇 Nu mai ești înger / intră din nou în cont', false); return; }
  } catch { pill('😇 Fără legătură cu serverul, reîncerc…', false); return; }
  pill(`😇 Înger conectat · aștept SOS · ${new Date().toLocaleTimeString('ro-RO', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}`, true);
  try {
    const r = await fetch(BASE + '/api/sos-crew/ping', {
      method: 'POST',
      headers: { authorization: `Bearer ${me.crewToken}`, 'content-type': 'application/json' },
      body: JSON.stringify({ teamId: me.teamId }),
    });
    if (!r.ok) return;
    const { sos = [] } = await r.json();
    const open = sos.filter((s) => (s.status === 'new' || s.status === 'acknowledged' || s.assignedTeam === me.teamId) && !seen.has(s.id));
    if (shown && !sos.some((s) => s.id === shown)) { document.getElementById('angel-alert')?.remove(); shown = null; }
    const next = open[open.length - 1];
    if (next && next.id !== shown) overlay(next);
  } catch { /* fără rețea: încerc data viitoare */ }
}

// Verifică din nou la 10 s: contul poate fi făcut înger (sau te poți loga) după ce ai deschis aplicația.
async function checkAngel() {
  let acc = null;
  try { acc = JSON.parse(localStorage.getItem(ACCT_KEY) ?? 'null'); } catch {}
  if (!acc?.token) { me = null; return; }
  try {
    const r = await fetch(BASE + '/api/angels/me', { headers: { 'x-account-token': acc.token } });
    if (r.status === 401 || r.status === 403) { me = null; document.getElementById('angel-pill')?.remove(); return; }
    if (!r.ok) return;
    const was = me;
    me = await r.json();
    if (!was) poll();
  } catch { /* fără rețea: păstrăm ce știm */ }
}

// ---------- 👥 SOS de la un prieten din gașcă (oricine e într-o gașcă, nu doar îngerii) ----------
const crewSeen = new Set((() => { try { return JSON.parse(sessionStorage.getItem('festivalos.crewsos.seen') ?? '[]'); } catch { return []; } })());
let crewShown = null;
function crewOverlay(a) {
  crewShown = a.sosId;
  document.getElementById('crew-alert')?.remove();
  const el = document.createElement('div');
  el.id = 'crew-alert';
  el.setAttribute('role', 'alertdialog');
  el.style.cssText = 'position:fixed;inset:0;z-index:99998;background:rgba(60,10,110,.95);color:#fff;display:grid;place-items:center;padding:24px;text-align:center;font-family:system-ui,sans-serif';
  el.innerHTML = `<div style="max-width:420px;display:grid;gap:14px">
    <div style="font-size:64px">🆘</div>
    <div style="font-size:13px;letter-spacing:.12em;font-weight:800;opacity:.85">PRIETEN DIN GAȘCĂ</div>
    <h2 style="margin:0;font-size:26px" id="ca-title"></h2>
    <p style="margin:0;font-size:18px" id="ca-where"></p>
    <p style="margin:0;font-size:16px;opacity:.9" id="ca-msg"></p>
    <p style="margin:0;font-size:13px;opacity:.75">Echipajul festivalului a primit și el alerta.</p>
    <button id="ca-go" style="margin-top:8px;border:0;border-radius:999px;padding:16px 20px;font-size:18px;font-weight:900;background:#fff;color:#4b1490">🧭 Du-mă la el/ea</button>
    <button id="ca-ok" style="border:1px solid #fff8;border-radius:999px;padding:10px;font-size:15px;background:transparent;color:#fff">Am văzut</button>
  </div>`;
  document.body.appendChild(el);
  el.querySelector('#ca-title').textContent = `${a.name} cere ajutor · ${CAT[a.category] ?? ''}`;
  el.querySelector('#ca-where').textContent = `📍 ${a.label ?? a.nodeId ?? 'pe hartă'}`;
  el.querySelector('#ca-msg').textContent = a.message ? `„${a.message}”` : '';
  const done = () => { crewSeen.add(a.sosId); sessionStorage.setItem('festivalos.crewsos.seen', JSON.stringify([...crewSeen].slice(-50))); el.remove(); crewShown = null; };
  el.querySelector('#ca-go').addEventListener('click', () => {
    done();
    if (a.nodeId) location.href = `./?go=${encodeURIComponent(a.nodeId)}`;
  });
  el.querySelector('#ca-ok').addEventListener('click', done);
  navigator.vibrate?.([300, 120, 300, 120, 300]);
  beep();
}
async function pollCrew() {
  let crew = null;
  try { crew = JSON.parse(localStorage.getItem('festivalos.crew.v1') ?? 'null'); } catch {}
  if (!crew?.code) return;
  const myId = localStorage.getItem('festivalos.crewid.v1');
  try {
    const r = await fetch(`${BASE}/api/crew-sos/${encodeURIComponent(crew.code)}`);
    if (!r.ok) return;
    const { alerts = [] } = await r.json();
    if (crewShown && !alerts.some((a) => a.sosId === crewShown)) { document.getElementById('crew-alert')?.remove(); crewShown = null; }
    const next = alerts.filter((a) => a.fromId !== myId && !crewSeen.has(a.sosId)).pop();
    if (next && next.sosId !== crewShown && !document.getElementById('angel-alert')) crewOverlay(next);
  } catch { /* fără rețea */ }
}

export function startAngelAlerts() {
  if (/echipaj\.html|inger\.html|sos\.html/.test(location.pathname)) return; // acolo alertele le are pagina
  pollCrew();
  setInterval(pollCrew, 4000);
  checkAngel();
  setInterval(checkAngel, 10_000);
  clearInterval(timer);
  timer = setInterval(poll, 4000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { checkAngel(); poll(); } });
  window.addEventListener('focus', poll);
  window.addEventListener('storage', (e) => { if (e.key === ACCT_KEY) checkAngel(); });
}

startAngelAlerts();

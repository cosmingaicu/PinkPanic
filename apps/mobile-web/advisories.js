// Anunțurile organizatorului pe telefon (crowd.advisory). Un singur <script type="module">.
// Fără WebSocket citim GET /api/advisories la 10 s; cu WS-ul Anei se poate asculta și evenimentul.
const BASE = window.FESTIVAL_API ?? '';
const SEEN = 'festivalos.adv.dismissed';
const dismissed = new Set(JSON.parse(localStorage.getItem(SEEN) ?? '[]'));
let box;

function ensureBox() {
  if (box) return box;
  box = document.createElement('div');
  box.setAttribute('role', 'status');
  Object.assign(box.style, { position: 'fixed', left: '10px', right: '10px', top: 'calc(10px + env(safe-area-inset-top))', zIndex: 90, display: 'grid', gap: '6px', pointerEvents: 'none' });
  document.body.appendChild(box);
  return box;
}

function show(a) {
  const el = document.createElement('div');
  const warn = a.level === 'warning';
  Object.assign(el.style, {
    pointerEvents: 'auto', display: 'flex', gap: '10px', alignItems: 'flex-start', padding: '12px 14px', borderRadius: '14px',
    background: warn ? '#3a2a00' : '#10263a', color: warn ? '#ffd27a' : '#bfe6ff', border: `1px solid ${warn ? '#ffb547' : '#4cc9f0'}`,
    boxShadow: '0 10px 30px rgba(0,0,0,.45)', fontFamily: 'system-ui, sans-serif', fontSize: '14px', fontWeight: 600, maxWidth: '520px', margin: '0 auto', width: '100%',
    animation: 'none', transform: 'translateY(-8px)', opacity: '0', transition: 'transform .25s, opacity .25s',
  });
  el.innerHTML = `<span style="font-size:18px">📣</span><div style="flex:1"><div style="font-size:11px;opacity:.75;letter-spacing:.5px;text-transform:uppercase">Anunț organizator</div><div class="t"></div></div><button aria-label="Închide" style="background:none;border:0;color:inherit;font-size:18px;cursor:pointer">✕</button>`;
  el.querySelector('.t').textContent = a.message;
  el.querySelector('button').addEventListener('click', () => {
    dismissed.add(a.id);
    localStorage.setItem(SEEN, JSON.stringify([...dismissed].slice(-50)));
    el.remove();
  });
  el.dataset.id = a.id;
  ensureBox().appendChild(el);
  requestAnimationFrame(() => { el.style.transform = 'none'; el.style.opacity = '1'; });
  navigator.vibrate?.([60, 40, 60]);
}

async function poll() {
  try {
    const { advisories } = await fetch(BASE + '/api/advisories').then((r) => r.json());
    const ids = new Set(advisories.map((a) => a.id));
    for (const el of [...(box?.children ?? [])]) if (!ids.has(el.dataset.id)) el.remove(); // retrase / expirate
    // arătăm doar cel mai nou anunț (nu acoperim tot ecranul)
    const latest = advisories.find((a) => !dismissed.has(a.id));
    if (latest && !box?.querySelector(`[data-id="${latest.id}"]`)) {
      box?.replaceChildren();
      show(latest);
    }
  } catch { /* offline */ }
}

poll();
setInterval(poll, 10_000);

// Inbox SOS în panoul operator: SOS-uri reale din /api/sos (Ana), venite din
// 📱 aplicație (sos.html) sau 📷 camere (Cosmin: POST /api/sos cu reporterId „cam-…”).
// Operatorul preia, trimite echipaj (serverul pornește echipajul pe hartă) și închide.
// Logica pură e exportată pentru teste.

export const CATEGORY = {
  medical: { icon: '🩺', label: 'Medical' },
  security: { icon: '🛡️', label: 'Siguranță' },
  lost: { icon: '🧭', label: 'Pierdut' },
  other: { icon: '❗', label: 'Altceva' },
};
export const STATUS_RO = {
  new: 'NOU', acknowledged: 'preluat', assigned: 'echipaj pe drum', on_scene: 'echipaj la fața locului',
};

/** De unde vine SOS-ul: 📷 cameră (reporterId cam-…) sau 📱 aplicație. */
export function sosSource(item) {
  const rid = String(item?.reporterId ?? '');
  const msg = String(item?.message ?? '');
  if (rid.startsWith('cam-') || msg.startsWith('📷')) return { kind: 'camera', icon: '📷', label: 'Cameră' };
  return { kind: 'app', icon: '📱', label: 'Aplicație' };
}

/** Combină listele primite pe echipaje (fiecare vede doar ce e liber + ce e al lui), fără dubluri, cele noi primele. */
export function mergeInbox(lists) {
  const by = new Map();
  for (const list of lists) for (const s of list ?? []) if (s?.id) by.set(s.id, { ...by.get(s.id), ...s });
  const rank = { new: 0, acknowledged: 1, assigned: 2, on_scene: 3 };
  return [...by.values()].sort((a, b) => (rank[a.status] ?? 9) - (rank[b.status] ?? 9) || Date.parse(b.createdAt) - Date.parse(a.createdAt));
}

/** Butoanele valabile pentru un status (aceleași tranziții ca serverul Anei). */
export function actionsFor(status) {
  if (status === 'new') return ['acknowledged', 'assigned', 'cancelled'];
  if (status === 'acknowledged') return ['assigned', 'cancelled'];
  if (status === 'assigned') return ['on_scene', 'resolved'];
  if (status === 'on_scene') return ['resolved'];
  return [];
}
const ACTION_RO = { acknowledged: '✋ Preia', assigned: '🚑 Trimite echipaj', on_scene: '📍 A ajuns', resolved: '✅ Rezolvat', cancelled: '✖ Fals' };

/** Corpul unei alerte de cameră pentru POST /api/sos (același format îl folosește Cosmin). */
export function cameraSosRequest({ cameraId, nodeId, label, category = 'medical', what = 'persoană căzută', now = Date.now() }) {
  return {
    clientRequestId: `cam-${cameraId}-${now}`,
    category,
    message: `📷 Camera ${cameraId}: ${what} (detecție automată)`.slice(0, 280),
    location: { nodeId, label },
    contactOk: false,
    reporterId: `cam-${cameraId}`,
    simulated: true,
  };
}

export function initSosInbox(ctx) {
  // ctx: { req(method, path, body), getMap, getTeams, label(nodeId), beep, toast, onChange }
  const $ = (id) => document.getElementById(id);
  const box = $('inbox');
  if (!box) return { stop() {} };
  let items = [];
  let known = null;
  let available = true;

  const ago = (iso) => {
    const s = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 1000));
    return s < 60 ? `acum ${s}s` : `acum ${Math.round(s / 60)} min`;
  };

  function render() {
    box.replaceChildren();
    $('inbox-count').textContent = items.length ? String(items.length) : '';
    if (!available) {
      box.innerHTML = '<li class="muted">API SOS indisponibil pe acest server. Pornește <code>npm run dev:full</code>.</li>';
      return;
    }
    if (!items.length) {
      box.innerHTML = '<li class="muted">Niciun SOS deschis. Vin aici din aplicație 📱 și din camere 📷.</li>';
      return;
    }
    for (const s of items) {
      const src = sosSource(s);
      const cat = CATEGORY[s.category] ?? CATEGORY.other;
      const li = document.createElement('li');
      li.className = `sx ${src.kind} st-${s.status}`;
      li.innerHTML = `<div class="sx-top"><span class="sx-src" title="${src.label}">${src.icon}</span>
        <b></b><span class="sx-st"></span></div><p class="sx-msg"></p><small class="sx-meta"></small><div class="sx-act"></div>`;
      li.querySelector('b').textContent = `${cat.icon} ${cat.label} · ${s.location?.label ?? ctx.label(s.location?.nodeId) ?? '?'}`;
      li.querySelector('.sx-st').textContent = STATUS_RO[s.status] ?? s.status;
      const msg = s.message?.trim() || (src.kind === 'app' ? 'Am nevoie de ajutor' : '');
      li.querySelector('.sx-msg').textContent = msg ? `„${msg}”` : '';
      li.querySelector('.sx-meta').textContent = `${src.label} · ${ago(s.createdAt)}${s.assignedTeam ? ' · ' + s.assignedTeam : ''}${s.contactOk ? ' · acceptă contact' : ''}`;
      const act = li.querySelector('.sx-act');
      for (const a of actionsFor(s.status)) {
        const b = document.createElement('button');
        b.className = `btn small-btn sx-${a}`;
        b.textContent = ACTION_RO[a];
        b.addEventListener('click', () => setStatus(s, a));
        act.appendChild(b);
      }
      box.appendChild(li);
    }
  }

  async function setStatus(s, status) {
    try {
      await ctx.req('PATCH', `/api/sos/${encodeURIComponent(s.id)}`, { status, by: 'operator' });
      if (status === 'assigned') ctx.toast(`🚑 Echipaj trimis la ${s.location?.label ?? ctx.label(s.location?.nodeId)}`);
      await poll();
      ctx.onChange?.();
    } catch (err) {
      ctx.toast(`Nu am putut schimba starea: ${err.message}`, true);
    }
  }

  async function poll() {
    const teams = ctx.getTeams();
    if (!teams.length) return;
    try {
      const lists = await Promise.all(teams.map((t) => ctx.req('POST', '/api/sos-crew/ping', { teamId: t.id }).then((r) => r.sos)));
      available = true;
      items = mergeInbox(lists);
    } catch (err) {
      if (/404|Cannot POST/.test(String(err.message))) available = false;
      render();
      return;
    }
    const ids = new Set(items.map((s) => s.id));
    if (known) {
      for (const s of items.filter((x) => !known.has(x.id))) {
        const src = sosSource(s);
        ctx.beep();
        ctx.toast(`${src.icon} SOS nou din ${src.label.toLowerCase()} · ${s.location?.label ?? ctx.label(s.location?.nodeId)}`, true);
        const card = $('inbox-card');
        card.classList.remove('flash'); void card.offsetWidth; card.classList.add('flash');
      }
    }
    known = ids;
    render();
  }

  async function simulateCamera() {
    const nodeId = $('cam-where').value;
    const [category, what] = $('cam-what').value.split('|');
    const body = cameraSosRequest({ cameraId: `C${String($('cam-where').selectedIndex + 1).padStart(2, '0')}`, nodeId, label: ctx.label(nodeId), category, what });
    try {
      await ctx.req('POST', '/api/sos', body);
      await poll();
    } catch (err) {
      ctx.toast(`Camera nu a putut trimite: ${err.message}`, true);
    }
  }

  const sel = $('cam-where');
  const locs = ctx.getMap().nodes.filter((n) => n.kind === 'location');
  sel.replaceChildren(...locs.map((n) => new Option(n.label, n.id)));
  sel.value = locs.some((n) => n.id === 'stage-main') ? 'stage-main' : locs[0]?.id;
  $('btn-cam-sos').addEventListener('click', simulateCamera);
  $('inbox-clean')?.addEventListener('click', async () => {
    let n = 0;
    for (let round = 0; round < 8 && items.length; round++) { // serverul dă max 5 pe echipaj: repetăm
      for (const s of items) {
        const status = s.status === 'assigned' || s.status === 'on_scene' ? 'resolved' : 'cancelled';
        await ctx.req('PATCH', `/api/sos/${encodeURIComponent(s.id)}`, { status, by: 'operator' }).then(() => n++).catch(() => {});
      }
      await poll();
    }
    ctx.toast(`🧹 Am închis ${n} SOS-uri. Îngerii pornesc de la zero.`);
    await poll();
    ctx.onChange?.();
  });

  render();
  poll();
  const timer = setInterval(poll, 2000);
  return { poll, stop: () => clearInterval(timer) };
}

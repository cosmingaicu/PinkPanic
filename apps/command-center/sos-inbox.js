// Inbox SOS în panoul operator: SOS-uri reale din /api/sos (Ana), venite din
// 📱 aplicație (sos.html) sau 📷 camere (Cosmin: POST /api/sos cu reporterId „cam-…”).
// Operatorul preia, trimite echipaj (serverul pornește echipajul pe hartă) și închide.
// Logica pură e exportată pentru teste.
// cam-clip.js e servit la /cam-clip.js (din apps/mobile-web): îl încărcăm doar în browser, la nevoie.
const mountCamClip = (host, inc) => import(new URL('../cam-clip.js', import.meta.url).href).then((m) => m.mountCamClip(host, inc)).catch(() => {});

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
  if (rid.startsWith('fall-') || msg.startsWith('📳')) return { kind: 'sensor', icon: '📳', label: 'Senzor cădere' };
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

/**
 * Cel mai apropiat echipaj liber pentru un SOS: întâi echipele cu un 😇 înger conectat (oameni reali),
 * apoi echipajele simulate; în fiecare grup, cel mai aproape (1 unitate de hartă ≈ 6 m).
 */
export function nearestCrew(teams, angels, target, category) {
  if (!target) return null;
  const online = new Map();
  for (const a of angels ?? []) if (a.online && !online.has(a.teamId)) online.set(a.teamId, a);
  const kindOk = { medical: ['medical'], security: ['security'], lost: ['steward'], other: ['steward', 'medical', 'security'] }[category] ?? [];
  const free = (teams ?? []).filter((t) => (t.status ?? 'available') === 'available' && t.position);
  const scored = free.map((t) => {
    const d = Math.hypot(t.position.x - target.x, t.position.y - target.y) * 6;
    const angel = online.get(t.id) ?? null;
    return { team: t, angel, meters: Math.round(d), rank: (angel ? 0 : 2) + (kindOk.includes(t.kind) ? 0 : 1) };
  });
  scored.sort((a, b) => a.rank - b.rank || a.meters - b.meters);
  return scored[0] ?? null;
}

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
  let angels = [];
  let camLinks = {};
  const clips = new Map();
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
      box.innerHTML = '<li class="muted">Niciun SOS deschis. Vin aici din aplicație 📱, camere 📷 și senzori de cădere 📳.</li>';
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
      const inc = camLinks[s.id];
      if (inc) {
        // 🎥 clipul din cameră; îl păstrăm între randări ca să nu se reîncarce la 2 s
        let clip = clips.get(inc);
        if (!clip) {
          clip = document.createElement('div');
          clip.className = 'sx-clip';
          mountCamClip(clip, inc);
          clips.set(inc, clip);
        }
        li.insertBefore(clip, act);
      }
      const taker = s.assignedTeam && angels.find((a) => a.teamId === s.assignedTeam);
      if (taker) li.querySelector('.sx-meta').textContent += ` · 😇 ${taker.name ?? taker.email}`;
      if (s.status === 'new' || s.status === 'acknowledged') {
        const node = ctx.getMap().nodes.find((n) => n.id === s.location?.nodeId);
        const best = nearestCrew(ctx.getTeams(), angels, node, s.category);
        if (best) {
          const go = document.createElement('button');
          go.className = 'btn sx-send';
          go.textContent = best.angel
            ? `🚑 Trimite pe ${best.angel.name ?? best.angel.email.split('@')[0]} · ${best.team.label} · ~${best.meters} m`
            : `🚑 Trimite ${best.team.label} · ~${best.meters} m (simulat)`;
          go.addEventListener('click', () => setStatus(s, 'assigned', best));
          act.appendChild(go);
        }
        const wait = document.createElement('small');
        wait.className = 'sx-wait';
        const n = angels.filter((a) => a.online).length;
        wait.textContent = n ? `sau așteaptă: ${n} ${n === 1 ? 'înger vede' : 'îngeri văd'} alerta în aplicație și o pot prelua` : 'niciun înger conectat acum';
        act.appendChild(wait);
      }
      for (const a of actionsFor(s.status).filter((x) => x !== 'assigned')) {
        const b = document.createElement('button');
        b.className = `btn small-btn sx-${a}`;
        b.textContent = ACTION_RO[a];
        b.addEventListener('click', () => setStatus(s, a));
        act.appendChild(b);
      }
      box.appendChild(li);
    }
  }

  async function setStatus(s, status, best) {
    try {
      await ctx.req('PATCH', `/api/sos/${encodeURIComponent(s.id)}`, { status, by: 'operator', ...(best ? { teamId: best.team.id } : {}) });
      if (status === 'assigned') ctx.toast(best?.angel
        ? `🚑 ${best.angel.name ?? best.angel.email} (${best.team.label}) primește alerta și pleacă spre ${s.location?.label ?? ctx.label(s.location?.nodeId)}`
        : `🚑 ${best?.team.label ?? 'Echipaj'} trimis la ${s.location?.label ?? ctx.label(s.location?.nodeId)}`);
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
      const [lists, ang, links] = await Promise.all([
        Promise.all(teams.map((t) => ctx.req('POST', '/api/sos-crew/ping', { teamId: t.id }).then((r) => r.sos))),
        ctx.req('GET', '/api/angels').then((r) => r.angels).catch(() => []),
        ctx.req('GET', '/api/cameras/links').catch(() => ({})),
      ]);
      angels = ang; camLinks = links;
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

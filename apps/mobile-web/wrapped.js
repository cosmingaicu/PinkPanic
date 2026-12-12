// 🎁 Festival Wrapped: noaptea ta, spusă ca poveste (ca Spotify Wrapped / Instagram Stories).
// openWrapped({ graph, members, meId, live, lineup, stays, demo }) construiește ecranul și îl arată.
import { computeWrapped } from './wrapped-core.js';

const SLIDE_MS = 6500;
const fmtDur = (mins) => {
  const h = Math.floor(mins / 60), m = Math.round(mins % 60);
  return h ? `${h} h${m ? ` ${m} min` : ''}` : `${m} min`;
};
const fmtTime = (ms, tz = 'Europe/Bucharest') => new Intl.DateTimeFormat('ro-RO', { timeZone: tz, hour: '2-digit', minute: '2-digit' }).format(ms);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

function miniMap(graph, path) {
  const by = Object.fromEntries(graph.nodes.map((n) => [n.id, n]));
  const edges = graph.edges.map((e) => `<line x1="${by[e.from].x}" y1="${by[e.from].y}" x2="${by[e.to].x}" y2="${by[e.to].y}" />`).join('');
  const pts = path.map((id) => by[id]).filter(Boolean).map((n) => `${n.x},${n.y}`).join(' ');
  const end = by[path.at(-1)], start = by[path[0]];
  return `<svg class="wr-map" viewBox="0 6 100 92" aria-hidden="true">
    <g class="wr-edges">${edges}</g>
    <polyline class="wr-path" points="${pts}" pathLength="1000" />
    ${start ? `<circle class="wr-start" cx="${start.x}" cy="${start.y}" r="2.2" />` : ''}
    ${end ? `<circle class="wr-end" cx="${end.x}" cy="${end.y}" r="2.6" />` : ''}
  </svg>`;
}

function bars(items, max) {
  return `<div class="wr-bars">${items
    .map((s, i) => `<div class="wr-bar" style="--w:${Math.max(8, (s.mins / max) * 100)}%;--d:${0.3 + i * 0.15}s"><span>${esc(s.label.replace(' · Pink', ''))}</span><b>${fmtDur(s.mins)}</b></div>`)
    .join('')}</div>`;
}

function slides(w, ctx) {
  const tz = ctx.lineup?.timezone ?? 'Europe/Bucharest';
  const out = [];
  out.push({
    bg: 'linear-gradient(160deg,#ff4fa3,#7b2cff 60%,#1b0f3a)',
    html: `<div class="wr-kicker">PINK PANIC · ${new Intl.DateTimeFormat('ro-RO', { day: 'numeric', month: 'long', timeZone: tz }).format(w.start || Date.now())}</div>
      <div class="wr-giant">🎁</div>
      <h1>Festival<br/>Wrapped</h1>
      <p class="wr-sub">Noaptea ta, în ${ctx.count} povești.${ctx.demo ? '<br/><small>(noapte demo, din lineup-ul real)</small>' : ''}</p>`,
  });
  out.push({
    bg: 'linear-gradient(160deg,#00c2ff,#3a2cff 65%,#140b33)',
    html: `<div class="wr-kicker">AI MERS</div>
      <div class="wr-big"><span data-count="${w.km}" data-dec="1">0</span><small> km</small></div>
      <p class="wr-sub">≈ <b data-count="${w.steps}">0</b> pași prin festival</p>
      ${miniMap(ctx.graph, w.path)}`,
  });
  if (w.topStage) {
    out.push({
      bg: 'linear-gradient(160deg,#ff6a3d,#ff2f7a 55%,#2a0b2e)',
      html: `<div class="wr-kicker">SCENA TA</div>
        <h2>${esc(w.topStage.label)}</h2>
        <div class="wr-big wr-dur"><span>${fmtDur(w.topStage.mins)}</span></div>
        ${bars(w.stages.slice(0, 4), w.stages[0].mins)}`,
    });
  }
  if (w.topArtist) {
    out.push({
      bg: 'linear-gradient(160deg,#b14bff,#ff4fa3 60%,#24082e)',
      html: `<div class="wr-kicker">ARTISTUL NOPȚII TALE</div>
        <div class="wr-giant spin">💿</div>
        <h2 class="wr-artist">${esc(w.topArtist.artist)}</h2>
        <p class="wr-sub">${esc(w.topArtist.genre ?? '')}${w.topArtist.genre ? ' · ' : ''}${esc(w.topArtist.stage)} · ${fmtDur(w.topArtist.mins)}</p>
        ${w.artists.length > 1 ? `<ol class="wr-list">${w.artists.slice(1, 4).map((a) => `<li>${esc(a.artist)} <small>${fmtDur(a.mins)}</small></li>`).join('')}</ol>` : ''}`,
    });
  }
  if (w.bestFriend) {
    const bf = w.bestFriend;
    out.push({
      bg: 'linear-gradient(160deg,#36e0a0,#0aa5c2 60%,#08262e)',
      html: `<div class="wr-kicker">GAȘCA TA</div>
        <div class="wr-avatar" style="background:${bf.color ?? '#ff4fa3'}">${bf.emoji ?? '🙂'}</div>
        <h2>${esc(bf.name)}</h2>
        <p class="wr-sub">ați stat împreună <b>${fmtDur(bf.mins)}</b></p>
        <div class="wr-crew">${w.crew.slice(1, 9).map((f) => `<span style="background:${f.color ?? '#555'}" title="${esc(f.name)}">${f.emoji ?? '🙂'}<i>${esc(f.name)}</i></span>`).join('')}</div>
        <p class="wr-sub small">${w.crew.length} prieteni întâlniți în noaptea asta</p>`,
    });
  }
  out.push({
    bg: 'linear-gradient(160deg,#ffb547,#ff5a3d 60%,#2b0f08)',
    html: `<div class="wr-kicker">ÎN MIJLOCUL MULȚIMII</div>
      ${w.peak ? `<div class="wr-big"><span data-count="${w.peak.count}">0</span><small> oameni</small></div><p class="wr-sub">în jurul tău la <b>${esc(w.peak.label)}</b></p>` : '<div class="wr-giant">🎆</div>'}
      <div class="wr-dots">${'<i></i>'.repeat(60)}</div>
      <p class="wr-sub">Ai descoperit <b>${w.visited}</b> din ${w.locations} locuri ale festivalului</p>`,
  });
  out.push({
    bg: 'linear-gradient(180deg,#0b0a2a,#2a1460 60%,#ff4fa3)',
    html: `<div class="wr-kicker">AI REZISTAT PÂNĂ LA</div>
      <div class="wr-big"><span>${fmtTime(w.end, tz)}</span></div>
      <div class="wr-giant moon">🌙</div>
      <p class="wr-sub">${fmtDur(w.nightMins)} de festival, de la ${fmtTime(w.start, tz)}</p>`,
  });
  out.push({
    persona: true,
    bg: 'radial-gradient(circle at 50% 30%,#ff4fa3,#7b2cff 55%,#120a2a)',
    html: `<div class="wr-kicker">ÎN NOAPTEA ASTA AI FOST</div>
      <div class="wr-giant pop">${w.persona.emoji}</div>
      <h1 class="wr-persona">${esc(w.persona.name)}</h1>
      <p class="wr-sub">${esc(w.persona.why)}</p>
      <div class="wr-grid">
        <div><b>${w.km}</b><small>km</small></div>
        <div><b>${w.visited}</b><small>locuri</small></div>
        <div><b>${w.crew.length}</b><small>prieteni</small></div>
        <div><b>${w.artists.length}</b><small>artiști</small></div>
      </div>
      <div class="wr-actions">
        <button class="btn primary" data-act="share">📤 Share pe story</button>
        <button class="btn" data-act="again">↺ Încă o dată</button>
      </div>`,
  });
  return out;
}

function countUp(root) {
  root.querySelectorAll('[data-count]').forEach((el) => {
    const target = Number(el.dataset.count), dec = Number(el.dataset.dec ?? 0);
    const t0 = performance.now();
    const step = (t) => {
      const k = Math.min(1, (t - t0) / 1400);
      const v = target * (1 - Math.pow(1 - k, 3));
      el.textContent = v.toLocaleString('ro-RO', { minimumFractionDigits: dec, maximumFractionDigits: dec });
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
}

/** Imaginea pentru story (1080×1920). */
export function shareCanvas(w, meName) {
  const c = document.createElement('canvas');
  c.width = 1080; c.height = 1920;
  const g = c.getContext('2d');
  const grd = g.createLinearGradient(0, 0, 1080, 1920);
  grd.addColorStop(0, '#ff4fa3'); grd.addColorStop(0.55, '#7b2cff'); grd.addColorStop(1, '#120a2a');
  g.fillStyle = grd; g.fillRect(0, 0, 1080, 1920);
  g.fillStyle = '#ffffff22';
  for (let i = 0; i < 90; i++) { g.beginPath(); g.arc((i * 137) % 1080, (i * 251) % 1920, 3 + (i % 5), 0, Math.PI * 2); g.fill(); }
  g.textAlign = 'center'; g.fillStyle = '#fff';
  g.font = '800 46px system-ui, sans-serif'; g.fillText('PINK PANIC · FESTIVAL WRAPPED', 540, 170);
  g.font = '260px serif'; g.fillText(w.persona.emoji, 540, 520);
  g.font = '900 96px system-ui, sans-serif'; g.fillText(w.persona.name, 540, 680);
  g.font = '500 44px system-ui, sans-serif'; g.fillText(w.persona.why.slice(0, 44), 540, 760);
  const rows = [
    ['🚶', `${w.km} km · ${w.steps.toLocaleString('ro-RO')} pași`],
    ['🎤', w.topStage ? `${w.topStage.label.replace(' · Pink', '')} · ${fmtDur(w.topStage.mins)}` : '—'],
    ['💿', w.topArtist ? w.topArtist.artist : '—'],
    ['👯', w.bestFriend ? `${w.bestFriend.name} · ${fmtDur(w.bestFriend.mins)}` : '—'],
    ['🧭', `${w.visited} din ${w.locations} locuri`],
  ];
  g.textAlign = 'left';
  rows.forEach(([ico, txt], i) => {
    const y = 960 + i * 150;
    g.fillStyle = '#ffffff1f'; g.beginPath(); g.roundRect(110, y - 85, 860, 120, 36); g.fill();
    g.fillStyle = '#fff'; g.font = '64px serif'; g.fillText(ico, 150, y);
    g.font = '700 50px system-ui, sans-serif'; g.fillText(txt.slice(0, 30), 250, y - 8);
  });
  g.textAlign = 'center'; g.font = '600 40px system-ui, sans-serif'; g.fillStyle = '#ffffffcc';
  g.fillText(`${meName ? meName + ' · ' : ''}#PinkPanic #FestivalWrapped`, 540, 1800);
  return c;
}

let open = null;
export function openWrapped(ctx) {
  const w = computeWrapped(ctx);
  const list = slides(w, { ...ctx, count: 0 });
  const all = slides(w, { ...ctx, count: list.length });
  open?.close();
  const root = document.createElement('div');
  root.className = 'wrapped';
  root.innerHTML = `<div class="wr-progress">${all.map(() => '<i><b></b></i>').join('')}</div>
    <button class="wr-x" aria-label="Închide">✕</button>
    <div class="wr-stage"></div>`;
  document.body.append(root);
  const stage = root.querySelector('.wr-stage');
  let i = 0, t0 = 0, paused = false, pausedAt = 0, raf = 0;
  const show = (k) => {
    i = Math.max(0, Math.min(all.length - 1, k));
    const s = all[i];
    root.style.background = s.bg;
    stage.innerHTML = `<div class="wr-slide">${s.html}</div>`;
    root.querySelectorAll('.wr-progress i').forEach((el, j) => el.classList.toggle('done', j < i));
    countUp(stage);
    t0 = performance.now();
    navigator.vibrate?.(15);
  };
  const tick = (t) => {
    if (!paused) {
      const k = (t - t0) / SLIDE_MS;
      const bar = root.querySelectorAll('.wr-progress b')[i];
      if (bar) bar.style.width = Math.min(100, k * 100) + '%';
      if (k >= 1 && !all[i].persona) show(i + 1);
    }
    raf = requestAnimationFrame(tick);
  };
  const close = () => { cancelAnimationFrame(raf); root.remove(); open = null; };
  open = { close };
  root.querySelector('.wr-x').addEventListener('click', close);
  root.addEventListener('pointerdown', () => { paused = true; pausedAt = performance.now(); });
  root.addEventListener('pointerup', (e) => {
    const held = performance.now() - pausedAt;
    paused = false;
    t0 += held; // ținut apăsat = pauză
    if (held > 350 || e.target.closest('button')) return;
    if (e.clientX < window.innerWidth * 0.3) show(i - 1);
    else show(i + 1);
  });
  stage.addEventListener('click', async (e) => {
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act === 'again') show(0);
    if (act === 'share') {
      const c = shareCanvas(w, ctx.meName);
      const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
      const file = new File([blob], 'pinkpanic-wrapped.png', { type: 'image/png' });
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: 'Festival Wrapped', text: `Am fost ${w.persona.name} la PINK PANIC ${w.persona.emoji}` }).catch(() => {});
      } else {
        const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: 'pinkpanic-wrapped.png' });
        a.click();
      }
    }
  });
  show(0);
  raf = requestAnimationFrame(tick);
  return w;
}

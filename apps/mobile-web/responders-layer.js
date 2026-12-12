// Strat SVG „echipaje SOS live” (Eve). Folosit de pagina SOS și de Command Center;
// harta principală îl poate importa la fel (un singur apel: createRespondersLayer(svg)).
// Poziția se calculează local la fiecare cadru din waypoints + legStartedAt + speed
// (aceeași formulă ca serverul), deci mișcarea e fluidă chiar dacă citim API-ul rar.

const SVG = 'http://www.w3.org/2000/svg';
export const TEAM_STYLE = {
  medical: { color: '#ff2d55', icon: '✚' },
  security: { color: '#6ec6ff', icon: '⛨' },
  steward: { color: '#ffd166', icon: 'i' },
};

/** Poziția pe traseu după `d` metri (copie a positionAt din responders.ts, testată). */
export function positionAt(wps, d) {
  if (d <= 0 || wps.length === 1) return { x: wps[0].x, y: wps[0].y, seg: 0, arrived: wps.length === 1 };
  const last = wps[wps.length - 1];
  if (d >= last.at) return { x: last.x, y: last.y, seg: wps.length - 1, arrived: true };
  let i = 0;
  while (wps[i + 1].at <= d) i++;
  const a = wps[i];
  const b = wps[i + 1];
  const t = (d - a.at) / (b.at - a.at);
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, seg: i, arrived: false };
}

/** Stare live a unei misiuni la momentul `nowMs` (ceasul serverului). */
export function missionLive(m, nowMs) {
  const d = ((nowMs - Date.parse(m.legStartedAt)) / 1000) * m.speed;
  const pos = positionAt(m.waypoints, d);
  const total = m.waypoints[m.waypoints.length - 1].at;
  const remaining = Math.max(0, total - Math.max(0, d));
  return {
    ...pos,
    remainingMeters: Math.round(remaining),
    etaSeconds: Math.ceil(remaining / m.speed),
    rest: [{ x: pos.x, y: pos.y }, ...m.waypoints.slice(pos.seg + 1)],
  };
}

export const fmtEta = (s) => (s <= 0 ? 'acum' : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`);

function el(tag, attrs, parent) {
  const x = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) x.setAttribute(k, v);
  parent?.appendChild(x);
  return x;
}

/**
 * @param {SVGElement} svg  harta (coordonate 0-100)
 * @param {{ showIdle?: boolean, scale?: number, onFrame?: (sosId, live, mission) => void }} opts
 */
export function createRespondersLayer(svg, { showIdle = false, scale = 1, onFrame } = {}) {
  const root = el('g', { class: 'resp-layer' }, svg);
  let missions = [];
  let teams = [];
  let offset = 0; // serverTime - Date.now()
  const nodes = new Map(); // sosId -> elemente
  const idle = new Map();
  let raf = 0;

  function ensure(m) {
    let g = nodes.get(m.sosId);
    if (g) return g;
    const st = TEAM_STYLE[m.team.kind] ?? TEAM_STYLE.steward;
    const grp = el('g', { class: 'resp-mission' }, root);
    const target = m.waypoints[m.waypoints.length - 1];
    const pin = el('g', { class: 'resp-target' }, grp);
    el('circle', { cx: target.x, cy: target.y, r: 5 * scale, class: 'resp-sos-ring' }, pin);
    el('circle', { cx: target.x, cy: target.y, r: 1.8 * scale, class: 'resp-sos-dot' }, pin);
    const glow = el('polyline', { class: 'resp-route-glow', stroke: st.color, 'stroke-width': 3 * scale }, grp);
    const line = el('polyline', { class: 'resp-route', stroke: st.color, 'stroke-width': 1.1 * scale }, grp);
    const unit = el('g', { class: 'resp-unit' }, grp);
    el('circle', { r: 4 * scale, fill: st.color, class: 'resp-unit-halo' }, unit);
    el('circle', { r: 2.6 * scale, fill: st.color, stroke: '#fff', 'stroke-width': 0.5 * scale }, unit);
    const icon = el('text', { 'text-anchor': 'middle', y: 1.05 * scale, class: 'resp-unit-icon', 'font-size': 3 * scale }, unit);
    icon.textContent = st.icon;
    g = { grp, pin, glow, line, unit, targetKey: '' };
    nodes.set(m.sosId, g);
    return g;
  }

  function frame() {
    const now = Date.now() + offset;
    for (const m of missions) {
      const g = ensure(m);
      const live = missionLive(m, now);
      const target = m.waypoints[m.waypoints.length - 1];
      const key = `${target.x},${target.y}`;
      if (g.targetKey !== key) {
        g.targetKey = key;
        for (const c of g.pin.children) { c.setAttribute('cx', target.x); c.setAttribute('cy', target.y); }
      }
      const pts = live.rest.map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(' ');
      g.line.setAttribute('points', pts);
      g.glow.setAttribute('points', pts);
      g.unit.setAttribute('transform', `translate(${live.x.toFixed(2)} ${live.y.toFixed(2)})`);
      g.grp.classList.toggle('arrived', live.arrived);
      onFrame?.(m.sosId, live, m);
    }
    raf = requestAnimationFrame(frame);
  }

  function update(snapshot) {
    if (snapshot.serverTime) offset = Date.parse(snapshot.serverTime) - Date.now();
    missions = snapshot.missions ?? (snapshot.mission ? [snapshot.mission] : []);
    teams = snapshot.teams ?? [];
    const alive = new Set(missions.map((m) => m.sosId));
    for (const [id, g] of nodes) if (!alive.has(id)) { g.grp.remove(); nodes.delete(id); }
    if (showIdle) {
      for (const t of teams) {
        let mark = idle.get(t.id);
        if (!mark) {
          const st = TEAM_STYLE[t.kind] ?? TEAM_STYLE.steward;
          mark = el('g', { class: 'resp-idle' }, root);
          el('circle', { r: 2.1, fill: st.color, opacity: 0.85, stroke: '#0f0b1a', 'stroke-width': 0.5 }, mark);
          const tx = el('text', { 'text-anchor': 'middle', y: 0.9, class: 'resp-unit-icon', 'font-size': 2.4 }, mark);
          tx.textContent = st.icon;
          const ti = el('title', {}, mark);
          ti.textContent = t.label;
          idle.set(t.id, mark);
        }
        mark.style.display = t.status === 'available' ? '' : 'none';
        mark.setAttribute('transform', `translate(${t.position.x + 3.2} ${t.position.y - 3.2})`);
      }
    }
    svg.appendChild(root); // mereu deasupra (și după ce harta e redesenată)
    if (!raf) raf = requestAnimationFrame(frame);
  }

  return {
    update,
    destroy() { cancelAnimationFrame(raf); root.remove(); },
  };
}

// Festival Wrapped (EVE): „noaptea ta la festival”, ca Spotify Wrapped.
// Logică pură (fără DOM), testată în wrapped-core.test.js.
// Datele rămân pe telefon: traseul tău e salvat local, nu pe server.

/** Generator determinist (aceeași noapte demo la fiecare deschidere). */
export function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const MIN = 60_000;

/** Distanțe minime (metri) între două noduri, pe aleile hărții. */
export function shortestMeters(graph, from, to) {
  if (from === to) return 0;
  const dist = new Map(graph.nodes.map((n) => [n.id, Infinity]));
  const adj = new Map(graph.nodes.map((n) => [n.id, []]));
  for (const e of graph.edges) {
    if (e.closed) continue;
    adj.get(e.from)?.push([e.to, e.meters]);
    if (!e.oneWay) adj.get(e.to)?.push([e.from, e.meters]);
  }
  dist.set(from, 0);
  const done = new Set();
  while (true) {
    let u = null, best = Infinity;
    for (const [id, d] of dist) if (!done.has(id) && d < best) (best = d), (u = id);
    if (u === null) return Infinity;
    if (u === to) return best;
    done.add(u);
    for (const [v, m] of adj.get(u)) if (best + m < dist.get(v)) dist.set(v, best + m);
  }
}

/** Traseul (lista de noduri) între două locuri, pentru mini-harta din poveste. */
export function shortestNodes(graph, from, to) {
  const dist = new Map(graph.nodes.map((n) => [n.id, Infinity]));
  const prev = new Map();
  const adj = new Map(graph.nodes.map((n) => [n.id, []]));
  for (const e of graph.edges) {
    if (e.closed) continue;
    adj.get(e.from)?.push([e.to, e.meters]);
    if (!e.oneWay) adj.get(e.to)?.push([e.from, e.meters]);
  }
  dist.set(from, 0);
  const done = new Set();
  while (true) {
    let u = null, best = Infinity;
    for (const [id, d] of dist) if (!done.has(id) && d < best) (best = d), (u = id);
    if (u === null || u === to) break;
    done.add(u);
    for (const [v, m] of adj.get(u)) if (best + m < dist.get(v)) dist.set(v, best + m), prev.set(v, u);
  }
  if (from !== to && !prev.has(to)) return [from];
  const path = [to];
  while (path[0] !== from) path.unshift(prev.get(path[0]));
  return path;
}

const zoneType = (graph, id) => graph.zones?.find((z) => z.nodeId === id)?.type;
const isStage = (graph, id) => ['stage', 'tent'].includes(zoneType(graph, id));

/** Ora locală (0-23) în fusul festivalului. */
export function localHour(ms, timeZone = 'Europe/Bucharest') {
  return Number(new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', hourCycle: 'h23' }).format(ms));
}

/**
 * Noapte demo realistă, construită din lineup-ul real: ajungi la poartă, prinzi seturi pe scene,
 * pauze la mâncare/bar/toalete, termini la camping. stays = [{ nodeId, from, to }] (ms).
 */
export function demoNight(graph, lineup, seed = 7) {
  const r = rng(seed);
  const tz = lineup?.timezone ?? 'Europe/Bucharest';
  const has = (id) => graph.nodes.some((n) => n.id === id);
  const evening = (lineup?.sets ?? [])
    .filter((s) => has(s.stageNodeId))
    .map((s) => ({ ...s, a: Date.parse(s.startsAt), b: Date.parse(s.endsAt) }))
    .filter((s) => { const h = localHour(s.a, tz); return h >= 18 || h < 4; })
    .sort((x, y) => x.a - y.a);
  const breaks = ['food', 'foodstreet', 'bar', 'cocktail', 'wc', 'water', 'ferris', 'beach', 'chill'].filter(has);
  const weight = { 'stage-main': 3, techno: 2.5, 'lake-stage': 2, 'stage-second': 1.6, acoustic: 1 };
  const stays = [];
  let t = (evening[0]?.a ?? Date.now() - 8 * 60 * MIN) - 45 * MIN;
  const push = (nodeId, mins) => {
    if (!has(nodeId)) return;
    stays.push({ nodeId, from: t, to: t + mins * MIN });
    t += mins * MIN + 6 * MIN; // ~6 min de mers între locuri
  };
  push('gate', 15);
  push('tickets', 10);
  const last = evening.length ? evening[evening.length - 1].b : t + 8 * 60 * MIN;
  while (t < last - 30 * MIN) {
    const soon = evening.filter((s) => s.b > t + 25 * MIN && s.a < t + 70 * MIN);
    if (!soon.length) { t += 20 * MIN; continue; }
    let pick = soon[0], acc = r() * soon.reduce((a, s) => a + (weight[s.stageNodeId] ?? 1), 0);
    for (const s of soon) if ((acc -= weight[s.stageNodeId] ?? 1) <= 0) { pick = s; break; }
    const from = Math.max(t, pick.a);
    const to = pick.b - Math.round(r() * 15) * MIN;
    if (to - from >= 20 * MIN) {
      stays.push({ nodeId: pick.stageNodeId, from, to });
      t = to + 6 * MIN;
    }
    if (r() < 0.75 && breaks.length) push(breaks[Math.floor(r() * breaks.length)], 12 + Math.round(r() * 14));
  }
  push('camping', 20);
  return stays;
}

/** Noaptea unui prieten: stă cu tine o parte din timp (affinity), în rest e în altă parte. */
export function friendNight(graph, myStays, affinity, seed) {
  const r = rng(seed);
  const locs = graph.nodes.filter((n) => n.kind === 'location').map((n) => n.id);
  return myStays.map((s) => (r() < affinity ? { ...s } : { ...s, nodeId: locs[Math.floor(r() * locs.length)] }));
}

const overlap = (a1, a2, b1, b2) => Math.max(0, Math.min(a2, b2) - Math.max(a1, b1));

/** Toate cifrele pentru povești + „persona” ta de festival. */
export function computeWrapped({ graph, stays, friends = [], lineup = null, crowd = null }) {
  const label = (id) => graph.nodes.find((n) => n.id === id)?.label ?? id;
  let meters = 0;
  const path = [];
  for (let i = 0; i < stays.length; i++) {
    if (i > 0) {
      const m = shortestMeters(graph, stays[i - 1].nodeId, stays[i].nodeId);
      if (Number.isFinite(m)) meters += m;
      path.push(...shortestNodes(graph, stays[i - 1].nodeId, stays[i].nodeId).slice(1));
    } else path.push(stays[0].nodeId);
  }
  const minsAt = {};
  for (const s of stays) minsAt[s.nodeId] = (minsAt[s.nodeId] ?? 0) + (s.to - s.from) / MIN;
  const stages = Object.entries(minsAt)
    .filter(([id]) => isStage(graph, id))
    .map(([id, mins]) => ({ id, label: label(id), mins: Math.round(mins) }))
    .sort((a, b) => b.mins - a.mins);
  const stageMins = stages.reduce((a, s) => a + s.mins, 0);

  // artiștii tăi: seturile la care ai fost, după minute
  const artists = (lineup?.sets ?? [])
    .map((set) => {
      const a = Date.parse(set.startsAt), b = Date.parse(set.endsAt);
      const mins = stays.filter((s) => s.nodeId === set.stageNodeId).reduce((acc, s) => acc + overlap(s.from, s.to, a, b), 0) / MIN;
      return { artist: set.artist, stage: set.stageLabel, genre: set.genre, mins: Math.round(mins) };
    })
    .filter((x) => x.mins >= 15)
    .sort((x, y) => y.mins - x.mins);

  // gașca: cât timp ați fost în același loc
  const crew = friends
    .map((f) => {
      let mins = 0;
      for (const s of stays) for (const o of f.stays) if (o.nodeId === s.nodeId) mins += overlap(s.from, s.to, o.from, o.to) / MIN;
      return { id: f.id, name: f.name, emoji: f.emoji, color: f.color, mins: Math.round(mins) };
    })
    .filter((f) => f.mins >= 10)
    .sort((a, b) => b.mins - a.mins);

  const start = stays[0]?.from ?? 0, end = stays.at(-1)?.to ?? 0;
  const nightMins = Math.max(1, (end - start) / MIN);
  const locations = graph.nodes.filter((n) => n.kind === 'location').length;
  const visited = new Set(stays.map((s) => s.nodeId)).size;

  // cea mai mare mulțime în care ai fost (din aglomerația live, dacă o avem)
  let peak = null;
  if (crowd?.nodes) {
    for (const id of new Set(stays.map((s) => s.nodeId))) {
      const c = crowd.nodes.find((n) => n.id === id);
      if (c && (!peak || c.count > peak.count)) peak = { id, label: label(id), count: c.count };
    }
  }

  const km = meters / 1000;
  const best = crew[0];
  const top = stages[0];
  const personas = [
    { id: 'frontrow', emoji: '🎤', name: 'Rândul Întâi', why: top ? `${Math.round((top.mins / Math.max(1, stageMins)) * 100)}% din concerte la ${top.label}` : '', score: top ? top.mins / Math.max(1, stageMins) : 0, min: 0.55 },
    { id: 'social', emoji: '🦋', name: 'Fluturele Social', why: best ? `${crew.length} prieteni, cel mai mult cu ${best.name}` : '', score: best ? best.mins / nightMins : 0, min: 0.6 },
    { id: 'explorer', emoji: '🧭', name: 'Exploratorul', why: `${visited} din ${locations} locuri descoperite`, score: visited / Math.max(1, locations), min: 0.45 },
    { id: 'marathon', emoji: '🏃', name: 'Maratonistul', why: `${km.toFixed(1)} km prin festival`, score: km / 12, min: 1 },
  ];
  const persona = personas.filter((p) => p.score >= p.min).sort((a, b) => b.score / b.min - a.score / a.min)[0]
    ?? { id: 'owl', emoji: '🌙', name: 'Bufnița de Festival', why: 'ai trăit noaptea în ritmul tău', score: 0 };

  return {
    start, end, nightMins: Math.round(nightMins),
    meters: Math.round(meters), km: Math.round(km * 10) / 10, steps: Math.round(meters / 0.75),
    stages, topStage: top ?? null, artists, topArtist: artists[0] ?? null,
    crew, bestFriend: best ?? null,
    visited, locations, peak, path, persona,
  };
}

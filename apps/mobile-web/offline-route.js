// 📴 Rute FĂRĂ internet: același Dijkstra ca pe server (services/api/.../dijkstra.ts + crew/meetpoint.ts),
// rulat pe telefon peste ultima hartă salvată (alei închise + aglomerația de atunci).
// Răspunsurile au aceeași formă ca /api/routes/plan și /api/crew/meetpoint, plus offline: true.

export const NO_ROUTE_MESSAGE = 'Nu există rută disponibilă';

export function buildAdjacency(map) {
  const adj = new Map(map.nodes.map((n) => [n.id, []]));
  for (const e of map.edges) {
    if (e.closed) continue;
    const cost = e.meters * (e.crowdPenalty ?? 1);
    adj.get(e.from)?.push({ to: e.to, edgeId: e.id, cost, meters: e.meters });
    if (!e.oneWay) adj.get(e.to)?.push({ to: e.from, edgeId: e.id, cost, meters: e.meters });
  }
  return adj;
}

export function dijkstraAll(adj, source) {
  const dist = new Map([...adj.keys()].map((k) => [k, Infinity]));
  const meters = new Map();
  const prev = new Map();
  const seen = new Set();
  if (!adj.has(source)) return { dist, meters, prev };
  dist.set(source, 0);
  meters.set(source, 0);
  for (;;) {
    let u = null, best = Infinity;
    for (const [id, d] of dist) if (!seen.has(id) && d < best) (best = d), (u = id);
    if (u === null) break;
    seen.add(u);
    for (const nb of adj.get(u)) {
      const alt = best + nb.cost;
      if (alt < dist.get(nb.to)) {
        dist.set(nb.to, alt);
        meters.set(nb.to, meters.get(u) + nb.meters);
        prev.set(nb.to, { node: u, edgeId: nb.edgeId });
      }
    }
  }
  return { dist, meters, prev };
}

function pathFrom(run, from, to) {
  const cost = run.dist.get(to);
  if (cost === undefined || !Number.isFinite(cost)) return { found: false, nodes: [], edges: [], cost: Infinity, meters: Infinity };
  const nodes = [to], edges = [];
  for (let cur = to; cur !== from; ) {
    const p = run.prev.get(cur);
    edges.unshift(p.edgeId);
    nodes.unshift(p.node);
    cur = p.node;
  }
  return { found: true, nodes, edges, cost, meters: run.meters.get(to) };
}

export function planOffline(map, from, to) {
  const adj = buildAdjacency(map);
  if (!adj.has(from) || !adj.has(to)) return { status: 'no_route', message: 'nod necunoscut', offline: true };
  const p = pathFrom(dijkstraAll(adj, from), from, to);
  if (!p.found) return { status: 'no_route', message: NO_ROUTE_MESSAGE, routeVersion: map.routeVersion, offline: true };
  return { status: 'ok', routeVersion: map.routeVersion, ...p, offline: true };
}

function nearest(map, x, y) {
  let best = map.nodes[0], bd = Infinity;
  for (const n of map.nodes) {
    const d = (n.x - x) ** 2 + (n.y - y) ** 2;
    if (d < bd) (bd = d), (best = n);
  }
  return best.id;
}

export function meetpointOffline(map, members, meetAt) {
  const active = members.filter((m) => m.status === 'sharing_on');
  const hidden = members.filter((m) => m.status !== 'sharing_on').map((m) => ({ memberId: m.id, status: m.status }));
  const empty = { meetingPoint: null, options: [], routes: [], hidden, offline: true, routeVersion: map.routeVersion };
  if (active.length < 2) return { status: 'not_enough_members', message: 'Sunt necesari cel puțin 2 membri cu locația partajată', ...empty };
  const adj = buildAdjacency(map);
  const starts = active.map((m) => m.nodeId ?? nearest(map, m.x, m.y));
  const runs = starts.map((s) => dijkstraAll(adj, s));
  const options = [];
  for (const c of map.nodes.filter((n) => n.meetable)) {
    const costs = runs.map((r) => r.dist.get(c.id) ?? Infinity);
    if (!costs.every(Number.isFinite)) continue;
    options.push({
      nodeId: c.id,
      label: c.label,
      score: costs.reduce((a, b) => a + b, 0) + (c.crowd ?? 0),
      totalMeters: runs.reduce((a, r) => a + (r.meters.get(c.id) ?? 0), 0),
      crowdLevel: c.crowdLevel ?? 'low',
    });
  }
  options.sort((a, b) => a.score - b.score);
  if (!options.length) return { status: 'no_route', message: NO_ROUTE_MESSAGE, ...empty };
  let chosen = options[0];
  if (meetAt) {
    chosen = options.find((o) => o.nodeId === meetAt);
    if (!chosen) return { status: 'no_route', message: NO_ROUTE_MESSAGE, ...empty };
  }
  const top = options.slice(0, 3);
  if (!top.includes(chosen)) top.push(chosen);
  const routes = active.map((m, i) => ({ memberId: m.id, ...pathFrom(runs[i], starts[i], chosen.nodeId) }));
  return { status: 'ok', meetingPoint: chosen, options: top, routes, hidden, offline: true, routeVersion: map.routeVersion };
}

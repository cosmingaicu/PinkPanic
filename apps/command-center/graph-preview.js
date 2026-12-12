// Previzualizare în panoul operatorului: Dijkstra mic, aceeași regulă ca serverul
// (cost = meters × crowdPenalty, muchiile închise sunt excluse). Doar pentru preview
// înainte de Publish; adevărul rămâne POST /api/routes/plan.

/** @returns {{found:boolean,nodes:string[],edges:string[],meters:number,cost:number}} */
export function previewPath(map, from, to, closed = new Set()) {
  const adj = new Map(map.nodes.map((n) => [n.id, []]));
  for (const e of map.edges) {
    if (closed.has(e.id)) continue;
    const cost = e.meters * e.crowdPenalty;
    adj.get(e.from)?.push({ to: e.to, edgeId: e.id, cost, meters: e.meters });
    if (!e.oneWay) adj.get(e.to)?.push({ to: e.from, edgeId: e.id, cost, meters: e.meters });
  }
  const dist = new Map([[from, 0]]);
  const prev = new Map();
  const done = new Set();
  while (true) {
    let u = null;
    let best = Infinity;
    for (const [id, d] of dist) if (!done.has(id) && d < best) { best = d; u = id; }
    if (u === null) break;
    if (u === to) break;
    done.add(u);
    for (const nb of adj.get(u) ?? []) {
      const nd = best + nb.cost;
      if (nd < (dist.get(nb.to) ?? Infinity)) { dist.set(nb.to, nd); prev.set(nb.to, { node: u, nb }); }
    }
  }
  if (!dist.has(to)) return { found: false, nodes: [], edges: [], meters: 0, cost: Infinity };
  const nodes = [to];
  const edges = [];
  let meters = 0;
  for (let cur = to; prev.has(cur); ) {
    const p = prev.get(cur);
    edges.unshift(p.nb.edgeId);
    meters += p.nb.meters;
    nodes.unshift(p.node);
    cur = p.node;
  }
  return { found: true, nodes, edges, meters, cost: dist.get(to) };
}

/** Zonele atinse de muchiile închise (pentru affectedZones în route.published). */
export function zonesForEdges(map, edgeIds) {
  const nodeIds = new Set();
  for (const id of edgeIds) {
    const e = map.edges.find((x) => x.id === id);
    if (e) { nodeIds.add(e.from); nodeIds.add(e.to); }
  }
  return map.zones.filter((z) => nodeIds.has(z.nodeId)).map((z) => z.id);
}

/** Diferența dintre ciorna operatorului și ce e publicat. */
export function diffClosed(published, draft) {
  const p = new Set(published);
  const d = new Set(draft);
  return {
    toClose: [...d].filter((id) => !p.has(id)),
    toOpen: [...p].filter((id) => !d.has(id)),
  };
}

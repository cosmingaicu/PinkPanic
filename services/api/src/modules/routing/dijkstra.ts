import type { AdjacencyList } from './graph';

export interface PathResult {
  found: boolean;
  nodes: string[]; // succesiunea de noduri (explică traseul)
  edges: string[]; // succesiunea de muchii folosite
  cost: number; // sumă meters × crowdPenalty
  meters: number; // distanță schematică (nu minute!)
}

const NO_PATH = (): PathResult => ({ found: false, nodes: [], edges: [], cost: Infinity, meters: Infinity });

/** Distanțele minime de la `source` către toate nodurile (Dijkstra simplu, graful e mic). */
export function dijkstraAll(adj: AdjacencyList, source: string) {
  const dist = new Map<string, number>();
  const meters = new Map<string, number>();
  const prev = new Map<string, { node: string; edgeId: string }>();
  const visited = new Set<string>();
  for (const id of adj.keys()) dist.set(id, Infinity);
  if (!adj.has(source)) return { dist, meters, prev };
  dist.set(source, 0);
  meters.set(source, 0);

  while (true) {
    // alegem nodul nevizitat cu distanța minimă (O(V^2) e ok pentru ~10-50 noduri)
    let u: string | null = null;
    let best = Infinity;
    for (const [id, d] of dist) {
      if (!visited.has(id) && d < best) {
        best = d;
        u = id;
      }
    }
    if (u === null) break;
    visited.add(u);
    for (const nb of adj.get(u) ?? []) {
      const alt = best + nb.cost;
      if (alt < dist.get(nb.to)!) {
        dist.set(nb.to, alt);
        meters.set(nb.to, meters.get(u)! + nb.meters);
        prev.set(nb.to, { node: u, edgeId: nb.edgeId });
      }
    }
  }
  return { dist, meters, prev };
}

export function shortestPath(adj: AdjacencyList, from: string, to: string): PathResult {
  if (!adj.has(from) || !adj.has(to)) return NO_PATH();
  const { dist, meters, prev } = dijkstraAll(adj, from);
  const cost = dist.get(to)!;
  if (!Number.isFinite(cost)) return NO_PATH();
  const nodes = [to];
  const edges: string[] = [];
  let cur = to;
  while (cur !== from) {
    const p = prev.get(cur)!;
    edges.unshift(p.edgeId);
    nodes.unshift(p.node);
    cur = p.node;
  }
  return { found: true, nodes, edges, cost, meters: meters.get(to)! };
}

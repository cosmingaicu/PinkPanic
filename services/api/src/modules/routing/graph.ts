import type { FestivalGraph, GraphEdge, GraphNode } from '../../../../../packages/contracts/src/graph';

export interface Neighbor {
  to: string;
  edgeId: string;
  cost: number;
  meters: number;
}

export type AdjacencyList = Map<string, Neighbor[]>;

/** Verifică graful: id-uri unice, muchii către noduri existente, metri > 0, zone valide. */
export function validateGraph(graph: FestivalGraph): string[] {
  const errors: string[] = [];
  const nodeIds = new Set<string>();
  for (const n of graph.nodes) {
    if (nodeIds.has(n.id)) errors.push(`nod duplicat: ${n.id}`);
    nodeIds.add(n.id);
  }
  const edgeIds = new Set<string>();
  for (const e of graph.edges) {
    if (edgeIds.has(e.id)) errors.push(`muchie duplicată: ${e.id}`);
    edgeIds.add(e.id);
    if (!nodeIds.has(e.from)) errors.push(`muchia ${e.id}: nod inexistent ${e.from}`);
    if (!nodeIds.has(e.to)) errors.push(`muchia ${e.id}: nod inexistent ${e.to}`);
    if (!(e.meters > 0)) errors.push(`muchia ${e.id}: meters trebuie > 0`);
    if (!(e.crowdPenalty >= 1)) errors.push(`muchia ${e.id}: crowdPenalty trebuie >= 1`);
  }
  for (const z of graph.zones) {
    if (!nodeIds.has(z.nodeId)) errors.push(`zona ${z.id}: nod inexistent ${z.nodeId}`);
  }
  return errors;
}

/**
 * Construiește lista de vecini. Muchiile închise (closed sau în closedEdges) sunt EXCLUSE
 * complet din căutare, nu doar colorate. Cost = meters × crowdPenalty.
 */
export function buildAdjacency(graph: FestivalGraph, closedEdges: Iterable<string> = []): AdjacencyList {
  const closed = new Set(closedEdges);
  const adj: AdjacencyList = new Map();
  for (const n of graph.nodes) adj.set(n.id, []);
  for (const e of graph.edges) {
    if (e.closed || closed.has(e.id)) continue;
    const cost = edgeCost(e);
    adj.get(e.from)!.push({ to: e.to, edgeId: e.id, cost, meters: e.meters });
    if (!e.oneWay) adj.get(e.to)!.push({ to: e.from, edgeId: e.id, cost, meters: e.meters });
  }
  return adj;
}

export function edgeCost(e: GraphEdge): number {
  return e.meters * e.crowdPenalty;
}

/** Nodul cel mai apropiat de o poziție (x,y) pe hartă — pentru membrii crew-ului. */
export function nearestNode(graph: FestivalGraph, x: number, y: number): GraphNode {
  let best = graph.nodes[0];
  let bestD = Infinity;
  for (const n of graph.nodes) {
    const d = (n.x - x) ** 2 + (n.y - y) ** 2;
    if (d < bestD) {
      bestD = d;
      best = n;
    }
  }
  return best;
}

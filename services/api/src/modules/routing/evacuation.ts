/**
 * Exercițiu de evacuare (DEMO, SIMULAT), pornit doar de operator.
 *
 * IMPORTANT (manual): datele de aglomerație sunt orientative, NU pentru evacuare reală.
 * Funcția asta e un suport de decizie pentru operator și o demonstrație: arată cum s-ar împărți
 * mulțimea pe ieșiri ca să nu se aglomereze una singură. Deciziile reale le iau echipele de pe teren.
 * Nu atinge incidentele / guardian-ul lui Cosmin.
 *
 * Cum funcționează:
 *  - zona evacuată = locurile aflate la cel mult `radiusM` metri (pe alei) de locul ales;
 *  - fiecare om din zonă primește o ieșire: cea mai rapidă, dar penalizată cu câți oameni sunt
 *    deja trimiși acolo (load balancing), deci mulțimea se împarte pe mai multe ieșiri;
 *  - aleile din zonă devin foarte „scumpe” pentru ceilalți, așa că rutele normale ocolesc zona.
 */
import type { FestivalGraph } from '../../../../../packages/contracts/src/graph';
import type { RoutingStore } from './store';
import { buildAdjacency } from './graph';
import { dijkstraAll, shortestPath } from './dijkstra';

export interface Evacuation {
  id: string;
  zoneNodeId: string;
  zoneLabel: string;
  radiusM: number;
  affected: string[]; // nodurile din zonă
  exits: string[];
  startedAt: string;
  reason?: string;
  assigned: Record<string, number>; // exitId -> câți oameni au fost trimiși acolo
}

/** Ieșirile: intrarea, parcarea, shuttle-ul și ieșirile de urgență (zone type entrance/parking/transport/exit). */
export function exitNodes(graph: FestivalGraph) {
  return graph.zones.filter((z) => ['entrance', 'parking', 'transport', 'exit'].includes(z.type)).map((z) => z.nodeId);
}

/** Câți metri „costă” un om deja trimis la o ieșire (cu cât e mai aglomerată, cu atât e mai puțin aleasă). */
export const LOAD_METERS_PER_PERSON = 2.5;

export class EvacuationStore {
  current: Evacuation | null = null;
  private seq = 0;

  constructor(private readonly routing: RoutingStore) {}

  start(zoneNodeId: string, opts: { radiusM?: number; reason?: string; now?: number } = {}) {
    const g = this.routing.graph;
    const zone = g.nodes.find((n) => n.id === zoneNodeId);
    if (!zone) throw new Error('nod necunoscut');
    const radiusM = opts.radiusM ?? 120;
    const adj = buildAdjacency(g, this.routing.closedEdges);
    const { meters } = dijkstraAll(adj, zoneNodeId);
    const exits = exitNodes(g);
    const affected = g.nodes
      .filter((n) => (meters.get(n.id) ?? Infinity) <= radiusM && !exits.includes(n.id))
      .map((n) => n.id);
    this.current = {
      id: `evac-${++this.seq}`,
      zoneNodeId,
      zoneLabel: zone.label,
      radiusM,
      affected,
      exits: exits.filter((e) => !affected.includes(e)),
      startedAt: new Date(opts.now ?? Date.now()).toISOString(),
      reason: opts.reason,
      assigned: Object.fromEntries(exits.filter((e) => !affected.includes(e)).map((e) => [e, 0])),
    };
    return this.current;
  }

  stop() {
    const was = this.current;
    this.current = null;
    return was;
  }

  isAffected(nodeId: string) {
    return !!this.current?.affected.includes(nodeId);
  }

  /**
   * Ieșirea pentru cineva aflat în `fromNodeId`: minimizează metri + încărcarea ieșirii.
   * commit=true îl numără la ieșirea aleasă (pentru telefoane/simulator).
   */
  exitFor(fromNodeId: string, commit = true) {
    const ev = this.current;
    if (!ev || !ev.exits.length) return null;
    const adj = buildAdjacency(this.routing.graph, this.routing.closedEdges);
    let best: { exit: string; path: ReturnType<typeof shortestPath>; score: number } | null = null;
    for (const exit of ev.exits) {
      const path = shortestPath(adj, fromNodeId, exit);
      if (!path.found) continue;
      const score = path.meters + ev.assigned[exit] * LOAD_METERS_PER_PERSON;
      if (!best || score < best.score) best = { exit, path, score };
    }
    if (!best) return null;
    if (commit) ev.assigned[best.exit]++;
    const label = this.routing.graph.nodes.find((n) => n.id === best!.exit)!.label;
    return { exit: best.exit, exitLabel: label, nodes: best.path.nodes, edges: best.path.edges, meters: Math.round(best.path.meters) };
  }

  /** Pentru ceilalți: aleile din zonă devin foarte scumpe (rutele normale o ocolesc). */
  penaltyFor(edge: { from: string; to: string }) {
    if (!this.current) return 1;
    return this.isAffected(edge.from) || this.isAffected(edge.to) ? 8 : 1;
  }
}

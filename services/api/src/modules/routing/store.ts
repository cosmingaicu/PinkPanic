import { randomUUID } from 'node:crypto';
import type { FestivalGraph } from '../../../../../packages/contracts/src/graph';
import type { RoutePublishedEvent } from '../../../../../packages/contracts/src/events';
import fixture from '../../../../../packages/contracts/fixtures/festival-graph.json';
import { validateGraph } from './graph';
import { edgeCrowdLevel, nodeCrowdLevel } from './crowd';

const CROWD_RO = { low: 'liber', medium: 'mediu', high: 'aglomerat' } as const;

/**
 * Starea rutelor (în memorie până când Ana oferă db).
 * routeVersion crește la fiecare publish; closedEdges = blocajele publicate de operator.
 */
export class RoutingStore {
  readonly graph: FestivalGraph;
  routeVersion = 1;
  closedEdges: string[] = [];
  reason?: string;
  updatedAt = new Date().toISOString();

  /** Copia inițială, ca reset() să readucă și aglomerația la valorile din fixture. */
  private readonly initialGraph: FestivalGraph;

  /**
   * Aglomerația LIVE, calculată din locațiile anonime trimise de telefoane (presence.ts).
   * Când există, înlocuiește valorile demo din fixture; sliderele operatorului rămân
   * override manual (se ia maximul dintre live și manual).
   */
  live: { nodes: Record<string, number>; edges: Record<string, number>; updatedAt: string } | null = null;
  /** Multiplicator extra pe alei (ex. exercițiul de evacuare face zona „scumpă” pentru ceilalți). */
  edgeMultiplier: ((e: { from: string; to: string }) => number) | null = null;
  private manualNodes = new Set<string>();
  private manualEdges = new Set<string>();

  constructor(graph: FestivalGraph = fixture as FestivalGraph) {
    const errors = validateGraph(graph);
    if (errors.length) throw new Error('Graf invalid: ' + errors.join('; '));
    // copie proprie: sliderele de aglomerație modifică graful fără să atingă fixture-ul
    this.graph = structuredClone(graph);
    this.initialGraph = structuredClone(graph);
  }

  hasEdge(id: string) {
    return this.graph.edges.some((e) => e.id === id);
  }
  hasNode(id: string) {
    return this.graph.nodes.some((n) => n.id === id);
  }

  /** Setează aglomerația live (din presence). null = înapoi la valorile demo. */
  setLive(live: { nodes: Record<string, number>; edges: Record<string, number> } | null) {
    this.live = live ? { ...live, updatedAt: new Date().toISOString() } : null;
  }

  /**
   * Graful folosit la rutare și pe hartă: costurile includ aglomerația live.
   * Fără date live = exact this.graph (comportamentul vechi, testele rămân valabile).
   */
  routingGraph(): FestivalGraph {
    const live = this.live;
    const mult = this.edgeMultiplier;
    if (!live && !mult) return this.graph;
    return {
      ...this.graph,
      nodes: live
        ? this.graph.nodes.map((n) => {
            const l = live.nodes[n.id] ?? 0;
            return { ...n, crowd: this.manualNodes.has(n.id) ? Math.max(n.crowd ?? 0, l) : l };
          })
        : this.graph.nodes,
      edges: this.graph.edges.map((e) => {
        const base = live ? (this.manualEdges.has(e.id) ? Math.max(e.crowdPenalty, live.edges[e.id] ?? 1) : (live.edges[e.id] ?? 1)) : e.crowdPenalty;
        return { ...e, crowdPenalty: base * (mult ? mult(e) : 1) };
      }),
    };
  }

  /** Graful cu starea curentă aplicată (pentru GET /api/map). */
  currentMap() {
    const closed = new Set(this.closedEdges);
    const g = this.routingGraph();
    return {
      ...g,
      routeVersion: this.routeVersion,
      crowdSource: this.live ? ('live' as const) : ('demo' as const),
      nodes: g.nodes.map((n) => ({ ...n, crowdLevel: nodeCrowdLevel(g, n) })),
      edges: g.edges.map((e) => ({
        ...e,
        closed: e.closed || closed.has(e.id),
        crowdLevel: edgeCrowdLevel(g, e),
      })),
    };
  }

  publish(input: { closedEdges: string[]; reason?: string; affectedZones?: string[]; simulated?: boolean }) {
    this.closedEdges = [...new Set(input.closedEdges)];
    return this.bump(input);
  }

  /**
   * Slider de aglomerație din panoul operatorului (date sintetice, demo).
   * Schimbă costul (meters × crowdPenalty) sau crowd-ul unui loc, crește routeVersion
   * și întoarce un route.published (aceleași closedEdges) ca telefoanele să recalculeze.
   */
  setCrowd(input: { edgeId?: string; crowdPenalty?: number; nodeId?: string; crowd?: number; simulated?: boolean }) {
    let label = '';
    let affectedZones: string[] = [];
    if (input.edgeId !== undefined && input.crowdPenalty !== undefined) {
      const e = this.graph.edges.find((x) => x.id === input.edgeId)!;
      e.crowdPenalty = input.crowdPenalty;
      this.manualEdges.add(e.id);
      const a = this.graph.nodes.find((n) => n.id === e.from)!;
      const b = this.graph.nodes.find((n) => n.id === e.to)!;
      label = `${a.label} – ${b.label}: ${CROWD_RO[edgeCrowdLevel(this.graph, e)]}`;
      affectedZones = this.zonesFor([e.from, e.to]);
    } else if (input.nodeId !== undefined && input.crowd !== undefined) {
      const n = this.graph.nodes.find((x) => x.id === input.nodeId)!;
      n.crowd = input.crowd;
      this.manualNodes.add(n.id);
      label = `${n.label}: ${CROWD_RO[nodeCrowdLevel(this.graph, n)]}`;
      affectedZones = this.zonesFor([n.id]);
    }
    return this.bump({
      reason: `Aglomerație actualizată · ${label}`,
      affectedZones: affectedZones.length ? affectedZones : undefined,
      simulated: input.simulated,
    });
  }

  /** Readuce aglomerația la valorile din fixture (închiderile rămân). */
  resetCrowd(simulated?: boolean) {
    this.restoreCrowd();
    return this.bump({ reason: 'Aglomerație resetată la valorile inițiale', simulated });
  }

  private restoreCrowd() {
    this.manualNodes.clear();
    this.manualEdges.clear();
    this.graph.edges.forEach((e, i) => (e.crowdPenalty = this.initialGraph.edges[i].crowdPenalty));
    this.graph.nodes.forEach((n, i) => {
      const orig = this.initialGraph.nodes[i].crowd;
      if (orig === undefined) delete n.crowd;
      else n.crowd = orig;
    });
  }

  private zonesFor(nodeIds: string[]) {
    return this.graph.zones.filter((z) => nodeIds.includes(z.nodeId)).map((z) => z.id);
  }

  private bump(input: { reason?: string; affectedZones?: string[]; simulated?: boolean }) {
    this.reason = input.reason;
    this.routeVersion += 1;
    this.updatedAt = new Date().toISOString();
    const event: RoutePublishedEvent = {
      eventId: `evt-route-${randomUUID()}`,
      type: 'route.published',
      occurredAt: this.updatedAt,
      festivalId: this.graph.festivalId,
      schemaVersion: 1,
      simulated: input.simulated ?? true,
      payload: {
        routeVersion: this.routeVersion,
        closedEdges: this.closedEdges,
        ...(input.reason ? { reason: input.reason } : {}),
        ...(input.affectedZones ? { affectedZones: input.affectedZones } : {}),
      },
    };
    return event;
  }

  reset() {
    this.restoreCrowd();
    this.routeVersion = 1;
    this.closedEdges = [];
    this.reason = undefined;
    this.updatedAt = new Date().toISOString();
  }
}

/** O singură instanță partajată de modulele routing + crew. */
export const defaultStore = new RoutingStore();

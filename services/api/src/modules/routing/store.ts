import { randomUUID } from 'node:crypto';
import type { FestivalGraph } from '../../../../../packages/contracts/src/graph';
import type { RoutePublishedEvent } from '../../../../../packages/contracts/src/events';
import fixture from '../../../../../packages/contracts/fixtures/festival-graph.json';
import { validateGraph } from './graph';
import { edgeCrowdLevel, nodeCrowdLevel } from './crowd';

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

  constructor(graph: FestivalGraph = fixture as FestivalGraph) {
    const errors = validateGraph(graph);
    if (errors.length) throw new Error('Graf invalid: ' + errors.join('; '));
    this.graph = graph;
  }

  hasEdge(id: string) {
    return this.graph.edges.some((e) => e.id === id);
  }
  hasNode(id: string) {
    return this.graph.nodes.some((n) => n.id === id);
  }

  /** Graful cu starea curentă aplicată (pentru GET /api/map). */
  currentMap() {
    const closed = new Set(this.closedEdges);
    return {
      ...this.graph,
      routeVersion: this.routeVersion,
      nodes: this.graph.nodes.map((n) => ({ ...n, crowdLevel: nodeCrowdLevel(this.graph, n) })),
      edges: this.graph.edges.map((e) => ({
        ...e,
        closed: e.closed || closed.has(e.id),
        crowdLevel: edgeCrowdLevel(this.graph, e),
      })),
    };
  }

  publish(input: { closedEdges: string[]; reason?: string; affectedZones?: string[]; simulated?: boolean }) {
    this.closedEdges = [...new Set(input.closedEdges)];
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
    this.routeVersion = 1;
    this.closedEdges = [];
    this.reason = undefined;
    this.updatedAt = new Date().toISOString();
  }
}

/** O singură instanță partajată de modulele routing + crew. */
export const defaultStore = new RoutingStore();

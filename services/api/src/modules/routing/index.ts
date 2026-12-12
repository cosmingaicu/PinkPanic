import type { ModuleContext } from './types';
import { defaultStore, RoutingStore } from './store';
import { mountRoutingRoutes } from './routing.router';
import { mountCrowdRoutes } from './crowd.router';

/** Montat de server.ts al Anei: registerModule({ router, db, eventBus, requireRole }). */
export function registerModule(ctx: ModuleContext, store: RoutingStore = defaultStore) {
  mountRoutingRoutes(ctx.router, ctx, store);
  mountCrowdRoutes(ctx.router, ctx, store); // slidere aglomerație (panou operator)
}

export { RoutingStore, defaultStore } from './store';
export { shortestPath, dijkstraAll } from './dijkstra';
export { buildAdjacency, validateGraph, nearestNode } from './graph';

import type { ModuleContext } from './types';
import { defaultStore, RoutingStore } from './store';
import { mountRoutingRoutes } from './routing.router';
import { mountCrowdRoutes } from './crowd.router';
import { mountResponderRoutes } from './responders.router';
import { mountLineupRoutes } from './lineup.router';
import { ResponderStore } from './responders';

// un singur set de echipaje per RoutingStore (testele primesc store-uri proaspete)
const respondersByStore = new WeakMap<RoutingStore, ResponderStore>();
export function respondersFor(store: RoutingStore) {
  let r = respondersByStore.get(store);
  if (!r) respondersByStore.set(store, (r = new ResponderStore(store, { speed: Number(process.env.RESPONDER_SPEED) || undefined })));
  return r;
}

/** Montat de server.ts al Anei: registerModule({ router, db, eventBus, requireRole }). */
export function registerModule(ctx: ModuleContext, store: RoutingStore = defaultStore) {
  mountRoutingRoutes(ctx.router, ctx, store);
  mountCrowdRoutes(ctx.router, ctx, store); // slidere aglomerație (panou operator)
  mountResponderRoutes(ctx.router, ctx, store, respondersFor(store)); // echipaje SOS live (simulare)
  mountLineupRoutes(ctx.router, store); // EVE-08 lineup
}

export { RoutingStore, defaultStore } from './store';
export { shortestPath, dijkstraAll } from './dijkstra';
export { buildAdjacency, validateGraph, nearestNode } from './graph';
export { ResponderStore, positionAt, DEFAULT_TEAMS } from './responders';

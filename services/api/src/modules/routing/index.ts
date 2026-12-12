import type { ModuleContext } from './types';
import { defaultStore, RoutingStore } from './store';
import { mountRoutingRoutes } from './routing.router';
import { mountCrowdRoutes } from './crowd.router';
import { mountResponderRoutes } from './responders.router';
import { mountStandRoutes } from './stands.router';
import { mountLineupRoutes } from './lineup.router';
import { mountAdvisoryRoutes } from './advisories.router';
import { mountCrewSosRoutes } from './crew-sos.router';
import { ResponderStore } from './responders';
import { PresenceStore } from './presence';
import { CrowdSimulator } from './crowd-sim';
import { mountPresenceRoutes, startPresenceLoop } from './presence.router';
import { EvacuationStore } from './evacuation';
import { mountEvacuationRoutes } from './evacuation.router';

// un singur set de echipaje per RoutingStore (testele primesc store-uri proaspete)
const respondersByStore = new WeakMap<RoutingStore, ResponderStore>();
export function respondersFor(store: RoutingStore) {
  let r = respondersByStore.get(store);
  if (!r) respondersByStore.set(store, (r = new ResponderStore(store, { speed: Number(process.env.RESPONDER_SPEED) || undefined })));
  return r;
}

// aglomerație live: un PresenceStore + simulator per RoutingStore
const presenceByStore = new WeakMap<RoutingStore, { presence: PresenceStore; sim: CrowdSimulator; evacuation: EvacuationStore }>();
export function presenceFor(store: RoutingStore) {
  let p = presenceByStore.get(store);
  if (!p) {
    const presence = new PresenceStore(store);
    const evacuation = new EvacuationStore(store);
    p = { presence, evacuation, sim: new CrowdSimulator(store, presence, { count: Number(process.env.CROWD_SIM_COUNT) || undefined, speed: Number(process.env.CROWD_SIM_SPEED) || undefined }) };
    p.sim.evacuation = p.evacuation;
    presenceByStore.set(store, p);
  }
  return p;
}

/** Montat de server.ts al Anei: registerModule({ router, db, eventBus, requireRole }). */
export function registerModule(ctx: ModuleContext, store: RoutingStore = defaultStore) {
  mountRoutingRoutes(ctx.router, ctx, store);
  mountCrowdRoutes(ctx.router, ctx, store); // slidere aglomerație (panou operator)
  mountResponderRoutes(ctx.router, ctx, store, respondersFor(store)); // echipaje SOS live (simulare)
  mountLineupRoutes(ctx.router, store); // EVE-08 lineup
  mountStandRoutes(ctx.router, store); // 🧭 Explorează: standuri fictive pe categorii
  mountAdvisoryRoutes(ctx.router, ctx, store); // anunțuri operator -> public
  mountCrewSosRoutes(ctx.router); // 🆘 SOS anunțat prietenilor din gașcă
  // aglomerație live din telefoane (anonim) + simulator de participanți pentru demo
  const { presence, sim, evacuation } = presenceFor(store);
  mountPresenceRoutes(ctx.router, ctx, store, presence, sim);
  mountEvacuationRoutes(ctx.router, ctx, store, evacuation, presence); // exercițiu de evacuare (simulat)
  // în teste nu pornim bucla; pe server da (CROWD_SIM=off oprește simularea, telefoanele reale merg oricum)
  if (!process.env.VITEST) {
    if (process.env.CROWD_SIM !== 'off') sim.start();
    startPresenceLoop(ctx, store, presence, sim);
  }
}

export { RoutingStore, defaultStore } from './store';
export { shortestPath, dijkstraAll } from './dijkstra';
export { buildAdjacency, validateGraph, nearestNode } from './graph';
export { ResponderStore, positionAt, DEFAULT_TEAMS } from './responders';
export { PresenceStore, densityPenalty } from './presence';
export { CrowdSimulator } from './crowd-sim';
export { EvacuationStore, exitNodes } from './evacuation';

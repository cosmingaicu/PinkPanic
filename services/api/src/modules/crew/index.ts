import type { ModuleContext } from '../routing/types';
import { defaultStore, RoutingStore } from '../routing/store';
import { mountCrewRoutes } from './crew.router';

export function registerModule(ctx: ModuleContext, store: RoutingStore = defaultStore) {
  mountCrewRoutes(ctx.router, store);
}

export { computeMeetpoint, NO_ROUTE_MESSAGE } from './meetpoint';

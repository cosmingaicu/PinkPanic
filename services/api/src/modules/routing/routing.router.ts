import type { Router } from 'express';
import type { ModuleContext } from './types';
import { RoutingStore } from './store';
import { buildAdjacency } from './graph';
import { shortestPath } from './dijkstra';
import { NO_ROUTE_MESSAGE } from '../crew/meetpoint';

const isStringArray = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === 'string');

export function mountRoutingRoutes(router: Router, ctx: ModuleContext, store: RoutingStore) {
  // GET /api/map — graful + blocajele curente
  router.get('/api/map', (_req, res) => {
    res.json(store.currentMap());
  });

  // GET /api/routes/version — citit la reconnect (T5)
  router.get('/api/routes/version', (_req, res) => {
    res.json({
      routeVersion: store.routeVersion,
      closedEdges: store.closedEdges,
      reason: store.reason,
      updatedAt: store.updatedAt,
    });
  });

  // POST /api/routes/plan { from, to } — Smart Routing (EVE-05)
  router.post('/api/routes/plan', (req, res) => {
    const { from, to } = req.body ?? {};
    if (typeof from !== 'string' || typeof to !== 'string') {
      return res.status(400).json({ error: 'from și to (id-uri de nod) sunt obligatorii' });
    }
    if (!store.hasNode(from) || !store.hasNode(to)) {
      return res.status(404).json({ error: 'nod necunoscut', from, to });
    }
    const path = shortestPath(buildAdjacency(store.routingGraph(), store.closedEdges), from, to);
    if (!path.found) {
      return res.json({ status: 'no_route', message: NO_ROUTE_MESSAGE, routeVersion: store.routeVersion });
    }
    res.json({ status: 'ok', routeVersion: store.routeVersion, ...path });
  });

  // POST /api/routes/publish { closedEdges, reason?, affectedZones?, expectedVersion? }
  // Panoul operatorului „Publish alternative route” -> route.published pe eventBus.
  const guard = ctx.requireRole ? [ctx.requireRole('operator')] : [];
  router.post('/api/routes/publish', ...guard, async (req, res) => {
    const { closedEdges, reason, affectedZones, expectedVersion, simulated } = req.body ?? {};
    if (!isStringArray(closedEdges)) {
      return res.status(400).json({ error: 'closedEdges trebuie să fie o listă de id-uri de muchii' });
    }
    const unknown = closedEdges.filter((id) => !store.hasEdge(id));
    if (unknown.length) {
      return res.status(400).json({ error: 'muchii inexistente', unknown });
    }
    if (affectedZones !== undefined && !isStringArray(affectedZones)) {
      return res.status(400).json({ error: 'affectedZones trebuie să fie o listă de string-uri' });
    }
    if (expectedVersion !== undefined && expectedVersion !== store.routeVersion) {
      return res.status(409).json({ error: 'versiune depășită', routeVersion: store.routeVersion });
    }
    const event = store.publish({
      closedEdges,
      reason: typeof reason === 'string' ? reason : undefined,
      affectedZones,
      simulated: typeof simulated === 'boolean' ? simulated : true,
    });
    await ctx.eventBus.publish(event);
    res.status(201).json(event);
  });
}

import type { Router } from 'express';
import type { ModuleContext } from './types';
import type { RoutingStore } from './store';

/** Limite pentru sliderele din panoul operatorului (date sintetice, demo). */
export const CROWD_LIMITS = {
  crowdPenalty: { min: 1, max: 3 }, // multiplicator pe meters
  crowd: { min: 0, max: 200 }, // metri echivalenți la un loc
} as const;

const inRange = (v: unknown, r: { min: number; max: number }): v is number =>
  typeof v === 'number' && Number.isFinite(v) && v >= r.min && v <= r.max;

/**
 * POST /api/routes/crowd       { edgeId, crowdPenalty } sau { nodeId, crowd }, expectedVersion?
 * POST /api/routes/crowd/reset
 * Ambele cresc routeVersion și emit route.published (closedEdges neschimbate),
 * ca telefoanele să recoloreze harta și să recalculeze traseele.
 */
export function mountCrowdRoutes(router: Router, ctx: ModuleContext, store: RoutingStore) {
  const guard = ctx.requireRole ? [ctx.requireRole('operator')] : [];

  router.post('/api/routes/crowd', ...guard, async (req, res) => {
    const { edgeId, crowdPenalty, nodeId, crowd, expectedVersion, simulated } = req.body ?? {};
    const isEdge = typeof edgeId === 'string';
    const isNode = typeof nodeId === 'string';
    if (isEdge === isNode) {
      return res.status(400).json({ error: 'trimite fie { edgeId, crowdPenalty }, fie { nodeId, crowd }' });
    }
    if (isEdge && !inRange(crowdPenalty, CROWD_LIMITS.crowdPenalty)) {
      return res.status(400).json({ error: 'crowdPenalty trebuie să fie între 1 și 3' });
    }
    if (isNode && !inRange(crowd, CROWD_LIMITS.crowd)) {
      return res.status(400).json({ error: 'crowd trebuie să fie între 0 și 200' });
    }
    if (isEdge && !store.hasEdge(edgeId)) return res.status(404).json({ error: 'muchie necunoscută', edgeId });
    if (isNode && !store.hasNode(nodeId)) return res.status(404).json({ error: 'nod necunoscut', nodeId });
    if (expectedVersion !== undefined && expectedVersion !== store.routeVersion) {
      return res.status(409).json({ error: 'versiune depășită', routeVersion: store.routeVersion });
    }
    const sim = typeof simulated === 'boolean' ? simulated : true;
    const event = isEdge
      ? store.setCrowd({ edgeId, crowdPenalty, simulated: sim })
      : store.setCrowd({ nodeId, crowd, simulated: sim });
    await ctx.eventBus.publish(event);
    res.status(201).json(event);
  });

  router.post('/api/routes/crowd/reset', ...guard, async (req, res) => {
    const event = store.resetCrowd(typeof req.body?.simulated === 'boolean' ? req.body.simulated : true);
    await ctx.eventBus.publish(event);
    res.status(201).json(event);
  });
}

import { randomUUID } from 'node:crypto';
import type { Router } from 'express';
import type { ModuleContext } from './types';
import type { RoutingStore } from './store';
import type { PresenceStore } from './presence';
import type { CrowdSimulator } from './crowd-sim';
import type { CrowdUpdatedEvent } from '../../../../../packages/contracts/src/events';

/** Evenimentul crowd.updated (doar numere agregate, fără persoane). */
export function crowdUpdatedEvent(store: RoutingStore, agg: ReturnType<PresenceStore['aggregate']>, simulated: boolean): CrowdUpdatedEvent {
  return {
    eventId: `evt-crowd-${randomUUID()}`,
    type: 'crowd.updated',
    occurredAt: agg.updatedAt,
    festivalId: store.graph.festivalId,
    schemaVersion: 1,
    simulated,
    payload: {
      levelsVersion: agg.levelsVersion,
      total: agg.total,
      hot: agg.hot.map((h) => ({ nodeId: h.id, count: h.count, level: h.level })),
    },
  };
}

/**
 * POST   /api/presence              { deviceId, x, y } | { deviceId, nodeId }  (anonim)
 * DELETE /api/presence/:deviceId    opt-out: uită-mă imediat
 * GET    /api/presence/heat         aglomerația live + puncte gri anonime
 * GET    /api/presence/sim          starea simulatorului
 * POST   /api/presence/sim          { running?, count?, speed? }  (operator)
 */
export function mountPresenceRoutes(router: Router, ctx: ModuleContext, store: RoutingStore, presence: PresenceStore, sim: CrowdSimulator) {
  router.post('/api/presence', (req, res) => {
    const { deviceId, x, y, nodeId, energy } = req.body ?? {};
    const r = presence.ping(deviceId, { x, y, nodeId, energy });
    if (!r.ok) return res.status(r.status).json({ error: r.error });
    res.status(202).json({ nodeId: r.nodeId, ttlSec: r.ttlSec });
  });

  router.delete('/api/presence/:deviceId', (req, res) => {
    presence.forget(req.params.deviceId);
    res.status(204).end();
  });

  router.get('/api/presence/heat', (_req, res) => {
    res.json({ ...presence.aggregate(), headliner: sim.running ? sim.headliner() : null, simRunning: sim.running });
  });

  const simState = () => ({ running: sim.running, count: sim.count, speed: sim.opts.speed, headliner: sim.running ? sim.headliner() : null });
  router.get('/api/presence/sim', (_req, res) => res.json(simState()));

  const guard = ctx.requireRole ? [ctx.requireRole('operator')] : [];
  router.post('/api/presence/sim', ...guard, async (req, res) => {
    const { running, count, speed } = req.body ?? {};
    if (count !== undefined && !(Number.isInteger(count) && count >= 0 && count <= 5000)) {
      return res.status(400).json({ error: 'count: 0-5000' });
    }
    if (speed !== undefined && !(typeof speed === 'number' && speed >= 0.5 && speed <= 20)) {
      return res.status(400).json({ error: 'speed: 0.5-20' });
    }
    if (running === false) sim.stop();
    else if (running === true || count !== undefined || speed !== undefined) {
      sim.start(Date.now(), { ...(count !== undefined ? { count } : {}), ...(speed !== undefined ? { speed } : {}) });
    }
    const { changed, aggregate } = presence.tick();
    if (changed) await ctx.eventBus.publish(crowdUpdatedEvent(store, aggregate, true));
    res.json(simState());
  });
}

/**
 * Bucla serverului: simulatorul face un pas la 1 s, aglomerația se recalculează la 5 s,
 * iar când o zonă își schimbă culoarea publicăm crowd.updated pe eventBus (WS-ul Anei).
 */
export function startPresenceLoop(ctx: ModuleContext, store: RoutingStore, presence: PresenceStore, sim: CrowdSimulator) {
  let n = 0;
  const timer = setInterval(async () => {
    const now = Date.now();
    sim.step(now);
    if (++n % 5 === 0) {
      const { changed, aggregate } = presence.tick(now);
      if (changed && aggregate.total > 0) await ctx.eventBus.publish(crowdUpdatedEvent(store, aggregate, aggregate.real === 0));
    }
  }, 1000);
  timer.unref?.();
  return () => clearInterval(timer);
}

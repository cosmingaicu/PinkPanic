import { randomUUID } from 'node:crypto';
import type { Router } from 'express';
import type { ModuleContext } from './types';
import type { RoutingStore } from './store';
import type { EvacuationStore } from './evacuation';
import type { PresenceStore } from './presence';
import type { EvacuationDrillEvent } from '../../../../../packages/contracts/src/events';

function drillEvent(store: RoutingStore, ev: NonNullable<EvacuationStore['current']>, active: boolean): EvacuationDrillEvent {
  return {
    eventId: `evt-evac-${randomUUID()}`,
    type: 'evacuation.drill',
    occurredAt: new Date().toISOString(),
    festivalId: store.graph.festivalId,
    schemaVersion: 1,
    simulated: true, // mereu exercițiu/demo
    payload: { active, evacuationId: ev.id, zoneNodeId: ev.zoneNodeId, affected: ev.affected, exits: ev.exits, ...(ev.reason ? { reason: ev.reason } : {}) },
  };
}

/**
 * POST   /api/evacuate          { zoneNodeId, radiusM?, reason? }   (operator) exercițiu de evacuare SIMULAT
 * DELETE /api/evacuate          oprește exercițiul
 * GET    /api/evacuate          starea + câți oameni sunt la fiecare ieșire
 * GET    /api/evacuate/route?node=ID   telefonul: „sunt în zonă? spre ce ieșire merg?”
 */
export function mountEvacuationRoutes(router: Router, ctx: ModuleContext, store: RoutingStore, evac: EvacuationStore, presence: PresenceStore) {
  const guard = ctx.requireRole ? [ctx.requireRole('operator')] : [];

  const state = () => {
    const ev = evac.current;
    if (!ev) return { active: false, note: 'Exercițiu simulat; date orientative, nu sistem real de evacuare.' };
    const agg = presence.aggregate();
    const count = (id: string) => agg.nodes.find((n) => n.id === id)?.count ?? 0;
    const inZone = ev.affected.reduce((a, id) => a + count(id), 0);
    return {
      active: true,
      ...ev,
      note: 'Exercițiu simulat; date orientative, nu sistem real de evacuare.',
      inZone,
      exitsNow: ev.exits.map((id) => ({ id, label: store.graph.nodes.find((n) => n.id === id)!.label, people: count(id), assigned: ev.assigned[id] })),
    };
  };

  router.get('/api/evacuate', (_req, res) => res.json(state()));

  router.post('/api/evacuate', ...guard, async (req, res) => {
    const { zoneNodeId, radiusM, reason } = req.body ?? {};
    if (typeof zoneNodeId !== 'string' || !store.hasNode(zoneNodeId)) return res.status(400).json({ error: 'zoneNodeId: un loc de pe hartă' });
    if (radiusM !== undefined && !(typeof radiusM === 'number' && radiusM >= 30 && radiusM <= 400)) return res.status(400).json({ error: 'radiusM: 30-400' });
    const ev = evac.start(zoneNodeId, { radiusM, reason: typeof reason === 'string' ? reason.slice(0, 140) : undefined });
    store.edgeMultiplier = (e) => evac.penaltyFor(e);
    await ctx.eventBus.publish(drillEvent(store, ev, true));
    res.status(201).json(state());
  });

  router.delete('/api/evacuate', ...guard, async (_req, res) => {
    const was = evac.stop();
    store.edgeMultiplier = null;
    if (was) await ctx.eventBus.publish(drillEvent(store, was, false));
    res.json({ active: false });
  });

  router.get('/api/evacuate/route', (req, res) => {
    const node = String(req.query.node ?? '');
    if (!store.hasNode(node)) return res.status(400).json({ error: 'node necunoscut' });
    if (!evac.current) return res.json({ active: false });
    if (!evac.isAffected(node)) return res.json({ active: true, affected: false, zoneLabel: evac.current.zoneLabel, zone: evac.current.affected });
    const r = evac.exitFor(node, true);
    res.json({ active: true, affected: true, zoneLabel: evac.current.zoneLabel, zone: evac.current.affected, ...(r ?? { exit: null }) });
  });
}

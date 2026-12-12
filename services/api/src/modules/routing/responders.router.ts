import type { Router } from 'express';
import type { ModuleContext } from './types';
import type { RoutingStore } from './store';
import { ResponderError, ResponderStore } from './responders';

/**
 * Echipaje SOS pe hartă (simulare). Endpointuri:
 *  GET  /api/responders                    -> snapshot (echipaje + misiuni + serverTime)
 *  GET  /api/responders/:sosId             -> misiunea pentru un SOS (404 dacă nu există)
 *  POST /api/responders/dispatch           { sosId, category?, nodeId | x,y, teamId?, speed? }
 *  POST /api/responders/:sosId/target      { nodeId | x,y }  (persoana s-a mutat)
 *  POST /api/responders/:sosId/finish      (rezolvat / anulat -> echipajul e liber)
 */
export function mountResponderRoutes(router: Router, ctx: ModuleContext, routing: RoutingStore, responders: ResponderStore) {
  const nodeFrom = (body: any): string | undefined => {
    if (typeof body?.nodeId === 'string') return body.nodeId;
    if (Number.isFinite(body?.x) && Number.isFinite(body?.y)) {
      // locația liberă se „lipește” de cel mai apropiat punct al grafului
      let best: string | undefined;
      let bd = Infinity;
      for (const n of routing.graph.nodes) {
        const d = (n.x - body.x) ** 2 + (n.y - body.y) ** 2;
        if (d < bd) { bd = d; best = n.id; }
      }
      return best;
    }
    return undefined;
  };
  const fail = (res: any, err: unknown) => {
    if (err instanceof ResponderError) return res.status(err.status).json({ error: err.message });
    throw err;
  };

  router.get('/api/responders', (_req, res) => {
    // o alee închisă între timp? echipajele ocolesc (verificat la fiecare citire)
    for (const mv of responders.checkClosures()) ctx.eventBus.publish(responders.event('responder.rerouted', mv));
    res.json(responders.snapshot());
  });

  router.get('/api/responders/:sosId', (req, res) => {
    for (const mv of responders.checkClosures()) ctx.eventBus.publish(responders.event('responder.rerouted', mv));
    const m = responders.get(req.params.sosId);
    if (!m) return res.status(404).json({ error: 'misiune inexistentă' });
    res.json({ serverTime: new Date().toISOString(), mission: m });
  });

  router.post('/api/responders/dispatch', async (req, res) => {
    const { sosId, category, teamId, speed } = req.body ?? {};
    if (typeof sosId !== 'string' || !sosId) return res.status(400).json({ error: 'sosId e obligatoriu' });
    const nodeId = nodeFrom(req.body);
    if (!nodeId) return res.status(400).json({ error: 'nodeId sau x,y obligatorii' });
    try {
      const out = responders.dispatch({ sosId, category, nodeId, teamId, speed: Number.isFinite(speed) ? speed : undefined });
      if (out.created) await ctx.eventBus.publish(responders.event('responder.dispatched', out.mission));
      res.status(out.created ? 201 : 200).json(out.mission);
    } catch (err) {
      fail(res, err);
    }
  });

  router.post('/api/responders/:sosId/target', async (req, res) => {
    const nodeId = nodeFrom(req.body);
    if (!nodeId) return res.status(400).json({ error: 'nodeId sau x,y obligatorii' });
    try {
      const before = responders.get(req.params.sosId)?.reroutes;
      const mv = responders.retarget(req.params.sosId, nodeId);
      if (mv.reroutes !== before) await ctx.eventBus.publish(responders.event('responder.rerouted', mv));
      res.json(mv);
    } catch (err) {
      fail(res, err);
    }
  });

  router.post('/api/responders/:sosId/finish', (req, res) => {
    try {
      responders.finish(req.params.sosId);
      res.json({ ok: true });
    } catch (err) {
      fail(res, err);
    }
  });
}

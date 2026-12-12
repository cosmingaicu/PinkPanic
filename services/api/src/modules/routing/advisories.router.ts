import { randomUUID } from 'node:crypto';
import type { Router } from 'express';
import type { ModuleContext } from './types';
import type { RoutingStore } from './store';

/**
 * Anunțuri scurte de la operator către public (ex. „Scena 2 e plină, încearcă Scena acustică”).
 * Evenimentul `crowd.advisory` pleacă pe eventBus (WS-ul Anei); telefoanele fără WS citesc GET.
 *  POST   /api/advisories      { message (≤140), level? info|warning, nodeId?, ttlMin? 1-60 }
 *  GET    /api/advisories      anunțurile încă valabile
 *  DELETE /api/advisories/:id
 */
export interface Advisory {
  id: string;
  message: string;
  level: 'info' | 'warning';
  nodeId?: string;
  createdAt: string;
  expiresAt: string;
}

const lists = new WeakMap<RoutingStore, Advisory[]>();
const listFor = (s: RoutingStore) => {
  let l = lists.get(s);
  if (!l) lists.set(s, (l = []));
  return l;
};

export function mountAdvisoryRoutes(router: Router, ctx: ModuleContext, store: RoutingStore, now: () => number = Date.now) {
  const guard = ctx.requireRole ? [ctx.requireRole('operator')] : [];
  const active = () => {
    const l = listFor(store);
    const t = now();
    for (let i = l.length - 1; i >= 0; i--) if (Date.parse(l[i].expiresAt) <= t) l.splice(i, 1);
    return l;
  };

  router.get('/api/advisories', (_req, res) => res.json({ serverTime: new Date(now()).toISOString(), advisories: active() }));

  router.post('/api/advisories', ...guard, async (req, res) => {
    const { message, level = 'info', nodeId, ttlMin = 10 } = req.body ?? {};
    if (typeof message !== 'string' || !message.trim() || message.length > 140) {
      return res.status(400).json({ error: 'message: 1-140 caractere' });
    }
    if (level !== 'info' && level !== 'warning') return res.status(400).json({ error: 'level: info | warning' });
    if (!(Number.isFinite(ttlMin) && ttlMin >= 1 && ttlMin <= 60)) return res.status(400).json({ error: 'ttlMin: 1-60' });
    if (nodeId !== undefined && !store.hasNode(nodeId)) return res.status(404).json({ error: 'nod necunoscut' });
    const t = now();
    const adv: Advisory = {
      id: `adv-${randomUUID()}`, message: message.trim(), level, ...(nodeId ? { nodeId } : {}),
      createdAt: new Date(t).toISOString(), expiresAt: new Date(t + ttlMin * 60_000).toISOString(),
    };
    const l = active();
    l.unshift(adv);
    l.splice(5); // maxim 5 anunțuri active
    await ctx.eventBus.publish({
      eventId: `evt-adv-${randomUUID()}`, type: 'crowd.advisory', occurredAt: adv.createdAt,
      festivalId: store.graph.festivalId, schemaVersion: 1, simulated: true, payload: adv,
    });
    res.status(201).json(adv);
  });

  router.delete('/api/advisories/:id', ...guard, (req, res) => {
    const l = active();
    const i = l.findIndex((a) => a.id === req.params.id);
    if (i < 0) return res.status(404).json({ error: 'anunț inexistent' });
    l.splice(i, 1);
    res.status(204).end();
  });
}

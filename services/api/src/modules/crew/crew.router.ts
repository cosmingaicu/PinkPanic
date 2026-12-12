import type { Router } from 'express';
import type { RoutingStore } from '../routing/store';
import { computeMeetpoint, type CrewMember } from './meetpoint';

const STATUSES = new Set(['sharing_on', 'sharing_off', 'stale', 'offline']);

export function mountCrewRoutes(router: Router, store: RoutingStore) {
  // POST /api/crew/meetpoint { members: [{ id, name?, status, nodeId? | x,y }], meetAt? }  (EVE-04)
  router.post('/api/crew/meetpoint', (req, res) => {
    const members = req.body?.members;
    if (!Array.isArray(members) || members.length === 0) {
      return res.status(400).json({ error: 'members trebuie să fie o listă nevidă' });
    }
    for (const m of members as CrewMember[]) {
      if (!m || typeof m.id !== 'string' || !STATUSES.has(m.status)) {
        return res.status(400).json({ error: 'fiecare membru are nevoie de id și status valid', member: m });
      }
      if (m.status !== 'sharing_on') continue; // poziția celor ascunși e ignorată (T4)
      const hasNode = typeof m.nodeId === 'string';
      const hasXY = typeof m.x === 'number' && typeof m.y === 'number';
      if (!hasNode && !hasXY) {
        return res.status(400).json({ error: `membrul ${m.id} nu poate fi localizat (lipsește nodeId sau x/y)` });
      }
      if (hasNode && !store.hasNode(m.nodeId!)) {
        return res.status(404).json({ error: `nod necunoscut pentru ${m.id}`, nodeId: m.nodeId });
      }
    }
    const meetAt = req.body?.meetAt;
    if (meetAt !== undefined) {
      if (typeof meetAt !== 'string' || !store.hasNode(meetAt)) {
        return res.status(404).json({ error: 'punct de întâlnire necunoscut', meetAt });
      }
      if (!store.graph.nodes.find((n) => n.id === meetAt)!.meetable) {
        return res.status(400).json({ error: 'acest loc nu e permis ca punct de întâlnire', meetAt });
      }
    }
    // nu trimitem înapoi coordonate pentru membrii ascunși
    const result = computeMeetpoint(store.routingGraph(), members, store.closedEdges, { meetAt });
    res.json({ routeVersion: store.routeVersion, ...result });
  });
}

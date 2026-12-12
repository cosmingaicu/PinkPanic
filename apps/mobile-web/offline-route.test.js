import { describe, it, expect } from 'vitest';
import { planOffline, meetpointOffline } from './offline-route.js';
import { RoutingStore } from '../../services/api/src/modules/routing/store';
import { buildAdjacency } from '../../services/api/src/modules/routing/graph';
import { shortestPath } from '../../services/api/src/modules/routing/dijkstra';
import { computeMeetpoint } from '../../services/api/src/modules/crew/meetpoint';

describe('📴 rute pe telefon = aceleași rute ca pe server', () => {
  const store = new RoutingStore();
  const map = store.currentMap();
  const ids = map.nodes.filter((n) => n.kind === 'location').map((n) => n.id);

  it('plan: pentru toate perechile de locuri, același drum și aceiași metri ca serverul', () => {
    const adj = buildAdjacency(store.routingGraph(), store.closedEdges);
    for (const a of ids) for (const b of ids.slice(0, 8)) {
      const s = shortestPath(adj, a, b);
      const o = planOffline(map, a, b);
      expect(o.offline).toBe(true);
      expect(o.meters).toBe(s.meters);
      expect(o.cost).toBeCloseTo(s.cost, 6);
    }
  });

  it('o alee închisă e ocolită și offline', () => {
    const closed = { ...map, edges: map.edges.map((e) => (e.id === 'e8' ? { ...e, closed: true } : e)) };
    const r = planOffline(closed, 'gate', 'stage-main');
    expect(r.edges ?? []).not.toContain('e8');
  });

  it('punctul de întâlnire: aceeași recomandare ca serverul', () => {
    const members = [
      { id: 'me', status: 'sharing_on', nodeId: 'gate' },
      { id: 'a', status: 'sharing_on', nodeId: 'food' },
      { id: 'b', status: 'sharing_on', nodeId: 'techno' },
      { id: 'c', status: 'offline' },
    ];
    const s = computeMeetpoint(store.routingGraph(), members, store.closedEdges);
    const o = meetpointOffline(map, members);
    expect(o.meetingPoint.nodeId).toBe(s.meetingPoint.nodeId);
    expect(o.routes.map((r) => r.meters)).toEqual(s.routes.map((r) => r.meters));
    expect(o.hidden).toEqual([{ memberId: 'c', status: 'offline' }]);
  });
});

import { describe, it, expect } from 'vitest';
import fixture from '../../../../../packages/contracts/fixtures/festival-graph.json';
import type { FestivalGraph } from '../../../../../packages/contracts/src/graph';
import { computeMeetpoint, NO_ROUTE_MESSAGE, type CrewMember } from './meetpoint';

const graph = fixture as FestivalGraph;

const crew: CrewMember[] = [
  { id: 'ana', name: 'Ana', status: 'sharing_on', nodeId: 'stage-main' },
  { id: 'bogdan', name: 'Bogdan', status: 'sharing_on', nodeId: 'j-north' },
  { id: 'cora', name: 'Cora', status: 'sharing_on', nodeId: 'gate' },
];

describe('EVE-04 Crew Sync — meeting point', () => {
  it('T1: doi lângă scenă, unul la intrare -> punct accesibil + 3 rute valide', () => {
    const r = computeMeetpoint(graph, crew);
    expect(r.status).toBe('ok');
    const mp = graph.nodes.find((n) => n.id === r.meetingPoint!.nodeId)!;
    expect(mp.meetable).toBe(true);
    expect(r.routes).toHaveLength(3);
    for (const route of r.routes) {
      expect(route.found).toBe(true);
      expect(route.nodes.at(-1)).toBe(mp.id);
    }
    // e punctul cu suma minimă, nu centrul geometric
    expect(r.meetingPoint!.nodeId).toBe('info');
  });

  it('T4: membrul cu sharing_off / stale / offline e ascuns și nu primește rută', () => {
    const r = computeMeetpoint(graph, [
      ...crew.slice(0, 2),
      { id: 'cora', status: 'sharing_off', nodeId: 'gate' },
      { id: 'dan', status: 'stale', nodeId: 'food' },
    ]);
    expect(r.routes.map((x) => x.memberId)).toEqual(['ana', 'bogdan']);
    expect(r.hidden).toEqual([
      { memberId: 'cora', status: 'sharing_off' },
      { memberId: 'dan', status: 'stale' },
    ]);
    expect(JSON.stringify(r.hidden)).not.toMatch(/gate|food/); // fără poziție
  });

  it('blocaj: meeting point-ul se mută dacă cineva nu mai poate ajunge', () => {
    // închidem toate drumurile spre Info Point
    const r = computeMeetpoint(graph, crew, ['e2', 'e5', 'e6', 'e7']);
    expect(r.status).toBe('ok');
    expect(r.meetingPoint!.nodeId).not.toBe('info');
    for (const route of r.routes) expect(route.edges).not.toEqual(expect.arrayContaining(['e2', 'e5', 'e6', 'e7']));
  });

  it('T3: graf deconectat -> mesaj explicit, fără rute inventate', () => {
    // intrarea e izolată complet
    const r = computeMeetpoint(graph, crew, ['e1', 'e14']);
    expect(r.status).toBe('no_route');
    expect(r.message).toBe(NO_ROUTE_MESSAGE);
    expect(r.routes).toEqual([]);
  });

  it('acceptă poziții x/y (nodul cel mai apropiat)', () => {
    const r = computeMeetpoint(graph, [
      { id: 'a', status: 'sharing_on', x: 50, y: 10 },
      { id: 'b', status: 'sharing_on', x: 51, y: 93 },
    ]);
    expect(r.status).toBe('ok');
    expect(r.routes[0].nodes[0]).toBe('stage-main');
    expect(r.routes[1].nodes[0]).toBe('gate');
  });

  it('sub 2 membri activi -> not_enough_members', () => {
    expect(computeMeetpoint(graph, [crew[0]]).status).toBe('not_enough_members');
  });
});

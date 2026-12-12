import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { materializeLineup, zonedToUtc, type LineupFixture } from './lineup';
import { RoutingStore } from './store';
import { createDevApp } from './dev-server';
import graph from './__fixtures__/graph-v1.json';
import type { FestivalGraph } from '../../../../../packages/contracts/src/graph';

const G = graph as FestivalGraph;
const fx: LineupFixture = {
  festivalId: 't', timezone: 'Europe/Bucharest', dayStartsAt: '06:00',
  sets: [
    { id: 'a', stageNodeId: 'stage-main', artist: 'A', start: '20:00', end: '22:00' },
    { id: 'b', stageNodeId: 'stage-main', artist: 'B', start: '23:00', end: '01:00' },
    { id: 'c', stageNodeId: 'nu-exista', artist: 'C', start: '20:00', end: '21:00' },
  ],
};

describe('EVE-08 lineup', () => {
  it('zonedToUtc: București e UTC+2 iarna, UTC+3 vara', () => {
    expect(new Date(zonedToUtc(2026, 12, 12, 20 * 60, 'Europe/Bucharest')).toISOString()).toBe('2026-12-12T18:00:00.000Z');
    expect(new Date(zonedToUtc(2026, 7, 1, 20 * 60, 'Europe/Bucharest')).toISOString()).toBe('2026-07-01T17:00:00.000Z');
  });

  it('ancorat pe ziua curentă; setul de după miezul nopții trece în ziua următoare', () => {
    const out = materializeLineup(fx, G, Date.parse('2026-12-12T10:00:00Z'));
    expect(out.day).toBe('2026-12-12');
    expect(out.sets.map((s) => s.id)).toEqual(['a', 'b']); // scena inexistentă e ignorată
    expect(out.sets[1].startsAt).toBe('2026-12-12T21:00:00.000Z');
    expect(out.sets[1].endsAt).toBe('2026-12-12T23:00:00.000Z');
    expect(out.sets[0].stageLabel).toBe('Scena principală');
  });

  it('la 02:00 noaptea suntem încă în ziua precedentă a festivalului', () => {
    const out = materializeLineup(fx, G, Date.parse('2026-12-13T00:30:00Z')); // 02:30 local
    expect(out.day).toBe('2026-12-12');
  });

  it('GET /api/lineup întoarce seturi + scene din graf', async () => {
    const { app } = createDevApp(new RoutingStore());
    const res = await request(app).get('/api/lineup?now=2026-12-12T12:00:00Z').expect(200);
    expect(res.body.sets.length).toBeGreaterThan(10);
    expect(res.body.stages.length).toBeGreaterThanOrEqual(2);
    expect(res.body.sets.every((s: any) => s.startsAt < s.endsAt)).toBe(true);
  });
});

describe('🧭 GET /api/stands', () => {
  it('toate standurile au categorie cunoscută, nod existent și poziție pe hartă', async () => {
    const { createDevApp } = await import('./dev-server');
    const { RoutingStore } = await import('./store');
    const store = new RoutingStore();
    const r = await request(createDevApp(store).app).get('/api/stands').expect(200);
    expect(r.body.stands.length).toBeGreaterThanOrEqual(40);
    for (const s of r.body.stands) {
      expect(r.body.categories[s.category]).toBeTruthy();
      expect(store.hasNode(s.nodeId)).toBe(true);
      expect(s.x).toBeGreaterThan(0); expect(s.x).toBeLessThan(100);
    }
    expect(new Set(r.body.stands.map((s: { id: string }) => s.id)).size).toBe(r.body.stands.length);
  });
});

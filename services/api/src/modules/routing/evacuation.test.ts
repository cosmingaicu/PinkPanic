import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { createDevApp } from './dev-server';
import { RoutingStore } from './store';
import { PresenceStore } from './presence';
import { CrowdSimulator } from './crowd-sim';
import { EvacuationStore, exitNodes } from './evacuation';
import { buildAdjacency } from './graph';
import { shortestPath } from './dijkstra';

const T0 = 1_800_000_000_000;

describe('Exercițiu de evacuare (simulat)', () => {
  it('ieșirile = intrare, parcare, shuttle + ieșirile de urgență', () => {
    const store = new RoutingStore();
    expect(exitNodes(store.graph).sort()).toEqual(['exit-e', 'exit-n', 'exit-nw', 'gate', 'parking', 'shuttle']);
  });

  it('zona = locurile din raza aleasă; ieșirile nu sunt în zonă', () => {
    const evac = new EvacuationStore(new RoutingStore());
    const ev = evac.start('stage-main', { radiusM: 120 });
    expect(ev.affected).toContain('stage-main');
    expect(ev.affected).not.toContain('gate');
    expect(ev.exits.length).toBeGreaterThanOrEqual(3);
  });

  it('mulțimea se împarte pe mai multe ieșiri (nu toți la aceeași)', () => {
    const evac = new EvacuationStore(new RoutingStore());
    evac.start('stage-main', { radiusM: 120 });
    const used = new Set<string>();
    for (let i = 0; i < 600; i++) used.add(evac.exitFor('stage-main')!.exit);
    expect(used.size).toBeGreaterThanOrEqual(2);
    const counts = Object.values(evac.current!.assigned).filter((c) => c > 0);
    expect(Math.max(...counts)).toBeLessThan(600); // nicio ieșire nu primește pe toată lumea
  });

  it('ceilalți ocolesc zona evacuată', () => {
    const store = new RoutingStore();
    const evac = new EvacuationStore(store);
    const before = shortestPath(buildAdjacency(store.routingGraph()), 'food', 'stage-second');
    const ev = evac.start('info', { radiusM: 40 });
    store.edgeMultiplier = (e) => evac.penaltyFor(e);
    const after = shortestPath(buildAdjacency(store.routingGraph()), 'food', 'stage-second');
    expect(after.found).toBe(true);
    if (before.nodes.some((n) => ev.affected.includes(n))) {
      expect(after.nodes.filter((n) => ev.affected.includes(n)).length).toBeLessThan(before.nodes.filter((n) => ev.affected.includes(n)).length);
    }
    expect(after.cost).toBeGreaterThanOrEqual(before.cost);
  });

  it('simulatorul: oamenii din zonă ajung la ieșiri, zona se golește', () => {
    const store = new RoutingStore();
    const presence = new PresenceStore(store);
    const evac = new EvacuationStore(store);
    const sim = new CrowdSimulator(store, presence, { count: 500, speed: 8, seed: 11 });
    sim.evacuation = evac;
    sim.start(T0);
    let t = T0;
    for (let s = 0; s < 20; s++) sim.step((t += 1000));
    const ev = evac.start('stage-main', { radiusM: 120, now: t });
    const inZone = () => presence.tick(t).aggregate.nodes.filter((n) => ev.affected.includes(n.id)).reduce((a, n) => a + n.count, 0);
    const before = inZone();
    expect(before).toBeGreaterThan(20);
    for (let s = 0; s < 120; s++) sim.step((t += 1000));
    expect(inZone()).toBeLessThan(before * 0.2);
    const atExits = presence.tick(t).aggregate.nodes.filter((n) => ev.exits.includes(n.id) && n.count > 0);
    expect(atExits.length).toBeGreaterThanOrEqual(2);
  });

  it('API: pornește/oprește, telefonul primește ieșirea, evenimente evacuation.drill', async () => {
    const store = new RoutingStore();
    const { app, events } = createDevApp(store);
    await request(app).post('/api/evacuate').send({ zoneNodeId: 'nope' }).expect(400);
    const on = await request(app).post('/api/evacuate').send({ zoneNodeId: 'techno', radiusM: 100, reason: 'exercițiu' }).expect(201);
    expect(on.body).toMatchObject({ active: true, zoneNodeId: 'techno' });
    expect(on.body.note).toMatch(/simulat/);
    expect(events.at(-1)).toMatchObject({ type: 'evacuation.drill', simulated: true, payload: { active: true } });
    const r = (await request(app).get('/api/evacuate/route?node=techno')).body;
    expect(r).toMatchObject({ active: true, affected: true });
    expect(r.nodes[0]).toBe('techno');
    expect(on.body.exits).toContain(r.exit);
    const outside = (await request(app).get('/api/evacuate/route?node=gate')).body;
    expect(outside.affected).toBe(false);
    await request(app).delete('/api/evacuate').expect(200);
    expect(events.at(-1)?.payload).toMatchObject({ active: false });
    expect(store.edgeMultiplier).toBeNull();
  });
});

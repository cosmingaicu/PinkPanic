import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { createDevApp } from './dev-server';
import { RoutingStore } from './store';
import { PresenceStore, densityPenalty } from './presence';
import { CrowdSimulator } from './crowd-sim';

const T0 = 1_800_000_000_000;
const id = (i: number) => `phone-${String(i).padStart(4, '0')}`;

describe('Aglomerație live din telefoane (PresenceStore)', () => {
  let store: RoutingStore;
  let presence: PresenceStore;
  beforeEach(() => {
    store = new RoutingStore();
    presence = new PresenceStore(store);
  });

  it('validează ping-ul: id anonim, nod existent, poziție în festival, anti-spam', () => {
    expect(presence.ping('scurt', { nodeId: 'gate' }, T0)).toMatchObject({ ok: false, status: 400 });
    expect(presence.ping(id(1), { nodeId: 'nu-exista' }, T0)).toMatchObject({ ok: false, status: 404 });
    expect(presence.ping(id(1), { x: 500, y: 10 }, T0)).toMatchObject({ ok: false, status: 400 });
    expect(presence.ping(id(1), {}, T0)).toMatchObject({ ok: false, status: 400 });
    expect(presence.ping(id(1), { nodeId: 'food' }, T0)).toMatchObject({ ok: true, nodeId: 'food' });
    expect(presence.ping(id(1), { nodeId: 'food' }, T0 + 1000)).toMatchObject({ ok: false, status: 429 });
    expect(presence.ping(id(1), { nodeId: 'bar' }, T0 + 5000)).toMatchObject({ ok: true, nodeId: 'bar' });
  });

  it('100 de telefoane la Food court -> loc „aglomerat” pe hartă, fără nicio setare din panou', () => {
    for (let i = 0; i < 100; i++) presence.ping(id(i), { nodeId: 'food' }, T0);
    const { changed, aggregate } = presence.tick(T0);
    expect(changed).toBe(true);
    expect(aggregate.total).toBe(100);
    expect(aggregate.nodes.find((n) => n.id === 'food')).toMatchObject({ count: 100, level: 'high' });
    expect(aggregate.hot[0]).toMatchObject({ id: 'food', label: 'Food court', count: 100 });
    const map = store.currentMap();
    expect(map.crowdSource).toBe('live');
    expect(map.nodes.find((n) => n.id === 'food')!.crowdLevel).toBe('high');
    // locurile fără oameni devin libere (valorile demo din fixture nu mai contează)
    expect(map.nodes.find((n) => n.id === 'stage-main')!.crowdLevel).toBe('low');
  });

  it('o alee plină de lume costă mai mult la rutare (Dijkstra ocolește când se poate)', () => {
    const plan = () => {
      const g = store.routingGraph();
      return { g };
    };
    const g = plan().g;
    // aleea cea mai lungă pe hartă, ca mijlocul ei să fie departe de capete
    const byLen = [...g.edges].sort((a, b) => {
      const L = (e: typeof a) => {
        const p = g.nodes.find((n) => n.id === e.from)!, q = g.nodes.find((n) => n.id === e.to)!;
        return Math.hypot(p.x - q.x, p.y - q.y);
      };
      return L(b) - L(a);
    });
    const e = byLen[0];
    const a = g.nodes.find((n) => n.id === e.from)!, b = g.nodes.find((n) => n.id === e.to)!;
    for (let i = 0; i < 200; i++) presence.ping(id(i), { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, T0);
    const { aggregate } = presence.tick(T0);
    const live = aggregate.edges.find((x) => x.id === e.id)!;
    expect(live.count).toBe(200);
    expect(live.level).toBe('high');
    expect(store.routingGraph().edges.find((x) => x.id === e.id)!.crowdPenalty).toBe(densityPenalty(200, e.meters));
    expect(store.currentMap().edges.find((x) => x.id === e.id)!.crowdLevel).toBe('high');
  });

  it('telefoanele care nu mai trimit dispar după 90 s; opt-out șterge imediat', () => {
    presence.ping(id(1), { nodeId: 'bar' }, T0);
    presence.ping(id(2), { nodeId: 'bar' }, T0);
    presence.forget(id(2));
    expect(presence.tick(T0).aggregate.total).toBe(1);
    expect(presence.tick(T0 + 91_000).aggregate.total).toBe(0);
    expect(store.live).toBeNull(); // nimeni -> valori demo
    expect(store.currentMap().crowdSource).toBe('demo');
  });

  it('pe hartă apar doar puncte anonime; cele reale sunt mișcate puțin', () => {
    presence.ping(id(7), { nodeId: 'info' }, T0);
    const agg = presence.tick(T0).aggregate;
    expect(agg.dots).toHaveLength(2);
    expect(JSON.stringify(agg)).not.toContain(id(7));
    const info = store.graph.nodes.find((n) => n.id === 'info')!;
    expect(Math.abs(agg.dots[0] - info.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(agg.dots[1] - info.y)).toBeLessThanOrEqual(1);
  });

  it('operatorul poate încă forța o zonă (maximul dintre live și manual)', () => {
    presence.ping(id(1), { nodeId: 'merch' }, T0);
    presence.tick(T0);
    store.setCrowd({ nodeId: 'merch', crowd: 150 });
    expect(store.currentMap().nodes.find((n) => n.id === 'merch')!.crowdLevel).toBe('high');
  });

  it('trend: câți oameni au venit în ultimele ~2 minute', () => {
    for (let i = 0; i < 10; i++) presence.ping(id(i), { nodeId: 'techno' }, T0);
    presence.tick(T0);
    for (let i = 10; i < 50; i++) presence.ping(id(i), { nodeId: 'techno' }, T0 + 60_000);
    const agg = presence.tick(T0 + 60_000).aggregate;
    expect(agg.nodes.find((n) => n.id === 'techno')).toMatchObject({ count: 50, trend: 40 });
  });
});

describe('Simulator de participanți (demo)', () => {
  it('oamenii virtuali se mișcă pe alei și apar ca aglomerație; headliner-ul se rotește', () => {
    const store = new RoutingStore();
    const presence = new PresenceStore(store);
    const sim = new CrowdSimulator(store, presence, { count: 400, speed: 6, phaseMs: 60_000, seed: 3 });
    sim.start(T0);
    let t = T0;
    for (let s = 0; s < 90; s++) sim.step((t += 1000));
    const agg = presence.tick(t).aggregate;
    expect(agg.total).toBe(400);
    expect(agg.simulated).toBe(400);
    expect(agg.edges.some((e) => e.count > 0)).toBe(true); // unii merg pe alei
    expect(agg.nodes.filter((n) => n.count > 0).length).toBeGreaterThan(5);
    expect(sim.headliner(T0)).not.toBe(sim.headliner(T0 + 60_000));
    sim.stop();
    expect(presence.tick(t).aggregate.total).toBe(0);
  });

  it('nimeni nu traversează o alee închisă de operator', () => {
    const store = new RoutingStore();
    const presence = new PresenceStore(store);
    store.publish({ closedEdges: ['e8'] }); // singura alee spre scena principală
    const sim = new CrowdSimulator(store, presence, { count: 200, speed: 8, seed: 5 });
    sim.start(T0);
    let t = T0;
    for (let s = 0; s < 120; s++) sim.step((t += 1000));
    expect(presence.tick(t).aggregate.edges.find((e) => e.id === 'e8')!.count).toBe(0);
  });
});

describe('API /api/presence', () => {
  it('POST ping -> GET heat; DELETE = opt-out; simulatorul se pornește/oprește', async () => {
    const store = new RoutingStore();
    const { app, events } = createDevApp(store);
    await request(app).post('/api/presence').send({ deviceId: 'x' }).expect(400);
    const ok = await request(app).post('/api/presence').send({ deviceId: id(1), nodeId: 'gate' }).expect(202);
    expect(ok.body).toEqual({ nodeId: 'gate', ttlSec: 90 });
    const heat = (await request(app).get('/api/presence/heat')).body;
    expect(heat).toMatchObject({ total: 1, real: 1, simulated: 0, simRunning: false });
    await request(app).delete(`/api/presence/${id(1)}`).expect(204);

    await request(app).post('/api/presence/sim').send({ count: 9999 }).expect(400);
    const on = await request(app).post('/api/presence/sim').send({ running: true, count: 300 }).expect(200);
    expect(on.body).toMatchObject({ running: true, count: 300 });
    expect(events.at(-1)?.type).toBe('crowd.updated');
    const off = await request(app).post('/api/presence/sim').send({ running: false }).expect(200);
    expect(off.body.running).toBe(false);
  });
});

describe('🔊 Vibe Radar: energia locurilor + momente', () => {
  it('energia (0-100) vine doar ca număr; momentul apare la creștere bruscă și dispare când se liniștește', () => {
    const store = new RoutingStore();
    const presence = new PresenceStore(store);
    expect(presence.ping(id(1), { nodeId: 'food', energy: 150 }, T0)).toMatchObject({ ok: false, status: 400 });
    for (let i = 0; i < 20; i++) presence.ping(id(i), { nodeId: 'food', energy: 30 }, T0);
    let a = presence.tick(T0).aggregate;
    expect(a.nodes.find((n) => n.id === 'food')!.energy).toBe(30);
    expect(a.vibe).toBe(30);
    expect(a.moments).toEqual([]);
    // drop! aceiași oameni sar
    for (let i = 0; i < 20; i++) presence.ping(id(i), { nodeId: 'food', energy: 92 }, T0 + 30_000);
    a = presence.tick(T0 + 30_000).aggregate;
    expect(a.moments[0]).toMatchObject({ id: 'food', label: 'Food court', count: 20, energy: 92 });
    // se liniștesc -> momentul expiră
    for (let i = 0; i < 20; i++) presence.ping(id(i), { nodeId: 'food', energy: 20 }, T0 + 60_000);
    presence.tick(T0 + 60_000);
    for (let i = 0; i < 20; i++) presence.ping(id(i), { nodeId: 'food', energy: 20 }, T0 + 100_000);
    a = presence.tick(T0 + 100_000).aggregate;
    expect(a.moments).toEqual([]);
  });

  it('puțini oameni (sub 15) nu fac „moment”, oricât ar sări', () => {
    const presence = new PresenceStore(new RoutingStore());
    for (let i = 0; i < 5; i++) presence.ping(id(i), { nodeId: 'bar', energy: 10 }, T0);
    presence.tick(T0);
    for (let i = 0; i < 5; i++) presence.ping(id(i), { nodeId: 'bar', energy: 100 }, T0 + 20_000);
    expect(presence.tick(T0 + 20_000).aggregate.moments).toEqual([]);
  });

  it('simulatorul: la headliner energia e mai mare, iar la drop sare peste pragul de moment', () => {
    const store = new RoutingStore();
    const presence = new PresenceStore(store);
    const sim = new CrowdSimulator(store, presence, { count: 600, speed: 8, seed: 7 });
    let t = 46_000 * 10 + 20_000; // în afara drop-ului
    sim.start(t);
    for (let i = 0; i < 120; i++) sim.step((t += 1000));
    const head = sim.headliner(t);
    while (sim.isDrop(t)) sim.step((t += 1000));
    const calm = presence.tick(t).aggregate.nodes.find((n) => n.id === head)!.energy;
    while (!sim.isDrop(t)) sim.step((t += 1000));
    for (let i = 0; i < 5; i++) sim.step((t += 1000));
    const drop = presence.tick(t).aggregate.nodes.find((n) => n.id === head)!.energy;
    expect(sim.isDrop(t)).toBe(true);
    expect(drop).toBeGreaterThan(calm + 15);
    expect(drop).toBeGreaterThanOrEqual(72);
  });
});

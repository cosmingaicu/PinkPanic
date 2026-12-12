import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { createDevApp } from './dev-server';
import { RoutingStore } from './store';
import fixture from './__fixtures__/graph-v1.json';
import type { FestivalGraph } from '../../../../../packages/contracts/src/graph';
const G = fixture as FestivalGraph;

let app: ReturnType<typeof createDevApp>['app'];
let events: ReturnType<typeof createDevApp>['events'];
let store: RoutingStore;

beforeEach(() => {
  store = new RoutingStore(G);
  ({ app, events } = createDevApp(store));
});

const edgeOf = (map: any, id: string) => map.edges.find((e: any) => e.id === id);

describe('Panou operator · slider aglomerație (POST /api/routes/crowd)', () => {
  it('ridică aglomerația pe o alee -> crowdLevel high, routeVersion++, route.published', async () => {
    const res = await request(app).post('/api/routes/crowd').send({ edgeId: 'e2', crowdPenalty: 2.5 }).expect(201);
    expect(res.body.type).toBe('route.published');
    expect(res.body.payload.routeVersion).toBe(2);
    expect(res.body.payload.reason).toMatch(/aglomerat/);
    expect(events.at(-1)?.eventId).toBe(res.body.eventId);
    const map = (await request(app).get('/api/map')).body;
    expect(edgeOf(map, 'e2').crowdLevel).toBe('high');
    expect(edgeOf(map, 'e2').crowdPenalty).toBe(2.5);
  });

  it('aglomerația mare schimbă ruta optimă (cost = meters × crowdPenalty)', async () => {
    const before = (await request(app).post('/api/routes/plan').send({ from: 'gate', to: 'stage-main' })).body;
    expect(before.edges).toContain('e2');
    await request(app).post('/api/routes/crowd').send({ edgeId: 'e2', crowdPenalty: 3 }).expect(201);
    const after = (await request(app).post('/api/routes/plan').send({ from: 'gate', to: 'stage-main' })).body;
    expect(after.status).toBe('ok');
    expect(after.edges).not.toContain('e2');
  });

  it('crowd pe un loc (nod) + păstrează closedEdges publicate', async () => {
    await request(app).post('/api/routes/publish').send({ closedEdges: ['e4'] }).expect(201);
    const res = await request(app).post('/api/routes/crowd').send({ nodeId: 'info', crowd: 150 }).expect(201);
    expect(res.body.payload.closedEdges).toEqual(['e4']);
    expect(res.body.payload.affectedZones).toEqual(['info']);
    const map = (await request(app).get('/api/map')).body;
    expect(map.nodes.find((n: any) => n.id === 'info').crowdLevel).toBe('high');
  });

  it('erori: 400 valoare invalidă / ambele id-uri, 404 necunoscut, 409 versiune veche', async () => {
    await request(app).post('/api/routes/crowd').send({ edgeId: 'e2', crowdPenalty: 0.5 }).expect(400);
    await request(app).post('/api/routes/crowd').send({ nodeId: 'info', crowd: -1 }).expect(400);
    await request(app).post('/api/routes/crowd').send({ edgeId: 'e2', nodeId: 'info', crowd: 5 }).expect(400);
    await request(app).post('/api/routes/crowd').send({}).expect(400);
    await request(app).post('/api/routes/crowd').send({ edgeId: 'nope', crowdPenalty: 2 }).expect(404);
    await request(app).post('/api/routes/crowd').send({ nodeId: 'nope', crowd: 2 }).expect(404);
    await request(app).post('/api/routes/crowd').send({ edgeId: 'e2', crowdPenalty: 2, expectedVersion: 99 }).expect(409);
    expect(events).toHaveLength(0);
  });

  it('reset readuce valorile din fixture, fără să modifice fixture-ul', async () => {
    await request(app).post('/api/routes/crowd').send({ edgeId: 'e8', crowdPenalty: 3 }).expect(201);
    await request(app).post('/api/routes/crowd').send({ nodeId: 'wc', crowd: 120 }).expect(201);
    const fixtureE8 = (G as any).edges.find((e: any) => e.id === 'e8').crowdPenalty;
    expect(fixtureE8).toBe(1.5); // fixture-ul rămâne neatins
    const res = await request(app).post('/api/routes/crowd/reset').expect(201);
    expect(res.body.payload.routeVersion).toBe(4);
    const map = (await request(app).get('/api/map')).body;
    expect(edgeOf(map, 'e8').crowdPenalty).toBe(1.5);
    expect(map.nodes.find((n: any) => n.id === 'wc').crowd).toBeUndefined();
  });

  it('panoul operatorului e servit pe /command-center/', async () => {
    const res = await request(app).get('/command-center/').expect(200);
    expect(res.text).toContain('Route Publisher');
  });
});

import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { createDevApp } from './dev-server';
import { RoutingStore } from './store';

let app: ReturnType<typeof createDevApp>['app'];
let events: ReturnType<typeof createDevApp>['events'];

beforeEach(() => {
  ({ app, events } = createDevApp(new RoutingStore()));
});

const crew = [
  { id: 'ana', status: 'sharing_on', nodeId: 'stage-main' },
  { id: 'bogdan', status: 'sharing_on', nodeId: 'j-north' },
  { id: 'cora', status: 'sharing_on', nodeId: 'gate' },
];

describe('EVE-09 API Eve', () => {
  it('GET /api/map întoarce graful și routeVersion', async () => {
    const res = await request(app).get('/api/map').expect(200);
    expect(res.body.nodes.length).toBeGreaterThanOrEqual(5);
    expect(res.body.routeVersion).toBe(1);
  });

  it('T1 POST /api/crew/meetpoint -> punct + 3 rute', async () => {
    const res = await request(app).post('/api/crew/meetpoint').send({ members: crew }).expect(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.routes).toHaveLength(3);
  });

  it('POST /api/crew/meetpoint fără members -> 400; nod necunoscut -> 404', async () => {
    await request(app).post('/api/crew/meetpoint').send({}).expect(400);
    await request(app)
      .post('/api/crew/meetpoint')
      .send({ members: [...crew, { id: 'x', status: 'sharing_on', nodeId: 'nope' }] })
      .expect(404);
  });

  it('T2 publish închide o muchie -> ruta planificată se schimbă + eveniment route.published', async () => {
    const before = await request(app).post('/api/routes/plan').send({ from: 'gate', to: 'stage-main' }).expect(200);
    expect(before.body.edges).toContain('e2');

    const pub = await request(app)
      .post('/api/routes/publish')
      .send({ closedEdges: ['e2'], reason: 'coridor blocat în simulare', affectedZones: ['main'] })
      .expect(201);
    expect(pub.body).toMatchObject({
      type: 'route.published',
      schemaVersion: 1,
      simulated: true,
      festivalId: 'hackstage-demo',
      payload: { routeVersion: 2, closedEdges: ['e2'] },
    });
    expect(pub.body.occurredAt).toMatch(/Z$/);
    expect(events).toHaveLength(1);

    const after = await request(app).post('/api/routes/plan').send({ from: 'gate', to: 'stage-main' }).expect(200);
    expect(after.body.status).toBe('ok');
    expect(after.body.edges).not.toContain('e2');
  });

  it('publish cu muchie invalidă -> 400; versiune veche -> 409', async () => {
    await request(app).post('/api/routes/publish').send({ closedEdges: ['e999'] }).expect(400);
    await request(app).post('/api/routes/publish').send({ closedEdges: 'e1' }).expect(400);
    await request(app).post('/api/routes/publish').send({ closedEdges: ['e1'], expectedVersion: 7 }).expect(409);
    expect(events).toHaveLength(0);
  });

  it('T3 fără rută -> status no_route + mesaj explicit', async () => {
    await request(app).post('/api/routes/publish').send({ closedEdges: ['e8'] }).expect(201);
    const res = await request(app).post('/api/routes/plan').send({ from: 'gate', to: 'stage-main' }).expect(200);
    expect(res.body).toMatchObject({ status: 'no_route', message: 'Nu există rută disponibilă' });
    expect(res.body.nodes).toBeUndefined();
  });

  it('T4 opt-out: membrul ascuns nu apare în rute', async () => {
    const res = await request(app)
      .post('/api/crew/meetpoint')
      .send({ members: [crew[0], crew[1], { id: 'cora', status: 'sharing_off' }] })
      .expect(200);
    expect(res.body.routes.map((r: { memberId: string }) => r.memberId)).toEqual(['ana', 'bogdan']);
    expect(res.body.hidden).toEqual([{ memberId: 'cora', status: 'sharing_off' }]);
  });

  it('T5 reconnect: GET /api/routes/version dă versiunea curentă după publish', async () => {
    await request(app).post('/api/routes/publish').send({ closedEdges: ['e4'] }).expect(201);
    const v = await request(app).get('/api/routes/version').expect(200);
    expect(v.body).toMatchObject({ routeVersion: 2, closedEdges: ['e4'] });
    const map = await request(app).get('/api/map').expect(200);
    expect(map.body.edges.find((e: { id: string }) => e.id === 'e4').closed).toBe(true);
  });

  it('plan cu noduri lipsă -> 400, necunoscute -> 404', async () => {
    await request(app).post('/api/routes/plan').send({ from: 'gate' }).expect(400);
    await request(app).post('/api/routes/plan').send({ from: 'gate', to: 'mars' }).expect(404);
  });

  it('GET /api/map are crowdLevel pe noduri și muchii', async () => {
    const res = await request(app).get('/api/map').expect(200);
    expect(res.body.edges.find((e: { id: string }) => e.id === 'e10').crowdLevel).toBe('high');
    expect(res.body.nodes.find((n: { id: string }) => n.id === 'chill').crowdLevel).toBe('low');
  });

  it('meetpoint cu meetAt: 200 pe loc permis, 400 pe loc nepermis, 404 pe loc inexistent', async () => {
    const ok = await request(app).post('/api/crew/meetpoint').send({ members: crew, meetAt: 'food' }).expect(200);
    expect(ok.body.meetingPoint.nodeId).toBe('food');
    await request(app).post('/api/crew/meetpoint').send({ members: crew, meetAt: 'medical' }).expect(400);
    await request(app).post('/api/crew/meetpoint').send({ members: crew, meetAt: 'luna' }).expect(404);
  });
});

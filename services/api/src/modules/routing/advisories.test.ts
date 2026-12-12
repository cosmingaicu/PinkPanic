import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { createDevApp } from './dev-server';
import { RoutingStore } from './store';

describe('Anunțuri operator -> public', () => {
  it('creează, listează, emite crowd.advisory și șterge', async () => {
    const { app, events } = createDevApp(new RoutingStore());
    const a = await request(app).post('/api/advisories').send({ message: 'Scena 2 e plină, încearcă Scena acustică', level: 'warning', nodeId: 'stage-second' }).expect(201);
    expect(events.at(-1)?.type).toBe('crowd.advisory');
    const list = (await request(app).get('/api/advisories').expect(200)).body.advisories;
    expect(list[0].id).toBe(a.body.id);
    await request(app).delete(`/api/advisories/${a.body.id}`).expect(204);
    expect((await request(app).get('/api/advisories')).body.advisories).toHaveLength(0);
  });
  it('validare: 400 mesaj gol/lung, nivel, ttl; 404 nod', async () => {
    const { app } = createDevApp(new RoutingStore());
    await request(app).post('/api/advisories').send({ message: '' }).expect(400);
    await request(app).post('/api/advisories').send({ message: 'x'.repeat(141) }).expect(400);
    await request(app).post('/api/advisories').send({ message: 'ok', level: 'panic' }).expect(400);
    await request(app).post('/api/advisories').send({ message: 'ok', ttlMin: 0 }).expect(400);
    await request(app).post('/api/advisories').send({ message: 'ok', nodeId: 'nope' }).expect(404);
    await request(app).delete('/api/advisories/nope').expect(404);
  });
});

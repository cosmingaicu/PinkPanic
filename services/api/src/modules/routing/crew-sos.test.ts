import { describe, it, expect } from 'vitest';
import express from 'express';
import request from 'supertest';
import { CrewSosBoard, mountCrewSosRoutes } from './crew-sos.router';

describe('🆘 SOS către gașcă', () => {
  it('prietenii din gașcă văd alerta; dispare la anulare sau după 30 min', async () => {
    let t = 0;
    const app = express(); app.use(express.json());
    const r = express.Router(); mountCrewSosRoutes(r, new CrewSosBoard(() => t)); app.use(r);
    await request(app).post('/api/crew-sos').send({ code: 'nope' }).expect(400);
    await request(app).post('/api/crew-sos').send({ code: 'PINK-AB12', fromId: 'crew-eve', name: 'Eve', sosId: 'sos-1', category: 'medical', label: 'Toalete' }).expect(201);
    const g = await request(app).get('/api/crew-sos/pink-ab12').expect(200);
    expect(g.body.alerts).toMatchObject([{ name: 'Eve', sosId: 'sos-1', label: 'Toalete' }]);
    expect((await request(app).get('/api/crew-sos/PINK-ZZ99')).body.alerts).toEqual([]);
    await request(app).delete('/api/crew-sos/PINK-AB12/sos-1?fromId=altcineva').expect(204);
    expect((await request(app).get('/api/crew-sos/PINK-AB12')).body.alerts).toHaveLength(1); // doar cine l-a trimis îl poate scoate
    t = 31 * 60_000;
    expect((await request(app).get('/api/crew-sos/PINK-AB12')).body.alerts).toHaveLength(0);
  });
});

import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { createDevApp } from '../routing/dev-server';
import { RoutingStore } from '../routing/store';
import { Accounts } from './accounts';

describe('🔐 cont cu email + PIN', () => {
  it('prima dată creează contul, apoi îl recuperezi pe alt telefon cu același PIN', () => {
    const a = new Accounts();
    const c = a.login({ email: ' Eve@Mail.ro ', pin: '1234', deviceCrewId: 'crew-abc123', profile: { name: 'Eve', emoji: '🦄', color: '#ff4fa3' } });
    expect(c).toMatchObject({ ok: true, created: true, account: { email: 'eve@mail.ro', crewId: 'crew-abc123', profile: { name: 'Eve' } } });
    const tok = c.ok ? c.account.token : '';
    expect(a.update(tok, { crewCode: 'PINK-AB12' }).ok).toBe(true);
    const again = a.login({ email: 'eve@mail.ro', pin: '1234', deviceCrewId: 'crew-other99' });
    expect(again).toMatchObject({ ok: true, created: false, account: { crewId: 'crew-abc123', crewCode: 'PINK-AB12' } });
  });
  it('PIN greșit -> 401; după 5 greșeli -> blocat 10 min; email/PIN invalid -> 400', () => {
    const a = new Accounts();
    a.login({ email: 'ana@x.ro', pin: '0000' }, 0);
    expect(a.login({ email: 'ana@x.ro', pin: '1111' }, 1)).toMatchObject({ ok: false, status: 401 });
    for (let i = 0; i < 5; i++) a.login({ email: 'ana@x.ro', pin: '1111' }, 2);
    expect(a.login({ email: 'ana@x.ro', pin: '0000' }, 3)).toMatchObject({ ok: false, status: 429 });
    expect(a.login({ email: 'ana@x.ro', pin: '0000' }, 11 * 60_000)).toMatchObject({ ok: true });
    expect(a.login({ email: 'nu-e-email', pin: '1234' })).toMatchObject({ status: 400 });
    expect(a.login({ email: 'a@b.ro', pin: '12' })).toMatchObject({ status: 400 });
  });
  it('API: login -> PUT cu token -> logout invalidează tokenul', async () => {
    const { app } = createDevApp(new RoutingStore());
    const r = await request(app).post('/api/crew/account/login').send({ email: 'm@x.ro', pin: '4321' });
    expect(r.status).toBe(201);
    expect(r.body).not.toHaveProperty('pinHash');
    const u = await request(app).put('/api/crew/account').set('x-account-token', r.body.token).send({ crewCode: 'PINK-ZZ22' });
    expect(u.body.crewCode).toBe('PINK-ZZ22');
    await request(app).post('/api/crew/account/logout').set('x-account-token', r.body.token);
    expect((await request(app).put('/api/crew/account').set('x-account-token', r.body.token).send({})).status).toBe(401);
  });
});

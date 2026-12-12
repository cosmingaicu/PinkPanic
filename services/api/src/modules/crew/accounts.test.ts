import { describe, it, expect } from 'vitest';
import express from 'express';
import request from 'supertest';
import { Accounts } from './accounts';
import { mountAccountRoutes } from './accounts.router';

const signup = (a: Accounts, body: object, now = 0) => {
  const r = a.login(body, now);
  if (!r.ok || !('needsVerify' in r) || !r.code) throw new Error('fără cod');
  const v = a.verify({ email: r.email, code: r.code }, now + 1);
  if (!v.ok) throw new Error(v.error);
  return v.account;
};

describe('🔐 cont cu email + PIN + cod de confirmare', () => {
  it('cont nou -> cod pe email -> confirmat; apoi îl recuperezi pe alt telefon cu același PIN', () => {
    const a = new Accounts();
    const first = a.login({ email: ' Eve@Mail.ro ', pin: '1234', deviceCrewId: 'crew-abc123', profile: { name: 'Eve' } });
    expect(first).toMatchObject({ ok: true, needsVerify: true, email: 'eve@mail.ro' });
    expect(first.ok && 'code' in first && first.code).toMatch(/^\d{6}$/);
    expect(a.verify({ email: 'eve@mail.ro', code: '000000' })).toMatchObject({ ok: false, status: 401 });
    const acc = a.verify({ email: 'eve@mail.ro', code: first.ok && 'code' in first ? first.code : '' });
    expect(acc).toMatchObject({ ok: true, account: { crewId: 'crew-abc123', profile: { name: 'Eve' } } });
    expect(a.update(acc.ok ? acc.account.token : '', { crewCode: 'PINK-AB12' }).ok).toBe(true);
    const again = a.login({ email: 'eve@mail.ro', pin: '1234', deviceCrewId: 'crew-other99' });
    expect(again).toMatchObject({ ok: true, created: false, account: { crewId: 'crew-abc123', crewCode: 'PINK-AB12' } });
  });
  it('fără confirmare nu primești token; codul expiră după 15 min', () => {
    const a = new Accounts();
    const r = a.login({ email: 'x@y.ro', pin: '1111' }, 0);
    expect(r.ok && 'account' in r).toBe(false);
    expect(a.login({ email: 'x@y.ro', pin: '1111' }, 1000)).toMatchObject({ needsVerify: true, code: null }); // prea repede: nu retrimite
    expect(a.verify({ email: 'x@y.ro', code: r.ok && 'code' in r ? r.code : '' }, 16 * 60_000)).toMatchObject({ status: 410 });
  });
  it('PIN greșit -> 401; după 5 greșeli -> blocat 10 min; email/PIN invalid -> 400', () => {
    const a = new Accounts();
    signup(a, { email: 'ana@x.ro', pin: '0000' });
    expect(a.login({ email: 'ana@x.ro', pin: '1111' }, 1)).toMatchObject({ ok: false, status: 401 });
    for (let i = 0; i < 5; i++) a.login({ email: 'ana@x.ro', pin: '1111' }, 2);
    expect(a.login({ email: 'ana@x.ro', pin: '0000' }, 3)).toMatchObject({ ok: false, status: 429 });
    expect(a.login({ email: 'ana@x.ro', pin: '0000' }, 11 * 60_000)).toMatchObject({ ok: true });
    expect(a.login({ email: 'nu-e-email', pin: '1234' })).toMatchObject({ status: 400 });
    expect(a.login({ email: 'a@b.ro', pin: '12' })).toMatchObject({ status: 400 });
  });
  it('API: login -> 202 + cod trimis -> verify -> token -> logout îl invalidează', async () => {
    const app = express(); app.use(express.json());
    const router = express.Router();
    const sent: string[] = [];
    mountAccountRoutes(router, new Accounts(), async (_e, code) => { sent.push(code); return 'terminal'; });
    app.use(router);
    const r = await request(app).post('/api/crew/account/login').send({ email: 'm@x.ro', pin: '4321' });
    expect(r.status).toBe(202);
    expect(r.body).toMatchObject({ needsVerify: true, sentBy: 'terminal' });
    expect(JSON.stringify(r.body)).not.toContain(sent[0]); // codul NU vine în răspuns
    const v = await request(app).post('/api/crew/account/verify').send({ email: 'm@x.ro', code: sent[0] });
    expect(v.status).toBe(201);
    const u = await request(app).put('/api/crew/account').set('x-account-token', v.body.token).send({ crewCode: 'PINK-ZZ22' });
    expect(u.body.crewCode).toBe('PINK-ZZ22');
    await request(app).post('/api/crew/account/logout').set('x-account-token', v.body.token);
    expect((await request(app).put('/api/crew/account').set('x-account-token', v.body.token).send({})).status).toBe(401);
  });
  it('🔑 am uitat PIN-ul: cod pe email -> PIN nou; vechiul PIN și vechile sesiuni nu mai merg; locurile mele rămân în cont', () => {
    const a = new Accounts();
    const acc = signup(a, { email: 'ion@x.ro', pin: '1234' });
    a.update(acc.token, { places: { tent: 'camping', car: 'parking', locker: 'lockers', hack: 'x' } });
    const f = a.forgot({ email: 'ion@x.ro' }, 100_000);
    expect(f.ok && f.code).toMatch(/^\d{6}$/);
    expect(a.forgot({ email: 'nimeni@x.ro' })).toMatchObject({ ok: true, code: null }); // nu dezvăluie dacă există
    expect(a.reset({ email: 'ion@x.ro', code: '000000', pin: '5555' }, 100_001)).toMatchObject({ status: 401 });
    const r = a.reset({ email: 'ion@x.ro', code: f.ok ? f.code : '', pin: '5555' }, 100_002);
    expect(r).toMatchObject({ ok: true, account: { places: { tent: 'camping', car: 'parking' } } });
    expect(r.ok && ('hack' in r.account.places || 'locker' in r.account.places)).toBe(false);
    expect(a.login({ email: 'ion@x.ro', pin: '1234' }, 100_003)).toMatchObject({ status: 401 });
    expect(a.update(acc.token, {}).ok).toBe(false);
    expect(a.login({ email: 'ion@x.ro', pin: '5555' }, 100_004)).toMatchObject({ ok: true, created: false });
  });
  it('fără server de mail: contul se face direct (fără cod); organizatorii văd lista fără PIN-uri', () => {
    const a = new Accounts(undefined, false);
    const r = a.login({ email: 'ana@x.ro', pin: '2468', profile: { name: 'Ana' } }, 5);
    expect(r).toMatchObject({ ok: true, created: true, account: { email: 'ana@x.ro' } });
    expect(a.login({ email: 'ana@x.ro', pin: '2468' })).toMatchObject({ ok: true, created: false });
    const l = a.list();
    expect(l).toEqual([expect.objectContaining({ email: 'ana@x.ro', name: 'Ana', verified: true })]);
    expect(JSON.stringify(l)).not.toMatch(/pinHash|salt|token/);
  });
});

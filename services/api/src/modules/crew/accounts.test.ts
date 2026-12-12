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

describe('🔐 cont cu email + parolă + confirmare pe email', () => {
  it('cont nou: NU intră în baza de date până nu confirmi; după confirmare îl recuperezi pe alt telefon', () => {
    const a = new Accounts();
    const first = a.login({ email: ' Eve@Mail.ro ', password: 'roz2026!', deviceCrewId: 'crew-abc123', profile: { name: 'Eve' } });
    expect(first).toMatchObject({ ok: true, needsVerify: true, email: 'eve@mail.ro' });
    expect(a.list()).toHaveLength(0); // încă nu e în baza de date
    expect(a.pendingCount()).toBe(1);
    expect(a.login({ email: 'eve@mail.ro', password: 'gresit11', poll: true })).toMatchObject({ ok: false, status: 401 });
    expect(a.login({ email: 'eve@mail.ro', password: 'roz2026!', poll: true })).toMatchObject({ needsVerify: true, code: null });
    expect(a.verify({ email: 'eve@mail.ro', code: '000000' })).toMatchObject({ ok: false, status: 401 });
    const acc = a.verify({ email: 'eve@mail.ro', code: first.ok && 'code' in first ? first.code : '' });
    expect(acc).toMatchObject({ ok: true, account: { crewId: 'crew-abc123', profile: { name: 'Eve' } } });
    expect(a.list()).toHaveLength(1);
    expect(a.update(acc.ok ? acc.account.token : '', { crewCode: 'PINK-AB12' }).ok).toBe(true);
    const again = a.login({ email: 'eve@mail.ro', password: 'roz2026!', deviceCrewId: 'crew-other99' });
    expect(again).toMatchObject({ ok: true, created: false, account: { crewId: 'crew-abc123', crewCode: 'PINK-AB12' } });
  });
  it('parolă prea scurtă la cont nou -> 400; linkul expiră după 15 min', () => {
    const a = new Accounts();
    expect(a.login({ email: 'x@y.ro', password: '1234' })).toMatchObject({ status: 400 });
    const r = a.login({ email: 'x@y.ro', password: 'parola1' }, 0);
    expect(a.verify({ email: 'x@y.ro', code: r.ok && 'code' in r ? r.code : '' }, 16 * 60_000)).toMatchObject({ status: 410 });
  });
  it('parolă greșită -> 401; după 5 greșeli -> blocat 10 min; email invalid -> 400', () => {
    const a = new Accounts();
    signup(a, { email: 'ana@x.ro', password: 'parola0' });
    expect(a.login({ email: 'ana@x.ro', password: 'altceva' }, 1)).toMatchObject({ ok: false, status: 401 });
    for (let i = 0; i < 5; i++) a.login({ email: 'ana@x.ro', password: 'altceva' }, 2);
    expect(a.login({ email: 'ana@x.ro', password: 'parola0' }, 3)).toMatchObject({ ok: false, status: 429 });
    expect(a.login({ email: 'ana@x.ro', password: 'parola0' }, 11 * 60_000)).toMatchObject({ ok: true });
    expect(a.login({ email: 'nu-e-email', password: 'parola0' })).toMatchObject({ status: 400 });
  });
  it('API: login -> 202 + mail cu link -> GET linkul confirmă -> aplicația (poll) primește tokenul', async () => {
    const app = express(); app.use(express.json());
    const router = express.Router();
    const sent: { code: string; link?: string }[] = [];
    mountAccountRoutes(router, new Accounts(), async (_e, code, link) => { sent.push({ code, link }); return 'email'; });
    app.use(router);
    const r = await request(app).post('/api/crew/account/login').send({ email: 'm@x.ro', password: 'festival1' });
    expect(r.status).toBe(202);
    expect(r.body).toMatchObject({ needsVerify: true, sentBy: 'email' });
    expect(JSON.stringify(r.body)).not.toContain(sent[0].code); // codul NU vine în răspuns
    expect(sent[0].link).toMatch(/\/api\/crew\/account\/confirm\?email=m%40x\.ro&code=\d{6}$/);
    const page = await request(app).get(new URL(sent[0].link!).pathname + new URL(sent[0].link!).search);
    expect(page.status).toBe(200);
    expect(page.text).toContain('Cont confirmat');
    const poll = await request(app).post('/api/crew/account/login').send({ email: 'm@x.ro', password: 'festival1', poll: true });
    expect(poll.status).toBe(200);
    expect(poll.body.token).toBeTruthy();
    const u = await request(app).put('/api/crew/account').set('x-account-token', poll.body.token).send({ crewCode: 'PINK-ZZ22' });
    expect(u.body.crewCode).toBe('PINK-ZZ22');
    await request(app).post('/api/crew/account/logout').set('x-account-token', poll.body.token);
    expect((await request(app).put('/api/crew/account').set('x-account-token', poll.body.token).send({})).status).toBe(401);
  });
  it('🔑 am uitat parola: cod pe email -> parolă nouă; vechea parolă și vechile sesiuni nu mai merg; locurile mele rămân', () => {
    const a = new Accounts();
    const acc = signup(a, { email: 'ion@x.ro', password: 'veche123' });
    a.update(acc.token, { places: { tent: 'camping', car: 'parking', locker: 'lockers', hack: 'x' } });
    const f = a.forgot({ email: 'ion@x.ro' }, 100_000);
    expect(f.ok && f.code).toMatch(/^\d{6}$/);
    expect(a.forgot({ email: 'nimeni@x.ro' })).toMatchObject({ ok: true, code: null }); // nu dezvăluie dacă există
    expect(a.reset({ email: 'ion@x.ro', code: '000000', password: 'noua1234' }, 100_001)).toMatchObject({ status: 401 });
    const r = a.reset({ email: 'ion@x.ro', code: f.ok ? f.code : '', password: 'noua1234' }, 100_002);
    expect(r).toMatchObject({ ok: true, account: { places: { tent: 'camping', car: 'parking' } } });
    expect(r.ok && ('hack' in r.account.places || 'locker' in r.account.places)).toBe(false);
    expect(a.login({ email: 'ion@x.ro', password: 'veche123' }, 100_003)).toMatchObject({ status: 401 });
    expect(a.update(acc.token, {}).ok).toBe(false);
    expect(a.login({ email: 'ion@x.ro', password: 'noua1234' }, 100_004)).toMatchObject({ ok: true, created: false });
  });
  it('fără server de mail: contul se face direct; vechile conturi cu PIN de 4 cifre încă intră; lista fără parole', () => {
    const a = new Accounts(undefined, false);
    expect(a.login({ email: 'ana@x.ro', password: 'ana2026', profile: { name: 'Ana' } }, 5)).toMatchObject({ ok: true, created: true });
    expect(a.login({ email: 'ana@x.ro', pin: 'ana2026' })).toMatchObject({ ok: true, created: false });
    const l = a.list();
    expect(l).toEqual([expect.objectContaining({ email: 'ana@x.ro', name: 'Ana', verified: true })]);
    expect(JSON.stringify(l)).not.toMatch(/pinHash|salt|token/);
  });
});

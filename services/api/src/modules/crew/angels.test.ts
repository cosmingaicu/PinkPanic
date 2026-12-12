import { describe, it, expect } from 'vitest';
import express from 'express';
import request from 'supertest';
import { Accounts } from './accounts';
import { Angels, mountAngelRoutes } from './angels';

function app() {
  const accounts = new Accounts(undefined, false); // fără cod pe email
  const angels = new Angels();
  const a = express();
  a.use(express.json());
  const r = express.Router();
  const op = (req: express.Request, res: express.Response, next: express.NextFunction) =>
    req.header('authorization') === 'Bearer op' ? next() : res.status(401).json({ error: 'operator' });
  mountAngelRoutes(r, angels, (t) => accounts.whoami(t), () => accounts.list(), [op], 'crew-secret');
  a.use(r);
  return { a, accounts };
}

describe('😇 îngeri', () => {
  it('organizatorul marchează un email, îngerul intră cu contul lui și primește echipajul + codul', async () => {
    const { a, accounts } = app();
    await request(a).put('/api/angels/Ion@Mail.ro').send({ teamId: 'med-1' }).expect(401); // doar operator
    await request(a).put('/api/angels/Ion@Mail.ro').set('authorization', 'Bearer op').send({ teamId: 'nu-exista' }).expect(400);
    await request(a).put('/api/angels/Ion@Mail.ro').set('authorization', 'Bearer op').send({ teamId: 'med-1' }).expect(200);
    const list = await request(a).get('/api/angels').set('authorization', 'Bearer op').expect(200);
    expect(list.body.angels).toMatchObject([{ email: 'ion@mail.ro', teamId: 'med-1', hasAccount: false }]);

    const login = accounts.login({ email: 'ion@mail.ro', password: 'parola1', profile: { name: 'Ion' } });
    const token = (login.ok && 'account' in login && login.account?.token) || '';
    const me = await request(a).get('/api/angels/me').set('x-account-token', token).expect(200);
    expect(me.body).toMatchObject({ email: 'ion@mail.ro', teamId: 'med-1', crewToken: 'crew-secret', name: 'Ion' });

    await request(a).get('/api/angels/me').expect(401);
    const other = accounts.login({ email: 'ana@mail.ro', password: 'parola1' });
    await request(a).get('/api/angels/me').set('x-account-token', (other.ok && 'account' in other && other.account?.token) || '').expect(403);

    await request(a).delete('/api/angels/ion@mail.ro').set('authorization', 'Bearer op').expect(204);
    await request(a).get('/api/angels/me').set('x-account-token', token).expect(403);
  });
});

import type { Router, Request, Response, RequestHandler } from 'express';
import type { Accounts } from './accounts';
import { createMailer, type SendCode } from './mailer';

// POST /api/crew/account/login {email, pin, deviceCrewId?, profile?, crewCode?} -> {email, crewId, profile, crewCode, token}
// PUT  /api/crew/account  (X-Account-Token) {crewCode?, profile?}               -> contul la zi
// POST /api/crew/account/logout (X-Account-Token)
// POST /api/crew/account/verify {email, code}                                   -> confirmă emailul, primești tokenul
// GET  /api/crew/accounts (operator)                                             -> toate conturile, pentru organizatori
export function mountAccountRoutes(router: Router, accounts: Accounts, sendCode: SendCode = createMailer(), guard: RequestHandler[] = []) {
  const tok = (req: Request) => String(req.header('x-account-token') ?? '');
  router.post('/api/crew/account/login', async (req: Request, res: Response) => {
    const r = accounts.login(req.body);
    if (!r.ok) return res.status(r.status).json({ error: r.error });
    if ('needsVerify' in r) {
      const sentBy = r.code ? await sendCode(r.email, r.code) : 'already';
      return res.status(202).json({ needsVerify: true, email: r.email, created: r.created, sentBy });
    }
    res.status(r.created ? 201 : 200).json({ ...r.account, created: r.created });
  });
  router.post('/api/crew/account/verify', (req: Request, res: Response) => {
    const r = accounts.verify(req.body);
    if (!r.ok) return res.status(r.status).json({ error: r.error });
    res.status(201).json({ ...r.account, created: true });
  });
  // „Am uitat PIN-ul”: cod pe email, apoi PIN nou
  router.post('/api/crew/account/forgot', async (req: Request, res: Response) => {
    const r = accounts.forgot(req.body);
    if (!r.ok) return res.status(r.status).json({ error: r.error });
    const sentBy = r.code ? await sendCode(r.email, r.code) : 'maybe';
    res.status(202).json({ email: r.email, sentBy });
  });
  router.post('/api/crew/account/reset', (req: Request, res: Response) => {
    const r = accounts.reset(req.body);
    if (!r.ok) return res.status(r.status).json({ error: r.error });
    res.json({ ...r.account, created: false });
  });
  router.put('/api/crew/account', (req: Request, res: Response) => {
    const r = accounts.update(tok(req), req.body);
    if (!r.ok) return res.status(r.status).json({ error: r.error });
    res.json(r.account);
  });
  router.get('/api/crew/accounts', ...guard, (_req: Request, res: Response) => {
    const list = accounts.list();
    res.json({ count: list.length, verified: list.filter((a) => a.verified).length, accounts: list });
  });
  router.post('/api/crew/account/logout', (req: Request, res: Response) => {
    accounts.logout(tok(req));
    res.status(204).end();
  });
}

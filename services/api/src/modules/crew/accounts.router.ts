import type { Router, Request, Response } from 'express';
import type { Accounts } from './accounts';

// POST /api/crew/account/login {email, pin, deviceCrewId?, profile?, crewCode?} -> {email, crewId, profile, crewCode, token}
// PUT  /api/crew/account  (X-Account-Token) {crewCode?, profile?}               -> contul la zi
// POST /api/crew/account/logout (X-Account-Token)
export function mountAccountRoutes(router: Router, accounts: Accounts) {
  const tok = (req: Request) => String(req.header('x-account-token') ?? '');
  router.post('/api/crew/account/login', (req: Request, res: Response) => {
    const r = accounts.login(req.body);
    if (!r.ok) return res.status(r.status).json({ error: r.error });
    res.status(r.created ? 201 : 200).json({ ...r.account, created: r.created });
  });
  router.put('/api/crew/account', (req: Request, res: Response) => {
    const r = accounts.update(tok(req), req.body);
    if (!r.ok) return res.status(r.status).json({ error: r.error });
    res.json(r.account);
  });
  router.post('/api/crew/account/logout', (req: Request, res: Response) => {
    accounts.logout(tok(req));
    res.status(204).end();
  });
}

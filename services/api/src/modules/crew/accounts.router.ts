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
      // linkul din mail duce înapoi la serverul de pe care s-a făcut contul (ex. https://IP:4443 pe Wi-Fi-ul echipei)
      const link = r.code ? `${req.protocol}://${req.get('host')}/api/crew/account/confirm?email=${encodeURIComponent(r.email)}&code=${r.code}` : undefined;
      const sentBy = r.code ? await sendCode(r.email, r.code, link) : 'already';
      return res.status(202).json({ needsVerify: true, email: r.email, created: r.created, sentBy });
    }
    res.status(r.created ? 201 : 200).json({ ...r.account, created: r.created });
  });
  // ✅ butonul „Confirmă contul” din email
  router.get('/api/crew/account/confirm', (req: Request, res: Response) => {
    const r = accounts.verify({ email: String(req.query.email ?? ''), code: String(req.query.code ?? '') });
    const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] as string);
    const msg = r.ok ? '✅ Cont confirmat!' : '😕 ' + esc(r.error);
    const sub = r.ok ? 'Întoarce-te în aplicația PINK PANIC: te-am conectat automat.' : 'Încearcă din nou din aplicație.';
    res.status(r.ok ? 200 : r.status).type('html').send(`<!DOCTYPE html><html lang="ro"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>PINK PANIC</title></head>
      <body style="margin:0;min-height:100vh;display:grid;place-items:center;background:#0b0614;color:#fff;font-family:system-ui,sans-serif;text-align:center">
      <div><img src="/icons/icon-192.png" width="96" height="96" style="border-radius:24px" alt=""><h1>${msg}</h1><p style="opacity:.8">${sub}</p>
      <p><a href="/" style="display:inline-block;background:#ff4fa3;color:#fff;font-weight:800;text-decoration:none;padding:12px 20px;border-radius:999px">Deschide harta</a></p></div></body></html>`);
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
    res.json({ count: list.length, verified: list.filter((a) => a.verified).length, pending: accounts.pendingCount(), accounts: list });
  });
  router.post('/api/crew/account/logout', (req: Request, res: Response) => {
    accounts.logout(tok(req));
    res.status(204).end();
  });
}

import type { Router, Request, Response, RequestHandler } from 'express';
import type { CollectionLike } from './groups';
import { DEFAULT_TEAMS } from '../routing/responders';

/**
 * 😇 Îngeri: organizatorul marchează un email ca „înger” (salvator voluntar/echipaj) și îi alege echipajul.
 * Îngerul intră cu contul lui normal (email + parolă) pe /inger.html și primește SOS-urile pe telefonul de echipaj.
 * Emailul poate fi marcat și înainte să-și facă omul cont.
 */
export interface Angel { email: string; teamId: string; addedAt: number }

/** 😇 Îngerii cu aplicația deschisă acum (heartbeat la ~4 s). Serverul îi afișează în terminal la fiecare SOS. */
export const angelPresence = new Map<string, { teamId: string; name: string | null; at: number }>();
export const ONLINE_MS = 15_000;
export function onlineAngels(now = Date.now()) {
  return [...angelPresence.entries()].filter(([, v]) => now - v.at < ONLINE_MS).map(([email, v]) => ({ email, ...v }));
}

const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,190}\.[a-z]{2,}$/i;
const norm = (e: unknown) => (typeof e === 'string' ? e.trim().toLowerCase() : '');

export class Angels {
  private mem = new Map<string, Angel>();
  constructor(private readonly col?: CollectionLike<Angel>, private readonly teamIds = DEFAULT_TEAMS.map((t) => t.id)) {}

  private all(): Angel[] {
    const fromDb = (this.col as unknown as { list?: () => Angel[] })?.list?.();
    return (fromDb ?? [...this.mem.values()]).filter((a) => a?.email && a.teamId);
  }
  get(email: string): Angel | undefined {
    const e = norm(email);
    const a = this.col ? this.col.get(e) : this.mem.get(e);
    return a?.teamId ? a : undefined; // teamId gol = șters
  }
  list() { return this.all().sort((x, y) => y.addedAt - x.addedAt); }
  set(email: unknown, teamId: unknown, now = Date.now()) {
    const e = norm(email);
    if (!EMAIL_RE.test(e)) return { ok: false as const, status: 400, error: 'Email invalid' };
    if (typeof teamId !== 'string' || !this.teamIds.includes(teamId)) return { ok: false as const, status: 400, error: 'Echipaj inexistent' };
    const a: Angel = { email: e, teamId, addedAt: this.get(e)?.addedAt ?? now };
    if (this.col) this.col.set(e, a); else this.mem.set(e, a);
    return { ok: true as const, angel: a };
  }
  remove(email: unknown) {
    const e = norm(email);
    if (this.col) this.col.set(e, { email: e, teamId: '', addedAt: 0 }); // colecția nu are delete: îl golim
    else this.mem.delete(e);
  }
}

// GET    /api/angels               (operator) -> lista îngerilor + echipajele posibile
// PUT    /api/angels/:email        (operator) {teamId}
// DELETE /api/angels/:email        (operator)
// GET    /api/angels/me            (X-Account-Token) -> {email, teamId, crewToken} dacă ești înger
export function mountAngelRoutes(
  router: Router,
  angels: Angels,
  whoami: (token: string) => { email: string; name?: string | null } | null,
  accountsList: () => { email: string; name: string | null }[],
  guard: RequestHandler[] = [],
  crewToken = process.env.DEMO_TOKEN_CREW?.trim() || 'dev-crew-token',
) {
  router.get('/api/angels', ...guard, (_req: Request, res: Response) => {
    const acc = new Map(accountsList().map((a) => [a.email.toLowerCase(), a]));
    res.json({
      teams: DEFAULT_TEAMS.map(({ id, label, kind }) => ({ id, label, kind })),
      angels: angels.list().map((a) => {
        const seen = angelPresence.get(a.email);
        return { ...a, hasAccount: acc.has(a.email), name: acc.get(a.email)?.name ?? seen?.name ?? null, online: !!seen && Date.now() - seen.at < ONLINE_MS, lastSeen: seen?.at ?? null };
      }),
    });
  });
  router.put('/api/angels/:email', ...guard, (req: Request, res: Response) => {
    const r = angels.set(req.params.email, req.body?.teamId);
    if (!r.ok) return res.status(r.status).json({ error: r.error });
    res.json(r.angel);
  });
  router.delete('/api/angels/:email', ...guard, (req: Request, res: Response) => {
    angels.remove(req.params.email);
    res.status(204).end();
  });
  // telefonul îngerului spune „sunt aici” (angel-alert.js); doar ca să știm cine primește SOS-urile
  router.post('/api/angels/heartbeat', (req: Request, res: Response) => {
    const me = whoami(String(req.header('x-account-token') ?? ''));
    const a = me && angels.get(me.email);
    if (!me || !a) return res.status(me ? 403 : 401).json({ error: 'nu ești înger' });
    const before = angelPresence.get(a.email);
    if (!before || Date.now() - before.at > ONLINE_MS) console.log(`😇 Înger CONECTAT: ${me.name ?? ''} <${a.email}> · ${a.teamId} · aștept SOS-uri`);
    angelPresence.set(a.email, { teamId: a.teamId, name: me.name ?? null, at: Date.now() });
    res.json({ ok: true, teamId: a.teamId, online: onlineAngels().length });
  });
  router.get('/api/angels/me', (req: Request, res: Response) => {
    const me = whoami(String(req.header('x-account-token') ?? ''));
    if (!me) return res.status(401).json({ error: 'Intră în cont mai întâi' });
    const a = angels.get(me.email);
    if (!a) return res.status(403).json({ error: 'Contul tău nu e marcat ca înger. Roagă organizatorul să te adauge.' });
    const team = DEFAULT_TEAMS.find((t) => t.id === a.teamId);
    res.json({ email: a.email, name: me.name ?? null, teamId: a.teamId, teamLabel: team?.label ?? a.teamId, crewToken });
  });
}

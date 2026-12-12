import type { Router, Request, Response } from 'express';

/**
 * 🆘 SOS către gașcă: când trimiți SOS cu „Anunță și prietenii din Crew”, prietenii din aceeași gașcă
 * (cod PINK-XXXX) văd pe telefon o alertă cu cine are nevoie și unde e. Fără date personale în plus:
 * doar numele din gașcă, locul de pe hartă și mesajul scurt. Ține 30 de minute sau până anulezi.
 *   POST   /api/crew-sos                 {code, fromId, name, sosId, category, nodeId?, label?, message?}
 *   GET    /api/crew-sos/:code           -> {alerts}
 *   DELETE /api/crew-sos/:code/:sosId?fromId=
 */
export interface CrewSosAlert { code: string; fromId: string; name: string; sosId: string; category: string; nodeId?: string; label?: string; message?: string; at: number }

const CODE_RE = /^PINK-[A-Z0-9]{4}$/;
const TTL_MS = 30 * 60_000;
const str = (v: unknown, n: number) => (typeof v === 'string' ? v.trim().slice(0, n) : '');

export class CrewSosBoard {
  private by = new Map<string, CrewSosAlert[]>();
  constructor(private readonly now = () => Date.now()) {}
  active(code: string) {
    const t = this.now();
    const list = (this.by.get(code) ?? []).filter((a) => t - a.at < TTL_MS);
    this.by.set(code, list);
    return list;
  }
  add(body: unknown) {
    const b = (body ?? {}) as Record<string, unknown>;
    const code = str(b.code, 12).toUpperCase();
    const a: CrewSosAlert = {
      code, fromId: str(b.fromId, 60), name: str(b.name, 24) || 'Un prieten', sosId: str(b.sosId, 80),
      category: ['medical', 'lost', 'security', 'other'].includes(String(b.category)) ? String(b.category) : 'other',
      nodeId: str(b.nodeId, 60) || undefined, label: str(b.label, 80) || undefined, message: str(b.message, 280) || undefined, at: this.now(),
    };
    if (!CODE_RE.test(code) || !a.fromId || !a.sosId) return { ok: false as const, error: 'code, fromId și sosId sunt obligatorii' };
    const list = this.active(code).filter((x) => x.sosId !== a.sosId);
    list.push(a);
    this.by.set(code, list.slice(-10));
    return { ok: true as const, alert: a };
  }
  remove(code: string, sosId: string, fromId: string) {
    this.by.set(code, this.active(code).filter((a) => !(a.sosId === sosId && a.fromId === fromId)));
  }
}

export function mountCrewSosRoutes(router: Router, board = new CrewSosBoard()) {
  router.post('/api/crew-sos', (req: Request, res: Response) => {
    const r = board.add(req.body);
    if (!r.ok) return res.status(400).json({ error: r.error });
    console.log(`🆘 SOS anunțat găștii ${r.alert.code}: ${r.alert.name} (${r.alert.category}) @ ${r.alert.label ?? r.alert.nodeId ?? '?'}`);
    res.status(201).json(r.alert);
  });
  router.get('/api/crew-sos/:code', (req: Request, res: Response) => {
    res.json({ serverTime: new Date().toISOString(), alerts: board.active(String(req.params.code).toUpperCase()) });
  });
  router.delete('/api/crew-sos/:code/:sosId', (req: Request, res: Response) => {
    board.remove(String(req.params.code).toUpperCase(), String(req.params.sosId), String(req.query.fromId ?? ''));
    res.status(204).end();
  });
  return board;
}

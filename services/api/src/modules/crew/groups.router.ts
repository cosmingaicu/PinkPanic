import type { Router, Request, Response } from 'express';
import { randomUUID } from 'node:crypto';
import type { ModuleContext } from '../routing/types';
import type { CrewGroups } from './groups';

// POST /api/crew/groups {name, member}            -> gașcă nouă cu cod PINK-XXXX
// POST /api/crew/groups/:code/join {member}        -> intri cu codul
// GET  /api/crew/groups/:code?me=<id>              -> membrii (doar pentru membri)
// PUT  /api/crew/groups/:code/members/:id {...}    -> poziția / numele / mod fantomă
// DELETE /api/crew/groups/:code/members/:id        -> ieși din gașcă
// PUT  /api/crew/groups/:code/pact {me, nodeId, time | nodeId:null}
export function mountCrewGroupRoutes(router: Router, ctx: ModuleContext, groups: CrewGroups) {
  const lastPut = new Map<string, number>();
  const emit = (code: string, version: number, reason: string) =>
    Promise.resolve(
      ctx.eventBus.publish({
        eventId: 'evt-crew-' + randomUUID(),
        type: 'crew.updated',
        occurredAt: new Date().toISOString(),
        festivalId: 'hackstage-demo',
        schemaVersion: 1,
        simulated: false,
        payload: { code, version, reason }, // fără coordonate: telefoanele gășcii își cer singure datele
      } as never),
    ).catch(() => {});
  const send = (res: Response, r: { ok: boolean; status?: number; error?: string; group?: unknown }, code = 200) =>
    r.ok ? res.status(code).json(r.group) : res.status(r.status ?? 400).json({ error: r.error });

  router.post('/api/crew/groups', (req: Request, res: Response) => {
    const r = groups.create(req.body?.name, req.body?.member);
    if (r.ok) emit(r.group.code, r.group.version, 'created');
    send(res, r, 201);
  });
  router.post('/api/crew/groups/:code/join', (req: Request, res: Response) => {
    const r = groups.join(String(req.params.code), req.body?.member);
    if (r.ok) emit(r.group.code, r.group.version, 'joined');
    send(res, r);
  });
  router.get('/api/crew/groups/:code', (req: Request, res: Response) => {
    send(res, groups.get(String(req.params.code), String(req.query.me ?? '')));
  });
  router.put('/api/crew/groups/:code/members/:id', (req: Request, res: Response) => {
    const key = `${req.params.code}:${req.params.id}`;
    const now = Date.now();
    if (now - (lastPut.get(key) ?? 0) < 1500) return res.status(429).json({ error: 'prea des (max 1 / 1.5 s)' });
    lastPut.set(key, now);
    const r = groups.update(String(req.params.code), String(req.params.id), req.body, now);
    if (r.ok) emit(r.group.code, r.group.version, 'moved');
    send(res, r);
  });
  router.delete('/api/crew/groups/:code/members/:id', (req: Request, res: Response) => {
    // ?by=<cine cere>: tu însuți (ieși) sau șeful gășcii (scoate pe cineva)
    const id = String(req.params.id);
    const r = groups.leave(String(req.params.code), id, req.query.by ? String(req.query.by) : id);
    if (!r.ok) return res.status(r.status).json({ error: r.error });
    emit(String(req.params.code).toUpperCase(), -1, r.kicked ? 'removed' : 'left');
    res.status(204).end();
  });
  router.put('/api/crew/groups/:code/beacon', (req: Request, res: Response) => {
    const r = groups.setBeacon(String(req.params.code), String(req.body?.me ?? ''), req.body);
    if (r.ok) emit(r.group.code, r.group.version, 'beacon');
    send(res, r);
  });
  router.put('/api/crew/groups/:code/pact', (req: Request, res: Response) => {
    const r = groups.setPact(String(req.params.code), String(req.body?.me ?? ''), req.body);
    if (r.ok) emit(r.group.code, r.group.version, 'pact');
    send(res, r);
  });
}

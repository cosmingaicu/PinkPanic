import type { Router, Request, Response } from 'express';

/**
 * 📷 Pod între camerele lui Cosmin (gaicu/demo_app.py, FastAPI pe :8081) și SOS-ul festivalului.
 * Nu atinge codul lui: citește GET {CAMERA_URL}/api/incidents la 2 s; pentru fiecare incident nou
 * (bătaie / mosh) creează un SOS prin POST /api/sos (reporterId cam-<id>), cu poza din cameră.
 * Când operatorul închide SOS-ul în panou, trimite verdictul înapoi: Fals -> false_alarm, Preluat/Rezolvat -> confirmed.
 *   CAMERA_URL=http://127.0.0.1:8081   CAMERA_NODE=stage-main (locul camerei pe hartă)   CAMERA_NAME=C1
 *   GET /api/cameras/status · GET /api/cameras/links (sosId -> incident) · GET /api/cameras/snapshot/:incidentId
 */
export interface CameraIncident { id: string; label: string; score: number; timestamp?: string; verdict?: string | null; frames?: number; fps?: number; clip_duration?: number }
type Fetch = typeof fetch;

const WHAT: Record<string, { category: string; text: string }> = {
  fight: { category: 'security', text: 'bătaie / îmbrânceală detectată' },
  mosh: { category: 'security', text: 'mosh pit periculos / aglomerație' },
};

export function cameraSosBody(inc: CameraIncident, opts: { cameraName: string; nodeId: string; label?: string }) {
  const w = WHAT[inc.label] ?? { category: 'other', text: `${inc.label} detectat` };
  const pct = Math.round((inc.score ?? 0) * 100);
  return {
    clientRequestId: `cam-${inc.id}`,
    category: w.category,
    message: `📷 Camera ${opts.cameraName}: ${w.text} (${pct}%)`.slice(0, 280),
    location: { nodeId: opts.nodeId, ...(opts.label ? { label: opts.label } : {}) },
    contactOk: false,
    reporterId: `cam-${inc.id}`.slice(0, 100),
    simulated: false,
  };
}

export function startCameraBridge(opts: {
  router: Router;
  eventBus: { on(name: string, fn: (evt: any) => void): unknown };
  selfUrl: string;
  cameraUrl?: string;
  nodeId?: string;
  nodeLabel?: (id: string) => string | undefined;
  cameraName?: string;
  fetchFn?: Fetch;
  everyMs?: number;
}) {
  const f = opts.fetchFn ?? fetch;
  const base = opts.cameraUrl?.replace(/\/+$/, '');
  const nodeId = opts.nodeId ?? 'stage-main';
  const cameraName = opts.cameraName ?? 'C1';
  const st = { connected: false, lastError: '' as string, incidents: 0, lastAt: null as string | null };
  const sosToInc = new Map<string, string>();
  const incToSos = new Map<string, string>();
  const verdictSent = new Set<string>();
  const incInfo = new Map<string, { frames: number; fps: number; label: string; score: number; camera: string }>();

  let busy: Promise<void> | null = null;
  function pull() { busy ??= doPull().finally(() => { busy = null; }); return busy; }
  async function doPull() {
    if (!base) return;
    try {
      const r = await f(`${base}/api/incidents`);
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const { pending = [] } = (await r.json()) as { pending?: CameraIncident[] };
      if (!st.connected) console.log(`📷 Camere conectate: ${base} (incidente noi -> SOS în panou)`);
      st.connected = true; st.lastError = '';
      for (const inc of pending) {
        if (!inc?.id || incToSos.has(inc.id) || inc.verdict) continue;
        const body = cameraSosBody(inc, { cameraName, nodeId, label: opts.nodeLabel?.(nodeId) });
        const res = await f(`${opts.selfUrl}/api/sos`, { method: 'POST', headers: { 'content-type': 'application/json', 'idempotency-key': body.clientRequestId }, body: JSON.stringify(body) });
        const rec = (await res.json().catch(() => ({}))) as { id?: string };
        if (rec.id) {
          incToSos.set(inc.id, rec.id); sosToInc.set(rec.id, inc.id);
          incInfo.set(inc.id, { frames: Math.max(0, Math.min(200, Number(inc.frames) || 0)), fps: Math.max(1, Math.min(30, Number(inc.fps) || 8)), label: inc.label, score: inc.score, camera: cameraName });
          st.incidents++; st.lastAt = new Date().toISOString();
          console.log(`📷 Incident ${inc.id} (${inc.label} ${Math.round(inc.score * 100)}%) -> ${rec.id}`);
        }
      }
    } catch (e) {
      if (st.connected || !st.lastError) console.log(`📷 Nu ajung la camere (${base}): ${(e as Error).message}`);
      st.connected = false; st.lastError = (e as Error).message;
    }
  }

  async function verdict(sosId: string, status: string) {
    const inc = sosToInc.get(sosId);
    if (!base || !inc || verdictSent.has(inc)) return;
    const v = status === 'cancelled' ? 'false_alarm' : ['assigned', 'on_scene', 'resolved'].includes(status) ? 'confirmed' : null;
    if (!v) return;
    verdictSent.add(inc);
    try {
      await f(`${base}/api/incidents/${encodeURIComponent(inc)}/verdict`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ verdict: v }) });
      console.log(`📷 Verdict trimis camerei: ${inc} = ${v}`);
    } catch { verdictSent.delete(inc); }
  }

  opts.eventBus.on('festival.event', (evt: { type?: string; payload?: { id?: string; status?: string } }) => {
    if (evt?.type === 'sos.updated' && evt.payload?.id && evt.payload.status) void verdict(evt.payload.id, evt.payload.status);
  });

  opts.router.get('/api/cameras/status', (_req: Request, res: Response) => {
    res.json({ configured: !!base, url: base ?? null, nodeId, cameraName, ...st });
  });
  opts.router.get('/api/cameras/links', (_req: Request, res: Response) => {
    res.json(Object.fromEntries(sosToInc));
  });
  // poza din cameră, prin serverul nostru (telefonul / panoul nu ajung la 127.0.0.1:8081 al laptopului lui Cosmin)
  opts.router.get('/api/cameras/snapshot/:incidentId', async (req: Request, res: Response) => {
    if (!base) return res.status(404).end();
    try {
      const r = await f(`${base}/api/incidents/${encodeURIComponent(String(req.params.incidentId))}/snapshot.jpg`);
      if (!r.ok) return res.status(r.status).end();
      res.type('image/jpeg').setHeader('Cache-Control', 'public, max-age=3600');
      res.send(Buffer.from(await r.arrayBuffer()));
    } catch { res.status(502).end(); }
  });

  // 🎥 clipul incidentului (cadrele salvate de pipeline-ul lui Cosmin), pentru panou și telefonul îngerului
  opts.router.get('/api/cameras/incident/:incidentId', (req: Request, res: Response) => {
    const info = incInfo.get(String(req.params.incidentId));
    if (!info) return res.status(404).json({ error: 'incident necunoscut' });
    res.json({ id: req.params.incidentId, ...info });
  });
  opts.router.get('/api/cameras/frame/:incidentId/:index', async (req: Request, res: Response) => {
    const i = Number(req.params.index);
    if (!base || !Number.isInteger(i) || i < 0 || i > 500) return res.status(404).end();
    try {
      const r = await f(`${base}/api/incidents/${encodeURIComponent(String(req.params.incidentId))}/frames/${i}.jpg`);
      if (!r.ok) return res.status(r.status).end();
      res.type('image/jpeg').setHeader('Cache-Control', 'public, max-age=3600');
      res.send(Buffer.from(await r.arrayBuffer()));
    } catch { res.status(502).end(); }
  });

  let timer: ReturnType<typeof setInterval> | null = null;
  if (base) { void pull(); timer = setInterval(pull, opts.everyMs ?? 2000); }
  return { pull, verdict, stop: () => timer && clearInterval(timer), links: sosToInc, status: st };
}

import { randomBytes } from "node:crypto";
import { NextFunction, Request, Response } from "express";
import { z } from "zod";
import { config as appConfig } from "../../core/config";
import { HttpError } from "../../core/errors";
import { ModuleContext } from "../../core/moduleContract";
import { AuthenticatedRequest } from "../../middleware/auth";
import { validateBody } from "../../middleware/validate";
import { SosConfig, loadSosConfig } from "./config";
import { FetchFn } from "./geo";
import { SosLive } from "./live";

/** Motorul de echipaje al Evei (ResponderStore), legat în full-server.ts. */
export interface CrewEngine {
  teams: () => { id: string; label: string; kind: string }[];
  nearestNode: (x: number, y: number) => string;
  /** Aruncă o eroare cu `status` (404/409) dacă echipajul nu poate pleca. */
  dispatch: (input: {
    sosId: string;
    category: string;
    nodeId: string;
    teamId?: string;
  }) => { teamId: string };
  finish: (sosId: string) => void;
  reset: () => void;
}

const STATUSES = [
  "acknowledged",
  "assigned",
  "on_scene",
  "resolved",
  "cancelled",
] as const;
type SosStatus = "new" | (typeof STATUSES)[number];

/** Contractul SosRecord din packages/contracts/src/sos.ts */
interface SosRecord {
  id: string;
  status: SosStatus;
  category: string;
  createdAt: string;
  updatedAt: string;
  assignedTeam?: string;
  note?: string;
}

const sosRequest = z.object({
  clientRequestId: z.string().min(1).max(100).optional(),
  category: z.enum(["medical", "lost", "security", "other"]),
  message: z.string().max(280).optional(),
  location: z
    .object({
      nodeId: z.string().min(1).max(60).optional(),
      x: z.number().finite().optional(),
      y: z.number().finite().optional(),
      label: z.string().max(80).optional(),
    })
    .refine((l) => l.nodeId || (l.x !== undefined && l.y !== undefined), {
      message: "nodeId sau x,y obligatorii",
    }),
  contactOk: z.boolean().default(false),
  notifyCrew: z.boolean().default(false),
  reporterId: z.string().min(1).max(100).optional(),
  simulated: z.boolean().default(true),
});

const statusPatch = z.object({
  status: z.enum(STATUSES),
  teamId: z.string().max(60).optional(),
  by: z.string().max(60).optional(),
});

const position = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  accuracy: z.number().nonnegative().optional(),
});
const livePing = z.object({ position: position.optional() });
const crewPing = livePing.extend({ teamId: z.string().max(60) });

interface StoredSos {
  record: SosRecord;
  request: z.infer<typeof sosRequest> & { clientRequestId: string };
  limitKey: string;
}

const ALLOWED_FROM: Record<(typeof STATUSES)[number], SosStatus[]> = {
  acknowledged: ["new"],
  assigned: ["new", "acknowledged"],
  on_scene: ["assigned"],
  resolved: ["assigned", "on_scene"],
  cancelled: ["new", "acknowledged", "assigned", "on_scene"],
};

const WINDOW_MS = 15 * 60_000;
const MAX_PER_WINDOW = 3;
// Un SOS uitat deschis nu blochează telefonul la nesfârșit.
const ACTIVE_MAX_MS = 2 * 60 * 60_000;

const isOpen = (r: SosRecord) =>
  r.status !== "resolved" && r.status !== "cancelled";

export function createSosModule(
  config: SosConfig,
  crew: CrewEngine,
  options: { fetchFn?: FetchFn; gpsWaitMs?: number } = {}
) {
  return ({ router, db, eventBus, requireRole }: ModuleContext) => {
    const sosList = db.collection<StoredSos>("sos");
    const live = new SosLive(config, options.fetchFn, options.gpsWaitMs);

    const load = (id: unknown): StoredSos => {
      const sos = sosList.get(String(id));
      if (!sos) throw new HttpError(404, "SOS inexistent");
      return sos;
    };

    const save = (sos: StoredSos, patch: Partial<SosRecord>) => {
      sos.record = {
        ...sos.record,
        ...patch,
        updatedAt: new Date().toISOString(),
      };
      sosList.set(sos.record.id, sos);
      eventBus.publish({
        type: "sos.updated",
        simulated: sos.request.simulated,
        payload: sos.record,
      });
      return sos.record;
    };

    const dispatch = (sos: StoredSos, teamId?: string) => {
      const { nodeId, x, y } = sos.request.location;
      try {
        return crew.dispatch({
          sosId: sos.record.id,
          category: sos.record.category,
          nodeId: nodeId ?? crew.nearestNode(x!, y!),
          teamId,
        }).teamId;
      } catch (err) {
        const status = (err as { status?: number }).status;
        if (!status) throw err;
        throw new HttpError(status, (err as Error).message);
      }
    };

    const release = (sosId: string) => {
      live.close(sosId);
      try {
        crew.finish(sosId);
      } catch {
        // fără misiune (nepreluat sau închis deja din panou)
      }
    };

    // Misiunile sunt doar în memorie: după un restart le refacem din SOS-urile salvate.
    for (const sos of sosList.list()) {
      const { status, assignedTeam } = sos.record;
      if (status !== "assigned" && status !== "on_scene") continue;
      try {
        dispatch(sos, assignedTeam);
      } catch (err) {
        console.warn("[SOS] misiune nerefăcută:", (err as Error).message);
      }
    }

    eventBus.on("demo.reset", () => {
      live.clear();
      crew.reset();
    });

    const enforceLimits = (limitKey: string) => {
      const now = Date.now();
      const mine = sosList
        .list()
        .filter((s) => s.limitKey === limitKey)
        .map((s) => ({ ...s.record, age: now - Date.parse(s.record.createdAt) }));
      // Fără `id` în răspuns: pentru telefon, 409 + id înseamnă „deja trimis”.
      if (mine.some((s) => isOpen(s) && s.age < ACTIVE_MAX_MS)) {
        throw new HttpError(
          429,
          "Ai deja un SOS activ. Pentru o urgență reală sună la 112."
        );
      }
      if (mine.filter((s) => s.age < WINDOW_MS).length >= MAX_PER_WINDOW) {
        throw new HttpError(
          429,
          "Prea multe SOS-uri în 15 minute. Pentru o urgență reală sună la 112."
        );
      }
    };

    // Fără autentificare: un token lipsă sau expirat nu trebuie să oprească un SOS.
    router.post(
      "/api/sos",
      validateBody(sosRequest as unknown as z.ZodSchema),
      (req: Request, res: Response) => {
        const body = req.body as z.infer<typeof sosRequest>;
        const clientRequestId =
          body.clientRequestId ?? req.get("idempotency-key")?.slice(0, 100);
        if (!clientRequestId) {
          throw new HttpError(400, "clientRequestId e obligatoriu");
        }
        const existing = sosList
          .list()
          .find((s) => s.request.clientRequestId === clientRequestId);
        if (existing) {
          res.status(409).json(existing.record);
          return;
        }
        const limitKey = body.reporterId ?? `ip:${req.ip}`;
        enforceLimits(limitKey);

        const now = new Date().toISOString();
        const sos: StoredSos = {
          record: {
            id: `sos-${randomBytes(6).toString("hex")}`,
            status: "new",
            category: body.category,
            createdAt: now,
            updatedAt: now,
          },
          request: { ...body, clientRequestId },
          limitKey,
        };
        const { id } = sos.record;
        sosList.set(id, sos);
        eventBus.publish({
          type: "sos.created",
          simulated: body.simulated,
          payload: sos.record,
        });
        res.status(201).json(sos.record);

        const openNow = () => {
          const current = sosList.get(id);
          return current && isOpen(current.record) ? current : null;
        };
        live
          .alert(
            { id, category: body.category, placeLabel: body.location.label },
            () => openNow() !== null
          )
          .then((sms) => {
            const current = openNow();
            if (sms === "sent" && current?.record.status === "new") {
              save(current, { note: "SMS-ul către echipaj a fost trimis." });
            }
          })
          .catch((err) => console.error("[SOS] alertare eșuată:", err));
      }
    );

    router.get("/api/sos/:id", (req: Request, res: Response) => {
      res.json(load(req.params.id).record);
    });

    router.patch(
      "/api/sos/:id",
      requireRole("participant", "crew", "operator", "show-director"),
      validateBody(statusPatch),
      (req: AuthenticatedRequest, res: Response) => {
        const sos = load(req.params.id);
        const { status, teamId } = req.body as z.infer<typeof statusPatch>;
        if (req.user?.role === "participant" && status !== "cancelled") {
          throw new HttpError(403, "Participantul poate doar să anuleze");
        }
        const { status: current, assignedTeam } = sos.record;
        if (assignedTeam && teamId && teamId !== assignedTeam) {
          throw new HttpError(409, "SOS-ul e preluat de alt echipaj");
        }
        if (current === status) {
          res.json(sos.record);
          return;
        }
        if (!ALLOWED_FROM[status].includes(current)) {
          throw new HttpError(409, `SOS-ul e deja în starea „${current}”`);
        }

        const patch: Partial<SosRecord> = { status };
        if (status === "assigned") {
          patch.assignedTeam = dispatch(sos, teamId);
          patch.note = "Rămâi pe loc dacă poți. Echipa vine spre tine.";
        }
        if (status === "on_scene") {
          patch.note = "Echipa spune că a ajuns. Fă-le semn.";
        }
        if (status === "resolved") patch.note = "Ajutor primit. Ai grijă de tine!";
        if (status === "cancelled") patch.note = undefined;
        const record = save(sos, patch);
        if (!isOpen(record)) release(record.id);
        res.json(record);
      }
    );

    // GPS real de la persoana care cere ajutor. Cheia e clientRequestId, știut doar de telefonul ei.
    router.post(
      "/api/sos/:id/live",
      validateBody(livePing),
      (req: Request, res: Response) => {
        const sos = load(req.params.id);
        if (req.get("x-sos-key") !== sos.request.clientRequestId) {
          throw new HttpError(403, "Cheie greșită");
        }
        const { id, status, assignedTeam } = sos.record;
        if (!isOpen(sos.record)) {
          res.json({ status, victim: null, responder: null, route: null });
          return;
        }
        if (req.body.position) live.moveVictim(id, req.body.position);
        res.json({ status, ...live.view(id, assignedTeam) });
      }
    );

    // Telefonul echipajului: anunță că e disponibil, își trimite poziția, primește SOS-urile deschise.
    router.post(
      "/api/sos-crew/ping",
      requireRole("crew", "operator"),
      validateBody(crewPing),
      (req: Request, res: Response, next: NextFunction) => {
        const { teamId, position: pos } = req.body as z.infer<typeof crewPing>;
        if (!crew.teams().some((t) => t.id === teamId)) {
          next(new HttpError(404, "Echipaj inexistent"));
          return;
        }
        if (pos) live.moveTeam(teamId, pos);
        const open = sosList
          .list()
          .filter(({ record: r }) => isOpen(r))
          .filter(({ record: r }) => !r.assignedTeam || r.assignedTeam === teamId)
          .slice(-5)
          .map(({ record, request }) => ({
            ...record,
            message: request.message,
            location: request.location,
            contactOk: request.contactOk,
            live: live.view(record.id, teamId),
          }));
        res.json({ sos: open });
      }
    );
  };
}

/** Modulul cu setările din .env. */
export function registerSosModule(ctx: ModuleContext, crew: CrewEngine) {
  const config = loadSosConfig(process.env);
  const base = config.publicUrl ?? `http://localhost:${appConfig.port}`;
  console.log(`[SOS] Telefonul echipajului: ${base}/echipaj.html (codul = DEMO_TOKEN_CREW)`);
  console.log(
    config.phone && config.gateway
      ? "[SOS] SMS activ"
      : "[SOS] SMS neconfigurat: textul apare doar aici"
  );
  if (!config.publicUrl) {
    console.log("[SOS] PUBLIC_URL lipsește: SMS-ul va avea doar ruta Google Maps");
  }
  createSosModule(config, crew)(ctx);
}

import { Request } from "express";
import { z } from "zod";
import { config as appConfig } from "../../core/config";
import { HttpError } from "../../core/errors";
import { ModuleContext } from "../../core/moduleContract";
import { validateBody } from "../../middleware/validate";
import { SosAlertConfig, loadSosAlertConfig } from "./config";
import { FetchFn } from "./geo";
import { AlertRole, AlertStatus, SosAlertService, isClosed } from "./service";

const position = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  accuracy: z.number().nonnegative().optional(),
});
const newAlert = z.object({
  clientRequestId: z.string().min(8).max(100),
  category: z.enum(["medical", "lost", "security", "other"]),
  message: z.string().max(280).optional(),
  placeLabel: z.string().max(60).optional(),
  position: position.optional(),
});
const standby = z.object({
  code: z.string().max(100),
  position: position.optional(),
});
const statusChange = z.object({
  status: z.enum(["accepted", "arrived", "resolved", "cancelled"]),
});

/** Cine și din ce stare poate trece alerta în starea nouă. */
const TRANSITIONS: Record<
  Exclude<AlertStatus, "sent">,
  { role: AlertRole; from: AlertStatus[] }
> = {
  accepted: { role: "responder", from: ["sent"] },
  arrived: { role: "responder", from: ["accepted"] },
  resolved: { role: "responder", from: ["arrived"] },
  cancelled: { role: "victim", from: ["sent", "accepted", "arrived"] },
};

export function createSosAlertModule(
  config: SosAlertConfig,
  fetchFn?: FetchFn
) {
  return ({ router, eventBus }: ModuleContext) => {
    const service = new SosAlertService(config, fetchFn);
    eventBus.on("demo.reset", () => service.clear());

    const access = (req: Request) => {
      const found = service.find(
        String(req.params.id),
        req.get("x-sos-key") ?? ""
      );
      if (!found) throw new HttpError(404, "Alertă inexistentă sau cheie greșită");
      return found;
    };

    router.post("/api/sos-alerts", validateBody(newAlert), (req, res) => {
      const alert = service.create(req.body);
      res.status(201).json({ id: alert.id, key: alert.keys.victim });
    });

    router.post("/api/sos-alerts/standby", validateBody(standby), (req, res) => {
      if (!service.isResponderCode(req.body.code)) {
        throw new HttpError(403, "Cod de salvator greșit");
      }
      res.json({ alert: service.standbyPing(req.body.position) });
    });

    router.get("/api/sos-alerts/:id", (req, res) => {
      const { alert, role } = access(req);
      res.json(service.view(alert, role));
    });

    router.post(
      "/api/sos-alerts/:id/position",
      validateBody(position),
      (req, res) => {
        const { alert, role } = access(req);
        service.move(alert, role, req.body);
        res.json(service.view(alert, role));
      }
    );

    router.post(
      "/api/sos-alerts/:id/status",
      validateBody(statusChange),
      (req, res) => {
        const { alert, role } = access(req);
        const next = req.body.status as Exclude<AlertStatus, "sent">;
        const rule = TRANSITIONS[next];
        if (role !== rule.role) throw new HttpError(403, "Acțiune nepermisă");
        if (alert.status !== next) {
          if (!rule.from.includes(alert.status)) {
            throw new HttpError(
              409,
              isClosed(alert.status)
                ? "Alerta e deja închisă"
                : "Alerta nu e în starea potrivită"
            );
          }
          alert.status = next;
        }
        res.json(service.view(alert, role));
      }
    );
  };
}

/** Modulul cu setările din .env; afișează în consolă linkul salvatorului. */
export function registerSosAlertModule(ctx: ModuleContext) {
  const config = loadSosAlertConfig(process.env);
  const base = config.publicUrl ?? `http://localhost:${appConfig.port}`;
  console.log(`[SOS] Pagina salvatorului: ${base}/salvator.html#cod=${config.responderCode}`);
  console.log(
    config.phone && config.gateway
      ? "[SOS] SMS activ"
      : "[SOS] SMS neconfigurat: textul apare doar aici"
  );
  if (!config.publicUrl) {
    console.log("[SOS] PUBLIC_URL lipsește: SMS-ul va avea doar ruta Google Maps");
  }
  createSosAlertModule(config)(ctx);
}

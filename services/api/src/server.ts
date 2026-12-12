import http from "http";
import express, { Router, Request, Response, NextFunction } from "express";
import cors from "cors";
import { config } from "./core/config";
import { HttpError, fromBodyParserError } from "./core/errors";
import { ModuleContext, RegisterModuleFn } from "./core/moduleContract";
import { createSharedDb } from "./db/store";
import { SharedEventBus } from "./realtime/eventBus";
import { attachWsGateway } from "./realtime/wsGateway";
import { attachAuthContext, requireRole } from "./middleware/auth";
import { registerExampleModule } from "./modules/_example/example.router";
import { registerModule as registerRouting } from "./modules/routing";
import { registerModule as registerCrew } from "./modules/crew";
import { ModuleContext as EveModuleContext } from "./modules/routing/types";
import { registerSosAlertModule } from "./modules/sos-alert";
import { mountWebApps } from "./webApps";

export function createApp(
  modules: RegisterModuleFn[] = [],
  { dbPath = config.dbPath }: { dbPath?: string } = {}
) {
  const app = express();
  const db = createSharedDb(config.festivalId, dbPath);
  const eventBus = new SharedEventBus(config.festivalId);

  app.use(cors({ origin: config.corsOrigin }));
  app.use(express.json({ limit: "2mb" }));
  app.use(attachAuthContext);

  app.use((req: Request, _res: Response, next: NextFunction) => {
    console.log(`[${new Date().toISOString()}] ${req.method} ${req.originalUrl}`);
    next();
  });

  app.get("/health", (_req: Request, res: Response) => {
    res.status(200).json({
      status: "ok",
      service: "festivalos-backend",
      festivalId: config.festivalId,
      uptimeSec: Math.floor(process.uptime()),
    });
  });

  app.get("/api/demo/state", (_req: Request, res: Response) => {
    res.status(200).json(db.getState());
  });

  app.post(
    "/api/demo/reset",
    requireRole("operator", "show-director"),
    (_req: Request, res: Response) => {
      const nextState = db.resetDemoState();
      const resetEvent = eventBus.publish({
        type: "demo.reset",
        simulated: true,
        payload: { routeVersion: nextState.routeVersion },
      });
      res.status(200).json({ state: nextState, event: resetEvent });
    }
  );

  for (const registerFn of modules) {
    const moduleRouter = Router();
    registerFn({ router: moduleRouter, db, eventBus, requireRole });
    app.use(moduleRouter);
  }

  app.use(
    (err: unknown, _req: Request, res: Response, next: NextFunction) => {
      if (res.headersSent) {
        next(err);
        return;
      }

      const httpError =
        err instanceof HttpError ? err : fromBodyParserError(err);
      if (httpError) {
        res.status(httpError.statusCode).json({
          error: httpError.message,
          details: httpError.details ?? null,
        });
        return;
      }

      console.error("[UNHANDLED_ERROR]", err);
      res.status(500).json({ error: "Eroare internă de server" });
    }
  );

  const server = http.createServer(app);
  const wss = attachWsGateway(server, eventBus, db);

  return { app, server, wss, db, eventBus };
}

if (require.main === module) {
  // Modulele Evei declară requireRole(role: string); rolurile cerute sunt valide.
  const forEve = (ctx: ModuleContext) => ctx as unknown as EveModuleContext;
  const registeredModules: RegisterModuleFn[] = [
    registerExampleModule,
    (ctx) => registerRouting(forEve(ctx)),
    (ctx) => registerCrew(forEve(ctx)),
    registerSosAlertModule,
  ];

  const { app, server } = createApp(registeredModules);
  mountWebApps(app);
  server.listen(config.port, () => {
    console.log(
      `FestivalOS API listening on http://localhost:${config.port} (WS: /ws)`
    );
  });
}

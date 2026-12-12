import { Router } from "express";
import { SharedDb, Role } from "../db/store";
import { SharedEventBus } from "../realtime/eventBus";

export interface ModuleContext {
  router: Router;
  db: SharedDb;
  eventBus: SharedEventBus;
  requireRole: (...roles: Role[]) => ReturnType<
    typeof import("../middleware/auth").requireRole
  >;
}

export type RegisterModuleFn = (ctx: ModuleContext) => void;

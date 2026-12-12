import type { Router, RequestHandler } from 'express';
import type { EventEnvelope } from '../../../../../packages/contracts/src/events';

/**
 * Contextul pe care îl primește registerModule (manual, cap. 28).
 * Ana va furniza implementarea reală (db, eventBus, auth). Până atunci folosim
 * stub-ul din dev-server.ts. Păstrăm interfața minimă ca să se lege ușor.
 */
export interface EventBusLike {
  publish(event: EventEnvelope): void | Promise<void>;
}

export interface ModuleContext {
  router: Router;
  db?: unknown;
  eventBus: EventBusLike;
  requireRole?: (role: string) => RequestHandler;
}

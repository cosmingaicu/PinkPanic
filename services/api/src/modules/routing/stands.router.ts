import type { Router } from 'express';
import type { RoutingStore } from './store';
import fixture from '../../../../../packages/contracts/fixtures/stands.json';

/** GET /api/stands — standuri FICTIVE pe categorii (toalete, mâncare, băuturi...), legate de un nod al grafului. */
export function mountStandRoutes(router: Router, store: RoutingStore) {
  const stands = fixture.stands.filter((s) => store.hasNode(s.nodeId));
  router.get('/api/stands', (_req, res) => res.json({ categories: fixture.categories, stands }));
}

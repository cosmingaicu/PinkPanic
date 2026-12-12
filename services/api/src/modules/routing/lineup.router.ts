import type { Router } from 'express';
import type { RoutingStore } from './store';
import { materializeLineup, type LineupFixture } from './lineup';
import fixture from '../../../../../packages/contracts/fixtures/lineup.json';

/** GET /api/lineup — EVE-08 (lineup demo, artiști fictivi). ?now=ISO doar pentru teste/demo. */
export function mountLineupRoutes(router: Router, store: RoutingStore, fx: LineupFixture = fixture as LineupFixture) {
  router.get('/api/lineup', (req, res) => {
    const q = typeof req.query.now === 'string' ? Date.parse(req.query.now) : NaN;
    res.json(materializeLineup(fx, store.graph, Number.isFinite(q) ? q : Date.now()));
  });
}

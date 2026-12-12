import { describe, it, expect } from 'vitest';
import { previewPath, zonesForEdges, diffClosed } from './graph-preview.js';
import { RoutingStore } from '../../services/api/src/modules/routing/store';
import { shortestPath } from '../../services/api/src/modules/routing/dijkstra';
import { buildAdjacency } from '../../services/api/src/modules/routing/graph';

const map = new RoutingStore().currentMap();

describe('Panou operator · previzualizare traseu', () => {
  it('fără blocaje: același traseu ca serverul (gate -> stage-main pe e1,e2,e7,e8)', () => {
    const p = previewPath(map, 'gate', 'stage-main');
    expect(p.edges).toEqual(['e1', 'e2', 'e7', 'e8']);
  });

  it('cu ciornă de blocaje: identic cu Dijkstra-ul serverului pentru toate perechile', () => {
    const closed = new Set(['e2', 'e7']);
    const adj = buildAdjacency(map, closed);
    const locs = map.nodes.filter((n) => n.kind === 'location').map((n) => n.id);
    for (const a of locs) for (const b of locs) {
      if (a === b) continue;
      const server = shortestPath(adj, a, b);
      const preview = previewPath(map, a, b, closed);
      expect(preview.found).toBe(server.found);
      if (server.found) expect(preview.meters).toBe(server.meters);
    }
  });

  it('toate aleile spre scenă închise -> found:false (nu inventăm traseu)', () => {
    const p = previewPath(map, 'gate', 'stage-main', new Set(['e8', 'e11', 'e12', 'e19']));
    expect(p.found).toBe(false);
  });

  it('affectedZones și diff ciornă/publicat', () => {
    expect(zonesForEdges(map, ['e8'])).toEqual(['main']);
    expect(diffClosed(['e4'], ['e2', 'e7'])).toEqual({ toClose: ['e2', 'e7'], toOpen: ['e4'] });
  });
});

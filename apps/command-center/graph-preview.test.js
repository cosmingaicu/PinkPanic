import { describe, it, expect } from 'vitest';
import { previewPath, zonesForEdges, diffClosed } from './graph-preview.js';
import { RoutingStore } from '../../services/api/src/modules/routing/store';
import { shortestPath } from '../../services/api/src/modules/routing/dijkstra';
import { buildAdjacency } from '../../services/api/src/modules/routing/graph';
import fixture from '../../services/api/src/modules/routing/__fixtures__/graph-v1.json';
const G = fixture;

const map = new RoutingStore(G).currentMap();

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

import { defaultEnds, demoPresets } from './graph-preview.js';
describe('Panou operator · preseturi din graf (fără id-uri fixe)', () => {
  it('intrare -> scena principală din zone', () => {
    expect(defaultEnds(map)).toEqual({ from: 'gate', to: 'stage-main' });
  });
  it('preseturile închid părți ale drumului spre scenă și schimbă traseul', () => {
    const p = demoPresets(map);
    expect(p).toEqual({ central: ['e2', 'e7'], stage: ['e8'], entrance: ['e1'] });
    const before = previewPath(map, 'gate', 'stage-main');
    const after = previewPath(map, 'gate', 'stage-main', new Set(p.central));
    expect(after.found).toBe(true);
    expect(after.edges).not.toEqual(before.edges);
  });
  it('merge și pe un graf mic fără zone de scenă', () => {
    const tiny = { nodes: [{ id: 'a', label: 'A', kind: 'location', x: 0, y: 0 }, { id: 'b', label: 'B', kind: 'location', x: 1, y: 1 }],
      edges: [{ id: 'x', from: 'a', to: 'b', meters: 10, crowdPenalty: 1 }], zones: [] };
    expect(defaultEnds(tiny)).toEqual({ from: 'a', to: 'b' });
    expect(demoPresets(tiny)).toEqual({ central: ['x'], stage: ['x'], entrance: ['x'] });
  });
});

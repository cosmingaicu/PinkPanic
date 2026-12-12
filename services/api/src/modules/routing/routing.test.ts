import { describe, it, expect } from 'vitest';
import fixture from '../../../../../packages/contracts/fixtures/festival-graph.json';
import type { FestivalGraph } from '../../../../../packages/contracts/src/graph';
import { buildAdjacency, validateGraph, nearestNode } from './graph';
import { shortestPath } from './dijkstra';

const graph = fixture as FestivalGraph;

/** Verifică că un traseu e o succesiune validă de noduri + muchii deschise. */
function assertValidPath(nodes: string[], edges: string[], closed: string[] = []) {
  expect(edges.length).toBe(nodes.length - 1);
  edges.forEach((id, i) => {
    const e = graph.edges.find((x) => x.id === id)!;
    expect(e).toBeDefined();
    expect(closed).not.toContain(id);
    const pair = [nodes[i], nodes[i + 1]];
    const ok = (e.from === pair[0] && e.to === pair[1]) || (!e.oneWay && e.from === pair[1] && e.to === pair[0]);
    expect(ok, `muchia ${id} nu leagă ${pair.join('->')}`).toBe(true);
  });
}

describe('EVE-02 graf', () => {
  it('fixture-ul este valid și are cele 5 repere obligatorii', () => {
    expect(validateGraph(graph)).toEqual([]);
    const types = graph.zones.map((z) => z.type);
    expect(types).toEqual(expect.arrayContaining(['entrance', 'stage', 'food', 'medical']));
    expect(types.filter((t) => t === 'stage').length).toBeGreaterThanOrEqual(2);
  });

  it('detectează muchii către noduri inexistente', () => {
    const bad = { ...graph, edges: [...graph.edges, { id: 'x', from: 'gate', to: 'nope', meters: 5, closed: false, crowdPenalty: 1 }] };
    expect(validateGraph(bad).join()).toMatch(/nope/);
  });

  it('graful complet este conex (toate nodurile accesibile din intrare)', () => {
    const adj = buildAdjacency(graph);
    for (const n of graph.nodes) expect(shortestPath(adj, 'gate', n.id).found).toBe(true);
  });

  it('nearestNode găsește nodul cel mai apropiat', () => {
    const gate = graph.nodes.find((n) => n.id === 'gate')!;
    expect(nearestNode(graph, gate.x - 0.5, gate.y + 0.5).id).toBe('gate');
  });
});

describe('EVE-05 Smart Routing (Dijkstra, cost = meters × crowdPenalty)', () => {
  it('normal: intrare -> scena principală pe drumul scurt prin Info Point', () => {
    const p = shortestPath(buildAdjacency(graph), 'gate', 'stage-main');
    expect(p.found).toBe(true);
    expect(p.nodes).toEqual(['gate', 'j-south', 'info', 'j-north', 'stage-main']);
    assertValidPath(p.nodes, p.edges);
  });

  it('coridorul scurt închis: se alege drumul alternativ (T2)', () => {
    const closed = ['e2'];
    const p = shortestPath(buildAdjacency(graph, closed), 'gate', 'stage-main');
    expect(p.found).toBe(true);
    expect(p.edges).not.toContain('e2');
    assertValidPath(p.nodes, p.edges, closed);
  });

  it('toate coridoarele spre scenă închise: fără rută, fără linie falsă (T3)', () => {
    const closed = ['e8'];
    const p = shortestPath(buildAdjacency(graph, closed), 'gate', 'stage-main');
    expect(p.found).toBe(false);
    expect(p.nodes).toEqual([]);
    expect(p.edges).toEqual([]);
  });

  it('schimbarea costurilor nu produce rute imposibile', () => {
    const crowded: FestivalGraph = {
      ...graph,
      edges: graph.edges.map((e) => (e.id === 'e7' ? { ...e, crowdPenalty: 10 } : e)),
    };
    const p = shortestPath(buildAdjacency(crowded), 'gate', 'stage-main');
    expect(p.found).toBe(true);
    expect(p.edges).not.toContain('e7'); // ocolește coridorul aglomerat
    assertValidPath(p.nodes, p.edges);
  });

  it('respectă muchiile cu sens unic', () => {
    const g: FestivalGraph = {
      ...graph,
      edges: [{ id: 'a', from: 'gate', to: 'j-south', meters: 10, closed: false, crowdPenalty: 1, oneWay: true }],
    };
    const adj = buildAdjacency(g);
    expect(shortestPath(adj, 'gate', 'j-south').found).toBe(true);
    expect(shortestPath(adj, 'j-south', 'gate').found).toBe(false);
  });
});

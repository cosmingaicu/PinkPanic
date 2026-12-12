import { describe, it, expect } from 'vitest';
import graph from '../../packages/contracts/fixtures/festival-graph.json';
import { demoNight, friendNight, computeWrapped, shortestMeters, shortestNodes, localHour } from './wrapped-core.js';

const H = 3_600_000;
const T = Date.parse('2026-12-12T16:00:00Z'); // 18:00 la București
const lineup = {
  timezone: 'Europe/Bucharest',
  sets: [
    { id: 'a', stageNodeId: 'stage-main', stageLabel: 'Scena principală · Pink', artist: 'Neon Lotus', startsAt: new Date(T).toISOString(), endsAt: new Date(T + 2 * H).toISOString() },
    { id: 'b', stageNodeId: 'techno', stageLabel: 'Techno Tent', artist: 'Bass Owl', startsAt: new Date(T + 2 * H).toISOString(), endsAt: new Date(T + 5 * H).toISOString() },
    { id: 'c', stageNodeId: 'lake-stage', stageLabel: 'Scena de pe lac', artist: 'Moon Choir', startsAt: new Date(T + 5 * H).toISOString(), endsAt: new Date(T + 8 * H).toISOString() },
  ],
};

describe('Festival Wrapped', () => {
  it('distanțe și trasee pe aleile hărții', () => {
    expect(shortestMeters(graph, 'gate', 'gate')).toBe(0);
    const m = shortestMeters(graph, 'gate', 'stage-main');
    expect(m).toBeGreaterThan(100);
    const p = shortestNodes(graph, 'gate', 'stage-main');
    expect(p[0]).toBe('gate');
    expect(p.at(-1)).toBe('stage-main');
    expect(localHour(T)).toBe(18);
  });

  it('calculează km, scena ta, artistul tău, prietenul cu care ai stat cel mai mult', () => {
    const stays = [
      { nodeId: 'gate', from: T - H / 2, to: T - H / 4 },
      { nodeId: 'stage-main', from: T, to: T + 2 * H },
      { nodeId: 'food', from: T + 2 * H, to: T + 2.3 * H },
      { nodeId: 'stage-main', from: T + 2.4 * H, to: T + 3 * H },
    ];
    const friends = [
      { id: 'ioana', name: 'Ioana', emoji: '🦊', stays: [{ nodeId: 'stage-main', from: T, to: T + 3 * H }] },
      { id: 'radu', name: 'Radu', emoji: '🍀', stays: [{ nodeId: 'food', from: T + 2 * H, to: T + 2.3 * H }] },
      { id: 'teo', name: 'Teo', emoji: '🐼', stays: [{ nodeId: 'camping', from: T, to: T + 3 * H }] },
    ];
    const w = computeWrapped({ graph, stays, friends, lineup, crowd: { nodes: [{ id: 'stage-main', count: 312 }] } });
    expect(w.topStage).toMatchObject({ id: 'stage-main', mins: 156 });
    expect(w.topArtist).toMatchObject({ artist: 'Neon Lotus', mins: 120 });
    expect(w.bestFriend).toMatchObject({ name: 'Ioana', mins: 156 });
    expect(w.crew.map((c) => c.name)).toEqual(['Ioana', 'Radu']); // Teo nu a fost cu tine
    expect(w.km).toBeGreaterThan(0);
    expect(w.steps).toBe(Math.round(w.meters / 0.75));
    expect(w.peak).toMatchObject({ id: 'stage-main', count: 312 });
    expect(w.persona.id).toBe('frontrow'); // 100% din concerte la aceeași scenă
    expect(w.path[0]).toBe('gate');
  });

  it('noaptea demo e realistă și deterministă', () => {
    const a = demoNight(graph, lineup, 7);
    const b = demoNight(graph, lineup, 7);
    expect(a).toEqual(b);
    expect(a[0].nodeId).toBe('gate');
    expect(a.at(-1).nodeId).toBe('camping');
    expect(a.some((s) => ['stage-main', 'techno', 'lake-stage'].includes(s.nodeId))).toBe(true);
    for (let i = 1; i < a.length; i++) expect(a[i].from).toBeGreaterThanOrEqual(a[i - 1].to);
    const f = friendNight(graph, a, 1, 3);
    const w = computeWrapped({ graph, stays: a, friends: [{ id: 'x', name: 'X', stays: f }], lineup });
    expect(w.bestFriend.mins).toBeGreaterThan(60); // prietenul cu afinitate 1 a stat cu tine toată noaptea
    expect(w.artists.length).toBeGreaterThan(0);
  });
});

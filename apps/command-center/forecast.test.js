import { describe, it, expect } from 'vitest';
import { forecast, lineupEffect, recommend, capacityFor } from './forecast.js';

const map = {
  nodes: [{ id: 'main', label: 'Main' }, { id: 'acu', label: 'Acustic' }, { id: 'j', label: 'J' }, { id: 'food', label: 'Food' }],
  edges: [{ id: 'e1', from: 'j', to: 'main' }, { id: 'e2', from: 'food', to: 'main' }, { id: 'e3', from: 'j', to: 'acu' }],
  zones: [{ nodeId: 'main', type: 'stage' }, { nodeId: 'acu', type: 'stage' }, { nodeId: 'food', type: 'food' }],
};
const now = Date.parse('2026-12-12T20:00:00Z');
const lineup = { sets: [
  { stageNodeId: 'main', artist: 'PINK PANIC (headliner)', startsAt: '2026-12-12T20:10:00Z', endsAt: '2026-12-12T21:30:00Z' },
  { stageNodeId: 'acu', artist: 'Duo', startsAt: '2026-12-12T19:00:00Z', endsAt: '2026-12-12T20:10:00Z' },
] };
const heat = {
  nodes: [{ id: 'main', count: 200, trend: 20 }, { id: 'acu', count: 60, trend: 0 }, { id: 'food', count: 40, trend: -10 }, { id: 'j', count: 30, trend: 0 }],
  edges: [{ id: 'e1', count: 50 }, { id: 'e2', count: 10 }],
};

describe('Command Center · prognoză 15 min', () => {
  it('headliner-ul care urcă pe scenă crește prognoza; finalul de set o scade', () => {
    expect(lineupEffect(lineup.sets, 'main', now).factor).toBe(1.8);
    expect(lineupEffect(lineup.sets, 'acu', now).factor).toBe(0.65);
    expect(lineupEffect(lineup.sets, 'food', now).factor).toBe(1);
  });
  it('sortat după risc, intersecțiile ignorate, nivel critic peste capacitate', () => {
    const f = forecast({ heat, lineup, map, nowMs: now });
    expect(f.map((x) => x.nodeId)).toEqual(['main', 'acu', 'food']); // food scade la 0 (trend negativ)
    expect(f[0].predicted).toBe(Math.round((200 + 20 * 7.5 * 0.6) * 1.8));
    expect(f[0].level).toBe('critical');
    expect(f[0].why).toMatch(/headliner/);
    expect(capacityFor('stage')).toBe(320);
  });
  it('recomandări: deviază pe aleea cea mai aglomerată (dacă zona rămâne accesibilă), echipaj, alternativă liniștită', () => {
    const all = forecast({ heat, lineup, map, nowMs: now });
    const recs = recommend(all[0], { map, heat, all, reachable: () => true });
    expect(recs.map((r) => r.kind)).toEqual(['divert', 'steward', 'advise']);
    expect(recs[0].edgeId).toBe('e1');
    expect(recs[2].nodeId).toBe('acu');
    const noDivert = recommend(all[0], { map, heat, all, reachable: () => false });
    expect(noDivert.map((r) => r.kind)).toEqual(['steward', 'advise']);
  });
});

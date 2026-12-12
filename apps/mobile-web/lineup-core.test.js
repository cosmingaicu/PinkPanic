import { describe, it, expect } from 'vitest';
import { setStatus, progress, nowPlaying, clashes, dueReminders, walkMinutes, fmtTime, fmtIn, favStore } from './lineup-core.js';

const S = (id, stage, a, b) => ({ id, stageNodeId: stage, artist: id, startsAt: a, endsAt: b });
const lineup = {
  stages: [{ nodeId: 'main', label: 'Main' }, { nodeId: 'two', label: 'Two' }],
  sets: [
    S('a', 'main', '2026-12-12T18:00:00Z', '2026-12-12T19:00:00Z'),
    S('b', 'main', '2026-12-12T19:30:00Z', '2026-12-12T21:00:00Z'),
    S('c', 'two', '2026-12-12T18:30:00Z', '2026-12-12T20:00:00Z'),
  ],
};
const now = Date.parse('2026-12-12T18:30:00Z');

describe('EVE-08 lineup · logică', () => {
  it('status + progres', () => {
    expect(setStatus(lineup.sets[0], now)).toBe('live');
    expect(setStatus(lineup.sets[1], now)).toBe('upcoming');
    expect(setStatus(lineup.sets[0], Date.parse('2026-12-12T19:00:00Z'))).toBe('done');
    expect(progress(lineup.sets[0], now)).toBe(0.5);
  });
  it('acum live + următorul pe fiecare scenă', () => {
    const np = nowPlaying(lineup, now);
    expect(np[0].live.id).toBe('a');
    expect(np[0].next.id).toBe('b');
    expect(np[1].live.id).toBe('c');
    expect(np[1].next).toBeNull();
  });
  it('suprapuneri doar între scene diferite', () => {
    expect(clashes(lineup.sets).map(([x, y]) => x.id + y.id)).toEqual(['ac', 'cb']);
    expect(clashes([lineup.sets[0], lineup.sets[1]])).toEqual([]);
  });
  it('reamintire cu 15 min înainte, o singură dată', () => {
    const at = Date.parse('2026-12-12T19:20:00Z');
    expect(dueReminders(lineup.sets, at).map((s) => s.id)).toEqual(['b']);
    expect(dueReminders(lineup.sets, at, new Set(['b']))).toEqual([]);
  });
  it('formatări', () => {
    expect(walkMinutes(300)).toBe(5);
    expect(fmtTime('2026-12-12T18:00:00Z')).toBe('20:00');
    expect(fmtIn(25 * 60_000)).toBe('în 25 min');
    expect(fmtIn(90 * 60_000)).toBe('în 1 h 30 min');
  });
  it('favorite persistente', () => {
    const mem = new Map();
    const st = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) };
    const f = favStore(st);
    expect(f.toggle('a')).toBe(true);
    expect(favStore(st).has('a')).toBe(true);
    expect(f.toggle('a')).toBe(false);
  });
});

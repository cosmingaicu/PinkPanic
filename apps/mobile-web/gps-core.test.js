import { describe, it, expect } from 'vitest';
import { toMap, snapToPaths, nearestLocation, smooth, UNIT_M } from './gps-core.js';
import graph from '../../packages/contracts/fixtures/festival-graph.json';

const anchor = { lat: 44.4268, lon: 26.1025, x: 50, y: 80, scale: 1, rot: 0 };
const metersNorth = (m) => anchor.lat + m / 110_540;

describe('📍 GPS -> harta festivalului', () => {
  it('locul de calibrare e exact punctul ales pe hartă; nordul e în sus', () => {
    expect(toMap(anchor, anchor.lat, anchor.lon)).toEqual({ x: 50, y: 80 });
    const p = toMap(anchor, metersNorth(60), anchor.lon);
    expect(p.x).toBeCloseTo(50, 5);
    expect(p.y).toBeCloseTo(80 - 60 / UNIT_M, 5);
  });

  it('scara demo: 10 m prin sală = 80 m de festival la ×8', () => {
    const p = toMap({ ...anchor, scale: 8 }, metersNorth(10), anchor.lon);
    expect(80 - p.y).toBeCloseTo(80 / UNIT_M, 4);
  });

  it('nu iese din hartă', () => {
    const p = toMap(anchor, metersNorth(5000), anchor.lon);
    expect(p.y).toBe(1);
  });

  it('punctul se lipește de cea mai apropiată alee și știe cel mai apropiat loc', () => {
    const gate = graph.nodes.find((n) => n.id === 'gate');
    const s = snapToPaths(graph, gate.x + 0.4, gate.y + 0.3);
    expect(s.d).toBeLessThan(1);
    expect(nearestLocation(graph, gate.x + 0.4, gate.y + 0.3).id).toBe('gate');
  });

  it('netezirea: GPS precis mișcă mai mult decât unul slab', () => {
    const a = smooth({ x: 0, y: 0 }, { x: 10, y: 0 }, 5).x;
    const b = smooth({ x: 0, y: 0 }, { x: 10, y: 0 }, 50).x;
    expect(a).toBeGreaterThan(b);
  });
});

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

describe('📏 calibrare în 2 puncte (scara se potrivește singură)', () => {
  it('ai mers 20 m spre est și pe hartă ai mers 40 de unități spre dreapta -> scara ×12, fără rotație', async () => {
    const { fitTwoPoints, toMap } = await import('./gps-core.js');
    const lat = 45.0, dLon = 20 / (111_320 * Math.cos((lat * Math.PI) / 180));
    const A = { lat, lon: 25, x: 30, y: 50 }, B = { lat, lon: 25 + dLon, x: 70, y: 50 };
    const f = fitTwoPoints(A, B);
    expect(f.meters).toBe(20);
    expect(f.scale).toBeCloseTo(12, 1);
    expect(f.rot).toBe(0);
    // cu scara găsită, punctul B ajunge exact unde l-ai atins
    const p = toMap({ ...A, scale: f.scale, rot: f.rot }, B.lat, B.lon);
    expect(p.x).toBeCloseTo(70, 0);
    expect(p.y).toBeCloseTo(50, 0);
  });
  it('mers spre nord dar pe hartă spre dreapta -> rotație, și B tot iese pe loc', async () => {
    const { fitTwoPoints, toMap } = await import('./gps-core.js');
    const A = { lat: 45, lon: 25, x: 20, y: 40 }, B = { lat: 45 + 30 / 110_540, lon: 25, x: 50, y: 40 };
    const f = fitTwoPoints(A, B);
    const p = toMap({ ...A, scale: f.scale, rot: f.rot }, B.lat, B.lon);
    expect(Math.abs(f.rot)).toBe(90);
    expect(p.x).toBeCloseTo(50, 0);
    expect(p.y).toBeCloseTo(40, 0);
  });
  it('prea puțin mers (GPS-ul tremură) -> null', async () => {
    const { fitTwoPoints } = await import('./gps-core.js');
    expect(fitTwoPoints({ lat: 45, lon: 25, x: 10, y: 10 }, { lat: 45 + 3 / 110_540, lon: 25, x: 60, y: 10 })).toBeNull();
  });
});

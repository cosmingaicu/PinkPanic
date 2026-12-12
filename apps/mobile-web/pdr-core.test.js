import { describe, it, expect } from 'vitest';
import { createStepDetector, headingFrom, stepOnMap, STEP_M } from './pdr-core.js';
import { UNIT_M } from './gps-core.js';

// mers simulat: ~1.8 pași/s, vârfuri de ~3 m/s² peste gravitație, plus zgomot
function walk(seconds, hz = 50, stepsPerSec = 1.8, amp = 3, noise = 0.4, seed = 1) {
  let s = seed;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647 - 0.5) * 2;
  const out = [];
  for (let i = 0; i < seconds * hz; i++) {
    const t = i / hz;
    const z = 9.81 + amp * Math.max(0, Math.sin(2 * Math.PI * stepsPerSec * t)) ** 2 + noise * rnd();
    out.push([t * 1000, 0.3 * rnd(), 0.3 * rnd(), z]);
  }
  return out;
}

describe('👣 pași + busolă (fără GPS)', () => {
  it('numără corect pașii la mers (±1)', () => {
    const d = createStepDetector();
    for (const [t, x, y, z] of walk(10)) d.feed(t, x, y, z);
    expect(Math.abs(d.steps - 18)).toBeLessThanOrEqual(1);
  });

  it('telefonul ținut în mână, nemișcat (doar zgomot) -> 0 pași', () => {
    const d = createStepDetector();
    for (const [t, x, y, z] of walk(10, 50, 1.8, 0, 0.4)) d.feed(t, x, y, z);
    expect(d.steps).toBe(0);
  });

  it('busola: iPhone (webkitCompassHeading) și Android (absolute alpha)', () => {
    expect(headingFrom({ webkitCompassHeading: 90 })).toBe(90);
    expect(headingFrom({ absolute: true, alpha: 270 })).toBe(90);
    expect(headingFrom({ absolute: false, alpha: 10 })).toBeNull();
  });

  it('un pas spre nord urcă pe hartă, unul spre est merge la dreapta', () => {
    const n = stepOnMap({ x: 50, y: 50 }, 0);
    expect(n.x).toBeCloseTo(50, 6);
    expect(50 - n.y).toBeCloseTo(STEP_M / UNIT_M, 6);
    const e = stepOnMap({ x: 50, y: 50 }, 90, 8);
    expect(e.x - 50).toBeCloseTo((STEP_M * 8) / UNIT_M, 6);
  });
});

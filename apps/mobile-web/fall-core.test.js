import { describe, it, expect } from 'vitest';
import { createFallDetector, simulateFall, simulateToss } from './fall-core.js';

const run = (samples, opts) => {
  const d = createFallDetector(opts);
  return samples.map((s) => d.push(s)).filter(Boolean);
};

describe('fall-core (FallGuard adaptat)', () => {
  it('detectează o cădere urmată de nemișcare', () => {
    const ev = run(simulateFall());
    expect(ev).toHaveLength(1);
    expect(ev[0].type).toBe('fall');
    expect(ev[0].peak).toBeGreaterThan(24);
  });

  it('detectează și telefonul aruncat pe pat (ca în FallGuard)', () => {
    expect(run(simulateToss())).toHaveLength(1);
  });

  it('NU declanșează când omul sare și continuă să danseze', () => {
    expect(run(simulateFall({ dance: true }))).toHaveLength(0);
  });

  it('NU declanșează când telefonul doar stă pe masă', () => {
    const still = Array.from({ length: 500 }, (_, i) => ({ t: i * 20, ax: 0, ay: 0, az: 9.81, rot: 0 }));
    expect(run(still)).toHaveLength(0);
  });

  it('o singură alertă în perioada de pauză (cooldown)', () => {
    const a = simulateFall();
    const b = simulateFall({ t0: a[a.length - 1].t + 20 });
    expect(run([...a, ...b])).toHaveLength(1);
  });
});

// 👣 Navigare FĂRĂ GPS (pedestrian dead reckoning): numărăm pașii din accelerometru și luăm direcția
// din busolă. Merge în mulțime, în corturi și fără semnal. Logică pură, testată.
import { UNIT_M } from './gps-core.js';

export const STEP_M = 0.7; // lungimea medie a unui pas

/**
 * Detector de pași: magnitudinea accelerației (cu gravitație) netezită; un pas = vârf peste prag,
 * cu cel puțin 280 ms între pași (nimeni nu face mai mult de ~3.5 pași/s).
 */
export function createStepDetector({ onStep, threshold = 1.1, minGapMs = 280 } = {}) {
  let lp = 9.81, base = 9.81, armed = true, lastStep = -Infinity, steps = 0;
  return {
    feed(tMs, ax, ay, az) {
      const m = Math.hypot(ax, ay, az);
      lp = lp * 0.75 + m * 0.25; // filtru trece-jos (scoate tremuratul)
      base = base * 0.98 + m * 0.02; // nivelul de bază (gravitația, ~9.81)
      const d = lp - base;
      if (armed && d > threshold && tMs - lastStep > minGapMs) {
        armed = false;
        lastStep = tMs;
        steps++;
        onStep?.(tMs);
        return true;
      }
      if (d < threshold * 0.3) armed = true; // ne rearmăm după ce a coborât
      return false;
    },
    get steps() { return steps; },
  };
}

/** Direcția (0 = nord, 90 = est) dintr-un eveniment deviceorientation; null dacă nu e absolută. */
export function headingFrom(e, screenAngle = 0) {
  let h = null;
  if (typeof e.webkitCompassHeading === 'number') h = e.webkitCompassHeading; // iPhone
  else if (e.absolute && typeof e.alpha === 'number') h = 360 - e.alpha; // Android (deviceorientationabsolute)
  if (h == null) return null;
  return (((h + screenAngle) % 360) + 360) % 360;
}

/** Un pas în direcția `headingDeg` -> noua poziție pe hartă (y crește spre sud). */
export function stepOnMap(pos, headingDeg, scale = 1, rotDeg = 0, stepM = STEP_M) {
  const r = ((headingDeg + rotDeg) * Math.PI) / 180;
  const k = (stepM * scale) / UNIT_M;
  return { x: clamp(pos.x + Math.sin(r) * k, 1, 99), y: clamp(pos.y - Math.cos(r) * k, 1, 99) };
}

function clamp(v, a, b) {
  return Math.max(a, Math.min(b, v));
}

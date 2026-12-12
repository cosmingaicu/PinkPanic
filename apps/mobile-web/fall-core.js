// 📳 Detectare cădere (portat din FallGuard: filtru low-pass pentru gravitație +
// accelerație liniară), adaptat pentru festival unde lumea sare și dansează:
//   1) cădere liberă scurtă   |a| < FREE_FALL (telefonul „plutește”)
//   2) impact în ≤ 1 s        |a| > IMPACT sau accelerație liniară > LINEAR (regula FallGuard)
//      + rotire bruscă        giroscop > ROTATION °/s în jurul impactului
//   3) nemișcare după impact  ~2 s fără mișcare mare  -> abia atunci e „cădere”
// Săritura la concert are 1+2 dar nu și 3 (omul continuă să danseze), deci nu declanșează.
// Pur (fără DOM), testat în fall-core.test.js.

export const FALL_DEFAULTS = {
  alpha: 0.8, // FallGuard: filtrul de gravitație
  freeFall: 3.5, // m/s²
  freeFallMs: 60,
  impact: 24, // m/s² (≈ 2,5 g)
  linear: 10, // m/s² (pragul din FallGuard)
  rotation: 180, // °/s
  impactWindowMs: 1000,
  stillMs: 2000,
  stillTolerance: 2.2, // |a| în jurul lui g ± toleranță = nemișcat
  cooldownMs: 30000,
};

const G = 9.81;

export function createFallDetector(opts = {}) {
  const o = { ...FALL_DEFAULTS, ...opts };
  const gravity = [0, 0, G];
  let phase = 'idle'; // idle -> falling -> impact -> (fall)
  let freeStart = 0, freeEnd = 0, impactAt = 0, lastFall = -Infinity, maxRot = 0;
  let stillSince = 0;

  /**
   * @param {{t:number, ax:number, ay:number, az:number, rot?:number}} s
   *   ax..az = accelerationIncludingGravity (m/s²), rot = |rotationRate| (°/s)
   * @returns {null | {type:'fall', at:number, peak:number, rot:number}}
   */
  function push(s) {
    const mag = Math.hypot(s.ax, s.ay, s.az);
    gravity[0] = o.alpha * gravity[0] + (1 - o.alpha) * s.ax;
    gravity[1] = o.alpha * gravity[1] + (1 - o.alpha) * s.ay;
    gravity[2] = o.alpha * gravity[2] + (1 - o.alpha) * s.az;
    const lin = Math.max(Math.abs(s.ax - gravity[0]), Math.abs(s.ay - gravity[1]), Math.abs(s.az - gravity[2]));
    const rot = s.rot ?? 0;
    if (s.t - lastFall < o.cooldownMs) return null;

    if (phase === 'idle' || phase === 'falling') {
      if (mag < o.freeFall) {
        if (!freeStart) freeStart = s.t;
        freeEnd = s.t;
        if (s.t - freeStart >= o.freeFallMs) phase = 'falling';
        maxRot = Math.max(maxRot, rot);
        return null;
      }
      freeStart = 0;
      if (phase === 'falling') {
        maxRot = Math.max(maxRot, rot);
        if (s.t - freeEnd > o.impactWindowMs) { reset(); return null; }
        if (mag > o.impact || lin > o.linear) {
          phase = 'impact'; impactAt = s.t; stillSince = 0;
          o._peak = mag;
        }
      }
      return null;
    }

    if (phase === 'impact') {
      if (s.t - impactAt < 400) { maxRot = Math.max(maxRot, rot); return null; } // lasă impactul să se termine
      const still = Math.abs(mag - G) < o.stillTolerance && rot < 60;
      if (still) {
        if (!stillSince) stillSince = s.t;
        if (s.t - stillSince >= o.stillMs) {
          const ev = maxRot >= o.rotation || o._peak > o.impact * 1.25
            ? { type: 'fall', at: impactAt, peak: Math.round(o._peak * 10) / 10, rot: Math.round(maxRot) }
            : null;
          lastFall = ev ? s.t : lastFall;
          reset();
          return ev;
        }
      } else {
        stillSince = 0;
        if (s.t - impactAt > o.stillMs + 2500) reset(); // a continuat să se miște: era dans / săritură
      }
    }
    return null;
  }

  function reset() { phase = 'idle'; freeStart = 0; freeEnd = 0; impactAt = 0; maxRot = 0; stillSince = 0; }

  return { push, reset, get phase() { return phase; } };
}

/** Generator de semnal pentru teste și pentru butonul „Simulează cădere”. */
export function simulateFall({ t0 = 0, hz = 50, dance = false } = {}) {
  const out = [];
  const dt = 1000 / hz;
  let t = t0;
  const add = (n, f) => { for (let i = 0; i < n; i++, t += dt) out.push({ t, ...f(i) }); };
  add(50, () => ({ ax: 0.2, ay: 0.3, az: G, rot: 5 })); // stă în picioare
  add(12, () => ({ ax: 0.5, ay: 0.4, az: 1.2, rot: 240 })); // cade (≈ 240 ms cădere liberă, se rotește)
  add(4, (i) => ({ ax: 8, ay: 6, az: 26 - i, rot: 320 })); // impact cu solul
  if (dance) add(250, (i) => ({ ax: Math.sin(i / 3) * 7, ay: 2, az: G + Math.cos(i / 2) * 8, rot: 150 })); // continuă să danseze
  else add(200, () => ({ ax: 9.6, ay: 0.4, az: 1.1, rot: 3 })); // stă întins, nemișcat
  return out;
}

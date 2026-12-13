// 📳 Detectare cădere: regula din FallGuard, aceeași sensibilitate ca în aplicația Flutter:
//   filtru low-pass pentru gravitație (alpha 0.8) -> accelerație liniară pe fiecare axă;
//   orice axă > 10 m/s² (sau un șoc total > 24 m/s²) = posibilă cădere.
// Singurul filtru în plus, pentru festival: după șoc telefonul trebuie să stea ~1 s
// (pe jos, pe pat). Cine sare și continuă să danseze nu se oprește, deci nu declanșează.
// Oricum urmează ecranul „Ai căzut?” 15 s, unde omul poate anula.
// Pur (fără DOM), testat în fall-core.test.js.

export const FALL_DEFAULTS = {
  alpha: 0.8, // FallGuard
  linear: 10, // m/s², pragul din FallGuard
  impact: 24, // m/s² (≈ 2,5 g) total
  settleMs: 250, // lăsăm telefonul să se oprească din ricoșeu
  stillMs: 1000, // cât trebuie să stea nemișcat după șoc
  stillTolerance: 3, // |a| în jurul lui g ± toleranță
  stillRot: 90, // °/s
  giveUpMs: 4000, // dacă nu se oprește în 4 s, era mișcare normală
  cooldownMs: 20000,
};

const G = 9.81;

export function createFallDetector(opts = {}) {
  const o = { ...FALL_DEFAULTS, ...opts };
  let gravity = null;
  let shockAt = 0, peak = 0, stillSince = 0, lastFall = -Infinity;

  /**
   * @param {{t:number, ax:number, ay:number, az:number, rot?:number}} s
   *   ax..az = accelerationIncludingGravity (m/s²), rot = |rotationRate| (°/s)
   * @returns {null | {type:'fall', at:number, peak:number}}
   */
  function push(s) {
    const mag = Math.hypot(s.ax, s.ay, s.az);
    if (!gravity) gravity = [s.ax, s.ay, s.az];
    gravity[0] = o.alpha * gravity[0] + (1 - o.alpha) * s.ax;
    gravity[1] = o.alpha * gravity[1] + (1 - o.alpha) * s.ay;
    gravity[2] = o.alpha * gravity[2] + (1 - o.alpha) * s.az;
    const lin = Math.max(Math.abs(s.ax - gravity[0]), Math.abs(s.ay - gravity[1]), Math.abs(s.az - gravity[2]));
    const rot = s.rot ?? 0;
    if (s.t - lastFall < o.cooldownMs) return null;

    if (lin > o.linear || mag > o.impact) {
      if (!shockAt) peak = 0;
      shockAt = s.t; stillSince = 0; // un șoc nou mută fereastra
      peak = Math.max(peak, mag, lin);
      return null;
    }
    if (!shockAt) return null;
    if (s.t - shockAt < o.settleMs) return null;
    if (s.t - shockAt > o.giveUpMs) { shockAt = 0; stillSince = 0; return null; }

    const still = Math.abs(mag - G) < o.stillTolerance && rot < o.stillRot;
    if (!still) { stillSince = 0; return null; }
    if (!stillSince) stillSince = s.t;
    if (s.t - stillSince < o.stillMs) return null;

    const ev = { type: 'fall', at: shockAt, peak: Math.round(peak * 10) / 10 };
    lastFall = s.t; shockAt = 0; stillSince = 0;
    return ev;
  }

  function reset() { gravity = null; shockAt = 0; stillSince = 0; }
  return { push, reset, get armed() { return !!shockAt; } };
}

/** Generator de semnal pentru teste și pentru butonul „Testează”. */
export function simulateFall({ t0 = 0, hz = 50, dance = false } = {}) {
  const out = [];
  const dt = 1000 / hz;
  let t = t0;
  const add = (n, f) => { for (let i = 0; i < n; i++, t += dt) out.push({ t, ...f(i) }); };
  add(50, () => ({ ax: 0.2, ay: 0.3, az: G, rot: 5 })); // stă în picioare
  add(12, () => ({ ax: 0.5, ay: 0.4, az: 1.2, rot: 240 })); // cade
  add(4, (i) => ({ ax: 8, ay: 6, az: 26 - i, rot: 320 })); // impact
  if (dance) add(250, (i) => ({ ax: Math.sin(i / 3) * 7, ay: 2, az: G + Math.cos(i / 2) * 8, rot: 150 })); // continuă să danseze
  else add(120, () => ({ ax: 9.6, ay: 0.4, az: 1.1, rot: 3 })); // stă întins, nemișcat
  return out;
}

/** O aruncare pe pat (ca la testul cu telefonul): fără cădere liberă clară, șoc moale, apoi stă. */
export function simulateToss({ t0 = 0, hz = 60 } = {}) {
  const out = [];
  const dt = 1000 / hz;
  let t = t0;
  const add = (n, f) => { for (let i = 0; i < n; i++, t += dt) out.push({ t, ...f(i) }); };
  add(40, () => ({ ax: 0.3, ay: 6.5, az: 7.4, rot: 8 })); // în mână
  add(6, () => ({ ax: 4, ay: 14, az: 12, rot: 200 })); // aruncarea
  add(10, () => ({ ax: 1, ay: 3, az: 4, rot: 260 })); // zboară
  add(3, () => ({ ax: 2, ay: 4, az: 21, rot: 120 })); // aterizează pe pat
  add(90, () => ({ ax: 0.2, ay: 0.4, az: 9.8, rot: 2 })); // stă pe pat
  return out;
}

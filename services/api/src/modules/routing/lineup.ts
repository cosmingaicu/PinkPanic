import type { FestivalGraph } from '../../../../../packages/contracts/src/graph';

export interface LineupFixture {
  festivalId: string;
  timezone: string;
  dayStartsAt: string; // "06:00": înainte de ora asta suntem încă în ziua precedentă a festivalului
  sets: { id: string; stageNodeId: string; artist: string; genre?: string; start: string; end: string }[];
}

export interface LineupSet {
  id: string;
  stageNodeId: string;
  stageLabel: string;
  artist: string;
  genre?: string;
  startsAt: string; // ISO UTC
  endsAt: string;
}

const pad = (n: number) => String(n).padStart(2, '0');
const toMin = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
};

/** Ora locală (în `tz`) ca părți, fără biblioteci externe. */
function localParts(ms: number, tz: string) {
  const f = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  });
  const p = Object.fromEntries(f.formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  return { y: +p.year, mo: +p.month, d: +p.day, h: +p.hour, mi: +p.minute, s: +p.second };
}

/** UTC ms pentru o oră locală dată în `tz` (corect și la schimbarea orei). */
export function zonedToUtc(y: number, mo: number, d: number, minutes: number, tz: string) {
  const guess = Date.UTC(y, mo - 1, d, 0, minutes);
  const lp = localParts(guess, tz);
  const offset = Date.UTC(lp.y, lp.mo - 1, lp.d, lp.h, lp.mi, lp.s) - guess;
  const first = guess - offset;
  const lp2 = localParts(first, tz);
  const offset2 = Date.UTC(lp2.y, lp2.mo - 1, lp2.d, lp2.h, lp2.mi, lp2.s) - first;
  return guess - offset2;
}

/**
 * Lineup-ul pentru „ziua de festival” curentă (demo: orele din fixture se pun pe azi,
 * ca să fie mereu ceva live la prezentare). Seturile cu scene inexistente în graf sunt ignorate.
 */
export function materializeLineup(fx: LineupFixture, graph: FestivalGraph, nowMs: number) {
  const tz = fx.timezone;
  const dayStart = toMin(fx.dayStartsAt);
  const lp = localParts(nowMs, tz);
  let base = Date.UTC(lp.y, lp.mo - 1, lp.d);
  if (lp.h * 60 + lp.mi < dayStart) base -= 86_400_000; // după miezul nopții = încă ziua precedentă
  const bd = new Date(base);
  const [Y, M, D] = [bd.getUTCFullYear(), bd.getUTCMonth() + 1, bd.getUTCDate()];
  const at = (hhmm: string) => {
    let m = toMin(hhmm);
    if (m < dayStart) m += 24 * 60; // 02:00 = noaptea de după
    return zonedToUtc(Y, M, D, m, tz);
  };
  const label = new Map(graph.nodes.map((n) => [n.id, n.label]));
  const sets: LineupSet[] = fx.sets
    .filter((s) => label.has(s.stageNodeId))
    .map((s) => {
      const startsAt = at(s.start);
      let endsAt = at(s.end);
      if (endsAt <= startsAt) endsAt += 86_400_000;
      return {
        id: s.id, stageNodeId: s.stageNodeId, stageLabel: label.get(s.stageNodeId)!, artist: s.artist,
        ...(s.genre ? { genre: s.genre } : {}),
        startsAt: new Date(startsAt).toISOString(), endsAt: new Date(endsAt).toISOString(),
      };
    })
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  const stageIds = [...new Set(fx.sets.map((s) => s.stageNodeId))].filter((id) => label.has(id));
  return {
    festivalId: fx.festivalId,
    timezone: tz,
    day: `${Y}-${pad(M)}-${pad(D)}`,
    serverTime: new Date(nowMs).toISOString(),
    stages: stageIds.map((id) => ({ nodeId: id, label: label.get(id)! })),
    sets,
  };
}

/**
 * Aglomerație LIVE din telefoanele participanților (nu din panoul operatorului).
 *
 * Fiecare telefon trimite ANONIM, la ~10 s, unde se află: un id aleator de dispozitiv
 * (fără nume, fără cont) + poziția pe hartă. Serverul:
 *  - păstrează doar ultima poziție, și doar 90 s (TTL) -> cine închide aplicația dispare;
 *  - numără oamenii pe fiecare loc (nod) și pe fiecare alee (muchie);
 *  - transformă numărul în aglomerație: node.crowd = nr. oameni, edge.crowdPenalty = densitate;
 *  - publică pe hartă doar puncte gri, fără id-uri (cele reale sunt și „mișcate” puțin).
 * Rutarea (Dijkstra) și punctul de întâlnire folosesc automat aceste valori (store.setLive).
 */
import type { FestivalGraph, GraphEdge } from '../../../../../packages/contracts/src/graph';
import type { CrowdLevel } from '../../../../../packages/contracts/src/graph';
import type { RoutingStore } from './store';
import { thresholds } from './crowd';

export interface PresencePing {
  x: number;
  y: number;
  at: number;
  simulated: boolean;
  energy?: number; // 🔊 Vibe Radar: 0-100, calculat PE TELEFON din mișcare (+ opțional volum); doar numărul ajunge aici
}

export interface VibeMoment {
  id: string; // nodul
  label: string;
  energy: number;
  count: number;
  since: string;
}

export interface PresenceOptions {
  ttlMs?: number; // după cât timp uităm un telefon care nu mai trimite
  minIntervalMs?: number; // anti-spam: un telefon nu poate trimite mai des de atât
  nodeRadius?: number; // cât de aproape (unități hartă) de un loc contezi „acolo”
  edgeRadius?: number; // cât de aproape de o alee contezi „pe alee”
}

export interface PresenceAggregate {
  updatedAt: string;
  levelsVersion: number; // crește doar când se schimbă culoarea (low/medium/high) undeva
  total: number;
  real: number; // telefoane reale
  simulated: number; // participanți simulați (demo)
  nodes: { id: string; count: number; level: CrowdLevel; trend: number; energy: number }[];
  edges: { id: string; count: number; penalty: number; level: CrowdLevel }[];
  /** poziții anonime, plat: [x1, y1, x2, y2, ...] (fără id-uri) */
  dots: number[];
  hot: { id: string; label: string; count: number; level: CrowdLevel; trend: number }[];
  /** 🔊 energia medie a festivalului (0-100) și „momentele” — unde explodează distracția acum */
  vibe: number;
  moments: VibeMoment[];
}

/** Un „🔥 Moment”: energie mare, destulă lume și o creștere bruscă față de acum ~1 minut. */
export const MOMENT = { minEnergy: 72, minCount: 15, minRise: 18, holdMs: 30_000 };

const DEVICE_ID = /^[A-Za-z0-9_-]{8,64}$/;
const MAX_DOTS = 4000;
const HISTORY_MS = 5 * 60_000;
const TREND_MS = 2 * 60_000;

const lvl = (v: number, t: { medium: number; high: number }): CrowdLevel => (v >= t.high ? 'high' : v >= t.medium ? 'medium' : 'low');

/** Densitate (oameni / 10 m de alee) -> penalizare de cost: 1 (liber) ... 2.2 (blocat de lume). */
export function densityPenalty(count: number, meters: number) {
  const perTen = count / Math.max(1, meters / 10);
  return Math.round((1 + Math.min(1.2, perTen * 0.2)) * 100) / 100;
}

function segDist(px: number, py: number, ax: number, ay: number, bx: number, by: number) {
  const dx = bx - ax, dy = by - ay;
  const len2 = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

export class PresenceStore {
  private pings = new Map<string, PresencePing>();
  private history: { at: number; nodes: Record<string, number>; energy?: Record<string, number> }[] = [];
  private moments = new Map<string, VibeMoment & { until: number }>();
  private lastSignature = '';
  levelsVersion = 0;
  private last: PresenceAggregate | null = null;
  private readonly opts: Required<PresenceOptions>;

  constructor(private readonly routing: RoutingStore, opts: PresenceOptions = {}) {
    this.opts = { ttlMs: 90_000, minIntervalMs: 3_000, nodeRadius: 3.2, edgeRadius: 3, ...opts };
  }

  private get graph(): FestivalGraph {
    return this.routing.graph;
  }

  /** POST /api/presence. Întoarce nodul în care te-am numărat sau o eroare de validare. */
  ping(deviceId: unknown, pos: { x?: unknown; y?: unknown; nodeId?: unknown; energy?: unknown }, now = Date.now(), simulated = false) {
    if (typeof deviceId !== 'string' || !DEVICE_ID.test(deviceId)) {
      return { ok: false as const, status: 400, error: 'deviceId anonim invalid (8-64 caractere: litere, cifre, - sau _)' };
    }
    let x: number, y: number;
    if (typeof pos.nodeId === 'string') {
      const n = this.graph.nodes.find((k) => k.id === pos.nodeId);
      if (!n) return { ok: false as const, status: 404, error: 'nod necunoscut' };
      x = n.x;
      y = n.y;
    } else if (typeof pos.x === 'number' && typeof pos.y === 'number' && Number.isFinite(pos.x) && Number.isFinite(pos.y)) {
      if (pos.x < -5 || pos.x > 105 || pos.y < -5 || pos.y > 105) {
        return { ok: false as const, status: 400, error: 'poziția e în afara festivalului' };
      }
      x = pos.x;
      y = pos.y;
    } else {
      return { ok: false as const, status: 400, error: 'trimite { x, y } sau { nodeId }' };
    }
    const prev = this.pings.get(deviceId);
    if (prev && !simulated && now - prev.at < this.opts.minIntervalMs) {
      return { ok: false as const, status: 429, error: 'prea des; încearcă peste câteva secunde' };
    }
    if (pos.energy !== undefined && !(typeof pos.energy === 'number' && pos.energy >= 0 && pos.energy <= 100)) {
      return { ok: false as const, status: 400, error: 'energy: 0-100' };
    }
    this.pings.set(deviceId, { x, y, at: now, simulated, ...(typeof pos.energy === 'number' ? { energy: Math.round(pos.energy) } : {}) });
    return { ok: true as const, nodeId: this.nearestNodeId(x, y), ttlSec: Math.round(this.opts.ttlMs / 1000) };
  }

  /** Opt-out: telefonul cere să fie uitat imediat. */
  forget(deviceId: string) {
    return this.pings.delete(deviceId);
  }

  /** Elimină toți participanții simulați (când oprești simularea). */
  clearSimulated() {
    for (const [id, p] of this.pings) if (p.simulated) this.pings.delete(id);
  }

  private nearestNodeId(x: number, y: number) {
    let best = this.graph.nodes[0].id, bd = Infinity;
    for (const n of this.graph.nodes) {
      const d = Math.hypot(n.x - x, n.y - y);
      if (d < bd) (bd = d), (best = n.id);
    }
    return best;
  }

  /**
   * Recalculează aglomerația (apelat la ~5 s de server). Scrie valorile în RoutingStore,
   * deci /api/map, /api/routes/plan și /api/crew/meetpoint le folosesc imediat.
   * changed = s-a schimbat culoarea undeva (atunci emitem crowd.updated).
   */
  tick(now = Date.now()) {
    for (const [id, p] of this.pings) if (now - p.at > this.opts.ttlMs) this.pings.delete(id);
    const g = this.graph;
    const nodeCount: Record<string, number> = Object.fromEntries(g.nodes.map((n) => [n.id, 0]));
    const edgeCount: Record<string, number> = Object.fromEntries(g.edges.map((e) => [e.id, 0]));
    const eSum: Record<string, number> = {}, eN: Record<string, number> = {};
    const pos = new Map(g.nodes.map((n) => [n.id, n]));
    const dots: number[] = [];
    let real = 0, simulated = 0;
    for (const [id, p] of this.pings) {
      p.simulated ? simulated++ : real++;
      // nod (loc) cel mai apropiat
      let bn = '', bd = Infinity;
      for (const n of g.nodes) {
        const d = Math.hypot(n.x - p.x, n.y - p.y);
        if (d < bd) (bd = d), (bn = n.id);
      }
      if (bd <= this.opts.nodeRadius) {
        nodeCount[bn]++;
        if (p.energy !== undefined) (eSum[bn] = (eSum[bn] ?? 0) + p.energy), (eN[bn] = (eN[bn] ?? 0) + 1);
      }
      else {
        let be: GraphEdge | null = null, bed = Infinity;
        for (const e of g.edges) {
          const a = pos.get(e.from)!, b = pos.get(e.to)!;
          const d = segDist(p.x, p.y, a.x, a.y, b.x, b.y);
          if (d < bed) (bed = d), (be = e);
        }
        if (be && bed <= this.opts.edgeRadius) edgeCount[be.id]++;
      }
      if (dots.length < MAX_DOTS * 2) {
        // telefoanele reale: punct „mișcat” ~1 unitate, ca nimeni să nu poată fi urmărit exact
        const j = p.simulated ? 0 : 1;
        const h = hash(id + Math.floor(now / 30_000));
        dots.push(round1(p.x + (h % 200 / 100 - 1) * j), round1(p.y + ((h >>> 8) % 200 / 100 - 1) * j));
      }
    }

    const t = thresholds(g);
    const energyOf = (id: string) => (eN[id] ? Math.round(eSum[id] / eN[id]) : 0);
    const nodes = g.nodes.map((n) => ({ id: n.id, count: nodeCount[n.id], level: lvl(Math.min(200, nodeCount[n.id]), t.node), trend: 0, energy: energyOf(n.id) }));
    const edges = g.edges.map((e) => {
      const penalty = densityPenalty(edgeCount[e.id], e.meters);
      return { id: e.id, count: edgeCount[e.id], penalty, level: lvl(penalty, t.edge) };
    });

    // trend: diferența față de acum ~2 minute
    this.history.push({ at: now, nodes: nodeCount, energy: Object.fromEntries(nodes.map((n) => [n.id, n.energy])) });
    while (this.history.length && now - this.history[0].at > HISTORY_MS) this.history.shift();
    const past = this.history.find((h) => now - h.at <= TREND_MS) ?? this.history[0];
    // primele ~45 s după pornire nu avem istoric -> fără trend (altfel ar arăta valuri false)
    const enough = now - this.history[0].at >= 45_000;
    for (const n of nodes) n.trend = enough ? n.count - (past.nodes[n.id] ?? 0) : 0;

    const total = real + simulated;
    if (total > 0) {
      this.routing.setLive({
        nodes: Object.fromEntries(nodes.map((n) => [n.id, Math.min(200, n.count)])),
        edges: Object.fromEntries(edges.map((e) => [e.id, e.penalty])),
      });
    } else {
      this.routing.setLive(null); // nimeni conectat -> valorile demo din fixture
    }

    const signature = nodes.map((n) => n.level[0]).join('') + '|' + edges.map((e) => e.level[0]).join('');
    const changed = signature !== this.lastSignature;
    if (changed) {
      this.lastSignature = signature;
      this.levelsVersion++;
    }
    const labels = new Map(g.nodes.map((n) => [n.id, n]));
    const hot = nodes
      .filter((n) => labels.get(n.id)!.kind === 'location' && n.count > 0)
      .sort((a, b) => b.count - a.count)
      .slice(0, 4)
      .map((n) => ({ ...n, label: labels.get(n.id)!.label }));

    // 🔥 momente: energie mare + lume + creștere bruscă față de acum ~1 minut (ținute 90 s)
    const minuteAgo = this.history.find((h) => now - h.at <= 60_000) ?? this.history[0];
    for (const n of nodes) {
      const node = labels.get(n.id)!;
      if (node.kind !== 'location') continue;
      const rise = n.energy - (minuteAgo.energy?.[n.id] ?? n.energy);
      if (n.energy >= MOMENT.minEnergy && n.count >= MOMENT.minCount && rise >= MOMENT.minRise && !this.moments.has(n.id)) {
        this.moments.set(n.id, { id: n.id, label: node.label, energy: n.energy, count: n.count, since: new Date(now).toISOString(), until: now + MOMENT.holdMs });
      }
      const m = this.moments.get(n.id);
      if (m) {
        m.energy = n.energy;
        m.count = n.count;
        if (n.energy >= MOMENT.minEnergy) m.until = Math.max(m.until, now + 20_000); // ține cât timp e încă sus
      }
    }
    for (const [id, m] of this.moments) if (now > m.until) this.moments.delete(id);
    const withE = nodes.filter((n) => n.energy > 0 && n.count > 0);
    const vibe = withE.length ? Math.round(withE.reduce((a, n) => a + n.energy * n.count, 0) / withE.reduce((a, n) => a + n.count, 0)) : 0;
    const moments = [...this.moments.values()].sort((a, b) => b.energy - a.energy).map(({ until, ...m }) => m);

    this.last = { updatedAt: new Date(now).toISOString(), levelsVersion: this.levelsVersion, total, real, simulated, nodes, edges, dots, hot, vibe, moments };
    return { changed, aggregate: this.last };
  }

  /** Ultimul rezultat; recalculează dacă e mai vechi de maxAgeMs. */
  aggregate(now = Date.now(), maxAgeMs = 2_000) {
    if (!this.last || now - Date.parse(this.last.updatedAt) > maxAgeMs) this.tick(now);
    return this.last!;
  }

  get size() {
    return this.pings.size;
  }
}

const round1 = (v: number) => Math.round(v * 10) / 10;
function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

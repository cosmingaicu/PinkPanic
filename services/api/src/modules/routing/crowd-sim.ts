/**
 * Simulator de participanți (DEMO): la hackathon nu avem 2.000 de telefoane, așa că
 * „oameni virtuali” se plimbă pe aleile festivalului și trimit ping-uri anonime exact
 * ca un telefon real (simulated: true). Telefoanele reale se adaugă peste ei.
 *
 * Comportament: fiecare om alege o destinație (scenele trag mai mult), merge pe ruta
 * cea mai bună (Dijkstra, evită aleile închise și cele aglomerate), stă acolo puțin,
 * apoi pleacă mai departe. Un „headliner” se mută între scene la fiecare `phaseMs`,
 * așa că vezi valuri de lume trecând dintr-o zonă în alta.
 */
import type { RoutingStore } from './store';
import type { PresenceStore } from './presence';
import { buildAdjacency } from './graph';
import { dijkstraAll } from './dijkstra';
import type { EvacuationStore } from './evacuation';

export interface SimOptions {
  count?: number; // câți oameni virtuali
  speed?: number; // accelerare față de mersul real (1 = 1.3 m/s)
  phaseMs?: number; // cât ține un „headliner” pe o scenă
  seed?: number;
}

interface Agent {
  id: string;
  at: string; // nodul curent / de plecare
  path: { to: string; meters: number }[];
  leg: number; // indexul muchiei curente din path
  done: number; // metri parcurși pe muchia curentă
  stayUntil: number;
  ox: number; // decalaj față de centru (oamenii nu stau toți în același punct)
  oy: number;
  lane: number; // decalaj lateral pe alee
  evac?: string; // id-ul evacuării în care e (merge spre ieșire)
}

/** Cât de mult atrage fiecare loc (restul locațiilor = 1, intersecțiile = 0). */
const ATTRACTION: Record<string, number> = {
  'stage-main': 9, 'stage-second': 4, techno: 5, 'lake-stage': 3.5, acoustic: 2.5,
  food: 3.5, foodstreet: 3.5, bar: 3, cocktail: 2, beach: 2.5, camping: 1.5, chill: 1.5,
  ferris: 2, wc: 1.5, wc2: 1.5, water: 1.2, merch: 1.2, gate: 1.2,
};
/** la headliner vine un „drop” la fiecare 45 s, ține 15 s (energia sare) */
export const DROP_EVERY_MS = 45_000;
export const DROP_LEN_MS = 15_000;
const clamp = (v: number) => Math.max(0, Math.min(100, Math.round(v)));
function hashN(s: string, k: number) {
  let h = 2166136261 ^ k;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return ((h >>> 0) % 1000) / 1000;
}
export const HEADLINER_STAGES = ['stage-main', 'techno', 'lake-stage', 'stage-second'];

export function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class CrowdSimulator {
  running = false;
  private agents: Agent[] = [];
  private lastStep = 0;
  private rnd: () => number;
  opts: Required<SimOptions>;
  /** exercițiul de evacuare (opțional): oamenii din zonă pleacă spre ieșirea primită */
  evacuation: EvacuationStore | null = null;

  constructor(private readonly routing: RoutingStore, private readonly presence: PresenceStore, opts: SimOptions = {}) {
    const given = Object.fromEntries(Object.entries(opts).filter(([, v]) => v !== undefined)); // env lipsă -> valorile implicite
    this.opts = { count: 1600, speed: 4, phaseMs: 120_000, seed: 7, ...given };
    this.rnd = mulberry32(this.opts.seed);
  }

  /** Scena cu headliner-ul în acest moment (se rotește). */
  headliner(now = Date.now()) {
    const stages = HEADLINER_STAGES.filter((id) => this.routing.hasNode(id));
    return stages[Math.floor(now / this.opts.phaseMs) % stages.length];
  }

  start(now = Date.now(), opts: Partial<SimOptions> = {}) {
    Object.assign(this.opts, opts);
    this.running = true;
    this.spawn(now);
    this.lastStep = now;
    this.step(now); // trimite imediat primele poziții
  }

  stop() {
    this.running = false;
    this.agents = [];
    this.presence.clearSimulated();
  }

  private spawn(now: number) {
    this.presence.clearSimulated();
    const locs = this.routing.graph.nodes.filter((n) => n.kind === 'location');
    this.agents = Array.from({ length: this.opts.count }, (_, i) => {
      const at = this.pickDestination(now, locs[i % locs.length].id);
      // loc în mulțime: disc de rază ~3 în jurul centrului (mai des spre mijloc, spre scenă)
      const r = Math.sqrt(this.rnd()) * 3, ang = this.rnd() * Math.PI * 2;
      return {
        id: `sim-${String(i).padStart(5, '0')}`,
        at, path: [], leg: 0, done: 0,
        // pornire decalată: nu pleacă toți deodată
        stayUntil: now + this.rnd() * 40_000,
        ox: Math.cos(ang) * r, oy: Math.sin(ang) * r,
        lane: (this.rnd() - 0.5) * 1.6,
      };
    });
  }

  private pickDestination(now: number, exclude?: string) {
    const head = this.headliner(now);
    const ev = this.evacuation?.current;
    const exits = new Set(this.routing.graph.zones.filter((z) => z.type === 'exit').map((z) => z.nodeId));
    const nodes = this.routing.graph.nodes.filter((n) => n.kind === 'location' && n.id !== exclude && !exits.has(n.id) && !ev?.affected.includes(n.id));
    const w = nodes.map((n) => (ATTRACTION[n.id] ?? 1) * (n.id === head ? 4 : 1));
    let r = this.rnd() * w.reduce((a, b) => a + b, 0);
    for (let i = 0; i < nodes.length; i++) if ((r -= w[i]) <= 0) return nodes[i].id;
    return nodes[nodes.length - 1].id;
  }

  /** Avansează simularea și trimite ping-urile (apelat la ~1 s). */
  step(now = Date.now()) {
    if (!this.running) return;
    const dt = Math.min(5_000, Math.max(0, now - this.lastStep));
    this.lastStep = now;
    const g = this.routing.graph;
    const pos = new Map(g.nodes.map((n) => [n.id, n]));
    const metersPerMs = (1.3 * this.opts.speed) / 1000;
    let adj: ReturnType<typeof buildAdjacency> | null = null;
    const head = this.headliner(now);

    const ev = this.evacuation?.current ?? null;
    for (const a of this.agents) {
      // exercițiu de evacuare: cine e în zonă primește o ieșire (împărțită pe ieșiri) și pleacă imediat
      if (ev && a.evac !== ev.id && this.evacuation!.isAffected(a.at)) {
        const r = this.evacuation!.exitFor(a.at, true);
        if (r && r.nodes.length > 1) {
          a.path = r.nodes.slice(1).map((to, k) => ({ to, meters: g.edges.find((e) => e.id === r.edges[k])!.meters }));
          a.leg = 0;
          a.done = 0;
          a.evac = ev.id;
        }
      }
      if (!ev && a.evac) {
        a.evac = undefined;
        if (a.stayUntil === Infinity) a.stayUntil = now + this.rnd() * 30_000;
      }
      if (a.path.length === 0) {
        if (now >= a.stayUntil) {
          // pleacă spre o destinație nouă pe ruta cea mai bună acum (evită blocaje și aglomerație)
          adj ??= buildAdjacency(this.routing.routingGraph(), this.routing.closedEdges);
          const to = this.pickDestination(now, a.at);
          const { prev } = dijkstraAll(adj, a.at);
          const path: { to: string; meters: number }[] = [];
          let cur = to;
          while (cur !== a.at && prev.has(cur)) {
            const p = prev.get(cur)!;
            path.unshift({ to: cur, meters: g.edges.find((e) => e.id === p.edgeId)!.meters });
            cur = p.node;
          }
          if (cur === a.at && path.length) {
            a.path = path;
            a.leg = 0;
            a.done = 0;
          } else a.stayUntil = now + 10_000; // nu există rută; mai încearcă
        }
      } else {
        a.done += dt * metersPerMs * (a.evac ? 1.4 : 1); // la evacuare se merge mai repede
        while (a.path.length && a.done >= a.path[a.leg].meters) {
          a.done -= a.path[a.leg].meters;
          a.at = a.path[a.leg].to;
          a.leg++;
          if (a.leg >= a.path.length) {
            a.path = [];
            a.done = 0;
            // stă mai mult la headliner, mai puțin la toalete
            const base = a.at === head ? 60_000 : 25_000;
            a.stayUntil = a.evac ? Infinity : now + (base + this.rnd() * 50_000) / Math.max(1, this.opts.speed / 4);
          }
        }
      }
      const p = this.position(a, pos);
      this.presence.ping(a.id, { ...p, energy: this.energy(a, now, head) }, now, true);
    }
  }

  /** 🔊 cât de tare „dansează” un om virtual: la headliner mai tare, iar la drop explodează. */
  private stageIds: Set<string> | null = null;
  isDrop(now: number) {
    return now % DROP_EVERY_MS < DROP_LEN_MS;
  }
  private energy(a: Agent, now: number, head: string) {
    this.stageIds ??= new Set(this.routing.graph.zones.filter((z) => ['stage', 'tent'].includes(z.type)).map((z) => z.nodeId));
    const noise = (hashN(a.id, Math.floor(now / 3000)) - 0.5) * 18;
    if (a.evac) return 10;
    if (a.path.length) return clamp(18 + noise);
    if (!this.stageIds.has(a.at)) return clamp(22 + noise);
    let e = 52 + noise;
    if (a.at === head) e += 18 + (this.isDrop(now) ? 28 : 0);
    return clamp(e);
  }

  private position(a: Agent, pos: Map<string, { x: number; y: number }>) {
    const from = pos.get(a.at)!;
    if (a.path.length === 0) return { x: from.x + a.ox, y: from.y + a.oy };
    const to = pos.get(a.path[a.leg].to)!;
    const t = Math.min(1, a.done / a.path[a.leg].meters);
    const dx = to.x - from.x, dy = to.y - from.y;
    const len = Math.hypot(dx, dy) || 1;
    // pe alee, ușor decalat lateral (două sensuri de mers)
    return { x: from.x + dx * t - (dy / len) * a.lane, y: from.y + dy * t + (dx / len) * a.lane };
  }

  get count() {
    return this.agents.length;
  }
}

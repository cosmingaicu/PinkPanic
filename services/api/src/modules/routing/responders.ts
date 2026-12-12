import { randomUUID } from 'node:crypto';
import type { EventEnvelope } from '../../../../../packages/contracts/src/events';
import type {
  MissionView, MissionWaypoint, ResponderKind, ResponderTeam, RespondersSnapshot,
} from '../../../../../packages/contracts/src/responders';
import type { RoutingStore } from './store';
import type { FestivalGraph } from '../../../../../packages/contracts/src/graph';
import { buildAdjacency } from './graph';
import { dijkstraAll, shortestPath } from './dijkstra';

/**
 * Echipaje SOS simulate care se deplasează pe graf (Dijkstra, alei închise excluse).
 * Poziția nu e „tick”-uită: se calculează din timp (acum - legStartedAt) × speed,
 * deci serverul și telefoanele văd aceeași poziție. Reroute când:
 *  - pacientul se mută (retarget), sau
 *  - operatorul închide o alee aflată pe traseul rămas.
 */
export const DEFAULT_TEAMS: ResponderTeam[] = [
  { id: 'med-1', label: 'Echipa medicală 1', kind: 'medical', baseNodeId: 'medical' },
  { id: 'med-2', label: 'Echipa medicală 2', kind: 'medical', baseNodeId: 'chill' },
  { id: 'sec-1', label: 'Securitate 1', kind: 'security', baseNodeId: 'gate' },
  { id: 'sec-2', label: 'Securitate 2', kind: 'security', baseNodeId: 'food' },
  { id: 'stw-1', label: 'Steward Info', kind: 'steward', baseNodeId: 'info' },
];

/** Zonele preferate ca bază, dacă nodul implicit nu există în graf (graful poate crește/schimba id-uri). */
const BASE_ZONE: Record<ResponderKind, string[]> = {
  medical: ['medical', 'chill', 'info'],
  security: ['entrance', 'food', 'stage'],
  steward: ['info', 'entrance'],
};

/** Leagă echipajele de noduri care chiar există în graful curent. */
export function resolveTeams(graph: FestivalGraph, teams: ResponderTeam[]): ResponderTeam[] {
  const ids = new Set(graph.nodes.map((n) => n.id));
  const used = new Set<string>();
  const locations = graph.nodes.filter((n) => n.kind === 'location').map((n) => n.id);
  return teams.map((t) => {
    let base = ids.has(t.baseNodeId) && !used.has(t.baseNodeId) ? t.baseNodeId : undefined;
    for (const type of BASE_ZONE[t.kind]) {
      if (base) break;
      base = graph.zones.find((z) => z.type === type && !used.has(z.nodeId) && ids.has(z.nodeId))?.nodeId;
    }
    base ??= locations.find((id) => !used.has(id)) ?? locations[0] ?? graph.nodes[0].id;
    used.add(base);
    return { ...t, baseNodeId: base };
  });
}

const KIND_FOR: Record<string, ResponderKind> = { medical: 'medical', security: 'security', lost: 'steward', other: 'steward' };

interface Mission {
  sosId: string;
  teamId: string;
  targetNodeId: string;
  legStartMs: number;
  speed: number;
  waypoints: MissionWaypoint[];
  reroutes: number;
  note?: string;
}

export class ResponderError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

export function positionAt(wps: MissionWaypoint[], d: number) {
  if (d <= 0 || wps.length === 1) return { x: wps[0].x, y: wps[0].y, seg: 0, arrived: wps.length === 1 };
  const last = wps[wps.length - 1];
  if (d >= last.at) return { x: last.x, y: last.y, seg: wps.length - 1, arrived: true };
  let i = 0;
  while (wps[i + 1].at <= d) i++;
  const a = wps[i];
  const b = wps[i + 1];
  const t = (d - a.at) / (b.at - a.at);
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, seg: i, arrived: false };
}

export class ResponderStore {
  readonly teams: ResponderTeam[];
  private missions = new Map<string, Mission>();
  private readonly now: () => number;
  readonly speed: number;

  constructor(private routing: RoutingStore, opts: { now?: () => number; speed?: number; teams?: ResponderTeam[] } = {}) {
    this.now = opts.now ?? Date.now;
    this.speed = opts.speed ?? 5;
    this.teams = resolveTeams(routing.graph, opts.teams ?? DEFAULT_TEAMS);
  }

  private node(id: string) {
    return this.routing.graph.nodes.find((n) => n.id === id)!;
  }
  private adj() {
    return buildAdjacency(this.routing.routingGraph(), this.routing.closedEdges);
  }

  /** Waypoints pentru un drum pe graf, pornind de la `startAt` metri. */
  private pathWaypoints(nodes: string[], edges: string[], startAt: number): MissionWaypoint[] {
    const out: MissionWaypoint[] = [];
    let at = startAt;
    nodes.forEach((id, i) => {
      if (i > 0) at += this.routing.graph.edges.find((e) => e.id === edges[i - 1])!.meters;
      const n = this.node(id);
      out.push({ x: n.x, y: n.y, at, nodeId: id, ...(i > 0 ? { edgeId: edges[i - 1] } : {}) });
    });
    return out;
  }

  dispatch(input: { sosId: string; category?: string; nodeId: string; teamId?: string; speed?: number }) {
    const existing = this.missions.get(input.sosId);
    if (existing) return { created: false, mission: this.view(existing) };
    if (!this.routing.hasNode(input.nodeId)) throw new ResponderError('nod necunoscut', 404);
    const busy = new Set([...this.missions.values()].map((m) => m.teamId));
    let candidates = this.teams.filter((t) => !busy.has(t.id));
    if (input.teamId) {
      candidates = candidates.filter((t) => t.id === input.teamId);
      if (!candidates.length) throw new ResponderError('echipaj inexistent sau ocupat', 409);
    } else {
      const kind = KIND_FOR[input.category ?? 'other'] ?? 'steward';
      const sameKind = candidates.filter((t) => t.kind === kind);
      if (sameKind.length) candidates = sameKind;
    }
    if (!candidates.length) throw new ResponderError('niciun echipaj liber', 409);
    // cel mai apropiat echipaj (cost Dijkstra de la țintă, graful e neorientat)
    const { dist } = dijkstraAll(this.adj(), input.nodeId);
    const best = candidates
      .map((t) => ({ t, d: dist.get(t.baseNodeId) ?? Infinity }))
      .sort((a, b) => a.d - b.d)[0];
    if (!Number.isFinite(best.d)) throw new ResponderError('niciun echipaj nu poate ajunge (alei închise)', 409);
    const path = shortestPath(this.adj(), best.t.baseNodeId, input.nodeId);
    const m: Mission = {
      sosId: input.sosId,
      teamId: best.t.id,
      targetNodeId: input.nodeId,
      legStartMs: this.now(),
      speed: input.speed && input.speed > 0 ? input.speed : this.speed,
      waypoints: this.pathWaypoints(path.nodes, path.edges, 0),
      reroutes: 0,
    };
    this.missions.set(m.sosId, m);
    return { created: true, mission: this.view(m) };
  }

  /** Recalculează traseul din poziția curentă spre (noua) țintă. */
  private reroute(m: Mission, targetNodeId: string, note: string) {
    const t = this.now();
    const d = ((t - m.legStartMs) / 1000) * m.speed;
    const pos = positionAt(m.waypoints, d);
    const adj = this.adj();
    let wps: MissionWaypoint[];
    if (pos.arrived || m.waypoints[pos.seg].at === d) {
      const from = pos.arrived ? m.waypoints[m.waypoints.length - 1].nodeId! : m.waypoints[pos.seg].nodeId!;
      const p = shortestPath(adj, from, targetNodeId);
      if (!p.found) throw new ResponderError('echipajul nu are traseu disponibil', 409);
      wps = this.pathWaypoints(p.nodes, p.edges, 0);
    } else {
      // e la mijlocul unei alei: poate continua înainte sau se poate întoarce
      const back = m.waypoints[pos.seg];
      const ahead = m.waypoints[pos.seg + 1];
      const segEdge = ahead.edgeId;
      const opts = [
        { via: ahead, off: ahead.at - d },
        { via: back, off: d - back.at },
      ]
        .filter((o) => o.via.nodeId)
        .map((o) => ({ ...o, p: shortestPath(adj, o.via.nodeId!, targetNodeId) }))
        .filter((o) => o.p.found)
        // pe o alee tocmai închisă, echipajul o poate totuși părăsi (cel mai scurt capăt)
        .sort((a, b) => a.off + a.p.meters - (b.off + b.p.meters));
      if (!opts.length) throw new ResponderError('echipajul nu are traseu disponibil', 409);
      const o = opts[0];
      const here: MissionWaypoint = { x: pos.x, y: pos.y, at: 0 };
      // primul punct = capătul aleii curente (aceeași muchie, în oricare sens)
      wps = [here, ...this.pathWaypoints(o.p.nodes, o.p.edges, o.off).map((w, i) => (i === 0 && segEdge ? { ...w, edgeId: segEdge } : w))];
    }
    m.waypoints = wps;
    m.legStartMs = t;
    m.targetNodeId = targetNodeId;
    m.reroutes += 1;
    m.note = note;
  }

  retarget(sosId: string, nodeId: string) {
    const m = this.missions.get(sosId);
    if (!m) throw new ResponderError('misiune inexistentă', 404);
    if (!this.routing.hasNode(nodeId)) throw new ResponderError('nod necunoscut', 404);
    if (nodeId === m.targetNodeId) return this.view(m);
    this.reroute(m, nodeId, `Persoana s-a mutat la ${this.node(nodeId).label}`);
    return this.view(m);
  }

  /** Dacă o alee de pe traseul rămas a fost închisă, ocolim. Întoarce misiunile rerutate. */
  checkClosures(): MissionView[] {
    const closed = new Set(this.routing.closedEdges);
    const changed: MissionView[] = [];
    for (const m of this.missions.values()) {
      const d = ((this.now() - m.legStartMs) / 1000) * m.speed;
      const pos = positionAt(m.waypoints, d);
      if (pos.arrived) continue;
      const remaining = m.waypoints.slice(pos.seg + 2).map((w) => w.edgeId).filter(Boolean) as string[];
      if (remaining.some((e) => closed.has(e))) {
        try {
          this.reroute(m, m.targetNodeId, 'Ocolește aleea închisă de operator');
          changed.push(this.view(m));
        } catch {
          m.note = 'Atenție: nu există traseu, echipajul așteaptă';
        }
      }
    }
    return changed;
  }

  finish(sosId: string) {
    if (!this.missions.delete(sosId)) throw new ResponderError('misiune inexistentă', 404);
  }

  view(m: Mission): MissionView {
    const d = ((this.now() - m.legStartMs) / 1000) * m.speed;
    const pos = positionAt(m.waypoints, d);
    const total = m.waypoints[m.waypoints.length - 1].at;
    const remaining = Math.max(0, total - Math.max(0, d));
    const team = this.teams.find((t) => t.id === m.teamId)!;
    return {
      sosId: m.sosId,
      teamId: m.teamId,
      team,
      status: pos.arrived ? 'on_scene' : 'en_route',
      targetNodeId: m.targetNodeId,
      legStartedAt: new Date(m.legStartMs).toISOString(),
      speed: m.speed,
      waypoints: m.waypoints,
      totalMeters: total,
      position: { x: pos.x, y: pos.y },
      remainingMeters: Math.round(remaining),
      etaSeconds: Math.ceil(remaining / m.speed),
      reroutes: m.reroutes,
      ...(m.note ? { note: m.note } : {}),
    };
  }

  get(sosId: string) {
    const m = this.missions.get(sosId);
    return m ? this.view(m) : undefined;
  }

  snapshot(): RespondersSnapshot {
    const missions = [...this.missions.values()].map((m) => this.view(m));
    return {
      serverTime: new Date(this.now()).toISOString(),
      teams: this.teams.map((t) => {
        const mv = missions.find((x) => x.teamId === t.id);
        const base = this.node(t.baseNodeId);
        return { ...t, status: mv ? mv.status : 'available', position: mv ? mv.position : { x: base.x, y: base.y } };
      }),
      missions,
    };
  }

  reset() {
    this.missions.clear();
  }

  event<T extends string>(type: T, payload: MissionView): EventEnvelope<T, MissionView> {
    return {
      eventId: `evt-resp-${randomUUID()}`,
      type,
      occurredAt: new Date(this.now()).toISOString(),
      festivalId: this.routing.graph.festivalId,
      schemaVersion: 1,
      simulated: true,
      payload,
    };
  }
}

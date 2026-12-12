import type { CrowdLevel, FestivalGraph, SharingStatus } from '../../../../../packages/contracts/src/graph';
import { buildAdjacency, nearestNode } from '../routing/graph';
import { dijkstraAll, shortestPath, type PathResult } from '../routing/dijkstra';
import { nodeCrowdLevel } from '../routing/crowd';

export interface CrewMember {
  id: string;
  name?: string;
  status: SharingStatus;
  nodeId?: string; // fie nodul direct...
  x?: number; // ...fie poziția pe hartă (se ia nodul cel mai apropiat)
  y?: number;
}

export interface MeetOption {
  nodeId: string;
  label: string;
  score: number; // suma costurilor + aglomerația locului
  totalMeters: number; // cât merg toți împreună (schematic)
  crowdLevel: CrowdLevel;
}

export interface MeetpointResult {
  status: 'ok' | 'no_route' | 'not_enough_members';
  message?: string;
  meetingPoint: MeetOption | null;
  /** Cele mai bune variante (max 3), sortate după scor; prima = recomandarea. */
  options: MeetOption[];
  routes: Array<{ memberId: string } & PathResult>;
  /** Membrii care NU apar pe hartă (sharing_off / stale / offline) — fără coordonate. */
  hidden: Array<{ memberId: string; status: SharingStatus }>;
}

export const NO_ROUTE_MESSAGE = 'Nu există rută disponibilă';
export const MAX_OPTIONS = 3;

/**
 * Crew Sync (cap. 11): pentru fiecare candidat permis calculăm distanța pe graf de la
 * fiecare membru; alegem suma minimă (+ penalizarea de aglomerație a locului).
 * NU folosim centrul geometric. Doar membrii cu sharing_on participă.
 * `meetAt` = punctul ales manual de utilizator dintre variante.
 */
export function computeMeetpoint(
  graph: FestivalGraph,
  members: CrewMember[],
  closedEdges: Iterable<string> = [],
  opts: { meetAt?: string } = {},
): MeetpointResult {
  const active = members.filter((m) => m.status === 'sharing_on');
  const hidden = members
    .filter((m) => m.status !== 'sharing_on')
    .map((m) => ({ memberId: m.id, status: m.status }));
  const empty = { meetingPoint: null, options: [], routes: [], hidden };

  if (active.length < 2) {
    return { status: 'not_enough_members', message: 'Sunt necesari cel puțin 2 membri cu locația partajată', ...empty };
  }

  const adj = buildAdjacency(graph, closedEdges);
  const startNodes = active.map((m) => resolveNode(graph, m));
  const runs = startNodes.map((n) => dijkstraAll(adj, n));

  const options: MeetOption[] = [];
  for (const cand of graph.nodes.filter((n) => n.meetable)) {
    const costs = runs.map((r) => r.dist.get(cand.id) ?? Infinity);
    if (!costs.every(Number.isFinite)) continue; // cineva nu poate ajunge acolo
    options.push({
      nodeId: cand.id,
      label: cand.label,
      score: costs.reduce((a, b) => a + b, 0) + (cand.crowd ?? 0),
      totalMeters: runs.reduce((a, r) => a + (r.meters.get(cand.id) ?? 0), 0),
      crowdLevel: nodeCrowdLevel(graph, cand),
    });
  }
  options.sort((a, b) => a.score - b.score);

  if (!options.length) return { status: 'no_route', message: NO_ROUTE_MESSAGE, ...empty };

  let chosen = options[0];
  if (opts.meetAt) {
    const picked = options.find((o) => o.nodeId === opts.meetAt);
    if (!picked) return { status: 'no_route', message: NO_ROUTE_MESSAGE, ...empty }; // ales, dar inaccesibil
    chosen = picked;
  }

  const top = options.slice(0, MAX_OPTIONS);
  if (!top.includes(chosen)) top.push(chosen);
  const routes = active.map((m, i) => ({ memberId: m.id, ...shortestPath(adj, startNodes[i], chosen.nodeId) }));
  return { status: 'ok', meetingPoint: chosen, options: top, routes, hidden };
}

export function resolveNode(graph: FestivalGraph, m: CrewMember): string {
  if (m.nodeId) return m.nodeId;
  if (typeof m.x === 'number' && typeof m.y === 'number') return nearestNode(graph, m.x, m.y).id;
  throw new Error(`membrul ${m.id} nu are nodeId sau x/y`);
}

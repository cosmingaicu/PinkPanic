import type { CrowdLevel, CrowdThresholds, FestivalGraph, GraphEdge, GraphNode } from '../../../../../packages/contracts/src/graph';

export const DEFAULT_THRESHOLDS: CrowdThresholds = {
  edge: { medium: 1.2, high: 1.6 },
  node: { medium: 40, high: 90 },
};

const level = (v: number, t: { medium: number; high: number }): CrowdLevel =>
  v >= t.high ? 'high' : v >= t.medium ? 'medium' : 'low';

export function thresholds(graph: FestivalGraph): CrowdThresholds {
  return graph.crowdLevels ?? DEFAULT_THRESHOLDS;
}
export function edgeCrowdLevel(graph: FestivalGraph, e: GraphEdge): CrowdLevel {
  return level(e.crowdPenalty, thresholds(graph).edge);
}
export function nodeCrowdLevel(graph: FestivalGraph, n: GraphNode): CrowdLevel {
  return level(n.crowd ?? 0, thresholds(graph).node);
}

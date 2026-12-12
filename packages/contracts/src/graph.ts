// Modelul grafului festivalului (EVE-02). Coordonate schematice 0-100.
export interface GraphNode {
  id: string;
  label: string;
  x: number;
  y: number;
  kind: 'location' | 'junction';
  meetable?: boolean; // poate fi punct de întâlnire Crew Sync
  crowd?: number; // penalizare (metri echivalenți) pentru aglomerație la punctul de întâlnire
}

export interface GraphEdge {
  id: string;
  from: string;
  to: string;
  meters: number;
  oneWay?: boolean; // true = doar from -> to
  closed: boolean;
  crowdPenalty: number; // cost = meters * crowdPenalty
}

export interface GraphZone {
  id: string;
  type: string;
  label: string;
  nodeId: string;
}

export interface FestivalGraph {
  festivalId: string;
  graphVersion: number;
  units?: string;
  nodes: GraphNode[];
  edges: GraphEdge[];
  zones: GraphZone[];
  crowdLevels?: CrowdThresholds & { note?: string };
  /** Suprafețe decorative (ex. lacul), doar pentru desen; nu intră în rutare. */
  areas?: Array<{ id: string; type: string; label: string; cx: number; cy: number; rx: number; ry: number }>;
}

// Stările Crew Radar (cap. 12)
export type SharingStatus = 'sharing_on' | 'sharing_off' | 'stale' | 'offline';

// Niveluri de aglomerație (date sintetice, orientative — nu pentru evacuare).
export type CrowdLevel = 'low' | 'medium' | 'high';
export interface CrowdThresholds {
  edge: { medium: number; high: number }; // pe crowdPenalty
  node: { medium: number; high: number }; // pe crowd (metri echivalenți)
}

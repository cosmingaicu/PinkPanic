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
}

// Stările Crew Radar (cap. 12)
export type SharingStatus = 'sharing_on' | 'sharing_off' | 'stale' | 'offline';

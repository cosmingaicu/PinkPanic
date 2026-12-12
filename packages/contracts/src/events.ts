// Plicul standard de eveniment (manual, cap. 08). Comun pentru toată echipa.
export interface EventEnvelope<TType extends string = string, TPayload = unknown> {
  eventId: string;
  type: TType;
  occurredAt: string; // ISO UTC
  festivalId: string;
  schemaVersion: 1;
  simulated: boolean;
  payload: TPayload;
}

// --- route.published (owner: Eve) ---
export interface RoutePublishedPayload {
  routeVersion: number;
  closedEdges: string[];
  reason?: string;
  affectedZones?: string[];
}
export type RoutePublishedEvent = EventEnvelope<'route.published', RoutePublishedPayload>;

export const ROUTE_PUBLISHED = 'route.published' as const;

// --- crowd.updated (owner: Eve) ---
// Aglomerația live calculată din locațiile anonime ale telefoanelor s-a schimbat
// (o zonă și-a schimbat culoarea). Fără id-uri de persoane, doar numere agregate.
export interface CrowdUpdatedPayload {
  levelsVersion: number;
  total: number; // participanți activi (reali + simulați)
  hot: { nodeId: string; count: number; level: 'low' | 'medium' | 'high' }[];
}
export type CrowdUpdatedEvent = EventEnvelope<'crowd.updated', CrowdUpdatedPayload>;

export const CROWD_UPDATED = 'crowd.updated' as const;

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

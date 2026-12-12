// Echipaje SOS pe hartă (owner: Eve — rutare/hartă). Date SIMULATE pentru demo.
// Punct de integrare cu Cosmin: când inbox-ul lui marchează un SOS ca `assigned`,
// backendul lui (sau clientul) cheamă POST /api/responders/dispatch { sosId, category, nodeId }.
// Când va exista GPS real al echipajelor, sursa poziției se schimbă, contractul rămâne.
import type { EventEnvelope } from './events';

export type ResponderKind = 'medical' | 'security' | 'steward';
export type MissionStatus = 'en_route' | 'on_scene';

export interface ResponderTeam {
  id: string;
  label: string;
  kind: ResponderKind;
  baseNodeId: string;
}

/** Un punct al traseului; `at` = metri cumulați de la începutul etapei curente. */
export interface MissionWaypoint {
  x: number;
  y: number;
  at: number;
  nodeId?: string;
  edgeId?: string; // muchia pe care se ajunge în acest punct
}

export interface MissionView {
  sosId: string;
  teamId: string;
  team: ResponderTeam;
  status: MissionStatus;
  targetNodeId: string;
  legStartedAt: string; // UTC; poziția = f(acum - legStartedAt, speed, waypoints)
  speed: number; // metri/secundă (accelerat pentru demo)
  waypoints: MissionWaypoint[];
  totalMeters: number;
  position: { x: number; y: number };
  remainingMeters: number;
  etaSeconds: number;
  reroutes: number;
  note?: string; // ex. „ocolește aleea închisă”, „pacientul s-a mutat”
}

export interface RespondersSnapshot {
  serverTime: string;
  teams: (ResponderTeam & { status: 'available' | MissionStatus; position: { x: number; y: number } })[];
  missions: MissionView[];
}

export type ResponderDispatchedEvent = EventEnvelope<'responder.dispatched', MissionView>;
export type ResponderReroutedEvent = EventEnvelope<'responder.rerouted', MissionView>;

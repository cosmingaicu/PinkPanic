import { SosConfig } from "./config";
import { FetchFn, LatLng, WalkRoute, distanceMeters, walkRoute } from "./geo";
import { SmsStatus, buildSmsText, sendSms } from "./sms";

export interface Position extends LatLng {
  accuracy?: number;
}
type TimedPosition = Position & { at: number };
type TimedRoute = WalkRoute & { from: LatLng; to: LatLng; at: number };

export interface AlertInfo {
  id: string;
  category: string;
  placeLabel?: string;
}

const SMS_LIMIT = 5;
const SMS_WINDOW_MS = 10 * 60_000;
const TEAM_FRESH_MS = 10 * 60_000;
const REROUTE_MOVE_M = 15;
const REROUTE_MIN_MS = 4_000;
const STRAIGHT_RETRY_MS = 15_000;

/**
 * GPS real, ruta pe străzi și SMS-ul către echipaj.
 * Pozițiile stau doar în memorie: sunt date reale, deci nu ajung în SQLite
 * sau pe /ws și dispar când SOS-ul se închide.
 */
export class SosLive {
  private readonly victims = new Map<string, TimedPosition>();
  private readonly teams = new Map<string, TimedPosition>();
  private readonly routes = new Map<string, TimedRoute>();
  private readonly routing = new Set<string>();
  private smsTimes: number[] = [];

  constructor(
    private readonly config: SosConfig,
    private readonly fetchFn: FetchFn = fetch,
    private readonly gpsWaitMs = 8_000
  ) {}

  moveVictim(sosId: string, position: Position) {
    this.victims.set(sosId, { ...position, at: Date.now() });
  }

  moveTeam(teamId: string, position: Position) {
    this.teams.set(teamId, { ...position, at: Date.now() });
  }

  /** Pozițiile și ruta dintre echipaj și persoană; ruta se recalculează în fundal. */
  view(sosId: string, teamId?: string) {
    if (teamId) void this.refreshRoute(sosId, teamId);
    const pos = (p?: TimedPosition) =>
      p
        ? {
            lat: p.lat,
            lng: p.lng,
            accuracy: p.accuracy,
            ageSec: Math.round((Date.now() - p.at) / 1000),
          }
        : null;
    const route = teamId ? this.routes.get(`${sosId}:${teamId}`) : undefined;
    return {
      victim: pos(this.victims.get(sosId)),
      responder: teamId ? pos(this.teams.get(teamId)) : null,
      route: route
        ? {
            coordinates: route.coordinates,
            meters: route.meters,
            seconds: route.seconds,
            kind: route.kind,
          }
        : null,
    };
  }

  /** Așteaptă puțin GPS-ul persoanei, apoi trimite SMS-ul. */
  async alert(sos: AlertInfo, stillOpen: () => boolean): Promise<SmsStatus | "skipped"> {
    const deadline = Date.now() + this.gpsWaitMs;
    while (!this.victims.has(sos.id) && Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, Math.min(250, this.gpsWaitMs)));
    }
    if (!stillOpen()) return "skipped";

    const position = this.victims.get(sos.id) ?? null;
    const nearest = position && this.nearestTeam(position);
    if (nearest) await this.refreshRoute(sos.id, nearest);

    const now = Date.now();
    this.smsTimes = this.smsTimes.filter((t) => now - t < SMS_WINDOW_MS);
    if (this.smsTimes.length >= SMS_LIMIT) {
      console.warn("[SOS] SMS netrimis: limită de 5 la 10 minute");
      return "limited";
    }
    this.smsTimes.push(now);
    const { publicUrl } = this.config;
    return sendSms(
      buildSmsText({
        category: sos.category,
        meters: nearest
          ? this.routes.get(`${sos.id}:${nearest}`)?.meters ?? null
          : null,
        position,
        placeLabel: sos.placeLabel,
        liveUrl: publicUrl ? `${publicUrl}/echipaj.html#sos=${sos.id}` : null,
      }),
      this.config,
      this.fetchFn
    );
  }

  close(sosId: string) {
    this.victims.delete(sosId);
    for (const key of this.routes.keys()) {
      if (key.startsWith(`${sosId}:`)) this.routes.delete(key);
    }
  }

  clear() {
    this.victims.clear();
    this.teams.clear();
    this.routes.clear();
  }

  private nearestTeam(to: LatLng): string | null {
    const fresh = [...this.teams].filter(
      ([, p]) => Date.now() - p.at < TEAM_FRESH_MS
    );
    fresh.sort(([, a], [, b]) => distanceMeters(a, to) - distanceMeters(b, to));
    return fresh[0]?.[0] ?? null;
  }

  private async refreshRoute(sosId: string, teamId: string) {
    const key = `${sosId}:${teamId}`;
    const from = this.teams.get(teamId);
    const to = this.victims.get(sosId);
    if (!from || !to || this.routing.has(key)) return;
    const last = this.routes.get(key);
    if (last) {
      const age = Date.now() - last.at;
      const moved =
        distanceMeters(from, last.from) > REROUTE_MOVE_M ||
        distanceMeters(to, last.to) > REROUTE_MOVE_M;
      const retry = last.kind === "straight" && age > STRAIGHT_RETRY_MS;
      if (age < REROUTE_MIN_MS || !(moved || retry)) return;
    }
    this.routing.add(key);
    try {
      const route = await walkRoute(from, to, this.config.routingUrl, this.fetchFn);
      // SOS-ul s-a putut închide cât am așteptat ruta
      if (this.victims.has(sosId)) {
        this.routes.set(key, { ...route, from, to, at: Date.now() });
      }
    } finally {
      this.routing.delete(key);
    }
  }
}

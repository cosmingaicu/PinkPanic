import { randomBytes, timingSafeEqual } from "node:crypto";
import { SosAlertConfig } from "./config";
import { FetchFn, LatLng, WalkRoute, distanceMeters, walkRoute } from "./geo";
import { SmsStatus, buildSmsText, sendSms } from "./sms";

export type AlertStatus =
  | "sent"
  | "accepted"
  | "arrived"
  | "resolved"
  | "cancelled";
export type AlertRole = "victim" | "responder";

export interface Position extends LatLng {
  accuracy?: number;
}
type TimedPosition = Position & { at: number };

export interface NewAlert {
  clientRequestId: string;
  category: string;
  message?: string;
  placeLabel?: string;
  position?: Position;
}

interface Alert extends NewAlert {
  id: string;
  keys: Record<AlertRole, string>;
  status: AlertStatus;
  createdAt: number;
  sms: SmsStatus;
  positions: Partial<Record<AlertRole, TimedPosition>>;
  route: (WalkRoute & { from: LatLng; to: LatLng; at: number }) | null;
  routing: boolean;
}

const SMS_LIMIT = 5;
const SMS_WINDOW_MS = 10 * 60_000;
const STANDBY_FRESH_MS = 10 * 60_000;
const KEEP_MS = 2 * 60 * 60_000;
const REROUTE_MOVE_M = 15;
const REROUTE_MIN_MS = 4_000;
const STRAIGHT_RETRY_MS = 15_000;

export const isClosed = (status: AlertStatus) =>
  status === "resolved" || status === "cancelled";

const sameSecret = (a: string, b: string) => {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

/**
 * Alertele trăiesc doar în memorie: conțin poziții GPS reale, deci nu ajung
 * în baza de date și dispar la restart sau după 2 ore.
 */
export class SosAlertService {
  private readonly alerts = new Map<string, Alert>();
  private standby: TimedPosition | null = null;
  private smsTimes: number[] = [];

  constructor(
    private readonly config: SosAlertConfig,
    private readonly fetchFn: FetchFn = fetch
  ) {}

  create(input: NewAlert): Alert {
    this.prune();
    for (const alert of this.alerts.values()) {
      if (alert.clientRequestId === input.clientRequestId) return alert;
    }
    const secret = () => randomBytes(9).toString("base64url");
    const alert: Alert = {
      ...input,
      id: randomBytes(4).toString("hex"),
      keys: { victim: secret(), responder: secret() },
      status: "sent",
      createdAt: Date.now(),
      sms: "pending",
      positions: {},
      route: null,
      routing: false,
    };
    if (input.position) {
      alert.positions.victim = { ...input.position, at: Date.now() };
    }
    if (this.standby && Date.now() - this.standby.at < STANDBY_FRESH_MS) {
      alert.positions.responder = this.standby;
    }
    this.alerts.set(alert.id, alert);
    // Fără await: telefonul primește confirmarea imediat și vede apoi starea SMS-ului.
    void this.notify(alert);
    return alert;
  }

  /** Alerta și rolul dat de cheie; null dacă id-ul sau cheia sunt greșite. */
  find(id: string, key: string): { alert: Alert; role: AlertRole } | null {
    const alert = this.alerts.get(id);
    if (!alert) return null;
    if (sameSecret(key, alert.keys.victim)) return { alert, role: "victim" };
    if (sameSecret(key, alert.keys.responder))
      return { alert, role: "responder" };
    return null;
  }

  isResponderCode(code: string) {
    return sameSecret(code, this.config.responderCode);
  }

  /** Salvatorul e disponibil: îi reținem poziția și îi dăm cea mai nouă alertă deschisă. */
  standbyPing(position?: Position) {
    if (position) this.standby = { ...position, at: Date.now() };
    const open = [...this.alerts.values()]
      .filter((a) => a.status === "sent")
      .pop();
    return open ? { id: open.id, key: open.keys.responder } : null;
  }

  move(alert: Alert, role: AlertRole, position: Position) {
    if (isClosed(alert.status)) return;
    alert.positions[role] = { ...position, at: Date.now() };
    void this.refreshRoute(alert);
  }

  view(alert: Alert, role: AlertRole) {
    void this.refreshRoute(alert);
    const closed = isClosed(alert.status);
    // Persoana care cere ajutor vede salvatorul doar după ce el pornește.
    const showResponder =
      !closed && (role === "responder" || alert.status !== "sent");
    const pos = (p?: TimedPosition) =>
      p
        ? {
            lat: p.lat,
            lng: p.lng,
            accuracy: p.accuracy,
            ageSec: Math.round((Date.now() - p.at) / 1000),
          }
        : null;
    return {
      id: alert.id,
      role,
      status: alert.status,
      category: alert.category,
      message: alert.message,
      placeLabel: alert.placeLabel,
      sms: alert.sms,
      victim: closed ? null : pos(alert.positions.victim),
      responder: showResponder ? pos(alert.positions.responder) : null,
      route:
        showResponder && alert.route
          ? {
              coordinates: alert.route.coordinates,
              meters: alert.route.meters,
              seconds: alert.route.seconds,
              kind: alert.route.kind,
            }
          : null,
    };
  }

  clear() {
    this.alerts.clear();
    this.standby = null;
  }

  private async notify(alert: Alert) {
    await this.refreshRoute(alert);
    const now = Date.now();
    this.smsTimes = this.smsTimes.filter((t) => now - t < SMS_WINDOW_MS);
    if (this.smsTimes.length >= SMS_LIMIT) {
      alert.sms = "limited";
      return;
    }
    this.smsTimes.push(now);
    const { publicUrl } = this.config;
    alert.sms = await sendSms(
      buildSmsText({
        category: alert.category,
        meters: alert.route?.meters ?? null,
        position: alert.positions.victim ?? null,
        placeLabel: alert.placeLabel,
        // După "#", deci cheia nu ajunge în logurile serverului.
        liveUrl: publicUrl
          ? `${publicUrl}/salvator.html#id=${alert.id}&k=${alert.keys.responder}`
          : null,
      }),
      this.config,
      this.fetchFn
    );
  }

  private async refreshRoute(alert: Alert) {
    const { victim: to, responder: from } = alert.positions;
    if (!from || !to || alert.routing || isClosed(alert.status)) return;
    const last = alert.route;
    if (last) {
      const age = Date.now() - last.at;
      const moved =
        distanceMeters(from, last.from) > REROUTE_MOVE_M ||
        distanceMeters(to, last.to) > REROUTE_MOVE_M;
      const retry = last.kind === "straight" && age > STRAIGHT_RETRY_MS;
      if (age < REROUTE_MIN_MS || !(moved || retry)) return;
    }
    alert.routing = true;
    try {
      const route = await walkRoute(
        from,
        to,
        this.config.routingUrl,
        this.fetchFn
      );
      alert.route = { ...route, from, to, at: Date.now() };
    } finally {
      alert.routing = false;
    }
  }

  private prune() {
    for (const [id, alert] of this.alerts) {
      if (Date.now() - alert.createdAt > KEEP_MS) this.alerts.delete(id);
    }
  }
}

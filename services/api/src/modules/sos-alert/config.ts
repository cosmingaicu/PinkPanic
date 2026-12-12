import { randomBytes } from "node:crypto";

export interface SosAlertConfig {
  /** Numărul salvatorului, format internațional. null = SMS-ul apare doar în consolă. */
  phone: string | null;
  gateway: { url: string; user: string; password: string } | null;
  /** Adresa https publică (tunel), fără "/" la final. */
  publicUrl: string | null;
  responderCode: string;
  routingUrl: string | null;
}

export function loadSosAlertConfig(env: NodeJS.ProcessEnv): SosAlertConfig {
  const read = (name: string) => env[name]?.trim() || null;

  const phone = read("SOS_ALERT_PHONE")?.replace(/[\s.-]/g, "") ?? null;
  // Cere prefixul de țară, deci un număr scurt ca 112 nu poate fi folosit.
  if (phone && !/^\+[1-9]\d{7,14}$/.test(phone)) {
    throw new Error(
      "SOS_ALERT_PHONE trebuie scris cu prefix de țară, ex: +40712345678"
    );
  }

  const url = read("SMS_GATEWAY_URL");
  const user = read("SMS_GATEWAY_USER");
  const password = read("SMS_GATEWAY_PASSWORD");
  if (url && (!user || !password)) {
    throw new Error(
      "SMS_GATEWAY_URL cere și SMS_GATEWAY_USER și SMS_GATEWAY_PASSWORD"
    );
  }

  const routing = read("WALK_ROUTING_URL");
  return {
    phone,
    gateway: url && user && password ? { url, user, password } : null,
    publicUrl: read("PUBLIC_URL")?.replace(/\/+$/, "") ?? null,
    responderCode: read("RESPONDER_CODE") ?? randomBytes(4).toString("hex"),
    routingUrl:
      routing === "off"
        ? null
        : routing ?? "https://routing.openstreetmap.de/routed-foot",
  };
}

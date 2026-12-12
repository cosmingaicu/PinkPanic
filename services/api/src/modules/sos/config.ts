export interface SosConfig {
  /** Numărul salvatorului, format internațional. null = SMS-ul apare doar în consolă. */
  phone: string | null;
  gateway: { url: string; user: string; password: string } | null;
  /** Adresa https publică (tunel), fără "/" la final. */
  publicUrl: string | null;
  routingUrl: string | null;
}

export function loadSosConfig(env: NodeJS.ProcessEnv): SosConfig {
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
    routingUrl:
      routing === "off"
        ? null
        : routing ?? "https://routing.openstreetmap.de/routed-foot",
  };
}

import { SosAlertConfig } from "./config";
import { FetchFn, LatLng } from "./geo";

export type SmsStatus = "pending" | "sent" | "console" | "failed" | "limited";

const CATEGORY: Record<string, string> = {
  medical: "urgenta medicala",
  lost: "persoana pierduta",
  security: "persoana in pericol",
  other: "cerere de ajutor",
};

// SMS-urile cu diacritice sau emoji costă aproape dublu ca lungime.
const ascii = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^\x20-\x7e]/g, "");

export function buildSmsText(input: {
  category: string;
  meters: number | null;
  position: LatLng | null;
  placeLabel?: string;
  liveUrl: string | null;
}): string {
  const where = input.meters === null ? "" : ` la ${input.meters} m de tine`;
  const parts = [
    `ALERTA TEST: ${CATEGORY[input.category] ?? CATEGORY.other}${where}.`,
  ];
  if (input.liveUrl) parts.push(`Raspunde: ${input.liveUrl}`);
  if (input.position) {
    const { lat, lng } = input.position;
    parts.push(
      `Ruta: https://www.google.com/maps/dir/?api=1&destination=${lat.toFixed(6)},${lng.toFixed(6)}&travelmode=walking`
    );
  } else {
    parts.push(
      `Fara GPS.${input.placeLabel ? ` Loc ales: ${ascii(input.placeLabel)}.` : ""}`
    );
  }
  return parts.join("\n");
}

/** Trimite prin aplicația Android „SMS Gateway” (POST /message). */
export async function sendSms(
  text: string,
  { phone, gateway }: Pick<SosAlertConfig, "phone" | "gateway">,
  fetchFn: FetchFn = fetch
): Promise<SmsStatus> {
  if (!phone || !gateway) {
    console.log(`\n[SOS] SMS NETRIMIS (neconfigurat). Textul ar fi:\n${text}\n`);
    return "console";
  }
  try {
    const auth = Buffer.from(`${gateway.user}:${gateway.password}`).toString(
      "base64"
    );
    const res = await fetchFn(gateway.url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Basic ${auth}`,
      },
      body: JSON.stringify({ textMessage: { text }, phoneNumbers: [phone] }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return "sent";
  } catch (err) {
    console.error("[SOS] SMS eșuat:", (err as Error).message);
    return "failed";
  }
}

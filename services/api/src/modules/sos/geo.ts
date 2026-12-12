export interface LatLng {
  lat: number;
  lng: number;
}

export interface WalkRoute {
  coordinates: [number, number][]; // [lat, lng]
  meters: number;
  seconds: number;
  /** "straight" = serviciul de rute nu a răspuns; distanța e în linie dreaptă. */
  kind: "street" | "straight";
}

export type FetchFn = typeof fetch;

const WALK_SPEED = 1.3; // m/s

export function distanceMeters(a: LatLng, b: LatLng): number {
  const rad = (deg: number) => (deg * Math.PI) / 180;
  const h =
    Math.sin(rad(b.lat - a.lat) / 2) ** 2 +
    Math.cos(rad(a.lat)) *
      Math.cos(rad(b.lat)) *
      Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.min(1, Math.sqrt(h)));
}

function straightRoute(from: LatLng, to: LatLng): WalkRoute {
  const meters = distanceMeters(from, to);
  return {
    coordinates: [
      [from.lat, from.lng],
      [to.lat, to.lng],
    ],
    meters: Math.round(meters),
    seconds: Math.round(meters / WALK_SPEED),
    kind: "straight",
  };
}

/** Ruta pe jos (API compatibil OSRM); dacă serviciul pică, linia dreaptă. */
export async function walkRoute(
  from: LatLng,
  to: LatLng,
  routingUrl: string | null,
  fetchFn: FetchFn = fetch
): Promise<WalkRoute> {
  if (!routingUrl) return straightRoute(from, to);
  try {
    const res = await fetchFn(
      `${routingUrl}/route/v1/foot/${from.lng},${from.lat};${to.lng},${to.lat}?overview=full&geometries=geojson`,
      { signal: AbortSignal.timeout(3000) }
    );
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as {
      routes?: {
        distance: number;
        duration: number;
        geometry: { coordinates: [number, number][] };
      }[];
    };
    const route = data.routes?.[0];
    if (!route) throw new Error("fără rută");
    return {
      // capetele reale: ruta OSRM începe și se termină pe cea mai apropiată stradă
      coordinates: [
        [from.lat, from.lng],
        ...route.geometry.coordinates.map(
          ([lng, lat]): [number, number] => [lat, lng]
        ),
        [to.lat, to.lng],
      ],
      meters: Math.round(route.distance),
      seconds: Math.round(route.duration),
      kind: "street",
    };
  } catch (err) {
    console.warn("[SOS] ruta pe străzi indisponibilă:", (err as Error).message);
    return straightRoute(from, to);
  }
}

// 📍 Locație live: GPS (lat/lon) -> coordonatele hărții festivalului (0-100). Logică pură, testată.
// Merge FĂRĂ internet: GPS-ul telefonului nu are nevoie de net, doar harta trebuie să fie deja salvată.

export const UNIT_M = 6; // 1 unitate pe hartă ≈ 6 m (festivalul are ~600 m lățime)
const M_PER_DEG_LAT = 110_540;
const M_PER_DEG_LON = 111_320;

/**
 * anchor = { lat, lon, x, y, scale, rot }:
 *  - (lat, lon) e locul real unde ai calibrat, (x, y) e locul de pe hartă ales de tine;
 *  - scale: câți metri de festival înseamnă 1 m real (1 = la festival, 8 = demo în sala de hackathon);
 *  - rot: grade, dacă harta nu e orientată spre nord.
 */
export function toMap(anchor, lat, lon) {
  const east = (lon - anchor.lon) * M_PER_DEG_LON * Math.cos((anchor.lat * Math.PI) / 180);
  const north = (lat - anchor.lat) * M_PER_DEG_LAT;
  const r = ((anchor.rot ?? 0) * Math.PI) / 180;
  const e = east * Math.cos(r) - north * Math.sin(r);
  const n = east * Math.sin(r) + north * Math.cos(r);
  const k = (anchor.scale ?? 1) / UNIT_M;
  return { x: clamp(anchor.x + e * k, 1, 99), y: clamp(anchor.y - n * k, 1, 99) };
}

/** Lipim punctul de cea mai apropiată alee (oamenii merg pe alei, iar GPS-ul tremură câțiva metri). */
export function snapToPaths(map, x, y) {
  const byId = Object.fromEntries(map.nodes.map((n) => [n.id, n]));
  let best = null;
  for (const e of map.edges) {
    const a = byId[e.from], b = byId[e.to];
    if (!a || !b) continue;
    const dx = b.x - a.x, dy = b.y - a.y;
    const L2 = dx * dx + dy * dy || 1;
    const t = clamp(((x - a.x) * dx + (y - a.y) * dy) / L2, 0, 1);
    const px = a.x + t * dx, py = a.y + t * dy;
    const d = Math.hypot(px - x, py - y);
    if (!best || d < best.d) best = { x: px, y: py, d, edgeId: e.id, nodeId: t < 0.5 ? a.id : b.id, t };
  }
  return best ?? { x, y, d: 0, edgeId: null, nodeId: null, t: 0 };
}

/** Cel mai apropiat loc (nu intersecție) de punctul meu, în unități de hartă. */
export function nearestLocation(map, x, y) {
  let best = null;
  for (const n of map.nodes) {
    if (n.kind !== 'location') continue;
    const d = Math.hypot(n.x - x, n.y - y);
    if (!best || d < best.d) best = { id: n.id, d };
  }
  return best;
}

/** Netezire: un GPS cu precizie slabă (±40 m) mișcă punctul mai puțin decât unul precis (±5 m). */
export function smooth(prev, next, accuracyM = 10) {
  if (!prev) return next;
  const w = clamp(12 / Math.max(5, accuracyM), 0.15, 0.85);
  return { x: prev.x + (next.x - prev.x) * w, y: prev.y + (next.y - prev.y) * w };
}

function clamp(v, a, b) {
  return Math.max(a, Math.min(b, v));
}

// Prognoză aglomerație la +15 min (Command Center). Pur, testat.
// Intrări: mulțimea live (GET /api/presence/heat), lineup-ul (GET /api/lineup), harta.
// Ideea: trendul ultimelor ~2 minute + ce urmează pe scenă (un headliner atrage lume,
// finalul unui set o împrăștie). Orientativ, date sintetice — decizia rămâne la operator.

export const HORIZON_MIN = 15;
const CAPACITY = { stage: 320, tent: 220, food: 140, bar: 120, beach: 200, entrance: 160 };
export const capacityFor = (zoneType) => CAPACITY[zoneType] ?? 110;

/** Efectul lineup-ului asupra unei scene în următoarele `horizon` minute. */
export function lineupEffect(sets, nodeId, nowMs, horizon = HORIZON_MIN) {
  const h = horizon * 60_000;
  let factor = 1;
  let why = null;
  for (const s of sets.filter((x) => x.stageNodeId === nodeId)) {
    const a = Date.parse(s.startsAt);
    const b = Date.parse(s.endsAt);
    if (a > nowMs && a - nowMs <= h + 5 * 60_000) {
      const head = /headliner/i.test(s.artist);
      factor = Math.max(factor, head ? 1.8 : 1.35);
      why = `${s.artist} urcă pe scenă în ${Math.round((a - nowMs) / 60_000)} min`;
    } else if (b > nowMs && b - nowMs <= h && !(a > nowMs)) {
      if (factor === 1) { factor = 0.65; why = `setul ${s.artist} se termină în ${Math.round((b - nowMs) / 60_000)} min`; }
    }
  }
  return { factor, why };
}

/**
 * @returns [{ nodeId, label, now, predicted, capacity, risk, level, trend, why }] sortat după risc
 */
export function forecast({ heat, lineup, map, nowMs }) {
  const zoneType = new Map(map.zones.map((z) => [z.nodeId, z.type]));
  const label = new Map(map.nodes.map((n) => [n.id, n.label]));
  const sets = lineup?.sets ?? [];
  const out = [];
  for (const n of heat.nodes) {
    const type = zoneType.get(n.id);
    if (!type) continue; // doar locuri cu zonă (nu intersecții)
    const trendPart = (n.trend ?? 0) * (HORIZON_MIN / 2) * 0.6; // trend pe ~2 min, amortizat
    const { factor, why } = lineupEffect(sets, n.id, nowMs);
    const predicted = Math.max(0, Math.round((n.count + trendPart) * factor));
    const capacity = capacityFor(type);
    const risk = predicted / capacity;
    out.push({
      nodeId: n.id, label: label.get(n.id) ?? n.id, now: n.count, predicted, capacity,
      risk: Math.round(risk * 100) / 100,
      level: risk >= 1 ? 'critical' : risk >= 0.75 ? 'high' : risk >= 0.45 ? 'medium' : 'low',
      trend: n.trend ?? 0,
      why: why ?? (n.trend > 5 ? `crește cu ${n.trend} oameni / 2 min` : n.trend < -5 ? `scade cu ${-n.trend} oameni / 2 min` : null),
    });
  }
  return out.sort((a, b) => b.risk - a.risk);
}

/**
 * Recomandări pentru o zonă cu risc mare. Nu aplică nimic singure: operatorul apasă.
 *  - divert: închide cea mai aglomerată alee care intră în zonă, doar dacă zona rămâne accesibilă
 *  - steward: trimite preventiv un echipaj
 *  - advise: anunță publicul să încerce o scenă liniștită
 */
export function recommend(item, { map, heat, all, reachable }) {
  const recs = [];
  const edgeCount = new Map((heat.edges ?? []).map((e) => [e.id, e.count]));
  const inbound = map.edges
    .filter((e) => (e.from === item.nodeId || e.to === item.nodeId) && !e.closed)
    .sort((a, b) => (edgeCount.get(b.id) ?? 0) - (edgeCount.get(a.id) ?? 0));
  const candidate = inbound.find((e) => reachable(e.id));
  if (candidate && inbound.length > 1) {
    const other = candidate.from === item.nodeId ? candidate.to : candidate.from;
    const otherLabel = map.nodes.find((n) => n.id === other)?.label ?? other;
    recs.push({ kind: 'divert', edgeId: candidate.id, text: `Deviază fluxul: închide aleea ${otherLabel} → ${item.label}`, reason: `Flux deviat: ${item.label} se aglomerează (prognoză ${item.predicted} oameni)` });
  }
  recs.push({ kind: 'steward', text: `Trimite preventiv un echipaj la ${item.label}` });
  const zoneType = new Map(map.zones.map((z) => [z.nodeId, z.type]));
  const calm = all.find((x) => x.nodeId !== item.nodeId && zoneType.get(x.nodeId) === zoneType.get(item.nodeId) && x.risk < 0.45)
    ?? all.filter((x) => x.nodeId !== item.nodeId && x.risk < 0.45).sort((a, b) => a.risk - b.risk)[0];
  if (calm) recs.push({ kind: 'advise', nodeId: calm.nodeId, text: `Anunță publicul: „La ${calm.label} e liniște acum”`, message: `La ${item.label} e foarte aglomerat. Încearcă ${calm.label}, acolo e liniște acum.` });
  return recs;
}

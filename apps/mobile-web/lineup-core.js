// Logica pură pentru Lineup (EVE-08): status, „acum live”, suprapuneri, reamintiri.
const t = (iso) => Date.parse(iso);

export function setStatus(s, nowMs) {
  if (nowMs >= t(s.endsAt)) return 'done';
  if (nowMs >= t(s.startsAt)) return 'live';
  return 'upcoming';
}

export function progress(s, nowMs) {
  const a = t(s.startsAt);
  const b = t(s.endsAt);
  return Math.max(0, Math.min(1, (nowMs - a) / (b - a)));
}

/** Pentru fiecare scenă: setul live (dacă e) și următorul. */
export function nowPlaying(lineup, nowMs) {
  return lineup.stages.map((st) => {
    const sets = lineup.sets.filter((s) => s.stageNodeId === st.nodeId);
    const live = sets.find((s) => setStatus(s, nowMs) === 'live') ?? null;
    const next = sets.find((s) => t(s.startsAt) > nowMs) ?? null;
    return { stage: st, live, next };
  });
}

/** Perechi de favorite care se suprapun (ca să alegi din timp). */
export function clashes(sets) {
  const out = [];
  const sorted = [...sets].sort((a, b) => t(a.startsAt) - t(b.startsAt));
  for (let i = 0; i < sorted.length; i++) {
    for (let j = i + 1; j < sorted.length; j++) {
      if (t(sorted[j].startsAt) >= t(sorted[i].endsAt)) break;
      if (sorted[i].stageNodeId !== sorted[j].stageNodeId) out.push([sorted[i], sorted[j]]);
    }
  }
  return out;
}

/** Favoritele care încep în următoarele `windowMin` minute și n-au fost încă anunțate. */
export function dueReminders(sets, nowMs, notified = new Set(), windowMin = 15) {
  return sets.filter((s) => {
    const dt = t(s.startsAt) - nowMs;
    return dt > 0 && dt <= windowMin * 60_000 && !notified.has(s.id);
  });
}

export const walkMinutes = (meters, speed = 1.2) => Math.max(1, Math.ceil(meters / speed / 60));

export function fmtTime(iso, tz = 'Europe/Bucharest') {
  return new Intl.DateTimeFormat('ro-RO', { timeZone: tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(iso));
}

export function fmtIn(ms) {
  const m = Math.round(ms / 60_000);
  if (m < 1) return 'acum';
  if (m < 60) return `în ${m} min`;
  return `în ${Math.floor(m / 60)} h ${m % 60 ? `${m % 60} min` : ''}`.trim();
}

/** Favorite în localStorage (fără cont). */
export function favStore(storage, key = 'festivalos.favorites') {
  const read = () => { try { return new Set(JSON.parse(storage.getItem(key) ?? '[]')); } catch { return new Set(); } };
  return {
    all: read,
    has: (id) => read().has(id),
    toggle(id) {
      const s = read();
      s.has(id) ? s.delete(id) : s.add(id);
      storage.setItem(key, JSON.stringify([...s]));
      return s.has(id);
    },
  };
}

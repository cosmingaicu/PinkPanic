// Client mic pentru API-ul Evei. Același origin (dev-server) sau window.FESTIVAL_API.
// 📴 Fără internet: harta vine din ultima copie salvată, iar rutele se calculează pe telefon.
import { planOffline, meetpointOffline } from './offline-route.js';
const MAP_KEY = 'festivalos.map.v1';
let lastMap = null;
const isNetErr = (e) => e instanceof TypeError || /offline|HTTP 50[234]/.test(String(e?.message));
export const net = { offline: false, listeners: new Set() };
function setOffline(v) {
  if (net.offline === v) return;
  net.offline = v;
  net.listeners.forEach((f) => f(v));
}
async function withFallback(online, offline) {
  try {
    const r = await online();
    setOffline(false);
    return r;
  } catch (e) {
    if (!isNetErr(e)) throw e;
    const map = lastMap ?? JSON.parse(localStorage.getItem(MAP_KEY) ?? 'null');
    if (!map) throw e;
    setOffline(true);
    return offline(map);
  }
}
const BASE = window.FESTIVAL_API ?? '';

// Token pentru backend-ul Anei (Authorization: Bearer ...). Publicul = participant; cu ?operator = operator (demo).
export function authToken() {
  const saved = localStorage.getItem('festivalos.token');
  if (saved) return saved;
  return new URLSearchParams(location.search).has('operator') ? 'dev-operator-token' : 'dev-participant-token';
}
async function req(method, path, body) {
  const res = await fetch(BASE + path, {
    method,
    headers: { authorization: `Bearer ${authToken()}`, ...(body ? { 'content-type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`);
  return data;
}

export const api = {
  map: () =>
    withFallback(
      async () => {
        const m = await req('GET', '/api/map');
        lastMap = m;
        try { localStorage.setItem(MAP_KEY, JSON.stringify(m)); } catch {}
        return m;
      },
      (m) => ({ ...m, offline: true }),
    ),
  version: () => req('GET', '/api/routes/version'),
  plan: (from, to) => withFallback(() => req('POST', '/api/routes/plan', { from, to }), (m) => planOffline(m, from, to)),
  meetpoint: (members, meetAt) =>
    withFallback(() => req('POST', '/api/crew/meetpoint', { members, meetAt }), (m) => meetpointOffline(m, members, meetAt)),
  // aglomerație live: telefonul trimite anonim unde e; harta primește doar numere + puncte gri
  presence: (deviceId, x, y, energy) => req('POST', '/api/presence', { deviceId, x, y, ...(energy != null ? { energy } : {}) }),
  forgetMe: (deviceId) => fetch(BASE + '/api/presence/' + encodeURIComponent(deviceId), { method: 'DELETE' }),
  heat: () => req('GET', '/api/presence/heat'),
};

// Client mic pentru API-ul Evei. Același origin (dev-server) sau window.FESTIVAL_API.
const BASE = window.FESTIVAL_API ?? '';

async function req(method, path, body) {
  const res = await fetch(BASE + path, {
    method,
    headers: body ? { 'content-type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`);
  return data;
}

export const api = {
  map: () => req('GET', '/api/map'),
  version: () => req('GET', '/api/routes/version'),
  plan: (from, to) => req('POST', '/api/routes/plan', { from, to }),
  meetpoint: (members, meetAt) => req('POST', '/api/crew/meetpoint', { members, meetAt }),
  // aglomerație live: telefonul trimite anonim unde e; harta primește doar numere + puncte gri
  presence: (deviceId, x, y, energy) => req('POST', '/api/presence', { deviceId, x, y, ...(energy != null ? { energy } : {}) }),
  forgetMe: (deviceId) => fetch(BASE + '/api/presence/' + encodeURIComponent(deviceId), { method: 'DELETE' }),
  heat: () => req('GET', '/api/presence/heat'),
};

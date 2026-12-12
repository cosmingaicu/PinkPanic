// Recepție route.published (EVE-06).
// - Dacă window.FESTIVAL_WS_URL e setat (gateway-ul Anei) -> WebSocket.
// - Altfel -> polling pe GET /api/routes/version (fallback local, merge și fără Wi-Fi bun).
// La (re)conectare citim mereu versiunea curentă (T5), apoi aplicăm evenimentele noi.
// Evenimentele duplicate (același eventId) sunt ignorate; tipurile necunoscute la fel.
import { api } from './api.js';

export function subscribeRoutes(onUpdate, { intervalMs = 3000 } = {}) {
  let known = 0;
  const seen = new Set();

  const apply = (info, source) => {
    if (info.routeVersion <= known) return;
    const first = known === 0;
    known = info.routeVersion;
    onUpdate({ ...info, initial: first, source });
  };

  const resync = () => api.version().then((v) => apply(v, 'resync')).catch(() => {});

  const startPolling = () => {
    resync();
    setInterval(resync, intervalMs);
  };
  const startWs = (wsUrl) => {
    let ws, opened = false;
    const connect = () => {
      ws = new WebSocket(wsUrl);
      ws.onopen = () => { opened = true; resync(); };
      ws.onmessage = (msg) => {
        let evt;
        try { evt = JSON.parse(msg.data); } catch { return; }
        if (!evt?.type) return;
        // toate evenimentele live (crowd.updated, crowd.advisory, evacuation.drill...) pentru cine ascultă
        window.dispatchEvent(new CustomEvent('festival:event', { detail: evt }));
        if (evt.type !== 'route.published') return;
        if (seen.has(evt.eventId)) return; // idempotency
        seen.add(evt.eventId);
        apply({ ...evt.payload, eventId: evt.eventId }, 'ws');
      };
      ws.onclose = () => (opened ? setTimeout(connect, 1500) : startPolling()); // nu există WS -> polling
    };
    connect();
  };

  if (window.FESTIVAL_WS_URL) startWs(window.FESTIVAL_WS_URL);
  else {
    // pe serverul complet (backend-ul Anei) folosim automat WebSocket-ul ei de pe același host
    fetch('/health')
      .then((r) => r.json())
      .then((h) => {
        if (h?.service !== 'festivalos-backend') throw new Error('stub');
        window.FESTIVAL_WS_URL = `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`;
        startWs(window.FESTIVAL_WS_URL);
      })
      .catch(startPolling);
  }

  // telefonul revine din background / Wi-Fi revine -> recitim versiunea
  window.addEventListener('online', resync);
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && resync());
  return { resync };
}

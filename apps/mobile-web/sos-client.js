// Client SOS pentru telefon (Eve). API-ul /api/sos e al lui Cosmin.
// - trimite POST /api/sos cu clientRequestId (idempotency)
// - dacă endpointul lipsește încă (404/405/501) sau window.FESTIVAL_SOS_MOCK = true
//   -> MOD DEMO local, marcat clar: cererea NU ajunge la nicio echipă
// - eroare de rețea -> eroare explicită + reîncercare (NU trecem pe mock, ca să nu
//   pară trimis ceva ce n-a plecat)
// - status: sos.updated pe WebSocket (gateway Ana) sau polling GET /api/sos/:id
// Logica e pură (fetch/timers injectate) ca să fie testată în vitest.

export const SOS_CATEGORIES = {
  medical: { label: 'Am nevoie de ajutor medical', icon: '🩺' },
  lost: { label: 'M-am pierdut / am pierdut pe cineva', icon: '🧭' },
  security: { label: 'Mă simt în pericol', icon: '🛡️' },
  other: { label: 'Altă problemă', icon: '💬' },
};

export const SOS_STEPS = ['new', 'acknowledged', 'assigned', 'on_scene', 'resolved'];
export const SOS_STATUS_LABEL = {
  sending: 'Se trimite…',
  new: 'Trimis',
  acknowledged: 'Primit de echipă',
  assigned: 'Echipă pe drum',
  on_scene: 'Echipa a ajuns lângă tine',
  resolved: 'Rezolvat',
  cancelled: 'Anulat',
};

const MOCK_TIMELINE = [
  { afterMs: 2500, status: 'acknowledged', note: 'Operatorul a văzut cererea (simulare).' },
  { afterMs: 5000, status: 'assigned', note: 'O echipă vine spre tine (simulare).' },
];

// ---------- anti-apăsare din greșeală / la mișto ----------
// Pe telefon (UX): glisare + numărătoare 5 s cu Anulează. Aici: limite pe dispozitiv.
// Limitele reale trebuie puse și pe server de Cosmin (per reporterId / IP).
export const SOS_LIMITS = {
  countdownSec: 5, // timp de anulare după glisare
  maxPerWindow: 3, // cel mult 3 SOS-uri…
  windowMs: 15 * 60_000, // …în 15 minute
  cooldownAfterCancelMs: 60_000, // după o anulare, 1 minut pauză
};

/**
 * history: [{ at: ms, cancelled?: boolean }], active: SOS activ sau null.
 * @returns {{ ok: true } | { ok: false, reason: string, retryInSec?: number }}
 */
export function checkSosAllowed(history, active, nowMs, limits = SOS_LIMITS) {
  if (active && !['resolved', 'cancelled'].includes(active.record?.status)) {
    return { ok: false, reason: 'active', message: 'Ai deja un SOS activ. Echipa a fost anunțată.' };
  }
  const recent = history.filter((h) => nowMs - h.at < limits.windowMs);
  if (recent.length >= limits.maxPerWindow) {
    const retry = Math.ceil((recent[0].at + limits.windowMs - nowMs) / 1000);
    return { ok: false, reason: 'rate', retryInSec: retry, message: `Prea multe cereri SOS de pe acest telefon. Mai poți trimite în ${Math.ceil(retry / 60)} min. Urgență reală: 112 sau cel mai apropiat steward.` };
  }
  const lastCancel = [...history].reverse().find((h) => h.cancelled);
  if (lastCancel && nowMs - lastCancel.cancelledAt < limits.cooldownAfterCancelMs) {
    const retry = Math.ceil((lastCancel.cancelledAt + limits.cooldownAfterCancelMs - nowMs) / 1000);
    return { ok: false, reason: 'cooldown', retryInSec: retry, message: `Ai anulat un SOS adineauri. Poți trimite din nou în ${retry} s.` };
  }
  return { ok: true };
}

/** Id pseudonim al dispozitivului (pentru limitare pe server), fără date personale. */
/**
 * UUID care merge și pe http://IP-local (iOS/Android nu au crypto.randomUUID în afara https/localhost).
 */
export function safeUuid() {
  const c = globalThis.crypto;
  if (typeof c?.randomUUID === 'function') return c.randomUUID();
  const b = new Uint8Array(16);
  if (typeof c?.getRandomValues === 'function') c.getRandomValues(b);
  else for (let i = 0; i < 16; i++) b[i] = Math.floor(Math.random() * 256);
  b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

export function deviceId(storage, uuid = safeUuid) {
  let id = storage.getItem('festivalos.device');
  if (!id) storage.setItem('festivalos.device', (id = `dev-${uuid()}`));
  return id;
}

export function validateSos(form) {
  const errors = {};
  if (!SOS_CATEGORIES[form.category]) errors.category = 'Alege ce s-a întâmplat.';
  if (!form.nodeId && !(Number.isFinite(form.x) && Number.isFinite(form.y))) errors.location = 'Alege unde ești.';
  if (form.message && form.message.length > 280) errors.message = 'Maxim 280 de caractere.';
  return errors;
}

export function buildSosRequest(form, { uuid = safeUuid } = {}) {
  const message = form.message?.trim();
  return {
    clientRequestId: form.clientRequestId ?? `sos-${uuid()}`,
    category: form.category,
    ...(message ? { message } : {}),
    location: {
      ...(form.nodeId ? { nodeId: form.nodeId } : {}),
      ...(Number.isFinite(form.x) ? { x: form.x, y: form.y } : {}),
      ...(form.locationLabel ? { label: form.locationLabel } : {}),
    },
    contactOk: !!form.contactOk,
    notifyCrew: !!form.notifyCrew,
    ...(form.reporterId ? { reporterId: form.reporterId } : {}),
    simulated: true,
  };
}

const MISSING_ENDPOINT = new Set([404, 405, 501]);

export class SosError extends Error {
  constructor(message, kind, details) {
    super(message);
    this.kind = kind; // 'network' | 'validation' | 'server'
    this.details = details;
  }
}

/** Token Ana (localStorage 'festivalos.token'); în dev cade pe token-ul demo. */
function authHeader() {
  const t = globalThis.localStorage?.getItem?.('festivalos.token');
  return { authorization: 'Bearer ' + (t || 'dev-operator-token') };
}

export function createSosClient({
  fetchFn = (...a) => fetch(...a),
  base = '',
  forceMock = false,
  setTimeoutFn = (f, ms) => setTimeout(f, ms),
  now = () => new Date(),
} = {}) {
  /** @returns {Promise<{mode:'api'|'mock', record:object}>} */
  async function send(request) {
    if (forceMock) return mock(request, 'forțat (FESTIVAL_SOS_MOCK)');
    let res;
    try {
      res = await fetchFn(base + '/api/sos', {
        method: 'POST',
        headers: { ...authHeader(), 'content-type': 'application/json', 'idempotency-key': request.clientRequestId },
        body: JSON.stringify(request),
      });
    } catch (err) {
      throw new SosError('Nu am putut trimite SOS-ul (fără conexiune).', 'network', err);
    }
    if (MISSING_ENDPOINT.has(res.status)) return mock(request, `API SOS indisponibil (HTTP ${res.status})`);
    const data = await res.json().catch(() => ({}));
    if (res.status === 409 && data?.id) return { mode: 'api', record: data }; // deja creat (idempotency)
    if (res.status === 400) throw new SosError(data.error ?? 'Date invalide.', 'validation', data);
    if (!res.ok) throw new SosError(data.error ?? `Eroare server (HTTP ${res.status}).`, 'server', data);
    return { mode: 'api', record: data };
  }

  function mock(request, why) {
    const at = now().toISOString();
    return {
      mode: 'mock',
      why,
      record: {
        id: `mock-${request.clientRequestId}`,
        status: 'new',
        category: request.category,
        createdAt: at,
        updatedAt: at,
      },
    };
  }

  /**
   * Urmărește statusul. onUpdate(record) e chemat la fiecare schimbare.
   * mock -> timeline simulat; api -> WebSocket (sos.updated) dacă există wsUrl, altfel polling.
   */
  function watch({ mode, record }, onUpdate, { wsUrl, WebSocketCtor, pollMs = 4000, setIntervalFn = setInterval, clearIntervalFn = clearInterval } = {}) {
    let current = { ...record };
    let stopped = false;
    const apply = (patch) => {
      if (stopped) return;
      const next = { ...current, ...patch };
      if (next.status === current.status && next.note === current.note && next.assignedTeam === current.assignedTeam) return;
      current = next;
      onUpdate(current);
    };

    if (mode === 'mock') {
      for (const step of MOCK_TIMELINE) {
        setTimeoutFn(() => apply({ ...step, afterMs: undefined, updatedAt: now().toISOString() }), step.afterMs);
      }
      return { stop: () => { stopped = true; } };
    }

    if (wsUrl && WebSocketCtor) {
      const seen = new Set();
      const ws = new WebSocketCtor(wsUrl);
      ws.onmessage = (msg) => {
        let evt;
        try { evt = JSON.parse(msg.data); } catch { return; }
        if (evt?.type !== 'sos.updated') return; // ignorăm alte tipuri
        if (evt.eventId && seen.has(evt.eventId)) return;
        if (evt.eventId) seen.add(evt.eventId);
        const p = evt.payload ?? {};
        if ((p.id ?? p.sosId) !== current.id) return;
        apply(p);
      };
      return { stop: () => { stopped = true; ws.close?.(); } };
    }

    const timer = setIntervalFn(async () => {
      try {
        const res = await fetchFn(`${base}/api/sos/${encodeURIComponent(current.id)}`, { headers: authHeader() });
        if (res.ok) apply(await res.json());
      } catch { /* următoarea încercare */ }
    }, pollMs);
    return { stop: () => { stopped = true; clearIntervalFn(timer); } };
  }

  /** Anulare de către participant: PATCH /api/sos/:id (Cosmin). Best effort în modul demo. */
  async function cancel({ mode, record }) {
    if (mode === 'mock') return { ...record, status: 'cancelled' };
    try {
      const res = await fetchFn(`${base}/api/sos/${encodeURIComponent(record.id)}`, {
        method: 'PATCH',
        headers: { ...authHeader(), 'content-type': 'application/json' },
        body: JSON.stringify({ status: 'cancelled', by: 'reporter' }),
      });
      const data = await res.json().catch(() => ({}));
      return res.ok ? { ...record, ...data, status: data.status ?? 'cancelled' } : { ...record, status: 'cancelled' };
    } catch {
      return { ...record, status: 'cancelled' };
    }
  }

  return { send, watch, cancel };
}

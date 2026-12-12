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

export const SOS_STEPS = ['new', 'acknowledged', 'assigned', 'resolved'];
export const SOS_STATUS_LABEL = {
  sending: 'Se trimite…',
  new: 'Trimis',
  acknowledged: 'Primit de echipă',
  assigned: 'Echipă pe drum',
  resolved: 'Rezolvat',
  cancelled: 'Anulat',
};

const MOCK_TIMELINE = [
  { afterMs: 3000, status: 'acknowledged', note: 'Operatorul a văzut cererea (simulare).' },
  { afterMs: 8000, status: 'assigned', assignedTeam: 'Echipa medicală 2 (simulare)', note: 'O echipă vine spre tine (simulare).' },
];

export function validateSos(form) {
  const errors = {};
  if (!SOS_CATEGORIES[form.category]) errors.category = 'Alege ce s-a întâmplat.';
  if (!form.nodeId && !(Number.isFinite(form.x) && Number.isFinite(form.y))) errors.location = 'Alege unde ești.';
  if (form.message && form.message.length > 280) errors.message = 'Maxim 280 de caractere.';
  return errors;
}

export function buildSosRequest(form, { uuid = () => crypto.randomUUID() } = {}) {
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
        headers: { 'content-type': 'application/json', 'idempotency-key': request.clientRequestId },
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
        const res = await fetchFn(`${base}/api/sos/${encodeURIComponent(current.id)}`);
        if (res.ok) apply(await res.json());
      } catch { /* următoarea încercare */ }
    }, pollMs);
    return { stop: () => { stopped = true; clearIntervalFn(timer); } };
  }

  return { send, watch };
}
